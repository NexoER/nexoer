import {
  createId,
  type AttributeOwnerKind,
  type Cardinality,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
  type ConceptualSpecialization,
  type EntityKind,
  type Position,
  type RelationshipConnection,
} from '../model/diagram.ts';

function resolveTimestamp(now?: string): string {
  return now ?? new Date().toISOString();
}

function collectCascadeAttributeIds(
  attributes: readonly ConceptualAttribute[],
  seedOwnerIds: ReadonlySet<string>,
): ReadonlySet<string> {
  const removedAttrIds = new Set<string>();
  const ownerQueue = [...seedOwnerIds];

  while (ownerQueue.length > 0) {
    const ownerId = ownerQueue.shift()!;
    for (const attr of attributes) {
      if (attr.ownerId === ownerId && !removedAttrIds.has(attr.id)) {
        removedAttrIds.add(attr.id);
        ownerQueue.push(attr.id);
      }
    }
  }

  return removedAttrIds;
}

export interface AddEntityInput {
  readonly id?: string;
  readonly name: string;
  readonly kind?: EntityKind;
  readonly position: Position;
  readonly associatedRelationshipId?: string;
}

export interface UpdateEntityPatch {
  readonly name?: string;
  readonly kind?: EntityKind;
  readonly position?: Position;
  readonly associatedRelationshipId?: string | null;
}

export interface AddAttributeInput {
  readonly id?: string;
  readonly ownerId: string;
  readonly ownerKind: AttributeOwnerKind;
  readonly name: string;
  readonly isIdentifier?: boolean;
  readonly isPartialKey?: boolean;
  readonly isMultivalued?: boolean;
  readonly isDerived?: boolean;
  readonly isOptional?: boolean;
  readonly position: Position;
}

export interface UpdateAttributePatch {
  readonly name?: string;
  readonly isIdentifier?: boolean;
  readonly isPartialKey?: boolean;
  readonly isMultivalued?: boolean;
  readonly isDerived?: boolean;
  readonly isOptional?: boolean;
  readonly position?: Position;
}

export interface AddRelationshipInput {
  readonly id?: string;
  readonly name: string;
  readonly identifying?: boolean;
  readonly position: Position;
}

export interface UpdateRelationshipPatch {
  readonly name?: string;
  readonly identifying?: boolean;
  readonly position?: Position;
}

export interface ConnectEntityInput {
  readonly id?: string;
  readonly relationshipId: string;
  readonly entityId: string;
  readonly cardinality?: Cardinality;
  readonly role?: string;
}

export interface UpdateConnectionPatch {
  readonly cardinality?: Cardinality;
  readonly role?: string | null;
}

export interface AddSpecializationInput {
  readonly id?: string;
  readonly parentEntityId: string;
  readonly childEntityIds?: readonly string[];
  readonly total?: boolean;
  readonly disjoint?: boolean;
  readonly position: Position;
}

export interface UpdateSpecializationPatch {
  readonly parentEntityId?: string;
  readonly childEntityIds?: readonly string[];
  readonly total?: boolean;
  readonly disjoint?: boolean;
  readonly position?: Position;
}

export function renameDiagram(
  diagram: ConceptualDiagram,
  name: string,
  now?: string,
): ConceptualDiagram {
  const normalized = name.trim();
  if (!normalized || normalized === diagram.name) {
    return diagram;
  }

  return {
    ...diagram,
    name: normalized,
    updatedAt: resolveTimestamp(now),
  };
}

export function addEntity(
  diagram: ConceptualDiagram,
  input: AddEntityInput,
  now?: string,
): ConceptualDiagram {
  const entity: ConceptualEntity = {
    id: input.id ?? createId('ent'),
    name: input.name.trim() || 'Entidade',
    kind: input.kind ?? 'strong',
    position: input.position,
    ...(input.associatedRelationshipId !== undefined
      ? { associatedRelationshipId: input.associatedRelationshipId }
      : {}),
  };

  return {
    ...diagram,
    entities: [...diagram.entities, entity],
    updatedAt: resolveTimestamp(now),
  };
}

export function updateEntity(
  diagram: ConceptualDiagram,
  entityId: string,
  patch: UpdateEntityPatch,
  now?: string,
): ConceptualDiagram {
  const index = diagram.entities.findIndex((entity) => entity.id === entityId);
  if (index === -1) return diagram;

  const current = diagram.entities[index]!;
  const nextAssociated =
    patch.associatedRelationshipId === null
      ? undefined
      : (patch.associatedRelationshipId ?? current.associatedRelationshipId);

  const updated: ConceptualEntity = {
    id: current.id,
    name: patch.name !== undefined ? patch.name.trim() || current.name : current.name,
    kind: patch.kind ?? current.kind,
    position: patch.position ?? current.position,
    ...(nextAssociated !== undefined ? { associatedRelationshipId: nextAssociated } : {}),
  };

  return {
    ...diagram,
    entities: diagram.entities.map((entity, i) => (i === index ? updated : entity)),
    updatedAt: resolveTimestamp(now),
  };
}

export function moveEntity(
  diagram: ConceptualDiagram,
  entityId: string,
  position: Position,
  now?: string,
): ConceptualDiagram {
  return updateEntity(diagram, entityId, { position }, now);
}

export function removeEntity(
  diagram: ConceptualDiagram,
  entityId: string,
  now?: string,
): ConceptualDiagram {
  if (!diagram.entities.some((entity) => entity.id === entityId)) {
    return diagram;
  }

  const removedAttrIds = collectCascadeAttributeIds(diagram.attributes, new Set([entityId]));

  return {
    ...diagram,
    entities: diagram.entities.filter((entity) => entity.id !== entityId),
    attributes: diagram.attributes.filter((attr) => !removedAttrIds.has(attr.id)),
    relationships: diagram.relationships.map((rel) => ({
      ...rel,
      connections: rel.connections.filter((conn) => conn.entityId !== entityId),
    })),
    specializations: diagram.specializations
      .filter((spec) => spec.parentEntityId !== entityId)
      .map((spec) => ({
        ...spec,
        childEntityIds: spec.childEntityIds.filter((childId) => childId !== entityId),
      })),
    updatedAt: resolveTimestamp(now),
  };
}

function ownerExists(
  diagram: ConceptualDiagram,
  ownerId: string,
  ownerKind: AttributeOwnerKind,
): boolean {
  if (ownerKind === 'entity') return diagram.entities.some((e) => e.id === ownerId);
  if (ownerKind === 'relationship') return diagram.relationships.some((r) => r.id === ownerId);
  return diagram.attributes.some((a) => a.id === ownerId);
}

export function addAttribute(
  diagram: ConceptualDiagram,
  input: AddAttributeInput,
  now?: string,
): ConceptualDiagram {
  if (!ownerExists(diagram, input.ownerId, input.ownerKind)) {
    return diagram;
  }

  const attribute: ConceptualAttribute = {
    id: input.id ?? createId('attr'),
    ownerId: input.ownerId,
    ownerKind: input.ownerKind,
    name: input.name.trim() || 'atributo',
    isIdentifier: input.isIdentifier ?? false,
    isPartialKey: input.isPartialKey ?? false,
    isMultivalued: input.isMultivalued ?? false,
    isDerived: input.isDerived ?? false,
    isOptional: input.isOptional ?? false,
    position: input.position,
  };

  return {
    ...diagram,
    attributes: [...diagram.attributes, attribute],
    updatedAt: resolveTimestamp(now),
  };
}

export function updateAttribute(
  diagram: ConceptualDiagram,
  attributeId: string,
  patch: UpdateAttributePatch,
  now?: string,
): ConceptualDiagram {
  const index = diagram.attributes.findIndex((attr) => attr.id === attributeId);
  if (index === -1) return diagram;

  const current = diagram.attributes[index]!;
  const updated: ConceptualAttribute = {
    ...current,
    name: patch.name !== undefined ? patch.name.trim() || current.name : current.name,
    isIdentifier: patch.isIdentifier ?? current.isIdentifier,
    isPartialKey: patch.isPartialKey ?? current.isPartialKey,
    isMultivalued: patch.isMultivalued ?? current.isMultivalued,
    isDerived: patch.isDerived ?? current.isDerived,
    isOptional: patch.isOptional ?? current.isOptional,
    position: patch.position ?? current.position,
  };

  return {
    ...diagram,
    attributes: diagram.attributes.map((attr, i) => (i === index ? updated : attr)),
    updatedAt: resolveTimestamp(now),
  };
}

export function moveAttribute(
  diagram: ConceptualDiagram,
  attributeId: string,
  position: Position,
  now?: string,
): ConceptualDiagram {
  return updateAttribute(diagram, attributeId, { position }, now);
}

export function removeAttribute(
  diagram: ConceptualDiagram,
  attributeId: string,
  now?: string,
): ConceptualDiagram {
  if (!diagram.attributes.some((attr) => attr.id === attributeId)) {
    return diagram;
  }

  const cascadeIds = collectCascadeAttributeIds(diagram.attributes, new Set([attributeId]));

  return {
    ...diagram,
    attributes: diagram.attributes.filter(
      (attr) => attr.id !== attributeId && !cascadeIds.has(attr.id),
    ),
    updatedAt: resolveTimestamp(now),
  };
}

export function addRelationship(
  diagram: ConceptualDiagram,
  input: AddRelationshipInput,
  now?: string,
): ConceptualDiagram {
  const relationship: ConceptualRelationship = {
    id: input.id ?? createId('rel'),
    name: input.name.trim() || 'Relacionamento',
    identifying: input.identifying ?? false,
    position: input.position,
    connections: [],
  };

  return {
    ...diagram,
    relationships: [...diagram.relationships, relationship],
    updatedAt: resolveTimestamp(now),
  };
}

export function updateRelationship(
  diagram: ConceptualDiagram,
  relationshipId: string,
  patch: UpdateRelationshipPatch,
  now?: string,
): ConceptualDiagram {
  const index = diagram.relationships.findIndex((rel) => rel.id === relationshipId);
  if (index === -1) return diagram;

  const current = diagram.relationships[index]!;
  const updated: ConceptualRelationship = {
    ...current,
    name: patch.name !== undefined ? patch.name.trim() || current.name : current.name,
    identifying: patch.identifying ?? current.identifying,
    position: patch.position ?? current.position,
  };

  return {
    ...diagram,
    relationships: diagram.relationships.map((rel, i) => (i === index ? updated : rel)),
    updatedAt: resolveTimestamp(now),
  };
}

export function moveRelationship(
  diagram: ConceptualDiagram,
  relationshipId: string,
  position: Position,
  now?: string,
): ConceptualDiagram {
  return updateRelationship(diagram, relationshipId, { position }, now);
}

export function removeRelationship(
  diagram: ConceptualDiagram,
  relationshipId: string,
  now?: string,
): ConceptualDiagram {
  if (!diagram.relationships.some((rel) => rel.id === relationshipId)) {
    return diagram;
  }

  const removedAttrIds = collectCascadeAttributeIds(diagram.attributes, new Set([relationshipId]));

  return {
    ...diagram,
    relationships: diagram.relationships.filter((rel) => rel.id !== relationshipId),
    attributes: diagram.attributes.filter((attr) => !removedAttrIds.has(attr.id)),
    entities: diagram.entities.map((entity) => {
      if (entity.associatedRelationshipId !== relationshipId) return entity;
      const { associatedRelationshipId: _ignored, ...rest } = entity;
      return rest;
    }),
    updatedAt: resolveTimestamp(now),
  };
}

export function connectEntityToRelationship(
  diagram: ConceptualDiagram,
  input: ConnectEntityInput,
  now?: string,
): ConceptualDiagram {
  const relIndex = diagram.relationships.findIndex((rel) => rel.id === input.relationshipId);
  if (relIndex === -1) return diagram;
  if (!diagram.entities.some((entity) => entity.id === input.entityId)) return diagram;

  const current = diagram.relationships[relIndex]!;
  const trimmedRole = input.role?.trim();
  const connection: RelationshipConnection = {
    id: input.id ?? createId('conn'),
    entityId: input.entityId,
    cardinality: input.cardinality ?? { min: '0', max: 'n' },
    ...(trimmedRole ? { role: trimmedRole } : {}),
  };

  const updated: ConceptualRelationship = {
    ...current,
    connections: [...current.connections, connection],
  };

  return {
    ...diagram,
    relationships: diagram.relationships.map((rel, i) => (i === relIndex ? updated : rel)),
    updatedAt: resolveTimestamp(now),
  };
}

export function updateConnection(
  diagram: ConceptualDiagram,
  relationshipId: string,
  connectionId: string,
  patch: UpdateConnectionPatch,
  now?: string,
): ConceptualDiagram {
  const relIndex = diagram.relationships.findIndex((rel) => rel.id === relationshipId);
  if (relIndex === -1) return diagram;

  const rel = diagram.relationships[relIndex]!;
  const connIndex = rel.connections.findIndex((conn) => conn.id === connectionId);
  if (connIndex === -1) return diagram;

  const current = rel.connections[connIndex]!;
  const nextRole =
    patch.role === null
      ? undefined
      : patch.role !== undefined
        ? patch.role.trim() || undefined
        : current.role;

  const updatedConn: RelationshipConnection = {
    id: current.id,
    entityId: current.entityId,
    cardinality: patch.cardinality ?? current.cardinality,
    ...(nextRole !== undefined ? { role: nextRole } : {}),
  };

  const updatedRel: ConceptualRelationship = {
    ...rel,
    connections: rel.connections.map((conn, i) => (i === connIndex ? updatedConn : conn)),
  };

  return {
    ...diagram,
    relationships: diagram.relationships.map((item, i) => (i === relIndex ? updatedRel : item)),
    updatedAt: resolveTimestamp(now),
  };
}

export function disconnectEntityFromRelationship(
  diagram: ConceptualDiagram,
  relationshipId: string,
  connectionId: string,
  now?: string,
): ConceptualDiagram {
  const relIndex = diagram.relationships.findIndex((rel) => rel.id === relationshipId);
  if (relIndex === -1) return diagram;

  const rel = diagram.relationships[relIndex]!;
  if (!rel.connections.some((conn) => conn.id === connectionId)) {
    return diagram;
  }

  const updatedRel: ConceptualRelationship = {
    ...rel,
    connections: rel.connections.filter((conn) => conn.id !== connectionId),
  };

  return {
    ...diagram,
    relationships: diagram.relationships.map((item, i) => (i === relIndex ? updatedRel : item)),
    updatedAt: resolveTimestamp(now),
  };
}

export function addSpecialization(
  diagram: ConceptualDiagram,
  input: AddSpecializationInput,
  now?: string,
): ConceptualDiagram {
  if (!diagram.entities.some((entity) => entity.id === input.parentEntityId)) {
    return diagram;
  }

  const validChildIds = (input.childEntityIds ?? []).filter((childId) =>
    diagram.entities.some((entity) => entity.id === childId),
  );

  const specialization: ConceptualSpecialization = {
    id: input.id ?? createId('spec'),
    parentEntityId: input.parentEntityId,
    childEntityIds: [...new Set(validChildIds)],
    total: input.total ?? false,
    disjoint: input.disjoint ?? true,
    position: input.position,
  };

  return {
    ...diagram,
    specializations: [...diagram.specializations, specialization],
    updatedAt: resolveTimestamp(now),
  };
}

export function updateSpecialization(
  diagram: ConceptualDiagram,
  specializationId: string,
  patch: UpdateSpecializationPatch,
  now?: string,
): ConceptualDiagram {
  const index = diagram.specializations.findIndex((spec) => spec.id === specializationId);
  if (index === -1) return diagram;

  const current = diagram.specializations[index]!;
  if (
    patch.parentEntityId !== undefined &&
    !diagram.entities.some((entity) => entity.id === patch.parentEntityId)
  ) {
    return diagram;
  }

  const nextChildIds =
    patch.childEntityIds !== undefined
      ? [
          ...new Set(
            patch.childEntityIds.filter((childId) =>
              diagram.entities.some((entity) => entity.id === childId),
            ),
          ),
        ]
      : current.childEntityIds;

  const updated: ConceptualSpecialization = {
    ...current,
    parentEntityId: patch.parentEntityId ?? current.parentEntityId,
    childEntityIds: nextChildIds,
    total: patch.total ?? current.total,
    disjoint: patch.disjoint ?? current.disjoint,
    position: patch.position ?? current.position,
  };

  return {
    ...diagram,
    specializations: diagram.specializations.map((spec, i) => (i === index ? updated : spec)),
    updatedAt: resolveTimestamp(now),
  };
}

export function moveSpecialization(
  diagram: ConceptualDiagram,
  specializationId: string,
  position: Position,
  now?: string,
): ConceptualDiagram {
  return updateSpecialization(diagram, specializationId, { position }, now);
}

export function removeSpecialization(
  diagram: ConceptualDiagram,
  specializationId: string,
  now?: string,
): ConceptualDiagram {
  if (!diagram.specializations.some((spec) => spec.id === specializationId)) {
    return diagram;
  }

  return {
    ...diagram,
    specializations: diagram.specializations.filter((spec) => spec.id !== specializationId),
    updatedAt: resolveTimestamp(now),
  };
}
