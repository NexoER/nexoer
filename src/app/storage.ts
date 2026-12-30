import {
  deserializeDiagram,
  sanitizeDiagramForSerialization,
  type ConceptualDiagram,
  type DiagramNotation,
} from '../core/index.ts';
import { MAX_WORKSPACE_TABS, type PersistedWorkspaceTab } from './workspace.ts';

export const THEME_STORAGE_KEY = 'nexoer:theme';
export const NOTATION_STORAGE_KEY = 'nexoer:notation';
export const AUTOSAVE_STORAGE_KEY = 'nexoer:v1:autosave';
export const AUTOSAVE_CORRUPT_BACKUP_KEY = 'nexoer:v1:autosave_corrupt_backup';
export const WORKSPACE_STORAGE_KEY = 'nexoer:v2:workspace';
export const WORKSPACE_ACTIVE_TAB_KEY = 'nexoer:v2:active_tab';
export const WORKSPACE_CORRUPT_BACKUP_KEY = 'nexoer:v2:workspace_corrupt_backup';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AutosaveEnvelope {
  readonly version: 1;
  readonly tabId: string;
  readonly savedAt: string;
  readonly diagram: ConceptualDiagram;
}

export interface AutosaveWorkspaceEnvelope {
  readonly version: 2;
  readonly windowId: string;
  readonly savedAt: string;
  readonly activeTabId: string;
  readonly tabs: readonly PersistedWorkspaceTab[];
}

export type LoadAutosaveResult =
  | { readonly status: 'unavailable' }
  | { readonly status: 'empty' }
  | {
      readonly status: 'restored';
      readonly diagram: ConceptualDiagram;
      readonly savedAt: string;
      readonly tabId: string;
    }
  | { readonly status: 'corrupt'; readonly warning: string };

export type LoadWorkspaceResult =
  | { readonly status: 'unavailable' }
  | { readonly status: 'empty' }
  | {
      readonly status: 'restored';
      readonly tabs: readonly PersistedWorkspaceTab[];
      readonly activeTabId: string;
      readonly savedAt: string;
      readonly windowId: string;
      readonly migratedFromV1: boolean;
    }
  | { readonly status: 'corrupt'; readonly warning: string };

export type WriteAutosaveResult =
  | { readonly ok: true; readonly savedAt: string }
  | { readonly ok: false; readonly reason: 'unavailable' | 'quota' };

export interface ExternalAutosaveConflict {
  readonly savedAt: string;
  readonly diagram: ConceptualDiagram;
}

export interface ExternalWorkspaceConflict {
  readonly savedAt: string;
  readonly activeTabId: string;
  readonly tabs: readonly PersistedWorkspaceTab[];
}

export function getBrowserLocalStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  return storage !== undefined ? storage : getBrowserLocalStorage();
}

export type StoredTheme = 'light' | 'dark' | 'academic';

export function readStoredTheme(storage?: StorageLike | null): StoredTheme | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const value = target.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' || value === 'academic' ? value : null;
  } catch {
    return null;
  }
}

export function writeStoredTheme(theme: StoredTheme, storage?: StorageLike | null): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

export function readStoredNotation(storage?: StorageLike | null): DiagramNotation | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const value = target.getItem(NOTATION_STORAGE_KEY);
    return value === 'heuser' || value === 'chen' ? value : null;
  } catch {
    return null;
  }
}

export function writeStoredNotation(
  notation: DiagramNotation,
  storage?: StorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(NOTATION_STORAGE_KEY, notation);
    return true;
  } catch {
    return false;
  }
}

export function readStoredActiveTabId(storage?: StorageLike | null): string | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const value = target.getItem(WORKSPACE_ACTIVE_TAB_KEY);
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function writeStoredActiveTabId(
  activeTabId: string,
  storage?: StorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(WORKSPACE_ACTIVE_TAB_KEY, activeTabId);
    return true;
  } catch {
    return false;
  }
}

export function removeLegacyAutosave(storage?: StorageLike | null): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(AUTOSAVE_STORAGE_KEY);
  } catch {
    // Sem permissão; mantém operação não bloqueante.
  }
}

function parseAutosaveEnvelope(raw: string): AutosaveEnvelope | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  if (
    record.version !== 1 ||
    typeof record.tabId !== 'string' ||
    record.tabId.trim().length === 0 ||
    typeof record.savedAt !== 'string' ||
    Number.isNaN(Date.parse(record.savedAt)) ||
    typeof record.diagram !== 'object' ||
    record.diagram === null
  ) {
    return null;
  }

  const validated = deserializeDiagram(JSON.stringify(record.diagram));
  if (!validated.ok) {
    return null;
  }

  return {
    version: 1,
    tabId: record.tabId,
    savedAt: record.savedAt,
    diagram: validated.diagram,
  };
}

function parseWorkspaceEnvelope(raw: string): AutosaveWorkspaceEnvelope | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  if (
    record.version !== 2 ||
    typeof record.windowId !== 'string' ||
    record.windowId.trim().length === 0 ||
    typeof record.savedAt !== 'string' ||
    Number.isNaN(Date.parse(record.savedAt)) ||
    typeof record.activeTabId !== 'string' ||
    record.activeTabId.trim().length === 0 ||
    !Array.isArray(record.tabs) ||
    record.tabs.length === 0 ||
    record.tabs.length > MAX_WORKSPACE_TABS
  ) {
    return null;
  }

  const seenIds = new Set<string>();
  const tabs: PersistedWorkspaceTab[] = [];

  for (const entry of record.tabs) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      continue;
    }
    const item = entry as Record<string, unknown>;
    if (
      typeof item.id !== 'string' ||
      item.id.trim().length === 0 ||
      seenIds.has(item.id) ||
      item.kind !== 'conceptual' ||
      (item.notation !== 'heuser' && item.notation !== 'chen') ||
      typeof item.diagram !== 'object' ||
      item.diagram === null
    ) {
      continue;
    }

    const validated = deserializeDiagram(JSON.stringify(item.diagram));
    if (!validated.ok) {
      continue;
    }

    seenIds.add(item.id);
    tabs.push({
      id: item.id,
      kind: 'conceptual',
      notation: item.notation,
      diagram: validated.diagram,
    });
  }

  if (tabs.length === 0) {
    return null;
  }

  const activeTabId = seenIds.has(record.activeTabId) ? record.activeTabId : tabs[0]!.id;

  return {
    version: 2,
    windowId: record.windowId,
    savedAt: record.savedAt,
    activeTabId,
    tabs,
  };
}

export function loadAutosavedDiagram(storage?: StorageLike | null): LoadAutosaveResult {
  const target = resolveStorage(storage);
  if (!target) {
    return { status: 'unavailable' };
  }

  let raw: string | null;
  try {
    raw = target.getItem(AUTOSAVE_STORAGE_KEY);
  } catch {
    return { status: 'unavailable' };
  }

  if (raw === null) {
    return { status: 'empty' };
  }

  const envelope = parseAutosaveEnvelope(raw);
  if (envelope) {
    return {
      status: 'restored',
      diagram: envelope.diagram,
      savedAt: envelope.savedAt,
      tabId: envelope.tabId,
    };
  }

  try {
    target.setItem(AUTOSAVE_CORRUPT_BACKUP_KEY, raw);
  } catch {
    // Sem cota ou permissão para gravar backup; segue com fallback seguro.
  }

  return {
    status: 'corrupt',
    warning:
      'Não foi possível restaurar o rascunho salvo no navegador (uma cópia de segurança foi preservada localmente). Carregamos o diagrama de exemplo.',
  };
}

export function loadAutosavedWorkspace(
  defaultNotation: DiagramNotation,
  storage?: StorageLike | null,
): LoadWorkspaceResult {
  const target = resolveStorage(storage);
  if (!target) {
    return { status: 'unavailable' };
  }

  let rawWorkspace: string | null;
  try {
    rawWorkspace = target.getItem(WORKSPACE_STORAGE_KEY);
  } catch {
    return { status: 'unavailable' };
  }

  if (rawWorkspace !== null) {
    const envelope = parseWorkspaceEnvelope(rawWorkspace);
    if (envelope) {
      const storedActive = readStoredActiveTabId(target);
      const resolvedActiveTabId =
        storedActive && envelope.tabs.some((t) => t.id === storedActive)
          ? storedActive
          : envelope.activeTabId;
      return {
        status: 'restored',
        tabs: envelope.tabs,
        activeTabId: resolvedActiveTabId,
        savedAt: envelope.savedAt,
        windowId: envelope.windowId,
        migratedFromV1: false,
      };
    }

    let backupSaved = false;
    try {
      target.setItem(WORKSPACE_CORRUPT_BACKUP_KEY, rawWorkspace);
      backupSaved = true;
    } catch {
      // Sem cota ou permissão para gravar backup; segue com fallback seguro.
    }

    return {
      status: 'corrupt',
      warning: backupSaved
        ? 'Não foi possível restaurar as abas salvas no navegador (uma cópia de segurança foi preservada localmente). Carregamos o diagrama de exemplo.'
        : 'Não foi possível restaurar as abas salvas no navegador. Carregamos o diagrama de exemplo.',
    };
  }

  // Migração transparente do formato legado v1 (diagrama único) para o workspace v2.
  const legacy = loadAutosavedDiagram(target);
  if (legacy.status === 'restored') {
    const migratedTabId = 'wtab_migrated_v1';
    return {
      status: 'restored',
      tabs: [
        {
          id: migratedTabId,
          kind: 'conceptual',
          notation: defaultNotation,
          diagram: legacy.diagram,
        },
      ],
      activeTabId: migratedTabId,
      savedAt: legacy.savedAt,
      windowId: legacy.tabId,
      migratedFromV1: true,
    };
  }
  if (legacy.status === 'corrupt') {
    return { status: 'corrupt', warning: legacy.warning };
  }
  if (legacy.status === 'unavailable') {
    return { status: 'unavailable' };
  }

  return { status: 'empty' };
}

function isQuotaError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { readonly name?: string; readonly code?: number };
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

export function writeAutosavedDiagram(
  diagram: ConceptualDiagram,
  tabId: string,
  now = new Date().toISOString(),
  storage?: StorageLike | null,
): WriteAutosaveResult {
  const target = resolveStorage(storage);
  if (!target) {
    return { ok: false, reason: 'unavailable' };
  }

  const payload = JSON.stringify({
    version: 1,
    tabId,
    savedAt: now,
    diagram: sanitizeDiagramForSerialization(diagram),
  } satisfies AutosaveEnvelope);

  try {
    target.setItem(AUTOSAVE_STORAGE_KEY, payload);
    try {
      target.removeItem(AUTOSAVE_CORRUPT_BACKUP_KEY);
    } catch {
      // ignora erro secundário de limpeza
    }
    return { ok: true, savedAt: now };
  } catch (error) {
    return {
      ok: false,
      reason: isQuotaError(error) ? 'quota' : 'unavailable',
    };
  }
}

export function writeAutosavedWorkspace(
  tabs: readonly PersistedWorkspaceTab[],
  activeTabId: string,
  windowId: string,
  now = new Date().toISOString(),
  storage?: StorageLike | null,
): WriteAutosaveResult {
  const target = resolveStorage(storage);
  if (!target) {
    return { ok: false, reason: 'unavailable' };
  }

  const safeTabs = tabs.slice(0, MAX_WORKSPACE_TABS).map((tab) => ({
    ...tab,
    diagram: sanitizeDiagramForSerialization(tab.diagram),
  }));
  if (safeTabs.length === 0) {
    return { ok: false, reason: 'unavailable' };
  }

  const resolvedActive = safeTabs.some((tab) => tab.id === activeTabId)
    ? activeTabId
    : safeTabs[0]!.id;

  const payload = JSON.stringify({
    version: 2,
    windowId,
    savedAt: now,
    activeTabId: resolvedActive,
    tabs: safeTabs,
  } satisfies AutosaveWorkspaceEnvelope);

  try {
    target.setItem(WORKSPACE_STORAGE_KEY, payload);
    try {
      target.removeItem(WORKSPACE_CORRUPT_BACKUP_KEY);
    } catch {
      // ignora erro secundário de limpeza
    }
    return { ok: true, savedAt: now };
  } catch (error) {
    return {
      ok: false,
      reason: isQuotaError(error) ? 'quota' : 'unavailable',
    };
  }
}

export function parseExternalAutosaveEvent(
  rawNewValue: string | null,
  currentTabId: string,
): ExternalAutosaveConflict | null {
  if (!rawNewValue) return null;
  const envelope = parseAutosaveEnvelope(rawNewValue);
  if (!envelope || envelope.tabId === currentTabId) {
    return null;
  }
  return {
    savedAt: envelope.savedAt,
    diagram: envelope.diagram,
  };
}

export function parseExternalWorkspaceEvent(
  rawNewValue: string | null,
  currentWindowId: string,
): ExternalWorkspaceConflict | null {
  if (!rawNewValue) return null;
  const envelope = parseWorkspaceEnvelope(rawNewValue);
  if (!envelope || envelope.windowId === currentWindowId) {
    return null;
  }
  return {
    savedAt: envelope.savedAt,
    activeTabId: envelope.activeTabId,
    tabs: envelope.tabs,
  };
}
