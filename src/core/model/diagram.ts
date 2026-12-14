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
  type RelationshipConnection,
} from './types.ts';

export * from './types.ts';

export interface EntityConnectionRef {
  readonly relationship: ConceptualRelationship;
  readonly connection: RelationshipConnection;
}

/**
 * Gera um identificador curto único com prefixo semântico.
 */
export function createId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Cria um diagrama conceitual vazio válido pronto para edição.
 */
export function createEmptyDiagram(
  name = 'Diagrama sem título',
  options: CreateDiagramOptions = {},
): ConceptualDiagram {
  const normalizedName = name.trim() || 'Diagrama sem título';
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
