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
  GRID_SIZE,
  RELATIONSHIP_HEIGHT,
  SPECIALIZATION_SIZE,
  SPEC_TOTAL_LINE_OFFSET,
  SPEC_TOTAL_LINE_STROKE_WIDTH,
  buildDiagramScene,
  diamondPoints,
  snapPosition,
  type AttributeOwnerKind,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type ConceptualEntity,
  type ConceptualRelationship,
  type EntityKind,
  type EntitySceneItem,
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
  readonly clearOnClick: boolean;
}

const ENTITY_KIND_LABELS: Record<EntityKind, string> = {
  strong: 'forte',
  weak: 'fraca',
  associative: 'associativa',
};

function buildAttributeAriaLabel(attr: ConceptualAttribute): string {
  const traits: string[] = [];
  if (attr.isIdentifier) traits.push('identificador');
  if (attr.isPartialKey) traits.push('chave parcial');
  if (attr.isMultivalued) traits.push('multivalorado');
  if (attr.isOptional) traits.push('opcional');
  if (attr.isDerived) traits.push('derivado');
  return traits.length > 0 ? `Atributo ${attr.name}, ${traits.join(', ')}` : `Atributo ${attr.name}`;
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

  const scene = useMemo(() => {
    const resolvePos = (kind: SelectionKind, id: string, fallback: Position): Position => {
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

    return buildDiagramScene(diagram, resolvePos);
  }, [diagram, dragCascade, dragNode]);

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
        clearOnClick: false,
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
      clearOnClick: true,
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

    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur();
    }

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
      if (panState.clearOnClick && !panState.moved && !connectMode) {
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

  const renderEntityBox = (item: EntitySceneItem) => {
    const { entity, pos, width, height, left, top, isEncapsulated } = item;
    const isSelected = selection?.kind === 'entity' && selection.id === entity.id;
    const isConnectSource =
      connectMode && connectSource?.kind === 'entity' && connectSource.id === entity.id;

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
        onPointerDown={(e) => handleNodePointerDown(e, 'entity', entity.id, pos)}
        onKeyDown={(e) => handleNodeKeyDown(e, 'entity', entity.id, pos)}
      >
        {isSelected && (
          <rect
            x={left - 6}
            y={top - 6}
            width={width + 12}
            height={height + 12}
            rx={9}
            className={styles.selectionRing}
          />
        )}
        {isConnectSource && (
          <rect
            x={left - 7}
            y={top - 7}
            width={width + 14}
            height={height + 14}
            rx={10}
            className={styles.connectSourceRing}
          />
        )}
        <rect
          x={left}
          y={top}
          width={width}
          height={height}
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
            width={width - 10}
            height={height - 10}
            rx={3}
            fill="none"
            stroke="var(--color-entity)"
            strokeWidth={1.75}
          />
        )}
        <text
          x={pos.x}
          y={isEncapsulated ? top + 16 : pos.y + 5}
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
            x={pos.x}
            y={top + height - 7}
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
          {scene.specializations.map((specItem) => {
            const {
              specialization: spec,
              parentName,
              pos: specPos,
              parentAnchor,
              topApex,
              normalX,
              normalY,
              trianglePoints,
              constraintLabel,
              labelPos,
              childLines,
            } = specItem;
            const isSelected = selection?.kind === 'specialization' && selection.id === spec.id;

            return (
              <g
                key={spec.id}
                className={styles.nodeGroup}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Especialização de ${parentName} (${spec.total ? 'total' : 'parcial'}, ${spec.disjoint ? 'exclusiva' : 'sobreposta'})`}
                onPointerDown={(e) =>
                  handleNodePointerDown(e, 'specialization', spec.id, spec.position)
                }
                onKeyDown={(e) => handleNodeKeyDown(e, 'specialization', spec.id, spec.position)}
              >
                {spec.total ? (
                  <>
                    <line
                      x1={parentAnchor.x + normalX * SPEC_TOTAL_LINE_OFFSET}
                      y1={parentAnchor.y + normalY * SPEC_TOTAL_LINE_OFFSET}
                      x2={specPos.x + normalX * SPEC_TOTAL_LINE_OFFSET}
                      y2={specPos.y + normalY * SPEC_TOTAL_LINE_OFFSET}
                      stroke="var(--color-specialization)"
                      strokeWidth={SPEC_TOTAL_LINE_STROKE_WIDTH}
                    />
                    <line
                      x1={parentAnchor.x - normalX * SPEC_TOTAL_LINE_OFFSET}
                      y1={parentAnchor.y - normalY * SPEC_TOTAL_LINE_OFFSET}
                      x2={specPos.x - normalX * SPEC_TOTAL_LINE_OFFSET}
                      y2={specPos.y - normalY * SPEC_TOTAL_LINE_OFFSET}
                      stroke="var(--color-specialization)"
                      strokeWidth={SPEC_TOTAL_LINE_STROKE_WIDTH}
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

                {childLines.map((childLine) => (
                  <line
                    key={childLine.childId}
                    x1={childLine.x1}
                    y1={childLine.y1}
                    x2={childLine.x2}
                    y2={childLine.y2}
                    stroke="var(--color-specialization)"
                    strokeWidth={2}
                  />
                ))}

                {isSelected && (
                  <circle
                    cx={specPos.x}
                    cy={specPos.y + 4}
                    r={SPECIALIZATION_SIZE * 0.72}
                    className={styles.selectionRing}
                  />
                )}

                <polygon
                  points={trianglePoints}
                  fill="var(--color-specialization-soft)"
                  stroke="var(--color-specialization)"
                  strokeWidth={2.5}
                />
                <text
                  x={labelPos.x}
                  y={labelPos.y}
                  fill="var(--text-primary)"
                  fontFamily="var(--font-mono)"
                  fontSize="12"
                  fontWeight="600"
                >
                  {constraintLabel}
                </text>
              </g>
            );
          })}

          {/* 2. Entidades associativas vinculadas (moldura externa abaixo das conexões para mostrar ligações do losango interno) */}
          {scene.linkedAssociativeEntities.map((entityItem) => renderEntityBox(entityItem))}

          {/* 3. Linhas e curvas de ligação Entidade <-> Relacionamento */}
          {scene.connections.map((item) =>
            item.pathD ? (
              <path
                key={item.id}
                d={item.pathD}
                fill="none"
                stroke="var(--text-secondary)"
                strokeWidth={2}
              />
            ) : item.line ? (
              <line
                key={item.id}
                x1={item.line.x1}
                y1={item.line.y1}
                x2={item.line.x2}
                y2={item.line.y2}
                stroke="var(--text-secondary)"
                strokeWidth={2}
              />
            ) : null,
          )}

          {/* 4. Atributos em pirulito (Notação Heuser) */}
          {scene.attributes.map((attrItem) => {
            const { attribute: attr, pos: attrPos, anchor, labelOnLeft, textX, suffix } = attrItem;
            const isSelected = selection?.kind === 'attribute' && selection.id === attr.id;
            const strokeColor = attr.isIdentifier
              ? 'var(--color-entity)'
              : 'var(--text-secondary)';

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
                  x={textX}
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
          {scene.relationships.map((relItem) => {
            const { relationship: rel, pos, width: relWidth, outerPoints, innerPoints } = relItem;
            const isSelected = selection?.kind === 'relationship' && selection.id === rel.id;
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
                  points={outerPoints}
                  fill="var(--color-relationship-soft)"
                  stroke="var(--color-relationship)"
                  strokeWidth={2.5}
                />
                {innerPoints && (
                  <polygon
                    points={innerPoints}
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
          {scene.standaloneEntities.map((entityItem) => renderEntityBox(entityItem))}

          {/* 7. Badges de cardinalidade e papéis acima dos nós (evita sobreposição oculta) */}
          {scene.connections.map((item) => (
            <g key={`label_${item.id}`} pointerEvents="none">
              <rect
                x={item.labelPos.x - 22}
                y={item.labelPos.y - 10}
                width={44}
                height={18}
                rx={4}
                className={styles.cardinalityBadgeBg}
              />
              <text
                x={item.labelPos.x}
                y={item.labelPos.y + 3}
                textAnchor="middle"
                fill="var(--text-primary)"
                fontFamily="var(--font-mono)"
                fontSize="12"
                fontWeight="600"
              >
                {item.cardText}
              </text>
              {item.role && item.roleBadgeWidth !== undefined && (
                <>
                  <rect
                    x={item.labelPos.x - item.roleBadgeWidth / 2}
                    y={item.labelPos.y + 9}
                    width={item.roleBadgeWidth}
                    height={15}
                    rx={3}
                    className={styles.cardinalityBadgeBg}
                  />
                  <text
                    x={item.labelPos.x}
                    y={item.labelPos.y + 20}
                    textAnchor="middle"
                    fill="var(--text-secondary)"
                    fontFamily="var(--font-sans)"
                    fontSize="11"
                    fontStyle="italic"
                  >
                    {item.role}
                  </text>
                </>
              )}
            </g>
          ))}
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
