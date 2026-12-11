/**
 * Versão do formato de serialização do diagrama conceitual (.nexoer.json).
 */
export const CURRENT_SCHEMA_VERSION = 1 as const;

export type EntityKind = 'strong' | 'weak' | 'associative';

export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface ConceptualEntity {
  readonly id: string;
  readonly name: string;
  readonly kind: EntityKind;
  readonly position: Position;
}

export interface ConceptualRelationship {
  readonly id: string;
  readonly name: string;
  readonly position: Position;
  readonly identifying: boolean;
}

export interface ConceptualSpecialization {
  readonly id: string;
  readonly parentEntityId: string;
  readonly childEntityIds: readonly string[];
  readonly total: boolean;
  readonly disjoint: boolean;
  readonly position: Position;
}

/**
 * Representação semântica do diagrama conceitual (EER), independente de estilo visual.
 */
export interface ConceptualDiagram {
  readonly schemaVersion: typeof CURRENT_SCHEMA_VERSION;
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly entities: readonly ConceptualEntity[];
  readonly relationships: readonly ConceptualRelationship[];
  readonly specializations: readonly ConceptualSpecialization[];
}

export interface CreateDiagramOptions {
  readonly id?: string;
  readonly now?: string;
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
  const id = options.id ?? `diag_${Math.random().toString(36).slice(2, 10)}`;

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id,
    name: normalizedName,
    createdAt: now,
    updatedAt: now,
    entities: [],
    relationships: [],
    specializations: [],
  };
}
