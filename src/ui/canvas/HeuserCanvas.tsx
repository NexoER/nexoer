import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import {
  ATTRIBUTE_RADIUS,
  CANVAS_NOTE_LINE_HEIGHT,
  GRID_SIZE,
  MAX_CANVAS_NOTE_WIDTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MIN_CANVAS_NOTE_WIDTH,
  RELATIONSHIP_HEIGHT,
  SPECIALIZATION_SIZE,
  SPEC_TOTAL_LINE_OFFSET,
  SPEC_TOTAL_LINE_STROKE_WIDTH,
  buildDiagramScene,
  computeCanvasNoteHeight,
  diamondPoints,
  expandCascadedTargets,
  findNodesInBox,
  snapPosition,
  type ConceptualAttribute,
  type CanvasNoteSceneItem,
  type ConceptualDiagram,
  type DiagramNotation,
  type EntityKind,
  type EntitySceneItem,
  type Position,
} from '../../core/index.ts';
import {
  selectionKey,
  type Selection,
  type SelectionKind,
  type Viewport,
} from '../../app/store.ts';
import styles from './HeuserCanvas.module.css';

export interface HeuserCanvasProps {
  readonly diagram: ConceptualDiagram;
  readonly notation?: DiagramNotation;
  readonly selectedItems: readonly Selection[];
  readonly viewport: Viewport;
  readonly snapEnabled: boolean;
  readonly panMode: boolean;
  readonly connectMode: boolean;
  readonly connectSource: Selection | null;
  readonly connectWarning?: string | null;
  readonly containerRef?: RefObject<HTMLDivElement | null>;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onSelectMany: (items: readonly Selection[], additive: boolean) => void;
  readonly onToggleSelect: (selection: Selection) => void;
  readonly onEditNode?: (target: Selection) => void;
  readonly inlineEditRequest?: { readonly target: Selection; readonly nonce: number } | null;
  readonly onCommitInlineEdit?: (target: Selection, value: string) => void;
  readonly onResizeNote?: (noteId: string, width: number, position: Position) => void;
  readonly onTranslateNodes: (targets: readonly Selection[], dx: number, dy: number) => void;
  readonly onPanBy: (dx: number, dy: number) => void;
  readonly onZoomAt: (delta: number, anchorX: number, anchorY: number) => void;
  readonly onConnectClick: (kind: 'entity' | 'relationship', id: string, keepActive?: boolean) => void;
  readonly onCancelConnect: () => void;
}

interface DragNodeState {
  readonly pointerId: number;
  readonly anchorTarget: Selection;
  readonly targets: readonly Selection[];
  readonly startClientX: number;
  readonly startClientY: number;
  readonly originPos: Position;
  readonly currentPos: Position;
  readonly moved: boolean;
  readonly collapseToSingleOnClick: boolean;
}

interface PanState {
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly lastClientX: number;
  readonly lastClientY: number;
  readonly moved: boolean;
  readonly clearSelectionOnTap?: boolean;
}

interface ResizeNoteState {
  readonly pointerId: number;
  readonly noteId: string;
  readonly startClientX: number;
  readonly originWidth: number;
  readonly originLeft: number;
  readonly originTop: number;
  readonly currentWidth: number;
}

type InlineEditKind = 'entity' | 'relationship' | 'attribute' | 'note';

interface InlineEditTarget {
  readonly kind: InlineEditKind;
  readonly id: string;
}

interface InlineEditorProps {
  readonly initial: string;
  readonly multiline: boolean;
  readonly ariaLabel: string;
  readonly screenX: number;
  readonly screenY: number;
  readonly width: number;
  readonly height: number;
  readonly align: 'center' | 'left' | 'right';
  readonly maxLength: number;
  readonly containerWidth: number;
  readonly containerHeight: number;
  readonly onCommit: (value: string, restoreFocus: boolean) => void;
  readonly onCancel: (restoreFocus: boolean) => void;
}

function InlineEditor({
  initial,
  multiline,
  ariaLabel,
  screenX,
  screenY,
  width,
  height,
  align,
  maxLength,
  containerWidth,
  containerHeight,
  onCommit,
  onCancel,
}: InlineEditorProps) {
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const draftRef = useRef(initial);
  const doneRef = useRef(false);
  const composingRef = useRef(false);
  const [draft, setDraft] = useState(initial);

  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.select();
  }, []);

  const finish = (commit: boolean, restoreFocus: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (commit) onCommit(draftRef.current, restoreFocus);
    else onCancel(restoreFocus);
  };

  const clampedWidth = Math.min(width, Math.max(120, containerWidth - 16));
  const clampedHeight = multiline
    ? Math.min(height, Math.max(72, containerHeight - 16))
    : Math.min(height, Math.max(34, containerHeight - 16));
  const rawLeft =
    align === 'center'
      ? screenX - clampedWidth / 2
      : align === 'left'
        ? screenX
        : screenX - clampedWidth;
  const maxLeft = Math.max(8, containerWidth - clampedWidth - 8);
  const left = Math.min(maxLeft, Math.max(8, rawLeft));
  const rawTop = multiline ? screenY : screenY - clampedHeight / 2;
  const maxTop = Math.max(8, containerHeight - clampedHeight - 8);
  const top = Math.min(maxTop, Math.max(8, rawTop));

  const commonProps = {
    className: multiline ? `${styles.inlineEditor} ${styles.inlineEditorMulti}` : styles.inlineEditor,
    style: {
      left,
      top,
      width: clampedWidth,
      height: clampedHeight,
      textAlign: multiline ? ('left' as const) : align,
    },
    'aria-label': ariaLabel,
    maxLength,
    value: draft,
    onChange: (e: { target: { value: string } }) => {
      draftRef.current = e.target.value;
      setDraft(e.target.value);
    },
    onCompositionStart: () => {
      composingRef.current = true;
    },
    onCompositionEnd: () => {
      composingRef.current = false;
    },
    onBlur: () => finish(true, false),
    onPointerDown: (e: PointerEvent<HTMLElement>) => e.stopPropagation(),
    onDoubleClick: (e: { stopPropagation: () => void }) => e.stopPropagation(),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      e.stopPropagation();
      if (composingRef.current || e.nativeEvent.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false, true);
      } else if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        finish(true, true);
      }
    },
  };

  return multiline ? (
    <textarea ref={fieldRef} {...commonProps} />
  ) : (
    <input ref={fieldRef} type="text" {...commonProps} />
  );
}

interface MarqueeState {
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly startWorld: Position;
  readonly currentWorld: Position;
  readonly moved: boolean;
  readonly shiftKey: boolean;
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

function isSpacePanBlockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') {
    return true;
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true;
  }
  if (target.getAttribute('role') === 'button' || target.closest('[role="button"], [role="menuitem"]')) {
    return true;
  }
  return false;
}

export function HeuserCanvas({
  diagram,
  notation = 'heuser',
  selectedItems,
  viewport,
  snapEnabled,
  panMode,
  connectMode,
  connectSource,
  connectWarning,
  containerRef,
  onSelect,
  onSelectMany,
  onToggleSelect,
  onEditNode,
  inlineEditRequest,
  onCommitInlineEdit,
  onResizeNote,
  onTranslateNodes,
  onPanBy,
  onZoomAt,
  onConnectClick,
  onCancelConnect,
}: HeuserCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const onZoomAtRef = useRef(onZoomAt);
  onZoomAtRef.current = onZoomAt;

  const [dragNode, setDragNode] = useState<DragNodeState | null>(null);
  const [panState, setPanState] = useState<PanState | null>(null);
  const [marqueeState, setMarqueeState] = useState<MarqueeState | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [inlineEdit, setInlineEdit] = useState<InlineEditTarget | null>(null);
  const [resizeNote, setResizeNote] = useState<ResizeNoteState | null>(null);

  const resizeNoteRef = useRef<ResizeNoteState | null>(null);
  resizeNoteRef.current = resizeNote;

  const dragNodeRef = useRef<DragNodeState | null>(null);
  const marqueeStateRef = useRef<MarqueeState | null>(null);
  const panStateRef = useRef<PanState | null>(null);
  const touchPointsRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  dragNodeRef.current = dragNode;
  marqueeStateRef.current = marqueeState;
  panStateRef.current = panState;

  const isPanArmed = panMode || spacePressed;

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

  useEffect(() => {
    const cancelActiveGestures = () => {
      const svgEl = svgRef.current;
      const activePointerId =
        dragNodeRef.current?.pointerId ??
        resizeNoteRef.current?.pointerId ??
        marqueeStateRef.current?.pointerId ??
        panStateRef.current?.pointerId;
      if (activePointerId !== undefined && svgEl?.hasPointerCapture(activePointerId)) {
        svgEl.releasePointerCapture(activePointerId);
      }
      for (const touchId of touchPointsRef.current.keys()) {
        if (svgEl?.hasPointerCapture(touchId)) {
          svgEl.releasePointerCapture(touchId);
        }
      }
      touchPointsRef.current.clear();
      pinchRef.current = null;
      dragNodeRef.current = null;
      resizeNoteRef.current = null;
      marqueeStateRef.current = null;
      panStateRef.current = null;
      setDragNode(null);
      setResizeNote(null);
      setMarqueeState(null);
      setPanState(null);
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        (dragNodeRef.current !== null ||
          resizeNoteRef.current !== null ||
          marqueeStateRef.current !== null ||
          panStateRef.current !== null)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancelActiveGestures();
        return;
      }

      if (event.code !== 'Space') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (isSpacePanBlockedTarget(event.target)) return;
      event.preventDefault();
      if (!event.repeat) {
        setSpacePressed(true);
      }
    };

    const handleKeyUp = (event: globalThis.KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false);
      }
    };

    const handleBlur = () => {
      setSpacePressed(false);
      cancelActiveGestures();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  const screenToWorld = (clientX: number, clientY: number): Position => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - viewport.panX) / viewport.zoom,
      y: (clientY - rect.top - viewport.panY) / viewport.zoom,
    };
  };

  // Calcula em tempo real todos os nós que acompanham o grupo arrastado (sem duplicar cascatas)
  const dragCascade = useMemo(() => {
    if (!dragNode || !dragNode.moved) {
      return {
        dx: 0,
        dy: 0,
        entityIds: new Set<string>(),
        relationshipIds: new Set<string>(),
        attributeIds: new Set<string>(),
        specializationIds: new Set<string>(),
        noteIds: new Set<string>(),
      };
    }

    const dx = dragNode.currentPos.x - dragNode.originPos.x;
    const dy = dragNode.currentPos.y - dragNode.originPos.y;
    const expanded = expandCascadedTargets(diagram, dragNode.targets);
    return { dx, dy, ...expanded };
  }, [diagram, dragNode]);

  const scene = useMemo(() => {
    const resolvePos = (kind: SelectionKind, id: string, fallback: Position): Position => {
      if (kind === 'note' && resizeNote && resizeNote.noteId === id) {
        const noteText = (diagram.canvasNotes ?? []).find((n) => n.id === id)?.text ?? '';
        const h = computeCanvasNoteHeight(noteText, resizeNote.currentWidth);
        return {
          x: resizeNote.originLeft + resizeNote.currentWidth / 2,
          y: resizeNote.originTop + h / 2,
        };
      }
      if (!dragNode) return fallback;
      if (kind === 'entity' && dragCascade.entityIds.has(id)) {
        return { x: fallback.x + dragCascade.dx, y: fallback.y + dragCascade.dy };
      }
      if (kind === 'relationship' && dragCascade.relationshipIds.has(id)) {
        return { x: fallback.x + dragCascade.dx, y: fallback.y + dragCascade.dy };
      }
      if (kind === 'attribute' && dragCascade.attributeIds.has(id)) {
        return { x: fallback.x + dragCascade.dx, y: fallback.y + dragCascade.dy };
      }
      if (kind === 'specialization' && dragCascade.specializationIds.has(id)) {
        return { x: fallback.x + dragCascade.dx, y: fallback.y + dragCascade.dy };
      }
      if (kind === 'note' && dragCascade.noteIds.has(id)) {
        return { x: fallback.x + dragCascade.dx, y: fallback.y + dragCascade.dy };
      }
      return fallback;
    };

    const resolveNoteWidth = (noteId: string, fallbackWidth: number): number =>
      resizeNote && resizeNote.noteId === noteId ? resizeNote.currentWidth : fallbackWidth;

    return buildDiagramScene(diagram, resolvePos, resolveNoteWidth, notation);
  }, [diagram, dragCascade, dragNode, notation, resizeNote]);

  const selectedKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of selectedItems) {
      set.add(selectionKey(item));
    }
    return set;
  }, [selectedItems]);

  const marqueePreviewKeySet = useMemo(() => {
    if (!marqueeState?.moved || connectMode) return null;
    const hits = findNodesInBox(scene, {
      minX: marqueeState.startWorld.x,
      minY: marqueeState.startWorld.y,
      maxX: marqueeState.currentWorld.x,
      maxY: marqueeState.currentWorld.y,
    });
    const set = new Set<string>(marqueeState.shiftKey ? selectedKeySet : undefined);
    for (const hit of hits) {
      set.add(selectionKey(hit));
    }
    return set;
  }, [connectMode, marqueeState, scene, selectedKeySet]);

  const visualSelectedKeySet = marqueePreviewKeySet ?? selectedKeySet;

  const requestEdit = (target: Selection) => {
    if (target.kind === 'specialization') {
      onEditNode?.(target);
      return;
    }
    onSelect(target);
    setInlineEdit({ kind: target.kind, id: target.id });
  };
  const requestEditRef = useRef(requestEdit);
  requestEditRef.current = requestEdit;

  const inlineRequestNonce = inlineEditRequest?.nonce;
  useEffect(() => {
    if (!inlineEditRequest) return;
    requestEditRef.current(inlineEditRequest.target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inlineRequestNonce]);

  const isEditingNode = (kind: InlineEditKind, id: string) =>
    inlineEdit !== null && inlineEdit.kind === kind && inlineEdit.id === id;

  const closeInlineEdit = (restoreFocus: boolean, target?: InlineEditTarget | null) => {
    setInlineEdit(null);
    if (!restoreFocus) return;
    window.requestAnimationFrame(() => {
      if (target && svgRef.current) {
        const nodeEl = svgRef.current.querySelector<SVGGElement>(
          `[data-node-key="${CSS.escape(`${target.kind}:${target.id}`)}"]`,
        );
        if (nodeEl) {
          nodeEl.focus({ preventScroll: true });
          return;
        }
      }
      svgRef.current?.focus({ preventScroll: true });
    });
  };

  const inlineEditInfo = (() => {
    if (!inlineEdit) return null;
    if (inlineEdit.kind === 'entity') {
      const item = [...scene.linkedAssociativeEntities, ...scene.standaloneEntities].find(
        (i) => i.entity.id === inlineEdit.id,
      );
      if (!item) return null;
      return {
        initial: item.entity.name,
        multiline: false,
        ariaLabel: `Editar nome da entidade ${item.entity.name}`,
        wx: item.pos.x,
        wy: item.isEncapsulated ? item.top + 16 : item.pos.y,
        ww: Math.max(item.width, 140),
        wh: 0,
        align: 'center' as const,
        maxLength: MAX_NAME_LENGTH,
      };
    }
    if (inlineEdit.kind === 'relationship') {
      const item = scene.relationships.find((i) => i.relationship.id === inlineEdit.id);
      if (!item) return null;
      return {
        initial: item.relationship.name,
        multiline: false,
        ariaLabel: `Editar nome do relacionamento ${item.relationship.name}`,
        wx: item.pos.x,
        wy: item.pos.y,
        ww: Math.max(item.width * 0.85, 120),
        wh: 0,
        align: 'center' as const,
        maxLength: MAX_NAME_LENGTH,
      };
    }
    if (inlineEdit.kind === 'attribute') {
      const item = scene.attributes.find((i) => i.attribute.id === inlineEdit.id);
      if (!item) return null;
      if (notation === 'chen') {
        return {
          initial: item.attribute.name,
          multiline: false,
          ariaLabel: `Editar nome do atributo ${item.attribute.name}`,
          wx: item.pos.x,
          wy: item.pos.y,
          ww: Math.max(item.ellipseRx * 2, 120),
          wh: 0,
          align: 'center' as const,
          maxLength: MAX_NAME_LENGTH,
        };
      }
      return {
        initial: item.attribute.name,
        multiline: false,
        ariaLabel: `Editar nome do atributo ${item.attribute.name}`,
        wx: item.textX,
        wy: item.textY - 4,
        ww: 150,
        wh: 0,
        align: item.labelOnLeft ? ('right' as const) : ('left' as const),
        maxLength: MAX_NAME_LENGTH,
      };
    }
    const item = scene.notes.find((i) => i.note.id === inlineEdit.id);
    if (!item) return null;
    return {
      initial: item.note.text,
      multiline: true,
      ariaLabel: 'Editar texto da nota (Ctrl+Enter confirma)',
      wx: item.left + 8,
      wy: item.top + 22,
      ww: item.width - 16,
      wh: Math.max(item.height - 30, 64),
      align: 'left' as const,
      maxLength: MAX_NOTES_LENGTH,
    };
  })();

  useEffect(() => {
    if (inlineEdit && !inlineEditInfo) setInlineEdit(null);
  }, [inlineEdit, inlineEditInfo]);

  const commitNoteWidth = (item: CanvasNoteSceneItem, nextWidth: number) => {
    const width = Math.round(Math.min(MAX_CANVAS_NOTE_WIDTH, Math.max(MIN_CANVAS_NOTE_WIDTH, nextWidth)));
    if (width === item.width) return;
    const h = computeCanvasNoteHeight(item.note.text, width);
    onResizeNote?.(item.note.id, width, { x: item.left + width / 2, y: item.top + h / 2 });
  };

  const handleResizeNotePointerDown = (event: PointerEvent<SVGGElement>, item: CanvasNoteSceneItem) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (event.pointerType === 'touch') {
      touchPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      svgRef.current?.setPointerCapture(event.pointerId);
      if (beginPinchIfReady()) return;
    }
    if (
      dragNodeRef.current ||
      resizeNoteRef.current ||
      panStateRef.current ||
      marqueeStateRef.current
    ) {
      return;
    }
    if (document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement) {
      document.activeElement.blur();
    }
    event.preventDefault();
    svgRef.current?.setPointerCapture(event.pointerId);
    const nextResize: ResizeNoteState = {
      pointerId: event.pointerId,
      noteId: item.note.id,
      startClientX: event.clientX,
      originWidth: item.width,
      originLeft: item.left,
      originTop: item.top,
      currentWidth: item.width,
    };
    resizeNoteRef.current = nextResize;
    setResizeNote(nextResize);
  };

  const handleResizeNoteKeyDown = (event: KeyboardEvent<SVGGElement>, item: CanvasNoteSceneItem) => {
    const step = event.shiftKey ? 10 : 20;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = item.width + step;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = item.width - step;
    else if (event.key === 'Home') next = MIN_CANVAS_NOTE_WIDTH;
    else if (event.key === 'End') next = MAX_CANVAS_NOTE_WIDTH;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    commitNoteWidth(item, next);
  };

  const startPan = (
    pointerId: number,
    clientX: number,
    clientY: number,
    clearSelectionOnTap = false,
  ) => {
    svgRef.current?.setPointerCapture(pointerId);
    const nextPan: PanState = {
      pointerId,
      startClientX: clientX,
      startClientY: clientY,
      lastClientX: clientX,
      lastClientY: clientY,
      moved: false,
      clearSelectionOnTap,
    };
    panStateRef.current = nextPan;
    setPanState(nextPan);
  };

  const beginPinchIfReady = () => {
    if (touchPointsRef.current.size < 2) return false;
    const pts = Array.from(touchPointsRef.current.values());
    const a = pts[0]!;
    const b = pts[1]!;
    pinchRef.current = {
      dist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
    resizeNoteRef.current = null;
    setDragNode(null);
    setResizeNote(null);
    setMarqueeState(null);
    setPanState(null);
    return true;
  };

  const handleSvgPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement) {
      document.activeElement.blur();
    }

    if (event.pointerType === 'touch') {
      touchPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      svgRef.current?.setPointerCapture(event.pointerId);
      if (beginPinchIfReady()) return;
    }

    if (
      dragNodeRef.current ||
      resizeNoteRef.current ||
      panStateRef.current ||
      marqueeStateRef.current
    ) {
      return;
    }

    if (event.button === 1) {
      event.preventDefault();
      event.stopPropagation();
      startPan(event.pointerId, event.clientX, event.clientY);
      return;
    }

    if (event.button !== 0) return;

    if (isPanArmed || (event.pointerType === 'touch' && !connectMode)) {
      event.preventDefault();
      startPan(event.pointerId, event.clientX, event.clientY, event.pointerType === 'touch');
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    const startWorld = screenToWorld(event.clientX, event.clientY);
    setMarqueeState({
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startWorld,
      currentWorld: startWorld,
      moved: false,
      shiftKey: event.shiftKey,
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

    if (event.pointerType === 'touch') {
      touchPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      svgRef.current?.setPointerCapture(event.pointerId);
      if (beginPinchIfReady()) return;
    }

    if (
      dragNodeRef.current ||
      resizeNoteRef.current ||
      panStateRef.current ||
      marqueeStateRef.current
    ) {
      return;
    }

    if (event.pointerType === 'mouse') {
      // Evita foco de teclado residual no <g> após clique de mouse para que Espaço+arraste funcione imediatamente
      event.preventDefault();
    }
    if (document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement) {
      document.activeElement.blur();
    }

    if (isPanArmed) {
      event.preventDefault();
      startPan(event.pointerId, event.clientX, event.clientY);
      return;
    }

    if (connectMode) {
      if (kind === 'entity' || kind === 'relationship') {
        onConnectClick(kind, id, event.shiftKey);
      } else {
        onCancelConnect();
      }
      return;
    }

    const clicked: Selection = { kind, id };
    if (event.shiftKey) {
      onToggleSelect(clicked);
      return;
    }

    const alreadySelected = selectedKeySet.has(selectionKey(clicked));
    const dragTargets = alreadySelected && selectedItems.length > 1 ? selectedItems : [clicked];
    if (!alreadySelected) {
      onSelect(clicked);
    }

    svgRef.current?.setPointerCapture(event.pointerId);
    setDragNode({
      pointerId: event.pointerId,
      anchorTarget: clicked,
      targets: dragTargets,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originPos,
      currentPos: originPos,
      moved: false,
      collapseToSingleOnClick: alreadySelected && selectedItems.length > 1,
    });
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'touch' && touchPointsRef.current.has(event.pointerId)) {
      touchPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPointsRef.current.size >= 2 && pinchRef.current) {
        const pts = Array.from(touchPointsRef.current.values());
        const a = pts[0]!;
        const b = pts[1]!;
        const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const prev = pinchRef.current;

        const panDx = midX - prev.midX;
        const panDy = midY - prev.midY;
        const appliedPan = Math.abs(panDx) > 0.5 || Math.abs(panDy) > 0.5;
        if (appliedPan) {
          onPanBy(panDx, panDy);
        }

        const ratio = dist / prev.dist;
        const zoomDelta = viewport.zoom * (ratio - 1);
        const appliedZoom = Math.abs(zoomDelta) > 0.008 && svgRef.current !== null;
        if (appliedZoom && svgRef.current) {
          const rect = svgRef.current.getBoundingClientRect();
          onZoomAt(zoomDelta, midX - rect.left, midY - rect.top);
        }

        pinchRef.current = {
          dist: appliedZoom ? dist : prev.dist,
          midX: appliedPan ? midX : prev.midX,
          midY: appliedPan ? midY : prev.midY,
        };
        return;
      }
    }

    if (resizeNote && event.pointerId === resizeNote.pointerId) {
      const rawWidth = resizeNote.originWidth + (event.clientX - resizeNote.startClientX) / viewport.zoom;
      const stepped = snapEnabled && !event.altKey ? Math.round(rawWidth / 10) * 10 : rawWidth;
      const nextWidth = Math.round(
        Math.min(MAX_CANVAS_NOTE_WIDTH, Math.max(MIN_CANVAS_NOTE_WIDTH, stepped)),
      );
      if (nextWidth !== resizeNote.currentWidth) {
        setResizeNote({ ...resizeNote, currentWidth: nextWidth });
      }
      return;
    }

    if (dragNode && event.pointerId === dragNode.pointerId) {
      const dist = Math.hypot(
        event.clientX - dragNode.startClientX,
        event.clientY - dragNode.startClientY,
      );
      const nextMoved = dragNode.moved || dist >= 4;
      if (!nextMoved) {
        return;
      }
      const dx = (event.clientX - dragNode.startClientX) / viewport.zoom;
      const dy = (event.clientY - dragNode.startClientY) / viewport.zoom;
      const rawNext: Position = {
        x: dragNode.originPos.x + dx,
        y: dragNode.originPos.y + dy,
      };
      const nextPos = snapEnabled ? snapPosition(rawNext) : rawNext;
      setDragNode({
        ...dragNode,
        currentPos: nextPos,
        moved: true,
      });
      return;
    }

    if (marqueeState && event.pointerId === marqueeState.pointerId) {
      const currentWorld = screenToWorld(event.clientX, event.clientY);
      const dist = Math.hypot(
        event.clientX - marqueeState.startClientX,
        event.clientY - marqueeState.startClientY,
      );
      setMarqueeState({
        ...marqueeState,
        currentWorld,
        moved: marqueeState.moved || dist >= 4,
      });
      return;
    }

    if (panState && event.pointerId === panState.pointerId) {
      const distFromStart = Math.hypot(
        event.clientX - panState.startClientX,
        event.clientY - panState.startClientY,
      );
      if (panState.clearSelectionOnTap && !panState.moved && distFromStart < 4) {
        return;
      }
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
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      if (touchPointsRef.current.size < 2) {
        pinchRef.current = null;
      }
    }

    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }

    if (resizeNote && event.pointerId === resizeNote.pointerId) {
      if (resizeNote.currentWidth !== resizeNote.originWidth) {
        const noteText = (diagram.canvasNotes ?? []).find((n) => n.id === resizeNote.noteId)?.text ?? '';
        const h = computeCanvasNoteHeight(noteText, resizeNote.currentWidth);
        onResizeNote?.(resizeNote.noteId, resizeNote.currentWidth, {
          x: resizeNote.originLeft + resizeNote.currentWidth / 2,
          y: resizeNote.originTop + h / 2,
        });
      }
      setResizeNote(null);
      return;
    }

    if (dragNode && event.pointerId === dragNode.pointerId) {
      const dx = dragNode.currentPos.x - dragNode.originPos.x;
      const dy = dragNode.currentPos.y - dragNode.originPos.y;
      if (dragNode.moved && (dx !== 0 || dy !== 0)) {
        onTranslateNodes(dragNode.targets, dx, dy);
      } else if (!dragNode.moved && dragNode.collapseToSingleOnClick) {
        onSelect(dragNode.anchorTarget);
      }
      setDragNode(null);
      return;
    }

    if (marqueeState && event.pointerId === marqueeState.pointerId) {
      if (!marqueeState.moved) {
        if (connectMode) {
          onCancelConnect();
        } else if (!marqueeState.shiftKey) {
          onSelect(null);
        }
      } else if (!connectMode) {
        const hits = findNodesInBox(scene, {
          minX: marqueeState.startWorld.x,
          minY: marqueeState.startWorld.y,
          maxX: marqueeState.currentWorld.x,
          maxY: marqueeState.currentWorld.y,
        });
        onSelectMany(hits, marqueeState.shiftKey);
      }
      setMarqueeState(null);
      return;
    }

    if (panState && event.pointerId === panState.pointerId) {
      if (!panState.moved && panState.clearSelectionOnTap) {
        onSelect(null);
      }
      setPanState(null);
    }
  };

  const handlePointerCancel = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      if (touchPointsRef.current.size < 2) {
        pinchRef.current = null;
      }
    }
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
    if (dragNode && event.pointerId === dragNode.pointerId) setDragNode(null);
    if (resizeNote && event.pointerId === resizeNote.pointerId) setResizeNote(null);
    if (marqueeState && event.pointerId === marqueeState.pointerId) setMarqueeState(null);
    if (panState && event.pointerId === panState.pointerId) setPanState(null);
  };

  const handleNodeKeyDown = (
    event: KeyboardEvent<SVGGElement>,
    kind: SelectionKind,
    id: string,
  ) => {
    if (event.key === 'F2' && !connectMode && !isPanArmed) {
      event.preventDefault();
      event.stopPropagation();
      requestEdit({ kind, id });
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (connectMode) {
        if (kind === 'entity' || kind === 'relationship') {
          onConnectClick(kind, id, event.shiftKey);
        } else {
          onCancelConnect();
        }
      } else if (event.shiftKey) {
        onToggleSelect({ kind, id });
      } else if (
        event.key === 'Enter' &&
        !isPanArmed &&
        selectedItems.length === 1 &&
        selectedKeySet.has(selectionKey({ kind, id }))
      ) {
        requestEdit({ kind, id });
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
      const focused: Selection = { kind, id };
      const targets =
        selectedKeySet.has(selectionKey(focused)) && selectedItems.length > 1
          ? selectedItems
          : [focused];
      onTranslateNodes(targets, dx, dy);
    }
  };

  const svgClassName = [
    styles.svg,
    panState ? styles.svgPanning : isPanArmed ? styles.svgPanArmed : '',
    connectMode && !isPanArmed ? styles.svgConnectMode : '',
  ]
    .filter(Boolean)
    .join(' ');

  const renderEntityBox = (item: EntitySceneItem) => {
    const { entity, displayName, pos, width, height, left, top, isEncapsulated } = item;
    const isSelected = visualSelectedKeySet.has(selectionKey({ kind: 'entity', id: entity.id }));
    const isConnectSource =
      connectMode && connectSource?.kind === 'entity' && connectSource.id === entity.id;

    return (
      <g
        key={entity.id}
        data-node-key={`entity:${entity.id}`}
        className={
          isPanArmed
            ? styles.svgPanArmed
            : connectMode
              ? `${styles.nodeGroup} ${styles.nodeGroupConnectable}`
              : styles.nodeGroup
        }
        role="button"
        tabIndex={0}
        aria-pressed={isSelected}
        aria-label={`Entidade ${entity.name}, tipo ${ENTITY_KIND_LABELS[entity.kind]}`}
        onPointerDown={(e) => handleNodePointerDown(e, 'entity', entity.id, pos)}
        onDoubleClick={(e) => {
          if (connectMode || isPanArmed) return;
          e.stopPropagation();
          requestEdit({ kind: 'entity', id: entity.id });
        }}
        onKeyDown={(e) => handleNodeKeyDown(e, 'entity', entity.id)}
      >
        {isSelected && (
          <rect
            x={left - 6}
            y={top - 6}
            width={width + 12}
            height={height + 12}
            rx={9}
            fill="none"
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
            fill="none"
            className={styles.connectSourceRing}
          />
        )}
        <rect
          x={left}
          y={top}
          width={width}
          height={height}
          rx={6}
          fill={isEncapsulated ? 'var(--node-fill-associative)' : 'var(--bg-surface)'}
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
          opacity={isEditingNode('entity', entity.id) ? 0 : 1}
          x={pos.x}
          y={isEncapsulated ? top + 16 : pos.y + 5}
          textAnchor="middle"
          fill="var(--text-primary)"
          fontFamily="var(--font-sans)"
          fontSize={isEncapsulated ? '12.5' : '15'}
          fontWeight="600"
        >
          {displayName}
        </text>
        {displayName !== entity.name && <title>{entity.name}</title>}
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

  const marqueeRect =
    marqueeState?.moved && !connectMode
      ? {
          x: Math.min(marqueeState.startWorld.x, marqueeState.currentWorld.x),
          y: Math.min(marqueeState.startWorld.y, marqueeState.currentWorld.y),
          width: Math.abs(marqueeState.currentWorld.x - marqueeState.startWorld.x),
          height: Math.abs(marqueeState.currentWorld.y - marqueeState.startWorld.y),
        }
      : null;

  return (
    <div ref={containerRef} className={`${styles.canvasWrapper} dot-grid-bg`}>
      <svg
        ref={svgRef}
        tabIndex={-1}
        data-nexoer-canvas="true"
        className={svgClassName}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
        onMouseDown={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        onAuxClick={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        role="region"
        aria-label={`Tela do diagrama ${diagram.name}`}
      >
        <defs>
          <pattern
            id="nexoer-dot-grid"
            width={GRID_SIZE}
            height={GRID_SIZE}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${viewport.panX - (GRID_SIZE / 2) * viewport.zoom}, ${viewport.panY - (GRID_SIZE / 2) * viewport.zoom}) scale(${viewport.zoom})`}
          >
            <circle cx={GRID_SIZE / 2} cy={GRID_SIZE / 2} r={1.25} fill="var(--dot-grid)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#nexoer-dot-grid)" pointerEvents="none" />
        <g transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${viewport.zoom})`}>
          {/* 0. Blocos de nota livres do canvas */}
          {scene.notes.map((noteItem) => {
            const { note, pos, width, height, left, top, lines } = noteItem;
            const isSelected = visualSelectedKeySet.has(selectionKey({ kind: 'note', id: note.id }));
            const fold = 14;
            const bodyPoints = `${left},${top} ${left + width - fold},${top} ${left + width},${top + fold} ${left + width},${top + height} ${left},${top + height}`;
            const foldPoints = `${left + width - fold},${top} ${left + width - fold},${top + fold} ${left + width},${top + fold}`;

            const fullNoteText = note.text.replace(/\s+/g, ' ').trim();
            const noteAriaText =
              fullNoteText.length > 300 ? `${fullNoteText.slice(0, 299)}…` : fullNoteText || 'Nota';

            return (
              <g
                key={note.id}
                data-node-key={`note:${note.id}`}
                className={
                  isPanArmed ? styles.svgPanArmed : connectMode ? undefined : styles.nodeGroup
                }
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Nota: ${noteAriaText}`}
                onPointerDown={(e) => handleNodePointerDown(e, 'note', note.id, pos)}
                onDoubleClick={(e) => {
                  if (connectMode || isPanArmed) return;
                  e.stopPropagation();
                  requestEdit({ kind: 'note', id: note.id });
                }}
                onKeyDown={(e) => handleNodeKeyDown(e, 'note', note.id)}
              >
                {isSelected && (
                  <rect
                    x={left - 6}
                    y={top - 6}
                    width={width + 12}
                    height={height + 12}
                    rx={6}
                    fill="none"
                    className={styles.selectionRing}
                  />
                )}
                <polygon
                  points={bodyPoints}
                  className={styles.noteBody}
                  fill="var(--node-fill-note)"
                  stroke="var(--node-stroke-note)"
                  strokeWidth={1.75}
                />
                <polyline
                  points={foldPoints}
                  fill="none"
                  stroke="var(--node-stroke-note)"
                  strokeWidth={1.5}
                />
                <text
                  x={left + 12}
                  y={top + 18}
                  fill="var(--node-tag-note)"
                  fontFamily="var(--font-mono)"
                  fontSize="10"
                  fontWeight="700"
                >
                  NOTA
                </text>
                {lines.map((lineText, idx) =>
                  lineText ? (
                    <text
                      key={idx}
                      opacity={isEditingNode('note', note.id) ? 0 : 1}
                      x={left + 12}
                      y={top + 36 + idx * CANVAS_NOTE_LINE_HEIGHT}
                      fill="var(--text-primary)"
                      fontFamily="var(--font-sans)"
                      fontSize="12.5"
                    >
                      {lineText}
                    </text>
                  ) : null,
                )}
              </g>
            );
          })}

          {/* 0b. Alça de redimensionamento horizontal da nota selecionada */}
          {scene.notes.map((noteItem) => {
            const { note, left, top, width, height } = noteItem;
            const canResize =
              selectedItems.length === 1 &&
              selectedKeySet.has(selectionKey({ kind: 'note', id: note.id })) &&
              !connectMode &&
              !isPanArmed &&
              inlineEdit === null;
            if (!canResize) return null;
            const hit = Math.max(24, 28 / viewport.zoom);
            const edgeX = left + width;
            return (
              <g
                key={`resize_${note.id}`}
                className={styles.noteResizeHandle}
                role="slider"
                tabIndex={0}
                aria-label="Largura da nota"
                aria-orientation="horizontal"
                aria-valuemin={MIN_CANVAS_NOTE_WIDTH}
                aria-valuemax={MAX_CANVAS_NOTE_WIDTH}
                aria-valuenow={width}
                aria-valuetext={`${width} pixels`}
                onPointerDown={(e) => handleResizeNotePointerDown(e, noteItem)}
                onKeyDown={(e) => handleResizeNoteKeyDown(e, noteItem)}
              >
                <rect x={edgeX - hit / 2} y={top} width={hit} height={height} fill="transparent" />
                <rect
                  x={edgeX - 3}
                  y={top + height / 2 - 14}
                  width={6}
                  height={28}
                  rx={3}
                  className={styles.noteResizeGrip}
                />
                {resizeNote && resizeNote.noteId === note.id && (
                  <text
                    x={edgeX}
                    y={top - 10}
                    textAnchor="end"
                    fill="var(--text-primary)"
                    fontFamily="var(--font-mono)"
                    fontSize="11"
                    fontWeight="600"
                  >
                    {width} px
                  </text>
                )}
              </g>
            );
          })}

          {/* 1. Especializações / Generalizações */}
          {scene.specializations.map((specItem) => {
            const {
              specialization: spec,
              parentName,
              pos: specPos,
              parentAnchor,
              parentLineEnd,
              topApex,
              normalX,
              normalY,
              trianglePoints,
              circleRadius,
              chenSymbol,
              constraintLabel,
              labelPos,
              childLines,
            } = specItem;
            const isSelected = visualSelectedKeySet.has(
              selectionKey({ kind: 'specialization', id: spec.id }),
            );

            return (
              <g
                key={spec.id}
                className={
                  isPanArmed ? styles.svgPanArmed : connectMode ? undefined : styles.nodeGroup
                }
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Especialização de ${parentName} (${spec.total ? 'total' : 'parcial'}, ${spec.disjoint ? 'exclusiva' : 'sobreposta'})`}
                onPointerDown={(e) =>
                  handleNodePointerDown(e, 'specialization', spec.id, spec.position)
                }
                onDoubleClick={(e) => {
                  if (connectMode || isPanArmed) return;
                  e.stopPropagation();
                  onEditNode?.({ kind: 'specialization', id: spec.id });
                }}
                onKeyDown={(e) => handleNodeKeyDown(e, 'specialization', spec.id)}
              >
                {spec.total ? (
                  <>
                    <line
                      x1={parentAnchor.x + normalX * SPEC_TOTAL_LINE_OFFSET}
                      y1={parentAnchor.y + normalY * SPEC_TOTAL_LINE_OFFSET}
                      x2={parentLineEnd.x + normalX * SPEC_TOTAL_LINE_OFFSET}
                      y2={parentLineEnd.y + normalY * SPEC_TOTAL_LINE_OFFSET}
                      stroke="var(--color-specialization)"
                      strokeWidth={SPEC_TOTAL_LINE_STROKE_WIDTH}
                    />
                    <line
                      x1={parentAnchor.x - normalX * SPEC_TOTAL_LINE_OFFSET}
                      y1={parentAnchor.y - normalY * SPEC_TOTAL_LINE_OFFSET}
                      x2={parentLineEnd.x - normalX * SPEC_TOTAL_LINE_OFFSET}
                      y2={parentLineEnd.y - normalY * SPEC_TOTAL_LINE_OFFSET}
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
                    cy={notation === 'chen' ? specPos.y : specPos.y + 4}
                    r={notation === 'chen' ? circleRadius + 6 : SPECIALIZATION_SIZE * 0.72}
                    className={styles.selectionRing}
                  />
                )}

                {notation === 'chen' ? (
                  <>
                    <circle
                      cx={specPos.x}
                      cy={specPos.y}
                      r={circleRadius}
                      fill="var(--node-fill-specialization)"
                      stroke="var(--color-specialization)"
                      strokeWidth={2.5}
                    />
                    <text
                      x={specPos.x}
                      y={specPos.y + 5}
                      textAnchor="middle"
                      fill="var(--text-primary)"
                      fontFamily="var(--font-mono)"
                      fontSize="14"
                      fontWeight="700"
                    >
                      {chenSymbol}
                    </text>
                  </>
                ) : (
                  <>
                    <polygon
                      points={trianglePoints}
                      fill="var(--node-fill-specialization)"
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
                  </>
                )}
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

          {/* 4. Atributos (elipses clássicas em Peter Chen ou pirulitos em escadinha L em Heuser) */}
          {notation === 'chen' ? (
            <>
              {/* Camada 4a: hastes abaixo das elipses opacas */}
              {scene.attributes.map((attrItem) => (
                <polyline
                  key={`stem:${attrItem.attribute.id}`}
                  points={attrItem.stemPoints}
                  fill="none"
                  stroke="var(--text-secondary)"
                  strokeWidth={1.75}
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              ))}
              {/* Camada 4b: elipses opacas interativas */}
              {scene.attributes.map((attrItem) => {
                const {
                  attribute: attr,
                  displayName,
                  pos: attrPos,
                  textX,
                  textY,
                  suffix,
                  ellipseRx,
                  ellipseRy,
                  partialKeyUnderline,
                } = attrItem;
                const isSelected = visualSelectedKeySet.has(
                  selectionKey({ kind: 'attribute', id: attr.id }),
                );
                const strokeColor =
                  attr.isIdentifier || attr.isPartialKey
                    ? 'var(--color-entity)'
                    : 'var(--text-secondary)';
                const dashArray = attr.isDerived ? '5 3' : undefined;

                return (
                  <g
                    key={attr.id}
                    data-node-key={`attribute:${attr.id}`}
                    className={
                      isPanArmed ? styles.svgPanArmed : connectMode ? undefined : styles.nodeGroup
                    }
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={buildAttributeAriaLabel(attr)}
                    onPointerDown={(e) =>
                      handleNodePointerDown(e, 'attribute', attr.id, attr.position)
                    }
                    onDoubleClick={(e) => {
                      if (connectMode || isPanArmed) return;
                      e.stopPropagation();
                      requestEdit({ kind: 'attribute', id: attr.id });
                    }}
                    onKeyDown={(e) => handleNodeKeyDown(e, 'attribute', attr.id)}
                  >
                    {displayName !== attr.name && <title>{attr.name}</title>}
                    <ellipse
                      cx={attrPos.x}
                      cy={attrPos.y}
                      rx={ellipseRx + 4}
                      ry={ellipseRy + 4}
                      fill="transparent"
                    />
                    {isSelected && (
                      <ellipse
                        cx={attrPos.x}
                        cy={attrPos.y}
                        rx={ellipseRx + 5}
                        ry={ellipseRy + 5}
                        className={styles.selectionRing}
                      />
                    )}
                    <ellipse
                      cx={attrPos.x}
                      cy={attrPos.y}
                      rx={ellipseRx}
                      ry={ellipseRy}
                      fill="var(--bg-surface)"
                      stroke={strokeColor}
                      strokeWidth={2}
                      strokeDasharray={dashArray}
                    />
                    {attr.isMultivalued && (
                      <ellipse
                        cx={attrPos.x}
                        cy={attrPos.y}
                        rx={Math.max(8, ellipseRx - 4)}
                        ry={Math.max(6, ellipseRy - 4)}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={1.5}
                        strokeDasharray={dashArray}
                      />
                    )}
                    <text
                      opacity={isEditingNode('attribute', attr.id) ? 0 : 1}
                      x={textX}
                      y={textY}
                      textAnchor="middle"
                      fill="var(--text-primary)"
                      fontFamily={attr.isIdentifier ? 'var(--font-mono)' : 'var(--font-sans)'}
                      fontSize="12"
                      fontWeight={attr.isIdentifier ? '600' : '400'}
                    >
                      {attr.isIdentifier ? (
                        <tspan textDecoration="underline">{displayName}</tspan>
                      ) : (
                        displayName
                      )}
                      {suffix && (
                        <tspan
                          fill="var(--text-secondary)"
                          fontFamily="var(--font-mono)"
                          fontSize="10.5"
                          textDecoration="none"
                        >
                          {suffix}
                        </tspan>
                      )}
                    </text>
                    {partialKeyUnderline && !isEditingNode('attribute', attr.id) && (
                      <line
                        x1={partialKeyUnderline.x1}
                        y1={partialKeyUnderline.y}
                        x2={partialKeyUnderline.x2}
                        y2={partialKeyUnderline.y}
                        stroke="var(--color-entity)"
                        strokeWidth={1.4}
                        strokeDasharray="4 3"
                      />
                    )}
                  </g>
                );
              })}
            </>
          ) : (
            scene.attributes.map((attrItem) => {
              const {
                attribute: attr,
                pos: attrPos,
                stemPoints,
                labelOnLeft,
                textX,
                textY,
                suffix,
              } = attrItem;
              const isSelected = visualSelectedKeySet.has(
                selectionKey({ kind: 'attribute', id: attr.id }),
              );
              const strokeColor = attr.isIdentifier
                ? 'var(--color-entity)'
                : 'var(--text-secondary)';

              return (
                <g
                  key={attr.id}
                  data-node-key={`attribute:${attr.id}`}
                  className={
                    isPanArmed ? styles.svgPanArmed : connectMode ? undefined : styles.nodeGroup
                  }
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={buildAttributeAriaLabel(attr)}
                  onPointerDown={(e) =>
                    handleNodePointerDown(e, 'attribute', attr.id, attr.position)
                  }
                  onDoubleClick={(e) => {
                    if (connectMode || isPanArmed) return;
                    e.stopPropagation();
                    requestEdit({ kind: 'attribute', id: attr.id });
                  }}
                  onKeyDown={(e) => handleNodeKeyDown(e, 'attribute', attr.id)}
                >
                  <polyline
                    points={stemPoints}
                    fill="none"
                    stroke="var(--text-secondary)"
                    strokeWidth={1.75}
                    strokeLinejoin="round"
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
                    opacity={isEditingNode('attribute', attr.id) ? 0 : 1}
                    x={textX}
                    y={textY}
                    textAnchor={labelOnLeft ? 'end' : 'start'}
                    fill="var(--text-primary)"
                    fontFamily={attr.isIdentifier ? 'var(--font-mono)' : 'var(--font-sans)'}
                    fontSize="13"
                    fontWeight={attr.isIdentifier ? '600' : '400'}
                    textDecoration={attr.isPartialKey ? 'underline' : undefined}
                  >
                    {attr.name}
                    {suffix && (
                      <tspan
                        fill="var(--text-secondary)"
                        fontFamily="var(--font-mono)"
                        fontSize="11"
                      >
                        {suffix}
                      </tspan>
                    )}
                  </text>
                </g>
              );
            })
          )}

          {/* 5. Relacionamentos (Losangos) */}
          {scene.relationships.map((relItem) => {
            const { relationship: rel, displayName, pos, width: relWidth, outerPoints, innerPoints } = relItem;
            const isSelected = visualSelectedKeySet.has(
              selectionKey({ kind: 'relationship', id: rel.id }),
            );
            const isConnectSource =
              connectMode &&
              connectSource?.kind === 'relationship' &&
              connectSource.id === rel.id;

            return (
              <g
                key={rel.id}
                data-node-key={`relationship:${rel.id}`}
                className={
                  isPanArmed
                    ? styles.svgPanArmed
                    : connectMode
                      ? `${styles.nodeGroup} ${styles.nodeGroupConnectable}`
                      : styles.nodeGroup
                }
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Relacionamento ${rel.name}${rel.identifying ? ', identificador' : ''}`}
                onPointerDown={(e) => handleNodePointerDown(e, 'relationship', rel.id, rel.position)}
                onDoubleClick={(e) => {
                  if (connectMode || isPanArmed) return;
                  e.stopPropagation();
                  requestEdit({ kind: 'relationship', id: rel.id });
                }}
                onKeyDown={(e) => handleNodeKeyDown(e, 'relationship', rel.id)}
              >
                {isSelected && (
                  <polygon
                    points={diamondPoints(
                      pos.x,
                      pos.y,
                      relWidth + 12,
                      RELATIONSHIP_HEIGHT + 10,
                    )}
                    fill="none"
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
                    fill="none"
                    className={styles.connectSourceRing}
                  />
                )}
                <polygon
                  points={outerPoints}
                  fill="var(--node-fill-relationship)"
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
                  opacity={isEditingNode('relationship', rel.id) ? 0 : 1}
                  x={pos.x}
                  y={pos.y + 5}
                  textAnchor="middle"
                  fill="var(--text-primary)"
                  fontFamily="var(--font-sans)"
                  fontSize="14"
                  fontWeight="600"
                >
                  {displayName}
                </text>
                {displayName !== rel.name && <title>{rel.name}</title>}
              </g>
            );
          })}

          {/* 6. Entidades independentes (Forte, Fraca ou Associativa ainda sem relacionamento) */}
          {scene.standaloneEntities.map((entityItem) => renderEntityBox(entityItem))}

          {/* 7. Badges de cardinalidade e papéis acima dos nós */}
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

          {/* 8. Retângulo de seleção por área (marquee) */}
          {marqueeRect && (
            <rect
              x={marqueeRect.x}
              y={marqueeRect.y}
              width={marqueeRect.width}
              height={marqueeRect.height}
              className={styles.marqueeBox}
              strokeWidth={1.5 / viewport.zoom}
              strokeDasharray={`${5 / viewport.zoom} ${3 / viewport.zoom}`}
            />
          )}
        </g>
      </svg>

      {inlineEdit && inlineEditInfo && (
        <InlineEditor
          key={`${inlineEdit.kind}:${inlineEdit.id}`}
          initial={inlineEditInfo.initial}
          multiline={inlineEditInfo.multiline}
          ariaLabel={inlineEditInfo.ariaLabel}
          screenX={viewport.panX + inlineEditInfo.wx * viewport.zoom}
          screenY={viewport.panY + inlineEditInfo.wy * viewport.zoom}
          width={Math.max(inlineEditInfo.ww * viewport.zoom, inlineEditInfo.multiline ? 140 : 120)}
          height={
            inlineEditInfo.multiline
              ? Math.max(inlineEditInfo.wh * viewport.zoom, 72)
              : 34
          }
          align={inlineEditInfo.align}
          maxLength={inlineEditInfo.maxLength}
          containerWidth={svgRef.current?.clientWidth ?? 800}
          containerHeight={svgRef.current?.clientHeight ?? 600}
          onCommit={(value, restoreFocus) => {
            const original = inlineEditInfo.initial;
            if (value.trim() !== original.trim()) {
              onCommitInlineEdit?.({ kind: inlineEdit.kind, id: inlineEdit.id }, value);
            }
            closeInlineEdit(restoreFocus, inlineEdit);
          }}
          onCancel={(restoreFocus) => closeInlineEdit(restoreFocus, inlineEdit)}
        />
      )}

      <div
        className={`${styles.hintOverlay} ${connectWarning ? styles.hintWarning : ''}`}
        aria-live="polite"
      >
        {connectWarning
          ? connectWarning
          : connectMode
            ? connectSource
              ? connectSource.kind === 'entity'
                ? 'Clique em outra entidade (losango automático), na mesma (autorrelacionamento) ou em um relacionamento · Ao concluir, volta ao seletor (Shift mantém ativo) · Esc para sair'
                : 'Clique em uma entidade para concluir a ligação · Ao concluir, volta ao seletor (Shift mantém ativo) · Esc para sair'
              : 'Modo conectar ativo: clique em Entidade → Entidade ou Entidade ↔ Relacionamento · Clique fora ou pressione Esc para sair'
            : panMode
              ? 'Modo mover tela: arraste com o botão esquerdo · Clique em Mover tela ou Esc para voltar ao seletor'
              : 'Duplo clique ou F2 edita o nome na tela · Arraste no fundo para selecionar área · Roda do mouse ajusta o zoom · Espaço ou botão do meio move a tela'}
      </div>
    </div>
  );
}
