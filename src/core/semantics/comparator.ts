import {
  formatCardinality,
  getAttributesOf,
  getEntityById,
  type AttributeOwnerKind,
  type Cardinality,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type ConceptualRelationship,
  type ConceptualSpecialization,
  type EntityKind,
  type RelationshipConnection,
} from '../model/diagram.ts';
import { describeCardinality } from './cardinalityReader.ts';
import { validateDiagram } from './validator.ts';

export type ComparisonCategory = 'entity' | 'attribute' | 'relationship' | 'specialization';
export type ComparisonStatus = 'match' | 'partial' | 'missing' | 'extra';

export interface ComparisonStudentTarget {
  readonly kind: 'entity' | 'attribute' | 'relationship' | 'specialization';
  readonly id: string;
}

export interface ComparisonItem {
  readonly id: string;
  readonly category: ComparisonCategory;
  readonly status: ComparisonStatus;
  readonly title: string;
  readonly details: string;
  readonly studentTarget?: ComparisonStudentTarget;
}

export interface ComparisonCategorySummary {
  readonly expected: number;
  readonly matched: number;
  readonly partial: number;
  readonly missing: number;
  readonly extra: number;
}

export interface DiagramComparisonSummary {
  readonly entities: ComparisonCategorySummary;
  readonly attributes: ComparisonCategorySummary;
  readonly relationships: ComparisonCategorySummary;
  readonly specializations: ComparisonCategorySummary;
  readonly totalExpected: number;
  readonly totalMatched: number;
  readonly totalPartial: number;
  readonly totalMissing: number;
  readonly totalExtra: number;
}

export interface DiagramComparisonReport {
  readonly studentDiagramName: string;
  readonly referenceDiagramName: string;
  readonly adherencePercent: number;
  readonly summary: DiagramComparisonSummary;
  readonly items: readonly ComparisonItem[];
  readonly studentValidationCount: number;
  readonly referenceValidationCount: number;
}

const ENTITY_KIND_LABELS: Record<EntityKind, string> = {
  strong: 'forte',
  weak: 'fraca',
  associative: 'associativa',
};

const INVARIABLE_PT_WORDS = new Set([
  'status',
  'pais',
  'mes',
  'lapis',
  'campus',
  'onibus',
  'gas',
  'virus',
  'atlas',
  'dados',
  'tenis',
  'cais',
  'pires',
  'oasis',
  'simples',
  'gratis',
  'biceps',
  'triceps',
  'torax',
  'juros',
  'ferias',
  'parabens',
  'cpf',
  'cnpj',
  'cep',
  'rg',
  'uf',
]);

const IRREGULAR_PT_PLURALS: Readonly<Record<string, string>> = {
  meses: 'mes',
  paises: 'pais',
  gases: 'gas',
  leis: 'lei',
  caes: 'cao',
  paes: 'pao',
  maes: 'mae',
  perfis: 'perfil',
  barris: 'barril',
  fuzis: 'fuzil',
  arvores: 'arvore',
};

const RES_KEEP_E_PATTERN = /(?:[tbfdgcpv]res|rres)$/;

/**
 * Normalização exata: separa camelCase/PascalCase, remove diacríticos (NFD),
 * converte para minúsculas PT-BR e unifica separadores (incluindo `e-mail` → `email`).
 */
export function normalizeExactName(raw: string): string {
  const splitCamel = raw
    .replace(/(?<![\p{L}\p{Nd}])e-mail(s?)(?![\p{L}\p{Nd}])/giu, (_, s: string) =>
      s ? 'emails' : 'email',
    )
    .replace(/([\p{Ll}\p{Nd}])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2');

  return splitCamel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[_\-/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularizePtWord(word: string): string {
  const irregular = IRREGULAR_PT_PLURALS[word];
  if (irregular !== undefined) {
    return irregular;
  }
  if (word.length <= 3 || INVARIABLE_PT_WORDS.has(word)) {
    return word;
  }
  if (word.endsWith('oes') && word.length > 4) {
    return `${word.slice(0, -3)}ao`;
  }
  if (word.endsWith('aes') && word.length > 4) {
    return `${word.slice(0, -3)}ao`;
  }
  if (word.endsWith('ns') && word.length > 3) {
    return `${word.slice(0, -2)}m`;
  }
  if (word.endsWith('eis') && word.length > 4) {
    return `${word.slice(0, -3)}el`;
  }
  if (word.endsWith('ais') && word.length > 4) {
    return `${word.slice(0, -3)}al`;
  }
  if (word.endsWith('ois') && word.length > 4) {
    return `${word.slice(0, -3)}ol`;
  }
  if (word.endsWith('zes') && word.length > 4) {
    return word.slice(0, -2);
  }
  if (word.endsWith('res') && word.length > 4) {
    if (RES_KEEP_E_PATTERN.test(word)) {
      return word.slice(0, -1);
    }
    return word.slice(0, -2);
  }
  if (
    word.endsWith('s') &&
    !word.endsWith('ss') &&
    !word.endsWith('us') &&
    !word.endsWith('is')
  ) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Normalização flexível PT-BR conservadora (plural/singular com exceções invariáveis e irregulares).
 */
export function normalizeFlexibleName(raw: string): string {
  const exact = normalizeExactName(raw);
  if (!exact) return '';
  return exact.split(' ').map(singularizePtWord).join(' ');
}

interface NamedMatch<T> {
  readonly ref: T;
  readonly stu: T;
  readonly matchType: 'exact' | 'flexible';
}

function matchByNameOneToOne<T extends { readonly id: string; readonly name: string }>(
  refItems: readonly T[],
  stuItems: readonly T[],
): {
  readonly matched: readonly NamedMatch<T>[];
  readonly unmatchedRef: readonly T[];
  readonly unmatchedStu: readonly T[];
} {
  const matched: NamedMatch<T>[] = [];
  const usedRef = new Set<string>();
  const usedStu = new Set<string>();

  // Passo 1: match exato normalizado (ignora chaves vazias)
  const stuExactBuckets = new Map<string, T[]>();
  for (const stu of stuItems) {
    const key = normalizeExactName(stu.name);
    if (!key) continue;
    const list = stuExactBuckets.get(key) ?? [];
    list.push(stu);
    stuExactBuckets.set(key, list);
  }

  for (const ref of refItems) {
    const key = normalizeExactName(ref.name);
    if (!key) continue;
    const bucket = stuExactBuckets.get(key);
    const candidate = bucket?.find((s) => !usedStu.has(s.id));
    if (candidate) {
      usedRef.add(ref.id);
      usedStu.add(candidate.id);
      matched.push({ ref, stu: candidate, matchType: 'exact' });
    }
  }

  // Passo 2: match flexível PT-BR nos restantes
  const stuFlexBuckets = new Map<string, T[]>();
  for (const stu of stuItems) {
    if (usedStu.has(stu.id)) continue;
    const key = normalizeFlexibleName(stu.name);
    if (!key) continue;
    const list = stuFlexBuckets.get(key) ?? [];
    list.push(stu);
    stuFlexBuckets.set(key, list);
  }

  for (const ref of refItems) {
    if (usedRef.has(ref.id)) continue;
    const key = normalizeFlexibleName(ref.name);
    if (!key) continue;
    const bucket = stuFlexBuckets.get(key);
    const candidate = bucket?.find((s) => !usedStu.has(s.id));
    if (candidate) {
      usedRef.add(ref.id);
      usedStu.add(candidate.id);
      matched.push({ ref, stu: candidate, matchType: 'flexible' });
    }
  }

  return {
    matched,
    unmatchedRef: refItems.filter((r) => !usedRef.has(r.id)),
    unmatchedStu: stuItems.filter((s) => !usedStu.has(s.id)),
  };
}

function sameCardinality(a: Cardinality, b: Cardinality): boolean {
  return a.min === b.min && a.max === b.max;
}

function describeAttributeFlags(attr: ConceptualAttribute, isComposite: boolean): string[] {
  const tags: string[] = [];
  if (attr.isIdentifier) tags.push('identificador (chave)');
  if (attr.isPartialKey) tags.push('chave parcial');
  if (isComposite) tags.push('composto');
  if (attr.isMultivalued) tags.push('multivalorado');
  if (attr.isDerived) tags.push('derivado');
  if (attr.isOptional) tags.push('opcional');
  return tags;
}

function collectAttributesForOwners(
  diagram: ConceptualDiagram,
  owners: readonly { readonly id: string; readonly kind: AttributeOwnerKind }[],
): readonly ConceptualAttribute[] {
  const result: ConceptualAttribute[] = [];
  const seen = new Set<string>();
  for (const owner of owners) {
    for (const attr of getAttributesOf(diagram, owner.id, owner.kind)) {
      if (!seen.has(attr.id)) {
        seen.add(attr.id);
        result.push(attr);
      }
    }
  }
  return result;
}

function emitMissingAttributeTree(
  refDiagram: ConceptualDiagram,
  refAttrs: readonly ConceptualAttribute[],
  ownerLabel: string,
  items: ComparisonItem[],
  visitedRef: Set<string>,
): void {
  for (const refAttr of refAttrs) {
    if (visitedRef.has(refAttr.id)) continue;
    visitedRef.add(refAttr.id);
    const refSub = getAttributesOf(refDiagram, refAttr.id, 'attribute');
    const tags = describeAttributeFlags(refAttr, refSub.length > 0);
    const tagText = tags.length > 0 ? ` (${tags.join(', ')})` : '';
    items.push({
      id: `attr-missing-${refAttr.id}`,
      category: 'attribute',
      status: 'missing',
      title: `${ownerLabel}.${refAttr.name}`,
      details: `Atributo esperado no gabarito${tagText} não encontrado em ${ownerLabel}.`,
    });
    if (refSub.length > 0) {
      emitMissingAttributeTree(
        refDiagram,
        refSub,
        `${ownerLabel}.${refAttr.name}`,
        items,
        visitedRef,
      );
    }
  }
}

function compareAttributeLists(
  refDiagram: ConceptualDiagram,
  stuDiagram: ConceptualDiagram,
  refAttrs: readonly ConceptualAttribute[],
  stuAttrs: readonly ConceptualAttribute[],
  ownerLabel: string,
  items: ComparisonItem[],
  visitedRef: Set<string>,
  visitedStu: Set<string>,
): void {
  const filteredRef = refAttrs.filter((a) => !visitedRef.has(a.id));
  const filteredStu = stuAttrs.filter((a) => !visitedStu.has(a.id));

  const { matched, unmatchedRef, unmatchedStu } = matchByNameOneToOne(filteredRef, filteredStu);

  for (const pair of matched) {
    visitedRef.add(pair.ref.id);
    visitedStu.add(pair.stu.id);

    const refSub = getAttributesOf(refDiagram, pair.ref.id, 'attribute');
    const stuSub = getAttributesOf(stuDiagram, pair.stu.id, 'attribute');
    const refIsComposite = refSub.length > 0;
    const stuIsComposite = stuSub.length > 0;

    const diffs: string[] = [];
    if (pair.ref.isIdentifier !== pair.stu.isIdentifier) {
      diffs.push(
        pair.ref.isIdentifier
          ? 'deveria ser identificador (chave)'
          : 'marcado como identificador, mas não é chave no gabarito',
      );
    }
    if (pair.ref.isPartialKey !== pair.stu.isPartialKey) {
      diffs.push(
        pair.ref.isPartialKey
          ? 'deveria ser chave parcial'
          : 'marcado como chave parcial sem necessidade',
      );
    }
    if (pair.ref.isMultivalued !== pair.stu.isMultivalued) {
      diffs.push(
        pair.ref.isMultivalued ? 'deveria ser multivalorado' : 'marcado como multivalorado',
      );
    }
    if (pair.ref.isDerived !== pair.stu.isDerived) {
      diffs.push(pair.ref.isDerived ? 'deveria ser derivado' : 'marcado como derivado');
    }
    if (pair.ref.isOptional !== pair.stu.isOptional) {
      diffs.push(pair.ref.isOptional ? 'deveria ser opcional' : 'marcado como opcional');
    }
    if (refIsComposite !== stuIsComposite) {
      diffs.push(
        refIsComposite
          ? 'no gabarito é atributo composto (com subatributos)'
          : 'modelado como composto, mas é simples no gabarito',
      );
    }

    const flexNote =
      pair.matchType === 'flexible'
        ? ` (casado por nome equivalente: "${pair.stu.name}" ↔ "${pair.ref.name}")`
        : '';

    if (diffs.length === 0) {
      items.push({
        id: `attr-match-${pair.ref.id}`,
        category: 'attribute',
        status: 'match',
        title: `${ownerLabel}.${pair.ref.name}`,
        details: `Atributo encontrado com as mesmas propriedades${flexNote}.`,
        studentTarget: { kind: 'attribute', id: pair.stu.id },
      });
    } else {
      items.push({
        id: `attr-partial-${pair.ref.id}`,
        category: 'attribute',
        status: 'partial',
        title: `${ownerLabel}.${pair.ref.name}`,
        details: `Atributo presente${flexNote}, mas com diferença: ${diffs.join('; ')}.`,
        studentTarget: { kind: 'attribute', id: pair.stu.id },
      });
    }

    if (refIsComposite || stuIsComposite) {
      compareAttributeLists(
        refDiagram,
        stuDiagram,
        refSub,
        stuSub,
        `${ownerLabel}.${pair.ref.name}`,
        items,
        visitedRef,
        visitedStu,
      );
    }
  }

  emitMissingAttributeTree(refDiagram, unmatchedRef, ownerLabel, items, visitedRef);

  for (const stuAttr of unmatchedStu) {
    visitedStu.add(stuAttr.id);
    items.push({
      id: `attr-extra-${stuAttr.id}`,
      category: 'attribute',
      status: 'extra',
      title: `${ownerLabel}.${stuAttr.name}`,
      details: `Atributo adicional modelado em ${ownerLabel} (não consta no gabarito).`,
      studentTarget: { kind: 'attribute', id: stuAttr.id },
    });
  }
}

function getMappedParticipantCounts(
  rel: ConceptualRelationship,
  entityToRefId: ReadonlyMap<string, string>,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const conn of rel.connections) {
    const mapped = entityToRefId.get(conn.entityId);
    if (!mapped) continue;
    counts.set(mapped, (counts.get(mapped) ?? 0) + 1);
  }
  return counts;
}

function multisetIntersectionSize(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number {
  let total = 0;
  for (const [key, countA] of a) {
    const countB = b.get(key) ?? 0;
    total += Math.min(countA, countB);
  }
  return total;
}

function multisetEquals(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, countA] of a) {
    if (b.get(key) !== countA) return false;
  }
  return true;
}

function permutations<T>(arr: readonly T[]): T[][] {
  if (arr.length <= 1) return [[...arr]];
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i++) {
    const current = arr[i]!;
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const perm of permutations(rest)) {
      result.push([current, ...perm]);
    }
  }
  return result;
}

function connectionDiffCost(a: RelationshipConnection, b: RelationshipConnection): number {
  let cost = 0;
  if (!sameCardinality(a.cardinality, b.cardinality)) {
    cost += 2;
  }
  const roleA = normalizeFlexibleName(a.role ?? '');
  const roleB = normalizeFlexibleName(b.role ?? '');
  if (roleA && roleB && roleA !== roleB) {
    cost += 1;
  } else if ((roleA && !roleB) || (!roleA && roleB)) {
    cost += 0.5;
  }
  return cost;
}

function pairConnectionsForSameEntity(
  refConns: readonly RelationshipConnection[],
  stuConns: readonly RelationshipConnection[],
): {
  readonly pairs: readonly { readonly ref: RelationshipConnection; readonly stu: RelationshipConnection }[];
  readonly unmatchedRef: readonly RelationshipConnection[];
  readonly unmatchedStu: readonly RelationshipConnection[];
} {
  const pairs: { ref: RelationshipConnection; stu: RelationshipConnection }[] = [];
  const usedRef = new Set<string>();
  const usedStu = new Set<string>();

  // 1. Casar primeiro por papel normalizado
  for (const refC of refConns) {
    const refRole = normalizeFlexibleName(refC.role ?? '');
    if (!refRole) continue;
    const candidate = stuConns.find(
      (s) => !usedStu.has(s.id) && normalizeFlexibleName(s.role ?? '') === refRole,
    );
    if (candidate) {
      usedRef.add(refC.id);
      usedStu.add(candidate.id);
      pairs.push({ ref: refC, stu: candidate });
    }
  }

  const remRef = refConns.filter((c) => !usedRef.has(c.id));
  const remStu = stuConns.filter((c) => !usedStu.has(c.id));

  if (remRef.length > 0 && remStu.length > 0) {
    const k = Math.min(remRef.length, remStu.length);
    if (remRef.length <= 4 && remStu.length <= 4) {
      if (remRef.length <= remStu.length) {
        const perms = permutations(remStu);
        let bestCost = Number.POSITIVE_INFINITY;
        let bestPerm: RelationshipConnection[] = perms[0]!;
        for (const perm of perms) {
          let cost = 0;
          for (let i = 0; i < k; i++) {
            cost += connectionDiffCost(remRef[i]!, perm[i]!);
          }
          if (cost < bestCost) {
            bestCost = cost;
            bestPerm = perm;
          }
        }
        for (let i = 0; i < k; i++) {
          usedRef.add(remRef[i]!.id);
          usedStu.add(bestPerm[i]!.id);
          pairs.push({ ref: remRef[i]!, stu: bestPerm[i]! });
        }
      } else {
        // Quando remRef.length > remStu.length, permuta remRef para testar todos os subconjuntos
        const perms = permutations(remRef);
        let bestCost = Number.POSITIVE_INFINITY;
        let bestPerm: RelationshipConnection[] = perms[0]!;
        for (const perm of perms) {
          let cost = 0;
          for (let i = 0; i < k; i++) {
            cost += connectionDiffCost(perm[i]!, remStu[i]!);
          }
          if (cost < bestCost) {
            bestCost = cost;
            bestPerm = perm;
          }
        }
        for (let i = 0; i < k; i++) {
          usedRef.add(bestPerm[i]!.id);
          usedStu.add(remStu[i]!.id);
          pairs.push({ ref: bestPerm[i]!, stu: remStu[i]! });
        }
      }
    } else {
      // Fallback guloso para k > 4
      const localUsedStu = new Set<string>();
      for (const r of remRef) {
        let bestS: RelationshipConnection | undefined;
        let bestCost = Number.POSITIVE_INFINITY;
        for (const s of remStu) {
          if (localUsedStu.has(s.id)) continue;
          const cost = connectionDiffCost(r, s);
          if (cost < bestCost) {
            bestCost = cost;
            bestS = s;
          }
        }
        if (bestS) {
          usedRef.add(r.id);
          usedStu.add(bestS.id);
          localUsedStu.add(bestS.id);
          pairs.push({ ref: r, stu: bestS });
        }
      }
    }
  }

  return {
    pairs,
    unmatchedRef: refConns.filter((c) => !usedRef.has(c.id)),
    unmatchedStu: stuConns.filter((c) => !usedStu.has(c.id)),
  };
}

function computeConnectionCompatibilityBonus(
  refRel: ConceptualRelationship,
  stuRel: ConceptualRelationship,
  stuEntityIdToRefId: ReadonlyMap<string, string>,
): number {
  const refByEntity = new Map<string, RelationshipConnection[]>();
  for (const c of refRel.connections) {
    const list = refByEntity.get(c.entityId) ?? [];
    list.push(c);
    refByEntity.set(c.entityId, list);
  }
  const stuByRefEntity = new Map<string, RelationshipConnection[]>();
  for (const c of stuRel.connections) {
    const mapped = stuEntityIdToRefId.get(c.entityId);
    if (!mapped) continue;
    const list = stuByRefEntity.get(mapped) ?? [];
    list.push(c);
    stuByRefEntity.set(mapped, list);
  }

  let matchedConns = 0;
  let totalConns = 0;
  for (const [refEntId, refConns] of refByEntity) {
    totalConns += refConns.length;
    const stuConns = stuByRefEntity.get(refEntId) ?? [];
    const paired = pairConnectionsForSameEntity(refConns, stuConns);
    for (const p of paired.pairs) {
      if (sameCardinality(p.ref.cardinality, p.stu.cardinality)) {
        matchedConns += 1;
      }
    }
  }
  if (totalConns === 0) return 0;
  // Bônus de até +14 pontos (menor que nome exato +25, mas desempata múltiplos relacionamentos)
  return Math.round((matchedConns / totalConns) * 14);
}

function summarizeCategory(
  items: readonly ComparisonItem[],
  category: ComparisonCategory,
): ComparisonCategorySummary {
  let matched = 0;
  let partial = 0;
  let missing = 0;
  let extra = 0;

  for (const item of items) {
    if (item.category !== category) continue;
    if (item.status === 'match') matched++;
    else if (item.status === 'partial') partial++;
    else if (item.status === 'missing') missing++;
    else if (item.status === 'extra') extra++;
  }

  return {
    expected: matched + partial + missing,
    matched,
    partial,
    missing,
    extra,
  };
}

function isManyToManyRelationship(rel: ConceptualRelationship): boolean {
  if (rel.connections.length < 2) return false;
  const maxNCount = rel.connections.filter((c) => c.cardinality.max === 'n').length;
  return maxNCount >= 2;
}

/**
 * Compara o diagrama do aluno com um diagrama de referência (gabarito),
 * produzindo um relatório didático estruturado e sem notas punitivas.
 */
export function compareDiagrams(
  studentDiagram: ConceptualDiagram,
  referenceDiagram: ConceptualDiagram,
): DiagramComparisonReport {
  const items: ComparisonItem[] = [];

  // 1. Entidades (1-para-1 em 2 passes: exato -> flexível PT-BR)
  const entityMatch = matchByNameOneToOne(referenceDiagram.entities, studentDiagram.entities);
  const stuEntityIdToRefId = new Map<string, string>();
  const refEntitySelfMap = new Map<string, string>();

  for (const refEnt of referenceDiagram.entities) {
    refEntitySelfMap.set(refEnt.id, refEnt.id);
  }

  const visitedRefAttrs = new Set<string>();
  const visitedStuAttrs = new Set<string>();
  // Pares específicos (refRelId::stuRelId) cujos atributos já foram comparados via entidade associativa
  const coveredRelAttrPairs = new Set<string>();
  // Relacionamentos já cobertos como equivalência parcial (evita dupla contagem no passo 2)
  const skipRefRelsInStep2 = new Set<string>();
  const skipStuRelsInStep2 = new Set<string>();

  const refEncapsulatedRelIds = new Set<string>();
  for (const e of referenceDiagram.entities) {
    if (e.kind === 'associative' && e.associatedRelationshipId) {
      refEncapsulatedRelIds.add(e.associatedRelationshipId);
    }
  }
  const stuEncapsulatedRelIds = new Set<string>();
  for (const e of studentDiagram.entities) {
    if (e.kind === 'associative' && e.associatedRelationshipId) {
      stuEncapsulatedRelIds.add(e.associatedRelationshipId);
    }
  }

  for (const pair of entityMatch.matched) {
    stuEntityIdToRefId.set(pair.stu.id, pair.ref.id);

    const flexNote =
      pair.matchType === 'flexible'
        ? ` (casada por nome equivalente: "${pair.stu.name}" ↔ "${pair.ref.name}")`
        : '';

    if (pair.ref.kind === pair.stu.kind) {
      items.push({
        id: `ent-match-${pair.ref.id}`,
        category: 'entity',
        status: 'match',
        title: pair.ref.name,
        details: `Entidade ${ENTITY_KIND_LABELS[pair.ref.kind]} encontrada${flexNote}.`,
        studentTarget: { kind: 'entity', id: pair.stu.id },
      });
    } else {
      items.push({
        id: `ent-partial-${pair.ref.id}`,
        category: 'entity',
        status: 'partial',
        title: pair.ref.name,
        details: `Entidade encontrada${flexNote}, mas o tipo diverge: esperada ${ENTITY_KIND_LABELS[pair.ref.kind]}, modelada como ${ENTITY_KIND_LABELS[pair.stu.kind]}.`,
        studentTarget: { kind: 'entity', id: pair.stu.id },
      });
    }

    const refOwners: { id: string; kind: AttributeOwnerKind }[] = [
      { id: pair.ref.id, kind: 'entity' },
    ];
    if (pair.ref.kind === 'associative' && pair.ref.associatedRelationshipId) {
      refOwners.push({ id: pair.ref.associatedRelationshipId, kind: 'relationship' });
    }

    const stuOwners: { id: string; kind: AttributeOwnerKind }[] = [
      { id: pair.stu.id, kind: 'entity' },
    ];
    if (pair.stu.kind === 'associative' && pair.stu.associatedRelationshipId) {
      stuOwners.push({ id: pair.stu.associatedRelationshipId, kind: 'relationship' });
    }

    if (
      pair.ref.kind === 'associative' &&
      pair.ref.associatedRelationshipId &&
      pair.stu.kind === 'associative' &&
      pair.stu.associatedRelationshipId
    ) {
      coveredRelAttrPairs.add(
        `${pair.ref.associatedRelationshipId}::${pair.stu.associatedRelationshipId}`,
      );
    }

    compareAttributeLists(
      referenceDiagram,
      studentDiagram,
      collectAttributesForOwners(referenceDiagram, refOwners),
      collectAttributesForOwners(studentDiagram, stuOwners),
      pair.ref.name,
      items,
      visitedRefAttrs,
      visitedStuAttrs,
    );
  }

  // 1b. Emparelhar associativa ↔ associativa não casadas por nome usando participantes dos relacionamentos encapsulados
  const matchedUnmatchedRefAssoc = new Set<string>();
  const matchedUnmatchedStuAssoc = new Set<string>();

  for (const refEnt of entityMatch.unmatchedRef) {
    if (refEnt.kind !== 'associative' || !refEnt.associatedRelationshipId) continue;
    const refAssocRel = referenceDiagram.relationships.find(
      (r) => r.id === refEnt.associatedRelationshipId,
    );
    if (!refAssocRel || refAssocRel.connections.length < 2) continue;
    const refParts = getMappedParticipantCounts(refAssocRel, refEntitySelfMap);

    const matchingStuAssoc = entityMatch.unmatchedStu.find((stuEnt) => {
      if (
        matchedUnmatchedStuAssoc.has(stuEnt.id) ||
        stuEnt.kind !== 'associative' ||
        !stuEnt.associatedRelationshipId
      ) {
        return false;
      }
      const stuAssocRel = studentDiagram.relationships.find(
        (r) => r.id === stuEnt.associatedRelationshipId,
      );
      if (!stuAssocRel || stuAssocRel.connections.length !== refAssocRel.connections.length) {
        return false;
      }
      const stuParts = getMappedParticipantCounts(stuAssocRel, stuEntityIdToRefId);
      return multisetEquals(refParts, stuParts);
    });

    if (matchingStuAssoc && matchingStuAssoc.associatedRelationshipId) {
      matchedUnmatchedRefAssoc.add(refEnt.id);
      matchedUnmatchedStuAssoc.add(matchingStuAssoc.id);
      stuEntityIdToRefId.set(matchingStuAssoc.id, refEnt.id);
      coveredRelAttrPairs.add(
        `${refEnt.associatedRelationshipId}::${matchingStuAssoc.associatedRelationshipId}`,
      );

      items.push({
        id: `ent-match-assoc-${refEnt.id}`,
        category: 'entity',
        status: 'match',
        title: refEnt.name,
        details: `Entidade associativa encontrada com os mesmos participantes (no seu modelo: "${matchingStuAssoc.name}").`,
        studentTarget: { kind: 'entity', id: matchingStuAssoc.id },
      });

      compareAttributeLists(
        referenceDiagram,
        studentDiagram,
        collectAttributesForOwners(referenceDiagram, [
          { id: refEnt.id, kind: 'entity' },
          { id: refEnt.associatedRelationshipId, kind: 'relationship' },
        ]),
        collectAttributesForOwners(studentDiagram, [
          { id: matchingStuAssoc.id, kind: 'entity' },
          { id: matchingStuAssoc.associatedRelationshipId, kind: 'relationship' },
        ]),
        refEnt.name,
        items,
        visitedRefAttrs,
        visitedStuAttrs,
      );
    }
  }

  // 1c. Fallback: entidade associativa no gabarito ↔ relacionamento N:M não encapsulado no aluno
  const usedStuRelForAssocFallback = new Set<string>();
  for (const refEnt of entityMatch.unmatchedRef) {
    if (matchedUnmatchedRefAssoc.has(refEnt.id)) continue;

    let equivalentStuRel: ConceptualRelationship | undefined;
    if (refEnt.kind === 'associative' && refEnt.associatedRelationshipId) {
      const refAssocRel = referenceDiagram.relationships.find(
        (r) => r.id === refEnt.associatedRelationshipId,
      );
      if (
        refAssocRel &&
        refAssocRel.connections.length >= 2 &&
        isManyToManyRelationship(refAssocRel)
      ) {
        const refParts = getMappedParticipantCounts(refAssocRel, refEntitySelfMap);
        const otherNonEncapRefNames = new Set(
          referenceDiagram.relationships
            .filter((r) => {
              if (r.id === refAssocRel.id || refEncapsulatedRelIds.has(r.id)) return false;
              if (r.connections.length !== refAssocRel.connections.length) return false;
              return multisetEquals(getMappedParticipantCounts(r, refEntitySelfMap), refParts);
            })
            .map((r) => normalizeFlexibleName(r.name))
            .filter((n) => n.length > 0),
        );

        const candidates = studentDiagram.relationships.filter((stuRel) => {
          if (
            usedStuRelForAssocFallback.has(stuRel.id) ||
            stuEncapsulatedRelIds.has(stuRel.id) ||
            !isManyToManyRelationship(stuRel) ||
            stuRel.connections.length !== refAssocRel.connections.length
          ) {
            return false;
          }
          const stuParts = getMappedParticipantCounts(stuRel, stuEntityIdToRefId);
          if (!multisetEquals(refParts, stuParts)) return false;
          // Não rouba um N:M do aluno que casa pelo nome com outro N:M não encapsulado do gabarito
          const stuName = normalizeFlexibleName(stuRel.name);
          if (stuName && otherNonEncapRefNames.has(stuName)) {
            return false;
          }
          return true;
        });

        const refEntFlex = normalizeFlexibleName(refEnt.name);
        const refRelFlex = normalizeFlexibleName(refAssocRel.name);
        equivalentStuRel =
          candidates.find((c) => {
            const cName = normalizeFlexibleName(c.name);
            return (
              cName.length > 0 && (cName === refEntFlex || cName === refRelFlex)
            );
          }) ?? candidates[0];
      }
    }

    if (equivalentStuRel && refEnt.associatedRelationshipId) {
      usedStuRelForAssocFallback.add(equivalentStuRel.id);
      coveredRelAttrPairs.add(`${refEnt.associatedRelationshipId}::${equivalentStuRel.id}`);
      skipRefRelsInStep2.add(refEnt.associatedRelationshipId);
      skipStuRelsInStep2.add(equivalentStuRel.id);

      items.push({
        id: `ent-partial-assoc-${refEnt.id}`,
        category: 'entity',
        status: 'partial',
        title: refEnt.name,
        details: `No gabarito é entidade associativa; no seu modelo foi representada pelo relacionamento N:M "${equivalentStuRel.name}" (equivalência parcial).`,
        studentTarget: { kind: 'relationship', id: equivalentStuRel.id },
      });

      compareAttributeLists(
        referenceDiagram,
        studentDiagram,
        collectAttributesForOwners(referenceDiagram, [
          { id: refEnt.id, kind: 'entity' },
          { id: refEnt.associatedRelationshipId, kind: 'relationship' },
        ]),
        collectAttributesForOwners(studentDiagram, [
          { id: equivalentStuRel.id, kind: 'relationship' },
        ]),
        refEnt.name,
        items,
        visitedRefAttrs,
        visitedStuAttrs,
      );
    } else {
      items.push({
        id: `ent-missing-${refEnt.id}`,
        category: 'entity',
        status: 'missing',
        title: refEnt.name,
        details: `Entidade ${ENTITY_KIND_LABELS[refEnt.kind]} esperada no gabarito não encontrada.`,
      });
    }
  }

  // 1d. Fallback simétrico: relacionamento N:M não encapsulado no gabarito ↔ entidade associativa no aluno
  const usedRefRelForAssocFallback = new Set<string>();
  for (const stuEnt of entityMatch.unmatchedStu) {
    if (matchedUnmatchedStuAssoc.has(stuEnt.id)) continue;

    let matchedRefNtoM: ConceptualRelationship | undefined;
    if (stuEnt.kind === 'associative' && stuEnt.associatedRelationshipId) {
      const stuAssocRel = studentDiagram.relationships.find(
        (r) => r.id === stuEnt.associatedRelationshipId,
      );
      if (
        stuAssocRel &&
        stuAssocRel.connections.length >= 2 &&
        isManyToManyRelationship(stuAssocRel)
      ) {
        const stuParts = getMappedParticipantCounts(stuAssocRel, stuEntityIdToRefId);
        const otherNonEncapStuNames = new Set(
          studentDiagram.relationships
            .filter((r) => {
              if (r.id === stuAssocRel.id || stuEncapsulatedRelIds.has(r.id)) return false;
              if (r.connections.length !== stuAssocRel.connections.length) return false;
              return multisetEquals(getMappedParticipantCounts(r, stuEntityIdToRefId), stuParts);
            })
            .map((r) => normalizeFlexibleName(r.name))
            .filter((n) => n.length > 0),
        );

        const candidates = referenceDiagram.relationships.filter((refRel) => {
          if (
            usedRefRelForAssocFallback.has(refRel.id) ||
            refEncapsulatedRelIds.has(refRel.id) ||
            !isManyToManyRelationship(refRel) ||
            refRel.connections.length !== stuAssocRel.connections.length
          ) {
            return false;
          }
          const refParts = getMappedParticipantCounts(refRel, refEntitySelfMap);
          if (!multisetEquals(refParts, stuParts)) return false;
          // Não rouba um N:M do gabarito que já tem correspondente de mesmo nome no aluno
          const refName = normalizeFlexibleName(refRel.name);
          if (refName && otherNonEncapStuNames.has(refName)) {
            return false;
          }
          return true;
        });

        const stuEntFlex = normalizeFlexibleName(stuEnt.name);
        const stuRelFlex = normalizeFlexibleName(stuAssocRel.name);
        matchedRefNtoM =
          candidates.find((c) => {
            const cName = normalizeFlexibleName(c.name);
            return (
              cName.length > 0 && (cName === stuEntFlex || cName === stuRelFlex)
            );
          }) ?? candidates[0];
      }
    }

    if (matchedRefNtoM && stuEnt.associatedRelationshipId) {
      usedRefRelForAssocFallback.add(matchedRefNtoM.id);
      coveredRelAttrPairs.add(`${matchedRefNtoM.id}::${stuEnt.associatedRelationshipId}`);
      skipRefRelsInStep2.add(matchedRefNtoM.id);
      skipStuRelsInStep2.add(stuEnt.associatedRelationshipId);

      items.push({
        id: `rel-partial-assoc-${matchedRefNtoM.id}`,
        category: 'relationship',
        status: 'partial',
        title: matchedRefNtoM.name,
        details: `No gabarito é relacionamento N:M; no seu modelo foi representada pela entidade associativa "${stuEnt.name}" (equivalência parcial).`,
        studentTarget: { kind: 'entity', id: stuEnt.id },
      });

      compareAttributeLists(
        referenceDiagram,
        studentDiagram,
        collectAttributesForOwners(referenceDiagram, [
          { id: matchedRefNtoM.id, kind: 'relationship' },
        ]),
        collectAttributesForOwners(studentDiagram, [
          { id: stuEnt.id, kind: 'entity' },
          { id: stuEnt.associatedRelationshipId, kind: 'relationship' },
        ]),
        matchedRefNtoM.name,
        items,
        visitedRefAttrs,
        visitedStuAttrs,
      );
    } else {
      items.push({
        id: `ent-extra-${stuEnt.id}`,
        category: 'entity',
        status: 'extra',
        title: stuEnt.name,
        details: `Entidade adicional modelada (${ENTITY_KIND_LABELS[stuEnt.kind]}), não prevista no gabarito.`,
        studentTarget: { kind: 'entity', id: stuEnt.id },
      });
    }
  }

  // 2. Relacionamentos (matching 1-para-1 priorizando multiconjunto de participantes + nome + cardinalidades)
  const relCandidates: {
    ref: ConceptualRelationship;
    stu: ConceptualRelationship;
    score: number;
  }[] = [];

  for (const refRel of referenceDiagram.relationships) {
    if (skipRefRelsInStep2.has(refRel.id)) continue;
    const refParts = getMappedParticipantCounts(refRel, refEntitySelfMap);
    const refTotal = refRel.connections.length;

    for (const stuRel of studentDiagram.relationships) {
      if (skipStuRelsInStep2.has(stuRel.id)) continue;
      const stuParts = getMappedParticipantCounts(stuRel, stuEntityIdToRefId);
      const overlap = multisetIntersectionSize(refParts, stuParts);
      const refExact = normalizeExactName(refRel.name);
      const stuExact = normalizeExactName(stuRel.name);
      const exactName = refExact.length > 0 && refExact === stuExact;
      const refFlex = normalizeFlexibleName(refRel.name);
      const stuFlex = normalizeFlexibleName(stuRel.name);
      const flexName = refFlex.length > 0 && refFlex === stuFlex;

      if (refTotal >= 2 && overlap < 2) {
        continue;
      }
      if (refTotal === 1 && overlap < 1) {
        continue;
      }
      if (refTotal === 0 && !exactName && !flexName) {
        continue;
      }

      let score = overlap * 100;
      if (multisetEquals(refParts, stuParts) && refTotal === stuRel.connections.length) {
        score += 50;
      }
      if (exactName) score += 25;
      else if (flexName) score += 15;
      score += computeConnectionCompatibilityBonus(refRel, stuRel, stuEntityIdToRefId);
      if (refRel.identifying === stuRel.identifying) score += 5;

      relCandidates.push({ ref: refRel, stu: stuRel, score });
    }
  }

  relCandidates.sort((a, b) => b.score - a.score);
  const usedRefRels = new Set<string>(skipRefRelsInStep2);
  const usedStuRels = new Set<string>(skipStuRelsInStep2);
  const matchedRels: { ref: ConceptualRelationship; stu: ConceptualRelationship }[] = [];

  for (const cand of relCandidates) {
    if (usedRefRels.has(cand.ref.id) || usedStuRels.has(cand.stu.id)) continue;
    usedRefRels.add(cand.ref.id);
    usedStuRels.add(cand.stu.id);
    matchedRels.push({ ref: cand.ref, stu: cand.stu });
  }

  for (const { ref: refRel, stu: stuRel } of matchedRels) {
    const diffs: string[] = [];

    if (refRel.identifying !== stuRel.identifying) {
      diffs.push(
        refRel.identifying
          ? 'deveria ser relacionamento identificador (entidade fraca)'
          : 'marcado como identificador, mas é normal no gabarito',
      );
    }

    const refByEntity = new Map<string, RelationshipConnection[]>();
    for (const c of refRel.connections) {
      const list = refByEntity.get(c.entityId) ?? [];
      list.push(c);
      refByEntity.set(c.entityId, list);
    }

    const stuByRefEntity = new Map<string, RelationshipConnection[]>();
    const stuUnmappedConns: RelationshipConnection[] = [];
    for (const c of stuRel.connections) {
      const mapped = stuEntityIdToRefId.get(c.entityId);
      if (!mapped) {
        stuUnmappedConns.push(c);
        continue;
      }
      const list = stuByRefEntity.get(mapped) ?? [];
      list.push(c);
      stuByRefEntity.set(mapped, list);
    }

    for (const [refEntId, refConns] of refByEntity) {
      const entName = getEntityById(referenceDiagram, refEntId)?.name ?? refEntId;
      const stuConns = stuByRefEntity.get(refEntId) ?? [];
      const paired = pairConnectionsForSameEntity(refConns, stuConns);

      for (const p of paired.pairs) {
        if (!sameCardinality(p.ref.cardinality, p.stu.cardinality)) {
          const roleHint = p.ref.role ? ` (${p.ref.role})` : '';
          diffs.push(
            `cardinalidade em ${entName}${roleHint}: esperada ${formatCardinality(p.ref.cardinality)} (${describeCardinality(p.ref.cardinality)}), encontrada ${formatCardinality(p.stu.cardinality)}`,
          );
        }
      }
      for (const missingConn of paired.unmatchedRef) {
        const roleHint = missingConn.role ? ` (${missingConn.role})` : '';
        diffs.push(
          `falta ligação com ${entName}${roleHint} ${formatCardinality(missingConn.cardinality)}`,
        );
      }
      for (const extraConn of paired.unmatchedStu) {
        const roleHint = extraConn.role ? ` (${extraConn.role})` : '';
        diffs.push(
          `ligação extra com ${entName}${roleHint} ${formatCardinality(extraConn.cardinality)}`,
        );
      }
    }

    for (const [mappedRefId, stuConns] of stuByRefEntity) {
      if (refByEntity.has(mappedRefId)) continue;
      const entName = getEntityById(referenceDiagram, mappedRefId)?.name ?? mappedRefId;
      diffs.push(`participante extra: ${entName} (${stuConns.length} ligação(ões))`);
    }
    for (const unmapped of stuUnmappedConns) {
      const entName = getEntityById(studentDiagram, unmapped.entityId)?.name ?? unmapped.entityId;
      diffs.push(`participante não previsto no gabarito: ${entName}`);
    }

    const nameNote =
      normalizeFlexibleName(refRel.name) !== normalizeFlexibleName(stuRel.name)
        ? ` (no seu modelo: "${stuRel.name}")`
        : '';

    if (diffs.length === 0) {
      items.push({
        id: `rel-match-${refRel.id}`,
        category: 'relationship',
        status: 'match',
        title: refRel.name,
        details: `Relacionamento e cardinalidades compatíveis com o gabarito${nameNote}.`,
        studentTarget: { kind: 'relationship', id: stuRel.id },
      });
    } else {
      items.push({
        id: `rel-partial-${refRel.id}`,
        category: 'relationship',
        status: 'partial',
        title: refRel.name,
        details: `Relacionamento encontrado${nameNote}, mas com diferenças: ${diffs.join('; ')}.`,
        studentTarget: { kind: 'relationship', id: stuRel.id },
      });
    }

    if (!coveredRelAttrPairs.has(`${refRel.id}::${stuRel.id}`)) {
      compareAttributeLists(
        referenceDiagram,
        studentDiagram,
        getAttributesOf(referenceDiagram, refRel.id, 'relationship'),
        getAttributesOf(studentDiagram, stuRel.id, 'relationship'),
        refRel.name,
        items,
        visitedRefAttrs,
        visitedStuAttrs,
      );
    }
  }

  for (const refRel of referenceDiagram.relationships) {
    if (usedRefRels.has(refRel.id)) continue;
    const participants = refRel.connections
      .map((c) => {
        const entName = getEntityById(referenceDiagram, c.entityId)?.name ?? c.entityId;
        const rolePart = c.role ? ` (${c.role})` : '';
        return `${entName}${rolePart} ${formatCardinality(c.cardinality)}`;
      })
      .join(' · ');
    items.push({
      id: `rel-missing-${refRel.id}`,
      category: 'relationship',
      status: 'missing',
      title: refRel.name,
      details: participants
        ? `Relacionamento esperado entre ${participants} não encontrado.`
        : 'Relacionamento esperado no gabarito não encontrado.',
    });
  }

  for (const stuRel of studentDiagram.relationships) {
    if (usedStuRels.has(stuRel.id)) continue;
    items.push({
      id: `rel-extra-${stuRel.id}`,
      category: 'relationship',
      status: 'extra',
      title: stuRel.name,
      details: 'Relacionamento adicional modelado (não consta no gabarito).',
      studentTarget: { kind: 'relationship', id: stuRel.id },
    });
  }

  // 3. Especializações / Generalizações (1-para-1 por superclasse + Jaccard dos subtipos)
  const specCandidates: {
    ref: ConceptualSpecialization;
    stu: ConceptualSpecialization;
    score: number;
  }[] = [];

  for (const refSpec of referenceDiagram.specializations) {
    const refChildren = new Set(refSpec.childEntityIds);
    for (const stuSpec of studentDiagram.specializations) {
      const mappedParent = stuEntityIdToRefId.get(stuSpec.parentEntityId);
      if (mappedParent !== refSpec.parentEntityId) continue;

      const stuChildrenMapped = new Set<string>();
      for (const childId of stuSpec.childEntityIds) {
        const mappedChild = stuEntityIdToRefId.get(childId);
        if (mappedChild) stuChildrenMapped.add(mappedChild);
      }

      let intersection = 0;
      for (const c of refChildren) {
        if (stuChildrenMapped.has(c)) intersection++;
      }
      const union = new Set([...refChildren, ...stuChildrenMapped]).size;
      const jaccard = union === 0 ? 1 : intersection / union;
      specCandidates.push({ ref: refSpec, stu: stuSpec, score: 100 + jaccard * 100 });
    }
  }

  specCandidates.sort((a, b) => b.score - a.score);
  const usedRefSpecs = new Set<string>();
  const usedStuSpecs = new Set<string>();

  for (const cand of specCandidates) {
    if (usedRefSpecs.has(cand.ref.id) || usedStuSpecs.has(cand.stu.id)) continue;
    usedRefSpecs.add(cand.ref.id);
    usedStuSpecs.add(cand.stu.id);

    const parentName =
      getEntityById(referenceDiagram, cand.ref.parentEntityId)?.name ?? cand.ref.parentEntityId;
    const refChildrenSet = new Set(cand.ref.childEntityIds);
    const stuChildrenMapped = new Set<string>();
    const stuChildrenUnmapped: string[] = [];

    for (const childId of cand.stu.childEntityIds) {
      const mapped = stuEntityIdToRefId.get(childId);
      if (mapped) {
        stuChildrenMapped.add(mapped);
      } else {
        stuChildrenUnmapped.push(getEntityById(studentDiagram, childId)?.name ?? childId);
      }
    }

    const diffs: string[] = [];
    const missingChildren = [...refChildrenSet]
      .filter((id) => !stuChildrenMapped.has(id))
      .map((id) => getEntityById(referenceDiagram, id)?.name ?? id);
    const extraChildren = [
      ...[...stuChildrenMapped]
        .filter((id) => !refChildrenSet.has(id))
        .map((id) => getEntityById(referenceDiagram, id)?.name ?? id),
      ...stuChildrenUnmapped,
    ];

    if (missingChildren.length > 0) {
      diffs.push(`subtipos ausentes: ${missingChildren.join(', ')}`);
    }
    if (extraChildren.length > 0) {
      diffs.push(`subtipos adicionais: ${extraChildren.join(', ')}`);
    }
    if (cand.ref.total !== cand.stu.total) {
      diffs.push(
        `cobertura esperada ${cand.ref.total ? 'Total (t)' : 'Parcial (p)'}, encontrada ${cand.stu.total ? 'Total (t)' : 'Parcial (p)'}`,
      );
    }
    const checkDisjoint = cand.ref.childEntityIds.length > 1 && cand.stu.childEntityIds.length > 1;
    if (checkDisjoint && cand.ref.disjoint !== cand.stu.disjoint) {
      diffs.push(
        `disjunção esperada ${cand.ref.disjoint ? 'Exclusiva (e)' : 'Sobreposta (s)'}, encontrada ${cand.stu.disjoint ? 'Exclusiva (e)' : 'Sobreposta (s)'}`,
      );
    }

    if (diffs.length === 0) {
      items.push({
        id: `spec-match-${cand.ref.id}`,
        category: 'specialization',
        status: 'match',
        title: `Especialização de ${parentName}`,
        details: 'Superclasse, subtipos e restrições compatíveis com o gabarito.',
        studentTarget: { kind: 'specialization', id: cand.stu.id },
      });
    } else {
      items.push({
        id: `spec-partial-${cand.ref.id}`,
        category: 'specialization',
        status: 'partial',
        title: `Especialização de ${parentName}`,
        details: `Especialização encontrada, mas com diferenças: ${diffs.join('; ')}.`,
        studentTarget: { kind: 'specialization', id: cand.stu.id },
      });
    }
  }

  for (const refSpec of referenceDiagram.specializations) {
    if (usedRefSpecs.has(refSpec.id)) continue;
    const parentName =
      getEntityById(referenceDiagram, refSpec.parentEntityId)?.name ?? refSpec.parentEntityId;
    const childNames = refSpec.childEntityIds
      .map((id) => getEntityById(referenceDiagram, id)?.name ?? id)
      .join(', ');
    items.push({
      id: `spec-missing-${refSpec.id}`,
      category: 'specialization',
      status: 'missing',
      title: `Especialização de ${parentName}`,
      details: childNames
        ? `Especialização esperada (${parentName} → ${childNames}) não encontrada.`
        : `Especialização esperada de ${parentName} não encontrada.`,
    });
  }

  for (const stuSpec of studentDiagram.specializations) {
    if (usedStuSpecs.has(stuSpec.id)) continue;
    const parentName =
      getEntityById(studentDiagram, stuSpec.parentEntityId)?.name ?? stuSpec.parentEntityId;
    items.push({
      id: `spec-extra-${stuSpec.id}`,
      category: 'specialization',
      status: 'extra',
      title: `Especialização de ${parentName}`,
      details: 'Especialização adicional modelada (não consta no gabarito).',
      studentTarget: { kind: 'specialization', id: stuSpec.id },
    });
  }

  const entities = summarizeCategory(items, 'entity');
  const attributes = summarizeCategory(items, 'attribute');
  const relationships = summarizeCategory(items, 'relationship');
  const specializations = summarizeCategory(items, 'specialization');

  const totalExpected =
    entities.expected + attributes.expected + relationships.expected + specializations.expected;
  const totalMatched =
    entities.matched + attributes.matched + relationships.matched + specializations.matched;
  const totalPartial =
    entities.partial + attributes.partial + relationships.partial + specializations.partial;
  const totalMissing =
    entities.missing + attributes.missing + relationships.missing + specializations.missing;
  const totalExtra =
    entities.extra + attributes.extra + relationships.extra + specializations.extra;

  const adherencePercent =
    totalExpected === 0
      ? totalExtra === 0
        ? 100
        : 0
      : Math.round(((totalMatched + totalPartial * 0.5) / totalExpected) * 100);

  return {
    studentDiagramName: studentDiagram.name,
    referenceDiagramName: referenceDiagram.name,
    adherencePercent,
    summary: {
      entities,
      attributes,
      relationships,
      specializations,
      totalExpected,
      totalMatched,
      totalPartial,
      totalMissing,
      totalExtra,
    },
    items,
    studentValidationCount: validateDiagram(studentDiagram).length,
    referenceValidationCount: validateDiagram(referenceDiagram).length,
  };
}
