import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  addSpecialization,
  connectEntityToRelationship,
} from '../commands/commands.ts';
import { createEmptyDiagram } from '../model/diagram.ts';
import { escapeXml, renderDiagramToSvgString } from './svgExporter.ts';

function buildRichDiagram() {
  let diagram = createEmptyDiagram('Prova <BD> & "EER"');
  diagram = addEntity(diagram, { id: 'e1', name: 'Cliente <script>', position: { x: 120, y: 120 } });
  diagram = addEntity(diagram, {
    id: 'e2',
    name: 'Dependente',
    kind: 'weak',
    position: { x: 420, y: 120 },
  });
  diagram = addEntity(diagram, { id: 'e3', name: 'VIP', position: { x: 120, y: 300 } });
  diagram = addRelationship(diagram, {
    id: 'r1',
    name: 'Possui',
    identifying: true,
    position: { x: 270, y: 120 },
  });
  diagram = connectEntityToRelationship(diagram, {
    id: 'c1',
    relationshipId: 'r1',
    entityId: 'e1',
    cardinality: { min: '1', max: '1' },
    role: 'titular & "dono"',
  });
  diagram = connectEntityToRelationship(diagram, {
    id: 'c2',
    relationshipId: 'r1',
    entityId: 'e2',
    cardinality: { min: '0', max: 'n' },
  });
  diagram = addAttribute(diagram, {
    id: 'a1',
    ownerId: 'e1',
    ownerKind: 'entity',
    name: 'id_cliente',
    isIdentifier: true,
    position: { x: 40, y: 60 },
  });
  diagram = addAttribute(diagram, {
    id: 'a2',
    ownerId: 'e2',
    ownerKind: 'entity',
    name: 'seq',
    isPartialKey: true,
    position: { x: 480, y: 60 },
  });
  diagram = addAttribute(diagram, {
    id: 'a3',
    ownerId: 'e1',
    ownerKind: 'entity',
    name: 'idade',
    isDerived: true,
    position: { x: 112, y: 40 },
  });
  diagram = addSpecialization(diagram, {
    id: 's1',
    parentEntityId: 'e1',
    childEntityIds: ['e3'],
    total: true,
    disjoint: false,
    position: { x: 120, y: 210 },
  });
  diagram = addCanvasNote(diagram, {
    id: 'n1',
    text: 'Nota com <tag> & "aspas"',
    position: { x: 420, y: 280 },
  });
  return diagram;
}

describe('svgExporter', () => {
  it('escapa caracteres especiais XML e remove caracteres de controle inválidos', () => {
    expect(escapeXml('<script>"a" & \'b\'\u0000</script>')).toBe(
      '&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;',
    );
  });

  it('gera SVG autocontido sem var(--), classes CSS, fill="transparent" ou XSS', () => {
    const diagram = buildRichDiagram();
    const result = renderDiagramToSvgString(diagram, { theme: 'light' });

    expect(result.isEmpty).toBe(false);
    expect(result.width).toBeGreaterThan(300);
    expect(result.height).toBeGreaterThan(200);
    expect(result.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(result.svg).toContain('<title id="nexoer-diagram-title">Prova &lt;BD&gt; &amp; &quot;EER&quot;</title>');
    expect(result.svg).toContain('Cliente &lt;script&gt;');
    expect(result.svg).not.toContain('<script>');
    expect(result.svg).not.toContain('var(--');
    expect(result.svg).not.toContain('class=');
    expect(result.svg).not.toContain('fill="transparent"');
    expect(result.svg).not.toContain('tabIndex');
    expect(result.svg).not.toContain('role="button"');
  });

  it('usa estritamente #000000 e #FFFFFF no modo P&B (ABNT / Prova) preservando semântica Heuser', () => {
    const diagram = buildRichDiagram();
    const result = renderDiagramToSvgString(diagram, { theme: 'bw' });

    const hexColors = result.svg.match(/#[0-9A-Fa-f]{3,6}\b/g) ?? [];
    expect(hexColors.length).toBeGreaterThan(0);
    for (const color of hexColors) {
      expect(['#000000', '#FFFFFF']).toContain(color.toUpperCase());
    }

    // Semântica Heuser preservada: chave parcial sublinhada, linha dupla total e rótulo (t,s)
    expect(result.svg).toContain('text-decoration="underline"');
    expect(result.svg).toContain('(t,s)');
  });

  it('remove noncharacters XML 1.0 (\\uFFFE/\\uFFFF) e desenha moldura associativa antes das conexões', () => {
    expect(escapeXml('A\uFFFEB\uFFFFC\u0085D')).toBe('ABCD');

    let diagram = createEmptyDiagram('Associativa');
    diagram = addEntity(diagram, { id: 'e1', name: 'Aluno', position: { x: 100, y: 120 } });
    diagram = addEntity(diagram, { id: 'e2', name: 'Curso', position: { x: 460, y: 120 } });
    diagram = addRelationship(diagram, { id: 'r1', name: 'Matricula', position: { x: 280, y: 120 } });
    diagram = connectEntityToRelationship(diagram, {
      id: 'c1',
      relationshipId: 'r1',
      entityId: 'e1',
      cardinality: { min: '0', max: 'n' },
    });
    diagram = connectEntityToRelationship(diagram, {
      id: 'c2',
      relationshipId: 'r1',
      entityId: 'e2',
      cardinality: { min: '0', max: 'n' },
    });
    diagram = addEntity(diagram, {
      id: 'e_assoc',
      name: 'Inscricao',
      kind: 'associative',
      associatedRelationshipId: 'r1',
      position: { x: 280, y: 120 },
    });

    const { svg } = renderDiagramToSvgString(diagram, { theme: 'light' });
    const assocIndex = svg.indexOf('>Inscricao</text>');
    const connLineIndex = svg.indexOf('<line x1=');
    expect(assocIndex).toBeGreaterThan(-1);
    expect(connLineIndex).toBeGreaterThan(-1);
    expect(assocIndex).toBeLessThan(connLineIndex);
  });

  it('remove surrogates UTF-16 órfãos preservando pares válidos de emoji no SVG', () => {
    expect(escapeXml('Texto \uD800 fim \uDC00 😀')).toBe('Texto  fim  😀');

    let diagram = createEmptyDiagram('Emoji');
    diagram = addCanvasNote(diagram, {
      id: 'n_emoji',
      text: 'Aviso \uD800 importante 😀',
      position: { x: 100, y: 100 },
    });

    const { svg } = renderDiagramToSvgString(diagram, { theme: 'light' });
    expect(svg).toContain('😀');
    expect(svg).not.toContain('\uD800');
    // Atributos renderizam via <polyline> com stroke-linejoin="round" e derivado tracejado
    const richBw = renderDiagramToSvgString(buildRichDiagram(), { theme: 'bw' });
    expect(richBw.svg).toContain('<polyline points="');
    expect(richBw.svg).toContain('stroke-linejoin="round"');
    expect(richBw.svg).toContain('stroke-dasharray="4 3"');
  });

  it('exporta SVG autocontido na notação Peter Chen (elipses, dupla, tracejada, chave parcial e círculo d/s)', () => {
    const rich = buildRichDiagram();

    for (const theme of ['light', 'dark', 'bw'] as const) {
      const result = renderDiagramToSvgString(rich, { theme, notation: 'chen' });
      expect(result.svg).toContain('<ellipse ');
      expect(result.svg).toContain('<circle ');
      expect(result.svg).toContain('>s</text>');
      expect(result.svg).toContain('text-decoration="underline"');
      expect(result.svg).toContain('stroke-dasharray="5 3"');
      expect(result.svg).toContain('stroke-dasharray="4 3"');
      expect(result.svg).not.toContain('var(--');
      expect(result.svg).not.toContain('class=');

      // Hastes de atributos são emitidas antes das elipses opacas
      const firstPolyline = result.svg.indexOf('<polyline points="');
      const firstEllipse = result.svg.indexOf('<ellipse ');
      expect(firstPolyline).toBeGreaterThan(-1);
      expect(firstEllipse).toBeGreaterThan(firstPolyline);

      if (theme === 'bw') {
        const hexColors = result.svg.match(/#[0-9A-Fa-f]{3,6}\b/g) ?? [];
        for (const color of hexColors) {
          expect(['#000000', '#FFFFFF']).toContain(color.toUpperCase());
        }
      }
    }
  });
});
