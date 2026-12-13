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

  it('neutraliza links/imagens Markdown, injeção de títulos/listas, multilinha e \\r isolado', () => {
    expect(escapeMarkdownCell('A\rB\r\nC [x](javascript:alert(1)) ![i](https://a.test/x.png)')).toBe(
      'A<br>B<br>C \\[x\\](javascript:alert(1)) \\!\\[i\\](https://a.test/x.png)',
    );

    let diagram = createEmptyDiagram('Teste # [link](javascript:alert(1))');
    diagram = updateDiagramNotes(
      diagram,
      '# Título falso\n- item falso\n1. lista falsa\n> citação\n---\n===\nCol A | Col B\n![tracker](https://evil.test/p.png)',
    );
    diagram = addEntity(diagram, {
      id: 'e1',
      name: 'Usuario',
      position: { x: 100, y: 100 },
    });
    diagram = addEntity(diagram, {
      id: 'e2',
      name: 'Admin',
      position: { x: 100, y: 260 },
    });
    diagram = addSpecialization(diagram, {
      id: 's1',
      parentEntityId: 'e1',
      childEntityIds: ['e2'],
      position: { x: 100, y: 180 },
      notes: 'Linha 1 da spec\nLinha 2 da spec',
    });
    diagram = addCanvasNote(diagram, {
      id: 'n1',
      text: 'Enunciado linha 1\n[clique](javascript:alert(1))',
      position: { x: 300, y: 100 },
    });

    const md = renderDataDictionaryMarkdown(diagram);
    // Links e imagens não podem renderizar como sintaxe ativa de link/imagem Markdown
    expect(md).not.toMatch(/(?<!\\)\[[^\]]+\]\(/);
    expect(md).not.toMatch(/(?<!\\)!\[[^\]]*\]\(/);
    // Blocos injetados nas observações do diagrama são neutralizados no início da linha
    expect(md).toContain('\\# Título falso');
    expect(md).toContain('\\- item falso');
    expect(md).toContain('1\\. lista falsa');
    expect(md).toContain('&gt; citação');
    expect(md).toContain('\\---');
    expect(md).toContain('\\===');
    expect(md).toContain('Col A \\| Col B');
    // Notas multilinha dentro de itens de lista usam <br> sem quebrar a lista
    expect(md).toContain('Linha 1 da spec<br>Linha 2 da spec');
    expect(md).toContain('Enunciado linha 1<br>\\[clique\\](javascript:alert(1))');
  });

  it('cobre diagrama vazio, numeração dinâmica de notas sem especializações, associativa e atributo de relacionamento', () => {
    const emptyMd = renderDataDictionaryMarkdown(createEmptyDiagram('Vazio'));
    expect(emptyMd).toContain('_Nenhuma entidade cadastrada neste diagrama._');
    expect(emptyMd).toContain('_Nenhum relacionamento cadastrado neste diagrama._');
    expect(emptyMd).not.toContain('Notas do Diagrama');

    let diagram = createEmptyDiagram('Associativa');
    diagram = addEntity(diagram, { id: 'e1', name: 'Aluno', position: { x: 100, y: 100 } });
    diagram = addEntity(diagram, { id: 'e2', name: 'Curso', position: { x: 400, y: 100 } });
    diagram = addRelationship(diagram, { id: 'r1', name: 'Matricula', position: { x: 250, y: 100 } });
    diagram = addAttribute(diagram, {
      id: 'a_nota',
      ownerId: 'r1',
      ownerKind: 'relationship',
      name: 'nota_final',
      position: { x: 250, y: 40 },
    });
    diagram = addEntity(diagram, {
      id: 'e_assoc',
      name: 'Inscricao',
      kind: 'associative',
      associatedRelationshipId: 'r1',
      position: { x: 250, y: 100 },
    });
    diagram = addCanvasNote(diagram, {
      id: 'n1',
      text: 'Sem especializações neste modelo.',
      position: { x: 500, y: 100 },
    });

    const md = renderDataDictionaryMarkdown(diagram);
    expect(md).toContain('Associativa (encapsula "Matricula")');
    expect(md).toContain('| nota\\_final | Simples | (1,1) | — |');
    // Sem especializações, Notas do Diagrama assume a seção 4
    expect(md).toContain('## 4. Notas do Diagrama');
  });
});
