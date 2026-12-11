import { useCallback, useEffect, useState } from 'react';
import {
  canRedo,
  canUndo,
  createEmptyDiagram,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type ConceptualDiagram,
  type HistoryState,
} from '../core/index.ts';
import { createStarterDiagram } from './sampleDiagram.ts';

export type ThemeMode = 'light' | 'dark';

export type SelectionKind = 'entity' | 'relationship' | 'attribute' | 'specialization';

export interface Selection {
  readonly kind: SelectionKind;
  readonly id: string;
}

export interface Viewport {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 2.5;
const DEFAULT_VIEWPORT: Viewport = { panX: 0, panY: 0, zoom: 1 };

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export interface AppSessionState {
  readonly diagram: ConceptualDiagram;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly dispatch: (updater: (current: ConceptualDiagram) => ConceptualDiagram) => void;
  readonly selection: Selection | null;
  readonly setSelection: (next: Selection | null) => void;
  readonly clearSelection: () => void;
  readonly viewport: Viewport;
  readonly setViewport: (next: Viewport | ((prev: Viewport) => Viewport)) => void;
  readonly panBy: (dx: number, dy: number) => void;
  readonly zoomBy: (delta: number) => void;
  readonly resetViewport: () => void;
  readonly snapEnabled: boolean;
  readonly toggleSnap: () => void;
  readonly loadDiagram: (next: ConceptualDiagram) => void;
  readonly resetToEmptyDiagram: () => void;
  readonly theme: ThemeMode;
  readonly toggleTheme: () => void;
}

function resolveInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem('nexoer:theme');
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Estado principal da camada de aplicação com histórico undo/redo, seleção e viewport do canvas.
 */
export function useAppSession(): AppSessionState {
  const [history, setHistory] = useState<HistoryState<ConceptualDiagram>>(() =>
    createHistory(createStarterDiagram()),
  );
  const [selection, setSelection] = useState<Selection | null>(null);
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [theme, setTheme] = useState<ThemeMode>(resolveInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('nexoer:theme', theme);
  }, [theme]);

  const dispatch = useCallback((updater: (current: ConceptualDiagram) => ConceptualDiagram) => {
    setHistory((prev) => {
      const next = updater(prev.present);
      return pushHistory(prev, next);
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => undoHistory(prev));
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => redoHistory(prev));
  }, []);

  const clearSelection = useCallback(() => {
    setSelection(null);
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

  const resetViewport = useCallback(() => {
    setViewport(DEFAULT_VIEWPORT);
  }, []);

  const toggleSnap = useCallback(() => {
    setSnapEnabled((prev) => !prev);
  }, []);

  const loadDiagram = useCallback((next: ConceptualDiagram) => {
    setHistory(createHistory(next));
    setSelection(null);
    setViewport(DEFAULT_VIEWPORT);
  }, []);

  const resetToEmptyDiagram = useCallback(() => {
    setHistory(createHistory(createEmptyDiagram()));
    setSelection(null);
    setViewport(DEFAULT_VIEWPORT);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  return {
    diagram: history.present,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
    undo,
    redo,
    dispatch,
    selection,
    setSelection,
    clearSelection,
    viewport,
    setViewport,
    panBy,
    zoomBy,
    resetViewport,
    snapEnabled,
    toggleSnap,
    loadDiagram,
    resetToEmptyDiagram,
    theme,
    toggleTheme,
  };
}
