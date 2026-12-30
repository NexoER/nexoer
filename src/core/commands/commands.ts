import { getNextUniqueName } from '../geometry/layout.ts';
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_CANVAS_NOTE_WIDTH,
  MAX_CANVAS_NOTE_WIDTH,
  MAX_EXERCISE_AUTHOR_LENGTH,
  MAX_EXERCISE_PROMPT_LENGTH,
  MAX_EXERCISE_TITLE_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_REFERENCE_ELEMENTS,
  MAX_ROLE_LENGTH,
  MAX_TOTAL_ELEMENTS,
  MIN_CANVAS_NOTE_WIDTH,
  clampPosition,
  countDiagramElements,
  createId,
  diagramHasId,
  getAttributesOf,
  getCanvasNotes,
  sanitizeLabelText,
  type AnchorSide,
  type AttributeOwnerKind,
  type Cardinality,
  type ConceptualAttribute,
  type ConceptualCanvasNote,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualExercise,
  type ConceptualRelationship,
  type ConceptualSpecialization,
  type EntityKind,
  type ExerciseMode,
  type Position,
  type RelationshipConnection,
} from '../model/diagram.ts';

function resolveTimestamp(now?: string): string {
  return now ?? new Date().toISOString();
}

const NOTE_INVALID_CONTROL_PATTERN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028-\u202E\u2066-\u2069\uFFFE\uFFFF]/g;
const INVISIBLE_VISIBLE_CHECK_PATTERN = /[\u00AD\u034F\u180E\u200B-\u200D\u2060\uFEFF]/g;

function stripLoneSurrogates(value: string): string {
  return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) =>
    m.length === 2 ? m : '',
  );
}

function truncateCodePoints(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  let result = '';
  let utf16Len = 0;
  for (const cp of Array.from(value)) {
    if (utf16Len + cp.length > maxLength) break;
    result += cp;
    utf16Len += cp.length;
  }
  return result;
}

function normalizeOptionalNotes(
  notes: string | null | undefined,
  fallback?: string,
): string | undefined {
  if (notes === undefined) return fallback;
  if (notes === null) return undefined;
  const cleaned = truncateCodePoints(
    stripLoneSurrogates(notes).replace(NOTE_INVALID_CONTROL_PATTERN, '').replace(/\r\n?/g, '\n').trim(),
    MAX_NOTES_LENGTH,
  ).trim();
  const visible = cleaned.replace(INVISIBLE_VISIBLE_CHECK_PATTERN, '').trim();
  return visible.length > 0 ? cleaned : undefined;
}

function collectCascadeAttributeIds(
  attributes: readonly ConceptualAttribute[],
  rootOwnerId: string,
  rootOwnerKind: AttributeOwnerKind,
): ReadonlySet<string> {
  const collectedIds = new Set<string>();
  const queue: string[] = [];

  for (const attr of attributes) {
    if (attr.ownerKind === rootOwnerKind && attr.ownerId === rootOwnerId) {
      collectedIds.add(attr.id);
      queue.push(attr.id);
    }
  }

  while (queue.length > 0) {
    const parentAttrId = queue.shift()!;
    for (const attr of attributes) {
      if (
        attr.ownerKind === 'attribute' &&
        attr.ownerId === parentAttrId &&
        !collectedIds.has(attr.id)
      ) {
        collectedIds.add(attr.id);
        queue.push(attr.id);
      }
    }
  }

  return collectedIds;
}

function translateAttributes(
  attributes: readonly ConceptualAttribute[],
  movedIds: ReadonlySet<string>,
  dx: number,
  dy: number,
): readonly ConceptualAttribute[] {
  if (movedIds.size === 0 || (dx === 0 && dy === 0)) {
    return attributes;
  }
  return attributes.map((attr) =>
    movedIds.has(attr.id)
      ? {
          ...attr,
          position: clampPosition({ x: attr.position.x + dx, y: attr.position.y + dy }, attr.position),
        }
      : attr,
  );
}

export interface AddEntityInput {
  readonly id?: string;
  readonly name: string;
  readonly kind?: EntityKind;
  readonly position: Position;
  readonly associatedRelationshipId?: string;
  readonly notes?: string;
}

export interface UpdateEntityPatch {
  readonly name?: string;
  readonly kind?: EntityKind;
  readonly position?: Position;
  readonly associatedRelationshipId?: string | null;
  readonly notes?: string | null;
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
  readonly notes?: string;
}

export interface UpdateAttributePatch {
  readonly name?: string;
  readonly isIdentifier?: boolean;
  readonly isPartialKey?: boolean;
  readonly isMultivalued?: boolean;
  readonly isDerived?: boolean;
  readonly isOptional?: boolean;
  readonly position?: Position;
  readonly notes?: string | null;
}

export interface AddRelationshipInput {
  readonly id?: string;
  readonly name: string;
  readonly identifying?: boolean;
  readonly position: Position;
  readonly notes?: string;
}

export interface UpdateRelationshipPatch {
  readonly name?: string;
  readonly identifying?: boolean;
  readonly position?: Position;
  readonly notes?: string | null;
}

export interface ConnectEntityInput {
  readonly id?: string;
  readonly relationshipId: string;
  readonly entityId: string;
  readonly cardinality?: Cardinality;
  readonly role?: string;
  readonly entityAnchor?: AnchorSide;
  readonly relationshipAnchor?: AnchorSide;
}

export interface UpdateConnectionPatch {
  readonly cardinality?: Cardinality;
  readonly role?: string | null;
  readonly entityAnchor?: AnchorSide;
  readonly relationshipAnchor?: AnchorSide;
}

export interface AddSpecializationInput {
  readonly id?: string;
  readonly parentEntityId: string;
  readonly childEntityIds?: readonly string[];
  readonly total?: boolean;
  readonly disjoint?: boolean;
  readonly position: Position;
  readonly notes?: string;
}

export interface UpdateSpecializationPatch {
  readonly parentEntityId?: string;
  readonly childEntityIds?: readonly string[];
  readonly total?: boolean;
  readonly disjoint?: boolean;
  readonly position?: Position;
  readonly notes?: string | null;
}

export function renameDiagram(
  diagram: ConceptualDiagram,
  name: string,
  now?: string,
): ConceptualDiagram {
  const normalized = sanitizeLabelText(name, MAX_NAME_LENGTH);
  if (!normalized || normalized === diagram.name) {
    return diagram;
  }

  return {
    ...diagram,
    name: normalized,
    updatedAt: resolveTimestamp(now),
  };
}

export interface SetExerciseInput {
  readonly title: string;
  readonly prompt: string;
  readonly author?: string | null;
  readonly mode: ExerciseMode;
}

export type StudentExerciseStarter = 'blank' | 'entities-only' | 'copy';

export interface BuildStudentExerciseOptions {
  readonly starter: StudentExerciseStarter;
  readonly includeReference: boolean;
  readonly exercise?: SetExerciseInput;
  readonly now?: string;
}

function normalizeMultilineText(raw: string, maxLength: number): string | undefined {
  const cleaned = truncateCodePoints(
    stripLoneSurrogates(raw).replace(NOTE_INVALID_CONTROL_PATTERN, '').replace(/\r\n?/g, '\n').trim(),
    maxLength,
  ).trim();
  const visible = cleaned.replace(INVISIBLE_VISIBLE_CHECK_PATTERN, '').trim();
  return visible.length > 0 ? cleaned : undefined;
}

/**
 * Remove o campo `exercise` de um diagrama para criar um snapshot seguro de gabarito (sem recursão).
 */
export function stripExerciseFromDiagram(diagram: ConceptualDiagram): ConceptualDiagram {
  if (diagram.exercise === undefined) {
    return diagram;
  }
  const { exercise: _ignored, ...rest } = diagram;
  return {
    ...rest,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

/**
 * Verifica se um diagrama de referência respeita os limites para ser embutido como gabarito.
 */
export function canEmbedReferenceDiagram(
  diagram: ConceptualDiagram,
  referenceDiagram: ConceptualDiagram,
): boolean {
  const refElements = countDiagramElements(referenceDiagram);
  if (refElements > MAX_REFERENCE_ELEMENTS) return false;
  return countDiagramElements(diagram) + refElements <= MAX_TOTAL_ELEMENTS;
}

/**
 * Define ou atualiza os metadados do exercício no diagrama.
 * Ao definir `mode: 'assessment'`, remove automaticamente qualquer `referenceDiagram` para evitar vazamento.
 */
export function setExercise(
  diagram: ConceptualDiagram,
  input: SetExerciseInput,
  now?: string,
): ConceptualDiagram {
  const title = sanitizeLabelText(input.title, MAX_EXERCISE_TITLE_LENGTH);
  const prompt = normalizeMultilineText(input.prompt, MAX_EXERCISE_PROMPT_LENGTH);
  if (!title || !prompt) {
    return diagram;
  }

  const authorRaw =
    input.author === undefined
      ? diagram.exercise?.author
      : input.author === null
        ? undefined
        : sanitizeLabelText(input.author, MAX_EXERCISE_AUTHOR_LENGTH) || undefined;

  const existingReference =
    input.mode === 'self-study' ? diagram.exercise?.referenceDiagram : undefined;

  const nextExercise: ConceptualExercise = {
    title,
    prompt,
    ...(authorRaw ? { author: authorRaw } : {}),
    mode: input.mode,
    ...(existingReference ? { referenceDiagram: existingReference } : {}),
  };

  const prev = diagram.exercise;
  if (
    prev &&
    prev.title === nextExercise.title &&
    prev.prompt === nextExercise.prompt &&
    prev.author === nextExercise.author &&
    prev.mode === nextExercise.mode &&
    prev.referenceDiagram === nextExercise.referenceDiagram
  ) {
    return diagram;
  }

  return {
    ...diagram,
    exercise: nextExercise,
    updatedAt: resolveTimestamp(now),
  };
}

/**
 * Remove o exercício anexado ao diagrama.
 */
export function clearExercise(diagram: ConceptualDiagram, now?: string): ConceptualDiagram {
  if (diagram.exercise === undefined) {
    return diagram;
  }
  const { exercise: _ignored, ...rest } = diagram;
  return {
    ...rest,
    updatedAt: resolveTimestamp(now),
  };
}

/**
 * Anexa um gabarito limpo (sem `exercise` aninhado) ao exercício no modo autoavaliação.
 */
export function setExerciseReferenceDiagram(
  diagram: ConceptualDiagram,
  referenceDiagram: ConceptualDiagram,
  now?: string,
): ConceptualDiagram {
  if (!diagram.exercise) {
    return diagram;
  }
  const cleanRef = stripExerciseFromDiagram(referenceDiagram);
  if (!canEmbedReferenceDiagram(diagram, cleanRef)) {
    return diagram;
  }

  const nextExercise: ConceptualExercise = {
    title: diagram.exercise.title,
    prompt: diagram.exercise.prompt,
    ...(diagram.exercise.author ? { author: diagram.exercise.author } : {}),
    mode: 'self-study',
    referenceDiagram: cleanRef,
  };

  return {
    ...diagram,
    exercise: nextExercise,
    updatedAt: resolveTimestamp(now),
  };
}

/**
 * Remove o gabarito embutido mantendo o enunciado do exercício.
 */
export function clearExerciseReferenceDiagram(
  diagram: ConceptualDiagram,
  now?: string,
): ConceptualDiagram {
  if (!diagram.exercise || diagram.exercise.referenceDiagram === undefined) {
    return diagram;
  }
  const { referenceDiagram: _ignored, ...restExercise } = diagram.exercise;
  return {
    ...diagram,
    exercise: restExercise,
    updatedAt: resolveTimestamp(now),
  };
}

/**
 * Gera um diagrama pronto para distribuição aos alunos a partir do modelo do professor.
 * Garante ausência total de `referenceDiagram` quando `includeReference === false` (modo avaliação).
 */
export function buildStudentExerciseDiagram(
  source: ConceptualDiagram,
  options: BuildStudentExerciseOptions,
): ConceptualDiagram | undefined {
  const exerciseInput = options.exercise ?? source.exercise;
  if (!exerciseInput) {
    return undefined;
  }
  const title = sanitizeLabelText(exerciseInput.title, MAX_EXERCISE_TITLE_LENGTH);
  const prompt = normalizeMultilineText(exerciseInput.prompt, MAX_EXERCISE_PROMPT_LENGTH);
  if (!title || !prompt) {
    return undefined;
  }
  const author =
    exerciseInput.author !== undefined && exerciseInput.author !== null
      ? sanitizeLabelText(exerciseInput.author, MAX_EXERCISE_AUTHOR_LENGTH) || undefined
      : undefined;

  const timestamp = resolveTimestamp(options.now);
  const starterEntities: readonly ConceptualEntity[] =
    options.starter === 'blank'
      ? []
      : options.starter === 'entities-only'
        ? source.entities.map((entity) => {
            const { associatedRelationshipId: _ignoredAssoc, notes: _ignoredNotes, ...rest } =
              entity;
            if (entity.kind === 'associative') {
              return { ...rest, kind: 'strong' as const };
            }
            return rest;
          })
        : source.entities;

  const baseDiagram: ConceptualDiagram = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: createId('diag'),
    name: title,
    createdAt: timestamp,
    updatedAt: timestamp,
    entities: starterEntities,
    relationships: options.starter === 'copy' ? source.relationships : [],
    attributes: options.starter === 'copy' ? source.attributes : [],
    specializations: options.starter === 'copy' ? source.specializations : [],
    ...(options.starter === 'copy' && source.canvasNotes ? { canvasNotes: source.canvasNotes } : {}),
  };

  if (!options.includeReference) {
    return {
      ...baseDiagram,
      exercise: {
        title,
        prompt,
        ...(author ? { author } : {}),
        mode: 'assessment',
      },
    };
  }

  const referenceCandidate =
    source.exercise?.referenceDiagram !== undefined
      ? stripExerciseFromDiagram(source.exercise.referenceDiagram)
      : stripExerciseFromDiagram(source);

  if (!canEmbedReferenceDiagram(baseDiagram, referenceCandidate)) {
    return undefined;
  }

  return {
    ...baseDiagram,
    exercise: {
      title,
      prompt,
      ...(author ? { author } : {}),
      mode: 'self-study',
      referenceDiagram: referenceCandidate,
    },
  };
}

export function updateDiagramNotes(
  diagram: ConceptualDiagram,
  notes: string | null,
  now?: string,
): ConceptualDiagram {
  const nextNotes = normalizeOptionalNotes(notes);
  if (nextNotes === diagram.notes) {
    return diagram;
  }

  const { notes: _ignored, ...rest } = diagram;
  return {
    ...rest,
    ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
    updatedAt: resolveTimestamp(now),
  };
}

export function addEntity(
  diagram: ConceptualDiagram,
  input: AddEntityInput,
  now?: string,
): ConceptualDiagram {
  if (countDiagramElements(diagram) >= MAX_TOTAL_ELEMENTS) return diagram;
  const id = input.id?.trim() || createId('ent');
  if (diagramHasId(diagram, id)) return diagram;

  const kind = input.kind ?? 'strong';
  const rawAssoc =
    kind === 'associative' ? input.associatedRelationshipId?.trim() || undefined : undefined;
  const validAssoc =
    rawAssoc !== undefined &&
    diagram.relationships.some((rel) => rel.id === rawAssoc) &&
    !diagram.entities.some(
      (e) => e.kind === 'associative' && e.associatedRelationshipId === rawAssoc,
    )
      ? rawAssoc
      : undefined;

  const notes = normalizeOptionalNotes(input.notes);
  const entity: ConceptualEntity = {
    id,
    name: sanitizeLabelText(input.name, MAX_NAME_LENGTH) || 'Entidade',
    kind,
    position: clampPosition(input.position),
    ...(validAssoc !== undefined ? { associatedRelationshipId: validAssoc } : {}),
    ...(notes !== undefined ? { notes } : {}),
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
  const nextKind = patch.kind ?? current.kind;
  let rawAssociated: string | undefined;
  if (nextKind !== 'associative') {
    rawAssociated = undefined;
  } else if (patch.associatedRelationshipId === null) {
    rawAssociated = undefined;
  } else if (patch.associatedRelationshipId !== undefined) {
    const trimmed = patch.associatedRelationshipId.trim();
    if (!trimmed) {
      rawAssociated = undefined;
    } else {
      const relExists = diagram.relationships.some((rel) => rel.id === trimmed);
      const alreadyOwnedByOther = diagram.entities.some(
        (e) => e.id !== entityId && e.kind === 'associative' && e.associatedRelationshipId === trimmed,
      );
      rawAssociated = relExists && !alreadyOwnedByOther ? trimmed : current.associatedRelationshipId;
    }
  } else {
    rawAssociated = current.associatedRelationshipId;
  }

  const associatedRel = rawAssociated
    ? diagram.relationships.find((rel) => rel.id === rawAssociated)
    : undefined;
  const shouldAlignToRel =
    patch.position === undefined &&
    nextKind === 'associative' &&
    associatedRel !== undefined &&
    (current.kind !== 'associative' || current.associatedRelationshipId !== rawAssociated);

  const nextName =
    patch.name !== undefined
      ? sanitizeLabelText(patch.name, MAX_NAME_LENGTH) || current.name
      : current.name;
  const nextPos =
    patch.position !== undefined
      ? clampPosition(patch.position, current.position)
      : shouldAlignToRel
        ? associatedRel.position
        : current.position;
  const nextNotes = normalizeOptionalNotes(patch.notes, current.notes);
  const updated: ConceptualEntity = {
    id: current.id,
    name: nextName,
    kind: nextKind,
    position: nextPos,
    ...(rawAssociated !== undefined ? { associatedRelationshipId: rawAssociated } : {}),
    ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
  };

  // Se esta entidade associativa estava ligada como participante ao relacionamento que agora encapsula, remove a auto-ligação
  const needsDisconnectSelf =
    rawAssociated !== undefined &&
    associatedRel !== undefined &&
    associatedRel.connections.some((conn) => conn.entityId === entityId);

  if (
    !needsDisconnectSelf &&
    updated.name === current.name &&
    updated.kind === current.kind &&
    updated.position.x === current.position.x &&
    updated.position.y === current.position.y &&
    updated.associatedRelationshipId === current.associatedRelationshipId &&
    updated.notes === current.notes
  ) {
    return diagram;
  }

  return {
    ...diagram,
    entities: diagram.entities.map((entity, i) => (i === index ? updated : entity)),
    relationships: needsDisconnectSelf
      ? diagram.relationships.map((rel) =>
          rel.id === rawAssociated
            ? {
                ...rel,
                connections: rel.connections.filter((conn) => conn.entityId !== entityId),
              }
            : rel,
        )
      : diagram.relationships,
    updatedAt: resolveTimestamp(now),
  };
}

export function moveEntity(
  diagram: ConceptualDiagram,
  entityId: string,
  position: Position,
  now?: string,
): ConceptualDiagram {
  const current = diagram.entities.find((entity) => entity.id === entityId);
  if (!current) return diagram;

  const safePosition = clampPosition(position, current.position);
  const linkedRelId =
    current.kind === 'associative' ? current.associatedRelationshipId : undefined;
  const linkedRel = linkedRelId
    ? diagram.relationships.find((rel) => rel.id === linkedRelId)
    : undefined;
  const anchorOrigin = linkedRel ? linkedRel.position : current.position;

  const dx = safePosition.x - anchorOrigin.x;
  const dy = safePosition.y - anchorOrigin.y;
  if (
    dx === 0 &&
    dy === 0 &&
    current.position.x === safePosition.x &&
    current.position.y === safePosition.y
  ) {
    return diagram;
  }

  const movedAttrIds = new Set(collectCascadeAttributeIds(diagram.attributes, entityId, 'entity'));
  if (linkedRel) {
    for (const attrId of collectCascadeAttributeIds(diagram.attributes, linkedRel.id, 'relationship')) {
      movedAttrIds.add(attrId);
    }
  }

  return {
    ...diagram,
    entities: diagram.entities.map((entity) =>
      entity.id === entityId ? { ...entity, position: safePosition } : entity,
    ),
    relationships: linkedRel
      ? diagram.relationships.map((rel) =>
          rel.id === linkedRel.id ? { ...rel, position: safePosition } : rel,
        )
      : diagram.relationships,
    attributes: translateAttributes(diagram.attributes, movedAttrIds, dx, dy),
    updatedAt: resolveTimestamp(now),
  };
}

export function removeEntity(
  diagram: ConceptualDiagram,
  entityId: string,
  now?: string,
): ConceptualDiagram {
  if (!diagram.entities.some((entity) => entity.id === entityId)) {
    return diagram;
  }

  const removedAttrIds = collectCascadeAttributeIds(diagram.attributes, entityId, 'entity');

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

function normalizeAttributeFlags(flags: {
  isIdentifier: boolean;
  isPartialKey: boolean;
  isMultivalued: boolean;
  isDerived: boolean;
  isOptional: boolean;
}, priority?: {
  isIdentifier?: boolean;
  isPartialKey?: boolean;
  isMultivalued?: boolean;
  isDerived?: boolean;
  isOptional?: boolean;
}) {
  let { isIdentifier, isPartialKey, isMultivalued, isDerived, isOptional } = flags;
  if (priority?.isIdentifier === true || (!priority && isIdentifier)) {
    isIdentifier = true;
    isPartialKey = false;
    isMultivalued = false;
    isOptional = false;
    isDerived = false;
  } else if (priority?.isPartialKey === true || (!priority && isPartialKey)) {
    isIdentifier = false;
    isPartialKey = true;
    isMultivalued = false;
    isOptional = false;
    isDerived = false;
  } else if (
    priority?.isMultivalued === true ||
    priority?.isOptional === true ||
    priority?.isDerived === true
  ) {
    isIdentifier = false;
    isPartialKey = false;
  }
  return { isIdentifier, isPartialKey, isMultivalued, isDerived, isOptional };
}

export function addAttribute(
  diagram: ConceptualDiagram,
  input: AddAttributeInput,
  now?: string,
): ConceptualDiagram {
  if (countDiagramElements(diagram) >= MAX_TOTAL_ELEMENTS) return diagram;
  if (!ownerExists(diagram, input.ownerId, input.ownerKind)) {
    return diagram;
  }
  const id = input.id?.trim() || createId('attr');
  if (id === input.ownerId || diagramHasId(diagram, id)) {
    return diagram;
  }

  const notes = normalizeOptionalNotes(input.notes);
  const flags = normalizeAttributeFlags({
    isIdentifier: input.isIdentifier ?? false,
    isPartialKey: input.isPartialKey ?? false,
    isMultivalued: input.isMultivalued ?? false,
    isDerived: input.isDerived ?? false,
    isOptional: input.isOptional ?? false,
  });
  const attribute: ConceptualAttribute = {
    id,
    ownerId: input.ownerId,
    ownerKind: input.ownerKind,
    name: sanitizeLabelText(input.name, MAX_NAME_LENGTH) || 'atributo',
    ...flags,
    position: clampPosition(input.position),
    ...(notes !== undefined ? { notes } : {}),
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
  const { isIdentifier, isPartialKey, isMultivalued, isDerived, isOptional } =
    normalizeAttributeFlags(
      {
        isIdentifier: patch.isIdentifier ?? current.isIdentifier,
        isPartialKey: patch.isPartialKey ?? current.isPartialKey,
        isMultivalued: patch.isMultivalued ?? current.isMultivalued,
        isDerived: patch.isDerived ?? current.isDerived,
        isOptional: patch.isOptional ?? current.isOptional,
      },
      patch,
    );

  const nextNotes = normalizeOptionalNotes(patch.notes, current.notes);
  const { notes: _ignoredAttrNotes, ...attrRest } = current;
  const updated: ConceptualAttribute = {
    ...attrRest,
    name:
      patch.name !== undefined
        ? sanitizeLabelText(patch.name, MAX_NAME_LENGTH) || current.name
        : current.name,
    isIdentifier,
    isPartialKey,
    isMultivalued,
    isDerived,
    isOptional,
    position: patch.position !== undefined ? clampPosition(patch.position, current.position) : current.position,
    ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
  };

  if (
    updated.name === current.name &&
    updated.isIdentifier === current.isIdentifier &&
    updated.isPartialKey === current.isPartialKey &&
    updated.isMultivalued === current.isMultivalued &&
    updated.isDerived === current.isDerived &&
    updated.isOptional === current.isOptional &&
    updated.position.x === current.position.x &&
    updated.position.y === current.position.y &&
    updated.notes === current.notes
  ) {
    return diagram;
  }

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
  const current = diagram.attributes.find((attr) => attr.id === attributeId);
  if (!current) return diagram;

  const safePos = clampPosition(position, current.position);
  const dx = safePos.x - current.position.x;
  const dy = safePos.y - current.position.y;
  if (dx === 0 && dy === 0) return diagram;

  const childAttrIds = collectCascadeAttributeIds(diagram.attributes, attributeId, 'attribute');

  return {
    ...diagram,
    attributes: diagram.attributes.map((attr) => {
      if (attr.id === attributeId) {
        return { ...attr, position: safePos };
      }
      if (childAttrIds.has(attr.id)) {
        return {
          ...attr,
          position: clampPosition({ x: attr.position.x + dx, y: attr.position.y + dy }, attr.position),
        };
      }
      return attr;
    }),
    updatedAt: resolveTimestamp(now),
  };
}

export function removeAttribute(
  diagram: ConceptualDiagram,
  attributeId: string,
  now?: string,
): ConceptualDiagram {
  if (!diagram.attributes.some((attr) => attr.id === attributeId)) {
    return diagram;
  }

  const cascadeIds = collectCascadeAttributeIds(diagram.attributes, attributeId, 'attribute');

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
  if (countDiagramElements(diagram) >= MAX_TOTAL_ELEMENTS) return diagram;
  const id = input.id?.trim() || createId('rel');
  if (diagramHasId(diagram, id)) return diagram;

  const notes = normalizeOptionalNotes(input.notes);
  const relationship: ConceptualRelationship = {
    id,
    name: sanitizeLabelText(input.name, MAX_NAME_LENGTH) || 'Relacionamento',
    identifying: input.identifying ?? false,
    position: clampPosition(input.position),
    connections: [],
    ...(notes !== undefined ? { notes } : {}),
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
  const nextNotes = normalizeOptionalNotes(patch.notes, current.notes);
  const { notes: _ignoredRelNotes, ...relRest } = current;
  const updated: ConceptualRelationship = {
    ...relRest,
    name:
      patch.name !== undefined
        ? sanitizeLabelText(patch.name, MAX_NAME_LENGTH) || current.name
        : current.name,
    identifying: patch.identifying ?? current.identifying,
    position: patch.position !== undefined ? clampPosition(patch.position, current.position) : current.position,
    ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
  };

  if (
    updated.name === current.name &&
    updated.identifying === current.identifying &&
    updated.position.x === current.position.x &&
    updated.position.y === current.position.y &&
    updated.notes === current.notes
  ) {
    return diagram;
  }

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
  const current = diagram.relationships.find((rel) => rel.id === relationshipId);
  if (!current) return diagram;

  const safePos = clampPosition(position, current.position);
  const dx = safePos.x - current.position.x;
  const dy = safePos.y - current.position.y;
  if (dx === 0 && dy === 0) return diagram;

  const movedAttrIds = new Set(
    collectCascadeAttributeIds(diagram.attributes, relationshipId, 'relationship'),
  );
  const linkedEntityIds = new Set(
    diagram.entities
      .filter(
        (entity) =>
          entity.kind === 'associative' && entity.associatedRelationshipId === relationshipId,
      )
      .map((entity) => entity.id),
  );

  for (const entityId of linkedEntityIds) {
    for (const attrId of collectCascadeAttributeIds(diagram.attributes, entityId, 'entity')) {
      movedAttrIds.add(attrId);
    }
  }

  return {
    ...diagram,
    relationships: diagram.relationships.map((rel) =>
      rel.id === relationshipId ? { ...rel, position: safePos } : rel,
    ),
    entities:
      linkedEntityIds.size > 0
        ? diagram.entities.map((entity) =>
            linkedEntityIds.has(entity.id)
              ? {
                  ...entity,
                  position: clampPosition(
                    { x: entity.position.x + dx, y: entity.position.y + dy },
                    entity.position,
                  ),
                }
              : entity,
          )
        : diagram.entities,
    attributes: translateAttributes(diagram.attributes, movedAttrIds, dx, dy),
    updatedAt: resolveTimestamp(now),
  };
}

export function removeRelationship(
  diagram: ConceptualDiagram,
  relationshipId: string,
  now?: string,
): ConceptualDiagram {
  if (!diagram.relationships.some((rel) => rel.id === relationshipId)) {
    return diagram;
  }

  const removedAttrIds = collectCascadeAttributeIds(
    diagram.attributes,
    relationshipId,
    'relationship',
  );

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
  if (countDiagramElements(diagram) >= MAX_TOTAL_ELEMENTS) return diagram;
  const relIndex = diagram.relationships.findIndex((rel) => rel.id === input.relationshipId);
  if (relIndex === -1) return diagram;
  const entity = diagram.entities.find((item) => item.id === input.entityId);
  if (!entity) return diagram;
  // Uma entidade associativa não pode participar do próprio relacionamento que encapsula
  if (entity.kind === 'associative' && entity.associatedRelationshipId === input.relationshipId) {
    return diagram;
  }

  const connId = input.id?.trim() || createId('conn');
  if (diagramHasId(diagram, connId)) return diagram;

  const current = diagram.relationships[relIndex]!;
  const trimmedRole = input.role ? sanitizeLabelText(input.role, MAX_ROLE_LENGTH) : '';
  const entityAnchor =
    input.entityAnchor && input.entityAnchor !== 'auto' ? input.entityAnchor : undefined;
  const relationshipAnchor =
    input.relationshipAnchor && input.relationshipAnchor !== 'auto'
      ? input.relationshipAnchor
      : undefined;

  const connection: RelationshipConnection = {
    id: connId,
    entityId: input.entityId,
    cardinality: input.cardinality ?? { min: '0', max: 'n' },
    ...(trimmedRole ? { role: trimmedRole } : {}),
    ...(entityAnchor !== undefined ? { entityAnchor } : {}),
    ...(relationshipAnchor !== undefined ? { relationshipAnchor } : {}),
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
        ? sanitizeLabelText(patch.role, MAX_ROLE_LENGTH) || undefined
        : current.role;

  const nextEntityAnchor =
    patch.entityAnchor === 'auto'
      ? undefined
      : (patch.entityAnchor ?? current.entityAnchor);
  const nextRelationshipAnchor =
    patch.relationshipAnchor === 'auto'
      ? undefined
      : (patch.relationshipAnchor ?? current.relationshipAnchor);

  const updatedConn: RelationshipConnection = {
    id: current.id,
    entityId: current.entityId,
    cardinality: patch.cardinality ?? current.cardinality,
    ...(nextRole !== undefined ? { role: nextRole } : {}),
    ...(nextEntityAnchor !== undefined && nextEntityAnchor !== 'auto'
      ? { entityAnchor: nextEntityAnchor }
      : {}),
    ...(nextRelationshipAnchor !== undefined && nextRelationshipAnchor !== 'auto'
      ? { relationshipAnchor: nextRelationshipAnchor }
      : {}),
  };

  if (
    updatedConn.cardinality.min === current.cardinality.min &&
    updatedConn.cardinality.max === current.cardinality.max &&
    updatedConn.role === current.role &&
    updatedConn.entityAnchor === current.entityAnchor &&
    updatedConn.relationshipAnchor === current.relationshipAnchor
  ) {
    return diagram;
  }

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
  if (countDiagramElements(diagram) >= MAX_TOTAL_ELEMENTS) return diagram;
  if (!diagram.entities.some((entity) => entity.id === input.parentEntityId)) {
    return diagram;
  }
  const id = input.id?.trim() || createId('spec');
  if (diagramHasId(diagram, id)) return diagram;

  const validChildIds = (input.childEntityIds ?? []).filter(
    (childId) =>
      childId !== input.parentEntityId &&
      diagram.entities.some((entity) => entity.id === childId),
  );

  const notes = normalizeOptionalNotes(input.notes);
  const specialization: ConceptualSpecialization = {
    id,
    parentEntityId: input.parentEntityId,
    childEntityIds: [...new Set(validChildIds)],
    total: input.total ?? false,
    disjoint: input.disjoint ?? true,
    position: clampPosition(input.position),
    ...(notes !== undefined ? { notes } : {}),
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

  const nextParentId = patch.parentEntityId ?? current.parentEntityId;
  const rawChildren = patch.childEntityIds !== undefined ? patch.childEntityIds : current.childEntityIds;
  const nextChildIds = [
    ...new Set(
      rawChildren.filter(
        (childId) =>
          childId !== nextParentId &&
          diagram.entities.some((entity) => entity.id === childId),
      ),
    ),
  ];

  const nextNotes = normalizeOptionalNotes(patch.notes, current.notes);
  const { notes: _ignoredSpecNotes, ...specRest } = current;
  const updated: ConceptualSpecialization = {
    ...specRest,
    parentEntityId: nextParentId,
    childEntityIds: nextChildIds,
    total: patch.total ?? current.total,
    disjoint: patch.disjoint ?? current.disjoint,
    position: patch.position !== undefined ? clampPosition(patch.position, current.position) : current.position,
    ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
  };

  const sameChildren =
    updated.childEntityIds.length === current.childEntityIds.length &&
    updated.childEntityIds.every((id, i) => id === current.childEntityIds[i]);

  if (
    updated.parentEntityId === current.parentEntityId &&
    sameChildren &&
    updated.total === current.total &&
    updated.disjoint === current.disjoint &&
    updated.position.x === current.position.x &&
    updated.position.y === current.position.y &&
    updated.notes === current.notes
  ) {
    return diagram;
  }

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

function normalizeCanvasNoteText(text: string): string {
  const cleaned = truncateCodePoints(
    stripLoneSurrogates(text)
      .replace(NOTE_INVALID_CONTROL_PATTERN, '')
      .replace(/\r\n?/g, '\n')
      .trim(),
    MAX_NOTES_LENGTH,
  ).trim();
  const visible = cleaned.replace(INVISIBLE_VISIBLE_CHECK_PATTERN, '').trim();
  return visible.length > 0 ? cleaned : '';
}

function normalizeCanvasNoteWidth(width: number | undefined): number | undefined {
  if (width === undefined || !Number.isFinite(width)) return undefined;
  const clamped = Math.round(
    Math.min(MAX_CANVAS_NOTE_WIDTH, Math.max(MIN_CANVAS_NOTE_WIDTH, width)),
  );
  return clamped === DEFAULT_CANVAS_NOTE_WIDTH ? undefined : clamped;
}

export interface AddCanvasNoteInput {
  readonly id?: string;
  readonly text: string;
  readonly position: Position;
  readonly width?: number;
}

export interface UpdateCanvasNotePatch {
  readonly text?: string;
  readonly position?: Position;
  readonly width?: number;
}

export function addCanvasNote(
  diagram: ConceptualDiagram,
  input: AddCanvasNoteInput,
  now?: string,
): ConceptualDiagram {
  if (countDiagramElements(diagram) >= MAX_TOTAL_ELEMENTS) return diagram;
  const id = input.id?.trim() || createId('note');
  if (diagramHasId(diagram, id)) return diagram;

  const normalizedText = normalizeCanvasNoteText(input.text) || 'Nota';
  const normalizedWidth = normalizeCanvasNoteWidth(input.width);
  const note: ConceptualCanvasNote = {
    id,
    text: normalizedText,
    position: clampPosition(input.position),
    ...(normalizedWidth !== undefined ? { width: normalizedWidth } : {}),
  };

  return {
    ...diagram,
    canvasNotes: [...getCanvasNotes(diagram), note],
    updatedAt: resolveTimestamp(now),
  };
}

export function updateCanvasNote(
  diagram: ConceptualDiagram,
  noteId: string,
  patch: UpdateCanvasNotePatch,
  now?: string,
): ConceptualDiagram {
  const notes = getCanvasNotes(diagram);
  const index = notes.findIndex((n) => n.id === noteId);
  if (index === -1) return diagram;

  const current = notes[index]!;
  const nextText =
    patch.text !== undefined ? normalizeCanvasNoteText(patch.text) || current.text : current.text;
  const nextWidth =
    patch.width !== undefined && Number.isFinite(patch.width)
      ? normalizeCanvasNoteWidth(patch.width)
      : current.width;
  const nextPos = patch.position !== undefined ? clampPosition(patch.position, current.position) : current.position;

  if (
    nextText === current.text &&
    nextWidth === current.width &&
    nextPos.x === current.position.x &&
    nextPos.y === current.position.y
  ) {
    return diagram;
  }

  const updated: ConceptualCanvasNote = {
    id: current.id,
    text: nextText,
    position: nextPos,
    ...(nextWidth !== undefined ? { width: nextWidth } : {}),
  };

  return {
    ...diagram,
    canvasNotes: notes.map((n, i) => (i === index ? updated : n)),
    updatedAt: resolveTimestamp(now),
  };
}

export function moveCanvasNote(
  diagram: ConceptualDiagram,
  noteId: string,
  position: Position,
  now?: string,
): ConceptualDiagram {
  return updateCanvasNote(diagram, noteId, { position }, now);
}

export function removeCanvasNote(
  diagram: ConceptualDiagram,
  noteId: string,
  now?: string,
): ConceptualDiagram {
  const notes = getCanvasNotes(diagram);
  if (!notes.some((n) => n.id === noteId)) {
    return diagram;
  }

  const remaining = notes.filter((n) => n.id !== noteId);
  const { canvasNotes: _ignored, ...rest } = diagram;
  return {
    ...rest,
    ...(remaining.length > 0 ? { canvasNotes: remaining } : {}),
    updatedAt: resolveTimestamp(now),
  };
}

export type DiagramNodeKind = 'entity' | 'relationship' | 'attribute' | 'specialization' | 'note';

export interface DiagramNodeRef {
  readonly kind: DiagramNodeKind;
  readonly id: string;
}

export interface ExpandedCascadeSet {
  readonly entityIds: ReadonlySet<string>;
  readonly relationshipIds: ReadonlySet<string>;
  readonly attributeIds: ReadonlySet<string>;
  readonly specializationIds: ReadonlySet<string>;
  readonly noteIds: ReadonlySet<string>;
}

/**
 * Expande um conjunto de nós selecionados incluindo atributos descendentes e pares associativos
 * de forma deduplicada, evitando duplo deslocamento ao mover grupos selecionados.
 */
export function expandCascadedTargets(
  diagram: ConceptualDiagram,
  targets: readonly DiagramNodeRef[],
): ExpandedCascadeSet {
  const entityIds = new Set<string>();
  const relationshipIds = new Set<string>();
  const attributeIds = new Set<string>();
  const specializationIds = new Set<string>();
  const noteIds = new Set<string>();

  const entityMap = new Map(diagram.entities.map((e) => [e.id, e]));
  const relationshipSet = new Set(diagram.relationships.map((r) => r.id));
  const attributeSet = new Set(diagram.attributes.map((a) => a.id));
  const specializationSet = new Set(diagram.specializations.map((s) => s.id));
  const noteSet = new Set(getCanvasNotes(diagram).map((n) => n.id));

  for (const target of targets) {
    if (target.kind === 'entity') {
      const entity = entityMap.get(target.id);
      if (!entity) continue;
      entityIds.add(entity.id);
      for (const attrId of collectCascadeAttributeIds(diagram.attributes, entity.id, 'entity')) {
        attributeIds.add(attrId);
      }
      if (
        entity.kind === 'associative' &&
        entity.associatedRelationshipId &&
        relationshipSet.has(entity.associatedRelationshipId)
      ) {
        relationshipIds.add(entity.associatedRelationshipId);
        for (const attrId of collectCascadeAttributeIds(
          diagram.attributes,
          entity.associatedRelationshipId,
          'relationship',
        )) {
          attributeIds.add(attrId);
        }
      }
    } else if (target.kind === 'relationship') {
      if (!relationshipSet.has(target.id)) continue;
      relationshipIds.add(target.id);
      for (const attrId of collectCascadeAttributeIds(
        diagram.attributes,
        target.id,
        'relationship',
      )) {
        attributeIds.add(attrId);
      }
      for (const entity of diagram.entities) {
        if (entity.kind === 'associative' && entity.associatedRelationshipId === target.id) {
          entityIds.add(entity.id);
          for (const attrId of collectCascadeAttributeIds(
            diagram.attributes,
            entity.id,
            'entity',
          )) {
            attributeIds.add(attrId);
          }
        }
      }
    } else if (target.kind === 'attribute') {
      if (!attributeSet.has(target.id)) continue;
      attributeIds.add(target.id);
      for (const attrId of collectCascadeAttributeIds(
        diagram.attributes,
        target.id,
        'attribute',
      )) {
        attributeIds.add(attrId);
      }
    } else if (target.kind === 'specialization') {
      if (!specializationSet.has(target.id)) continue;
      specializationIds.add(target.id);
    } else if (target.kind === 'note') {
      if (!noteSet.has(target.id)) continue;
      noteIds.add(target.id);
    }
  }

  return { entityIds, relationshipIds, attributeIds, specializationIds, noteIds };
}

/**
 * Desloca um conjunto de nós (e suas cascatas) por `(dx, dy)` uma única vez em um único passo atômico.
 */
export function translateNodes(
  diagram: ConceptualDiagram,
  targets: readonly DiagramNodeRef[],
  dx: number,
  dy: number,
  now?: string,
): ConceptualDiagram {
  if (
    targets.length === 0 ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    (dx === 0 && dy === 0)
  ) {
    return diagram;
  }

  const { entityIds, relationshipIds, attributeIds, specializationIds, noteIds } =
    expandCascadedTargets(diagram, targets);
  if (
    entityIds.size === 0 &&
    relationshipIds.size === 0 &&
    attributeIds.size === 0 &&
    specializationIds.size === 0 &&
    noteIds.size === 0
  ) {
    return diagram;
  }

  const relPosById = new Map(diagram.relationships.map((r) => [r.id, r.position]));
  const currentNotes = getCanvasNotes(diagram);

  return {
    ...diagram,
    entities:
      entityIds.size > 0
        ? diagram.entities.map((entity) => {
            if (!entityIds.has(entity.id)) return entity;
            const linkedRelPos =
              entity.kind === 'associative' && entity.associatedRelationshipId
                ? relPosById.get(entity.associatedRelationshipId)
                : undefined;
            const base = linkedRelPos ?? entity.position;
            return {
              ...entity,
              position: clampPosition({ x: base.x + dx, y: base.y + dy }, entity.position),
            };
          })
        : diagram.entities,
    relationships:
      relationshipIds.size > 0
        ? diagram.relationships.map((rel) =>
            relationshipIds.has(rel.id)
              ? { ...rel, position: clampPosition({ x: rel.position.x + dx, y: rel.position.y + dy }, rel.position) }
              : rel,
          )
        : diagram.relationships,
    attributes: translateAttributes(diagram.attributes, attributeIds, dx, dy),
    specializations:
      specializationIds.size > 0
        ? diagram.specializations.map((spec) =>
            specializationIds.has(spec.id)
              ? { ...spec, position: clampPosition({ x: spec.position.x + dx, y: spec.position.y + dy }, spec.position) }
              : spec,
          )
        : diagram.specializations,
    ...(noteIds.size > 0
      ? {
          canvasNotes: currentNotes.map((note) =>
            noteIds.has(note.id)
              ? { ...note, position: clampPosition({ x: note.position.x + dx, y: note.position.y + dy }, note.position) }
              : note,
          ),
        }
      : {}),
    updatedAt: resolveTimestamp(now),
  };
}

/**
 * Remove vários nós selecionados em um único passo atômico (1 entrada no histórico Undo).
 */
export function removeNodes(
  diagram: ConceptualDiagram,
  targets: readonly DiagramNodeRef[],
  now?: string,
): ConceptualDiagram {
  if (targets.length === 0) return diagram;

  const timestamp = resolveTimestamp(now);
  let next = diagram;

  for (const target of targets) {
    switch (target.kind) {
      case 'note':
        next = removeCanvasNote(next, target.id, timestamp);
        break;
      case 'specialization':
        next = removeSpecialization(next, target.id, timestamp);
        break;
      case 'attribute':
        next = removeAttribute(next, target.id, timestamp);
        break;
      case 'relationship':
        next = removeRelationship(next, target.id, timestamp);
        break;
      case 'entity':
        next = removeEntity(next, target.id, timestamp);
        break;
    }
  }

  return next;
}

export interface DuplicateNodesResult {
  readonly diagram: ConceptualDiagram;
  readonly createdRefs: readonly DiagramNodeRef[];
}

/**
 * Duplica nós selecionados (entidades + seus atributos, relacionamentos + conexões internas,
 * pares associativos, especializações com pai duplicado, notas ou atributos isolados) em um
 * único passo atômico de histórico Undo.
 */
export function duplicateNodes(
  diagram: ConceptualDiagram,
  targets: readonly DiagramNodeRef[],
  offset: { readonly dx: number; readonly dy: number } = { dx: 40, dy: 40 },
  now?: string,
): DuplicateNodesResult {
  if (targets.length === 0) {
    return { diagram, createdRefs: [] };
  }

  const dx = Number.isFinite(offset.dx) ? offset.dx : 40;
  const dy = Number.isFinite(offset.dy) ? offset.dy : 40;

  const selectedEntityIds = new Set<string>();
  const selectedRelIds = new Set<string>();
  const selectedSpecIds = new Set<string>();
  const selectedNoteIds = new Set<string>();
  const selectedAttrIds = new Set<string>();

  for (const target of targets) {
    switch (target.kind) {
      case 'entity':
        if (diagram.entities.some((e) => e.id === target.id)) selectedEntityIds.add(target.id);
        break;
      case 'relationship':
        if (diagram.relationships.some((r) => r.id === target.id)) selectedRelIds.add(target.id);
        break;
      case 'specialization':
        if (diagram.specializations.some((s) => s.id === target.id)) selectedSpecIds.add(target.id);
        break;
      case 'note':
        if (getCanvasNotes(diagram).some((n) => n.id === target.id)) selectedNoteIds.add(target.id);
        break;
      case 'attribute':
        if (diagram.attributes.some((a) => a.id === target.id)) selectedAttrIds.add(target.id);
        break;
    }
  }

  // Mantém pares associativos íntegros (entidade associativa <-> relacionamento encapsulado)
  for (const entity of diagram.entities) {
    if (entity.kind !== 'associative' || !entity.associatedRelationshipId) continue;
    const relExists = diagram.relationships.some((r) => r.id === entity.associatedRelationshipId);
    if (!relExists) continue;
    if (selectedEntityIds.has(entity.id)) {
      selectedRelIds.add(entity.associatedRelationshipId);
    } else if (selectedRelIds.has(entity.associatedRelationshipId)) {
      selectedEntityIds.add(entity.id);
    }
  }

  const entityIdMap = new Map<string, string>();
  const relIdMap = new Map<string, string>();
  const createdRefs: DiagramNodeRef[] = [];

  for (const id of selectedEntityIds) entityIdMap.set(id, createId('ent'));
  for (const id of selectedRelIds) relIdMap.set(id, createId('rel'));

  const newEntities: ConceptualEntity[] = [];
  const allEntityNames = diagram.entities.map((e) => e.name);
  for (const entity of diagram.entities) {
    const newId = entityIdMap.get(entity.id);
    if (!newId) continue;
    const name = getNextUniqueName(entity.name, allEntityNames);
    allEntityNames.push(name);
    const remappedRelId =
      entity.kind === 'associative' && entity.associatedRelationshipId
        ? relIdMap.get(entity.associatedRelationshipId)
        : undefined;
    newEntities.push({
      id: newId,
      name,
      kind: entity.kind,
      ...(remappedRelId ? { associatedRelationshipId: remappedRelId } : {}),
      position: clampPosition({ x: entity.position.x + dx, y: entity.position.y + dy }, entity.position),
      ...(entity.notes !== undefined ? { notes: entity.notes } : {}),
    });
    createdRefs.push({ kind: 'entity', id: newId });
  }

  const newRelationships: ConceptualRelationship[] = [];
  const allRelNames = diagram.relationships.map((r) => r.name);
  for (const rel of diagram.relationships) {
    const newId = relIdMap.get(rel.id);
    if (!newId) continue;
    const name = getNextUniqueName(rel.name, allRelNames);
    allRelNames.push(name);
    const connections: RelationshipConnection[] = rel.connections
      .filter((conn) => entityIdMap.has(conn.entityId))
      .map((conn) => ({
        ...conn,
        id: createId('conn'),
        entityId: entityIdMap.get(conn.entityId)!,
      }));
    newRelationships.push({
      id: newId,
      name,
      identifying: rel.identifying,
      connections,
      position: clampPosition({ x: rel.position.x + dx, y: rel.position.y + dy }, rel.position),
      ...(rel.notes !== undefined ? { notes: rel.notes } : {}),
    });
    createdRefs.push({ kind: 'relationship', id: newId });
  }

  const newAttributes: ConceptualAttribute[] = [];
  const clonedSourceAttrIds = new Set<string>();

  const cloneAttributeSubtree = (
    sourceAttr: ConceptualAttribute,
    newOwnerId: string,
    newOwnerKind: AttributeOwnerKind,
    overrideName: string | undefined,
    shiftX: number,
    shiftY: number,
    visited = new Set<string>(),
  ): string => {
    const newAttrId = createId('attr');
    clonedSourceAttrIds.add(sourceAttr.id);
    visited.add(sourceAttr.id);
    newAttributes.push({
      ...sourceAttr,
      id: newAttrId,
      ownerId: newOwnerId,
      ownerKind: newOwnerKind,
      name: overrideName ?? sourceAttr.name,
      position: clampPosition(
        { x: sourceAttr.position.x + shiftX, y: sourceAttr.position.y + shiftY },
        sourceAttr.position,
      ),
    });

    const children = getAttributesOf(diagram, sourceAttr.id, 'attribute');
    for (const child of children) {
      if (visited.has(child.id)) continue;
      cloneAttributeSubtree(child, newAttrId, 'attribute', undefined, shiftX, shiftY, visited);
    }
    return newAttrId;
  };

  // Clona árvores de atributos das entidades e relacionamentos duplicados
  for (const [oldEntityId, newEntityId] of entityIdMap.entries()) {
    for (const attr of getAttributesOf(diagram, oldEntityId, 'entity')) {
      cloneAttributeSubtree(attr, newEntityId, 'entity', undefined, dx, dy);
    }
  }
  for (const [oldRelId, newRelId] of relIdMap.entries()) {
    for (const attr of getAttributesOf(diagram, oldRelId, 'relationship')) {
      cloneAttributeSubtree(attr, newRelId, 'relationship', undefined, dx, dy);
    }
  }

  // Clona atributos selecionados isoladamente (cujo dono não foi duplicado) no mesmo dono
  for (const attr of diagram.attributes) {
    if (!selectedAttrIds.has(attr.id) || clonedSourceAttrIds.has(attr.id)) continue;
    // Pula se algum ancestral atributo também foi selecionado isoladamente
    let hasSelectedAncestor = false;
    let cur = attr;
    const guard = new Set<string>([cur.id]);
    while (cur.ownerKind === 'attribute') {
      if (selectedAttrIds.has(cur.ownerId)) {
        hasSelectedAncestor = true;
        break;
      }
      if (guard.has(cur.ownerId)) break;
      guard.add(cur.ownerId);
      const parent = diagram.attributes.find((a) => a.id === cur.ownerId);
      if (!parent) break;
      cur = parent;
    }
    if (hasSelectedAncestor) continue;

    const existingSiblings = [
      ...getAttributesOf(diagram, attr.ownerId, attr.ownerKind),
      ...newAttributes.filter((a) => a.ownerId === attr.ownerId && a.ownerKind === attr.ownerKind),
    ];
    const existingSiblingNames = existingSiblings.map((a) => a.name);
    const clonedName = getNextUniqueName(attr.name, existingSiblingNames);
    const shiftY =
      attr.ownerKind === 'attribute'
        ? Math.max(...existingSiblings.map((a) => a.position.y), attr.position.y) + 24 - attr.position.y
        : Math.min(...existingSiblings.map((a) => a.position.y), attr.position.y) - 24 - attr.position.y;
    const newAttrId = cloneAttributeSubtree(
      attr,
      attr.ownerId,
      attr.ownerKind,
      clonedName,
      0,
      shiftY,
    );
    createdRefs.push({ kind: 'attribute', id: newAttrId });
  }

  const newSpecializations: ConceptualSpecialization[] = [];
  for (const spec of diagram.specializations) {
    if (!selectedSpecIds.has(spec.id)) continue;
    const newParentId = entityIdMap.get(spec.parentEntityId);
    if (!newParentId) continue;
    const newSpecId = createId('spec');
    newSpecializations.push({
      ...spec,
      id: newSpecId,
      parentEntityId: newParentId,
      childEntityIds: spec.childEntityIds
        .map((cid) => entityIdMap.get(cid))
        .filter((cid): cid is string => Boolean(cid) && cid !== newParentId),
      position: clampPosition({ x: spec.position.x + dx, y: spec.position.y + dy }, spec.position),
    });
    createdRefs.push({ kind: 'specialization', id: newSpecId });
  }

  const currentNotes = getCanvasNotes(diagram);
  const newNotes: ConceptualCanvasNote[] = [];
  for (const note of currentNotes) {
    if (!selectedNoteIds.has(note.id)) continue;
    const newNoteId = createId('note');
    newNotes.push({
      ...note,
      id: newNoteId,
      position: clampPosition({ x: note.position.x + dx, y: note.position.y + dy }, note.position),
    });
    createdRefs.push({ kind: 'note', id: newNoteId });
  }

  if (createdRefs.length === 0) {
    return { diagram, createdRefs: [] };
  }

  const mergedNotes = [...currentNotes, ...newNotes];
  const nextDiagram: ConceptualDiagram = {
    ...diagram,
    entities: [...diagram.entities, ...newEntities],
    relationships: [...diagram.relationships, ...newRelationships],
    attributes: [...diagram.attributes, ...newAttributes],
    specializations: [...diagram.specializations, ...newSpecializations],
    ...(mergedNotes.length > 0 ? { canvasNotes: mergedNotes } : {}),
    updatedAt: resolveTimestamp(now),
  };

  if (countDiagramElements(nextDiagram) > MAX_TOTAL_ELEMENTS) {
    return { diagram, createdRefs: [] };
  }

  return {
    diagram: nextDiagram,
    createdRefs,
  };
}
