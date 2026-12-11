import { describe, expect, it } from 'vitest';
import {
  deserializeDiagram,
  readDiagramCardinalities,
  serializeDiagram,
  validateDiagram,
} from '../core/index.ts';
import { createStarterDiagram } from './sampleDiagram.ts';

describe('createStarterDiagram', () => {
  it('produz um diagrama válido sem avisos, com leitura natural e round-trip íntegro', () => {
    const diagram = createStarterDiagram();

    expect(validateDiagram(diagram)).toEqual([]);

    const readings = readDiagramCardinalities(diagram);
    expect(readings).toHaveLength(1);
    expect(readings[0]?.sentences).toEqual([
      'Cada Cliente participa de "Realiza" com zero ou vários Pedido.',
      'Cada Pedido participa de "Realiza" com exatamente um Cliente.',
    ]);

    const parsed = deserializeDiagram(serializeDiagram(diagram));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.diagram).toEqual(diagram);
    }
  });
});
