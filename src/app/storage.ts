import {
  deserializeDiagram,
  type ConceptualDiagram,
  type DiagramNotation,
} from '../core/index.ts';

export const THEME_STORAGE_KEY = 'nexoer:theme';
export const NOTATION_STORAGE_KEY = 'nexoer:notation';
export const AUTOSAVE_STORAGE_KEY = 'nexoer:v1:autosave';
export const AUTOSAVE_CORRUPT_BACKUP_KEY = 'nexoer:v1:autosave_corrupt_backup';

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

export type WriteAutosaveResult =
  | { readonly ok: true; readonly savedAt: string }
  | { readonly ok: false; readonly reason: 'unavailable' | 'quota' };

export interface ExternalAutosaveConflict {
  readonly savedAt: string;
  readonly diagram: ConceptualDiagram;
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
    diagram,
  } satisfies AutosaveEnvelope);

  try {
    target.setItem(AUTOSAVE_STORAGE_KEY, payload);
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
