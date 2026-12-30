import {
  CURRENT_SCHEMA_VERSION,
  MAX_CANVAS_NOTE_WIDTH,
  MAX_COORDINATE_ABS,
  MAX_EXERCISE_AUTHOR_LENGTH,
  MAX_EXERCISE_PROMPT_LENGTH,
  MAX_EXERCISE_TITLE_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_REFERENCE_ELEMENTS,
  MAX_ROLE_LENGTH,
  MAX_TOTAL_ELEMENTS,
  MIN_CANVAS_NOTE_WIDTH,
  countDiagramElements,
  type AnchorSide,
  type AttributeOwnerKind,
  type Cardinality,
  type CardinalityMax,
  type CardinalityMin,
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

export type DeserializeResult =
  | { readonly ok: true; readonly diagram: ConceptualDiagram }
  | { readonly ok: false; readonly error: string };

export interface SerializeOptions {
  readonly pretty?: boolean;
}

type JsonRecord = Record<string, unknown>;
type NotesParseResult =
  | { readonly ok: true; readonly notes?: string }
  | { readonly ok: false; readonly error: string };
type MigrateResult =
  | { readonly ok: true; readonly record: JsonRecord }
  | { readonly ok: false; readonly error: string };

const VALID_ENTITY_KINDS: ReadonlySet<EntityKind> = new Set(['strong', 'weak', 'associative']);
const VALID_OWNER_KINDS: ReadonlySet<AttributeOwnerKind> = new Set([
  'entity',
  'relationship',
  'attribute',
]);
const VALID_CARDINALITY_MIN: ReadonlySet<CardinalityMin> = new Set(['0', '1']);
const VALID_CARDINALITY_MAX: ReadonlySet<CardinalityMax> = new Set(['1', 'n']);
const VALID_ANCHOR_SIDES: ReadonlySet<AnchorSide> = new Set([
  'auto',
  'top',
  'right',
  'bottom',
  'left',
]);
const VALID_EXERCISE_MODES: ReadonlySet<ExerciseMode> = new Set(['assessment', 'self-study']);

const MAX_JSON_SIZE = 2 * 1024 * 1024;
const MAX_ID_LENGTH = 128;
const INVISIBLE_OR_CONTROL_PATTERN =
  /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060\u2066-\u2069\uFEFF\uFFFE\uFFFF]/g;
const INVISIBLE_VISIBLE_CHECK_PATTERN = /[\u00AD\u034F\u180E\u200B-\u200D\u2060\uFEFF]/g;

function stripLoneSurrogates(value: string): string {
  return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) =>
    m.length === 2 ? m : '',
  );
}

function sanitizeSingleLineText(value: string): string {
  return stripLoneSurrogates(value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(INVISIBLE_OR_CONTROL_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, maxLength = MAX_NAME_LENGTH): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > maxLength) return false;
  return sanitizeSingleLineText(value).length > 0;
}

function isValidId(value: unknown): value is string {
  if (!isNonEmptyString(value, MAX_ID_LENGTH)) return false;
  return (
    value.trim() === value &&
    stripLoneSurrogates(value) === value &&
    value.replace(INVISIBLE_OR_CONTROL_PATTERN, '') === value
  );
}

function isValidIsoDate(value: unknown): value is string {
  return isNonEmptyString(value) && !Number.isNaN(Date.parse(value));
}

function parseOptionalNotes(value: unknown, context: string): NotesParseResult {
  if (value === undefined) return { ok: true };
  if (typeof value !== 'string') {
    return { ok: false, error: `${context}: campo "notes" deve ser texto.` };
  }
  if (value.length > MAX_NOTES_LENGTH) {
    return {
      ok: false,
      error: `${context}: campo "notes" excede o limite de ${MAX_NOTES_LENGTH} caracteres.`,
    };
  }
  const cleaned = stripLoneSurrogates(value)
    .replace(MULTILINE_CONTROL_PATTERN, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  const visible = cleaned.replace(INVISIBLE_VISIBLE_CHECK_PATTERN, '').trim();
  return visible.length > 0 ? { ok: true, notes: cleaned } : { ok: true };
}

function migrateToCurrentSchema(parsed: JsonRecord): MigrateResult {
  const version = parsed.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    return { ok: false, error: 'Campo "schemaVersion" ausente ou inválido.' };
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Este arquivo foi criado em uma versão mais recente do NexoER (schema ${version}). Atualize a página para abri-lo.`,
    };
  }
  if (version < 1) {
    return { ok: false, error: `Versão de schema não suportada (${version}).` };
  }
  return { ok: true, record: parsed };
}

function parsePosition(value: unknown, context: string): Position | string {
  if (!isRecord(value)) {
    return `${context}: posição inválida.`;
  }
  if (
    typeof value.x !== 'number' ||
    !Number.isFinite(value.x) ||
    typeof value.y !== 'number' ||
    !Number.isFinite(value.y) ||
    Math.abs(value.x) > MAX_COORDINATE_ABS ||
    Math.abs(value.y) > MAX_COORDINATE_ABS
  ) {
    return `${context}: coordenadas x e y precisam ser números finitos entre -${MAX_COORDINATE_ABS} e ${MAX_COORDINATE_ABS}.`;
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

function parseEntities(raw: unknown, globalIds: Set<string>): readonly ConceptualEntity[] | string {
  if (!Array.isArray(raw)) {
    return 'Campo "entities" deve ser uma lista.';
  }

  const entities: ConceptualEntity[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Entidade[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isValidId(item.id)) return `${label}: campo "id" obrigatório ou inválido.`;
    if (globalIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    globalIds.add(item.id);

    if (!isNonEmptyString(item.name)) return `${label}: campo "name" obrigatório.`;
    if (typeof item.kind !== 'string' || !VALID_ENTITY_KINDS.has(item.kind as EntityKind)) {
      return `${label}: tipo de entidade inválido.`;
    }

    const position = parsePosition(item.position, label);
    if (typeof position === 'string') return position;

    if (
      item.associatedRelationshipId !== undefined &&
      !isValidId(item.associatedRelationshipId)
    ) {
      return `${label}: campo "associatedRelationshipId" inválido.`;
    }

    if (item.kind !== 'associative' && item.associatedRelationshipId !== undefined) {
      return `${label}: apenas entidades associativas podem referenciar um relacionamento.`;
    }

    const notesResult = parseOptionalNotes(item.notes, label);
    if (!notesResult.ok) return notesResult.error;

    entities.push({
      id: item.id,
      name: sanitizeSingleLineText(item.name),
      kind: item.kind as EntityKind,
      position,
      ...(typeof item.associatedRelationshipId === 'string'
        ? { associatedRelationshipId: item.associatedRelationshipId }
        : {}),
      ...(notesResult.notes !== undefined ? { notes: notesResult.notes } : {}),
    });
  }

  return entities;
}

function parseRelationships(
  raw: unknown,
  globalIds: Set<string>,
): readonly ConceptualRelationship[] | string {
  if (!Array.isArray(raw)) {
    return 'Campo "relationships" deve ser uma lista.';
  }

  const relationships: ConceptualRelationship[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Relacionamento[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isValidId(item.id)) return `${label}: campo "id" obrigatório ou inválido.`;
    if (globalIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    globalIds.add(item.id);

    if (!isNonEmptyString(item.name)) return `${label}: campo "name" obrigatório.`;
    if (typeof item.identifying !== 'boolean') {
      return `${label}: campo "identifying" deve ser booleano.`;
    }

    const position = parsePosition(item.position, label);
    if (typeof position === 'string') return position;

    if (!Array.isArray(item.connections)) {
      return `${label}: campo "connections" deve ser uma lista.`;
    }

    const connections: RelationshipConnection[] = [];
    for (let j = 0; j < item.connections.length; j++) {
      const conn = item.connections[j];
      const connLabel = `${label}.connections[${j}]`;
      if (!isRecord(conn)) return `${connLabel}: formato inválido.`;
      if (!isValidId(conn.id)) return `${connLabel}: campo "id" obrigatório ou inválido.`;
      if (globalIds.has(conn.id)) return `${connLabel}: id duplicado "${conn.id}".`;
      globalIds.add(conn.id);

      if (!isValidId(conn.entityId)) return `${connLabel}: campo "entityId" obrigatório ou inválido.`;
      const cardinality = parseCardinality(conn.cardinality, connLabel);
      if (typeof cardinality === 'string') return cardinality;

      if (conn.role !== undefined && (typeof conn.role !== 'string' || conn.role.length > MAX_ROLE_LENGTH)) {
        return `${connLabel}: campo "role" deve ser texto com até ${MAX_ROLE_LENGTH} caracteres.`;
      }

      if (
        conn.entityAnchor !== undefined &&
        (typeof conn.entityAnchor !== 'string' ||
          !VALID_ANCHOR_SIDES.has(conn.entityAnchor as AnchorSide))
      ) {
        return `${connLabel}: campo "entityAnchor" inválido.`;
      }

      if (
        conn.relationshipAnchor !== undefined &&
        (typeof conn.relationshipAnchor !== 'string' ||
          !VALID_ANCHOR_SIDES.has(conn.relationshipAnchor as AnchorSide))
      ) {
        return `${connLabel}: campo "relationshipAnchor" inválido.`;
      }

      const trimmedRole =
        typeof conn.role === 'string' ? sanitizeSingleLineText(conn.role) : undefined;
      const entityAnchor =
        typeof conn.entityAnchor === 'string' && conn.entityAnchor !== 'auto'
          ? (conn.entityAnchor as AnchorSide)
          : undefined;
      const relationshipAnchor =
        typeof conn.relationshipAnchor === 'string' && conn.relationshipAnchor !== 'auto'
          ? (conn.relationshipAnchor as AnchorSide)
          : undefined;

      connections.push({
        id: conn.id,
        entityId: conn.entityId,
        cardinality,
        ...(trimmedRole ? { role: trimmedRole } : {}),
        ...(entityAnchor !== undefined ? { entityAnchor } : {}),
        ...(relationshipAnchor !== undefined ? { relationshipAnchor } : {}),
      });
    }

    const notesResult = parseOptionalNotes(item.notes, label);
    if (!notesResult.ok) return notesResult.error;

    relationships.push({
      id: item.id,
      name: sanitizeSingleLineText(item.name),
      identifying: item.identifying,
      position,
      connections,
      ...(notesResult.notes !== undefined ? { notes: notesResult.notes } : {}),
    });
  }

  return relationships;
}

function parseAttributes(
  raw: unknown,
  globalIds: Set<string>,
): readonly ConceptualAttribute[] | string {
  if (!Array.isArray(raw)) {
    return 'Campo "attributes" deve ser uma lista.';
  }

  const attributes: ConceptualAttribute[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Atributo[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isValidId(item.id)) return `${label}: campo "id" obrigatório ou inválido.`;
    if (globalIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    globalIds.add(item.id);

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

    const notesResult = parseOptionalNotes(item.notes, label);
    if (!notesResult.ok) return notesResult.error;

    attributes.push({
      id: item.id,
      ownerId: item.ownerId,
      ownerKind: item.ownerKind as AttributeOwnerKind,
      name: sanitizeSingleLineText(item.name),
      isIdentifier: item.isIdentifier as boolean,
      isPartialKey: item.isPartialKey as boolean,
      isMultivalued: item.isMultivalued as boolean,
      isDerived: item.isDerived as boolean,
      isOptional: item.isOptional as boolean,
      position,
      ...(notesResult.notes !== undefined ? { notes: notesResult.notes } : {}),
    });
  }

  return attributes;
}

function parseSpecializations(
  raw: unknown,
  globalIds: Set<string>,
): readonly ConceptualSpecialization[] | string {
  if (!Array.isArray(raw)) {
    return 'Campo "specializations" deve ser uma lista.';
  }

  const specializations: ConceptualSpecialization[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Especialização[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isValidId(item.id)) return `${label}: campo "id" obrigatório ou inválido.`;
    if (globalIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    globalIds.add(item.id);

    if (!isNonEmptyString(item.parentEntityId)) {
      return `${label}: campo "parentEntityId" obrigatório.`;
    }
    if (!Array.isArray(item.childEntityIds)) {
      return `${label}: campo "childEntityIds" deve ser uma lista.`;
    }

    const seenChildren = new Set<string>();
    const childEntityIds: string[] = [];
    for (const childId of item.childEntityIds) {
      if (!isNonEmptyString(childId)) {
        return `${label}: item inválido em "childEntityIds".`;
      }
      if (childId === item.parentEntityId) {
        return `${label}: a entidade pai não pode constar em "childEntityIds".`;
      }
      if (seenChildren.has(childId)) {
        return `${label}: entidade filha duplicada "${childId}".`;
      }
      seenChildren.add(childId);
      childEntityIds.push(childId);
    }

    if (typeof item.total !== 'boolean' || typeof item.disjoint !== 'boolean') {
      return `${label}: campos "total" e "disjoint" devem ser booleanos.`;
    }

    const position = parsePosition(item.position, label);
    if (typeof position === 'string') return position;

    const notesResult = parseOptionalNotes(item.notes, label);
    if (!notesResult.ok) return notesResult.error;

    specializations.push({
      id: item.id,
      parentEntityId: item.parentEntityId,
      childEntityIds,
      total: item.total,
      disjoint: item.disjoint,
      position,
      ...(notesResult.notes !== undefined ? { notes: notesResult.notes } : {}),
    });
  }

  return specializations;
}

const MULTILINE_CONTROL_PATTERN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028-\u202E\u2066-\u2069\uFFFE\uFFFF]/g;

function parseCanvasNotes(
  raw: unknown,
  globalIds: Set<string>,
): readonly ConceptualCanvasNote[] | undefined | string {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    return 'Campo "canvasNotes" deve ser uma lista.';
  }

  const notes: ConceptualCanvasNote[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const label = `Nota[${i}]`;
    if (!isRecord(item)) return `${label}: formato inválido.`;
    if (!isValidId(item.id)) return `${label}: campo "id" obrigatório ou inválido.`;
    if (globalIds.has(item.id)) return `${label}: id duplicado "${item.id}".`;
    globalIds.add(item.id);

    if (typeof item.text !== 'string' || item.text.length > MAX_NOTES_LENGTH) {
      return `${label}: campo "text" deve ser texto com até ${MAX_NOTES_LENGTH} caracteres.`;
    }
    const cleanedText = stripLoneSurrogates(item.text)
      .replace(MULTILINE_CONTROL_PATTERN, '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (cleanedText.replace(/[\u200B-\u200D\uFEFF]/g, '').trim().length === 0) {
      return `${label}: campo "text" obrigatório.`;
    }

    const position = parsePosition(item.position, label);
    if (typeof position === 'string') return position;

    let width: number | undefined;
    if (item.width !== undefined) {
      if (
        typeof item.width !== 'number' ||
        !Number.isFinite(item.width) ||
        item.width < MIN_CANVAS_NOTE_WIDTH ||
        item.width > MAX_CANVAS_NOTE_WIDTH
      ) {
        return `${label}: campo "width" deve ser um número entre ${MIN_CANVAS_NOTE_WIDTH} e ${MAX_CANVAS_NOTE_WIDTH}.`;
      }
      width = Math.round(item.width);
    }

    notes.push({
      id: item.id,
      text: cleanedText,
      position,
      ...(width !== undefined ? { width } : {}),
    });
  }

  return notes.length > 0 ? notes : undefined;
}

function validateReferences(diagram: ConceptualDiagram): string | undefined {
  const entityIds = new Set(diagram.entities.map((e) => e.id));
  const relationshipIds = new Set(diagram.relationships.map((r) => r.id));
  const attributeById = new Map(diagram.attributes.map((a) => [a.id, a]));

  const associativeEntityByRelId = new Map<string, ConceptualEntity>();

  for (const entity of diagram.entities) {
    if (entity.associatedRelationshipId !== undefined) {
      if (!relationshipIds.has(entity.associatedRelationshipId)) {
        return `Entidade "${entity.name}" aponta para um relacionamento inexistente ("${entity.associatedRelationshipId}").`;
      }
      if (associativeEntityByRelId.has(entity.associatedRelationshipId)) {
        return `Relacionamento "${entity.associatedRelationshipId}" já está encapsulado por outra entidade associativa.`;
      }
      associativeEntityByRelId.set(entity.associatedRelationshipId, entity);
    }
  }

  for (const rel of diagram.relationships) {
    const encapsulatingEntity = associativeEntityByRelId.get(rel.id);
    for (const conn of rel.connections) {
      if (!entityIds.has(conn.entityId)) {
        return `Relacionamento "${rel.name}" aponta para uma entidade inexistente ("${conn.entityId}").`;
      }
      if (encapsulatingEntity && conn.entityId === encapsulatingEntity.id) {
        return `Entidade associativa "${encapsulatingEntity.name}" não pode participar do relacionamento que encapsula ("${rel.name}").`;
      }
    }
  }

  const verifiedAcyclic = new Set<string>();
  for (const attr of diagram.attributes) {
    if (attr.ownerKind === 'entity' && !entityIds.has(attr.ownerId)) {
      return `Atributo "${attr.name}" referencia entidade inexistente ("${attr.ownerId}").`;
    }
    if (attr.ownerKind === 'relationship' && !relationshipIds.has(attr.ownerId)) {
      return `Atributo "${attr.name}" referencia relacionamento inexistente ("${attr.ownerId}").`;
    }
    if (attr.ownerKind === 'attribute') {
      if (!attributeById.has(attr.ownerId)) {
        return `Subatributo "${attr.name}" referencia atributo inexistente ("${attr.ownerId}").`;
      }
      if (verifiedAcyclic.has(attr.id)) continue;
      const visited = new Set<string>([attr.id]);
      let cursor: ConceptualAttribute | undefined = attributeById.get(attr.ownerId);
      while (cursor && !verifiedAcyclic.has(cursor.id)) {
        if (visited.has(cursor.id)) {
          return `Ciclo detectado na hierarquia do subatributo "${attr.name}".`;
        }
        visited.add(cursor.id);
        cursor =
          cursor.ownerKind === 'attribute' ? attributeById.get(cursor.ownerId) : undefined;
      }
      for (const id of visited) {
        verifiedAcyclic.add(id);
      }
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
 * Normaliza um diagrama antes de persistir ou serializar:
 * - remove `referenceDiagram` se `mode === 'assessment'`
 * - remove eventual `exercise` aninhado dentro de `referenceDiagram`
 */
export function sanitizeDiagramForSerialization(diagram: ConceptualDiagram): ConceptualDiagram {
  if (!diagram.exercise) {
    return diagram;
  }
  if (diagram.exercise.mode !== 'self-study' && diagram.exercise.referenceDiagram !== undefined) {
    return {
      ...diagram,
      exercise: {
        title: diagram.exercise.title,
        prompt: diagram.exercise.prompt,
        ...(diagram.exercise.author ? { author: diagram.exercise.author } : {}),
        mode: 'assessment',
      },
    };
  }
  if (
    diagram.exercise.mode === 'self-study' &&
    diagram.exercise.referenceDiagram?.exercise !== undefined
  ) {
    const { exercise: _nested, ...cleanRef } = diagram.exercise.referenceDiagram;
    return {
      ...diagram,
      exercise: {
        ...diagram.exercise,
        referenceDiagram: cleanRef,
      },
    };
  }
  return diagram;
}

/**
 * Serializa um diagrama conceitual para JSON (.nexoer.json).
 * Garante defensivamente que um exercício em modo avaliação nunca exporte `referenceDiagram`
 * nem permita recursão de `exercise` dentro do gabarito.
 */
export function serializeDiagram(
  diagram: ConceptualDiagram,
  options: SerializeOptions = {},
): string {
  const safeDiagram = sanitizeDiagramForSerialization(diagram);
  return options.pretty === false
    ? JSON.stringify(safeDiagram)
    : JSON.stringify(safeDiagram, null, 2);
}

type ExerciseParseResult =
  | { readonly ok: true; readonly exercise?: ConceptualExercise }
  | { readonly ok: false; readonly error: string };

function parseExercise(raw: unknown, mainElementCount: number): ExerciseParseResult {
  if (raw === undefined) {
    return { ok: true };
  }
  if (!isRecord(raw)) {
    return { ok: false, error: 'Campo "exercise" deve ser um objeto.' };
  }

  if (!isNonEmptyString(raw.title, MAX_EXERCISE_TITLE_LENGTH)) {
    return {
      ok: false,
      error: `Exercício: campo "title" obrigatório (até ${MAX_EXERCISE_TITLE_LENGTH} caracteres).`,
    };
  }

  if (typeof raw.prompt !== 'string' || raw.prompt.length > MAX_EXERCISE_PROMPT_LENGTH) {
    return {
      ok: false,
      error: `Exercício: campo "prompt" deve ser texto com até ${MAX_EXERCISE_PROMPT_LENGTH} caracteres.`,
    };
  }
  const cleanedPrompt = stripLoneSurrogates(raw.prompt)
    .replace(MULTILINE_CONTROL_PATTERN, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  const visiblePrompt = cleanedPrompt.replace(INVISIBLE_VISIBLE_CHECK_PATTERN, '').trim();
  if (visiblePrompt.length === 0) {
    return { ok: false, error: 'Exercício: campo "prompt" não pode estar vazio.' };
  }

  let author: string | undefined;
  if (raw.author !== undefined) {
    if (typeof raw.author !== 'string' || raw.author.length > MAX_EXERCISE_AUTHOR_LENGTH) {
      return {
        ok: false,
        error: `Exercício: campo "author" deve ser texto com até ${MAX_EXERCISE_AUTHOR_LENGTH} caracteres.`,
      };
    }
    const sanitizedAuthor = sanitizeSingleLineText(raw.author);
    if (sanitizedAuthor.length > 0) {
      author = sanitizedAuthor;
    }
  }

  if (typeof raw.mode !== 'string' || !VALID_EXERCISE_MODES.has(raw.mode as ExerciseMode)) {
    return {
      ok: false,
      error: 'Exercício: campo "mode" deve ser "assessment" ou "self-study".',
    };
  }
  const mode = raw.mode as ExerciseMode;

  if (mode === 'assessment' && raw.referenceDiagram !== undefined) {
    return {
      ok: false,
      error: 'Exercício em modo avaliação ("assessment") não pode conter gabarito embutido.',
    };
  }

  let referenceDiagram: ConceptualDiagram | undefined;
  if (raw.referenceDiagram !== undefined) {
    if (!isRecord(raw.referenceDiagram)) {
      return { ok: false, error: 'Exercício: campo "referenceDiagram" deve ser um objeto.' };
    }
    const refResult = parseDiagramCore(raw.referenceDiagram, { allowExercise: false });
    if (!refResult.ok) {
      return { ok: false, error: `Gabarito embutido inválido: ${refResult.error}` };
    }
    const refElements = countDiagramElements(refResult.diagram);
    if (refElements > MAX_REFERENCE_ELEMENTS) {
      return {
        ok: false,
        error: `O gabarito embutido excede o limite de ${MAX_REFERENCE_ELEMENTS} elementos.`,
      };
    }
    if (mainElementCount + refElements > MAX_TOTAL_ELEMENTS) {
      return {
        ok: false,
        error: `A soma de elementos do diagrama e do gabarito excede o limite de ${MAX_TOTAL_ELEMENTS} elementos.`,
      };
    }
    referenceDiagram = refResult.diagram;
  }

  return {
    ok: true,
    exercise: {
      title: sanitizeSingleLineText(raw.title),
      prompt: cleanedPrompt,
      ...(author !== undefined ? { author } : {}),
      mode,
      ...(referenceDiagram !== undefined ? { referenceDiagram } : {}),
    },
  };
}

function parseDiagramCore(
  parsed: JsonRecord,
  options: { readonly allowExercise: boolean },
): DeserializeResult {
  const migrated = migrateToCurrentSchema(parsed);
  if (!migrated.ok) {
    return migrated;
  }

  const record = migrated.record;

  if (!options.allowExercise && 'exercise' in record && record.exercise !== undefined) {
    return {
      ok: false,
      error: 'O gabarito embutido não pode conter outro exercício aninhado.',
    };
  }

  if (
    !isValidId(record.id) ||
    !isNonEmptyString(record.name) ||
    !isValidIsoDate(record.createdAt) ||
    !isValidIsoDate(record.updatedAt)
  ) {
    return {
      ok: false,
      error: 'Metadados obrigatórios do diagrama (id, name, createdAt, updatedAt) estão ausentes ou inválidos.',
    };
  }

  const diagramNotesResult = parseOptionalNotes(record.notes, 'Diagrama');
  if (!diagramNotesResult.ok) {
    return { ok: false, error: diagramNotesResult.error };
  }

  const globalIds = new Set<string>([record.id]);

  const entities = parseEntities(record.entities, globalIds);
  if (typeof entities === 'string') return { ok: false, error: entities };

  const relationships = parseRelationships(record.relationships, globalIds);
  if (typeof relationships === 'string') return { ok: false, error: relationships };

  const attributes = parseAttributes(record.attributes, globalIds);
  if (typeof attributes === 'string') return { ok: false, error: attributes };

  const specializations = parseSpecializations(record.specializations, globalIds);
  if (typeof specializations === 'string') return { ok: false, error: specializations };

  const canvasNotes = parseCanvasNotes(record.canvasNotes, globalIds);
  if (typeof canvasNotes === 'string') return { ok: false, error: canvasNotes };

  const totalConnections = relationships.reduce((acc, rel) => acc + rel.connections.length, 0);
  const totalElements =
    entities.length +
    relationships.length +
    attributes.length +
    specializations.length +
    (canvasNotes?.length ?? 0) +
    totalConnections;
  if (totalElements > MAX_TOTAL_ELEMENTS) {
    return {
      ok: false,
      error: `O diagrama excede o limite de ${MAX_TOTAL_ELEMENTS} elementos suportados.`,
    };
  }

  let exercise: ConceptualExercise | undefined;
  if (options.allowExercise && record.exercise !== undefined) {
    const exerciseResult = parseExercise(record.exercise, totalElements);
    if (!exerciseResult.ok) {
      return { ok: false, error: exerciseResult.error };
    }
    exercise = exerciseResult.exercise;
  }

  const diagram: ConceptualDiagram = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: record.id,
    name: sanitizeSingleLineText(record.name),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...(diagramNotesResult.notes !== undefined ? { notes: diagramNotesResult.notes } : {}),
    entities,
    relationships,
    attributes,
    specializations,
    ...(canvasNotes !== undefined ? { canvasNotes } : {}),
    ...(exercise !== undefined ? { exercise } : {}),
  };

  const refError = validateReferences(diagram);
  if (refError) {
    return { ok: false, error: refError };
  }

  return { ok: true, diagram };
}

/**
 * Lê e valida um texto JSON no formato .nexoer.json, retornando erros legíveis caso esteja inválido.
 */
export function deserializeDiagram(raw: string): DeserializeResult {
  if (raw.length > MAX_JSON_SIZE) {
    return {
      ok: false,
      error: 'O arquivo excede o tamanho máximo suportado (2 MB).',
    };
  }

  const cleaned = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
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

  return parseDiagramCore(parsed, { allowExercise: true });
}
