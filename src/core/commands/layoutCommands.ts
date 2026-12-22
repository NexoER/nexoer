import {
  ATTRIBUTE_RADIUS,
  SPECIALIZATION_SIZE,
} from '../geometry/layout.ts';
import { buildAttributeSuffix, buildDiagramScene } from '../geometry/scene.ts';
import {
  getAttributesOf,
  type AttributeOwnerKind,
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
  const scene = buildDiagramScene(diagram);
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

  // Verifica se o corredor superior ou inferior já está ocupado por ligações/especializações
  let topBusy = 0;
  let bottomBusy = 0;
  const checkVerticalCorridor = (target: Position) => {
    if (Math.abs(target.x - ownerPos.x) >= ownerWidth * 0.85) return;
    if (target.y < ownerPos.y - ownerHeight / 2 - 10) {
      topBusy += 1;
    } else if (target.y > ownerPos.y + ownerHeight / 2 + 10) {
      bottomBusy += 1;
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
          if (ent) checkVerticalCorridor(ent.position);
        }
      } else {
        checkVerticalCorridor(rel.position);
      }
    } else if (ownerKind === 'relationship' && rel.id === ownerId) {
      for (const conn of rel.connections) {
        const ent = diagram.entities.find((e) => e.id === conn.entityId);
        if (ent) checkVerticalCorridor(ent.position);
      }
    }
  }

  if (ownerKind === 'entity') {
    for (const spec of diagram.specializations) {
      if (spec.parentEntityId === ownerId || spec.childEntityIds.includes(ownerId)) {
        checkVerticalCorridor(spec.position);
      }
    }
  }

  // Padrão brModelo Desktop: escadinha em L acima do elemento (ou abaixo se o topo estiver ocupado)
  const placeBelow = topBusy > 0 && bottomBusy === 0;

  const ordered = [...directAttrs].sort((a, b) => {
    const rank = (attr: ConceptualAttribute) =>
      attr.isIdentifier ? 0 : attr.isPartialKey ? 1 : 2;
    return rank(a) - rank(b);
  });

  const targetPositions = new Map<string, Position>();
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
    const suffixLen = buildAttributeSuffix(parent).length;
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

  if (!placeBelow) {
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
  } else {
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
): Position | null {
  if (ownerKind === 'attribute') {
    const parentAttr = diagram.attributes.find((a) => a.id === ownerId);
    if (!parentAttr) return null;
    const ownerAttrs = getAttributesOf(diagram, ownerId, 'attribute');
    const suffixLen = buildAttributeSuffix(parentAttr).length;
    const offset = Math.max(104, Math.ceil((parentAttr.name.length + suffixLen) * 8.2) + 38);
    const nextY =
      ownerAttrs.length === 0
        ? parentAttr.position.y
        : Math.max(...ownerAttrs.map((a) => a.position.y)) + 24;
    return {
      x: Math.round(parentAttr.position.x + offset),
      y: Math.round(nextY),
    };
  }

  const scene = buildDiagramScene(diagram);

  if (ownerKind === 'entity') {
    const box = [...scene.linkedAssociativeEntities, ...scene.standaloneEntities].find(
      (item) => item.entity.id === ownerId,
    );
    if (!box) return null;

    const baseLeftX = Math.round(box.pos.x - box.width / 2 + 22);
    const baseTopY = Math.round(box.pos.y - box.height / 2 - 26);
    const existingAttrs = [...getAttributesOf(diagram, ownerId, 'entity')];
    if (box.entity.kind === 'associative' && box.entity.associatedRelationshipId) {
      existingAttrs.push(
        ...getAttributesOf(diagram, box.entity.associatedRelationshipId, 'relationship'),
      );
    }

    if (existingAttrs.length === 0) {
      return { x: baseLeftX, y: baseTopY };
    }
    const minY = Math.min(...existingAttrs.map((a) => a.position.y));
    return {
      x: baseLeftX,
      y: Math.round(Math.min(baseTopY, minY) - 24),
    };
  }

  const relBox = scene.relationships.find((item) => item.relationship.id === ownerId);
  if (!relBox) return null;
  const encapsulatingAssoc = scene.linkedAssociativeEntities.find(
    (item) => item.entity.associatedRelationshipId === ownerId,
  );
  const effectiveHeight = encapsulatingAssoc ? encapsulatingAssoc.height : relBox.height;
  const baseX = encapsulatingAssoc
    ? Math.round(relBox.pos.x - encapsulatingAssoc.width / 2 + 22)
    : Math.round(relBox.pos.x + 6);
  const baseTopY = Math.round(relBox.pos.y - effectiveHeight / 2 - 26);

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
    y: Math.round(Math.min(baseTopY, minY) - 24),
  };
}

/**
 * Organiza os pirulitos de atributos de todas as entidades e relacionamentos do diagrama
 * em uma única operação imutável (1 passo de Undo), preservando a referência original se nada mudar.
 */
export function autoArrangeAllAttributes(
  diagram: ConceptualDiagram,
  now?: string,
): ConceptualDiagram {
  if (diagram.attributes.length === 0) return diagram;

  const encapsulatedRelIds = new Set<string>();
  for (const entity of diagram.entities) {
    if (entity.kind === 'associative' && entity.associatedRelationshipId) {
      encapsulatedRelIds.add(entity.associatedRelationshipId);
    }
  }

  let next = diagram;
  for (const entity of diagram.entities) {
    next = autoArrangeAttributes(next, 'entity', entity.id, now);
  }
  for (const rel of diagram.relationships) {
    if (encapsulatedRelIds.has(rel.id)) continue;
    next = autoArrangeAttributes(next, 'relationship', rel.id, now);
  }

  return next;
}
