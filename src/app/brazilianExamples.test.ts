import { describe, expect, it } from 'vitest';
import {
  buildDiagramScene,
  deserializeDiagram,
  renderDataDictionaryMarkdown,
  renderDiagramToSvgString,
  serializeDiagram,
  validateDiagram,
} from '../core/index.ts';
import { BRAZILIAN_EXAMPLES } from './brazilianExamples.ts';
import { createStarterDiagram } from './sampleDiagram.ts';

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

  it('evita colisão de horas_acumuladas com o badge (0,n) em Indústria Metalúrgica — PCP & BOM', () => {
    const pcp = BRAZILIAN_EXAMPLES.find((ex) => ex.id === 'industria-pcp')!.create('heuser');
    const scene = buildDiagramScene(pcp, undefined, undefined, 'heuser');
    const hrs = scene.attributes.find((a) => a.attribute.id === 'a_ap_hrs')!;
    const connMaq = scene.connections.find((c) => c.id === 'c_ap_maq')!;

    // horas_acumuladas fica na lateral direita de Opera, bem distante do badge (0,n) acima
    expect(hrs.pos.x).toBeGreaterThan(connMaq.labelPos.x + 50);
    expect(Math.abs(hrs.pos.y - connMaq.labelPos.y)).toBeGreaterThan(50);
  });

  it('organiza os 5 exemplos brasileiros e o starter em Peter Chen sem sobreposição entre elipses e com SVG P&B válido', () => {
    const allCases = [
      ...BRAZILIAN_EXAMPLES.map((ex) => ({ id: ex.id, diagram: ex.create('chen') })),
      { id: 'starter-loja', diagram: createStarterDiagram('chen') },
    ];

    for (const { id, diagram } of allCases) {
      const scene = buildDiagramScene(diagram, undefined, undefined, 'chen');
      for (let i = 0; i < scene.attributes.length; i += 1) {
        for (let j = i + 1; j < scene.attributes.length; j += 1) {
          const a = scene.attributes[i]!;
          const b = scene.attributes[j]!;
          const overlapsX = Math.abs(a.pos.x - b.pos.x) < a.ellipseRx + b.ellipseRx;
          const overlapsY = Math.abs(a.pos.y - b.pos.y) < a.ellipseRy + b.ellipseRy;
          expect(
            overlapsX && overlapsY,
            `Sobreposição entre elipses "${a.attribute.name}" e "${b.attribute.name}" em "${id}"`,
          ).toBe(false);
        }
      }

      const bw = renderDiagramToSvgString(diagram, { theme: 'bw', notation: 'chen' });
      expect(bw.svg).toContain('<ellipse ');
      const hexColors = bw.svg.match(/#[0-9A-Fa-f]{3,6}\b/g) ?? [];
      for (const color of hexColors) {
        expect(['#000000', '#FFFFFF']).toContain(color.toUpperCase());
      }
    }
  });
});
