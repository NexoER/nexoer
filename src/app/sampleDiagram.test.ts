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
      'Cada ocorrência de Cliente pode estar associada a várias ocorrências de Pedido (ou a nenhuma) em "Realiza".',
      'Cada ocorrência de Pedido está associada, obrigatoriamente, a 1 única ocorrência de Cliente em "Realiza".',
    ]);

    const parsed = deserializeDiagram(serializeDiagram(diagram));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.diagram).toEqual(diagram);
    }
  });
});
