import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  addSpecialization,
  connectEntityToRelationship,
} from './commands.ts';
import {
  alignNodes,
  autoArrangeAllAttributes,
  autoArrangeAttributes,
  countAlignableRoots,
  distributeNodes,
  getNextAttributePosition,
  resolveRootAttributeOwner,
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

  it('autoArrangeAttributes empilha identificadores primeiro em escadinha L acima da entidade sem cruzar hastes', () => {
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

    // Padrão brModelo Desktop: ambos acima da entidade (topY = 170)
    expect(idAttr.position.y).toBeLessThan(nomeAttr.position.y);
    expect(nomeAttr.position.y).toBeLessThan(170);
    // Identificador (mais alto) fica mais à esquerda para hastes em L nunca se cruzarem
    expect(idAttr.position.x).toBeLessThan(nomeAttr.position.x);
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

  it('cobre distributeNodes vertical, deduplicação de par associativo, no-op < 2 raízes, escadinha com 8 atributos e topo ocupado', () => {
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

    // 8 atributos em uma entidade empilham em escadinha L estritamente crescente acima do topo
    for (let i = 1; i <= 8; i += 1) {
      diagram = addAttribute(
        diagram,
        { id: `a_${i}`, ownerId: 'e1', ownerKind: 'entity', name: `campo_${i}`, position: { x: 100, y: 100 } },
        T1,
      );
    }
    const staircase = autoArrangeAttributes(diagram, 'entity', 'e1', T1);
    const e1Attrs = staircase.attributes.filter((a) => a.ownerId === 'e1');
    expect(e1Attrs.every((a) => a.position.y < 70)).toBe(true);
    for (let i = 1; i < e1Attrs.length; i += 1) {
      expect(e1Attrs[i]!.position.x).toBeGreaterThan(e1Attrs[i - 1]!.position.x);
      expect(e1Attrs[i]!.position.y).toBeGreaterThan(e1Attrs[i - 1]!.position.y);
    }

    // Quando o topo está ocupado (especialização diretamente acima), empilha abaixo com X invertido
    let specDiag = createEmptyDiagram('TopoOcupado', { id: 'diag_spec_arr', now: T0 });
    specDiag = addEntity(specDiag, { id: 'e_pai', name: 'Pessoa', position: { x: 200, y: 100 } }, T1);
    specDiag = addEntity(specDiag, { id: 'e_filho', name: 'Aluno', position: { x: 200, y: 300 } }, T1);
    specDiag = addSpecialization(
      specDiag,
      { id: 's1', parentEntityId: 'e_pai', childEntityIds: ['e_filho'], position: { x: 200, y: 200 } },
      T1,
    );
    specDiag = addAttribute(
      specDiag,
      { id: 'af_id', ownerId: 'e_filho', ownerKind: 'entity', name: 'ra', isIdentifier: true, position: { x: 200, y: 250 } },
      T1,
    );
    specDiag = addAttribute(
      specDiag,
      { id: 'af_curso', ownerId: 'e_filho', ownerKind: 'entity', name: 'curso', position: { x: 200, y: 250 } },
      T1,
    );
    const arrangedChild = autoArrangeAttributes(specDiag, 'entity', 'e_filho', T1);
    const ra = arrangedChild.attributes.find((a) => a.id === 'af_id')!;
    const curso = arrangedChild.attributes.find((a) => a.id === 'af_curso')!;
    expect(ra.position.y).toBeGreaterThan(330);
    expect(curso.position.y).toBeGreaterThan(ra.position.y);
    expect(curso.position.x).toBeLessThan(ra.position.x);
    // Idempotência: chamar autoArrangeAttributes uma segunda vez retorna a mesma referência
    expect(autoArrangeAttributes(arrangedChild, 'entity', 'e_filho', T1)).toBe(arrangedChild);
  });

  it('resolveRootAttributeOwner sobe cadeia de sub-atributos até a entidade/relacionamento raiz e protege ciclos', () => {
    let diagram = createEmptyDiagram('Raiz', { id: 'diag_root', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 160, y: 260 } }, T1);
    diagram = addRelationship(diagram, { id: 'r1', name: 'Matricula', position: { x: 400, y: 260 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a_end', ownerId: 'e1', ownerKind: 'entity', name: 'endereco', position: { x: 112, y: 180 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_log', ownerId: 'a_end', ownerKind: 'attribute', name: 'logradouro', position: { x: 220, y: 180 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_tipo', ownerId: 'a_log', ownerKind: 'attribute', name: 'tipo', position: { x: 340, y: 180 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_rel', ownerId: 'r1', ownerKind: 'relationship', name: 'nota', position: { x: 406, y: 194 } },
      T1,
    );

    expect(resolveRootAttributeOwner(diagram, 'entity', 'e1')).toEqual({ kind: 'entity', id: 'e1' });
    expect(resolveRootAttributeOwner(diagram, 'relationship', 'r1')).toEqual({
      kind: 'relationship',
      id: 'r1',
    });
    expect(resolveRootAttributeOwner(diagram, 'attribute', 'a_tipo')).toEqual({
      kind: 'entity',
      id: 'e1',
    });
    expect(resolveRootAttributeOwner(diagram, 'attribute', 'a_rel')).toEqual({
      kind: 'relationship',
      id: 'r1',
    });
    expect(resolveRootAttributeOwner(diagram, 'entity', 'inexistente')).toBeNull();
  });

  it('getNextAttributePosition calcula trilho L em entidade, par associativo, relacionamento e sub-atributo com sufixo', () => {
    let diagram = createEmptyDiagram('NextAttr', { id: 'diag_next', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 160, y: 260 } }, T1);
    const firstEntPos = getNextAttributePosition(diagram, 'entity', 'e1');
    expect(firstEntPos).toEqual({ x: 112, y: 204 });

    diagram = addAttribute(
      diagram,
      { id: 'a1', ownerId: 'e1', ownerKind: 'entity', name: 'enderecos', isOptional: true, isMultivalued: true, position: firstEntPos! },
      T1,
    );
    const secondEntPos = getNextAttributePosition(diagram, 'entity', 'e1');
    expect(secondEntPos).toEqual({ x: 112, y: 180 });

    // Sub-atributo composto considera sufixo (0,n) e empilha abaixo do maior Y existente
    const firstSubPos = getNextAttributePosition(diagram, 'attribute', 'a1');
    expect(firstSubPos).not.toBeNull();
    expect(firstSubPos!.x).toBeGreaterThan(firstEntPos!.x + 120);
    expect(firstSubPos!.y).toBe(firstEntPos!.y);

    diagram = addAttribute(
      diagram,
      { id: 'a_sub1', ownerId: 'a1', ownerKind: 'attribute', name: 'rua', position: firstSubPos! },
      T1,
    );
    const secondSubPos = getNextAttributePosition(diagram, 'attribute', 'a1');
    expect(secondSubPos).toEqual({ x: firstSubPos!.x, y: firstSubPos!.y + 24 });

    // Par associativo: atributo no relacionamento encapsulado não sobrepõe atributo na entidade associativa
    diagram = addRelationship(diagram, { id: 'r1', name: 'Matricula', position: { x: 420, y: 260 } }, T1);
    diagram = addEntity(
      diagram,
      { id: 'e_assoc', name: 'Inscricao', kind: 'associative', associatedRelationshipId: 'r1', position: { x: 420, y: 260 } },
      T1,
    );
    const assocEntPos = getNextAttributePosition(diagram, 'entity', 'e_assoc')!;
    diagram = addAttribute(
      diagram,
      { id: 'a_ae', ownerId: 'e_assoc', ownerKind: 'entity', name: 'codigo', position: assocEntPos },
      T1,
    );
    const assocRelPos = getNextAttributePosition(diagram, 'relationship', 'r1')!;
    expect(assocRelPos.x).toBe(assocEntPos.x);
    expect(assocRelPos.y).toBe(assocEntPos.y - 24);

    // Dono inexistente retorna null
    expect(getNextAttributePosition(diagram, 'entity', 'fantasma')).toBeNull();
  });

  it('organiza todos os atributos do diagrama em uma única operação e preserva referência quando já organizado', () => {
    const empty = createEmptyDiagram('Vazio', { id: 'diag_all_empty', now: T0 });
    expect(autoArrangeAllAttributes(empty, T1)).toBe(empty);

    let diagram = createEmptyDiagram('Tudo', { id: 'diag_all', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 120, y: 200 } }, T1);
    diagram = addEntity(diagram, { id: 'e2', name: 'Pedido', position: { x: 520, y: 200 } }, T1);
    diagram = addRelationship(diagram, { id: 'r1', name: 'Realiza', position: { x: 320, y: 200 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a1', ownerId: 'e1', ownerKind: 'entity', name: 'id_cliente', isIdentifier: true, position: { x: 10, y: 10 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a2', ownerId: 'e1', ownerKind: 'entity', name: 'nome', position: { x: 10, y: 10 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a3', ownerId: 'r1', ownerKind: 'relationship', name: 'data', position: { x: 10, y: 10 } },
      T1,
    );

    const arranged = autoArrangeAllAttributes(diagram, T1);
    expect(arranged).not.toBe(diagram);
    const a1 = arranged.attributes.find((a) => a.id === 'a1')!;
    const a2 = arranged.attributes.find((a) => a.id === 'a2')!;
    const a3 = arranged.attributes.find((a) => a.id === 'a3')!;
    expect(a1.position).not.toEqual(a2.position);
    expect(a3.position.x).toBeGreaterThan(250);

    // Chamar novamente quando já organizado retorna exatamente a mesma referência (sem poluir Undo)
    expect(autoArrangeAllAttributes(arranged, T1)).toBe(arranged);
  });

  it('posiciona atributo na lateral livre quando topo e base estão ocupados (caso Opera entre Maquina e Operador)', () => {
    let diagram = createEmptyDiagram('VerticalRel', { id: 'diag_vert', now: T0 });
    diagram = addEntity(diagram, { id: 'e_top', name: 'Maquina', position: { x: 400, y: 120 } }, T1);
    diagram = addEntity(diagram, { id: 'e_bot', name: 'Operador', position: { x: 400, y: 360 } }, T1);
    diagram = addRelationship(diagram, { id: 'r_mid', name: 'Opera', position: { x: 400, y: 240 } }, T1);
    diagram = connectEntityToRelationship(
      diagram,
      { id: 'c_top', relationshipId: 'r_mid', entityId: 'e_top', cardinality: { min: '0', max: 'n' } },
      T1,
    );
    diagram = connectEntityToRelationship(
      diagram,
      { id: 'c_bot', relationshipId: 'r_mid', entityId: 'e_bot', cardinality: { min: '0', max: 'n' } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      {
        id: 'a_hrs',
        ownerId: 'r_mid',
        ownerKind: 'relationship',
        name: 'horas_acumuladas',
        position: { x: 400, y: 240 },
      },
      T1,
    );

    const arranged = autoArrangeAttributes(diagram, 'relationship', 'r_mid', T1, 'heuser');
    const hrs = arranged.attributes.find((a) => a.id === 'a_hrs')!;
    // Fica claramente à direita do losango e alinhado ao centro vertical de Opera
    expect(hrs.position.x).toBeGreaterThan(464);
    expect(hrs.position.y).toBe(240);
  });

  it('organiza atributos em Peter Chen com espaçamento adequado para elipses e compostos', () => {
    let diagram = createEmptyDiagram('ChenLayout', { id: 'diag_chen_layout', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 200, y: 260 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a1', ownerId: 'e1', ownerKind: 'entity', name: 'id_cliente', isIdentifier: true, position: { x: 200, y: 260 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a2', ownerId: 'e1', ownerKind: 'entity', name: 'nome_completo', position: { x: 200, y: 260 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a3', ownerId: 'e1', ownerKind: 'entity', name: 'endereco', position: { x: 200, y: 260 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a3_rua', ownerId: 'a3', ownerKind: 'attribute', name: 'logradouro', position: { x: 200, y: 260 } },
      T1,
    );

    const arranged = autoArrangeAllAttributes(diagram, T1, 'chen');
    const nextPos = getNextAttributePosition(arranged, 'entity', 'e1', 'chen');
    expect(nextPos).not.toBeNull();
    // Espaçamento vertical de elipses em Chen é >= 54px
    const minY = Math.min(...arranged.attributes.filter((a) => a.ownerId === 'e1').map((a) => a.position.y));
    expect(minY - nextPos!.y).toBeGreaterThanOrEqual(54);
  });
});
