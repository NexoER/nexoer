import { describe, expect, it } from 'vitest';
import { addCanvasNote } from '../core/commands/commands.ts';
import { createStarterDiagram } from './sampleDiagram.ts';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  dedupeSelections,
  filterValidSelections,
  selectionExists,
  zoomViewportAt,
} from './store.ts';

describe('store helpers', () => {
  it('limita o zoom aos intervalos seguros', () => {
    expect(clampZoom(0.1)).toBe(MIN_ZOOM);
    expect(clampZoom(10)).toBe(MAX_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(1.25)).toBe(1.25);
  });

  it('valida se a seleção ainda existe no diagrama (evita seleção fantasma)', () => {
    const diagram = addCanvasNote(createStarterDiagram(), {
      id: 'note_1',
      text: 'Enunciado',
      position: { x: 50, y: 50 },
    });
    expect(selectionExists(diagram, null)).toBe(false);
    expect(selectionExists(diagram, { kind: 'entity', id: 'ent_cliente' })).toBe(true);
    expect(selectionExists(diagram, { kind: 'entity', id: 'ent_removida' })).toBe(false);
    expect(selectionExists(diagram, { kind: 'relationship', id: 'rel_realiza' })).toBe(true);
    expect(selectionExists(diagram, { kind: 'attribute', id: 'attr_cli_id' })).toBe(true);
    expect(selectionExists(diagram, { kind: 'specialization', id: 'spec_inexistente' })).toBe(false);
    expect(selectionExists(diagram, { kind: 'note', id: 'note_1' })).toBe(true);
    expect(selectionExists(diagram, { kind: 'note', id: 'note_inexistente' })).toBe(false);
  });

  it('ancora o zoom mantendo fixo o ponto do mundo sob o cursor', () => {
    const start = { panX: 40, panY: 20, zoom: 1 };
    const anchorX = 340;
    const anchorY = 220;
    const worldBeforeX = (anchorX - start.panX) / start.zoom;
    const worldBeforeY = (anchorY - start.panY) / start.zoom;

    const next = zoomViewportAt(start, 0.5, anchorX, anchorY);
    const worldAfterX = (anchorX - next.panX) / next.zoom;
    const worldAfterY = (anchorY - next.panY) / next.zoom;

    expect(next.zoom).toBe(1.5);
    expect(worldAfterX).toBeCloseTo(worldBeforeX, 5);
    expect(worldAfterY).toBeCloseTo(worldBeforeY, 5);
  });

  it('deduplica e filtra múltiplas seleções removendo itens inexistentes', () => {
    const diagram = addCanvasNote(createStarterDiagram(), {
      id: 'note_1',
      text: 'Enunciado',
      position: { x: 50, y: 50 },
    });
    const raw = [
      { kind: 'entity' as const, id: 'ent_cliente' },
      { kind: 'entity' as const, id: 'ent_cliente' },
      { kind: 'entity' as const, id: 'ent_fantasma' },
      { kind: 'relationship' as const, id: 'rel_realiza' },
      { kind: 'note' as const, id: 'note_1' },
      { kind: 'note' as const, id: 'note_fantasma' },
    ];
    const deduped = dedupeSelections(raw);
    expect(deduped).toHaveLength(5);

    const valid = filterValidSelections(diagram, deduped);
    expect(valid).toEqual([
      { kind: 'entity', id: 'ent_cliente' },
      { kind: 'relationship', id: 'rel_realiza' },
      { kind: 'note', id: 'note_1' },
    ]);
  });
});
