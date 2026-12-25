import { describe, expect, it } from 'vitest';
import { addEntity, createEmptyDiagram } from '../core/index.ts';
import {
  AUTOSAVE_CORRUPT_BACKUP_KEY,
  AUTOSAVE_STORAGE_KEY,
  NOTATION_STORAGE_KEY,
  loadAutosavedDiagram,
  parseExternalAutosaveEvent,
  readStoredNotation,
  readStoredTheme,
  writeAutosavedDiagram,
  writeStoredNotation,
  writeStoredTheme,
  type StorageLike,
} from './storage.ts';

function createMemoryStorage(): StorageLike & { readonly data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

describe('storage (safeStorage e auto-save)', () => {
  it('salva e restaura um diagrama válido incluindo diagrama vazio', () => {
    const storage = createMemoryStorage();
    const empty = createEmptyDiagram('Em branco', {
      id: 'diag_empty',
      now: '2026-12-12T10:00:00.000Z',
    });

    const writeRes = writeAutosavedDiagram(empty, 'tab_1', '2026-12-12T10:01:00.000Z', storage);
    expect(writeRes).toEqual({ ok: true, savedAt: '2026-12-12T10:01:00.000Z' });
    expect(storage.data.get(AUTOSAVE_STORAGE_KEY)?.includes('\n')).toBe(false);

    const loaded = loadAutosavedDiagram(storage);
    expect(loaded.status).toBe('restored');
    if (loaded.status === 'restored') {
      expect(loaded.diagram).toEqual(empty);
      expect(loaded.tabId).toBe('tab_1');
    }
  });

  it('preserva cópia de segurança quando o JSON salvo no navegador está corrompido', () => {
    const storage = createMemoryStorage();
    storage.setItem(AUTOSAVE_STORAGE_KEY, '{"version":1,"diagram":{"corrompido":true}}');

    const loaded = loadAutosavedDiagram(storage);
    expect(loaded.status).toBe('corrupt');
    expect(storage.data.get(AUTOSAVE_CORRUPT_BACKUP_KEY)).toBe(
      '{"version":1,"diagram":{"corrompido":true}}',
    );
  });

  it('não quebra quando o storage lança SecurityError ou QuotaExceededError', () => {
    const blockedStorage: StorageLike = {
      getItem() {
        throw new DOMException('Blocked', 'SecurityError');
      },
      setItem() {
        throw new DOMException('Blocked', 'SecurityError');
      },
      removeItem() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    };

    expect(readStoredTheme(blockedStorage)).toBeNull();
    expect(writeStoredTheme('dark', blockedStorage)).toBe(false);

    const memory = createMemoryStorage();
    expect(writeStoredTheme('academic', memory)).toBe(true);
    expect(readStoredTheme(memory)).toBe('academic');
    expect(loadAutosavedDiagram(blockedStorage)).toEqual({ status: 'unavailable' });

    const fullStorage: StorageLike = {
      getItem: () => null,
      setItem() {
        const err = new Error('Quota full');
        err.name = 'QuotaExceededError';
        throw err;
      },
      removeItem: () => undefined,
    };

    const diag = createEmptyDiagram('Teste');
    expect(writeAutosavedDiagram(diag, 'tab_1', '2026-12-12T10:00:00.000Z', fullStorage)).toEqual({
      ok: false,
      reason: 'quota',
    });
  });

  it('detecta conflito multi-aba apenas para eventos vindos de outro tabId', () => {
    const storage = createMemoryStorage();
    const diag = addEntity(createEmptyDiagram('Outro'), {
      id: 'e1',
      name: 'Cliente',
      position: { x: 100, y: 100 },
    });

    writeAutosavedDiagram(diag, 'tab_B', '2026-12-12T10:05:00.000Z', storage);
    const raw = storage.getItem(AUTOSAVE_STORAGE_KEY);

    expect(parseExternalAutosaveEvent(raw, 'tab_B')).toBeNull();

    const conflict = parseExternalAutosaveEvent(raw, 'tab_A');
    expect(conflict).not.toBeNull();
    expect(conflict?.diagram.entities).toHaveLength(1);
    expect(conflict?.savedAt).toBe('2026-12-12T10:05:00.000Z');
  });

  it('persiste e valida preferência local de notação (heuser | chen) com fallback seguro', () => {
    const storage = createMemoryStorage();
    expect(readStoredNotation(storage)).toBeNull();

    expect(writeStoredNotation('chen', storage)).toBe(true);
    expect(readStoredNotation(storage)).toBe('chen');

    expect(writeStoredNotation('heuser', storage)).toBe(true);
    expect(readStoredNotation(storage)).toBe('heuser');

    storage.setItem(NOTATION_STORAGE_KEY, 'invalida');
    expect(readStoredNotation(storage)).toBeNull();
  });
});
