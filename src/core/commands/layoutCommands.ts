import {
  CHEN_ATTR_MAX_VISUAL_UNITS,
  CHEN_ATTR_MIN_RX,
  CHEN_ATTR_RY,
  SPECIALIZATION_SIZE,
  getAttributeEllipseRadii,
  measureVisualUnits,
  truncateDisplayLabel,
} from '../geometry/layout.ts';
import { buildAttributeSuffix, buildDiagramScene } from '../geometry/scene.ts';
import {
  getAttributesOf,
  type AttributeOwnerKind,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type DiagramNotation,
  type Position,
} from '../model/diagram.ts';
import {
  expandCascadedTargets,
  translateNodes,
  type DiagramNodeRef,
} from './commands.ts';

export type AlignmentAxis = 'left' | 'center-x' | 'right' | 'top' | 'center-y' | 'bottom';
export type DistributionAxis = 'horizontal' | 'vertical';

interface AlignableRoot {
  readonly ref: DiagramNodeRef;
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function resolveTimestamp(now?: string): string {
  return now ?? new Date().toISOString();
}

function extractAlignableRoots(
  diagram: ConceptualDiagram,
  targets: readonly DiagramNodeRef[],
  notation: DiagramNotation = 'heuser',
): AlignableRoot[] {
  if (targets.length === 0) return [];

  const nonAttrTargets = targets.filter((t) => t.kind !== 'attribute');
  const cascadedFromNonAttr =
    nonAttrTargets.length > 0 ? expandCascadedTargets(diagram, nonAttrTargets) : null;

  const scene = buildDiagramScene(diagram, undefined, undefined, notation);
  const entityBoxById = new Map(
    [...scene.linkedAssociativeEntities, ...scene.standaloneEntities].map((item) => [
      item.entity.id,
      item,
    ]),
  );
  const relBoxById = new Map(scene.relationships.map((item) => [item.relationship.id, item]));
  const specBoxById = new Map(scene.specializations.map((item) => [item.specialization.id, item]));
  const noteBoxById = new Map(scene.notes.map((item) => [item.note.id, item]));
  const attrBoxById = new Map(scene.attributes.map((item) => [item.attribute.id, item]));

  const assocEntityByRelId = new Map<string, string>();
  for (const item of scene.linkedAssociativeEntities) {
    if (item.entity.associatedRelationshipId) {
      assocEntityByRelId.set(item.entity.associatedRelationshipId, item.entity.id);
    }
  }

  // Se apenas atributos foram selecionados, ignora sub-atributos cujo pai já está na seleção
  const attrTargets = targets.filter((t) => t.kind === 'attribute');
  const selectedAttrIdSet = new Set(attrTargets.map((t) => t.id));
  const attrById = new Map(diagram.attributes.map((a) => [a.id, a]));
  const hasSelectedAncestorAttr = (attr: ConceptualAttribute): boolean => {
    let cursor = attr;
    const seen = new Set<string>([attr.id]);
    while (cursor.ownerKind === 'attribute') {
      if (selectedAttrIdSet.has(cursor.ownerId)) return true;
      if (seen.has(cursor.ownerId)) break;
      seen.add(cursor.ownerId);
      const next = attrById.get(cursor.ownerId);
      if (!next) break;
      cursor = next;
    }
    return false;
  };

  const roots: AlignableRoot[] = [];
  const seenKeys = new Set<string>();

  for (const target of targets) {
    let canonical: DiagramNodeRef = target;

    if (target.kind === 'attribute') {
      if (cascadedFromNonAttr?.attributeIds.has(target.id)) {
        continue;
      }
      const attr = attrById.get(target.id);
      if (!attr || hasSelectedAncestorAttr(attr)) {
        continue;
      }
    } else if (target.kind === 'relationship') {
      const assocEntityId = assocEntityByRelId.get(target.id);
      if (assocEntityId) {
        canonical = { kind: 'entity', id: assocEntityId };
      }
    }

    const key = `${canonical.kind}:${canonical.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    if (canonical.kind === 'entity') {
      const box = entityBoxById.get(canonical.id);
      if (!box) continue;
      roots.push({
        ref: canonical,
        centerX: box.pos.x,
        centerY: box.pos.y,
        width: box.width,
        height: box.height,
        left: box.left,
        right: box.left + box.width,
        top: box.top,
        bottom: box.top + box.height,
      });
    } else if (canonical.kind === 'relationship') {
      const box = relBoxById.get(canonical.id);
      if (!box) continue;
      roots.push({
        ref: canonical,
        centerX: box.pos.x,
        centerY: box.pos.y,
        width: box.width,
        height: box.height,
        left: box.pos.x - box.width / 2,
        right: box.pos.x + box.width / 2,
        top: box.pos.y - box.height / 2,
        bottom: box.pos.y + box.height / 2,
      });
    } else if (canonical.kind === 'specialization') {
      const box = specBoxById.get(canonical.id);
      if (!box) continue;
      const half = scene.notation === 'chen' ? box.circleRadius : SPECIALIZATION_SIZE / 2;
      roots.push({
        ref: canonical,
        centerX: box.pos.x,
        centerY: box.pos.y,
        width: half * 2,
        height: half * 2,
        left: box.pos.x - half,
        right: box.pos.x + half,
        top: box.pos.y - half,
        bottom: box.pos.y + half,
      });
    } else if (canonical.kind === 'note') {
      const box = noteBoxById.get(canonical.id);
      if (!box) continue;
      roots.push({
        ref: canonical,
        centerX: box.pos.x,
        centerY: box.pos.y,
        width: box.width,
        height: box.height,
        left: box.left,
        right: box.left + box.width,
        top: box.top,
        bottom: box.top + box.height,
      });
    } else if (canonical.kind === 'attribute') {
      const box = attrBoxById.get(canonical.id);
      if (!box) continue;
      roots.push({
        ref: canonical,
        centerX: box.pos.x,
        centerY: box.pos.y,
        width: box.ellipseRx * 2,
        height: box.ellipseRy * 2,
        left: box.pos.x - box.ellipseRx,
        right: box.pos.x + box.ellipseRx,
        top: box.pos.y - box.ellipseRy,
        bottom: box.pos.y + box.ellipseRy,
      });
    }
  }

  return roots;
}

/**
 * Conta quantas raízes independentes existem na seleção atual (desconsiderando atributos filhos
 * de nós já selecionados e deduplicando pares entidade associativa / relacionamento).
 */
export function countAlignableRoots(
  diagram: ConceptualDiagram,
  targets: readonly DiagramNodeRef[],
): number {
  return extractAlignableRoots(diagram, targets).length;
}

/**
 * Alinha múltiplos nós selecionados (movendo seus atributos filhos junto) em 1 passo atômico de Undo.
 */
export function alignNodes(
  diagram: ConceptualDiagram,
  targets: readonly DiagramNodeRef[],
  axis: AlignmentAxis,
  now?: string,
  notation: DiagramNotation = 'heuser',
): ConceptualDiagram {
  const roots = extractAlignableRoots(diagram, targets, notation);
  if (roots.length < 2) return diagram;

  const minLeft = Math.min(...roots.map((r) => r.left));
  const maxRight = Math.max(...roots.map((r) => r.right));
  const minTop = Math.min(...roots.map((r) => r.top));
  const maxBottom = Math.max(...roots.map((r) => r.bottom));
  const midX = Math.round((minLeft + maxRight) / 2);
  const midY = Math.round((minTop + maxBottom) / 2);

  const timestamp = resolveTimestamp(now);
  let next = diagram;

  for (const root of roots) {
    let dx = 0;
    let dy = 0;
    switch (axis) {
      case 'left':
        dx = Math.trunc(minLeft + root.width / 2 - root.centerX);
        break;
      case 'center-x':
        dx = Math.trunc(midX - root.centerX);
        break;
      case 'right':
        dx = Math.trunc(maxRight - root.width / 2 - root.centerX);
        break;
      case 'top':
        dy = Math.trunc(minTop + root.height / 2 - root.centerY);
        break;
      case 'center-y':
        dy = Math.trunc(midY - root.centerY);
        break;
      case 'bottom':
        dy = Math.trunc(maxBottom - root.height / 2 - root.centerY);
        break;
    }

    if (dx !== 0 || dy !== 0) {
      next = translateNodes(next, [root.ref], dx, dy, timestamp);
    }
  }

  return next;
}

/**
 * Distribui 3 ou mais nós selecionados com espaçamento uniforme no eixo horizontal ou vertical.
 */
export function distributeNodes(
  diagram: ConceptualDiagram,
  targets: readonly DiagramNodeRef[],
  axis: DistributionAxis,
  now?: string,
  notation: DiagramNotation = 'heuser',
): ConceptualDiagram {
  const roots = extractAlignableRoots(diagram, targets, notation);
  if (roots.length < 3) return diagram;

  const sorted = [...roots].sort((a, b) => {
    const primary = axis === 'horizontal' ? a.centerX - b.centerX : a.centerY - b.centerY;
    if (primary !== 0) return primary;
    return a.ref.id.localeCompare(b.ref.id);
  });

  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const step =
    axis === 'horizontal'
      ? (last.centerX - first.centerX) / (sorted.length - 1)
      : (last.centerY - first.centerY) / (sorted.length - 1);

  const timestamp = resolveTimestamp(now);
  let next = diagram;

  for (let i = 1; i < sorted.length - 1; i++) {
    const root = sorted[i]!;
    const dx =
      axis === 'horizontal' ? Math.round(first.centerX + step * i - root.centerX) : 0;
    const dy =
      axis === 'vertical' ? Math.round(first.centerY + step * i - root.centerY) : 0;

    if (dx !== 0 || dy !== 0) {
      next = translateNodes(next, [root.ref], dx, dy, timestamp);
    }
  }

  return next;
}

/**
 * Organiza os pirulitos de atributos de uma entidade ou relacionamento em colunas verticais limpas
 * (identificadores primeiro), evitando sobreposição de rótulos horizontais e ligações adjacentes.
 */
interface RectBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

function boxesOverlap(a: RectBox, b: RectBox): boolean {
  return a.maxX > b.minX && a.minX < b.maxX && a.maxY > b.minY && a.minY < b.maxY;
}

function computeChenAttrRadii(attr: ConceptualAttribute): { readonly rx: number; readonly ry: number } {
  const suffix = buildAttributeSuffix(attr, 'chen');
  const suffixUnits = measureVisualUnits(suffix);
  const maxNameUnits = Math.max(8, CHEN_ATTR_MAX_VISUAL_UNITS - suffixUnits);
  const displayName = truncateDisplayLabel(attr.name, maxNameUnits);
  return getAttributeEllipseRadii(`${displayName}${suffix}`);
}

const CHEN_ROW_STEP = CHEN_ATTR_RY * 2 + 14;
const CHEN_H_GAP = 16;

function findNonOverlappingEllipsePos(
  preferred: Position,
  rx: number,
  ry: number,
  occupied: RectBox[],
  growDir: 'top' | 'bottom' | 'right' | 'left',
): Position {
  const margin = 5;
  const makeBox = (p: Position): RectBox => ({
    minX: p.x - rx - margin,
    minY: p.y - ry - margin,
    maxX: p.x + rx + margin,
    maxY: p.y + ry + margin,
  });

  const fits = (p: Position): boolean => {
    const candidate = makeBox(p);
    return !occupied.some((rect) => boxesOverlap(candidate, rect));
  };

  if (fits(preferred)) {
    occupied.push(makeBox(preferred));
    return preferred;
  }

  for (let step = 1; step <= 24; step++) {
    const candidates: Position[] = [];
    if (growDir === 'top') {
      candidates.push(
        { x: preferred.x, y: preferred.y - step * CHEN_ROW_STEP },
        { x: preferred.x - step * (rx + 18), y: preferred.y },
        { x: preferred.x + step * (rx + 18), y: preferred.y },
        { x: preferred.x, y: preferred.y + step * CHEN_ROW_STEP },
      );
    } else if (growDir === 'bottom') {
      candidates.push(
        { x: preferred.x, y: preferred.y + step * CHEN_ROW_STEP },
        { x: preferred.x + step * (rx + 18), y: preferred.y },
        { x: preferred.x - step * (rx + 18), y: preferred.y },
        { x: preferred.x, y: preferred.y - step * CHEN_ROW_STEP },
      );
    } else if (growDir === 'right') {
      candidates.push(
        { x: preferred.x, y: preferred.y + step * CHEN_ROW_STEP },
        { x: preferred.x, y: preferred.y - step * CHEN_ROW_STEP },
        { x: preferred.x + step * (rx * 2 + CHEN_H_GAP), y: preferred.y },
      );
    } else {
      candidates.push(
        { x: preferred.x, y: preferred.y + step * CHEN_ROW_STEP },
        { x: preferred.x, y: preferred.y - step * CHEN_ROW_STEP },
        { x: preferred.x - step * (rx * 2 + CHEN_H_GAP), y: preferred.y },
      );
    }

    for (const c of candidates) {
      const rounded = { x: Math.round(c.x), y: Math.round(c.y) };
      if (fits(rounded)) {
        occupied.push(makeBox(rounded));
        return rounded;
      }
    }
  }

  occupied.push(makeBox(preferred));
  return preferred;
}

function collectBaseOccupiedBoxes(
  diagram: ConceptualDiagram,
  notation: DiagramNotation,
  excludeAttrIds: ReadonlySet<string>,
): RectBox[] {
  const scene = buildDiagramScene(diagram, undefined, undefined, notation);
  const boxes: RectBox[] = [];
  const nodePad = 8;

  for (const item of scene.notes) {
    boxes.push({
      minX: item.left - nodePad,
      minY: item.top - nodePad,
      maxX: item.left + item.width + nodePad,
      maxY: item.top + item.height + nodePad,
    });
  }
  for (const item of [...scene.linkedAssociativeEntities, ...scene.standaloneEntities]) {
    boxes.push({
      minX: item.left - nodePad,
      minY: item.top - nodePad,
      maxX: item.left + item.width + nodePad,
      maxY: item.top + item.height + nodePad,
    });
  }
  for (const item of scene.relationships) {
    boxes.push({
      minX: item.pos.x - item.width / 2 - nodePad,
      minY: item.pos.y - item.height / 2 - nodePad,
      maxX: item.pos.x + item.width / 2 + nodePad,
      maxY: item.pos.y + item.height / 2 + nodePad,
    });
  }
  for (const item of scene.specializations) {
    const half = notation === 'chen' ? item.circleRadius : SPECIALIZATION_SIZE / 2;
    boxes.push({
      minX: item.pos.x - half - nodePad,
      minY: item.pos.y - half - nodePad,
      maxX: item.pos.x + half + nodePad,
      maxY: item.pos.y + half + nodePad,
    });
  }
  for (const item of scene.attributes) {
    if (excludeAttrIds.has(item.attribute.id)) continue;
    boxes.push({
      minX: item.pos.x - item.ellipseRx - 5,
      minY: item.pos.y - item.ellipseRy - 5,
      maxX: item.pos.x + item.ellipseRx + 5,
      maxY: item.pos.y + item.ellipseRy + 5,
    });
  }

  return boxes;
}

function collectSubtreeAttrIds(
  diagram: ConceptualDiagram,
  roots: readonly ConceptualAttribute[],
): Set<string> {
  const ids = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (ids.has(current.id)) continue;
    ids.add(current.id);
    for (const child of getAttributesOf(diagram, current.id, 'attribute')) {
      stack.push(child);
    }
  }
  return ids;
}

function autoArrangeAttributesInternal(
  diagram: ConceptualDiagram,
  ownerKind: 'entity' | 'relationship',
  ownerId: string,
  now: string | undefined,
  notation: DiagramNotation,
  sharedOccupied?: RectBox[],
): ConceptualDiagram {
  const scene = buildDiagramScene(diagram, undefined, undefined, notation);
  let ownerPos: Position;
  let ownerWidth: number;
  let ownerHeight: number;
  let linkedRelId: string | undefined;
  let directAttrs = [...getAttributesOf(diagram, ownerId, ownerKind)];

  if (ownerKind === 'entity') {
    const box = [...scene.linkedAssociativeEntities, ...scene.standaloneEntities].find(
      (item) => item.entity.id === ownerId,
    );
    if (!box) return diagram;
    ownerPos = box.pos;
    ownerWidth = box.width;
    ownerHeight = box.height;
    linkedRelId =
      box.entity.kind === 'associative' ? box.entity.associatedRelationshipId : undefined;
    if (linkedRelId) {
      directAttrs = [...directAttrs, ...getAttributesOf(diagram, linkedRelId, 'relationship')];
    }
  } else {
    const relBox = scene.relationships.find((item) => item.relationship.id === ownerId);
    if (!relBox) return diagram;
    const encapsulatingAssoc = scene.linkedAssociativeEntities.find(
      (item) => item.entity.associatedRelationshipId === ownerId,
    );
    ownerPos = relBox.pos;
    ownerWidth = encapsulatingAssoc ? encapsulatingAssoc.width : relBox.width;
    ownerHeight = encapsulatingAssoc ? encapsulatingAssoc.height : relBox.height;
    if (encapsulatingAssoc) {
      directAttrs = [
        ...getAttributesOf(diagram, encapsulatingAssoc.entity.id, 'entity'),
        ...directAttrs,
      ];
    }
  }

  if (directAttrs.length === 0) return diagram;

  // Verifica ocupação dos 4 corredores (superior, inferior, esquerdo e direito)
  let topBusy = 0;
  let bottomBusy = 0;
  let leftBusy = 0;
  let rightBusy = 0;
  const checkCorridors = (target: Position) => {
    if (Math.abs(target.x - ownerPos.x) < ownerWidth * 0.85) {
      if (target.y < ownerPos.y - ownerHeight / 2 - 10) {
        topBusy += 1;
      } else if (target.y > ownerPos.y + ownerHeight / 2 + 10) {
        bottomBusy += 1;
      }
    }
    if (Math.abs(target.y - ownerPos.y) < ownerHeight * 0.85) {
      if (target.x < ownerPos.x - ownerWidth / 2 - 10) {
        leftBusy += 1;
      } else if (target.x > ownerPos.x + ownerWidth / 2 + 10) {
        rightBusy += 1;
      }
    }
  };

  for (const rel of diagram.relationships) {
    if (
      ownerKind === 'entity' &&
      (rel.connections.some((c) => c.entityId === ownerId) || rel.id === linkedRelId)
    ) {
      if (rel.id === linkedRelId) {
        for (const conn of rel.connections) {
          const ent = diagram.entities.find((e) => e.id === conn.entityId);
          if (ent) checkCorridors(ent.position);
        }
      } else {
        checkCorridors(rel.position);
      }
    } else if (ownerKind === 'relationship' && rel.id === ownerId) {
      for (const conn of rel.connections) {
        const ent = diagram.entities.find((e) => e.id === conn.entityId);
        if (ent) checkCorridors(ent.position);
      }
    }
  }

  if (ownerKind === 'entity') {
    for (const spec of diagram.specializations) {
      if (spec.parentEntityId === ownerId || spec.childEntityIds.includes(ownerId)) {
        checkCorridors(spec.position);
      }
    }
  }

  type PlacementSide = 'top' | 'bottom' | 'right' | 'left';
  let placement: PlacementSide;
  if (topBusy === 0) {
    placement = 'top';
  } else if (bottomBusy === 0) {
    placement = 'bottom';
  } else if (rightBusy === 0) {
    placement = 'right';
  } else if (leftBusy === 0) {
    placement = 'left';
  } else {
    const candidates: Array<{ side: PlacementSide; count: number }> = [
      { side: 'top', count: topBusy },
      { side: 'bottom', count: bottomBusy },
      { side: 'right', count: rightBusy },
      { side: 'left', count: leftBusy },
    ];
    candidates.sort((a, b) => a.count - b.count);
    placement = candidates[0]!.side;
  }

  const ordered = [...directAttrs].sort((a, b) => {
    const rank = (attr: ConceptualAttribute) =>
      attr.isIdentifier ? 0 : attr.isPartialKey ? 1 : 2;
    return rank(a) - rank(b);
  });

  const targetPositions = new Map<string, Position>();

  if (notation === 'chen') {
    const movingIds = collectSubtreeAttrIds(diagram, ordered);
    const occupied =
      sharedOccupied ?? collectBaseOccupiedBoxes(diagram, 'chen', movingIds);

    const placeChenSubAttributes = (
      parent: ConceptualAttribute,
      parentPos: Position,
      parentRx: number,
      side: 'left' | 'right',
      visited = new Set<string>(),
    ) => {
      const children = getAttributesOf(diagram, parent.id, 'attribute');
      if (children.length === 0) return;

      const startY = parentPos.y - ((children.length - 1) * CHEN_ROW_STEP) / 2;
      children.forEach((child, idx) => {
        if (visited.has(child.id)) return;
        visited.add(child.id);
        const { rx: childRx, ry: childRy } = computeChenAttrRadii(child);
        const offsetX = parentRx + childRx + 28;
        const preferred: Position = {
          x: Math.round(side === 'right' ? parentPos.x + offsetX : parentPos.x - offsetX),
          y: Math.round(startY + idx * CHEN_ROW_STEP),
        };
        const resolved = findNonOverlappingEllipsePos(
          preferred,
          childRx,
          childRy,
          occupied,
          side,
        );
        targetPositions.set(child.id, resolved);
        placeChenSubAttributes(child, resolved, childRx, side, visited);
      });
    };

    if (placement === 'right' || placement === 'left') {
      const side = placement;
      const startY = ownerPos.y - ((ordered.length - 1) * CHEN_ROW_STEP) / 2;
      ordered.forEach((attr, idx) => {
        const { rx, ry } = computeChenAttrRadii(attr);
        const preferred: Position = {
          x: Math.round(
            side === 'right'
              ? ownerPos.x + ownerWidth / 2 + 28 + rx
              : ownerPos.x - ownerWidth / 2 - 28 - rx,
          ),
          y: Math.round(startY + idx * CHEN_ROW_STEP),
        };
        const resolved = findNonOverlappingEllipsePos(preferred, rx, ry, occupied, side);
        targetPositions.set(attr.id, resolved);
        placeChenSubAttributes(attr, resolved, rx, side);
      });
    } else {
      // Top ou bottom: organiza em linhas de até 2 elipses para manter o diagrama compacto
      const rows: ConceptualAttribute[][] = [];
      for (let i = 0; i < ordered.length; i += 2) {
        const pair = ordered.slice(i, i + 2);
        rows.push(pair);
      }

      const ownerEdgeY =
        placement === 'top' ? ownerPos.y - ownerHeight / 2 : ownerPos.y + ownerHeight / 2;
      const dirY = placement === 'top' ? -1 : 1;

      rows.forEach((row, rowIdx) => {
        const rowY = Math.round(ownerEdgeY + dirY * (24 + CHEN_ATTR_RY + rowIdx * CHEN_ROW_STEP));

        if (row.length === 1) {
          const attr = row[0]!;
          const { rx, ry } = computeChenAttrRadii(attr);
          const preferred: Position = { x: Math.round(ownerPos.x), y: rowY };
          const resolved = findNonOverlappingEllipsePos(preferred, rx, ry, occupied, placement);
          targetPositions.set(attr.id, resolved);
          placeChenSubAttributes(attr, resolved, rx, 'right');
        } else {
          const leftAttr = row[0]!;
          const rightAttr = row[1]!;
          const leftRadii = computeChenAttrRadii(leftAttr);
          const rightRadii = computeChenAttrRadii(rightAttr);

          const leftPref: Position = {
            x: Math.round(ownerPos.x - leftRadii.rx - CHEN_H_GAP / 2),
            y: rowY,
          };
          const rightPref: Position = {
            x: Math.round(ownerPos.x + rightRadii.rx + CHEN_H_GAP / 2),
            y: rowY,
          };

          const leftResolved = findNonOverlappingEllipsePos(
            leftPref,
            leftRadii.rx,
            leftRadii.ry,
            occupied,
            placement,
          );
          const rightResolved = findNonOverlappingEllipsePos(
            rightPref,
            rightRadii.rx,
            rightRadii.ry,
            occupied,
            placement,
          );

          targetPositions.set(leftAttr.id, leftResolved);
          targetPositions.set(rightAttr.id, rightResolved);
          placeChenSubAttributes(leftAttr, leftResolved, leftRadii.rx, 'left');
          placeChenSubAttributes(rightAttr, rightResolved, rightRadii.rx, 'right');
        }
      });
    }
  } else {
    const rowStep = 24;

    const estimateSubtreeRows = (attrId: string, visited = new Set<string>()): number => {
      const children = getAttributesOf(diagram, attrId, 'attribute');
      if (children.length === 0) return 1;
      let total = 0;
      for (const child of children) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        total += estimateSubtreeRows(child.id, visited);
      }
      return Math.max(2, total);
    };

    const placeSubAttributes = (
      parent: ConceptualAttribute,
      parentPos: Position,
      side: 'left' | 'right',
      visited = new Set<string>(),
    ) => {
      const children = getAttributesOf(diagram, parent.id, 'attribute');
      if (children.length === 0) return;
      const rowCounts = children.map((child) => estimateSubtreeRows(child.id));
      const totalRows = rowCounts.reduce((acc, n) => acc + n, 0);
      let cursorY = parentPos.y - ((totalRows - 1) * rowStep) / 2;
      const suffixLen = buildAttributeSuffix(parent, 'heuser').length;
      const dynamicOffset = Math.max(104, Math.ceil((parent.name.length + suffixLen) * 8.2) + 38);
      const subX = side === 'right' ? parentPos.x + dynamicOffset : parentPos.x - dynamicOffset;

      children.forEach((child, idx) => {
        if (visited.has(child.id)) return;
        visited.add(child.id);
        const span = rowCounts[idx] ?? 1;
        const pos: Position = {
          x: Math.round(subX),
          y: Math.round(cursorY + ((span - 1) * rowStep) / 2),
        };
        targetPositions.set(child.id, pos);
        placeSubAttributes(child, pos, side, visited);
        cursorY += span * rowStep;
      });
    };

    const count = ordered.length;
    const usableSpan =
      ownerKind === 'entity'
        ? Math.max(36, ownerWidth - 32)
        : Math.max(28, Math.floor(ownerWidth * 0.55));
    const stepX =
      count <= 1 ? 0 : Math.max(6, Math.min(12, Math.floor(usableSpan / (count - 1))));
    const baseLeftX =
      ownerKind === 'entity'
        ? Math.round(ownerPos.x - ownerWidth / 2 + 22)
        : Math.round(ownerPos.x - ((count - 1) * stepX) / 2 + 6);

    const rowCounts = ordered.map((attr) => estimateSubtreeRows(attr.id));
    const totalRows = rowCounts.reduce((acc, n) => acc + n, 0);

    if (placement === 'top') {
      const ownerTop = ownerPos.y - ownerHeight / 2;
      let cursorY = ownerTop - 26 - (totalRows - 1) * rowStep;

      ordered.forEach((attr, idx) => {
        const span = rowCounts[idx]!;
        const pos: Position = {
          x: Math.round(baseLeftX + idx * stepX),
          y: Math.round(cursorY + ((span - 1) * rowStep) / 2),
        };
        targetPositions.set(attr.id, pos);
        placeSubAttributes(attr, pos, 'right');
        cursorY += span * rowStep;
      });
    } else if (placement === 'bottom') {
      const ownerBottom = ownerPos.y + ownerHeight / 2;
      let cursorY = ownerBottom + 26;

      ordered.forEach((attr, idx) => {
        const span = rowCounts[idx]!;
        const pos: Position = {
          x: Math.round(baseLeftX + (count - 1 - idx) * stepX),
          y: Math.round(cursorY + ((span - 1) * rowStep) / 2),
        };
        targetPositions.set(attr.id, pos);
        placeSubAttributes(attr, pos, 'right');
        cursorY += span * rowStep;
      });
    } else {
      // Lateral direita ou esquerda (quando topo e base estão ocupados por ligações)
      const side = placement;
      const sideX =
        side === 'right'
          ? Math.round(ownerPos.x + ownerWidth / 2 + 30)
          : Math.round(ownerPos.x - ownerWidth / 2 - 30);
      let cursorY = Math.round(ownerPos.y - ((totalRows - 1) * rowStep) / 2);

      ordered.forEach((attr, idx) => {
        const span = rowCounts[idx]!;
        const pos: Position = {
          x: sideX,
          y: Math.round(cursorY + ((span - 1) * rowStep) / 2),
        };
        targetPositions.set(attr.id, pos);
        placeSubAttributes(attr, pos, side);
        cursorY += span * rowStep;
      });
    }
  }

  let changed = false;
  const nextAttributes = diagram.attributes.map((attr) => {
    const nextPos = targetPositions.get(attr.id);
    if (!nextPos) return attr;
    if (nextPos.x === attr.position.x && nextPos.y === attr.position.y) {
      return attr;
    }
    changed = true;
    return { ...attr, position: nextPos };
  });

  if (!changed) return diagram;

  return {
    ...diagram,
    attributes: nextAttributes,
    updatedAt: resolveTimestamp(now),
  };
}

/**
 * Organiza os atributos de uma entidade ou relacionamento conforme a notação ativa
 * (escadinha em L em Heuser/brModelo ou elipses espaçadas sem sobreposição em Peter Chen).
 */
export function autoArrangeAttributes(
  diagram: ConceptualDiagram,
  ownerKind: 'entity' | 'relationship',
  ownerId: string,
  now?: string,
  notation: DiagramNotation = 'heuser',
): ConceptualDiagram {
  return autoArrangeAttributesInternal(diagram, ownerKind, ownerId, now, notation);
}

export interface RootAttributeOwner {
  readonly kind: 'entity' | 'relationship';
  readonly id: string;
}

/**
 * Sobe a cadeia de donos de um atributo até localizar a Entidade ou Relacionamento raiz.
 * Protegido contra ciclos ou referências quebradas.
 */
export function resolveRootAttributeOwner(
  diagram: ConceptualDiagram,
  kind: AttributeOwnerKind,
  id: string,
): RootAttributeOwner | null {
  if (kind === 'entity') {
    return diagram.entities.some((e) => e.id === id) ? { kind: 'entity', id } : null;
  }
  if (kind === 'relationship') {
    return diagram.relationships.some((r) => r.id === id) ? { kind: 'relationship', id } : null;
  }

  const visited = new Set<string>();
  let currentId = id;
  while (true) {
    if (visited.has(currentId)) return null;
    visited.add(currentId);
    const attr = diagram.attributes.find((a) => a.id === currentId);
    if (!attr) return null;
    if (attr.ownerKind === 'entity') {
      return diagram.entities.some((e) => e.id === attr.ownerId)
        ? { kind: 'entity', id: attr.ownerId }
        : null;
    }
    if (attr.ownerKind === 'relationship') {
      return diagram.relationships.some((r) => r.id === attr.ownerId)
        ? { kind: 'relationship', id: attr.ownerId }
        : null;
    }
    currentId = attr.ownerId;
  }
}

/**
 * Calcula a próxima posição livre na escadinha ortogonal em L (ou garfo composto)
 * para um novo atributo pertencente a uma entidade, relacionamento ou atributo pai.
 */
export function getNextAttributePosition(
  diagram: ConceptualDiagram,
  ownerKind: AttributeOwnerKind,
  ownerId: string,
  notation: DiagramNotation = 'heuser',
): Position | null {
  const verticalStep = notation === 'chen' ? CHEN_ROW_STEP : 24;

  if (ownerKind === 'attribute') {
    const parentAttr = diagram.attributes.find((a) => a.id === ownerId);
    if (!parentAttr) return null;
    const ownerAttrs = getAttributesOf(diagram, ownerId, 'attribute');
    const offset =
      notation === 'chen'
        ? computeChenAttrRadii(parentAttr).rx + CHEN_ATTR_MIN_RX + 28
        : Math.max(
            104,
            Math.ceil((parentAttr.name.length + buildAttributeSuffix(parentAttr, 'heuser').length) * 8.2) +
              38,
          );
    const nextY =
      ownerAttrs.length === 0
        ? parentAttr.position.y
        : Math.max(...ownerAttrs.map((a) => a.position.y)) + verticalStep;
    return {
      x: Math.round(parentAttr.position.x + offset),
      y: Math.round(nextY),
    };
  }

  const scene = buildDiagramScene(diagram, undefined, undefined, notation);

  if (ownerKind === 'entity') {
    const box = [...scene.linkedAssociativeEntities, ...scene.standaloneEntities].find(
      (item) => item.entity.id === ownerId,
    );
    if (!box) return null;

    const baseX =
      notation === 'chen' ? Math.round(box.pos.x) : Math.round(box.pos.x - box.width / 2 + 22);
    const baseTopY = Math.round(
      box.pos.y - box.height / 2 - (notation === 'chen' ? 24 + CHEN_ATTR_RY : 26),
    );
    const existingAttrs = [...getAttributesOf(diagram, ownerId, 'entity')];
    if (box.entity.kind === 'associative' && box.entity.associatedRelationshipId) {
      existingAttrs.push(
        ...getAttributesOf(diagram, box.entity.associatedRelationshipId, 'relationship'),
      );
    }

    if (existingAttrs.length === 0) {
      return { x: baseX, y: baseTopY };
    }
    const minY = Math.min(...existingAttrs.map((a) => a.position.y));
    return {
      x: baseX,
      y: Math.round(Math.min(baseTopY, minY) - verticalStep),
    };
  }

  const relBox = scene.relationships.find((item) => item.relationship.id === ownerId);
  if (!relBox) return null;
  const encapsulatingAssoc = scene.linkedAssociativeEntities.find(
    (item) => item.entity.associatedRelationshipId === ownerId,
  );
  const effectiveHeight = encapsulatingAssoc ? encapsulatingAssoc.height : relBox.height;
  const baseX =
    notation === 'chen'
      ? Math.round(relBox.pos.x)
      : encapsulatingAssoc
        ? Math.round(relBox.pos.x - encapsulatingAssoc.width / 2 + 22)
        : Math.round(relBox.pos.x + 6);
  const baseTopY = Math.round(
    relBox.pos.y - effectiveHeight / 2 - (notation === 'chen' ? 24 + CHEN_ATTR_RY : 26),
  );

  const existingAttrs = [...getAttributesOf(diagram, ownerId, 'relationship')];
  if (encapsulatingAssoc) {
    existingAttrs.push(...getAttributesOf(diagram, encapsulatingAssoc.entity.id, 'entity'));
  }

  if (existingAttrs.length === 0) {
    return { x: baseX, y: baseTopY };
  }
  const minY = Math.min(...existingAttrs.map((a) => a.position.y));
  return {
    x: baseX,
    y: Math.round(Math.min(baseTopY, minY) - verticalStep),
  };
}

/**
 * Organiza os atributos de todas as entidades e relacionamentos do diagrama
 * em uma única operação imutável (1 passo de Undo), preservando a referência original se nada mudar.
 */
export function autoArrangeAllAttributes(
  diagram: ConceptualDiagram,
  now?: string,
  notation: DiagramNotation = 'heuser',
): ConceptualDiagram {
  if (diagram.attributes.length === 0) return diagram;

  const encapsulatedRelIds = new Set<string>();
  for (const entity of diagram.entities) {
    if (entity.kind === 'associative' && entity.associatedRelationshipId) {
      encapsulatedRelIds.add(entity.associatedRelationshipId);
    }
  }

  const allAttrIds = new Set(diagram.attributes.map((a) => a.id));
  const sharedOccupied =
    notation === 'chen' ? collectBaseOccupiedBoxes(diagram, 'chen', allAttrIds) : undefined;

  let next = diagram;
  for (const entity of diagram.entities) {
    next = autoArrangeAttributesInternal(next, 'entity', entity.id, now, notation, sharedOccupied);
  }
  for (const rel of diagram.relationships) {
    if (encapsulatedRelIds.has(rel.id)) continue;
    next = autoArrangeAttributesInternal(next, 'relationship', rel.id, now, notation, sharedOccupied);
  }

  return next;
}
