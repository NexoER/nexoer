import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  connectEntityToRelationship,
  createEmptyDiagram,
  type ConceptualDiagram,
} from '../core/index.ts';
import {
  AUTOSAVE_CORRUPT_BACKUP_KEY,
  AUTOSAVE_STORAGE_KEY,
  NOTATION_STORAGE_KEY,
  WORKSPACE_CORRUPT_BACKUP_KEY,
  WORKSPACE_STORAGE_KEY,
  loadAutosavedDiagram,
  loadAutosavedWorkspace,
  parseExternalAutosaveEvent,
  parseExternalWorkspaceEvent,
  readStoredNotation,
  readStoredTheme,
  writeAutosavedDiagram,
  writeAutosavedWorkspace,
  writeStoredNotation,
  writeStoredTheme,
  type StorageLike,
} from './storage.ts';
import { MAX_WORKSPACE_TABS, type PersistedWorkspaceTab } from './workspace.ts';
import { createSampleExerciseDiagram } from './sampleExercise.ts';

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

function buildHeavyDiagram(index: number): ConceptualDiagram {
  let d = createEmptyDiagram(`Projeto Pesado ${index}`, {
    id: `diag_heavy_${index}`,
    now: '2026-12-25T10:00:00.000Z',
  });

  // 20 entidades, 15 relacionamentos conectados, 60 atributos e 5 notas por aba (100 nós/aba).
  for (let e = 0; e < 20; e++) {
    const entId = `t${index}_e${e}`;
    d = addEntity(d, {
      id: entId,
      name: `Entidade_${index}_${e}`,
      position: { x: (e % 5) * 260, y: Math.floor(e / 5) * 220 },
    });
    for (let a = 0; a < 3; a++) {
      d = addAttribute(d, {
        id: `t${index}_a_${e}_${a}`,
        name: a === 0 ? `id_${e}` : `campo_${e}_${a}`,
        ownerId: entId,
        ownerKind: 'entity',
        position: { x: (e % 5) * 260 + 140, y: Math.floor(e / 5) * 220 + a * 26 },
        isIdentifier: a === 0,
      });
    }
  }

  for (let r = 0; r < 15; r++) {
    const relId = `t${index}_r${r}`;
    d = addRelationship(d, {
      id: relId,
      name: `Rel_${index}_${r}`,
      position: { x: (r % 5) * 260 + 120, y: Math.floor(r / 5) * 220 + 110 },
    });
    d = connectEntityToRelationship(d, {
      relationshipId: relId,
      entityId: `t${index}_e${r}`,
      cardinality: { min: '1', max: '1' },
    });
    d = connectEntityToRelationship(d, {
      relationshipId: relId,
      entityId: `t${index}_e${(r + 1) % 20}`,
      cardinality: { min: '0', max: 'n' },
    });
  }

  for (let n = 0; n < 5; n++) {
    d = addCanvasNote(d, {
      id: `t${index}_n${n}`,
      text: `Anotação didática ${n} do projeto ${index} para validar persistência de texto longo.`,
      position: { x: n * 240, y: 960 },
    });
  }

  return d;
}

describe('storage (safeStorage e auto-save)', () => {
  it('salva e restaura um diagrama válido v1 incluindo diagrama vazio', () => {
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

  it('preserva cópia de segurança quando o JSON salvo no navegador está corrompido (v1 e v2)', () => {
    const storage = createMemoryStorage();
    storage.setItem(AUTOSAVE_STORAGE_KEY, '{"version":1,"diagram":{"corrompido":true}}');

    const loadedV1 = loadAutosavedDiagram(storage);
    expect(loadedV1.status).toBe('corrupt');
    expect(storage.data.get(AUTOSAVE_CORRUPT_BACKUP_KEY)).toBe(
      '{"version":1,"diagram":{"corrompido":true}}',
    );

    storage.setItem(WORKSPACE_STORAGE_KEY, '{"version":2,"tabs":"invalido"}');
    const loadedV2 = loadAutosavedWorkspace('heuser', storage);
    expect(loadedV2.status).toBe('corrupt');
    expect(storage.data.get(WORKSPACE_CORRUPT_BACKUP_KEY)).toBe(
      '{"version":2,"tabs":"invalido"}',
    );
  });

  it('migra automaticamente rascunho legado v1 para o workspace v2 sem perda de dados', () => {
    const storage = createMemoryStorage();
    const legacyDiagram = addEntity(
      createEmptyDiagram('Legado v1.2', { id: 'diag_legacy', now: '2026-12-20T12:00:00.000Z' }),
      { id: 'e1', name: 'Aluno', position: { x: 80, y: 80 } },
    );

    writeAutosavedDiagram(legacyDiagram, 'win_old', '2026-12-20T12:05:00.000Z', storage);
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();

    const migrated = loadAutosavedWorkspace('chen', storage);
    expect(migrated.status).toBe('restored');
    if (migrated.status !== 'restored') return;
    expect(migrated.migratedFromV1).toBe(true);
    expect(migrated.tabs).toHaveLength(1);
    expect(migrated.tabs[0]!.notation).toBe('chen');
    expect(migrated.tabs[0]!.kind).toBe('conceptual');
    expect(migrated.tabs[0]!.diagram).toEqual(legacyDiagram);
  });

  it('salva e restaura múltiplas abas v2 com notações independentes e detecta conflito entre janelas', () => {
    const storage = createMemoryStorage();
    const tabs: PersistedWorkspaceTab[] = [
      {
        id: 'wtab_1',
        kind: 'conceptual',
        notation: 'heuser',
        diagram: addEntity(createEmptyDiagram('Projeto Heuser'), {
          id: 'e1',
          name: 'Cliente',
          position: { x: 100, y: 100 },
        }),
      },
      {
        id: 'wtab_2',
        kind: 'conceptual',
        notation: 'chen',
        diagram: addEntity(createEmptyDiagram('Projeto Chen'), {
          id: 'e2',
          name: 'Pedido',
          position: { x: 200, y: 200 },
        }),
      },
    ];

    const writeRes = writeAutosavedWorkspace(
      tabs,
      'wtab_2',
      'win_B',
      '2026-12-25T10:15:00.000Z',
      storage,
    );
    expect(writeRes).toEqual({ ok: true, savedAt: '2026-12-25T10:15:00.000Z' });

    const loaded = loadAutosavedWorkspace('heuser', storage);
    expect(loaded.status).toBe('restored');
    if (loaded.status === 'restored') {
      expect(loaded.migratedFromV1).toBe(false);
      expect(loaded.activeTabId).toBe('wtab_2');
      expect(loaded.tabs).toHaveLength(2);
      expect(loaded.tabs[0]!.notation).toBe('heuser');
      expect(loaded.tabs[1]!.notation).toBe('chen');
    }

    const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
    expect(parseExternalWorkspaceEvent(raw, 'win_B')).toBeNull();

    const conflict = parseExternalWorkspaceEvent(raw, 'win_A');
    expect(conflict).not.toBeNull();
    expect(conflict?.tabs).toHaveLength(2);
    expect(conflict?.activeTabId).toBe('wtab_2');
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
    expect(loadAutosavedWorkspace('heuser', blockedStorage)).toEqual({ status: 'unavailable' });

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
    expect(
      writeAutosavedWorkspace(
        [{ id: 't1', kind: 'conceptual', notation: 'heuser', diagram: diag }],
        't1',
        'win_1',
        '2026-12-25T10:00:00.000Z',
        fullStorage,
      ),
    ).toEqual({
      ok: false,
      reason: 'quota',
    });
  });

  it('detecta conflito multi-aba legado v1 apenas para eventos vindos de outro tabId', () => {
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

  it('teste de estresse: persiste e restaura 6 abas pesadas (600 nós) com payload compacto e tempo rápido', () => {
    const storage = createMemoryStorage();
    const heavyTabs: PersistedWorkspaceTab[] = [];
    for (let i = 0; i < MAX_WORKSPACE_TABS; i++) {
      heavyTabs.push({
        id: `heavy_${i}`,
        kind: 'conceptual',
        notation: i % 2 === 0 ? 'heuser' : 'chen',
        diagram: buildHeavyDiagram(i),
      });
    }

    const startMs = performance.now();
    const writeRes = writeAutosavedWorkspace(
      heavyTabs,
      'heavy_3',
      'win_stress',
      '2026-12-25T10:20:00.000Z',
      storage,
    );
    expect(writeRes.ok).toBe(true);

    const raw = storage.getItem(WORKSPACE_STORAGE_KEY) ?? '';
    const payloadBytes = new TextEncoder().encode(raw).byteLength;
    // 6 diagramas com 100 nós cada devem ficar confortavelmente abaixo de 1 MB (cota típica: 5 MB).
    expect(payloadBytes).toBeLessThan(1024 * 1024);

    const loaded = loadAutosavedWorkspace('heuser', storage);
    const elapsedMs = performance.now() - startMs;

    expect(loaded.status).toBe('restored');
    if (loaded.status === 'restored') {
      expect(loaded.tabs).toHaveLength(MAX_WORKSPACE_TABS);
      expect(loaded.activeTabId).toBe('heavy_3');
      for (let i = 0; i < MAX_WORKSPACE_TABS; i++) {
        expect(loaded.tabs[i]!.diagram.entities).toHaveLength(20);
        expect(loaded.tabs[i]!.diagram.relationships).toHaveLength(15);
        expect(loaded.tabs[i]!.diagram.attributes).toHaveLength(60);
        expect(loaded.tabs[i]!.notation).toBe(i % 2 === 0 ? 'heuser' : 'chen');
      }
    }
    // Round-trip completo de 6 projetos grandes deve terminar bem abaixo de 1.5s.
    expect(elapsedMs).toBeLessThan(1500);
  });

  it('teste de estresse: persiste e restaura 6 abas de exercício com gabarito embutido abaixo de 1.5 MB', () => {
    const storage = createMemoryStorage();
    const exerciseTabs: PersistedWorkspaceTab[] = [];
    for (let i = 0; i < MAX_WORKSPACE_TABS; i++) {
      exerciseTabs.push({
        id: `ex_tab_${i}`,
        kind: 'conceptual',
        notation: i % 2 === 0 ? 'heuser' : 'chen',
        diagram: createSampleExerciseDiagram(),
      });
    }

    const startMs = performance.now();
    const writeRes = writeAutosavedWorkspace(
      exerciseTabs,
      'ex_tab_2',
      'win_ex_stress',
      '2026-12-29T22:00:00.000Z',
      storage,
    );
    expect(writeRes.ok).toBe(true);

    const raw = storage.getItem(WORKSPACE_STORAGE_KEY) ?? '';
    const payloadBytes = new TextEncoder().encode(raw).byteLength;
    expect(payloadBytes).toBeLessThan(1.5 * 1024 * 1024);

    const loaded = loadAutosavedWorkspace('heuser', storage);
    const elapsedMs = performance.now() - startMs;

    expect(loaded.status).toBe('restored');
    if (loaded.status === 'restored') {
      expect(loaded.tabs).toHaveLength(MAX_WORKSPACE_TABS);
      for (let i = 0; i < MAX_WORKSPACE_TABS; i++) {
        expect(loaded.tabs[i]!.diagram.exercise?.mode).toBe('self-study');
        expect(loaded.tabs[i]!.diagram.exercise?.referenceDiagram?.entities).toHaveLength(3);
      }
    }
    expect(elapsedMs).toBeLessThan(1500);
  });
});
