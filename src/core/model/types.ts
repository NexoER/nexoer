/**
 * Versão do formato de serialização do diagrama conceitual (.nexoer.json).
 */
export const CURRENT_SCHEMA_VERSION = 1 as const;
export const MAX_NOTES_LENGTH = 4000 as const;
export const MAX_EXERCISE_TITLE_LENGTH = 200 as const;
export const MAX_EXERCISE_AUTHOR_LENGTH = 120 as const;
export const MAX_EXERCISE_PROMPT_LENGTH = 8000 as const;
export const MAX_REFERENCE_ELEMENTS = 500 as const;
export const DEFAULT_CANVAS_NOTE_WIDTH = 240 as const;
export const MIN_CANVAS_NOTE_WIDTH = 160 as const;
export const MAX_CANVAS_NOTE_WIDTH = 480 as const;

export type EntityKind = 'strong' | 'weak' | 'associative';
export type AttributeOwnerKind = 'entity' | 'relationship' | 'attribute';
export type CardinalityMin = '0' | '1';
export type CardinalityMax = '1' | 'n';
export type AnchorSide = 'auto' | 'top' | 'right' | 'bottom' | 'left';
export type DiagramNotation = 'heuser' | 'chen';
export type ExerciseMode = 'assessment' | 'self-study';

export interface Cardinality {
  readonly min: CardinalityMin;
  readonly max: CardinalityMax;
}

export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface ConceptualEntity {
  readonly id: string;
  readonly name: string;
  readonly kind: EntityKind;
  readonly position: Position;
  readonly associatedRelationshipId?: string;
  readonly notes?: string;
}

export interface ConceptualAttribute {
  readonly id: string;
  readonly ownerId: string;
  readonly ownerKind: AttributeOwnerKind;
  readonly name: string;
  readonly isIdentifier: boolean;
  readonly isPartialKey: boolean;
  readonly isMultivalued: boolean;
  readonly isDerived: boolean;
  readonly isOptional: boolean;
  readonly position: Position;
  readonly notes?: string;
}

export interface RelationshipConnection {
  readonly id: string;
  readonly entityId: string;
  readonly cardinality: Cardinality;
  readonly role?: string;
  readonly entityAnchor?: AnchorSide;
  readonly relationshipAnchor?: AnchorSide;
}

export interface ConceptualRelationship {
  readonly id: string;
  readonly name: string;
  readonly identifying: boolean;
  readonly position: Position;
  readonly connections: readonly RelationshipConnection[];
  readonly notes?: string;
}

export interface ConceptualSpecialization {
  readonly id: string;
  readonly parentEntityId: string;
  readonly childEntityIds: readonly string[];
  readonly total: boolean;
  readonly disjoint: boolean;
  readonly position: Position;
  readonly notes?: string;
}

export interface ConceptualCanvasNote {
  readonly id: string;
  readonly text: string;
  readonly position: Position;
  readonly width?: number;
}

/**
 * Metadados de exercício didático embutidos de forma opcional e retrocompatível no schema v1.
 */
export interface ConceptualExercise {
  readonly title: string;
  readonly prompt: string;
  readonly author?: string;
  readonly mode: ExerciseMode;
  readonly referenceDiagram?: ConceptualDiagram;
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
  readonly notes?: string;
  readonly entities: readonly ConceptualEntity[];
  readonly relationships: readonly ConceptualRelationship[];
  readonly attributes: readonly ConceptualAttribute[];
  readonly specializations: readonly ConceptualSpecialization[];
  readonly canvasNotes?: readonly ConceptualCanvasNote[];
  readonly exercise?: ConceptualExercise;
}

export interface CreateDiagramOptions {
  readonly id?: string;
  readonly now?: string;
}
