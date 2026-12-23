import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canRedo,
  canUndo,
  createEmptyDiagram,
  createHistory,
  createId,
  getCanvasNotes,
  pushHistory,
  redoHistory,
  undoHistory,
  type ConceptualDiagram,
  type DiagramNotation,
  type HistoryState,
  type SceneBounds,
} from '../core/index.ts';
import { createStarterDiagram } from './sampleDiagram.ts';
import {
  AUTOSAVE_STORAGE_KEY,
  loadAutosavedDiagram,
  parseExternalAutosaveEvent,
  readStoredNotation,
  readStoredTheme,
  writeAutosavedDiagram,
  writeStoredNotation,
  writeStoredTheme,
  type ExternalAutosaveConflict,
} from './storage.ts';

export type ThemeMode = 'light' | 'dark' | 'academic';

export function getNextThemeMode(current: ThemeMode): ThemeMode {
  return current === 'light' ? 'dark' : current === 'dark' ? 'academic' : 'light';
}

export type SelectionKind = 'entity' | 'relationship' | 'attribute' | 'specialization' | 'note';

export interface Selection {
  readonly kind: SelectionKind;
  readonly id: string;
}

export interface Viewport {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'unavailable' | 'paused-conflict';

export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 2.5;
const DEFAULT_VIEWPORT: Viewport = { panX: 0, panY: 0, zoom: 1 };
const AUTOSAVE_DEBOUNCE_MS = 400;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/**
 * Verifica se o elemento apontado por `selection` ainda existe no diagrama atual.
 */
export function selectionExists(
  diagram: ConceptualDiagram,
  selection: Selection | null,
): boolean {
  if (!selection) return false;
  switch (selection.kind) {
    case 'entity':
      return diagram.entities.some((e) => e.id === selection.id);
    case 'relationship':
      return diagram.relationships.some((r) => r.id === selection.id);
    case 'attribute':
      return diagram.attributes.some((a) => a.id === selection.id);
    case 'specialization':
      return diagram.specializations.some((s) => s.id === selection.id);
    case 'note':
      return getCanvasNotes(diagram).some((n) => n.id === selection.id);
  }
}

export function selectionKey(selection: Selection): string {
  return `${selection.kind}:${selection.id}`;
}

export function dedupeSelections(items: readonly Selection[]): readonly Selection[] {
  if (items.length <= 1) return items;
  const seen = new Set<string>();
  const unique: Selection[] = [];
  for (const item of items) {
    const key = selectionKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  return unique;
}

export function filterValidSelections(
  diagram: ConceptualDiagram,
  items: readonly Selection[],
): readonly Selection[] {
  if (items.length === 0) return items;
  if (items.every((item) => selectionExists(diagram, item))) {
    return items;
  }
  return items.filter((item) => selectionExists(diagram, item));
}

/**
 * Aplica zoom mantendo fixo o ponto do mundo sob as coordenadas de tela `(anchorX, anchorY)`.
 */
export function zoomViewportAt(
  viewport: Viewport,
  delta: number,
  anchorX: number,
  anchorY: number,
): Viewport {
  const nextZoom = clampZoom(Number((viewport.zoom + delta).toFixed(3)));
  if (nextZoom === viewport.zoom) {
    return viewport;
  }

  const worldX = (anchorX - viewport.panX) / viewport.zoom;
  const worldY = (anchorY - viewport.panY) / viewport.zoom;

  return {
    panX: anchorX - worldX * nextZoom,
    panY: anchorY - worldY * nextZoom,
    zoom: nextZoom,
  };
}

const FIT_TO_SCREEN_MAX_ZOOM = 1.25;

/**
 * Calcula um `Viewport` que enquadra toda a área útil `bounds` dentro do
 * contêiner `(containerWidth × containerHeight)` com respiro `padding`.
 */
export function computeFitToScreenViewport(
  bounds: SceneBounds,
  containerWidth: number,
  containerHeight: number,
  padding = 48,
): Viewport {
  if (
    bounds.isEmpty ||
    !Number.isFinite(containerWidth) ||
    !Number.isFinite(containerHeight) ||
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    return DEFAULT_VIEWPORT;
  }

  const safePadding = Math.max(0, Number.isFinite(padding) ? padding : 48);
  const availWidth = Math.max(40, containerWidth - safePadding * 2);
  const availHeight = Math.max(40, containerHeight - safePadding * 2);
  const rawZoom = Math.min(availWidth / bounds.width, availHeight / bounds.height, FIT_TO_SCREEN_MAX_ZOOM);
  const zoom = clampZoom(Number(rawZoom.toFixed(3)));

  const centerWorldX = bounds.minX + bounds.width / 2;
  const centerWorldY = bounds.minY + bounds.height / 2;

  return {
    panX: Math.round(containerWidth / 2 - centerWorldX * zoom),
    panY: Math.round(containerHeight / 2 - centerWorldY * zoom),
    zoom,
  };
}

export interface AppSessionState {
  readonly diagram: ConceptualDiagram;
  readonly getLatestDiagram: () => ConceptualDiagram;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly dispatch: (updater: (current: ConceptualDiagram) => ConceptualDiagram) => void;
  readonly selection: Selection | null;
  readonly selectedItems: readonly Selection[];
  readonly setSelection: (next: Selection | null) => void;
  readonly setSelectedItems: (next: readonly Selection[], additive?: boolean) => void;
  readonly toggleSelectionItem: (item: Selection) => void;
  readonly selectAll: () => void;
  readonly clearSelection: () => void;
  readonly viewport: Viewport;
  readonly setViewport: (next: Viewport | ((prev: Viewport) => Viewport)) => void;
  readonly panBy: (dx: number, dy: number) => void;
  readonly zoomBy: (delta: number) => void;
  readonly zoomAt: (delta: number, anchorX: number, anchorY: number) => void;
  readonly resetViewport: () => void;
  readonly snapEnabled: boolean;
  readonly toggleSnap: () => void;
  readonly loadDiagram: (next: ConceptualDiagram) => void;
  readonly resetToEmptyDiagram: () => void;
  readonly theme: ThemeMode;
  readonly toggleTheme: () => void;
  readonly notation: DiagramNotation;
  readonly setNotation: (next: DiagramNotation) => void;
  readonly toggleNotation: () => void;
  readonly autosaveStatus: AutosaveStatus;
  readonly lastSavedAt: string | null;
  readonly storageWarning: string | null;
  readonly dismissStorageWarning: () => void;
  readonly externalConflict: ExternalAutosaveConflict | null;
  readonly acceptExternalConflict: () => void;
  readonly keepCurrentTabVersion: () => boolean;
}

function resolveInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const stored = readStoredTheme();
  if (stored) return stored;
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function resolveInitialNotation(): DiagramNotation {
  if (typeof window === 'undefined') return 'heuser';
  return readStoredNotation() ?? 'heuser';
}

interface InitialSessionBootstrap {
  readonly diagram: ConceptualDiagram;
  readonly autosaveStatus: AutosaveStatus;
  readonly lastSavedAt: string | null;
  readonly storageWarning: string | null;
}

function bootstrapInitialSession(initialNotation: DiagramNotation): InitialSessionBootstrap {
  const loaded = loadAutosavedDiagram();
  if (loaded.status === 'restored') {
    return {
      diagram: loaded.diagram,
      autosaveStatus: 'saved',
      lastSavedAt: loaded.savedAt,
      storageWarning: null,
    };
  }
  if (loaded.status === 'corrupt') {
    return {
      diagram: createStarterDiagram(initialNotation),
      autosaveStatus: 'idle',
      lastSavedAt: null,
      storageWarning: loaded.warning,
    };
  }
  if (loaded.status === 'unavailable') {
    return {
      diagram: createStarterDiagram(initialNotation),
      autosaveStatus: 'unavailable',
      lastSavedAt: null,
      storageWarning:
        'O armazenamento local do navegador está bloqueado. Suas alterações não serão salvas automaticamente — use "Salvar" para baixar o arquivo .nexoer.json.',
    };
  }
  return {
    diagram: createStarterDiagram(initialNotation),
    autosaveStatus: 'idle',
    lastSavedAt: null,
    storageWarning: null,
  };
}

/**
 * Estado principal da camada de aplicação com histórico undo/redo, auto-save resiliente, seleção segura e viewport.
 */
export function useAppSession(): AppSessionState {
  const [notation, setNotationState] = useState<DiagramNotation>(resolveInitialNotation);
  const notationRef = useRef<DiagramNotation>(notation);
  notationRef.current = notation;

  const [bootstrap] = useState<InitialSessionBootstrap>(() =>
    bootstrapInitialSession(notationRef.current),
  );
  const [history, setHistory] = useState<HistoryState<ConceptualDiagram>>(() =>
    createHistory(bootstrap.diagram),
  );
  const [selectedItems, setSelectedItemsState] = useState<readonly Selection[]>([]);
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [theme, setTheme] = useState<ThemeMode>(resolveInitialTheme);
  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>(bootstrap.autosaveStatus);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(bootstrap.lastSavedAt);
  const [storageWarning, setStorageWarning] = useState<string | null>(bootstrap.storageWarning);
  const [externalConflict, setExternalConflict] = useState<ExternalAutosaveConflict | null>(null);

  const tabIdRef = useRef<string>(createId('tab'));
  const historyRef = useRef<HistoryState<ConceptualDiagram>>(history);
  const hasDirtyChangeRef = useRef<boolean>(false);
  const pendingSaveRef = useRef<ConceptualDiagram | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const conflictPausedRef = useRef<boolean>(false);

  const effectiveSelectedItems = filterValidSelections(history.present, selectedItems);
  const effectiveSelection =
    effectiveSelectedItems.length === 1 ? effectiveSelectedItems[0]! : null;

  useEffect(() => {
    if (selectedItems.length !== effectiveSelectedItems.length) {
      setSelectedItemsState(effectiveSelectedItems);
    }
  }, [effectiveSelectedItems, selectedItems.length]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = (event: MediaQueryListEvent) => {
      if (readStoredTheme() !== null) return;
      setTheme(event.matches ? 'dark' : 'light');
    };
    mq.addEventListener?.('change', handleSystemThemeChange);
    return () => mq.removeEventListener?.('change', handleSystemThemeChange);
  }, []);

  const flushDiagramNow = useCallback((targetDiagram: ConceptualDiagram): boolean => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;

    const result = writeAutosavedDiagram(targetDiagram, tabIdRef.current);
    if (result.ok) {
      setAutosaveStatus('saved');
      setLastSavedAt(result.savedAt);
      return true;
    } else if (result.reason === 'quota') {
      setAutosaveStatus('unavailable');
      setStorageWarning(
        'O espaço local do navegador ficou cheio. Use "Salvar" para baixar o arquivo .nexoer.json com segurança.',
      );
      return false;
    } else {
      setAutosaveStatus('unavailable');
      return false;
    }
  }, []);

  useEffect(() => {
    if (!hasDirtyChangeRef.current || conflictPausedRef.current) {
      return;
    }

    pendingSaveRef.current = history.present;
    setAutosaveStatus('saving');

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      const toPersist = pendingSaveRef.current;
      if (toPersist && !conflictPausedRef.current) {
        flushDiagramNow(toPersist);
      }
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [flushDiagramNow, history.present]);

  useEffect(() => {
    const flushIfPending = () => {
      const pending = pendingSaveRef.current;
      if (pending && !conflictPausedRef.current) {
        flushDiagramNow(pending);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfPending();
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== AUTOSAVE_STORAGE_KEY) return;
      const incoming = parseExternalAutosaveEvent(event.newValue, tabIdRef.current);
      if (!incoming) return;

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingSaveRef.current = null;
      conflictPausedRef.current = true;
      setExternalConflict(incoming);
      setAutosaveStatus('paused-conflict');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushIfPending);
    window.addEventListener('storage', handleStorage);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushIfPending);
      window.removeEventListener('storage', handleStorage);
    };
  }, [flushDiagramNow]);

  const getLatestDiagram = useCallback(() => historyRef.current.present, []);

  const dispatch = useCallback((updater: (current: ConceptualDiagram) => ConceptualDiagram) => {
    const nextPresent = updater(historyRef.current.present);
    if (nextPresent === historyRef.current.present) {
      return;
    }
    hasDirtyChangeRef.current = true;
    const nextHistory = pushHistory(historyRef.current, nextPresent);
    historyRef.current = nextHistory;
    if (!conflictPausedRef.current) {
      pendingSaveRef.current = nextPresent;
    }
    setHistory(nextHistory);
  }, []);

  const undo = useCallback(() => {
    const nextHistory = undoHistory(historyRef.current);
    if (nextHistory === historyRef.current) {
      return;
    }
    hasDirtyChangeRef.current = true;
    historyRef.current = nextHistory;
    setHistory(nextHistory);
  }, []);

  const redo = useCallback(() => {
    const nextHistory = redoHistory(historyRef.current);
    if (nextHistory === historyRef.current) {
      return;
    }
    hasDirtyChangeRef.current = true;
    historyRef.current = nextHistory;
    setHistory(nextHistory);
  }, []);

  const setSelection = useCallback((next: Selection | null) => {
    setSelectedItemsState(next ? [next] : []);
  }, []);

  const setSelectedItems = useCallback(
    (next: readonly Selection[], additive = false) => {
      setSelectedItemsState((prev) =>
        dedupeSelections(additive ? [...prev, ...next] : next),
      );
    },
    [],
  );

  const toggleSelectionItem = useCallback((item: Selection) => {
    const key = selectionKey(item);
    setSelectedItemsState((prev) => {
      const exists = prev.some((entry) => selectionKey(entry) === key);
      if (exists) {
        return prev.filter((entry) => selectionKey(entry) !== key);
      }
      return [...prev, item];
    });
  }, []);

  const selectAll = useCallback(() => {
    const current = historyRef.current.present;
    const all: Selection[] = [
      ...current.entities.map((e): Selection => ({ kind: 'entity', id: e.id })),
      ...current.relationships.map((r): Selection => ({ kind: 'relationship', id: r.id })),
      ...current.attributes.map((a): Selection => ({ kind: 'attribute', id: a.id })),
      ...current.specializations.map((s): Selection => ({ kind: 'specialization', id: s.id })),
      ...getCanvasNotes(current).map((n): Selection => ({ kind: 'note', id: n.id })),
    ];
    setSelectedItemsState(all);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedItemsState([]);
  }, []);

  const panBy = useCallback((dx: number, dy: number) => {
    setViewport((prev) => ({
      ...prev,
      panX: prev.panX + dx,
      panY: prev.panY + dy,
    }));
  }, []);

  const zoomBy = useCallback((delta: number) => {
    setViewport((prev) => ({
      ...prev,
      zoom: clampZoom(Number((prev.zoom + delta).toFixed(2))),
    }));
  }, []);

  const zoomAt = useCallback((delta: number, anchorX: number, anchorY: number) => {
    setViewport((prev) => zoomViewportAt(prev, delta, anchorX, anchorY));
  }, []);

  const resetViewport = useCallback(() => {
    setViewport(DEFAULT_VIEWPORT);
  }, []);

  const toggleSnap = useCallback(() => {
    setSnapEnabled((prev) => !prev);
  }, []);

  const loadDiagram = useCallback((nextDiagram: ConceptualDiagram) => {
    conflictPausedRef.current = false;
    setExternalConflict(null);
    hasDirtyChangeRef.current = true;
    const nextHistory = pushHistory(historyRef.current, nextDiagram);
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    setSelectedItemsState([]);
    setViewport(DEFAULT_VIEWPORT);
  }, []);

  const resetToEmptyDiagram = useCallback(() => {
    conflictPausedRef.current = false;
    setExternalConflict(null);
    hasDirtyChangeRef.current = true;
    const nextHistory = pushHistory(historyRef.current, createEmptyDiagram());
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    setSelectedItemsState([]);
    setViewport(DEFAULT_VIEWPORT);
  }, []);

  const toggleTheme = useCallback(() => {
    const next = getNextThemeMode(themeRef.current);
    themeRef.current = next;
    writeStoredTheme(next);
    setTheme(next);
  }, []);

  const setNotation = useCallback((next: DiagramNotation) => {
    if (next === notationRef.current) return;
    notationRef.current = next;
    writeStoredNotation(next);
    setNotationState(next);
  }, []);

  const toggleNotation = useCallback(() => {
    const next: DiagramNotation = notationRef.current === 'heuser' ? 'chen' : 'heuser';
    notationRef.current = next;
    writeStoredNotation(next);
    setNotationState(next);
  }, []);

  const dismissStorageWarning = useCallback(() => {
    setStorageWarning(null);
  }, []);

  const acceptExternalConflict = useCallback(() => {
    if (!externalConflict) return;
    conflictPausedRef.current = false;
    hasDirtyChangeRef.current = false;
    const incoming = externalConflict.diagram;
    const savedAt = externalConflict.savedAt;
    const nextHistory = pushHistory(historyRef.current, incoming);
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    setSelectedItemsState([]);
    setExternalConflict(null);
    setAutosaveStatus('saved');
    setLastSavedAt(savedAt);
  }, [externalConflict]);

  const keepCurrentTabVersion = useCallback((): boolean => {
    conflictPausedRef.current = false;
    hasDirtyChangeRef.current = true;
    setExternalConflict(null);
    return flushDiagramNow(historyRef.current.present);
  }, [flushDiagramNow]);

  return {
    diagram: history.present,
    getLatestDiagram,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
    undo,
    redo,
    dispatch,
    selection: effectiveSelection,
    selectedItems: effectiveSelectedItems,
    setSelection,
    setSelectedItems,
    toggleSelectionItem,
    selectAll,
    clearSelection,
    viewport,
    setViewport,
    panBy,
    zoomBy,
    zoomAt,
    resetViewport,
    snapEnabled,
    toggleSnap,
    loadDiagram,
    resetToEmptyDiagram,
    theme,
    toggleTheme,
    notation,
    setNotation,
    toggleNotation,
    autosaveStatus,
    lastSavedAt,
    storageWarning,
    dismissStorageWarning,
    externalConflict,
    acceptExternalConflict,
    keepCurrentTabVersion,
  };
}
