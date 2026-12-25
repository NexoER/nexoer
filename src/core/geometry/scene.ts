import {
  DEFAULT_CANVAS_NOTE_WIDTH,
  MAX_CANVAS_NOTE_WIDTH,
  MIN_CANVAS_NOTE_WIDTH,
  formatCardinality,
  getCanvasNotes,
  type ConceptualAttribute,
  type ConceptualCanvasNote,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
  type ConceptualSpecialization,
  type DiagramNotation,
  type Position,
} from '../model/diagram.ts';
import {
  ATTRIBUTE_RADIUS,
  CHEN_ATTR_MAX_VISUAL_UNITS,
  CHEN_SPEC_RADIUS,
  ENTITY_HEIGHT,
  RELATIONSHIP_HEIGHT,
  SPECIALIZATION_SIZE,
  getAttributeEllipseRadii,
  getCardinalityLabelPosition,
  getDiamondAnchor,
  getDiamondAnchorSide,
  getEllipseAnchor,
  getEntityWidth,
  getRectAnchor,
  getRectAnchorSide,
  getRelationshipWidth,
  getSelfLoopPoints,
  measureVisualUnits,
  splitGraphemes,
  graphemeVisualUnits,
  truncateDisplayLabel,
} from './layout.ts';

export type SceneNodeKind = 'entity' | 'relationship' | 'attribute' | 'specialization' | 'note';

export type NodePositionResolver = (
  kind: SceneNodeKind,
  id: string,
  fallback: Position,
) => Position;

export const SPEC_TOTAL_LINE_OFFSET = 2.4;
export const SPEC_TOTAL_LINE_STROKE_WIDTH = 1.5;
export const CANVAS_NOTE_LINE_HEIGHT = 17;
export const MAX_CANVAS_NOTE_VISIBLE_LINES = 24;

export interface CanvasNoteSceneItem {
  readonly note: ConceptualCanvasNote;
  readonly pos: Position;
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly lines: readonly string[];
}

export interface EntitySceneItem {
  readonly entity: ConceptualEntity;
  readonly displayName: string;
  readonly pos: Position;
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly isEncapsulated: boolean;
}

export interface RelationshipSceneItem {
  readonly relationship: ConceptualRelationship;
  readonly displayName: string;
  readonly pos: Position;
  readonly width: number;
  readonly height: number;
  readonly outerPoints: string;
  readonly innerPoints?: string;
}

export interface ConnectionSceneItem {
  readonly id: string;
  readonly pathD?: string;
  readonly line?: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  };
  readonly labelPos: Position;
  readonly cardText: string;
  readonly role?: string;
  readonly roleBadgeWidth?: number;
}

export interface AttributeSceneItem {
  readonly attribute: ConceptualAttribute;
  readonly displayName: string;
  readonly pos: Position;
  readonly anchor: Position;
  readonly stemPoints: string;
  readonly labelOnLeft: boolean;
  readonly textX: number;
  readonly textY: number;
  readonly suffix: string;
  readonly ellipseRx: number;
  readonly ellipseRy: number;
  readonly partialKeyUnderline?: {
    readonly x1: number;
    readonly x2: number;
    readonly y: number;
  };
}

export interface SpecializationChildLine {
  readonly childId: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface SpecializationSceneItem {
  readonly specialization: ConceptualSpecialization;
  readonly parentName: string;
  readonly pos: Position;
  readonly parentAnchor: Position;
  readonly parentLineEnd: Position;
  readonly topApex: Position;
  readonly bottomMid: Position;
  readonly normalX: number;
  readonly normalY: number;
  readonly trianglePoints: string;
  readonly circleRadius: number;
  readonly chenSymbol: 'd' | 's';
  readonly constraintLabel: string;
  readonly labelPos: Position;
  readonly childLines: readonly SpecializationChildLine[];
}

export interface SceneBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
  readonly isEmpty: boolean;
}

export interface DiagramScene {
  readonly notation: DiagramNotation;
  readonly notes: readonly CanvasNoteSceneItem[];
  readonly linkedAssociativeEntities: readonly EntitySceneItem[];
  readonly standaloneEntities: readonly EntitySceneItem[];
  readonly relationships: readonly RelationshipSceneItem[];
  readonly connections: readonly ConnectionSceneItem[];
  readonly attributes: readonly AttributeSceneItem[];
  readonly specializations: readonly SpecializationSceneItem[];
  readonly bounds: SceneBounds;
}

const EMPTY_BOUNDS: SceneBounds = {
  minX: 0,
  minY: 0,
  maxX: 320,
  maxY: 180,
  width: 320,
  height: 180,
  isEmpty: true,
};

export function buildAttributeSuffix(
  attr: ConceptualAttribute,
  notation: DiagramNotation = 'heuser',
): string {
  if (notation === 'chen') {
    if (attr.isOptional && attr.isMultivalued) return ' (0,n)';
    if (attr.isOptional) return ' (0,1)';
    return '';
  }
  if (attr.isOptional && attr.isMultivalued) return ' (0,n)';
  if (attr.isOptional) return ' (0,1)';
  if (attr.isMultivalued) return ' (1,n)';
  return '';
}

function fmtCoord(value: number): string {
  const rounded = Number(value.toFixed(2));
  return String(rounded === 0 ? 0 : rounded);
}

export function diamondPoints(cx: number, cy: number, width: number, height: number): string {
  const hw = width / 2;
  const hh = height / 2;
  return `${fmtCoord(cx)},${fmtCoord(cy - hh)} ${fmtCoord(cx + hw)},${fmtCoord(cy)} ${fmtCoord(cx)},${fmtCoord(cy + hh)} ${fmtCoord(cx - hw)},${fmtCoord(cy)}`;
}

export function specializationTrianglePoints(cx: number, cy: number, size: number): string {
  const half = size / 2;
  return `${fmtCoord(cx)},${fmtCoord(cy - half)} ${fmtCoord(cx - half)},${fmtCoord(cy + half)} ${fmtCoord(cx + half)},${fmtCoord(cy + half)}`;
}

/**
 * Quebra texto de uma nota livre em linhas respeitando quebras manuais, grafemas compostos e largura visual.
 */
export function wrapCanvasNoteLines(
  text: string,
  maxCharsPerLine: number,
  maxLines = MAX_CANVAS_NOTE_VISIBLE_LINES,
): readonly string[] {
  const safeMaxUnits = Number.isFinite(maxCharsPerLine)
    ? Math.max(12, Math.floor(maxCharsPerLine))
    : 24;
  const safeMaxLines = Number.isFinite(maxLines) ? Math.max(1, Math.floor(maxLines)) : MAX_CANVAS_NOTE_VISIBLE_LINES;
  if (text.trim().length === 0) return ['Nota'];
  const paragraphs = text.replace(/\r\n?/g, '\n').split('\n');
  const wrapped: string[] = [];

  for (const paragraph of paragraphs) {
    if (wrapped.length > safeMaxLines) break;
    const trimmed = paragraph.trim();
    if (!trimmed) {
      wrapped.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = '';
    let currentLineUnits = 0;

    for (const word of words) {
      if (wrapped.length > safeMaxLines) break;
      const wordGraphemes = splitGraphemes(word);
      const wordUnits = wordGraphemes.reduce((sum, g) => sum + graphemeVisualUnits(g), 0);
      if (wordUnits > safeMaxUnits) {
        if (currentLine) {
          wrapped.push(currentLine);
          currentLine = '';
          currentLineUnits = 0;
        }
        let chunk = '';
        let chunkUnits = 0;
        for (const g of wordGraphemes) {
          const u = graphemeVisualUnits(g);
          if (chunk && chunkUnits + u > safeMaxUnits) {
            wrapped.push(chunk);
            if (wrapped.length > safeMaxLines) break;
            chunk = g;
            chunkUnits = u;
          } else {
            chunk += g;
            chunkUnits += u;
          }
        }
        if (chunk && wrapped.length <= safeMaxLines) {
          wrapped.push(chunk);
        }
        continue;
      }

      if (!currentLine) {
        currentLine = word;
        currentLineUnits = wordUnits;
      } else if (currentLineUnits + 1 + wordUnits <= safeMaxUnits) {
        currentLine = `${currentLine} ${word}`;
        currentLineUnits += 1 + wordUnits;
      } else {
        wrapped.push(currentLine);
        currentLine = word;
        currentLineUnits = wordUnits;
      }
    }

    if (currentLine && wrapped.length <= safeMaxLines) {
      wrapped.push(currentLine);
    }
  }

  if (wrapped.length === 0) {
    return ['Nota'];
  }

  if (wrapped.length > safeMaxLines) {
    const sliced = wrapped.slice(0, safeMaxLines);
    const lastLine = sliced[safeMaxLines - 1] ?? '';
    const lastUnits = measureVisualUnits(lastLine);
    sliced[safeMaxLines - 1] =
      lastUnits >= safeMaxUnits
        ? truncateDisplayLabel(lastLine, safeMaxUnits)
        : `${lastLine}…`;
    return sliced;
  }

  return wrapped;
}

class BoundsAccumulator {
  minX = Number.POSITIVE_INFINITY;
  minY = Number.POSITIVE_INFINITY;
  maxX = Number.NEGATIVE_INFINITY;
  maxY = Number.NEGATIVE_INFINITY;
  hasAny = false;

  includePoint(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
    if (y < this.minY) this.minY = y;
    if (y > this.maxY) this.maxY = y;
    this.hasAny = true;
  }

  includeRect(minX: number, minY: number, maxX: number, maxY: number): void {
    this.includePoint(minX, minY);
    this.includePoint(maxX, maxY);
  }

  includeQuadraticBezier(p0: Position, p1: Position, p2: Position): void {
    this.includePoint(p0.x, p0.y);
    this.includePoint(p2.x, p2.y);

    const denomX = p0.x - 2 * p1.x + p2.x;
    if (Math.abs(denomX) > 1e-6) {
      const tx = (p0.x - p1.x) / denomX;
      if (tx > 0 && tx < 1) {
        const omt = 1 - tx;
        const bx = omt * omt * p0.x + 2 * omt * tx * p1.x + tx * tx * p2.x;
        const by = omt * omt * p0.y + 2 * omt * tx * p1.y + tx * tx * p2.y;
        this.includePoint(bx, by);
      }
    }

    const denomY = p0.y - 2 * p1.y + p2.y;
    if (Math.abs(denomY) > 1e-6) {
      const ty = (p0.y - p1.y) / denomY;
      if (ty > 0 && ty < 1) {
        const omt = 1 - ty;
        const bx = omt * omt * p0.x + 2 * omt * ty * p1.x + ty * ty * p2.x;
        const by = omt * omt * p0.y + 2 * omt * ty * p1.y + ty * ty * p2.y;
        this.includePoint(bx, by);
      }
    }
  }

  finish(): SceneBounds {
    if (!this.hasAny) return EMPTY_BOUNDS;
    return {
      minX: this.minX,
      minY: this.minY,
      maxX: this.maxX,
      maxY: this.maxY,
      width: Math.max(1, this.maxX - this.minX),
      height: Math.max(1, this.maxY - this.minY),
      isEmpty: false,
    };
  }
}

const defaultResolvePos: NodePositionResolver = (_kind, _id, fallback) => fallback;

export type NoteWidthResolver = (noteId: string, fallbackWidth: number) => number;

/**
 * Normaliza a largura de uma nota para o intervalo permitido (inteiro).
 */
export function clampCanvasNoteWidth(width: number | undefined): number {
  if (width === undefined || !Number.isFinite(width)) return DEFAULT_CANVAS_NOTE_WIDTH;
  return Math.round(Math.min(MAX_CANVAS_NOTE_WIDTH, Math.max(MIN_CANVAS_NOTE_WIDTH, width)));
}

/**
 * Altura (em unidades do mundo) que uma nota ocupa para um texto e largura dados.
 */
export function computeCanvasNoteHeight(text: string, width: number): number {
  const safeWidth = clampCanvasNoteWidth(width);
  const maxCharsPerLine = Math.max(16, Math.floor((safeWidth - 24) / 7.2));
  const lines = wrapCanvasNoteLines(text, maxCharsPerLine);
  return Math.max(64, 36 + lines.length * CANVAS_NOTE_LINE_HEIGHT);
}

/**
 * Constrói a cena geométrica completa de um diagrama conceitual (Heuser/brModelo ou Peter Chen),
 * compartilhada entre o canvas interativo e o exportador puro SVG/PNG.
 */
export function buildDiagramScene(
  diagram: ConceptualDiagram,
  resolvePos: NodePositionResolver = defaultResolvePos,
  resolveNoteWidth?: NoteWidthResolver,
  notation: DiagramNotation = 'heuser',
): DiagramScene {
  const entityMap = new Map<string, ConceptualEntity>();
  for (const entity of diagram.entities) entityMap.set(entity.id, entity);

  const relationshipMap = new Map<string, ConceptualRelationship>();
  for (const rel of diagram.relationships) relationshipMap.set(rel.id, rel);

  const attributeMap = new Map<string, ConceptualAttribute>();
  for (const attr of diagram.attributes) attributeMap.set(attr.id, attr);

  const bounds = new BoundsAccumulator();

  const notes: CanvasNoteSceneItem[] = [];
  for (const note of getCanvasNotes(diagram)) {
    const pos = resolvePos('note', note.id, note.position);
    const baseWidth = clampCanvasNoteWidth(note.width);
    const width = resolveNoteWidth
      ? clampCanvasNoteWidth(resolveNoteWidth(note.id, baseWidth))
      : baseWidth;
    const maxCharsPerLine = Math.max(16, Math.floor((width - 24) / 7.2));
    const lines = wrapCanvasNoteLines(note.text, maxCharsPerLine);
    const height = Math.max(64, 36 + lines.length * CANVAS_NOTE_LINE_HEIGHT);
    const left = pos.x - width / 2;
    const top = pos.y - height / 2;

    notes.push({
      note,
      pos,
      width,
      height,
      left,
      top,
      lines,
    });

    bounds.includeRect(left - 2, top - 2, left + width + 2, top + height + 2);
  }

  const entityItemMap = new Map<string, EntitySceneItem>();
  const linkedAssociativeByRelId = new Map<string, EntitySceneItem>();
  const linkedAssociativeEntities: EntitySceneItem[] = [];
  const standaloneEntities: EntitySceneItem[] = [];

  for (const entity of diagram.entities) {
    const linkedRel =
      entity.kind === 'associative' && entity.associatedRelationshipId
        ? relationshipMap.get(entity.associatedRelationshipId)
        : undefined;

    let item: EntitySceneItem;
    if (linkedRel) {
      const relPos = resolvePos('relationship', linkedRel.id, linkedRel.position);
      const relWidth = getRelationshipWidth(linkedRel.name);
      const width = Math.max(getEntityWidth(entity.name), relWidth + 36);
      const height = RELATIONSHIP_HEIGHT + 46;
      item = {
        entity,
        displayName: truncateDisplayLabel(entity.name, Math.max(32, Math.floor((width - 24) / 8.2))),
        pos: relPos,
        width,
        height,
        left: relPos.x - width / 2,
        top: relPos.y - height / 2,
        isEncapsulated: true,
      };
      linkedAssociativeEntities.push(item);
      linkedAssociativeByRelId.set(linkedRel.id, item);
    } else {
      const pos = resolvePos('entity', entity.id, entity.position);
      const width = getEntityWidth(entity.name);
      const height = ENTITY_HEIGHT;
      item = {
        entity,
        displayName: truncateDisplayLabel(entity.name, 32),
        pos,
        width,
        height,
        left: pos.x - width / 2,
        top: pos.y - height / 2,
        isEncapsulated: false,
      };
      standaloneEntities.push(item);
    }

    entityItemMap.set(entity.id, item);

    const estimatedTextHalfW = Math.ceil(measureVisualUnits(item.displayName) * 9.2) / 2 + 10;
    const halfW = Math.max(item.width / 2 + 2, estimatedTextHalfW);
    bounds.includeRect(
      item.pos.x - halfW,
      item.top - 2,
      item.pos.x + halfW,
      item.top + item.height + 2,
    );
  }

  const relationships: RelationshipSceneItem[] = [];
  for (const rel of diagram.relationships) {
    const pos = resolvePos('relationship', rel.id, rel.position);
    const width = getRelationshipWidth(rel.name);
    const height = RELATIONSHIP_HEIGHT;
    const displayName = truncateDisplayLabel(rel.name, rel.identifying ? 24 : 26);
    const item: RelationshipSceneItem = {
      relationship: rel,
      displayName,
      pos,
      width,
      height,
      outerPoints: diamondPoints(pos.x, pos.y, width, height),
      ...(rel.identifying
        ? { innerPoints: diamondPoints(pos.x, pos.y, width - 14, height - 10) }
        : {}),
    };
    relationships.push(item);

    const estimatedTextHalfW = Math.ceil(measureVisualUnits(displayName) * 9) / 2 + 10;
    const halfW = Math.max(width / 2 + 2, estimatedTextHalfW);
    bounds.includeRect(
      pos.x - halfW,
      pos.y - height / 2 - 2,
      pos.x + halfW,
      pos.y + height / 2 + 2,
    );
  }

  const specializations: SpecializationSceneItem[] = [];
  for (const spec of diagram.specializations) {
    const parentBox = entityItemMap.get(spec.parentEntityId);
    if (!parentBox) continue;

    const specPos = resolvePos('specialization', spec.id, spec.position);
    const half = notation === 'chen' ? CHEN_SPEC_RADIUS : SPECIALIZATION_SIZE / 2;
    const topApex: Position = { x: specPos.x, y: specPos.y - half };
    const bottomMid: Position = { x: specPos.x, y: specPos.y + half };
    const parentAnchor = getRectAnchor(parentBox.pos, parentBox.width, parentBox.height, topApex);
    // Termina levemente sob a borda superior do símbolo opaco para que a linha dupla encoste limpa sem vazar
    const parentLineEnd: Position = { x: topApex.x, y: topApex.y + (notation === 'chen' ? 3 : 4) };

    const pvx = parentLineEnd.x - parentAnchor.x;
    const pvy = parentLineEnd.y - parentAnchor.y;
    const plen = Math.hypot(pvx, pvy);
    const normalX = plen === 0 ? 1 : -pvy / plen;
    const normalY = plen === 0 ? 0 : pvx / plen;

    const childLines: SpecializationChildLine[] = [];
    for (const childId of spec.childEntityIds) {
      const childBox = entityItemMap.get(childId);
      if (!childBox) continue;
      const childAnchor = getRectAnchor(
        childBox.pos,
        childBox.width,
        childBox.height,
        notation === 'chen' ? specPos : bottomMid,
      );
      const lineStart =
        notation === 'chen'
          ? getEllipseAnchor(specPos, CHEN_SPEC_RADIUS, CHEN_SPEC_RADIUS, childAnchor)
          : bottomMid;
      childLines.push({
        childId,
        x1: lineStart.x,
        y1: lineStart.y,
        x2: childAnchor.x,
        y2: childAnchor.y,
      });
      bounds.includePoint(childAnchor.x, childAnchor.y);
    }

    const constraintLabel = `(${spec.total ? 't' : 'p'},${spec.disjoint ? 'e' : 's'})`;
    const chenSymbol: 'd' | 's' = spec.disjoint ? 'd' : 's';
    const labelPos: Position = { x: specPos.x + half + 10, y: specPos.y + 5 };

    specializations.push({
      specialization: spec,
      parentName: parentBox.entity.name,
      pos: specPos,
      parentAnchor,
      parentLineEnd,
      topApex,
      bottomMid,
      normalX,
      normalY,
      trianglePoints: specializationTrianglePoints(specPos.x, specPos.y, SPECIALIZATION_SIZE),
      circleRadius: CHEN_SPEC_RADIUS,
      chenSymbol,
      constraintLabel,
      labelPos,
      childLines,
    });

    bounds.includePoint(parentAnchor.x, parentAnchor.y);
    if (notation === 'chen') {
      bounds.includeRect(
        specPos.x - CHEN_SPEC_RADIUS - 4,
        specPos.y - CHEN_SPEC_RADIUS - 4,
        specPos.x + CHEN_SPEC_RADIUS + 4,
        specPos.y + CHEN_SPEC_RADIUS + 4,
      );
    } else {
      bounds.includeRect(
        specPos.x - half - 3,
        specPos.y - half - 3,
        labelPos.x + 44,
        specPos.y + half + 3,
      );
    }
  }

  const connections: ConnectionSceneItem[] = [];
  for (const rel of diagram.relationships) {
    const relPos = resolvePos('relationship', rel.id, rel.position);
    const relWidth = getRelationshipWidth(rel.name);
    const grouped = new Map<string, (typeof rel.connections)[number][]>();
    for (const conn of rel.connections) {
      const list = grouped.get(conn.entityId) ?? [];
      list.push(conn);
      grouped.set(conn.entityId, list);
    }

    for (const conn of rel.connections) {
      const entityBox = entityItemMap.get(conn.entityId);
      if (!entityBox) continue;
      const siblings = grouped.get(conn.entityId) ?? [conn];
      const cardText = formatCardinality(conn.cardinality);
      const roleBadgeWidth = conn.role
        ? Math.max(48, Math.ceil(measureVisualUnits(conn.role) * 7.8 + 16))
        : undefined;

      if (siblings.length > 1) {
        const index = siblings.findIndex((item) => item.id === conn.id);
        const loop = getSelfLoopPoints(entityBox.pos, relPos, index, siblings.length, {
          entityWidth: entityBox.width,
          entityHeight: entityBox.height,
          relWidth,
          entityAnchor: conn.entityAnchor,
          relationshipAnchor: conn.relationshipAnchor,
        });
        connections.push({
          id: conn.id,
          pathD: `M ${fmtCoord(loop.start.x)} ${fmtCoord(loop.start.y)} Q ${fmtCoord(loop.control.x)} ${fmtCoord(loop.control.y)} ${fmtCoord(loop.end.x)} ${fmtCoord(loop.end.y)}`,
          labelPos: loop.labelPos,
          cardText,
          ...(conn.role ? { role: conn.role, roleBadgeWidth } : {}),
        });
        bounds.includeQuadraticBezier(loop.start, loop.control, loop.end);
        bounds.includeRect(
          loop.labelPos.x - 24,
          loop.labelPos.y - 12,
          loop.labelPos.x + 24,
          loop.labelPos.y + 10,
        );
        if (roleBadgeWidth !== undefined) {
          bounds.includeRect(
            loop.labelPos.x - roleBadgeWidth / 2 - 2,
            loop.labelPos.y + 9,
            loop.labelPos.x + roleBadgeWidth / 2 + 2,
            loop.labelPos.y + 26,
          );
        }
      } else {
        const start = getRectAnchorSide(
          entityBox.pos,
          entityBox.width,
          entityBox.height,
          conn.entityAnchor,
          relPos,
        );
        const end = getDiamondAnchorSide(
          relPos,
          relWidth,
          RELATIONSHIP_HEIGHT,
          conn.relationshipAnchor,
          entityBox.pos,
        );
        const labelPos = getCardinalityLabelPosition(end, start);
        connections.push({
          id: conn.id,
          line: { x1: start.x, y1: start.y, x2: end.x, y2: end.y },
          labelPos,
          cardText,
          ...(conn.role ? { role: conn.role, roleBadgeWidth } : {}),
        });
        bounds.includePoint(start.x, start.y);
        bounds.includePoint(end.x, end.y);
        bounds.includeRect(
          labelPos.x - 24,
          labelPos.y - 12,
          labelPos.x + 24,
          labelPos.y + 10,
        );
        if (roleBadgeWidth !== undefined) {
          bounds.includeRect(
            labelPos.x - roleBadgeWidth / 2 - 2,
            labelPos.y + 9,
            labelPos.x + roleBadgeWidth / 2 + 2,
            labelPos.y + 26,
          );
        }
      }
    }
  }

  const ELBOW_ARM = 14;
  const EDGE_INSET = 8;

  // Identifica atributos compostos (que possuem sub-atributos) e guarda as posições dos filhos
  const childAttrPositionsByOwner = new Map<string, Position[]>();
  for (const attr of diagram.attributes) {
    if (attr.ownerKind !== 'attribute') continue;
    const childPos = resolvePos('attribute', attr.id, attr.position);
    const list = childAttrPositionsByOwner.get(attr.ownerId) ?? [];
    list.push(childPos);
    childAttrPositionsByOwner.set(attr.ownerId, list);
  }

  // Pré-calcula metadados de elipses Chen para todos os atributos (permite ancoragem limpa de compostos)
  const chenAttrMeta = new Map<
    string,
    {
      readonly pos: Position;
      readonly displayName: string;
      readonly suffix: string;
      readonly rx: number;
      readonly ry: number;
    }
  >();
  if (notation === 'chen') {
    for (const attr of diagram.attributes) {
      const pos = resolvePos('attribute', attr.id, attr.position);
      const suffix = buildAttributeSuffix(attr, 'chen');
      const suffixUnits = measureVisualUnits(suffix);
      const maxNameUnits = Math.max(8, CHEN_ATTR_MAX_VISUAL_UNITS - suffixUnits);
      const displayName = truncateDisplayLabel(attr.name, maxNameUnits);
      const { rx, ry } = getAttributeEllipseRadii(`${displayName}${suffix}`);
      chenAttrMeta.set(attr.id, { pos, displayName, suffix, rx, ry });
    }
  }

  const attributes: AttributeSceneItem[] = [];
  for (const attr of diagram.attributes) {
    const attrPos = resolvePos('attribute', attr.id, attr.position);

    if (notation === 'chen') {
      const meta = chenAttrMeta.get(attr.id)!;
      let anchor: Position | null = null;

      if (attr.ownerKind === 'entity') {
        const box = entityItemMap.get(attr.ownerId);
        if (box) {
          anchor = getRectAnchor(box.pos, box.width, box.height, attrPos);
        }
      } else if (attr.ownerKind === 'relationship') {
        const encapsulatingBox = linkedAssociativeByRelId.get(attr.ownerId);
        if (encapsulatingBox) {
          anchor = getRectAnchor(
            encapsulatingBox.pos,
            encapsulatingBox.width,
            encapsulatingBox.height,
            attrPos,
          );
        } else {
          const rel = relationshipMap.get(attr.ownerId);
          if (rel) {
            const relPos = resolvePos('relationship', rel.id, rel.position);
            const relWidth = getRelationshipWidth(rel.name);
            anchor = getDiamondAnchor(relPos, relWidth, RELATIONSHIP_HEIGHT, attrPos);
          }
        }
      } else {
        const parentMeta = chenAttrMeta.get(attr.ownerId);
        if (parentMeta) {
          anchor = getEllipseAnchor(parentMeta.pos, parentMeta.rx, parentMeta.ry, attrPos);
        }
      }

      if (!anchor) continue;

      const attrEdge = getEllipseAnchor(attrPos, meta.rx, meta.ry, anchor);
      const pts = [anchor, attrEdge];
      const stemPoints = pts.map((p) => `${fmtCoord(p.x)},${fmtCoord(p.y)}`).join(' ');

      let partialKeyUnderline:
        | { readonly x1: number; readonly x2: number; readonly y: number }
        | undefined;
      if (attr.isPartialKey && !attr.isIdentifier) {
        const nameUnits = measureVisualUnits(meta.displayName);
        const suffixUnits = measureVisualUnits(meta.suffix);
        const totalWidth = (nameUnits + suffixUnits) * 6.8;
        const nameWidth = nameUnits * 6.8;
        const rawX1 = attrPos.x - totalWidth / 2;
        const rawX2 = rawX1 + nameWidth;
        const maxInset = Math.max(8, meta.rx - 10);
        const x1 = Math.max(attrPos.x - maxInset, rawX1);
        const x2 = Math.min(attrPos.x + maxInset, rawX2);
        if (x2 > x1 + 2) {
          partialKeyUnderline = {
            x1: Number(x1.toFixed(2)),
            x2: Number(x2.toFixed(2)),
            y: Number((attrPos.y + 7).toFixed(2)),
          };
        }
      }

      attributes.push({
        attribute: attr,
        displayName: meta.displayName,
        pos: attrPos,
        anchor,
        stemPoints,
        labelOnLeft: false,
        textX: attrPos.x,
        textY: attrPos.y + 4,
        suffix: meta.suffix,
        ellipseRx: meta.rx,
        ellipseRy: meta.ry,
        ...(partialKeyUnderline ? { partialKeyUnderline } : {}),
      });

      bounds.includePoint(anchor.x, anchor.y);
      bounds.includeRect(
        attrPos.x - meta.rx - 4,
        attrPos.y - meta.ry - 4,
        attrPos.x + meta.rx + 4,
        attrPos.y + meta.ry + 4,
      );
      continue;
    }

    let anchor: Position | null = null;
    let pts: Position[] = [];
    let labelOnLeft = false;

    if (attr.ownerKind === 'entity') {
      const box = entityItemMap.get(attr.ownerId);
      if (box) {
        const left = box.left;
        const right = box.left + box.width;
        const top = box.top;
        const bottom = box.top + box.height;

        if (attrPos.y < top - 8) {
          const stemX = Math.max(left + EDGE_INSET, Math.min(right - EDGE_INSET, attrPos.x - ELBOW_ARM));
          anchor = { x: stemX, y: top };
          pts =
            Math.abs(attrPos.x - stemX) < 1
              ? [anchor, attrPos]
              : [anchor, { x: stemX, y: attrPos.y }, attrPos];
          labelOnLeft = attrPos.x < stemX - 2;
        } else if (attrPos.y > bottom + 8) {
          const stemX = Math.max(left + EDGE_INSET, Math.min(right - EDGE_INSET, attrPos.x - ELBOW_ARM));
          anchor = { x: stemX, y: bottom };
          pts =
            Math.abs(attrPos.x - stemX) < 1
              ? [anchor, attrPos]
              : [anchor, { x: stemX, y: attrPos.y }, attrPos];
          labelOnLeft = attrPos.x < stemX - 2;
        } else {
          const sideX = attrPos.x < box.pos.x ? left : right;
          const stemY = Math.max(top + 6, Math.min(bottom - 6, attrPos.y));
          anchor = { x: sideX, y: stemY };
          pts =
            Math.abs(attrPos.y - stemY) < 1
              ? [anchor, attrPos]
              : [anchor, { x: attrPos.x, y: stemY }, attrPos];
          labelOnLeft = attrPos.x < box.pos.x;
        }
      }
    } else if (attr.ownerKind === 'relationship') {
      const encapsulatingBox = linkedAssociativeByRelId.get(attr.ownerId);
      if (encapsulatingBox) {
        const left = encapsulatingBox.left;
        const right = encapsulatingBox.left + encapsulatingBox.width;
        const top = encapsulatingBox.top;
        const bottom = encapsulatingBox.top + encapsulatingBox.height;

        if (attrPos.y < top - 8) {
          const stemX = Math.max(left + EDGE_INSET, Math.min(right - EDGE_INSET, attrPos.x - ELBOW_ARM));
          anchor = { x: stemX, y: top };
          pts =
            Math.abs(attrPos.x - stemX) < 1
              ? [anchor, attrPos]
              : [anchor, { x: stemX, y: attrPos.y }, attrPos];
          labelOnLeft = attrPos.x < stemX - 2;
        } else if (attrPos.y > bottom + 8) {
          const stemX = Math.max(left + EDGE_INSET, Math.min(right - EDGE_INSET, attrPos.x - ELBOW_ARM));
          anchor = { x: stemX, y: bottom };
          pts =
            Math.abs(attrPos.x - stemX) < 1
              ? [anchor, attrPos]
              : [anchor, { x: stemX, y: attrPos.y }, attrPos];
          labelOnLeft = attrPos.x < stemX - 2;
        } else {
          const sideX = attrPos.x < encapsulatingBox.pos.x ? left : right;
          const stemY = Math.max(top + 6, Math.min(bottom - 6, attrPos.y));
          anchor = { x: sideX, y: stemY };
          pts =
            Math.abs(attrPos.y - stemY) < 1
              ? [anchor, attrPos]
              : [anchor, { x: attrPos.x, y: stemY }, attrPos];
          labelOnLeft = attrPos.x < encapsulatingBox.pos.x;
        }
      } else {
        const rel = relationshipMap.get(attr.ownerId);
        if (rel) {
          const relPos = resolvePos('relationship', rel.id, rel.position);
          const relWidth = getRelationshipWidth(rel.name);
          const halfW = relWidth / 2;
          const halfH = RELATIONSHIP_HEIGHT / 2;
          const stemX = Math.max(
            relPos.x - halfW + 14,
            Math.min(relPos.x + halfW - 14, attrPos.x - ELBOW_ARM),
          );
          const slopeOffset = halfH * (1 - Math.abs(stemX - relPos.x) / halfW);
          const diamondTopY = relPos.y - slopeOffset;
          const diamondBottomY = relPos.y + slopeOffset;

          const isClearlyLateral =
            (attrPos.x > relPos.x + halfW + 4 || attrPos.x < relPos.x - halfW - 4) &&
            Math.abs(attrPos.y - relPos.y) <= halfH + 24;

          if (!isClearlyLateral && attrPos.y < diamondTopY - 8) {
            anchor = { x: stemX, y: diamondTopY };
            pts =
              Math.abs(attrPos.x - stemX) < 1
                ? [anchor, attrPos]
                : [anchor, { x: stemX, y: attrPos.y }, attrPos];
            labelOnLeft = attrPos.x < stemX - 2;
          } else if (!isClearlyLateral && attrPos.y > diamondBottomY + 8) {
            anchor = { x: stemX, y: diamondBottomY };
            pts =
              Math.abs(attrPos.x - stemX) < 1
                ? [anchor, attrPos]
                : [anchor, { x: stemX, y: attrPos.y }, attrPos];
            labelOnLeft = attrPos.x < stemX - 2;
          } else {
            anchor = getDiamondAnchor(relPos, relWidth, RELATIONSHIP_HEIGHT, attrPos);
            pts = [anchor, attrPos];
            labelOnLeft = attrPos.x < anchor.x - 4;
          }
        }
      }
    } else {
      const parentAttr = attributeMap.get(attr.ownerId);
      if (parentAttr) {
        const parentPos = resolvePos('attribute', parentAttr.id, parentAttr.position);
        const dx = attrPos.x - parentPos.x;
        const dy = attrPos.y - parentPos.y;

        if (Math.abs(dx) > ATTRIBUTE_RADIUS + 18) {
          const dir = dx >= 0 ? 1 : -1;
          anchor = { x: parentPos.x + dir * ATTRIBUTE_RADIUS, y: parentPos.y };
          const forkX = attrPos.x - dir * ELBOW_ARM;
          if ((forkX - anchor.x) * dir > 2 && Math.abs(dy) >= 1) {
            pts = [anchor, { x: forkX, y: parentPos.y }, { x: forkX, y: attrPos.y }, attrPos];
          } else {
            pts = [anchor, attrPos];
          }
          labelOnLeft = dx < 0;
        } else {
          const dist = Math.hypot(dx, dy);
          anchor =
            dist <= ATTRIBUTE_RADIUS
              ? parentPos
              : {
                  x: parentPos.x + (dx / dist) * ATTRIBUTE_RADIUS,
                  y: parentPos.y + (dy / dist) * ATTRIBUTE_RADIUS,
                };
          pts = [anchor, attrPos];
          labelOnLeft = attrPos.x < anchor.x - 4;
        }
      }
    }

    if (!anchor) continue;

    const suffix = buildAttributeSuffix(attr, 'heuser');
    const textX = labelOnLeft
      ? attrPos.x - ATTRIBUTE_RADIUS - 6
      : attrPos.x + ATTRIBUTE_RADIUS + 6;
    const childPositions = childAttrPositionsByOwner.get(attr.id);
    const hasChildOnLabelSide =
      childPositions !== undefined &&
      childPositions.some((cp) =>
        labelOnLeft ? cp.x < attrPos.x - 20 : cp.x > attrPos.x + 20,
      );
    const textY = hasChildOnLabelSide ? attrPos.y - 8 : attrPos.y + 4;
    const stemPoints = pts.map((p) => `${fmtCoord(p.x)},${fmtCoord(p.y)}`).join(' ');

    attributes.push({
      attribute: attr,
      displayName: attr.name,
      pos: attrPos,
      anchor,
      stemPoints,
      labelOnLeft,
      textX,
      textY,
      suffix,
      ellipseRx: ATTRIBUTE_RADIUS,
      ellipseRy: ATTRIBUTE_RADIUS,
    });

    const estimatedTextWidth =
      Math.ceil(attr.name.length * 8.2) + Math.ceil(suffix.length * 7.2) + 8;

    for (const p of pts) {
      bounds.includePoint(p.x, p.y);
    }
    bounds.includeRect(
      attrPos.x - ATTRIBUTE_RADIUS - 3,
      attrPos.y - 12,
      attrPos.x + ATTRIBUTE_RADIUS + 3,
      attrPos.y + 12,
    );
    if (labelOnLeft) {
      bounds.includeRect(textX - estimatedTextWidth, textY - 12, textX, textY + 4);
    } else {
      bounds.includeRect(textX, textY - 12, textX + estimatedTextWidth, textY + 4);
    }
  }

  return {
    notation,
    notes,
    linkedAssociativeEntities,
    standaloneEntities,
    relationships,
    connections,
    attributes,
    specializations,
    bounds: bounds.finish(),
  };
}

export interface SelectionBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export interface SceneNodeHit {
  readonly kind: SceneNodeKind;
  readonly id: string;
}

function rectsIntersect(
  aMinX: number,
  aMinY: number,
  aMaxX: number,
  aMaxY: number,
  bMinX: number,
  bMinY: number,
  bMaxX: number,
  bMaxY: number,
): boolean {
  return aMaxX >= bMinX && aMinX <= bMaxX && aMaxY >= bMinY && aMinY <= bMaxY;
}

/**
 * Retorna todos os nós da cena cuja área visual intersecta o retângulo de seleção `box`.
 */
export function findNodesInBox(scene: DiagramScene, box: SelectionBox): SceneNodeHit[] {
  const minX = Math.min(box.minX, box.maxX);
  const maxX = Math.max(box.minX, box.maxX);
  const minY = Math.min(box.minY, box.maxY);
  const maxY = Math.max(box.minY, box.maxY);

  const hits: SceneNodeHit[] = [];

  for (const item of scene.notes) {
    if (
      rectsIntersect(
        item.left,
        item.top,
        item.left + item.width,
        item.top + item.height,
        minX,
        minY,
        maxX,
        maxY,
      )
    ) {
      hits.push({ kind: 'note', id: item.note.id });
    }
  }

  for (const item of [...scene.linkedAssociativeEntities, ...scene.standaloneEntities]) {
    if (
      rectsIntersect(
        item.left,
        item.top,
        item.left + item.width,
        item.top + item.height,
        minX,
        minY,
        maxX,
        maxY,
      )
    ) {
      hits.push({ kind: 'entity', id: item.entity.id });
    }
  }

  for (const item of scene.relationships) {
    const hw = item.width / 2;
    const hh = item.height / 2;
    if (
      rectsIntersect(
        item.pos.x - hw,
        item.pos.y - hh,
        item.pos.x + hw,
        item.pos.y + hh,
        minX,
        minY,
        maxX,
        maxY,
      )
    ) {
      hits.push({ kind: 'relationship', id: item.relationship.id });
    }
  }

  for (const item of scene.specializations) {
    const specHalf = scene.notation === 'chen' ? item.circleRadius : SPECIALIZATION_SIZE / 2;
    if (
      rectsIntersect(
        item.pos.x - specHalf,
        item.pos.y - specHalf,
        item.pos.x + specHalf,
        item.pos.y + specHalf,
        minX,
        minY,
        maxX,
        maxY,
      )
    ) {
      hits.push({ kind: 'specialization', id: item.specialization.id });
    }
  }

  for (const item of scene.attributes) {
    if (
      rectsIntersect(
        item.pos.x - item.ellipseRx,
        item.pos.y - item.ellipseRy,
        item.pos.x + item.ellipseRx,
        item.pos.y + item.ellipseRy,
        minX,
        minY,
        maxX,
        maxY,
      )
    ) {
      hits.push({ kind: 'attribute', id: item.attribute.id });
    }
  }

  return hits;
}
