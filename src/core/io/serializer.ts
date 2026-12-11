import {
  CURRENT_SCHEMA_VERSION,
  type AttributeOwnerKind,
  type Cardinality,
  type CardinalityMax,
  type CardinalityMin,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
  type ConceptualSpecialization,
  type EntityKind,
  type Position,
  type RelationshipConnection,
} from '../model/diagram.ts';

export type DeserializeResult =
  | { readonly ok: true; readonly diagram: ConceptualDiagram }
  | { readonly ok: false; readonly error: string };

type JsonRecord = Record<string, unknown>;

const VALID_ENTITY_KINDS: ReadonlySet<EntityKind> = new Set(['strong', 'weak', 'associative']);
const VALID_OWNER_KINDS: ReadonlySet<AttributeOwnerKind> = new Set([
  'entity',
  'relationship',
  'attribute',
]);
const VALID_CARDINALITY_MIN: ReadonlySet<CardinalityMin> = new Set(['0', '1']);
const VALID_CARDINALITY_MAX: ReadonlySet<CardinalityMax> = new Set(['1', 'n']);

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function parsePosition(value: unknown, context: string): Position | string {
  if (!isRecord(value)) {
    return `${context}: posição inválida.`;
  }
  if (
    typeof value.x !== 'number' ||
    !Number.isFinite(value.x) ||
    typeof value.y !== 'number' ||
    !Number.isFinite(value.y)
  ) {
    return `${context}: coordenadas x e y precisam ser números finitos.`;
  }
  return { x: value.x, y: value.y };
}

function parseCardinality(value: unknown, context: string): Cardinality | string {
  if (!isRecord(value)) {
    return `${context}: cardinalidade inválida.`;
  }
  if (
    typeof value.min !== 'string' ||
    !VALID_CARDINALITY_MIN.has(value.min as CardinalityMin) ||
    typeof value.max !== 'string' ||
    !VALID_CARDINALITY_MAX.has(value.max as CardinalityMax)
  ) {
    return `${context}: cardinalidade deve usar min ("0" ou "1") e max ("1" ou "n").`;
  }
  return {
    min: value.min as CardinalityMin,
    max: value.max as CardinalityMax,
  };
}

function parseEntities(raw: unknown): readonly ConceptualEntity[] | string {
  if (!Array.isArray(raw)) {
    return 'Campo "entities" deve ser uma lista.';
  }

  const seenIds = new Set<string>();
  const entities: ConceptualEntity[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Entidade[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isNonEmptyString(item.id)) return `${label}: campo "id" obrigatório.`;
    if (seenIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    seenIds.add(item.id);

    if (!isNonEmptyString(item.name)) return `${label}: campo "name" obrigatório.`;
    if (typeof item.kind !== 'string' || !VALID_ENTITY_KINDS.has(item.kind as EntityKind)) {
      return `${label}: tipo de entidade inválido.`;
    }

    const position = parsePosition(item.position, label);
    if (typeof position === 'string') return position;

    if (
      item.associatedRelationshipId !== undefined &&
      !isNonEmptyString(item.associatedRelationshipId)
    ) {
      return `${label}: campo "associatedRelationshipId" inválido.`;
    }

    entities.push({
      id: item.id,
      name: item.name,
      kind: item.kind as EntityKind,
      position,
      ...(typeof item.associatedRelationshipId === 'string'
        ? { associatedRelationshipId: item.associatedRelationshipId }
        : {}),
    });
  }

  return entities;
}

function parseRelationships(raw: unknown): readonly ConceptualRelationship[] | string {
  if (!Array.isArray(raw)) {
    return 'Campo "relationships" deve ser uma lista.';
  }

  const seenRelIds = new Set<string>();
  const relationships: ConceptualRelationship[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Relacionamento[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isNonEmptyString(item.id)) return `${label}: campo "id" obrigatório.`;
    if (seenRelIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    seenRelIds.add(item.id);

    if (!isNonEmptyString(item.name)) return `${label}: campo "name" obrigatório.`;
    if (typeof item.identifying !== 'boolean') {
      return `${label}: campo "identifying" deve ser booleano.`;
    }

    const position = parsePosition(item.position, label);
    if (typeof position === 'string') return position;

    if (!Array.isArray(item.connections)) {
      return `${label}: campo "connections" deve ser uma lista.`;
    }

    const seenConnIds = new Set<string>();
    const connections: RelationshipConnection[] = [];
    for (let j = 0; j < item.connections.length; j++) {
      const conn = item.connections[j];
      const connLabel = `${label}.connections[${j}]`;
      if (!isRecord(conn)) return `${connLabel}: formato inválido.`;
      if (!isNonEmptyString(conn.id)) return `${connLabel}: campo "id" obrigatório.`;
      if (seenConnIds.has(conn.id)) return `${connLabel}: id duplicado "${conn.id}".`;
      seenConnIds.add(conn.id);

      if (!isNonEmptyString(conn.entityId)) return `${connLabel}: campo "entityId" obrigatório.`;
      const cardinality = parseCardinality(conn.cardinality, connLabel);
      if (typeof cardinality === 'string') return cardinality;

      if (conn.role !== undefined && typeof conn.role !== 'string') {
        return `${connLabel}: campo "role" deve ser texto.`;
      }

      const trimmedRole = typeof conn.role === 'string' ? conn.role.trim() : undefined;
      connections.push({
        id: conn.id,
        entityId: conn.entityId,
        cardinality,
        ...(trimmedRole ? { role: trimmedRole } : {}),
      });
    }

    relationships.push({
      id: item.id,
      name: item.name,
      identifying: item.identifying,
      position,
      connections,
    });
  }

  return relationships;
}

function parseAttributes(raw: unknown): readonly ConceptualAttribute[] | string {
  if (!Array.isArray(raw)) {
    return 'Campo "attributes" deve ser uma lista.';
  }

  const seenIds = new Set<string>();
  const attributes: ConceptualAttribute[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Atributo[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isNonEmptyString(item.id)) return `${label}: campo "id" obrigatório.`;
    if (seenIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    seenIds.add(item.id);

    if (!isNonEmptyString(item.ownerId)) return `${label}: campo "ownerId" obrigatório.`;
    if (
      typeof item.ownerKind !== 'string' ||
      !VALID_OWNER_KINDS.has(item.ownerKind as AttributeOwnerKind)
    ) {
      return `${label}: campo "ownerKind" inválido.`;
    }
    if (!isNonEmptyString(item.name)) return `${label}: campo "name" obrigatório.`;

    const flags = ['isIdentifier', 'isPartialKey', 'isMultivalued', 'isDerived', 'isOptional'] as const;
    for (const flag of flags) {
      if (typeof item[flag] !== 'boolean') {
        return `${label}: campo "${flag}" deve ser booleano.`;
      }
    }

    const position = parsePosition(item.position, label);
    if (typeof position === 'string') return position;

    attributes.push({
      id: item.id,
      ownerId: item.ownerId,
      ownerKind: item.ownerKind as AttributeOwnerKind,
      name: item.name,
      isIdentifier: item.isIdentifier as boolean,
      isPartialKey: item.isPartialKey as boolean,
      isMultivalued: item.isMultivalued as boolean,
      isDerived: item.isDerived as boolean,
      isOptional: item.isOptional as boolean,
      position,
    });
  }

  return attributes;
}

function parseSpecializations(raw: unknown): readonly ConceptualSpecialization[] | string {
  if (!Array.isArray(raw)) {
    return 'Campo "specializations" deve ser uma lista.';
  }

  const seenIds = new Set<string>();
  const specializations: ConceptualSpecialization[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Especialização[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isNonEmptyString(item.id)) return `${label}: campo "id" obrigatório.`;
    if (seenIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    seenIds.add(item.id);

    if (!isNonEmptyString(item.parentEntityId)) {
      return `${label}: campo "parentEntityId" obrigatório.`;
    }
    if (!Array.isArray(item.childEntityIds)) {
      return `${label}: campo "childEntityIds" deve ser uma lista.`;
    }

    const childEntityIds: string[] = [];
    for (const childId of item.childEntityIds) {
      if (!isNonEmptyString(childId)) {
        return `${label}: item inválido em "childEntityIds".`;
      }
      childEntityIds.push(childId);
    }

    if (typeof item.total !== 'boolean' || typeof item.disjoint !== 'boolean') {
      return `${label}: campos "total" e "disjoint" devem ser booleanos.`;
    }

    const position = parsePosition(item.position, label);
    if (typeof position === 'string') return position;

    specializations.push({
      id: item.id,
      parentEntityId: item.parentEntityId,
      childEntityIds,
      total: item.total,
      disjoint: item.disjoint,
      position,
    });
  }

  return specializations;
}

function validateReferences(diagram: ConceptualDiagram): string | undefined {
  const entityIds = new Set(diagram.entities.map((e) => e.id));
  const relationshipIds = new Set(diagram.relationships.map((r) => r.id));
  const attributeIds = new Set(diagram.attributes.map((a) => a.id));

  for (const entity of diagram.entities) {
    if (
      entity.associatedRelationshipId !== undefined &&
      !relationshipIds.has(entity.associatedRelationshipId)
    ) {
      return `Entidade "${entity.name}" aponta para um relacionamento inexistente ("${entity.associatedRelationshipId}").`;
    }
  }

  for (const rel of diagram.relationships) {
    for (const conn of rel.connections) {
      if (!entityIds.has(conn.entityId)) {
        return `Relacionamento "${rel.name}" aponta para uma entidade inexistente ("${conn.entityId}").`;
      }
    }
  }

  for (const attr of diagram.attributes) {
    if (attr.ownerKind === 'entity' && !entityIds.has(attr.ownerId)) {
      return `Atributo "${attr.name}" referencia entidade inexistente ("${attr.ownerId}").`;
    }
    if (attr.ownerKind === 'relationship' && !relationshipIds.has(attr.ownerId)) {
      return `Atributo "${attr.name}" referencia relacionamento inexistente ("${attr.ownerId}").`;
    }
    if (attr.ownerKind === 'attribute' && !attributeIds.has(attr.ownerId)) {
      return `Sub-atributo "${attr.name}" referencia atributo inexistente ("${attr.ownerId}").`;
    }
  }

  for (const spec of diagram.specializations) {
    if (!entityIds.has(spec.parentEntityId)) {
      return `Especialização "${spec.id}" referencia entidade pai inexistente ("${spec.parentEntityId}").`;
    }
    for (const childId of spec.childEntityIds) {
      if (!entityIds.has(childId)) {
        return `Especialização "${spec.id}" referencia entidade filha inexistente ("${childId}").`;
      }
    }
  }

  return undefined;
}

/**
 * Serializa um diagrama conceitual para JSON formatado (.nexoer.json).
 */
export function serializeDiagram(diagram: ConceptualDiagram): string {
  return JSON.stringify(diagram, null, 2);
}

/**
 * Lê e valida um texto JSON no formato .nexoer.json, retornando erros legíveis caso esteja inválido.
 */
export function deserializeDiagram(raw: string): DeserializeResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      error: 'O arquivo não contém um JSON válido.',
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: 'A raiz do arquivo precisa ser um objeto JSON.',
    };
  }

  if (parsed.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Versão de schema não suportada (esperado ${CURRENT_SCHEMA_VERSION}).`,
    };
  }

  if (
    !isNonEmptyString(parsed.id) ||
    !isNonEmptyString(parsed.name) ||
    !isNonEmptyString(parsed.createdAt) ||
    !isNonEmptyString(parsed.updatedAt)
  ) {
    return {
      ok: false,
      error: 'Metadados obrigatórios do diagrama (id, name, createdAt, updatedAt) estão ausentes ou inválidos.',
    };
  }

  const entities = parseEntities(parsed.entities);
  if (typeof entities === 'string') return { ok: false, error: entities };

  const relationships = parseRelationships(parsed.relationships);
  if (typeof relationships === 'string') return { ok: false, error: relationships };

  const attributes = parseAttributes(parsed.attributes);
  if (typeof attributes === 'string') return { ok: false, error: attributes };

  const specializations = parseSpecializations(parsed.specializations);
  if (typeof specializations === 'string') return { ok: false, error: specializations };

  const diagram: ConceptualDiagram = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: parsed.id,
    name: parsed.name,
    createdAt: parsed.createdAt,
    updatedAt: parsed.updatedAt,
    entities,
    relationships,
    attributes,
    specializations,
  };

  const refError = validateReferences(diagram);
  if (refError) {
    return { ok: false, error: refError };
  }

  return { ok: true, diagram };
}
