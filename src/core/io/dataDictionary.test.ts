import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  addSpecialization,
  connectEntityToRelationship,
  updateDiagramNotes,
} from '../commands/commands.ts';
import { createEmptyDiagram } from '../model/diagram.ts';
import { escapeMarkdownCell, renderDataDictionaryMarkdown } from './dataDictionary.ts';

describe('dataDictionary', () => {
  it('escapa pipes, HTML e quebras de linha em células de tabela Markdown', () => {
    expect(escapeMarkdownCell('A | B <script>\nLinha 2')).toBe(
      'A \\| B &lt;script&gt;<br>Linha 2',
    );
  });

  it('gera Dicionário de Dados completo com entidades, sub-atributos, leitura Heuser, especializações e notas', () => {
    let diagram = createEmptyDiagram('Sistema Clínica');
    diagram = updateDiagramNotes(diagram, 'Modelo conceitual da aula 05.');
    diagram = addEntity(diagram, {
      id: 'e_pac',
      name: 'Paciente',
      position: { x: 100, y: 100 },
      notes: 'Cadastro principal de pacientes.',
    });
    diagram = addEntity(diagram, {
      id: 'e_conv',
      name: 'Conveniado',
      position: { x: 100, y: 260 },
    });
    diagram = addEntity(diagram, {
      id: 'e_med',
      name: 'Médico',
      position: { x: 400, y: 100 },
    });

    diagram = addAttribute(diagram, {
      id: 'a_cpf',
      ownerId: 'e_pac',
      ownerKind: 'entity',
      name: 'cpf',
      isIdentifier: true,
      position: { x: 40, y: 60 },
      notes: '11 dígitos | sem pontuação',
    });
    diagram = addAttribute(diagram, {
      id: 'a_end',
      ownerId: 'e_pac',
      ownerKind: 'entity',
      name: 'endereco',
      position: { x: 40, y: 100 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_rua',
      ownerId: 'a_end',
      ownerKind: 'attribute',
      name: 'rua',
      isOptional: true,
      position: { x: 10, y: 100 },
    });

    diagram = addRelationship(diagram, {
      id: 'r_cons',
      name: 'Consulta',
      position: { x: 250, y: 100 },
      notes: 'Agendamento clínico.',
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_cons',
      entityId: 'e_pac',
      cardinality: { min: '0', max: 'n' },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_cons',
      entityId: 'e_med',
      cardinality: { min: '1', max: 'n' },
    });

    diagram = addSpecialization(diagram, {
      id: 's1',
      parentEntityId: 'e_pac',
      childEntityIds: ['e_conv'],
      total: false,
      disjoint: true,
      position: { x: 100, y: 180 },
      notes: 'Especialização opcional.',
    });

    diagram = addCanvasNote(diagram, {
      id: 'n1',
      text: 'Exercício 01: considere apenas consultas presenciais.',
      position: { x: 600, y: 80 },
    });

    const md = renderDataDictionaryMarkdown(diagram);
    expect(md).toContain('# Dicionário de Dados — Sistema Clínica');
    expect(md).toContain('Modelo conceitual da aula 05.');
    expect(md).toContain('### Paciente');
    expect(md).toContain('| cpf | Identificador (●) | (1,1) | 11 dígitos \\| sem pontuação |');
    expect(md).toContain('| endereco | Composto | (1,1) | — |');
    expect(md).toContain('↳ rua | Simples | (0,1) | — |');
    expect(md).toContain('### Consulta');
    expect(md).toContain('Leitura Heuser');
    expect(md).toContain('Parcial (p), Exclusiva (e)');
    expect(md).toContain('Exercício 01: considere apenas consultas presenciais.');
  });
});
