import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  ATTRIBUTE_RADIUS,
  ENTITY_HEIGHT,
  GRID_SIZE,
  RELATIONSHIP_HEIGHT,
  SPECIALIZATION_SIZE,
  formatCardinality,
  getCardinalityLabelPosition,
  getDiamondAnchor,
  getDiamondAnchorSide,
  getEntityWidth,
  getRectAnchor,
  getRectAnchorSide,
  getRelationshipWidth,
  getSelfLoopPoints,
  snapPosition,
  type AttributeOwnerKind,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
  type EntityKind,
  type Position,
} from '../../core/index.ts';
import type { Selection, SelectionKind, Viewport } from '../../app/store.ts';
import styles from './HeuserCanvas.module.css';

export interface HeuserCanvasProps {
  readonly diagram: ConceptualDiagram;
  readonly selection: Selection | null;
  readonly viewport: Viewport;
  readonly snapEnabled: boolean;
  readonly connectMode: boolean;
  readonly connectSource: Selection | null;
  readonly connectWarning?: string | null;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onMoveNode: (kind: SelectionKind, id: string, position: Position) => void;
  readonly onPanBy: (dx: number, dy: number) => void;
  readonly onZoomAt: (delta: number, anchorX: number, anchorY: number) => void;
  readonly onConnectClick: (kind: 'entity' | 'relationship', id: string) => void;
}

interface DragNodeState {
  readonly pointerId: number;
  readonly kind: SelectionKind;
  readonly id: string;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly originPos: Position;
  readonly currentPos: Position;
  readonly moved: boolean;
}

interface PanState {
  readonly pointerId: number;
  readonly lastClientX: number;
  readonly lastClientY: number;
  readonly moved: boolean;
}

const ENTITY_KIND_LABELS: Record<EntityKind, string> = {
  strong: 'forte',
  weak: 'fraca',
  associative: 'associativa',
};

function buildAttributeSuffix(attr: ConceptualAttribute): string {
  if (attr.isOptional && attr.isMultivalued) return ' (0,n)';
  if (attr.isOptional) return ' (0,1)';
  if (attr.isMultivalued) return ' (1,n)';
  return '';
}

function buildAttributeAriaLabel(attr: ConceptualAttribute): string {
  const traits: string[] = [];
  if (attr.isIdentifier) traits.push('identificador');
  if (attr.isPartialKey) traits.push('chave parcial');
  if (attr.isMultivalued) traits.push('multivalorado');
  if (attr.isOptional) traits.push('opcional');
  if (attr.isDerived) traits.push('derivado');
  return traits.length > 0 ? `Atributo ${attr.name}, ${traits.join(', ')}` : `Atributo ${attr.name}`;
}

function diamondPoints(cx: number, cy: number, width: number, height: number): string {
  const hw = width / 2;
  const hh = height / 2;
  return `${cx},${cy - hh} ${cx + hw},${cy} ${cx},${cy + hh} ${cx - hw},${cy}`;
}

function specializationTrianglePoints(cx: number, cy: number, size: number): string {
  const half = size / 2;
  return `${cx},${cy - half} ${cx - half},${cy + half} ${cx + half},${cy + half}`;
}

function collectDescendantAttributeIds(
  attributes: readonly ConceptualAttribute[],
  rootOwnerId: string,
  rootOwnerKind: AttributeOwnerKind,
): Set<string> {
  const collected = new Set<string>();
  const queue: string[] = [];

  for (const attr of attributes) {
    if (attr.ownerKind === rootOwnerKind && attr.ownerId === rootOwnerId) {
      collected.add(attr.id);
      queue.push(attr.id);
    }
  }

  while (queue.length > 0) {
    const parentId = queue.shift()!;
    for (const attr of attributes) {
      if (attr.ownerKind === 'attribute' && attr.ownerId === parentId && !collected.has(attr.id)) {
        collected.add(attr.id);
        queue.push(attr.id);
      }
    }
  }

  return collected;
}

export function HeuserCanvas({
  diagram,
  selection,
  viewport,
  snapEnabled,
  connectMode,
  connectSource,
  connectWarning,
  onSelect,
  onMoveNode,
  onPanBy,
  onZoomAt,
  onConnectClick,
}: HeuserCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const onZoomAtRef = useRef(onZoomAt);
  onZoomAtRef.current = onZoomAt;

  const [dragNode, setDragNode] = useState<DragNodeState | null>(null);
  const [panState, setPanState] = useState<PanState | null>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const handleWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      const rect = svgEl.getBoundingClientRect();
      const anchorX = event.clientX - rect.left;
      const anchorY = event.clientY - rect.top;
      const rawDelta = -event.deltaY * 0.0015;
      const clampedDelta = Math.max(-0.15, Math.min(0.15, rawDelta));
      if (Math.abs(clampedDelta) > 0.001) {
        onZoomAtRef.current(clampedDelta, anchorX, anchorY);
      }
    };

    svgEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => svgEl.removeEventListener('wheel', handleWheel);
  }, []);

  const entityMap = useMemo(() => {
    const map = new Map<string, ConceptualEntity>();
    for (const entity of diagram.entities) map.set(entity.id, entity);
    return map;
  }, [diagram.entities]);

  const relationshipMap = useMemo(() => {
    const map = new Map<string, ConceptualRelationship>();
    for (const rel of diagram.relationships) map.set(rel.id, rel);
    return map;
  }, [diagram.relationships]);

  const attributeMap = useMemo(() => {
    const map = new Map<string, ConceptualAttribute>();
    for (const attr of diagram.attributes) map.set(attr.id, attr);
    return map;
  }, [diagram.attributes]);

  // Calcula em tempo real todos os nós que acompanham o item arrastado (atributos filhos e par associativo)
  const dragCascade = useMemo(() => {
    const attrIds = new Set<string>();
    const entityIds = new Set<string>();
    const relIds = new Set<string>();

    if (!dragNode) {
      return { dx: 0, dy: 0, attrIds, entityIds, relIds };
    }

    const dx = dragNode.currentPos.x - dragNode.originPos.x;
    const dy = dragNode.currentPos.y - dragNode.originPos.y;

    if (dragNode.kind === 'entity') {
      entityIds.add(dragNode.id);
      for (const id of collectDescendantAttributeIds(diagram.attributes, dragNode.id, 'entity')) {
        attrIds.add(id);
      }
      const draggedEntity = entityMap.get(dragNode.id);
      if (
        draggedEntity?.kind === 'associative' &&
        draggedEntity.associatedRelationshipId &&
        relationshipMap.has(draggedEntity.associatedRelationshipId)
      ) {
        relIds.add(draggedEntity.associatedRelationshipId);
        for (const id of collectDescendantAttributeIds(
          diagram.attributes,
          draggedEntity.associatedRelationshipId,
          'relationship',
        )) {
          attrIds.add(id);
        }
      }
    } else if (dragNode.kind === 'relationship') {
      relIds.add(dragNode.id);
      for (const id of collectDescendantAttributeIds(
        diagram.attributes,
        dragNode.id,
        'relationship',
      )) {
        attrIds.add(id);
      }
      for (const entity of diagram.entities) {
        if (entity.kind === 'associative' && entity.associatedRelationshipId === dragNode.id) {
          entityIds.add(entity.id);
          for (const id of collectDescendantAttributeIds(diagram.attributes, entity.id, 'entity')) {
            attrIds.add(id);
          }
        }
      }
    } else if (dragNode.kind === 'attribute') {
      attrIds.add(dragNode.id);
      for (const id of collectDescendantAttributeIds(diagram.attributes, dragNode.id, 'attribute')) {
        attrIds.add(id);
      }
    }

    return { dx, dy, attrIds, entityIds, relIds };
  }, [diagram.attributes, diagram.entities, dragNode, entityMap, relationshipMap]);

  const getNodePos = (kind: SelectionKind, id: string, fallback: Position): Position => {
    if (!dragNode) return fallback;
    if (dragNode.kind === kind && dragNode.id === id) {
      return dragNode.currentPos;
    }
    if (kind === 'attribute' && dragCascade.attrIds.has(id)) {
      return { x: fallback.x + dragCascade.dx, y: fallback.y + dragCascade.dy };
    }
    if (kind === 'entity' && dragCascade.entityIds.has(id)) {
      return { x: fallback.x + dragCascade.dx, y: fallback.y + dragCascade.dy };
    }
    if (kind === 'relationship' && dragCascade.relIds.has(id)) {
      return { x: fallback.x + dragCascade.dx, y: fallback.y + dragCascade.dy };
    }
    return fallback;
  };

  const getEntityRenderBox = (entity: ConceptualEntity): { pos: Position; width: number; height: number; linkedRel: ConceptualRelationship | undefined } => {
    const linkedRel =
      entity.kind === 'associative' && entity.associatedRelationshipId
        ? relationshipMap.get(entity.associatedRelationshipId)
        : undefined;

    if (linkedRel) {
      const relPos = getNodePos('relationship', linkedRel.id, linkedRel.position);
      const relWidth = getRelationshipWidth(linkedRel.name);
      return {
        pos: relPos,
        width: Math.max(getEntityWidth(entity.name), relWidth + 36),
        height: RELATIONSHIP_HEIGHT + 46,
        linkedRel,
      };
    }

    return {
      pos: getNodePos('entity', entity.id, entity.position),
      width: getEntityWidth(entity.name),
      height: ENTITY_HEIGHT,
      linkedRel: undefined,
    };
  };

  const getOwnerAnchor = (attr: ConceptualAttribute, attrPos: Position): Position | null => {
    if (attr.ownerKind === 'entity') {
      const entity = entityMap.get(attr.ownerId);
      if (!entity) return null;
      const box = getEntityRenderBox(entity);
      return getRectAnchor(box.pos, box.width, box.height, attrPos);
    }

    if (attr.ownerKind === 'relationship') {
      const rel = relationshipMap.get(attr.ownerId);
      if (!rel) return null;
      const relPos = getNodePos('relationship', rel.id, rel.position);
      return getDiamondAnchor(relPos, getRelationshipWidth(rel.name), RELATIONSHIP_HEIGHT, attrPos);
    }

    const parentAttr = attributeMap.get(attr.ownerId);
    if (!parentAttr) return null;
    const parentPos = getNodePos('attribute', parentAttr.id, parentAttr.position);
    const dx = attrPos.x - parentPos.x;
    const dy = attrPos.y - parentPos.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= ATTRIBUTE_RADIUS) return parentPos;
    return {
      x: parentPos.x + (dx / dist) * ATTRIBUTE_RADIUS,
      y: parentPos.y + (dy / dist) * ATTRIBUTE_RADIUS,
    };
  };

  const handleSvgPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button === 1) {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      setPanState({
        pointerId: event.pointerId,
        lastClientX: event.clientX,
        lastClientY: event.clientY,
        moved: false,
      });
      return;
    }

    if (event.button !== 0) return;
    if (event.target !== svgRef.current) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    setPanState({
      pointerId: event.pointerId,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      moved: false,
    });
  };

  const handleNodePointerDown = (
    event: PointerEvent<SVGGElement>,
    kind: SelectionKind,
    id: string,
    originPos: Position,
  ) => {
    if (event.button !== 0) return;
    event.stopPropagation();

    if (connectMode && (kind === 'entity' || kind === 'relationship')) {
      onConnectClick(kind, id);
      return;
    }

    onSelect({ kind, id });
    svgRef.current?.setPointerCapture(event.pointerId);
    setDragNode({
      pointerId: event.pointerId,
      kind,
      id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originPos,
      currentPos: originPos,
      moved: false,
    });
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (dragNode && event.pointerId === dragNode.pointerId) {
      const dx = (event.clientX - dragNode.startClientX) / viewport.zoom;
      const dy = (event.clientY - dragNode.startClientY) / viewport.zoom;
      const rawNext: Position = {
        x: dragNode.originPos.x + dx,
        y: dragNode.originPos.y + dy,
      };
      const nextPos = snapEnabled ? snapPosition(rawNext) : rawNext;
      const dist = Math.hypot(
        event.clientX - dragNode.startClientX,
        event.clientY - dragNode.startClientY,
      );
      setDragNode({
        ...dragNode,
        currentPos: nextPos,
        moved: dragNode.moved || dist >= 4,
      });
      return;
    }

    if (panState && event.pointerId === panState.pointerId) {
      const dx = event.clientX - panState.lastClientX;
      const dy = event.clientY - panState.lastClientY;
      if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
        onPanBy(dx, dy);
        setPanState({
          ...panState,
          lastClientX: event.clientX,
          lastClientY: event.clientY,
          moved: true,
        });
      }
    }
  };

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }

    if (dragNode && event.pointerId === dragNode.pointerId) {
      const changed =
        dragNode.currentPos.x !== dragNode.originPos.x ||
        dragNode.currentPos.y !== dragNode.originPos.y;
      if (dragNode.moved && changed) {
        onMoveNode(dragNode.kind, dragNode.id, dragNode.currentPos);
      }
      setDragNode(null);
      return;
    }

    if (panState && event.pointerId === panState.pointerId) {
      if (!panState.moved && !connectMode) {
        onSelect(null);
      }
      setPanState(null);
    }
  };

  const handleNodeKeyDown = (
    event: KeyboardEvent<SVGGElement>,
    kind: SelectionKind,
    id: string,
    currentPos: Position,
  ) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (connectMode && (kind === 'entity' || kind === 'relationship')) {
        onConnectClick(kind, id);
      } else {
        onSelect({ kind, id });
      }
      return;
    }

    const step = event.shiftKey ? 5 : GRID_SIZE;
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -step;
    else if (event.key === 'ArrowRight') dx = step;
    else if (event.key === 'ArrowUp') dy = -step;
    else if (event.key === 'ArrowDown') dy = step;

    if (dx !== 0 || dy !== 0) {
      event.preventDefault();
      onMoveNode(kind, id, { x: currentPos.x + dx, y: currentPos.y + dy });
    }
  };

  const svgClassName = [
    styles.svg,
    panState ? styles.svgPanning : '',
    connectMode ? styles.svgConnectMode : '',
  ]
    .filter(Boolean)
    .join(' ');

  const linkedAssociativeEntities = diagram.entities.filter(
    (e) => e.kind === 'associative' && e.associatedRelationshipId && relationshipMap.has(e.associatedRelationshipId),
  );
  const standaloneEntities = diagram.entities.filter(
    (e) => !(e.kind === 'associative' && e.associatedRelationshipId && relationshipMap.has(e.associatedRelationshipId)),
  );

  const renderEntityBox = (entity: ConceptualEntity) => {
    const box = getEntityRenderBox(entity);
    const left = box.pos.x - box.width / 2;
    const top = box.pos.y - box.height / 2;
    const isSelected = selection?.kind === 'entity' && selection.id === entity.id;
    const isConnectSource =
      connectMode && connectSource?.kind === 'entity' && connectSource.id === entity.id;
    const isEncapsulated = box.linkedRel !== undefined;

    return (
      <g
        key={entity.id}
        className={
          connectMode ? `${styles.nodeGroup} ${styles.nodeGroupConnectable}` : styles.nodeGroup
        }
        role="button"
        tabIndex={0}
        aria-pressed={isSelected}
        aria-label={`Entidade ${entity.name}, tipo ${ENTITY_KIND_LABELS[entity.kind]}`}
        onPointerDown={(e) => handleNodePointerDown(e, 'entity', entity.id, box.pos)}
        onKeyDown={(e) => handleNodeKeyDown(e, 'entity', entity.id, box.pos)}
      >
        {isSelected && (
          <rect
            x={left - 6}
            y={top - 6}
            width={box.width + 12}
            height={box.height + 12}
            rx={9}
            className={styles.selectionRing}
          />
        )}
        {isConnectSource && (
          <rect
            x={left - 7}
            y={top - 7}
            width={box.width + 14}
            height={box.height + 14}
            rx={10}
            className={styles.connectSourceRing}
          />
        )}
        <rect
          x={left}
          y={top}
          width={box.width}
          height={box.height}
          rx={6}
          fill={isEncapsulated ? 'var(--color-entity-soft)' : 'var(--bg-surface)'}
          stroke="var(--color-entity)"
          strokeWidth={2.5}
          strokeDasharray={entity.kind === 'associative' && !isEncapsulated ? '7 4' : undefined}
        />
        {entity.kind === 'weak' && (
          <rect
            x={left + 5}
            y={top + 5}
            width={box.width - 10}
            height={box.height - 10}
            rx={3}
            fill="none"
            stroke="var(--color-entity)"
            strokeWidth={1.75}
          />
        )}
        <text
          x={box.pos.x}
          y={isEncapsulated ? top + 16 : box.pos.y + 5}
          textAnchor="middle"
          fill="var(--text-primary)"
          fontFamily="var(--font-sans)"
          fontSize={isEncapsulated ? '12.5' : '15'}
          fontWeight="600"
        >
          {entity.name}
        </text>
        {entity.kind === 'associative' && !isEncapsulated && (
          <text
            x={box.pos.x}
            y={top + box.height - 7}
            textAnchor="middle"
            fill="var(--text-secondary)"
            fontFamily="var(--font-mono)"
            fontSize="10"
          >
            sem relacionamento
          </text>
        )}
      </g>
    );
  };

  return (
    <div className={`${styles.canvasWrapper} dot-grid-bg`}>
      <svg
        ref={svgRef}
        className={svgClassName}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onMouseDown={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        onAuxClick={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        role="region"
        aria-label={`Canvas do diagrama ${diagram.name}`}
      >
        <g transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${viewport.zoom})`}>
          {/* 1. Especializações / Generalizações */}
          {diagram.specializations.map((spec) => {
            const parent = entityMap.get(spec.parentEntityId);
            if (!parent) return null;
            const specPos = getNodePos('specialization', spec.id, spec.position);
            const parentBox = getEntityRenderBox(parent);
            const isSelected =
              selection?.kind === 'specialization' && selection.id === spec.id;
            const half = SPECIALIZATION_SIZE / 2;
            const topApex = { x: specPos.x, y: specPos.y - half };
            const bottomMid = { x: specPos.x, y: specPos.y + half };
            const parentAnchor = getRectAnchor(
              parentBox.pos,
              parentBox.width,
              parentBox.height,
              topApex,
            );

            const pvx = topApex.x - parentAnchor.x;
            const pvy = topApex.y - parentAnchor.y;
            const plen = Math.hypot(pvx, pvy);
            const pnx = plen === 0 ? 1 : -pvy / plen;
            const pny = plen === 0 ? 0 : pvx / plen;

            return (
              <g
                key={spec.id}
                className={styles.nodeGroup}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Especialização de ${parent.name} (${spec.total ? 'total' : 'parcial'}, ${spec.disjoint ? 'exclusiva' : 'sobreposta'})`}
                onPointerDown={(e) =>
                  handleNodePointerDown(e, 'specialization', spec.id, spec.position)
                }
                onKeyDown={(e) => handleNodeKeyDown(e, 'specialization', spec.id, spec.position)}
              >
                {spec.total ? (
                  <>
                    <line
                      x1={parentAnchor.x + pnx * 1.8}
                      y1={parentAnchor.y + pny * 1.8}
                      x2={topApex.x + pnx * 1.8}
                      y2={topApex.y + pny * 1.8}
                      stroke="var(--color-specialization)"
                      strokeWidth={1.75}
                    />
                    <line
                      x1={parentAnchor.x - pnx * 1.8}
                      y1={parentAnchor.y - pny * 1.8}
                      x2={topApex.x - pnx * 1.8}
                      y2={topApex.y - pny * 1.8}
                      stroke="var(--color-specialization)"
                      strokeWidth={1.75}
                    />
                  </>
                ) : (
                  <line
                    x1={parentAnchor.x}
                    y1={parentAnchor.y}
                    x2={topApex.x}
                    y2={topApex.y}
                    stroke="var(--color-specialization)"
                    strokeWidth={2}
                  />
                )}

                {spec.childEntityIds.map((childId) => {
                  const child = entityMap.get(childId);
                  if (!child) return null;
                  const childBox = getEntityRenderBox(child);
                  const childAnchor = getRectAnchor(
                    childBox.pos,
                    childBox.width,
                    childBox.height,
                    bottomMid,
                  );
                  return (
                    <line
                      key={childId}
                      x1={bottomMid.x}
                      y1={bottomMid.y}
                      x2={childAnchor.x}
                      y2={childAnchor.y}
                      stroke="var(--color-specialization)"
                      strokeWidth={2}
                    />
                  );
                })}

                {isSelected && (
                  <circle
                    cx={specPos.x}
                    cy={specPos.y + 4}
                    r={SPECIALIZATION_SIZE * 0.72}
                    className={styles.selectionRing}
                  />
                )}

                <polygon
                  points={specializationTrianglePoints(specPos.x, specPos.y, SPECIALIZATION_SIZE)}
                  fill="var(--color-specialization-soft)"
                  stroke="var(--color-specialization)"
                  strokeWidth={2.5}
                />
                <text
                  x={specPos.x + half + 10}
                  y={specPos.y + 5}
                  fill="var(--text-primary)"
                  fontFamily="var(--font-mono)"
                  fontSize="12"
                  fontWeight="600"
                >
                  ({spec.total ? 't' : 'p'},{spec.disjoint ? 'e' : 's'})
                </text>
              </g>
            );
          })}

          {/* 2. Ligações Entidade <-> Relacionamento */}
          {diagram.relationships.map((rel) => {
            const relPos = getNodePos('relationship', rel.id, rel.position);
            const relWidth = getRelationshipWidth(rel.name);
            const grouped = new Map<string, (typeof rel.connections)[number][]>();
            for (const conn of rel.connections) {
              const list = grouped.get(conn.entityId) ?? [];
              list.push(conn);
              grouped.set(conn.entityId, list);
            }

            return rel.connections.map((conn) => {
              const entity = entityMap.get(conn.entityId);
              if (!entity) return null;
              const entityBox = getEntityRenderBox(entity);
              const siblings = grouped.get(conn.entityId) ?? [conn];
              const cardText = formatCardinality(conn.cardinality);

              if (siblings.length > 1) {
                const index = siblings.findIndex((item) => item.id === conn.id);
                const loop = getSelfLoopPoints(entityBox.pos, relPos, index, siblings.length);
                return (
                  <g key={conn.id}>
                    <path
                      d={`M ${loop.start.x} ${loop.start.y} Q ${loop.control.x} ${loop.control.y} ${loop.end.x} ${loop.end.y}`}
                      fill="none"
                      stroke="var(--text-secondary)"
                      strokeWidth={2}
                    />
                    <rect
                      x={loop.labelPos.x - 22}
                      y={loop.labelPos.y - 10}
                      width={44}
                      height={18}
                      rx={4}
                      className={styles.cardinalityBadgeBg}
                    />
                    <text
                      x={loop.labelPos.x}
                      y={loop.labelPos.y + 3}
                      textAnchor="middle"
                      fill="var(--text-primary)"
                      fontFamily="var(--font-mono)"
                      fontSize="12"
                      fontWeight="600"
                    >
                      {cardText}
                    </text>
                    {conn.role && (
                      <>
                        <rect
                          x={loop.labelPos.x - Math.max(24, conn.role.length * 4)}
                          y={loop.labelPos.y + 9}
                          width={Math.max(48, conn.role.length * 8)}
                          height={15}
                          rx={3}
                          className={styles.cardinalityBadgeBg}
                        />
                        <text
                          x={loop.labelPos.x}
                          y={loop.labelPos.y + 20}
                          textAnchor="middle"
                          fill="var(--text-secondary)"
                          fontFamily="var(--font-sans)"
                          fontSize="11"
                          fontStyle="italic"
                        >
                          {conn.role}
                        </text>
                      </>
                    )}
                  </g>
                );
              }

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
              const labelPos = getCardinalityLabelPosition(relPos, start);

              return (
                <g key={conn.id}>
                  <line
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke="var(--text-secondary)"
                    strokeWidth={2}
                  />
                  <rect
                    x={labelPos.x - 22}
                    y={labelPos.y - 10}
                    width={44}
                    height={18}
                    rx={4}
                    className={styles.cardinalityBadgeBg}
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y + 3}
                    textAnchor="middle"
                    fill="var(--text-primary)"
                    fontFamily="var(--font-mono)"
                    fontSize="12"
                    fontWeight="600"
                  >
                    {cardText}
                  </text>
                  {conn.role && (
                    <>
                      <rect
                        x={labelPos.x - Math.max(24, conn.role.length * 4)}
                        y={labelPos.y + 9}
                        width={Math.max(48, conn.role.length * 8)}
                        height={15}
                        rx={3}
                        className={styles.cardinalityBadgeBg}
                      />
                      <text
                        x={labelPos.x}
                        y={labelPos.y + 20}
                        textAnchor="middle"
                        fill="var(--text-secondary)"
                        fontFamily="var(--font-sans)"
                        fontSize="11"
                        fontStyle="italic"
                      >
                        {conn.role}
                      </text>
                    </>
                  )}
                </g>
              );
            });
          })}

          {/* 3. Entidades associativas vinculadas (moldura externa envolvendo o losango na notação Heuser) */}
          {linkedAssociativeEntities.map((entity) => renderEntityBox(entity))}

          {/* 4. Atributos em pirulito (Notação Heuser) */}
          {diagram.attributes.map((attr) => {
            const attrPos = getNodePos('attribute', attr.id, attr.position);
            const anchor = getOwnerAnchor(attr, attrPos);
            if (!anchor) return null;

            const isSelected = selection?.kind === 'attribute' && selection.id === attr.id;
            const suffix = buildAttributeSuffix(attr);
            const strokeColor = attr.isIdentifier
              ? 'var(--color-entity)'
              : 'var(--text-secondary)';
            const labelOnLeft = attrPos.x < anchor.x - 4;

            return (
              <g
                key={attr.id}
                className={styles.nodeGroup}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={buildAttributeAriaLabel(attr)}
                onPointerDown={(e) => handleNodePointerDown(e, 'attribute', attr.id, attr.position)}
                onKeyDown={(e) => handleNodeKeyDown(e, 'attribute', attr.id, attr.position)}
              >
                <line
                  x1={anchor.x}
                  y1={anchor.y}
                  x2={attrPos.x}
                  y2={attrPos.y}
                  stroke="var(--text-secondary)"
                  strokeWidth={1.75}
                  strokeDasharray={attr.isDerived ? '4 3' : undefined}
                />
                {/* Hit-area ampliada invisível para clique e arraste confortáveis */}
                <circle cx={attrPos.x} cy={attrPos.y} r={14} fill="transparent" />
                {isSelected && (
                  <circle
                    cx={attrPos.x}
                    cy={attrPos.y}
                    r={ATTRIBUTE_RADIUS + 5}
                    className={styles.selectionRing}
                  />
                )}
                <circle
                  cx={attrPos.x}
                  cy={attrPos.y}
                  r={ATTRIBUTE_RADIUS}
                  fill={attr.isIdentifier ? 'var(--color-entity)' : 'var(--bg-surface)'}
                  stroke={strokeColor}
                  strokeWidth={2}
                />
                {attr.isPartialKey && !attr.isIdentifier && (
                  <circle
                    cx={attrPos.x}
                    cy={attrPos.y}
                    r={ATTRIBUTE_RADIUS * 0.45}
                    fill="var(--color-entity)"
                  />
                )}
                <text
                  x={labelOnLeft ? attrPos.x - ATTRIBUTE_RADIUS - 6 : attrPos.x + ATTRIBUTE_RADIUS + 6}
                  y={attrPos.y + 4}
                  textAnchor={labelOnLeft ? 'end' : 'start'}
                  fill="var(--text-primary)"
                  fontFamily={attr.isIdentifier ? 'var(--font-mono)' : 'var(--font-sans)'}
                  fontSize="13"
                  fontWeight={attr.isIdentifier ? '600' : '400'}
                  textDecoration={attr.isPartialKey ? 'underline' : undefined}
                >
                  {attr.name}
                  {suffix && (
                    <tspan fill="var(--text-secondary)" fontFamily="var(--font-mono)" fontSize="11">
                      {suffix}
                    </tspan>
                  )}
                </text>
              </g>
            );
          })}

          {/* 5. Relacionamentos (Losangos) */}
          {diagram.relationships.map((rel) => {
            const pos = getNodePos('relationship', rel.id, rel.position);
            const relWidth = getRelationshipWidth(rel.name);
            const isSelected =
              selection?.kind === 'relationship' && selection.id === rel.id;
            const isConnectSource =
              connectMode &&
              connectSource?.kind === 'relationship' &&
              connectSource.id === rel.id;

            return (
              <g
                key={rel.id}
                className={
                  connectMode
                    ? `${styles.nodeGroup} ${styles.nodeGroupConnectable}`
                    : styles.nodeGroup
                }
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Relacionamento ${rel.name}${rel.identifying ? ', identificador' : ''}`}
                onPointerDown={(e) => handleNodePointerDown(e, 'relationship', rel.id, rel.position)}
                onKeyDown={(e) => handleNodeKeyDown(e, 'relationship', rel.id, rel.position)}
              >
                {isSelected && (
                  <polygon
                    points={diamondPoints(
                      pos.x,
                      pos.y,
                      relWidth + 12,
                      RELATIONSHIP_HEIGHT + 10,
                    )}
                    className={styles.selectionRing}
                  />
                )}
                {isConnectSource && (
                  <polygon
                    points={diamondPoints(
                      pos.x,
                      pos.y,
                      relWidth + 14,
                      RELATIONSHIP_HEIGHT + 12,
                    )}
                    className={styles.connectSourceRing}
                  />
                )}
                <polygon
                  points={diamondPoints(pos.x, pos.y, relWidth, RELATIONSHIP_HEIGHT)}
                  fill="var(--color-relationship-soft)"
                  stroke="var(--color-relationship)"
                  strokeWidth={2.5}
                />
                {rel.identifying && (
                  <polygon
                    points={diamondPoints(
                      pos.x,
                      pos.y,
                      relWidth - 14,
                      RELATIONSHIP_HEIGHT - 10,
                    )}
                    fill="none"
                    stroke="var(--color-relationship)"
                    strokeWidth={1.75}
                  />
                )}
                <text
                  x={pos.x}
                  y={pos.y + 5}
                  textAnchor="middle"
                  fill="var(--text-primary)"
                  fontFamily="var(--font-sans)"
                  fontSize="14"
                  fontWeight="600"
                >
                  {rel.name}
                </text>
              </g>
            );
          })}

          {/* 6. Entidades independentes (Forte, Fraca ou Associativa ainda sem relacionamento) */}
          {standaloneEntities.map((entity) => renderEntityBox(entity))}
        </g>
      </svg>

      <div
        className={`${styles.hintOverlay} ${connectWarning ? styles.hintWarning : ''}`}
        aria-live="polite"
      >
        {connectWarning
          ? connectWarning
          : connectMode
            ? connectSource
              ? connectSource.kind === 'entity'
                ? 'Clique em outra Entidade (cria relacionamento automático), na mesma (auto-relacionamento) ou em um Relacionamento · Esc sai'
                : 'Clique em uma Entidade para concluir a ligação · Esc sai do modo conectar'
              : 'Modo conectar ativo: clique em Entidade → Entidade (losango automático) ou Entidade ↔ Relacionamento'
            : 'Arraste elementos para mover · Botão do meio (scroll) ou fundo para deslocar a tela · Scroll para zoom · Setas movem o item focado'}
      </div>
    </div>
  );
}
