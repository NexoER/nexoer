export {
  CURRENT_SCHEMA_VERSION,
  createEmptyDiagram,
  createId,
  formatCardinality,
  getAttributesOf,
  getConnectionsOfEntity,
  getEntityById,
  getIdentifierAttributes,
  getRelationshipById,
  type AttributeOwnerKind,
  type Cardinality,
  type CardinalityMax,
  type CardinalityMin,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
  type ConceptualSpecialization,
  type CreateDiagramOptions,
  type EntityConnectionRef,
  type EntityKind,
  type Position,
  type RelationshipConnection,
} from './model/diagram.ts';

export {
  addAttribute,
  addEntity,
  addRelationship,
  addSpecialization,
  connectEntityToRelationship,
  disconnectEntityFromRelationship,
  moveAttribute,
  moveEntity,
  moveRelationship,
  moveSpecialization,
  removeAttribute,
  removeEntity,
  removeRelationship,
  removeSpecialization,
  renameDiagram,
  updateAttribute,
  updateConnection,
  updateEntity,
  updateRelationship,
  updateSpecialization,
  type AddAttributeInput,
  type AddEntityInput,
  type AddRelationshipInput,
  type AddSpecializationInput,
  type ConnectEntityInput,
  type UpdateAttributePatch,
  type UpdateConnectionPatch,
  type UpdateEntityPatch,
  type UpdateRelationshipPatch,
  type UpdateSpecializationPatch,
} from './commands/commands.ts';

export {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './commands/history.ts';

export {
  describeCardinality,
  readDiagramCardinalities,
  readRelationshipCardinalities,
  type CardinalityReading,
} from './semantics/cardinalityReader.ts';

export {
  validateDiagram,
  type ValidationIssue,
  type ValidationSeverity,
  type ValidationTargetKind,
} from './semantics/validator.ts';

export {
  deserializeDiagram,
  serializeDiagram,
  type DeserializeResult,
} from './io/serializer.ts';
