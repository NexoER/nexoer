import {
  ATTRIBUTE_RADIUS,
  SPECIALIZATION_SIZE,
  snapToGrid,
} from '../geometry/layout.ts';
import { buildDiagramScene } from '../geometry/scene.ts';
import {
  getAttributesOf,
  type ConceptualAttribute,
  type ConceptualDiagram,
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
): AlignableRoot[] {
  if (targets.length === 0) return [];

  const nonAttrTargets = targets.filter((t) => t.kind !== 'attribute');
  const cascadedFromNonAttr =
    nonAttrTargets.length > 0 ? expandCascadedTargets(diagram, nonAttrTargets) : null;

  const scene = buildDiagramScene(diagram);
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
      const half = SPECIALIZATION_SIZE / 2;
      roots.push({
        ref: canonical,
        centerX: box.pos.x,
        centerY: box.pos.y,
        width: SPECIALIZATION_SIZE,
        height: SPECIALIZATION_SIZE,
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
      const size = ATTRIBUTE_RADIUS * 2;
      roots.push({
        ref: canonical,
        centerX: box.pos.x,
        centerY: box.pos.y,
        width: size,
        height: size,
        left: box.pos.x - ATTRIBUTE_RADIUS,
        right: box.pos.x + ATTRIBUTE_RADIUS,
        top: box.pos.y - ATTRIBUTE_RADIUS,
        bottom: box.pos.y + ATTRIBUTE_RADIUS,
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
): ConceptualDiagram {
  const roots = extractAlignableRoots(diagram, targets);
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
        dx = Math.round(minLeft + root.width / 2 - root.centerX);
        break;
      case 'center-x':
        dx = Math.round(midX - root.centerX);
        break;
      case 'right':
        dx = Math.round(maxRight - root.width / 2 - root.centerX);
        break;
      case 'top':
        dy = Math.round(minTop + root.height / 2 - root.centerY);
        break;
      case 'center-y':
        dy = Math.round(midY - root.centerY);
        break;
      case 'bottom':
        dy = Math.round(maxBottom - root.height / 2 - root.centerY);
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
): ConceptualDiagram {
  const roots = extractAlignableRoots(diagram, targets);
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
export function autoArrangeAttributes(
  diagram: ConceptualDiagram,
  ownerKind: 'entity' | 'relationship',
  ownerId: string,
  now?: string,
): ConceptualDiagram {
  const directAttrs = getAttributesOf(diagram, ownerId, ownerKind);
  if (directAttrs.length === 0) return diagram;

  const scene = buildDiagramScene(diagram);
  let ownerPos: Position;
  let ownerWidth: number;

  if (ownerKind === 'entity') {
    const box = [...scene.linkedAssociativeEntities, ...scene.standaloneEntities].find(
      (item) => item.entity.id === ownerId,
    );
    if (!box) return diagram;
    ownerPos = box.pos;
    ownerWidth = box.width;
  } else {
    const box = scene.relationships.find((item) => item.relationship.id === ownerId);
    if (!box) return diagram;
    ownerPos = box.pos;
    ownerWidth = box.width;
  }

  // Conta conexões entrando pela esquerda vs direita para escolher o lado mais livre
  let leftBusy = 0;
  let rightBusy = 0;
  for (const rel of diagram.relationships) {
    if (ownerKind === 'entity' && rel.connections.some((c) => c.entityId === ownerId)) {
      if (rel.position.x < ownerPos.x - 20) leftBusy += 1;
      else if (rel.position.x > ownerPos.x + 20) rightBusy += 1;
    } else if (ownerKind === 'relationship' && rel.id === ownerId) {
      for (const conn of rel.connections) {
        const ent = diagram.entities.find((e) => e.id === conn.entityId);
        if (!ent) continue;
        if (ent.position.x < ownerPos.x - 20) leftBusy += 1;
        else if (ent.position.x > ownerPos.x + 20) rightBusy += 1;
      }
    }
  }

  const primarySide: 'left' | 'right' = rightBusy > leftBusy ? 'left' : 'right';

  const ordered = [...directAttrs].sort((a, b) => {
    const rank = (attr: ConceptualAttribute) =>
      attr.isIdentifier ? 0 : attr.isPartialKey ? 1 : 2;
    return rank(a) - rank(b);
  });

  const targetPositions = new Map<string, Position>();
  const rowStep = 24;
  const sideOffset = ownerWidth / 2 + 28;

  const placeSubAttributes = (
    parentId: string,
    parentPos: Position,
    side: 'left' | 'right',
    visited = new Set<string>(),
  ) => {
    const children = getAttributesOf(diagram, parentId, 'attribute');
    if (children.length === 0) return;
    const subStartY = parentPos.y - ((children.length - 1) * 22) / 2;
    const subX = side === 'right' ? parentPos.x + 92 : parentPos.x - 92;

    children.forEach((child, idx) => {
      if (visited.has(child.id)) return;
      visited.add(child.id);
      const pos: Position = {
        x: snapToGrid(subX, 10),
        y: snapToGrid(subStartY + idx * 22, 10),
      };
      targetPositions.set(child.id, pos);
      placeSubAttributes(child.id, pos, side, visited);
    });
  };

  if (ordered.length <= 6) {
    const startY = ownerPos.y - ((ordered.length - 1) * rowStep) / 2;
    const colX = primarySide === 'right' ? ownerPos.x + sideOffset : ownerPos.x - sideOffset;

    ordered.forEach((attr, idx) => {
      const pos: Position = {
        x: snapToGrid(colX, 10),
        y: snapToGrid(startY + idx * rowStep, 10),
      };
      targetPositions.set(attr.id, pos);
      placeSubAttributes(attr.id, pos, primarySide);
    });
  } else {
    const half = Math.ceil(ordered.length / 2);
    const firstBatch = ordered.slice(0, half);
    const secondBatch = ordered.slice(half);
    const secondarySide: 'left' | 'right' = primarySide === 'right' ? 'left' : 'right';

    const layoutColumn = (batch: ConceptualAttribute[], side: 'left' | 'right') => {
      const startY = ownerPos.y - ((batch.length - 1) * rowStep) / 2;
      const colX = side === 'right' ? ownerPos.x + sideOffset : ownerPos.x - sideOffset;
      batch.forEach((attr, idx) => {
        const pos: Position = {
          x: snapToGrid(colX, 10),
          y: snapToGrid(startY + idx * rowStep, 10),
        };
        targetPositions.set(attr.id, pos);
        placeSubAttributes(attr.id, pos, side);
      });
    };

    layoutColumn(firstBatch, primarySide);
    layoutColumn(secondBatch, secondarySide);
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
