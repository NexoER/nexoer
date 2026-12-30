import {
  createEmptyDiagram,
  createHistory,
  createId,
  getCanvasNotes,
  type ConceptualDiagram,
  type DiagramNotation,
  type HistoryState,
} from '../core/index.ts';

export const MAX_WORKSPACE_TABS = 6;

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

export const DEFAULT_VIEWPORT: Viewport = { panX: 0, panY: 0, zoom: 1 };

/**
 * Discriminador do tipo de modelo suportado em cada aba.
 * Preparado para receber novos tipos no futuro (ex.: 'logical') sem acoplar
 * à conversão automática de conceitual para lógico.
 */
export type DocumentTabKind = 'conceptual';

export interface ConceptualTabState {
  readonly id: string;
  readonly kind: 'conceptual';
  readonly notation: DiagramNotation;
  readonly history: HistoryState<ConceptualDiagram>;
  readonly selectedItems: readonly Selection[];
  readonly viewport: Viewport;
}

export type WorkspaceTab = ConceptualTabState;

export interface WorkspaceState {
  readonly tabs: readonly WorkspaceTab[];
  readonly activeTabId: string;
}

export interface PersistedWorkspaceTab {
  readonly id: string;
  readonly kind: DocumentTabKind;
  readonly notation: DiagramNotation;
  readonly diagram: ConceptualDiagram;
}

export interface ClosedTabSnapshot {
  readonly tab: WorkspaceTab;
  readonly index: number;
  readonly createdFallbackTab: boolean;
}

export type OpenTabResult =
  | {
      readonly ok: true;
      readonly workspace: WorkspaceState;
      readonly tabId: string;
      readonly reusedActiveTab: boolean;
    }
  | { readonly ok: false; readonly reason: 'limit' };

export type CreateTabResult =
  | { readonly ok: true; readonly workspace: WorkspaceState; readonly tabId: string }
  | { readonly ok: false; readonly reason: 'limit' };

export type RestoreTabResult =
  | { readonly ok: true; readonly workspace: WorkspaceState }
  | { readonly ok: false; readonly reason: 'limit' };

export function createConceptualTab(
  diagram: ConceptualDiagram,
  notation: DiagramNotation,
  options?: { readonly id?: string; readonly viewport?: Viewport },
): ConceptualTabState {
  return {
    id: options?.id ?? createId('wtab'),
    kind: 'conceptual',
    notation,
    history: createHistory(diagram),
    selectedItems: [],
    viewport: options?.viewport ?? DEFAULT_VIEWPORT,
  };
}

export function createWorkspace(
  tabs: readonly WorkspaceTab[],
  activeTabId?: string,
): WorkspaceState {
  if (tabs.length === 0) {
    throw new Error('Workspace deve conter ao menos uma aba.');
  }
  const capped = tabs.slice(0, MAX_WORKSPACE_TABS);
  const resolvedActive =
    activeTabId && capped.some((tab) => tab.id === activeTabId)
      ? activeTabId
      : capped[0]!.id;
  return {
    tabs: capped,
    activeTabId: resolvedActive,
  };
}

export function getActiveTab(workspace: WorkspaceState): WorkspaceTab {
  return (
    workspace.tabs.find((tab) => tab.id === workspace.activeTabId) ?? workspace.tabs[0]!
  );
}

const DEFAULT_EMPTY_DIAGRAM_NAME = createEmptyDiagram().name;

/**
 * Verdadeiro quando a aba está completamente vazia, sem renomeação e sem histórico de edição.
 * Usado para reaproveitar uma aba em branco recém-aberta ao abrir um arquivo ou exemplo.
 */
export function isTabEmptyPristine(tab: WorkspaceTab): boolean {
  if (tab.history.past.length > 0 || tab.history.future.length > 0) {
    return false;
  }
  const d = tab.history.present;
  return (
    d.name === DEFAULT_EMPTY_DIAGRAM_NAME &&
    d.entities.length === 0 &&
    d.relationships.length === 0 &&
    d.attributes.length === 0 &&
    d.specializations.length === 0 &&
    getCanvasNotes(d).length === 0 &&
    (d.notes?.trim().length ?? 0) === 0 &&
    d.exercise === undefined
  );
}

export function selectWorkspaceTab(
  workspace: WorkspaceState,
  tabId: string,
): WorkspaceState {
  if (workspace.activeTabId === tabId) {
    return workspace;
  }
  if (!workspace.tabs.some((tab) => tab.id === tabId)) {
    return workspace;
  }
  return {
    ...workspace,
    activeTabId: tabId,
  };
}

export function updateActiveTab(
  workspace: WorkspaceState,
  updater: (tab: WorkspaceTab) => WorkspaceTab,
): WorkspaceState {
  let changed = false;
  const nextTabs = workspace.tabs.map((tab) => {
    if (tab.id !== workspace.activeTabId) return tab;
    const updated = updater(tab);
    if (updated !== tab) {
      changed = true;
    }
    return updated;
  });
  return changed ? { ...workspace, tabs: nextTabs } : workspace;
}

export function createBlankTabInWorkspace(
  workspace: WorkspaceState,
  notation: DiagramNotation,
  kind: DocumentTabKind = 'conceptual',
  options?: { readonly id?: string; readonly name?: string },
): CreateTabResult {
  if (workspace.tabs.length >= MAX_WORKSPACE_TABS) {
    return { ok: false, reason: 'limit' };
  }
  // Por ora há apenas 'conceptual'; parâmetro mantido para futuros tipos (ex.: 'logical').
  void kind;
  const tab = createConceptualTab(createEmptyDiagram(options?.name), notation, {
    id: options?.id,
  });
  return {
    ok: true,
    workspace: {
      tabs: [...workspace.tabs, tab],
      activeTabId: tab.id,
    },
    tabId: tab.id,
  };
}

export function openDiagramInWorkspace(
  workspace: WorkspaceState,
  diagram: ConceptualDiagram,
  notation: DiagramNotation,
  options?: { readonly id?: string; readonly reuseIfPristineEmpty?: boolean },
): OpenTabResult {
  const active = getActiveTab(workspace);
  const shouldReuse = options?.reuseIfPristineEmpty !== false && isTabEmptyPristine(active);

  if (shouldReuse) {
    const replaced: ConceptualTabState = {
      ...active,
      notation,
      history: createHistory(diagram),
      selectedItems: [],
      viewport: DEFAULT_VIEWPORT,
    };
    return {
      ok: true,
      workspace: {
        tabs: workspace.tabs.map((tab) => (tab.id === active.id ? replaced : tab)),
        activeTabId: active.id,
      },
      tabId: active.id,
      reusedActiveTab: true,
    };
  }

  if (workspace.tabs.length >= MAX_WORKSPACE_TABS) {
    return { ok: false, reason: 'limit' };
  }

  const nextTab = createConceptualTab(diagram, notation, { id: options?.id });
  return {
    ok: true,
    workspace: {
      tabs: [...workspace.tabs, nextTab],
      activeTabId: nextTab.id,
    },
    tabId: nextTab.id,
    reusedActiveTab: false,
  };
}

export function closeWorkspaceTab(
  workspace: WorkspaceState,
  tabId: string,
  fallbackNotation: DiagramNotation,
  options?: { readonly fallbackTabId?: string },
): {
  readonly workspace: WorkspaceState;
  readonly snapshot: ClosedTabSnapshot;
} | null {
  const index = workspace.tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) return null;

  const closedTab = workspace.tabs[index]!;

  if (workspace.tabs.length === 1) {
    const replacement = createConceptualTab(createEmptyDiagram(), fallbackNotation, {
      id: options?.fallbackTabId,
    });
    return {
      workspace: {
        tabs: [replacement],
        activeTabId: replacement.id,
      },
      snapshot: {
        tab: closedTab,
        index: 0,
        createdFallbackTab: true,
      },
    };
  }

  const remaining = workspace.tabs.filter((tab) => tab.id !== tabId);
  const nextActiveId =
    workspace.activeTabId === tabId
      ? remaining[Math.min(index, remaining.length - 1)]!.id
      : workspace.activeTabId;

  return {
    workspace: {
      tabs: remaining,
      activeTabId: nextActiveId,
    },
    snapshot: {
      tab: closedTab,
      index,
      createdFallbackTab: false,
    },
  };
}

export function restoreClosedTabInWorkspace(
  workspace: WorkspaceState,
  snapshot: ClosedTabSnapshot,
): RestoreTabResult {
  if (workspace.tabs.some((tab) => tab.id === snapshot.tab.id)) {
    return {
      ok: true,
      workspace: selectWorkspaceTab(workspace, snapshot.tab.id),
    };
  }

  if (
    snapshot.createdFallbackTab &&
    workspace.tabs.length === 1 &&
    isTabEmptyPristine(workspace.tabs[0]!)
  ) {
    return {
      ok: true,
      workspace: {
        tabs: [snapshot.tab],
        activeTabId: snapshot.tab.id,
      },
    };
  }

  if (workspace.tabs.length >= MAX_WORKSPACE_TABS) {
    return { ok: false, reason: 'limit' };
  }

  const insertAt = Math.min(Math.max(0, snapshot.index), workspace.tabs.length);
  const nextTabs = [
    ...workspace.tabs.slice(0, insertAt),
    snapshot.tab,
    ...workspace.tabs.slice(insertAt),
  ];
  return {
    ok: true,
    workspace: {
      tabs: nextTabs,
      activeTabId: snapshot.tab.id,
    },
  };
}

export function toPersistedWorkspaceTabs(
  workspace: WorkspaceState,
): readonly PersistedWorkspaceTab[] {
  return workspace.tabs.map((tab) => ({
    id: tab.id,
    kind: tab.kind,
    notation: tab.notation,
    diagram: tab.history.present,
  }));
}
