import { describe, expect, it } from 'vitest';
import {
  deserializeDiagram,
  renderDataDictionaryMarkdown,
  renderDiagramToSvgString,
  serializeDiagram,
  validateDiagram,
} from '../core/index.ts';
import { BRAZILIAN_EXAMPLES } from './brazilianExamples.ts';

describe('BRAZILIAN_EXAMPLES', () => {
  it('contém 5 estudos de caso brasileiros válidos sem avisos, com round-trip, Dicionário e SVG P&B', () => {
    expect(BRAZILIAN_EXAMPLES).toHaveLength(5);

    for (const example of BRAZILIAN_EXAMPLES) {
      const diagram = example.create();

      // Zero erros ou avisos no validador didático Heuser
      expect(validateDiagram(diagram), `Validação falhou em "${example.id}"`).toEqual([]);

      // Todo estudo de caso traz nota de Minimundo no canvas e observações do diagrama
      expect(diagram.canvasNotes?.length ?? 0).toBeGreaterThanOrEqual(1);
      expect(diagram.notes?.length ?? 0).toBeGreaterThan(10);

      // Round-trip de serialização íntegro
      const parsed = deserializeDiagram(serializeDiagram(diagram));
      expect(parsed.ok, `Round-trip falhou em "${example.id}"`).toBe(true);
      if (parsed.ok) {
        expect(parsed.diagram).toEqual(diagram);
      }

      // Dicionário de Dados Markdown inclui título e notas
      const md = renderDataDictionaryMarkdown(diagram);
      expect(md).toContain(diagram.name.replace(/&/g, '&amp;'));
      expect(md).toContain('Notas do Diagrama');

      // Exportação P&B ABNT respeita estritamente #000000 e #FFFFFF
      const bw = renderDiagramToSvgString(diagram, { theme: 'bw' });
      const hexColors = bw.svg.match(/#[0-9A-Fa-f]{3,6}\b/g) ?? [];
      expect(hexColors.length).toBeGreaterThan(0);
      for (const color of hexColors) {
        expect(['#000000', '#FFFFFF']).toContain(color.toUpperCase());
      }
    }
  });
});
