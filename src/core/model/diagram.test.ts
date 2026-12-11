import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, createEmptyDiagram } from './diagram.ts';

describe('createEmptyDiagram', () => {
  it('cria um diagrama vazio com schemaVersion 1 e listas vazias', () => {
    const diagram = createEmptyDiagram('Sistema Escolar', {
      id: 'diag_1',
      now: '2026-12-11T15:00:00.000Z',
    });

    expect(diagram).toEqual({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: 'diag_1',
      name: 'Sistema Escolar',
      createdAt: '2026-12-11T15:00:00.000Z',
      updatedAt: '2026-12-11T15:00:00.000Z',
      entities: [],
      relationships: [],
      specializations: [],
    });
  });

  it('usa nome padrão quando nenhum nome ou apenas espaços são informados', () => {
    expect(createEmptyDiagram().name).toBe('Diagrama sem título');
    expect(createEmptyDiagram('   ').name).toBe('Diagrama sem título');
  });
});
