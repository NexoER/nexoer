import {
  CURRENT_SCHEMA_VERSION,
  type AttributeOwnerKind,
  type Cardinality,
  type ConceptualAttribute,
  type ConceptualCanvasNote,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
  type CreateDiagramOptions,
  type Position,
  type RelationshipConnection,
} from './types.ts';

export * from './types.ts';

export const MAX_NAME_LENGTH = 200;
export const MAX_ROLE_LENGTH = 120;
export const MAX_COORDINATE_ABS = 1_000_000;
export const MAX_TOTAL_ELEMENTS = 2000;

const INVISIBLE_OR_CONTROL_PATTERN =
  /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060\u2066-\u2069\uFEFF\uFFFE\uFFFF]/g;

let idSequence = 0;

export interface EntityConnectionRef {
  readonly relationship: ConceptualRelationship;
  readonly connection: RelationshipConnection;
}

function stripLoneSurrogates(value: string): string {
  return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) =>
    m.length === 2 ? m : '',
  );
}

/**
 * Remove caracteres de controle/invisíveis e surrogates órfãos, colapsa espaços
 * e limita o comprimento sem partir pares substitutos UTF-16.
 */
export function sanitizeLabelText(raw: string, maxLength = MAX_NAME_LENGTH): string {
  const cleaned = stripLoneSurrogates(raw)
    .replace(INVISIBLE_OR_CONTROL_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  let result = '';
  for (const ch of cleaned) {
    if (result.length + ch.length > maxLength) break;
    result += ch;
  }
  return result.trim();
}

/**
 * Sanitiza uma coordenada garantindo número finito dentro de `[-MAX_COORDINATE_ABS, MAX_COORDINATE_ABS]`.
 */
export function sanitizeCoordinate(value: number, fallback = 0): number {
  const safeFallback = Number.isFinite(fallback)
    ? Math.min(MAX_COORDINATE_ABS, Math.max(-MAX_COORDINATE_ABS, fallback))
    : 0;
  if (!Number.isFinite(value)) return safeFallback;
  const clamped = Math.min(MAX_COORDINATE_ABS, Math.max(-MAX_COORDINATE_ABS, value));
  return clamped === 0 ? 0 : clamped;
}

/**
 * Garante uma posição 2D finita e dentro dos limites aceitos pelo serializador.
 */
export function clampPosition(pos: Position, fallback: Position = { x: 0, y: 0 }): Position {
  return {
    x: sanitizeCoordinate(pos.x, fallback.x),
    y: sanitizeCoordinate(pos.y, fallback.y),
  };
}

/**
 * Conta o total de elementos estruturais do diagrama (mesma métrica de `serializer.ts`).
 */
export function countDiagramElements(diagram: ConceptualDiagram): number {
  let connections = 0;
  for (const rel of diagram.relationships) {
    connections += rel.connections.length;
  }
  return (
    diagram.entities.length +
    diagram.attributes.length +
    diagram.relationships.length +
    connections +
    diagram.specializations.length +
    (diagram.canvasNotes?.length ?? 0)
  );
}

/**
 * Verifica se um ID já está em uso em qualquer coleção do diagrama.
 */
export function diagramHasId(diagram: ConceptualDiagram, id: string): boolean {
  if (diagram.id === id) return true;
  if (diagram.entities.some((e) => e.id === id)) return true;
  if (diagram.attributes.some((a) => a.id === id)) return true;
  if (diagram.relationships.some((r) => r.id === id || r.connections.some((c) => c.id === id))) {
    return true;
  }
  if (diagram.specializations.some((s) => s.id === id)) return true;
  if ((diagram.canvasNotes ?? []).some((n) => n.id === id)) return true;
  return false;
}

/**
 * Gera um identificador curto único com prefixo semântico, contador monotônico e entropia.
 */
export function createId(prefix: string): string {
  idSequence = (idSequence + 1) % 1_679_616;
  const seq = idSequence.toString(36).padStart(4, '0');
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 6).padEnd(4, '0');
  return `${prefix}_${time}${seq}${rand}`;
}

/**
 * Cria um diagrama conceitual vazio válido pronto para edição.
 */
export function createEmptyDiagram(
  name = 'Diagrama sem título',
  options: CreateDiagramOptions = {},
): ConceptualDiagram {
  const normalizedName = sanitizeLabelText(name, MAX_NAME_LENGTH) || 'Diagrama sem título';
  const now = options.now ?? new Date().toISOString();
  const id = options.id ?? createId('diag');

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id,
    name: normalizedName,
    createdAt: now,
    updatedAt: now,
    entities: [],
    relationships: [],
    attributes: [],
    specializations: [],
  };
}

/**
 * Busca uma entidade pelo ID.
 */
export function getEntityById(
  diagram: ConceptualDiagram,
  entityId: string,
): ConceptualEntity | undefined {
  return diagram.entities.find((entity) => entity.id === entityId);
}

/**
 * Busca um relacionamento pelo ID.
 */
export function getRelationshipById(
  diagram: ConceptualDiagram,
  relationshipId: string,
): ConceptualRelationship | undefined {
  return diagram.relationships.find((rel) => rel.id === relationshipId);
}

/**
 * Lista todos os atributos pertencentes a um dono (entidade, relacionamento ou atributo composto).
 */
export function getAttributesOf(
  diagram: ConceptualDiagram,
  ownerId: string,
  ownerKind?: AttributeOwnerKind,
): readonly ConceptualAttribute[] {
  return diagram.attributes.filter(
    (attr) => attr.ownerId === ownerId && (ownerKind === undefined || attr.ownerKind === ownerKind),
  );
}

/**
 * Lista os atributos identificadores (chave primária / ●) de uma entidade.
 */
export function getIdentifierAttributes(
  diagram: ConceptualDiagram,
  entityId: string,
): readonly ConceptualAttribute[] {
  return diagram.attributes.filter(
    (attr) => attr.ownerKind === 'entity' && attr.ownerId === entityId && attr.isIdentifier,
  );
}

/**
 * Retorna todas as ligações de uma entidade com relacionamentos do diagrama.
 */
export function getConnectionsOfEntity(
  diagram: ConceptualDiagram,
  entityId: string,
): readonly EntityConnectionRef[] {
  const refs: EntityConnectionRef[] = [];
  for (const relationship of diagram.relationships) {
    for (const connection of relationship.connections) {
      if (connection.entityId === entityId) {
        refs.push({ relationship, connection });
      }
    }
  }
  return refs;
}

/**
 * Formata uma cardinalidade na notação clássica `(min,max)`.
 */
export function formatCardinality(cardinality: Cardinality): string {
  return `(${cardinality.min},${cardinality.max})`;
}

/**
 * Retorna a lista de blocos de nota livres do canvas (sempre como array imutável).
 */
export function getCanvasNotes(diagram: ConceptualDiagram): readonly ConceptualCanvasNote[] {
  return diagram.canvasNotes ?? [];
}
