import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_CANVAS_NOTE_WIDTH,
  MAX_CANVAS_NOTE_WIDTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_ROLE_LENGTH,
  MAX_TOTAL_ELEMENTS,
  MIN_CANVAS_NOTE_WIDTH,
  clampPosition,
  countDiagramElements,
  createId,
  sanitizeLabelText,
  type AttributeOwnerKind,
  type Cardinality,
  type ConceptualAttribute,
  type ConceptualCanvasNote,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
  type ConceptualSpecialization,
  type EntityKind,
  type Position,
  type RelationshipConnection,
} from '../model/diagram.ts';
import { autoArrangeAttributes } from '../commands/layoutCommands.ts';
import { deserializeDiagram, serializeDiagram } from './serializer.ts';
import {
  findDirectChild,
  getDirectChildAttr,
  getDirectChildText,
  parseXmlDocument,
  type XmlElement,
} from './xmlParser.ts';

export interface Brm3ImportOptions {
  readonly fallbackName?: string;
  readonly nowIso?: string;
}

export interface Brm3ImportStats {
  readonly entities: number;
  readonly relationships: number;
  readonly attributes: number;
  readonly specializations: number;
  readonly canvasNotes: number;
}

export type Brm3ImportResult =
  | {
      readonly ok: true;
      readonly diagram: ConceptualDiagram;
      readonly warnings: readonly string[];
      readonly stats: Brm3ImportStats;
    }
  | { readonly ok: false; readonly error: string };

const DIAGRAM_TYPE_LABELS = new Map<string, string>([
  ['tpLogico', 'Lógico (tpLogico)'],
  ['tpFluxo', 'Fluxograma (tpFluxo)'],
  ['tpAtividade', 'Diagrama de Atividades (tpAtividade)'],
  ['tpEap', 'EAP (tpEap)'],
  ['tpLivre', 'Diagrama Livre (tpLivre)'],
]);

const UNSUPPORTED_TAG_LABELS = new Map<string, string>([
  ['Uniao', 'União/Categoria'],
  ['Legenda', 'Legenda visual'],
  ['Desenhador', 'Desenho livre'],
]);

const MAX_UNSUPPORTED_TAG_WARNINGS = 6;
const MAX_DISPLAY_TOKEN_LENGTH = 60;
const BRM3_LAYOUT_SCALE = 1.25;
const MULTILINE_CONTROL_RE =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200D\uFEFF\uFFFE\uFFFF]/g;

interface RawEntity {
  readonly xmlId: string;
  readonly id: string;
  readonly name: string;
  readonly position: Position;
  readonly notes?: string;
  kind: EntityKind;
  readonly associatedRelationshipId?: string;
}

interface RawRelationship {
  readonly xmlId: string;
  readonly id: string;
  readonly name: string;
  readonly position: Position;
  readonly notes?: string;
  identifying: boolean;
  readonly connections: RelationshipConnection[];
}

interface RawAttribute {
  readonly xmlId: string;
  readonly id: string;
  readonly name: string;
  readonly position: Position;
  readonly notes?: string;
  readonly isIdentifier: boolean;
  readonly isOptional: boolean;
  readonly isMultivalued: boolean;
  readonly cardMin: string;
}

interface RawSpecialization {
  readonly xmlId: string;
  readonly id: string;
  readonly position: Position;
  readonly notes?: string;
  readonly parcial: boolean;
  readonly direcao: number;
  readonly ocupado01Id: string;
}

interface RawLigacao {
  readonly xmlId: string;
  readonly pontaA: string;
  readonly pontaB: string;
  readonly largura: number;
  readonly cardValue: number | null;
  readonly papel: string;
}

function stripLoneSurrogates(value: string): string {
  let result = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += value[i]! + value[i + 1]!;
        i += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue;
    }
    result += value[i]!;
  }
  return result;
}

function truncateUtf16Safe(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  let end = maxLength;
  const last = value.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) {
    end -= 1;
  }
  return value.slice(0, end);
}

function formatSafeDisplayToken(raw: string): string {
  const clean = sanitizeLabelText(raw, MAX_DISPLAY_TOKEN_LENGTH);
  if (!clean) return 'desconhecido';
  return raw.length > MAX_DISPLAY_TOKEN_LENGTH ? `${clean}…` : clean;
}

function sanitizeMultilineText(raw: string | undefined, maxLength = MAX_NOTES_LENGTH): string | undefined {
  if (!raw) return undefined;
  const normalized = stripLoneSurrogates(raw.replace(/\r\n?/g, '\n'))
    .replace(MULTILINE_CONTROL_RE, '')
    .trim();
  if (!normalized) return undefined;
  if (normalized.length <= maxLength) return normalized;
  return truncateUtf16Safe(normalized, maxLength).trimEnd();
}

function combineNotes(parts: readonly (string | undefined)[]): string | undefined {
  const nonEmpty = parts
    .map((p) => sanitizeMultilineText(p))
    .filter((p): p is string => Boolean(p));
  if (nonEmpty.length === 0) return undefined;
  return sanitizeMultilineText(nonEmpty.join('\n\n'));
}

function sanitizeDiagramNameFromFilename(raw: string | undefined): string {
  if (!raw) return 'Diagrama brModelo';
  const base = raw.split(/[\\/]/).pop() ?? '';
  const withoutExt = base.replace(/\.(brm3|xml)$/i, '');
  const clean = sanitizeLabelText(withoutExt, MAX_NAME_LENGTH);
  return clean || 'Diagrama brModelo';
}

function parseIntAttr(el: XmlElement | undefined, attr: string, fallback: number): number {
  if (!el) return fallback;
  const raw = el.attributes[attr];
  if (raw === undefined) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBoolChild(el: XmlElement, tag: string): boolean {
  const val = getDirectChildAttr(el, tag, 'Valor');
  return val?.toLowerCase() === 'true';
}

function parseIntChild(el: XmlElement, tag: string, fallback: number): number {
  const val = getDirectChildAttr(el, tag, 'Valor');
  if (val === undefined) return fallback;
  const parsed = Number.parseInt(val, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function extractCenterPosition(el: XmlElement): { position: Position; width: number } {
  const bounds = findDirectChild(el, 'Bounds');
  const left = parseIntAttr(bounds, 'Left', 0);
  const top = parseIntAttr(bounds, 'Top', 0);
  const width = Math.max(0, parseIntAttr(bounds, 'Width', 120));
  const height = Math.max(0, parseIntAttr(bounds, 'Height', 50));
  return {
    position: clampPosition({
      x: Math.round((left + width / 2) * BRM3_LAYOUT_SCALE),
      y: Math.round((top + height / 2) * BRM3_LAYOUT_SCALE),
    }),
    width,
  };
}

/**
 * Mapeia o índice da enumeração PreCardinalidade.TiposCard do brModelo:
 * 0 = C11 -> (1,1), 1 = C01 -> (0,1), 2 = C1N -> (1,n), 3 = C0N -> (0,n).
 */
function mapBrm3Cardinality(cardIndex: number | null): Cardinality {
  switch (cardIndex) {
    case 0:
      return { min: '1', max: '1' };
    case 1:
      return { min: '0', max: '1' };
    case 2:
      return { min: '1', max: 'n' };
    case 3:
    default:
      return { min: '0', max: 'n' };
  }
}

function formatElementNotes(el: XmlElement, extra?: string): string | undefined {
  const obs = sanitizeMultilineText(getDirectChildText(el, 'Observacao'));
  const dic = sanitizeMultilineText(getDirectChildText(el, 'Dicionario'));
  const dicSection = dic ? (obs ? `Dicionário:\n${dic}` : dic) : undefined;
  return combineNotes([obs, dicSection, extra]);
}

function pickSpecializationParent(
  spec: RawSpecialization,
  connectedEntityXmlIds: ReadonlySet<string>,
  entitiesByXmlId: ReadonlyMap<string, RawEntity>,
  ligacoesByXmlId: ReadonlyMap<string, RawLigacao>,
): string {
  // 1. Referência explícita em Ocupado01 (pode apontar para a entidade ou para a ligação no vértice 0)
  if (spec.ocupado01Id && spec.ocupado01Id !== '-1') {
    if (connectedEntityXmlIds.has(spec.ocupado01Id)) {
      return spec.ocupado01Id;
    }
    const lig = ligacoesByXmlId.get(spec.ocupado01Id);
    if (lig) {
      const other = lig.pontaA === spec.xmlId ? lig.pontaB : lig.pontaA;
      if (connectedEntityXmlIds.has(other)) {
        return other;
      }
    }
  }

  // 2. Heurística geométrica baseada em Direcao (0=Up, 1=Right, 2=Down, 3=Left)
  let bestXmlId = '';
  let bestScore = Number.POSITIVE_INFINITY;

  for (const xmlId of connectedEntityXmlIds) {
    if (!bestXmlId) bestXmlId = xmlId;
    const entity = entitiesByXmlId.get(xmlId);
    if (!entity) continue;
    let score: number;
    switch (spec.direcao) {
      case 1: // Right -> ápice à direita (maior x)
        score = -entity.position.x;
        break;
      case 2: // Down -> ápice para baixo (maior y)
        score = -entity.position.y;
        break;
      case 3: // Left -> ápice à esquerda (menor x)
        score = entity.position.x;
        break;
      case 0: // Up -> ápice para cima (menor y)
      default:
        score = entity.position.y;
        break;
    }
    if (score < bestScore) {
      bestScore = score;
      bestXmlId = xmlId;
    }
  }

  return bestXmlId;
}

/**
 * Converte um arquivo XML `.brM3` (brModelo 3.x conceitual) para o modelo `ConceptualDiagram` v1 do NexoER.
 */
export function importBrm3Diagram(
  xmlText: string,
  options: Brm3ImportOptions = {},
): Brm3ImportResult {
  const parsed = parseXmlDocument(xmlText);
  if (!parsed.ok) {
    return { ok: false, error: `Arquivo .brM3 inválido: ${parsed.error}` };
  }
  return importBrm3XmlRoot(parsed.root, options);
}

/**
 * Converte uma árvore `XmlElement` `<DIAGRAMA>` (vinda de XML ou do leitor binário `.brM3`)
 * para o modelo `ConceptualDiagram` v1 do NexoER.
 */
export function importBrm3XmlRoot(
  root: XmlElement,
  options: Brm3ImportOptions = {},
): Brm3ImportResult {
  if (root.tag !== 'DIAGRAMA') {
    return {
      ok: false,
      error: `Arquivo .brM3 não reconhecido: esperado elemento raiz <DIAGRAMA>, encontrado <${formatSafeDisplayToken(root.tag)}>.`,
    };
  }

  const tipo = root.attributes['TIPO'] ?? '';
  if (tipo !== 'tpConceitual') {
    const label = DIAGRAM_TYPE_LABELS.get(tipo) ?? formatSafeDisplayToken(tipo);
    return {
      ok: false,
      error: `Este arquivo .brM3 é do tipo ${label}. O NexoER importa apenas modelos Conceituais (tpConceitual).`,
    };
  }

  const warnings: string[] = [];
  const unsupportedCounts = new Map<string, number>();

  const seenNodeXmlIds = new Set<string>();
  const entitiesByXmlId = new Map<string, RawEntity>();
  const relationshipsByXmlId = new Map<string, RawRelationship>();
  const attributesByXmlId = new Map<string, RawAttribute>();
  const specializationsByXmlId = new Map<string, RawSpecialization>();
  const ligacoes: RawLigacao[] = [];
  const ligacoesByXmlId = new Map<string, RawLigacao>();
  const canvasNotes: ConceptualCanvasNote[] = [];

  let diagramNotes: string | undefined;
  let hiddenAttrsEntityCount = 0;
  let missingIdCount = 0;
  let duplicateIdCount = 0;

  const claimXmlId = (rawId: string): boolean => {
    if (!rawId) {
      missingIdCount += 1;
      return false;
    }
    if (seenNodeXmlIds.has(rawId)) {
      duplicateIdCount += 1;
      return false;
    }
    seenNodeXmlIds.add(rawId);
    return true;
  };

  let syntheticInnerCounter = 0;
  const allocateSyntheticInnerXmlId = (baseXmlId: string): string => {
    let candidate = `${baseXmlId}__inner_rel_${++syntheticInnerCounter}`;
    while (seenNodeXmlIds.has(candidate)) {
      candidate = `${baseXmlId}__inner_rel_${++syntheticInnerCounter}`;
    }
    seenNodeXmlIds.add(candidate);
    return candidate;
  };

  // Passo 1: coletar elementos diretos do <DIAGRAMA>
  for (const child of root.children) {
    const xmlId = child.attributes['ID'] ?? '';

    switch (child.tag) {
      case 'InfoDiagrama': {
        const autores = sanitizeMultilineText(getDirectChildText(child, 'Autores'));
        const obs = sanitizeMultilineText(getDirectChildText(child, 'Observacao'));
        diagramNotes = combineNotes([
          diagramNotes,
          autores ? `Autores: ${autores}` : undefined,
          obs,
        ]);
        break;
      }

      case 'Entidade': {
        if (!claimXmlId(xmlId)) break;
        const { position } = extractCenterPosition(child);
        const name = sanitizeLabelText(getDirectChildText(child, 'Texto') ?? '', MAX_NAME_LENGTH) || 'Entidade';
        const hiddenAttrs = (getDirectChildAttr(child, 'AtributosOcultos', 'Valor') ?? '').trim();
        if (hiddenAttrs) {
          hiddenAttrsEntityCount += 1;
        }
        entitiesByXmlId.set(xmlId, {
          xmlId,
          id: createId('ent'),
          name,
          position,
          notes: formatElementNotes(child),
          kind: 'strong',
        });
        break;
      }

      case 'Relacionamento': {
        if (!claimXmlId(xmlId)) break;
        const { position } = extractCenterPosition(child);
        const name = sanitizeLabelText(getDirectChildText(child, 'Texto') ?? '', MAX_NAME_LENGTH) || 'Relacionamento';
        relationshipsByXmlId.set(xmlId, {
          xmlId,
          id: createId('rel'),
          name,
          position,
          notes: formatElementNotes(child),
          identifying: false,
          connections: [],
        });
        break;
      }

      case 'EntidadeAssociativa': {
        if (!claimXmlId(xmlId)) break;
        const { position } = extractCenterPosition(child);
        const entName = sanitizeLabelText(getDirectChildText(child, 'Texto') ?? '', MAX_NAME_LENGTH) || 'Associativa';
        const innerRel = findDirectChild(child, 'Relacionamento');
        const rawInnerXmlId = innerRel?.attributes['ID'] ?? '';
        let innerXmlId: string;
        if (rawInnerXmlId && !seenNodeXmlIds.has(rawInnerXmlId)) {
          seenNodeXmlIds.add(rawInnerXmlId);
          innerXmlId = rawInnerXmlId;
        } else {
          if (rawInnerXmlId) {
            duplicateIdCount += 1;
          }
          innerXmlId = allocateSyntheticInnerXmlId(xmlId);
        }
        const innerRelName =
          sanitizeLabelText((innerRel ? getDirectChildText(innerRel, 'Texto') : undefined) ?? entName, MAX_NAME_LENGTH) ||
          entName;
        const innerRelId = createId('rel');

        relationshipsByXmlId.set(innerXmlId, {
          xmlId: innerXmlId,
          id: innerRelId,
          name: innerRelName,
          position,
          notes: innerRel ? formatElementNotes(innerRel) : undefined,
          identifying: false,
          connections: [],
        });

        entitiesByXmlId.set(xmlId, {
          xmlId,
          id: createId('ent'),
          name: entName,
          position,
          notes: formatElementNotes(child),
          kind: 'associative',
          associatedRelationshipId: innerRelId,
        });
        break;
      }

      case 'Atributo': {
        if (!claimXmlId(xmlId)) break;
        const { position } = extractCenterPosition(child);
        const name = sanitizeLabelText(getDirectChildText(child, 'Texto') ?? '', MAX_NAME_LENGTH) || 'atributo';
        const tipoAtributo = sanitizeLabelText(getDirectChildAttr(child, 'TipoAtributo', 'Valor') ?? '', 120);
        const tipoNote = tipoAtributo ? `Tipo: ${tipoAtributo}` : undefined;

        attributesByXmlId.set(xmlId, {
          xmlId,
          id: createId('attr'),
          name,
          position,
          notes: formatElementNotes(child, tipoNote),
          isIdentifier: parseBoolChild(child, 'Identificador'),
          isOptional: parseBoolChild(child, 'Opcional'),
          isMultivalued: parseBoolChild(child, 'Multivalorado'),
          cardMin: (getDirectChildAttr(child, 'CardMinFromString', 'Valor') ?? '').trim(),
        });
        break;
      }

      case 'Especializacao': {
        if (!claimXmlId(xmlId)) break;
        const { position } = extractCenterPosition(child);
        specializationsByXmlId.set(xmlId, {
          xmlId,
          id: createId('spec'),
          position,
          notes: formatElementNotes(child),
          parcial: parseBoolChild(child, 'Parcial'),
          direcao: parseIntChild(child, 'Direcao', 0),
          ocupado01Id: getDirectChildAttr(child, 'Ocupado01', 'ID') ?? '-1',
        });
        break;
      }

      case 'Ligacao': {
        const ligEl = findDirectChild(child, 'Ligacoes');
        const pontaA = ligEl?.attributes['PontaA'] ?? '-1';
        const pontaB = ligEl?.attributes['PontaB'] ?? '-1';
        const largura = parseIntChild(child, 'Largura', 1);
        const cardEl = findDirectChild(child, 'Cardinalidade');
        const cardValue = cardEl ? parseIntChild(cardEl, 'Card', 3) : null;
        const papel = cardEl ? getDirectChildAttr(cardEl, 'Papel', 'Valor') ?? '' : '';

        const rawLig: RawLigacao = { xmlId, pontaA, pontaB, largura, cardValue, papel };
        ligacoes.push(rawLig);
        if (xmlId) {
          ligacoesByXmlId.set(xmlId, rawLig);
        }
        break;
      }

      case 'Texto': {
        const { position, width } = extractCenterPosition(child);
        const titulo = sanitizeMultilineText(getDirectChildText(child, 'Titulo'));
        const corpo = sanitizeMultilineText(getDirectChildText(child, 'Texto'));
        const text =
          titulo && corpo && titulo === corpo ? titulo : combineNotes([titulo, corpo]);
        if (!text) break;
        const clampedWidth = Math.max(
          MIN_CANVAS_NOTE_WIDTH,
          Math.min(MAX_CANVAS_NOTE_WIDTH, Math.round(width || DEFAULT_CANVAS_NOTE_WIDTH)),
        );
        canvasNotes.push({
          id: createId('note'),
          text,
          position,
          ...(clampedWidth !== DEFAULT_CANVAS_NOTE_WIDTH ? { width: clampedWidth } : {}),
        });
        break;
      }

      default: {
        unsupportedCounts.set(child.tag, (unsupportedCounts.get(child.tag) ?? 0) + 1);
        break;
      }
    }
  }

  // Passo 2: processar ligações entre entidades, relacionamentos, atributos e especializações
  const attrAdjacency = new Map<string, Set<string>>();
  const specConnectedEntities = new Map<string, Set<string>>();
  let danglingLigacoes = 0;

  const addAttrEdge = (fromKey: string, toXmlId: string): void => {
    let set = attrAdjacency.get(fromKey);
    if (!set) {
      set = new Set();
      attrAdjacency.set(fromKey, set);
    }
    set.add(toXmlId);
  };

  for (const lig of ligacoes) {
    const a = lig.pontaA;
    const b = lig.pontaB;
    if (!a || !b || a === '-1' || b === '-1') {
      danglingLigacoes += 1;
      continue;
    }

    const entA = entitiesByXmlId.get(a);
    const entB = entitiesByXmlId.get(b);
    const relA = relationshipsByXmlId.get(a);
    const relB = relationshipsByXmlId.get(b);
    const attrA = attributesByXmlId.get(a);
    const attrB = attributesByXmlId.get(b);
    const specA = specializationsByXmlId.get(a);
    const specB = specializationsByXmlId.get(b);

    // Entidade <-> Relacionamento
    if ((entA && relB) || (relA && entB)) {
      const entity = entA ?? entB!;
      const rel = relB ?? relA!;

      // Invariante NexoER: associativa não participa como ponta do próprio relacionamento encapsulado
      if (entity.kind === 'associative' && entity.associatedRelationshipId === rel.id) {
        continue;
      }

      if (lig.largura >= 2) {
        rel.identifying = true;
        if (entity.kind === 'strong') {
          entity.kind = 'weak';
        }
      }

      const cleanRole = sanitizeLabelText(lig.papel, MAX_ROLE_LENGTH);
      rel.connections.push({
        id: createId('conn'),
        entityId: entity.id,
        cardinality: mapBrm3Cardinality(lig.cardValue),
        ...(cleanRole ? { role: cleanRole } : {}),
      });
      continue;
    }

    // Atributo <-> Entidade / Relacionamento / Atributo
    if (attrA && entB) {
      addAttrEdge(`entity:${entB.xmlId}`, attrA.xmlId);
      continue;
    }
    if (entA && attrB) {
      addAttrEdge(`entity:${entA.xmlId}`, attrB.xmlId);
      continue;
    }
    if (attrA && relB) {
      addAttrEdge(`relationship:${relB.xmlId}`, attrA.xmlId);
      continue;
    }
    if (relA && attrB) {
      addAttrEdge(`relationship:${relA.xmlId}`, attrB.xmlId);
      continue;
    }
    if (attrA && attrB && attrA.xmlId !== attrB.xmlId) {
      addAttrEdge(`attribute:${attrA.xmlId}`, attrB.xmlId);
      addAttrEdge(`attribute:${attrB.xmlId}`, attrA.xmlId);
      continue;
    }

    // Especializacao <-> Entidade
    if ((specA && entB) || (entA && specB)) {
      const spec = specA ?? specB!;
      const entity = entB ?? entA!;
      let set = specConnectedEntities.get(spec.xmlId);
      if (!set) {
        set = new Set<string>();
        specConnectedEntities.set(spec.xmlId, set);
      }
      set.add(entity.xmlId);
      continue;
    }

    danglingLigacoes += 1;
  }

  // Passo 3: resolver posse hierárquica de atributos via BFS (previne ciclos em compostos)
  const resolvedAttributes: ConceptualAttribute[] = [];
  const visitedAttrXmlIds = new Set<string>();
  const bfsQueue: Array<{
    readonly attrXmlId: string;
    readonly ownerKind: AttributeOwnerKind;
    readonly ownerId: string;
    readonly ownerEntityKind?: EntityKind;
  }> = [];

  for (const entity of entitiesByXmlId.values()) {
    const directAttrs = attrAdjacency.get(`entity:${entity.xmlId}`);
    if (!directAttrs) continue;
    for (const attrXmlId of directAttrs) {
      if (visitedAttrXmlIds.has(attrXmlId)) continue;
      visitedAttrXmlIds.add(attrXmlId);
      bfsQueue.push({
        attrXmlId,
        ownerKind: 'entity',
        ownerId: entity.id,
        ownerEntityKind: entity.kind,
      });
    }
  }

  for (const rel of relationshipsByXmlId.values()) {
    const directAttrs = attrAdjacency.get(`relationship:${rel.xmlId}`);
    if (!directAttrs) continue;
    for (const attrXmlId of directAttrs) {
      if (visitedAttrXmlIds.has(attrXmlId)) continue;
      visitedAttrXmlIds.add(attrXmlId);
      bfsQueue.push({
        attrXmlId,
        ownerKind: 'relationship',
        ownerId: rel.id,
      });
    }
  }

  let head = 0;
  while (head < bfsQueue.length) {
    const current = bfsQueue[head++]!;
    const rawAttr = attributesByXmlId.get(current.attrXmlId);
    if (!rawAttr) continue;

    const isWeakEntityKey =
      current.ownerKind === 'entity' && current.ownerEntityKind === 'weak' && rawAttr.isIdentifier;
    const isIdentifier = !isWeakEntityKey && rawAttr.isIdentifier;
    const isPartialKey = isWeakEntityKey;
    const isKey = isIdentifier || isPartialKey;
    const isMultivalued = !isKey && rawAttr.isMultivalued;
    const isOptional =
      !isKey && (rawAttr.isOptional || (isMultivalued && rawAttr.cardMin === '0'));

    resolvedAttributes.push({
      id: rawAttr.id,
      ownerId: current.ownerId,
      ownerKind: current.ownerKind,
      name: rawAttr.name,
      isIdentifier,
      isPartialKey,
      isMultivalued,
      isDerived: false,
      isOptional,
      position: rawAttr.position,
      ...(rawAttr.notes ? { notes: rawAttr.notes } : {}),
    });

    const subAttrs = attrAdjacency.get(`attribute:${rawAttr.xmlId}`);
    if (subAttrs) {
      for (const subXmlId of subAttrs) {
        if (visitedAttrXmlIds.has(subXmlId)) continue;
        visitedAttrXmlIds.add(subXmlId);
        bfsQueue.push({
          attrXmlId: subXmlId,
          ownerKind: 'attribute',
          ownerId: rawAttr.id,
        });
      }
    }
  }

  const orphanAttrCount = attributesByXmlId.size - visitedAttrXmlIds.size;
  if (orphanAttrCount > 0) {
    warnings.push(
      orphanAttrCount === 1
        ? '1 atributo desconectado (órfão) foi ignorado durante a importação.'
        : `${orphanAttrCount} atributos desconectados (órfãos) foram ignorados durante a importação.`,
    );
  }

  // Passo 4: resolver especializações (superentidade, subentidades, total/parcial e exclusiva/sobreposta)
  const resolvedSpecDrafts: Array<{
    readonly raw: RawSpecialization;
    readonly parentEntityId: string;
    readonly childEntityIds: readonly string[];
  }> = [];
  const specCountByParent = new Map<string, number>();
  let invalidSpecCount = 0;

  for (const spec of specializationsByXmlId.values()) {
    const connected = specConnectedEntities.get(spec.xmlId);
    if (!connected || connected.size === 0) {
      invalidSpecCount += 1;
      continue;
    }
    const parentXmlId = pickSpecializationParent(spec, connected, entitiesByXmlId, ligacoesByXmlId);
    const parentEntity = entitiesByXmlId.get(parentXmlId);
    if (!parentEntity) {
      invalidSpecCount += 1;
      continue;
    }
    const childEntityIds: string[] = [];
    for (const id of connected) {
      if (id === parentXmlId) continue;
      const ent = entitiesByXmlId.get(id);
      if (ent) childEntityIds.push(ent.id);
    }

    resolvedSpecDrafts.push({
      raw: spec,
      parentEntityId: parentEntity.id,
      childEntityIds,
    });
    specCountByParent.set(parentEntity.id, (specCountByParent.get(parentEntity.id) ?? 0) + 1);
  }

  const specializations: ConceptualSpecialization[] = resolvedSpecDrafts.map((draft) => ({
    id: draft.raw.id,
    parentEntityId: draft.parentEntityId,
    childEntityIds: draft.childEntityIds,
    total: !draft.raw.parcial,
    disjoint: (specCountByParent.get(draft.parentEntityId) ?? 1) === 1,
    position: draft.raw.position,
    ...(draft.raw.notes ? { notes: draft.raw.notes } : {}),
  }));

  if (invalidSpecCount > 0) {
    warnings.push(
      invalidSpecCount === 1
        ? '1 especialização desconectada foi ignorada.'
        : `${invalidSpecCount} especializações desconectadas foram ignoradas.`,
    );
  }

  if (hiddenAttrsEntityCount > 0) {
    warnings.push(
      hiddenAttrsEntityCount === 1
        ? '1 entidade continha lista de atributos ocultos do brModelo (não exibida no canvas).'
        : `${hiddenAttrsEntityCount} entidades continham listas de atributos ocultos do brModelo.`,
    );
  }

  if (danglingLigacoes > 0) {
    warnings.push(
      danglingLigacoes === 1
        ? '1 ligação solta ou incompatível foi ignorada.'
        : `${danglingLigacoes} ligações soltas ou incompatíveis foram ignoradas.`,
    );
  }

  if (missingIdCount > 0) {
    warnings.push(
      missingIdCount === 1
        ? '1 elemento sem atributo ID foi ignorado.'
        : `${missingIdCount} elementos sem atributo ID foram ignorados.`,
    );
  }

  if (duplicateIdCount > 0) {
    warnings.push(
      duplicateIdCount === 1
        ? '1 elemento com ID duplicado no XML foi ignorado.'
        : `${duplicateIdCount} elementos com IDs duplicados no XML foram ignorados.`,
    );
  }

  const unsupportedEntries = Array.from(unsupportedCounts.entries());
  const visibleUnsupported = unsupportedEntries.slice(0, MAX_UNSUPPORTED_TAG_WARNINGS);
  for (const [tag, count] of visibleUnsupported) {
    const label = UNSUPPORTED_TAG_LABELS.get(tag) ?? `elemento <${formatSafeDisplayToken(tag)}>`;
    warnings.push(
      count === 1
        ? `1 ${label} não suportado no NexoER foi ignorado.`
        : `${count} itens de ${label} não suportados no NexoER foram ignorados.`,
    );
  }
  if (unsupportedEntries.length > MAX_UNSUPPORTED_TAG_WARNINGS) {
    const remainingTypes = unsupportedEntries.length - MAX_UNSUPPORTED_TAG_WARNINGS;
    warnings.push(
      remainingTypes === 1
        ? 'Mais 1 tipo de elemento não suportado foi ignorado.'
        : `Mais ${remainingTypes} tipos de elementos não suportados foram ignorados.`,
    );
  }

  const entities: ConceptualEntity[] = Array.from(entitiesByXmlId.values()).map((e) => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    position: e.position,
    ...(e.associatedRelationshipId ? { associatedRelationshipId: e.associatedRelationshipId } : {}),
    ...(e.notes ? { notes: e.notes } : {}),
  }));

  const relationships: ConceptualRelationship[] = Array.from(relationshipsByXmlId.values()).map((r) => ({
    id: r.id,
    name: r.name,
    identifying: r.identifying,
    position: r.position,
    connections: r.connections,
    ...(r.notes ? { notes: r.notes } : {}),
  }));

  const now = options.nowIso ?? new Date().toISOString();
  let diagram: ConceptualDiagram = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: createId('diag'),
    name: sanitizeDiagramNameFromFilename(options.fallbackName),
    createdAt: now,
    updatedAt: now,
    ...(diagramNotes ? { notes: diagramNotes } : {}),
    entities,
    relationships,
    attributes: resolvedAttributes,
    specializations,
    ...(canvasNotes.length > 0 ? { canvasNotes } : {}),
  };

  if (countDiagramElements(diagram) > MAX_TOTAL_ELEMENTS) {
    return {
      ok: false,
      error: `O diagrama .brM3 excede o limite máximo suportado (${MAX_TOTAL_ELEMENTS} elementos).`,
    };
  }

  // Organiza os pirulitos de atributos na escadinha L limpa do NexoER
  // (no brModelo o Bounds do atributo engloba o texto inteiro, causando sobreposição)
  if (diagram.attributes.length > 0) {
    const encapsulatedRelIds = new Set<string>(
      diagram.entities
        .map((e) => (e.kind === 'associative' ? e.associatedRelationshipId : undefined))
        .filter((id): id is string => Boolean(id)),
    );
    for (const entity of diagram.entities) {
      diagram = autoArrangeAttributes(diagram, 'entity', entity.id, now);
    }
    for (const rel of diagram.relationships) {
      if (encapsulatedRelIds.has(rel.id)) continue;
      diagram = autoArrangeAttributes(diagram, 'relationship', rel.id, now);
    }
  }

  // Garante paridade estrita com as invariantes do schema .nexoer.json v1
  const verified = deserializeDiagram(serializeDiagram(diagram, { pretty: false }));
  if (!verified.ok) {
    return {
      ok: false,
      error: `Falha ao validar o diagrama convertido: ${verified.error}`,
    };
  }

  return {
    ok: true,
    diagram: verified.diagram,
    warnings,
    stats: {
      entities: verified.diagram.entities.length,
      relationships: verified.diagram.relationships.length,
      attributes: verified.diagram.attributes.length,
      specializations: verified.diagram.specializations.length,
      canvasNotes: verified.diagram.canvasNotes?.length ?? 0,
    },
  };
}
