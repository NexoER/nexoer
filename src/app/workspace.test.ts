import { describe, expect, it } from 'vitest';
import { addEntity, createEmptyDiagram, pushHistory, setExercise } from '../core/index.ts';
import {
  MAX_WORKSPACE_TABS,
  closeWorkspaceTab,
  createBlankTabInWorkspace,
  createConceptualTab,
  createWorkspace,
  getActiveTab,
  isTabEmptyPristine,
  openDiagramInWorkspace,
  restoreClosedTabInWorkspace,
  selectWorkspaceTab,
  updateActiveTab,
} from './workspace.ts';

function makeNonEmptyDiagram(name: string) {
  return addEntity(createEmptyDiagram(name), {
    id: `ent_${name}`,
    name: `Entidade ${name}`,
    position: { x: 100, y: 100 },
  });
}

describe('workspace (sistema de abas)', () => {
  it('mantém notação, histórico e viewport independentes entre abas simultâneas', () => {
    const tabHeuser = createConceptualTab(makeNonEmptyDiagram('A'), 'heuser', { id: 't1' });
    let ws = createWorkspace([tabHeuser], 't1');

    const opened = openDiagramInWorkspace(ws, makeNonEmptyDiagram('B'), 'chen', { id: 't2' });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    ws = opened.workspace;
    expect(ws.tabs).toHaveLength(2);
    expect(ws.activeTabId).toBe('t2');
    expect(getActiveTab(ws).notation).toBe('chen');

    ws = updateActiveTab(ws, (tab) => ({
      ...tab,
      viewport: { panX: 120, panY: -40, zoom: 1.5 },
    }));

    ws = selectWorkspaceTab(ws, 't1');
    expect(getActiveTab(ws).notation).toBe('heuser');
    expect(getActiveTab(ws).viewport).toEqual({ panX: 0, panY: 0, zoom: 1 });

    ws = selectWorkspaceTab(ws, 't2');
    expect(getActiveTab(ws).notation).toBe('chen');
    expect(getActiveTab(ws).viewport).toEqual({ panX: 120, panY: -40, zoom: 1.5 });
  });

  it('reaproveita aba vazia intocada ao abrir um arquivo e cria nova aba quando há conteúdo ou renomeação', () => {
    const emptyTab = createConceptualTab(createEmptyDiagram(), 'heuser', { id: 't1' });
    expect(isTabEmptyPristine(emptyTab)).toBe(true);

    const renamedEmptyTab = createConceptualTab(createEmptyDiagram('Meu rascunho'), 'heuser', {
      id: 't_ren',
    });
    expect(isTabEmptyPristine(renamedEmptyTab)).toBe(false);

    const exerciseEmptyDiagram = setExercise(createEmptyDiagram(), {
      title: 'Lista 01',
      prompt: 'Modele o minimundo.',
      mode: 'assessment',
    });
    const exerciseEmptyTab = createConceptualTab(exerciseEmptyDiagram, 'heuser', { id: 't_ex' });
    expect(isTabEmptyPristine(exerciseEmptyTab)).toBe(false);

    let ws = createWorkspace([emptyTab], 't1');
    const firstOpen = openDiagramInWorkspace(ws, makeNonEmptyDiagram('Loja'), 'chen');
    expect(firstOpen.ok).toBe(true);
    if (!firstOpen.ok) return;
    expect(firstOpen.reusedActiveTab).toBe(true);
    expect(firstOpen.workspace.tabs).toHaveLength(1);
    expect(getActiveTab(firstOpen.workspace).history.present.name).toBe('Loja');
    expect(getActiveTab(firstOpen.workspace).notation).toBe('chen');

    ws = firstOpen.workspace;
    const secondOpen = openDiagramInWorkspace(ws, makeNonEmptyDiagram('Clínica'), 'heuser', {
      id: 't2',
    });
    expect(secondOpen.ok).toBe(true);
    if (!secondOpen.ok) return;
    expect(secondOpen.reusedActiveTab).toBe(false);
    expect(secondOpen.workspace.tabs).toHaveLength(2);
    expect(secondOpen.workspace.activeTabId).toBe('t2');
  });

  it('não reaproveita aba vazia que já tem histórico de edição (undo disponível)', () => {
    const base = createEmptyDiagram('Rascunho');
    const withEntity = addEntity(base, { id: 'e1', name: 'A', position: { x: 40, y: 40 } });
    let tab = createConceptualTab(withEntity, 'heuser', { id: 't1' });
    tab = {
      ...tab,
      history: pushHistory(tab.history, base),
    };
    expect(isTabEmptyPristine(tab)).toBe(false);

    const ws = createWorkspace([tab], 't1');
    const res = openDiagramInWorkspace(ws, makeNonEmptyDiagram('Novo'), 'heuser', { id: 't2' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.reusedActiveTab).toBe(false);
    expect(res.workspace.tabs).toHaveLength(2);
  });

  it('respeita o teto MAX_WORKSPACE_TABS (6 abas) sem corromper o estado', () => {
    expect(MAX_WORKSPACE_TABS).toBe(6);
    let ws = createWorkspace([
      createConceptualTab(makeNonEmptyDiagram('P1'), 'heuser', { id: 't1' }),
    ]);

    for (let i = 2; i <= MAX_WORKSPACE_TABS; i++) {
      const created = createBlankTabInWorkspace(ws, i % 2 === 0 ? 'chen' : 'heuser', 'conceptual', {
        id: `t${i}`,
      });
      expect(created.ok).toBe(true);
      if (created.ok) ws = created.workspace;
    }

    expect(ws.tabs).toHaveLength(MAX_WORKSPACE_TABS);

    const overflowBlank = createBlankTabInWorkspace(ws, 'heuser');
    expect(overflowBlank).toEqual({ ok: false, reason: 'limit' });

    const overflowOpen = openDiagramInWorkspace(ws, makeNonEmptyDiagram('Extra'), 'chen', {
      reuseIfPristineEmpty: false,
    });
    expect(overflowOpen).toEqual({ ok: false, reason: 'limit' });
  });

  it('fecha aba, ativa vizinha e restaura na mesma posição via snapshot (Desfazer)', () => {
    let ws = createWorkspace(
      [
        createConceptualTab(makeNonEmptyDiagram('A'), 'heuser', { id: 't1' }),
        createConceptualTab(makeNonEmptyDiagram('B'), 'chen', { id: 't2' }),
        createConceptualTab(makeNonEmptyDiagram('C'), 'heuser', { id: 't3' }),
      ],
      't2',
    );

    const closed = closeWorkspaceTab(ws, 't2', 'heuser');
    expect(closed).not.toBeNull();
    if (!closed) return;

    ws = closed.workspace;
    expect(ws.tabs.map((t) => t.id)).toEqual(['t1', 't3']);
    expect(ws.activeTabId).toBe('t3');
    expect(closed.snapshot.index).toBe(1);
    expect(closed.snapshot.createdFallbackTab).toBe(false);

    const restored = restoreClosedTabInWorkspace(ws, closed.snapshot);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.workspace.tabs.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    expect(restored.workspace.activeTabId).toBe('t2');
    expect(getActiveTab(restored.workspace).notation).toBe('chen');
  });

  it('ao fechar a última aba, cria uma aba vazia limpa e permite restaurar a fechada', () => {
    const original = createConceptualTab(makeNonEmptyDiagram('Única'), 'chen', { id: 't1' });
    const ws = createWorkspace([original], 't1');

    const closed = closeWorkspaceTab(ws, 't1', 'heuser', { fallbackTabId: 'fallback_1' });
    expect(closed).not.toBeNull();
    if (!closed) return;

    expect(closed.workspace.tabs).toHaveLength(1);
    expect(closed.workspace.activeTabId).toBe('fallback_1');
    expect(isTabEmptyPristine(closed.workspace.tabs[0]!)).toBe(true);
    expect(closed.snapshot.createdFallbackTab).toBe(true);

    const restored = restoreClosedTabInWorkspace(closed.workspace, closed.snapshot);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.workspace.tabs).toHaveLength(1);
    expect(restored.workspace.activeTabId).toBe('t1');
    expect(getActiveTab(restored.workspace).history.present.name).toBe('Única');
  });
});
