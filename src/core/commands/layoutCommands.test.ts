import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  connectEntityToRelationship,
} from './commands.ts';
import {
  alignNodes,
  autoArrangeAttributes,
  countAlignableRoots,
  distributeNodes,
} from './layoutCommands.ts';
import { createEmptyDiagram } from '../model/diagram.ts';

const T0 = '2026-12-13T10:00:00.000Z';
const T1 = '2026-12-13T10:01:00.000Z';

describe('layoutCommands', () => {
  it('alignNodes alinha entidades sem esmagar atributos filhos selecionados junto na área', () => {
    let diagram = createEmptyDiagram('Alinhar', { id: 'diag_align', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 100, y: 100 } }, T1);
    diagram = addEntity(diagram, { id: 'e2', name: 'Pedido', position: { x: 400, y: 240 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a1', ownerId: 'e1', ownerKind: 'entity', name: 'cpf', position: { x: 100, y: 40 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a2', ownerId: 'e2', ownerKind: 'entity', name: 'num', position: { x: 400, y: 180 } },
      T1,
    );

    const targets = [
      { kind: 'entity' as const, id: 'e1' },
      { kind: 'entity' as const, id: 'e2' },
      { kind: 'attribute' as const, id: 'a1' },
      { kind: 'attribute' as const, id: 'a2' },
    ];
    expect(countAlignableRoots(diagram, targets)).toBe(2);

    const aligned = alignNodes(diagram, targets, 'top', T1);
    const e1 = aligned.entities.find((e) => e.id === 'e1')!;
    const e2 = aligned.entities.find((e) => e.id === 'e2')!;
    const a2 = aligned.attributes.find((a) => a.id === 'a2')!;

    expect(e2.position.y).toBe(e1.position.y);
    // Atributo a2 acompanhou e2 mantendo o deslocamento relativo (-60px em Y), sem colapsar no topo
    expect(a2.position.y).toBe(e2.position.y - 60);
  });

  it('distributeNodes espaça 3+ nós uniformemente no eixo horizontal e preserva no-op com < 3', () => {
    let diagram = createEmptyDiagram('Distribuir', { id: 'diag_dist', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'A', position: { x: 100, y: 100 } }, T1);
    diagram = addEntity(diagram, { id: 'e2', name: 'B', position: { x: 180, y: 100 } }, T1);
    diagram = addCanvasNote(
      diagram,
      { id: 'n1', text: 'Nota', position: { x: 500, y: 100 } },
      T1,
    );

    // Menos de 3 raízes retorna mesma referência
    expect(
      distributeNodes(
        diagram,
        [
          { kind: 'entity', id: 'e1' },
          { kind: 'entity', id: 'e2' },
        ],
        'horizontal',
        T1,
      ),
    ).toBe(diagram);

    const distributed = distributeNodes(
      diagram,
      [
        { kind: 'entity', id: 'e1' },
        { kind: 'entity', id: 'e2' },
        { kind: 'note', id: 'n1' },
      ],
      'horizontal',
      T1,
    );

    expect(distributed.entities.find((e) => e.id === 'e1')?.position.x).toBe(100);
    expect(distributed.entities.find((e) => e.id === 'e2')?.position.x).toBe(300);
    expect(distributed.canvasNotes?.find((n) => n.id === 'n1')?.position.x).toBe(500);
  });

  it('autoArrangeAttributes coloca identificadores primeiro no lado livre sem sobrepor linhas verticais', () => {
    let diagram = createEmptyDiagram('Organizar', { id: 'diag_arr', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 120, y: 200 } }, T1);
    diagram = addEntity(diagram, { id: 'e2', name: 'Pedido', position: { x: 520, y: 200 } }, T1);
    diagram = addRelationship(diagram, { id: 'r1', name: 'Faz', position: { x: 320, y: 200 } }, T1);
    diagram = connectEntityToRelationship(
      diagram,
      { relationshipId: 'r1', entityId: 'e1', cardinality: { min: '1', max: '1' } },
      T1,
    );
    diagram = connectEntityToRelationship(
      diagram,
      { relationshipId: 'r1', entityId: 'e2', cardinality: { min: '0', max: 'n' } },
      T1,
    );

    diagram = addAttribute(
      diagram,
      { id: 'a_nome', ownerId: 'e1', ownerKind: 'entity', name: 'nome', position: { x: 300, y: 200 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      {
        id: 'a_id',
        ownerId: 'e1',
        ownerKind: 'entity',
        name: 'id_cliente',
        isIdentifier: true,
        position: { x: 300, y: 200 },
      },
      T1,
    );

    const arranged = autoArrangeAttributes(diagram, 'entity', 'e1', T1);
    const idAttr = arranged.attributes.find((a) => a.id === 'a_id')!;
    const nomeAttr = arranged.attributes.find((a) => a.id === 'a_nome')!;

    // Como o relacionamento está à direita de e1, os pirulitos vão para o lado esquerdo livre
    expect(idAttr.position.x).toBeLessThan(120);
    expect(nomeAttr.position.x).toBeLessThan(120);
    // Identificador fica acima do atributo comum com espaçamento vertical limpo
    expect(idAttr.position.y).toBeLessThan(nomeAttr.position.y);
  });

  it('alignNodes é idempotente em right/bottom mesmo com larguras e alturas ímpares/pares', () => {
    let diagram = createEmptyDiagram('Idempotencia', { id: 'diag_idem', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 100, y: 100 } }, T1);
    diagram = addCanvasNote(
      diagram,
      { id: 'n1', text: 'Nota ímpar', position: { x: 310, y: 215 }, width: 241 },
      T1,
    );

    const targets = [
      { kind: 'entity' as const, id: 'e1' },
      { kind: 'note' as const, id: 'n1' },
    ];

    const firstRight = alignNodes(diagram, targets, 'right', T1);
    const secondRight = alignNodes(firstRight, targets, 'right', T1);
    expect(secondRight).toBe(firstRight);

    const firstBottom = alignNodes(diagram, targets, 'bottom', T1);
    const secondBottom = alignNodes(firstBottom, targets, 'bottom', T1);
    expect(secondBottom).toBe(firstBottom);
  });

  it('autoArrangeAttributes coloca atributos de relacionamento binário horizontal acima e espaça sub-atributos compostos', () => {
    let diagram = createEmptyDiagram('BinarioComposto', { id: 'diag_bc', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Aluno', position: { x: 100, y: 200 } }, T1);
    diagram = addEntity(diagram, { id: 'e2', name: 'Curso', position: { x: 500, y: 200 } }, T1);
    diagram = addRelationship(diagram, { id: 'r1', name: 'Matricula', position: { x: 300, y: 200 } }, T1);
    diagram = connectEntityToRelationship(
      diagram,
      { relationshipId: 'r1', entityId: 'e1', cardinality: { min: '0', max: 'n' } },
      T1,
    );
    diagram = connectEntityToRelationship(
      diagram,
      { relationshipId: 'r1', entityId: 'e2', cardinality: { min: '0', max: 'n' } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_data', ownerId: 'r1', ownerKind: 'relationship', name: 'data_matricula', position: { x: 300, y: 200 } },
      T1,
    );

    const arrangedRel = autoArrangeAttributes(diagram, 'relationship', 'r1', T1);
    const dataAttr = arrangedRel.attributes.find((a) => a.id === 'a_data')!;
    // Ambos os lados horizontais do losango estão ocupados por e1 e e2: atributo deve ir acima
    expect(dataAttr.position.y).toBeLessThan(200);

    // Atributo composto com nome longo + 2 sub-atributos + irmão simples em e1
    diagram = addAttribute(
      diagram,
      {
        id: 'a_comp',
        ownerId: 'e1',
        ownerKind: 'entity',
        name: 'endereco_residencial_completo',
        position: { x: 20, y: 180 },
      },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_sub1', ownerId: 'a_comp', ownerKind: 'attribute', name: 'logradouro', position: { x: 20, y: 180 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_sub2', ownerId: 'a_comp', ownerKind: 'attribute', name: 'complemento', position: { x: 20, y: 180 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_tel', ownerId: 'e1', ownerKind: 'entity', name: 'telefone', position: { x: 20, y: 180 } },
      T1,
    );

    const arrangedEnt = autoArrangeAttributes(diagram, 'entity', 'e1', T1);
    const comp = arrangedEnt.attributes.find((a) => a.id === 'a_comp')!;
    const sub1 = arrangedEnt.attributes.find((a) => a.id === 'a_sub1')!;
    const sub2 = arrangedEnt.attributes.find((a) => a.id === 'a_sub2')!;
    const tel = arrangedEnt.attributes.find((a) => a.id === 'a_tel')!;

    // Sub-atributos ficam deslocados horizontalmente o bastante para não cobrir o rótulo longo
    expect(Math.abs(sub1.position.x - comp.position.x)).toBeGreaterThanOrEqual(150);
    expect(sub1.position.y).not.toBe(sub2.position.y);
    // Atributo irmão fica abaixo de toda a subárvore do composto
    expect(tel.position.y).toBeGreaterThan(Math.max(sub1.position.y, sub2.position.y));
  });

  it('cobre distributeNodes vertical, deduplicação de par associativo, no-op < 2 raízes e > 6 atributos em 2 colunas', () => {
    let diagram = createEmptyDiagram('CoberturaLayout', { id: 'diag_cov', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'A', position: { x: 100, y: 100 } }, T1);
    diagram = addEntity(diagram, { id: 'e2', name: 'B', position: { x: 100, y: 160 } }, T1);
    diagram = addEntity(diagram, { id: 'e3', name: 'C', position: { x: 100, y: 500 } }, T1);

    // alignNodes com < 2 raízes retorna mesma referência
    expect(alignNodes(diagram, [{ kind: 'entity', id: 'e1' }], 'left', T1)).toBe(diagram);

    // distributeNodes vertical
    const distV = distributeNodes(
      diagram,
      [
        { kind: 'entity', id: 'e1' },
        { kind: 'entity', id: 'e2' },
        { kind: 'entity', id: 'e3' },
      ],
      'vertical',
      T1,
    );
    expect(distV.entities.find((e) => e.id === 'e2')?.position.y).toBe(300);

    // Deduplicação de entidade associativa + relacionamento vinculado
    diagram = addRelationship(diagram, { id: 'r1', name: 'Rel', position: { x: 320, y: 200 } }, T1);
    diagram = addEntity(
      diagram,
      {
        id: 'e_assoc',
        name: 'Assoc',
        kind: 'associative',
        associatedRelationshipId: 'r1',
        position: { x: 320, y: 200 },
      },
      T1,
    );
    expect(
      countAlignableRoots(diagram, [
        { kind: 'entity', id: 'e_assoc' },
        { kind: 'relationship', id: 'r1' },
      ]),
    ).toBe(1);

    // > 6 atributos em uma entidade divide em 2 colunas (esquerda e direita)
    for (let i = 1; i <= 8; i += 1) {
      diagram = addAttribute(
        diagram,
        { id: `a_${i}`, ownerId: 'e1', ownerKind: 'entity', name: `campo_${i}`, position: { x: 100, y: 100 } },
        T1,
      );
    }
    const twoCols = autoArrangeAttributes(diagram, 'entity', 'e1', T1);
    const e1Attrs = twoCols.attributes.filter((a) => a.ownerId === 'e1');
    expect(e1Attrs.some((a) => a.position.x < 100)).toBe(true);
    expect(e1Attrs.some((a) => a.position.x > 100)).toBe(true);
  });
});
