import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canRedo,
  canUndo,
  createEmptyDiagram,
  createId,
  getCanvasNotes,
  pushHistory,
  redoHistory,
  undoHistory,
  type ConceptualDiagram,
  type DiagramNotation,
  type SceneBounds,
} from '../core/index.ts';
import { createStarterDiagram } from './sampleDiagram.ts';
import {
  WORKSPACE_STORAGE_KEY,
  loadAutosavedWorkspace,
  parseExternalWorkspaceEvent,
  readStoredNotation,
  readStoredTheme,
  removeLegacyAutosave,
  writeAutosavedWorkspace,
  writeStoredActiveTabId,
  writeStoredNotation,
  writeStoredTheme,
  type ExternalWorkspaceConflict,
} from './storage.ts';
import {
  DEFAULT_VIEWPORT,
  MAX_WORKSPACE_TABS,
  closeWorkspaceTab,
  createBlankTabInWorkspace,
  createConceptualTab,
  createWorkspace,
  getActiveTab,
  openDiagramInWorkspace,
  restoreClosedTabInWorkspace,
  selectWorkspaceTab,
  toPersistedWorkspaceTabs,
  updateActiveTab,
  type ClosedTabSnapshot,
  type DocumentTabKind,
  type Selection,
  type SelectionKind,
  type Viewport,
  type WorkspaceState,
  type WorkspaceTab,
} from './workspace.ts';

export type { DocumentTabKind, Selection, SelectionKind, Viewport, WorkspaceTab };
export { MAX_WORKSPACE_TABS };

export type ThemeMode = 'light' | 'dark' | 'academic';

export function getNextThemeMode(current: ThemeMode): ThemeMode {
  return current === 'light' ? 'dark' : current === 'dark' ? 'academic' : 'light';
}

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'unavailable' | 'paused-conflict';

export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 2.5;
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

export type OpenInTabOutcome =
  | { readonly ok: true; readonly tabId: string; readonly reusedActiveTab: boolean }
  | { readonly ok: false; readonly reason: 'limit' };

export type CreateNewTabOutcome =
  | { readonly ok: true; readonly tabId: string }
  | { readonly ok: false; readonly reason: 'limit' };

export interface CloseTabOutcome {
  readonly closedName: string;
  readonly createdFallbackTab: boolean;
}

export interface AppSessionState {
  readonly tabs: readonly WorkspaceTab[];
  readonly activeTabId: string;
  readonly maxTabs: number;
  readonly selectTab: (tabId: string) => void;
  readonly createNewTab: (kind?: DocumentTabKind) => CreateNewTabOutcome;
  readonly openDiagramInTab: (
    next: ConceptualDiagram,
    options?: { readonly notation?: DiagramNotation; readonly reuseIfPristineEmpty?: boolean },
  ) => OpenInTabOutcome;
  readonly closeTab: (tabId: string) => CloseTabOutcome | null;
  readonly restoreLastClosedTab: () => boolean;
  readonly canRestoreClosedTab: boolean;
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
  readonly externalConflict: ExternalWorkspaceConflict | null;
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
  readonly workspace: WorkspaceState;
  readonly autosaveStatus: AutosaveStatus;
  readonly lastSavedAt: string | null;
  readonly storageWarning: string | null;
  readonly migratedFromV1: boolean;
}

function bootstrapInitialSession(initialNotation: DiagramNotation): InitialSessionBootstrap {
  const loaded = loadAutosavedWorkspace(initialNotation);
  if (loaded.status === 'restored') {
    const restoredTabs = loaded.tabs.map((entry) =>
      createConceptualTab(entry.diagram, entry.notation, { id: entry.id }),
    );
    return {
      workspace: createWorkspace(restoredTabs, loaded.activeTabId),
      autosaveStatus: 'saved',
      lastSavedAt: loaded.savedAt,
      storageWarning: null,
      migratedFromV1: loaded.migratedFromV1,
    };
  }
  if (loaded.status === 'corrupt') {
    return {
      workspace: createWorkspace([
        createConceptualTab(createStarterDiagram(initialNotation), initialNotation),
      ]),
      autosaveStatus: 'idle',
      lastSavedAt: null,
      storageWarning: loaded.warning,
      migratedFromV1: false,
    };
  }
  if (loaded.status === 'unavailable') {
    return {
      workspace: createWorkspace([
        createConceptualTab(createStarterDiagram(initialNotation), initialNotation),
      ]),
      autosaveStatus: 'unavailable',
      lastSavedAt: null,
      storageWarning:
        'O armazenamento local do navegador está bloqueado. Suas alterações não serão salvas automaticamente — use "Salvar" para baixar o arquivo .nexoer.json.',
      migratedFromV1: false,
    };
  }
  return {
    workspace: createWorkspace([
      createConceptualTab(createStarterDiagram(initialNotation), initialNotation),
    ]),
    autosaveStatus: 'idle',
    lastSavedAt: null,
    storageWarning: null,
    migratedFromV1: false,
  };
}

/**
 * Estado principal da camada de aplicação com múltiplas abas isoladas (histórico, notação,
 * seleção e viewport por aba) e auto-save resiliente em `localStorage`.
 */
export function useAppSession(): AppSessionState {
  const defaultNotationRef = useRef<DiagramNotation>(resolveInitialNotation());

  const [bootstrap] = useState<InitialSessionBootstrap>(() =>
    bootstrapInitialSession(defaultNotationRef.current),
  );
  const [workspace, setWorkspace] = useState<WorkspaceState>(bootstrap.workspace);
  const [persistRevision, setPersistRevision] = useState<number>(bootstrap.migratedFromV1 ? 1 : 0);
  const [lastClosedTab, setLastClosedTab] = useState<ClosedTabSnapshot | null>(null);

  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [theme, setTheme] = useState<ThemeMode>(resolveInitialTheme);
  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>(bootstrap.autosaveStatus);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(bootstrap.lastSavedAt);
  const [storageWarning, setStorageWarning] = useState<string | null>(bootstrap.storageWarning);
  const [externalConflict, setExternalConflict] = useState<ExternalWorkspaceConflict | null>(null);

  const windowIdRef = useRef<string>(createId('win'));
  const workspaceRef = useRef<WorkspaceState>(workspace);
  workspaceRef.current = workspace;
  const lastClosedTabRef = useRef<ClosedTabSnapshot | null>(lastClosedTab);
  lastClosedTabRef.current = lastClosedTab;

  const hasDirtyChangeRef = useRef<boolean>(bootstrap.migratedFromV1);
  const migratedFromV1Ref = useRef<boolean>(bootstrap.migratedFromV1);
  const pendingSaveRef = useRef<WorkspaceState | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const conflictPausedRef = useRef<boolean>(false);

  const activeTab = getActiveTab(workspace);
  const activeDiagram = activeTab.history.present;
  const effectiveSelectedItems = filterValidSelections(activeDiagram, activeTab.selectedItems);
  const effectiveSelection =
    effectiveSelectedItems.length === 1 ? effectiveSelectedItems[0]! : null;

  const commitWorkspace = useCallback((next: WorkspaceState, shouldPersist: boolean) => {
    workspaceRef.current = next;
    setWorkspace(next);
    if (shouldPersist) {
      hasDirtyChangeRef.current = true;
      if (!conflictPausedRef.current) {
        pendingSaveRef.current = next;
      }
      setPersistRevision((rev) => rev + 1);
    }
  }, []);

  useEffect(() => {
    if (activeTab.selectedItems.length !== effectiveSelectedItems.length) {
      const cleaned = updateActiveTab(workspaceRef.current, (tab) => {
        const valid = filterValidSelections(tab.history.present, tab.selectedItems);
        return valid.length === tab.selectedItems.length ? tab : { ...tab, selectedItems: valid };
      });
      if (cleaned !== workspaceRef.current) {
        workspaceRef.current = cleaned;
        setWorkspace(cleaned);
      }
    }
  }, [activeTab.selectedItems.length, effectiveSelectedItems.length]);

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

  const flushWorkspaceNow = useCallback((targetWorkspace: WorkspaceState): boolean => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;

    const result = writeAutosavedWorkspace(
      toPersistedWorkspaceTabs(targetWorkspace),
      targetWorkspace.activeTabId,
      windowIdRef.current,
    );
    if (result.ok) {
      writeStoredActiveTabId(targetWorkspace.activeTabId);
      if (migratedFromV1Ref.current) {
        migratedFromV1Ref.current = false;
        removeLegacyAutosave();
      }
      setAutosaveStatus('saved');
      setLastSavedAt(result.savedAt);
      return true;
    } else if (result.reason === 'quota') {
      setAutosaveStatus('unavailable');
      setStorageWarning(
        'O espaço local do navegador ficou cheio. Feche abas não usadas (ou exercícios pesados com gabarito embutido) e use "Salvar" para baixar o arquivo .nexoer.json com segurança.',
      );
      return false;
    } else {
      setAutosaveStatus('unavailable');
      return false;
    }
  }, []);

  useEffect(() => {
    if (!hasDirtyChangeRef.current || conflictPausedRef.current || persistRevision === 0) {
      return;
    }

    pendingSaveRef.current = workspaceRef.current;
    setAutosaveStatus('saving');

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      const toPersist = pendingSaveRef.current;
      if (toPersist && !conflictPausedRef.current) {
        flushWorkspaceNow(toPersist);
      }
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [flushWorkspaceNow, persistRevision]);

  useEffect(() => {
    const flushIfPending = () => {
      const pending = pendingSaveRef.current;
      if (pending && !conflictPausedRef.current) {
        flushWorkspaceNow(pending);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfPending();
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== WORKSPACE_STORAGE_KEY) return;
      const incoming = parseExternalWorkspaceEvent(event.newValue, windowIdRef.current);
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
  }, [flushWorkspaceNow]);

  const getLatestDiagram = useCallback(
    () => getActiveTab(workspaceRef.current).history.present,
    [],
  );

  const selectTab = useCallback(
    (tabId: string) => {
      const next = selectWorkspaceTab(workspaceRef.current, tabId);
      if (next === workspaceRef.current) return;
      if (!conflictPausedRef.current) {
        writeStoredActiveTabId(tabId);
      }
      commitWorkspace(next, false);
    },
    [commitWorkspace],
  );

  const createNewTab = useCallback(
    (kind: DocumentTabKind = 'conceptual'): CreateNewTabOutcome => {
      const result = createBlankTabInWorkspace(
        workspaceRef.current,
        defaultNotationRef.current,
        kind,
      );
      if (!result.ok) {
        return result;
      }
      commitWorkspace(result.workspace, true);
      return { ok: true, tabId: result.tabId };
    },
    [commitWorkspace],
  );

  const openDiagramInTab = useCallback(
    (
      nextDiagram: ConceptualDiagram,
      options?: { readonly notation?: DiagramNotation; readonly reuseIfPristineEmpty?: boolean },
    ): OpenInTabOutcome => {
      const notation = options?.notation ?? defaultNotationRef.current;
      const result = openDiagramInWorkspace(workspaceRef.current, nextDiagram, notation, {
        reuseIfPristineEmpty: options?.reuseIfPristineEmpty,
      });
      if (!result.ok) {
        return result;
      }
      commitWorkspace(result.workspace, true);
      return {
        ok: true,
        tabId: result.tabId,
        reusedActiveTab: result.reusedActiveTab,
      };
    },
    [commitWorkspace],
  );

  const closeTab = useCallback(
    (tabId: string): CloseTabOutcome | null => {
      const result = closeWorkspaceTab(
        workspaceRef.current,
        tabId,
        defaultNotationRef.current,
      );
      if (!result) return null;

      lastClosedTabRef.current = result.snapshot;
      setLastClosedTab(result.snapshot);
      commitWorkspace(result.workspace, true);
      return {
        closedName: result.snapshot.tab.history.present.name,
        createdFallbackTab: result.snapshot.createdFallbackTab,
      };
    },
    [commitWorkspace],
  );

  const restoreLastClosedTab = useCallback((): boolean => {
    const snapshot = lastClosedTabRef.current;
    if (!snapshot) return false;
    const restored = restoreClosedTabInWorkspace(workspaceRef.current, snapshot);
    if (!restored.ok) return false;

    lastClosedTabRef.current = null;
    setLastClosedTab(null);
    commitWorkspace(restored.workspace, true);
    return true;
  }, [commitWorkspace]);

  const dispatch = useCallback(
    (updater: (current: ConceptualDiagram) => ConceptualDiagram) => {
      const currentTab = getActiveTab(workspaceRef.current);
      const nextPresent = updater(currentTab.history.present);
      if (nextPresent === currentTab.history.present) {
        return;
      }
      const nextHistory = pushHistory(currentTab.history, nextPresent);
      const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
        ...tab,
        history: nextHistory,
      }));
      commitWorkspace(nextWorkspace, true);
    },
    [commitWorkspace],
  );

  const undo = useCallback(() => {
    const currentTab = getActiveTab(workspaceRef.current);
    const nextHistory = undoHistory(currentTab.history);
    if (nextHistory === currentTab.history) {
      return;
    }
    const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
      ...tab,
      history: nextHistory,
    }));
    commitWorkspace(nextWorkspace, true);
  }, [commitWorkspace]);

  const redo = useCallback(() => {
    const currentTab = getActiveTab(workspaceRef.current);
    const nextHistory = redoHistory(currentTab.history);
    if (nextHistory === currentTab.history) {
      return;
    }
    const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
      ...tab,
      history: nextHistory,
    }));
    commitWorkspace(nextWorkspace, true);
  }, [commitWorkspace]);

  const setSelection = useCallback(
    (next: Selection | null) => {
      const nextItems = next ? [next] : [];
      const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
        ...tab,
        selectedItems: nextItems,
      }));
      commitWorkspace(nextWorkspace, false);
    },
    [commitWorkspace],
  );

  const setSelectedItems = useCallback(
    (next: readonly Selection[], additive = false) => {
      const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
        ...tab,
        selectedItems: dedupeSelections(additive ? [...tab.selectedItems, ...next] : next),
      }));
      commitWorkspace(nextWorkspace, false);
    },
    [commitWorkspace],
  );

  const toggleSelectionItem = useCallback(
    (item: Selection) => {
      const key = selectionKey(item);
      const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => {
        const exists = tab.selectedItems.some((entry) => selectionKey(entry) === key);
        const nextItems = exists
          ? tab.selectedItems.filter((entry) => selectionKey(entry) !== key)
          : [...tab.selectedItems, item];
        return {
          ...tab,
          selectedItems: nextItems,
        };
      });
      commitWorkspace(nextWorkspace, false);
    },
    [commitWorkspace],
  );

  const selectAll = useCallback(() => {
    const current = getActiveTab(workspaceRef.current).history.present;
    const all: Selection[] = [
      ...current.entities.map((e): Selection => ({ kind: 'entity', id: e.id })),
      ...current.relationships.map((r): Selection => ({ kind: 'relationship', id: r.id })),
      ...current.attributes.map((a): Selection => ({ kind: 'attribute', id: a.id })),
      ...current.specializations.map((s): Selection => ({ kind: 'specialization', id: s.id })),
      ...getCanvasNotes(current).map((n): Selection => ({ kind: 'note', id: n.id })),
    ];
    const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
      ...tab,
      selectedItems: all,
    }));
    commitWorkspace(nextWorkspace, false);
  }, [commitWorkspace]);

  const clearSelection = useCallback(() => {
    const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) =>
      tab.selectedItems.length === 0 ? tab : { ...tab, selectedItems: [] },
    );
    commitWorkspace(nextWorkspace, false);
  }, [commitWorkspace]);

  const setViewport = useCallback(
    (next: Viewport | ((prev: Viewport) => Viewport)) => {
      const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => {
        const resolved = typeof next === 'function' ? next(tab.viewport) : next;
        if (
          resolved.panX === tab.viewport.panX &&
          resolved.panY === tab.viewport.panY &&
          resolved.zoom === tab.viewport.zoom
        ) {
          return tab;
        }
        return { ...tab, viewport: resolved };
      });
      if (nextWorkspace !== workspaceRef.current) {
        commitWorkspace(nextWorkspace, false);
      }
    },
    [commitWorkspace],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      setViewport((prev) => ({
        ...prev,
        panX: prev.panX + dx,
        panY: prev.panY + dy,
      }));
    },
    [setViewport],
  );

  const zoomBy = useCallback(
    (delta: number) => {
      setViewport((prev) => ({
        ...prev,
        zoom: clampZoom(Number((prev.zoom + delta).toFixed(2))),
      }));
    },
    [setViewport],
  );

  const zoomAt = useCallback(
    (delta: number, anchorX: number, anchorY: number) => {
      setViewport((prev) => zoomViewportAt(prev, delta, anchorX, anchorY));
    },
    [setViewport],
  );

  const resetViewport = useCallback(() => {
    setViewport(DEFAULT_VIEWPORT);
  }, [setViewport]);

  const toggleSnap = useCallback(() => {
    setSnapEnabled((prev) => !prev);
  }, []);

  const loadDiagram = useCallback(
    (nextDiagram: ConceptualDiagram) => {
      const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
        ...tab,
        history: pushHistory(tab.history, nextDiagram),
        selectedItems: [],
        viewport: DEFAULT_VIEWPORT,
      }));
      commitWorkspace(nextWorkspace, true);
    },
    [commitWorkspace],
  );

  const resetToEmptyDiagram = useCallback(() => {
    const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
      ...tab,
      history: pushHistory(tab.history, createEmptyDiagram()),
      selectedItems: [],
      viewport: DEFAULT_VIEWPORT,
    }));
    commitWorkspace(nextWorkspace, true);
  }, [commitWorkspace]);

  const toggleTheme = useCallback(() => {
    const next = getNextThemeMode(themeRef.current);
    themeRef.current = next;
    writeStoredTheme(next);
    setTheme(next);
  }, []);

  const setNotation = useCallback(
    (next: DiagramNotation) => {
      const currentTab = getActiveTab(workspaceRef.current);
      if (next === currentTab.notation) return;
      defaultNotationRef.current = next;
      writeStoredNotation(next);
      const nextWorkspace = updateActiveTab(workspaceRef.current, (tab) => ({
        ...tab,
        notation: next,
      }));
      commitWorkspace(nextWorkspace, true);
    },
    [commitWorkspace],
  );

  const toggleNotation = useCallback(() => {
    const currentTab = getActiveTab(workspaceRef.current);
    const next: DiagramNotation = currentTab.notation === 'heuser' ? 'chen' : 'heuser';
    setNotation(next);
  }, [setNotation]);

  const dismissStorageWarning = useCallback(() => {
    setStorageWarning(null);
  }, []);

  const acceptExternalConflict = useCallback(() => {
    if (!externalConflict) return;
    conflictPausedRef.current = false;
    hasDirtyChangeRef.current = false;
    lastClosedTabRef.current = null;
    setLastClosedTab(null);
    const restoredTabs = externalConflict.tabs.map((entry) =>
      createConceptualTab(entry.diagram, entry.notation, { id: entry.id }),
    );
    const nextWorkspace = createWorkspace(restoredTabs, externalConflict.activeTabId);
    const savedAt = externalConflict.savedAt;
    workspaceRef.current = nextWorkspace;
    setWorkspace(nextWorkspace);
    writeStoredActiveTabId(nextWorkspace.activeTabId);
    setExternalConflict(null);
    setAutosaveStatus('saved');
    setLastSavedAt(savedAt);
  }, [externalConflict]);

  const keepCurrentTabVersion = useCallback((): boolean => {
    conflictPausedRef.current = false;
    hasDirtyChangeRef.current = true;
    setExternalConflict(null);
    return flushWorkspaceNow(workspaceRef.current);
  }, [flushWorkspaceNow]);

  return {
    tabs: workspace.tabs,
    activeTabId: workspace.activeTabId,
    maxTabs: MAX_WORKSPACE_TABS,
    selectTab,
    createNewTab,
    openDiagramInTab,
    closeTab,
    restoreLastClosedTab,
    canRestoreClosedTab: lastClosedTab !== null,
    diagram: activeDiagram,
    getLatestDiagram,
    canUndo: canUndo(activeTab.history),
    canRedo: canRedo(activeTab.history),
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
    viewport: activeTab.viewport,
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
    notation: activeTab.notation,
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
