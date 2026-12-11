import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import {
  ATTRIBUTE_RADIUS,
  ENTITY_HEIGHT,
  ENTITY_WIDTH,
  RELATIONSHIP_HEIGHT,
  RELATIONSHIP_WIDTH,
  SPECIALIZATION_SIZE,
  formatCardinality,
  getCardinalityLabelPosition,
  getDiamondAnchor,
  getRectAnchor,
  getSelfLoopPoints,
  snapPosition,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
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
  readonly onSelect: (selection: Selection | null) => void;
  readonly onMoveNode: (kind: SelectionKind, id: string, position: Position) => void;
  readonly onPanBy: (dx: number, dy: number) => void;
  readonly onZoomBy: (delta: number) => void;
  readonly onConnectClick: (kind: 'entity' | 'relationship', id: string) => void;
}

interface DragNodeState {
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

function buildAttributeSuffix(attr: ConceptualAttribute): string {
  const parts: string[] = [];
  if (attr.isOptional) parts.push('(0,1)');
  if (attr.isMultivalued) parts.push('(1,n)');
  return parts.length > 0 ? ` ${parts.join(' ')}` : '';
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

export function HeuserCanvas({
  diagram,
  selection,
  viewport,
  snapEnabled,
  connectMode,
  connectSource,
  onSelect,
  onMoveNode,
  onPanBy,
  onZoomBy,
  onConnectClick,
}: HeuserCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragNode, setDragNode] = useState<DragNodeState | null>(null);
  const [panState, setPanState] = useState<PanState | null>(null);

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

  const getNodePos = (kind: SelectionKind, id: string, fallback: Position): Position => {
    if (dragNode && dragNode.kind === kind && dragNode.id === id) {
      return dragNode.currentPos;
    }
    return fallback;
  };

  const getOwnerAnchor = (attr: ConceptualAttribute, attrPos: Position): Position | null => {
    if (attr.ownerKind === 'entity') {
      const entity = entityMap.get(attr.ownerId);
      if (!entity) return null;
      const entityPos = getNodePos('entity', entity.id, entity.position);
      return getRectAnchor(entityPos, ENTITY_WIDTH, ENTITY_HEIGHT, attrPos);
    }

    if (attr.ownerKind === 'relationship') {
      const rel = relationshipMap.get(attr.ownerId);
      if (!rel) return null;
      const relPos = getNodePos('relationship', rel.id, rel.position);
      return getDiamondAnchor(relPos, RELATIONSHIP_WIDTH, RELATIONSHIP_HEIGHT, attrPos);
    }

    const parentAttr = attributeMap.get(attr.ownerId);
    if (!parentAttr) return null;
    return getNodePos('attribute', parentAttr.id, parentAttr.position);
  };

  const handleBackgroundPointerDown = (event: PointerEvent<SVGSVGElement>) => {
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
    if (dragNode) {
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

    if (panState) {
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

    if (dragNode) {
      const changed =
        dragNode.currentPos.x !== dragNode.originPos.x ||
        dragNode.currentPos.y !== dragNode.originPos.y;
      if (dragNode.moved && changed) {
        onMoveNode(dragNode.kind, dragNode.id, dragNode.currentPos);
      }
      setDragNode(null);
      return;
    }

    if (panState) {
      if (!panState.moved && !connectMode) {
        onSelect(null);
      }
      setPanState(null);
    }
  };

  const handleWheel = (event: WheelEvent<SVGSVGElement>) => {
    onZoomBy(event.deltaY < 0 ? 0.1 : -0.1);
  };

  const handleNodeKeyDown = (
    event: KeyboardEvent<SVGGElement>,
    kind: SelectionKind,
    id: string,
  ) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (connectMode && (kind === 'entity' || kind === 'relationship')) {
        onConnectClick(kind, id);
      } else {
        onSelect({ kind, id });
      }
    }
  };

  const svgClassName = [
    styles.svg,
    panState ? styles.svgPanning : '',
    connectMode ? styles.svgConnectMode : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={`${styles.canvasWrapper} dot-grid-bg`}>
      <svg
        ref={svgRef}
        className={svgClassName}
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        role="region"
        aria-label={`Canvas do diagrama ${diagram.name}`}
      >
        <g transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${viewport.zoom})`}>
          {/* 1. Especializações / Generalizações */}
          {diagram.specializations.map((spec) => {
            const parent = entityMap.get(spec.parentEntityId);
            if (!parent) return null;
            const specPos = getNodePos('specialization', spec.id, spec.position);
            const parentPos = getNodePos('entity', parent.id, parent.position);
            const isSelected =
              selection?.kind === 'specialization' && selection.id === spec.id;
            const half = SPECIALIZATION_SIZE / 2;
            const topApex = { x: specPos.x, y: specPos.y - half };
            const bottomMid = { x: specPos.x, y: specPos.y + half };
            const parentAnchor = getRectAnchor(parentPos, ENTITY_WIDTH, ENTITY_HEIGHT, topApex);

            return (
              <g
                key={spec.id}
                className={styles.nodeGroup}
                role="button"
                tabIndex={0}
                aria-label={`Especialização de ${parent.name} (${spec.total ? 'total' : 'parcial'}, ${spec.disjoint ? 'exclusiva' : 'sobreposta'})`}
                onPointerDown={(e) => handleNodePointerDown(e, 'specialization', spec.id, spec.position)}
                onKeyDown={(e) => handleNodeKeyDown(e, 'specialization', spec.id)}
              >
                <line
                  x1={parentAnchor.x}
                  y1={parentAnchor.y}
                  x2={topApex.x}
                  y2={topApex.y}
                  stroke="var(--color-specialization)"
                  strokeWidth={spec.total ? 4 : 2}
                />
                {spec.total && (
                  <line
                    x1={parentAnchor.x}
                    y1={parentAnchor.y}
                    x2={topApex.x}
                    y2={topApex.y}
                    stroke="var(--bg-canvas)"
                    strokeWidth={1.4}
                  />
                )}

                {spec.childEntityIds.map((childId) => {
                  const child = entityMap.get(childId);
                  if (!child) return null;
                  const childPos = getNodePos('entity', child.id, child.position);
                  const childAnchor = getRectAnchor(
                    childPos,
                    ENTITY_WIDTH,
                    ENTITY_HEIGHT,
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
            const grouped = new Map<string, typeof rel.connections[number][]>();
            for (const conn of rel.connections) {
              const list = grouped.get(conn.entityId) ?? [];
              list.push(conn);
              grouped.set(conn.entityId, list);
            }

            return rel.connections.map((conn) => {
              const entity = entityMap.get(conn.entityId);
              if (!entity) return null;
              const entityPos = getNodePos('entity', entity.id, entity.position);
              const siblings = grouped.get(conn.entityId) ?? [conn];
              const cardText = formatCardinality(conn.cardinality);

              if (siblings.length > 1) {
                const index = siblings.findIndex((item) => item.id === conn.id);
                const loop = getSelfLoopPoints(entityPos, relPos, index, siblings.length);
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
                      <text
                        x={loop.labelPos.x}
                        y={loop.labelPos.y + 18}
                        textAnchor="middle"
                        fill="var(--text-secondary)"
                        fontFamily="var(--font-sans)"
                        fontSize="11"
                        fontStyle="italic"
                      >
                        {conn.role}
                      </text>
                    )}
                  </g>
                );
              }

              const start = getRectAnchor(entityPos, ENTITY_WIDTH, ENTITY_HEIGHT, relPos);
              const end = getDiamondAnchor(relPos, RELATIONSHIP_WIDTH, RELATIONSHIP_HEIGHT, entityPos);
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
                    <text
                      x={labelPos.x}
                      y={labelPos.y + 18}
                      textAnchor="middle"
                      fill="var(--text-secondary)"
                      fontFamily="var(--font-sans)"
                      fontSize="11"
                      fontStyle="italic"
                    >
                      {conn.role}
                    </text>
                  )}
                </g>
              );
            });
          })}

          {/* 3. Atributos em pirulito (Notação Heuser) */}
          {diagram.attributes.map((attr) => {
            const attrPos = getNodePos('attribute', attr.id, attr.position);
            const anchor = getOwnerAnchor(attr, attrPos);
            if (!anchor) return null;

            const isSelected = selection?.kind === 'attribute' && selection.id === attr.id;
            const suffix = buildAttributeSuffix(attr);
            const strokeColor = attr.isIdentifier
              ? 'var(--color-entity)'
              : 'var(--text-secondary)';

            return (
              <g
                key={attr.id}
                className={styles.nodeGroup}
                role="button"
                tabIndex={0}
                aria-label={`Atributo ${attr.name}${attr.isIdentifier ? ', identificador' : ''}${attr.isPartialKey ? ', chave parcial' : ''}`}
                onPointerDown={(e) => handleNodePointerDown(e, 'attribute', attr.id, attr.position)}
                onKeyDown={(e) => handleNodeKeyDown(e, 'attribute', attr.id)}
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
                  x={attrPos.x + ATTRIBUTE_RADIUS + 6}
                  y={attrPos.y + 4}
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

          {/* 4. Relacionamentos (Losangos) */}
          {diagram.relationships.map((rel) => {
            const pos = getNodePos('relationship', rel.id, rel.position);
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
                aria-label={`Relacionamento ${rel.name}${rel.identifying ? ', identificador' : ''}`}
                onPointerDown={(e) => handleNodePointerDown(e, 'relationship', rel.id, rel.position)}
                onKeyDown={(e) => handleNodeKeyDown(e, 'relationship', rel.id)}
              >
                {isSelected && (
                  <polygon
                    points={diamondPoints(
                      pos.x,
                      pos.y,
                      RELATIONSHIP_WIDTH + 12,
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
                      RELATIONSHIP_WIDTH + 14,
                      RELATIONSHIP_HEIGHT + 12,
                    )}
                    className={styles.connectSourceRing}
                  />
                )}
                <polygon
                  points={diamondPoints(pos.x, pos.y, RELATIONSHIP_WIDTH, RELATIONSHIP_HEIGHT)}
                  fill="var(--color-relationship-soft)"
                  stroke="var(--color-relationship)"
                  strokeWidth={2.5}
                />
                {rel.identifying && (
                  <polygon
                    points={diamondPoints(
                      pos.x,
                      pos.y,
                      RELATIONSHIP_WIDTH - 14,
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

          {/* 5. Entidades (Retângulos) */}
          {diagram.entities.map((entity) => {
            const pos = getNodePos('entity', entity.id, entity.position);
            const left = pos.x - ENTITY_WIDTH / 2;
            const top = pos.y - ENTITY_HEIGHT / 2;
            const isSelected = selection?.kind === 'entity' && selection.id === entity.id;
            const isConnectSource =
              connectMode && connectSource?.kind === 'entity' && connectSource.id === entity.id;

            return (
              <g
                key={entity.id}
                className={
                  connectMode
                    ? `${styles.nodeGroup} ${styles.nodeGroupConnectable}`
                    : styles.nodeGroup
                }
                role="button"
                tabIndex={0}
                aria-label={`Entidade ${entity.name}, tipo ${entity.kind}`}
                onPointerDown={(e) => handleNodePointerDown(e, 'entity', entity.id, entity.position)}
                onKeyDown={(e) => handleNodeKeyDown(e, 'entity', entity.id)}
              >
                {isSelected && (
                  <rect
                    x={left - 6}
                    y={top - 6}
                    width={ENTITY_WIDTH + 12}
                    height={ENTITY_HEIGHT + 12}
                    rx={9}
                    className={styles.selectionRing}
                  />
                )}
                {isConnectSource && (
                  <rect
                    x={left - 7}
                    y={top - 7}
                    width={ENTITY_WIDTH + 14}
                    height={ENTITY_HEIGHT + 14}
                    rx={10}
                    className={styles.connectSourceRing}
                  />
                )}
                <rect
                  x={left}
                  y={top}
                  width={ENTITY_WIDTH}
                  height={ENTITY_HEIGHT}
                  rx={6}
                  fill="var(--bg-surface)"
                  stroke="var(--color-entity)"
                  strokeWidth={2.5}
                  strokeDasharray={entity.kind === 'associative' ? '7 4' : undefined}
                />
                {entity.kind === 'weak' && (
                  <rect
                    x={left + 5}
                    y={top + 5}
                    width={ENTITY_WIDTH - 10}
                    height={ENTITY_HEIGHT - 10}
                    rx={3}
                    fill="none"
                    stroke="var(--color-entity)"
                    strokeWidth={1.75}
                  />
                )}
                <text
                  x={pos.x}
                  y={pos.y + 5}
                  textAnchor="middle"
                  fill="var(--text-primary)"
                  fontFamily="var(--font-sans)"
                  fontSize="15"
                  fontWeight="600"
                >
                  {entity.name}
                </text>
                {entity.kind === 'associative' && (
                  <text
                    x={pos.x}
                    y={top + ENTITY_HEIGHT - 7}
                    textAnchor="middle"
                    fill="var(--text-secondary)"
                    fontFamily="var(--font-mono)"
                    fontSize="10"
                  >
                    associativa
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      <div className={styles.hintOverlay} aria-live="polite">
        {connectMode
          ? connectSource
            ? 'Clique no destino (Entidade ou Relacionamento) para concluir a ligação · Esc cancela'
            : 'Modo conectar: clique em uma Entidade e depois em um Relacionamento (ou vice-versa)'
          : 'Arraste os elementos para mover · Arraste o fundo para deslocar · Scroll para zoom'}
      </div>
    </div>
  );
}
