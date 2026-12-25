import { describe, expect, it } from 'vitest';
import { MAX_NOTES_LENGTH, createEmptyDiagram } from '../model/diagram.ts';
import {
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  addSpecialization,
  connectEntityToRelationship,
  disconnectEntityFromRelationship,
  duplicateNodes,
  expandCascadedTargets,
  moveAttribute,
  moveCanvasNote,
  moveEntity,
  moveRelationship,
  moveSpecialization,
  removeAttribute,
  removeCanvasNote,
  removeEntity,
  removeNodes,
  removeRelationship,
  removeSpecialization,
  renameDiagram,
  translateNodes,
  updateAttribute,
  updateCanvasNote,
  updateConnection,
  updateDiagramNotes,
  updateEntity,
  updateRelationship,
  updateSpecialization,
} from './commands.ts';

const T0 = '2026-12-11T15:00:00.000Z';
const T1 = '2026-12-11T15:01:00.000Z';

describe('commands', () => {
  it('renomeia diagrama e mantém estado anterior imutável', () => {
    const initial = createEmptyDiagram('Antigo', { id: 'diag_1', now: T0 });
    const renamed = renameDiagram(initial, 'Sistema Acadêmico', T1);

    expect(initial.name).toBe('Antigo');
    expect(renamed.name).toBe('Sistema Acadêmico');
    expect(renamed.updatedAt).toBe(T1);

    expect(renameDiagram(renamed, '   ', T1)).toBe(renamed);
    expect(renameDiagram(renamed, 'Sistema Acadêmico', T1)).toBe(renamed);
  });

  it('executa CRUD de entidades e cascata na remoção', () => {
    let diagram = createEmptyDiagram('Teste', { id: 'diag_1', now: T0 });
    diagram = addEntity(diagram, { id: 'ent_pessoa', name: 'Pessoa', position: { x: 10, y: 20 } }, T1);
    diagram = addEntity(diagram, { id: 'ent_aluno', name: 'Aluno', position: { x: 100, y: 20 } }, T1);
    diagram = addEntity(
      diagram,
      { id: 'ent_prof', name: 'Professor', position: { x: 200, y: 20 } },
      T1,
    );

    diagram = addAttribute(
      diagram,
      {
        id: 'attr_end',
        ownerId: 'ent_aluno',
        ownerKind: 'entity',
        name: 'endereco',
        position: { x: 100, y: 0 },
      },
      T1,
    );
    diagram = addAttribute(
      diagram,
      {
        id: 'attr_rua',
        ownerId: 'attr_end',
        ownerKind: 'attribute',
        name: 'rua',
        position: { x: 110, y: -20 },
      },
      T1,
    );

    diagram = addRelationship(diagram, { id: 'rel_1', name: 'Orienta', position: { x: 150, y: 80 } }, T1);
    diagram = connectEntityToRelationship(
      diagram,
      { id: 'c_1', relationshipId: 'rel_1', entityId: 'ent_aluno', cardinality: { min: '1', max: '1' } },
      T1,
    );
    diagram = connectEntityToRelationship(
      diagram,
      { id: 'c_2', relationshipId: 'rel_1', entityId: 'ent_prof', cardinality: { min: '0', max: 'n' } },
      T1,
    );

    diagram = addSpecialization(
      diagram,
      {
        id: 'spec_1',
        parentEntityId: 'ent_pessoa',
        childEntityIds: ['ent_aluno', 'ent_prof'],
        total: true,
        disjoint: true,
        position: { x: 100, y: 60 },
      },
      T1,
    );

    const moved = moveEntity(diagram, 'ent_aluno', { x: 120, y: 30 }, T1);
    expect(moved.entities.find((e) => e.id === 'ent_aluno')?.position).toEqual({ x: 120, y: 30 });
    expect(diagram.entities.find((e) => e.id === 'ent_aluno')?.position).toEqual({ x: 100, y: 20 });

    const updated = updateEntity(moved, 'ent_aluno', { name: 'Discente', kind: 'weak' }, T1);
    expect(updated.entities.find((e) => e.id === 'ent_aluno')?.name).toBe('Discente');
    expect(updated.entities.find((e) => e.id === 'ent_aluno')?.kind).toBe('weak');

    // Remover ent_aluno deve apagar seus atributos, sub-atributos, conexão c_1 e removê-lo da especialização
    const afterRemoveAluno = removeEntity(updated, 'ent_aluno', T1);
    expect(afterRemoveAluno.entities.map((e) => e.id)).toEqual(['ent_pessoa', 'ent_prof']);
    expect(afterRemoveAluno.attributes).toHaveLength(0);
    expect(afterRemoveAluno.relationships[0]?.connections.map((c) => c.id)).toEqual(['c_2']);
    expect(afterRemoveAluno.specializations[0]?.childEntityIds).toEqual(['ent_prof']);

    // Remover entidade pai remove a especialização inteira
    const afterRemovePessoa = removeEntity(afterRemoveAluno, 'ent_pessoa', T1);
    expect(afterRemovePessoa.specializations).toHaveLength(0);
  });

  it('executa CRUD de atributos compostos e remoção recursiva', () => {
    let diagram = createEmptyDiagram('Atributos', { id: 'diag_1', now: T0 });
    diagram = addEntity(diagram, { id: 'ent_1', name: 'Cliente', position: { x: 0, y: 0 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'attr_comp', ownerId: 'ent_1', ownerKind: 'entity', name: 'nomeCompleto', position: { x: 10, y: 10 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'attr_sub', ownerId: 'attr_comp', ownerKind: 'attribute', name: 'sobrenome', position: { x: 20, y: 20 } },
      T1,
    );

    diagram = updateAttribute(diagram, 'attr_sub', { isOptional: true, isDerived: false }, T1);
    diagram = moveAttribute(diagram, 'attr_sub', { x: 30, y: 40 }, T1);
    expect(diagram.attributes.find((a) => a.id === 'attr_sub')?.isOptional).toBe(true);
    expect(diagram.attributes.find((a) => a.id === 'attr_sub')?.position).toEqual({ x: 30, y: 40 });

    const afterRemove = removeAttribute(diagram, 'attr_comp', T1);
    expect(afterRemove.attributes).toHaveLength(0);
  });

  it('suporta auto-relacionamento com papéis e limpa entidade associativa ao remover relacionamento', () => {
    let diagram = createEmptyDiagram('RH', { id: 'diag_1', now: T0 });
    diagram = addEntity(diagram, { id: 'ent_func', name: 'Funcionário', position: { x: 100, y: 100 } }, T1);
    diagram = addRelationship(
      diagram,
      { id: 'rel_gerencia', name: 'Gerencia', identifying: false, position: { x: 240, y: 100 } },
      T1,
    );
    diagram = addEntity(
      diagram,
      {
        id: 'ent_assoc',
        name: 'Supervisão',
        kind: 'associative',
        associatedRelationshipId: 'rel_gerencia',
        position: { x: 240, y: 100 },
      },
      T1,
    );

    diagram = connectEntityToRelationship(
      diagram,
      {
        id: 'c_gestor',
        relationshipId: 'rel_gerencia',
        entityId: 'ent_func',
        cardinality: { min: '0', max: 'n' },
        role: 'gestor',
      },
      T1,
    );
    diagram = connectEntityToRelationship(
      diagram,
      {
        id: 'c_sub',
        relationshipId: 'rel_gerencia',
        entityId: 'ent_func',
        cardinality: { min: '0', max: '1' },
        role: 'subordinado',
      },
      T1,
    );

    diagram = updateRelationship(diagram, 'rel_gerencia', { identifying: true }, T1);
    diagram = moveRelationship(diagram, 'rel_gerencia', { x: 260, y: 110 }, T1);
    diagram = updateConnection(
      diagram,
      'rel_gerencia',
      'c_sub',
      { cardinality: { min: '1', max: '1' }, role: null },
      T1,
    );

    const rel = diagram.relationships[0]!;
    expect(rel.identifying).toBe(true);
    expect(rel.position).toEqual({ x: 260, y: 110 });
    expect(rel.connections.find((c) => c.id === 'c_gestor')?.role).toBe('gestor');
    expect(rel.connections.find((c) => c.id === 'c_sub')?.role).toBeUndefined();
    expect(rel.connections.find((c) => c.id === 'c_sub')?.cardinality).toEqual({ min: '1', max: '1' });

    const disconnected = disconnectEntityFromRelationship(diagram, 'rel_gerencia', 'c_gestor', T1);
    expect(disconnected.relationships[0]?.connections).toHaveLength(1);

    const withoutRel = removeRelationship(disconnected, 'rel_gerencia', T1);
    expect(withoutRel.relationships).toHaveLength(0);
    expect(withoutRel.entities.find((e) => e.id === 'ent_assoc')?.associatedRelationshipId).toBeUndefined();
  });

  it('atualiza, move e remove especialização e retorna no-op para IDs inexistentes', () => {
    let diagram = createEmptyDiagram('Herança', { id: 'diag_1', now: T0 });
    diagram = addEntity(diagram, { id: 'ent_p', name: 'Veículo', position: { x: 0, y: 0 } }, T1);
    diagram = addEntity(diagram, { id: 'ent_c1', name: 'Carro', position: { x: -50, y: 100 } }, T1);
    diagram = addEntity(diagram, { id: 'ent_c2', name: 'Moto', position: { x: 50, y: 100 } }, T1);
    diagram = addSpecialization(
      diagram,
      { id: 'spec_1', parentEntityId: 'ent_p', childEntityIds: ['ent_c1'], position: { x: 0, y: 50 } },
      T1,
    );

    diagram = updateSpecialization(
      diagram,
      'spec_1',
      { childEntityIds: ['ent_c1', 'ent_c2', 'inexistente'], total: true, disjoint: false },
      T1,
    );
    diagram = moveSpecialization(diagram, 'spec_1', { x: 10, y: 60 }, T1);

    expect(diagram.specializations[0]?.childEntityIds).toEqual(['ent_c1', 'ent_c2']);
    expect(diagram.specializations[0]?.total).toBe(true);
    expect(diagram.specializations[0]?.disjoint).toBe(false);
    expect(diagram.specializations[0]?.position).toEqual({ x: 10, y: 60 });

    // No-op em IDs inexistentes
    expect(updateEntity(diagram, 'nope', { name: 'X' }, T1)).toBe(diagram);
    expect(removeEntity(diagram, 'nope', T1)).toBe(diagram);
    expect(
      addAttribute(
        diagram,
        { ownerId: 'nope', ownerKind: 'entity', name: 'x', position: { x: 0, y: 0 } },
        T1,
      ),
    ).toBe(diagram);
    expect(updateAttribute(diagram, 'nope', { name: 'x' }, T1)).toBe(diagram);
    expect(removeAttribute(diagram, 'nope', T1)).toBe(diagram);
    expect(updateRelationship(diagram, 'nope', { name: 'x' }, T1)).toBe(diagram);
    expect(removeRelationship(diagram, 'nope', T1)).toBe(diagram);
    expect(
      connectEntityToRelationship(diagram, { relationshipId: 'nope', entityId: 'ent_p' }, T1),
    ).toBe(diagram);
    expect(updateConnection(diagram, 'nope', 'c1', { role: 'a' }, T1)).toBe(diagram);
    expect(disconnectEntityFromRelationship(diagram, 'nope', 'c1', T1)).toBe(diagram);
    expect(removeSpecialization(diagram, 'nope', T1)).toBe(diagram);

    const removedSpec = removeSpecialization(diagram, 'spec_1', T1);
    expect(removedSpec.specializations).toHaveLength(0);
  });

  it('desloca atributos filhos e par associativo ao mover entidade, relacionamento ou composto', () => {
    let diagram = createEmptyDiagram('Cascata Move', { id: 'diag_1', now: T0 });
    diagram = addEntity(diagram, { id: 'e_cli', name: 'Cliente', position: { x: 100, y: 100 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a_end', ownerId: 'e_cli', ownerKind: 'entity', name: 'endereco', position: { x: 80, y: 40 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_rua', ownerId: 'a_end', ownerKind: 'attribute', name: 'rua', position: { x: 60, y: 20 } },
      T1,
    );

    diagram = moveEntity(diagram, 'e_cli', { x: 140, y: 120 }, T1);
    expect(diagram.attributes.find((a) => a.id === 'a_end')?.position).toEqual({ x: 120, y: 60 });
    expect(diagram.attributes.find((a) => a.id === 'a_rua')?.position).toEqual({ x: 100, y: 40 });

    // Mover atributo composto move apenas o sub-atributo dele
    diagram = moveAttribute(diagram, 'a_end', { x: 150, y: 70 }, T1);
    expect(diagram.attributes.find((a) => a.id === 'a_rua')?.position).toEqual({ x: 130, y: 50 });

    // Entidade associativa ligada a relacionamento move em sincronia e alinha ao vincular
    diagram = addRelationship(diagram, { id: 'r_mat', name: 'Matricula', position: { x: 300, y: 200 } }, T1);
    diagram = addEntity(diagram, { id: 'e_assoc', name: 'TurmaAluno', position: { x: 10, y: 10 } }, T1);
    diagram = updateEntity(
      diagram,
      'e_assoc',
      { kind: 'associative', associatedRelationshipId: 'r_mat' },
      T1,
    );
    expect(diagram.entities.find((e) => e.id === 'e_assoc')?.position).toEqual({ x: 300, y: 200 });

    diagram = moveRelationship(diagram, 'r_mat', { x: 340, y: 250 }, T1);
    expect(diagram.entities.find((e) => e.id === 'e_assoc')?.position).toEqual({ x: 340, y: 250 });

    // Trocar tipo para strong limpa associatedRelationshipId
    diagram = updateEntity(diagram, 'e_assoc', { kind: 'strong' }, T1);
    expect(diagram.entities.find((e) => e.id === 'e_assoc')?.associatedRelationshipId).toBeUndefined();
  });

  it('move entidade associativa com posição desalinhada sem teletransportar o relacionamento', () => {
    let diagram = createEmptyDiagram('Associativa Desalinhada', { id: 'diag_assoc', now: T0 });
    diagram = addRelationship(diagram, { id: 'r1', name: 'Matricula', position: { x: 300, y: 200 } }, T1);
    diagram = addEntity(
      diagram,
      {
        id: 'e_assoc',
        name: 'Inscricao',
        kind: 'associative',
        associatedRelationshipId: 'r1',
        position: { x: 50, y: 50 }, // posição obsoleta diferente de r1
      },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a1', ownerId: 'e_assoc', ownerKind: 'entity', name: 'data', position: { x: 300, y: 120 } },
      T1,
    );

    // Mover 20px à direita a partir da posição visual (300, 200) -> (320, 200)
    diagram = moveEntity(diagram, 'e_assoc', { x: 320, y: 200 }, T1);
    expect(diagram.entities.find((e) => e.id === 'e_assoc')?.position).toEqual({ x: 320, y: 200 });
    expect(diagram.relationships.find((r) => r.id === 'r1')?.position).toEqual({ x: 320, y: 200 });
    expect(diagram.attributes.find((a) => a.id === 'a1')?.position).toEqual({ x: 320, y: 120 });
  });

  it('mantém flags de atributo consistentes e exige ownerKind correto na remoção', () => {
    let diagram = createEmptyDiagram('Invariantes', { id: 'diag_1', now: T0 });
    diagram = addEntity(diagram, { id: 'e_1', name: 'Item', position: { x: 0, y: 0 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a_1', ownerId: 'e_1', ownerKind: 'entity', name: 'cod', position: { x: 0, y: -40 } },
      T1,
    );

    diagram = updateAttribute(diagram, 'a_1', { isOptional: true, isDerived: true }, T1);
    diagram = updateAttribute(diagram, 'a_1', { isIdentifier: true }, T1);
    let attr = diagram.attributes[0]!;
    expect(attr.isIdentifier).toBe(true);
    expect(attr.isOptional).toBe(false);
    expect(attr.isDerived).toBe(false);
    expect(attr.isPartialKey).toBe(false);

    diagram = updateAttribute(diagram, 'a_1', { isPartialKey: true }, T1);
    attr = diagram.attributes[0]!;
    expect(attr.isPartialKey).toBe(true);
    expect(attr.isIdentifier).toBe(false);

    // Chave parcial é sempre (1,1) e armazenada
    diagram = updateAttribute(diagram, 'a_1', { isMultivalued: true, isOptional: true }, T1);
    attr = diagram.attributes[0]!;
    expect(attr.isPartialKey).toBe(false);
    expect(attr.isMultivalued).toBe(true);
    expect(attr.isOptional).toBe(true);
    diagram = updateAttribute(diagram, 'a_1', { isPartialKey: true }, T1);
    attr = diagram.attributes[0]!;
    expect(attr.isPartialKey).toBe(true);
    expect(attr.isMultivalued).toBe(false);
    expect(attr.isOptional).toBe(false);
    expect(attr.isDerived).toBe(false);

    // addAttribute também normaliza flags conflitantes (simetria com updateAttribute)
    diagram = addAttribute(
      diagram,
      {
        id: 'a_2',
        ownerId: 'e_1',
        ownerKind: 'entity',
        name: 'id_conflito',
        isIdentifier: true,
        isPartialKey: true,
        isMultivalued: true,
        isOptional: true,
        position: { x: 20, y: -40 },
      },
      T1,
    );
    const addedConflict = diagram.attributes.find((a) => a.id === 'a_2')!;
    expect(addedConflict.isIdentifier).toBe(true);
    expect(addedConflict.isPartialKey).toBe(false);
    expect(addedConflict.isMultivalued).toBe(false);
    expect(addedConflict.isOptional).toBe(false);

    // No-op ao mover para a mesma posição
    expect(moveEntity(diagram, 'e_1', { x: 0, y: 0 }, T1)).toBe(diagram);
  });

  it('grava e limpa âncoras manuais nas conexões de relacionamento', () => {
    let diagram = createEmptyDiagram('Âncoras', { id: 'diag_1', now: T0 });
    diagram = addEntity(diagram, { id: 'e_1', name: 'Cliente', position: { x: 0, y: 0 } }, T1);
    diagram = addRelationship(diagram, { id: 'r_1', name: 'Faz', position: { x: 200, y: 0 } }, T1);
    diagram = connectEntityToRelationship(
      diagram,
      {
        id: 'c_1',
        relationshipId: 'r_1',
        entityId: 'e_1',
        entityAnchor: 'top',
        relationshipAnchor: 'left',
      },
      T1,
    );

    expect(diagram.relationships[0]?.connections[0]?.entityAnchor).toBe('top');
    expect(diagram.relationships[0]?.connections[0]?.relationshipAnchor).toBe('left');

    diagram = updateConnection(
      diagram,
      'r_1',
      'c_1',
      { entityAnchor: 'auto', relationshipAnchor: 'bottom' },
      T1,
    );
    expect(diagram.relationships[0]?.connections[0]?.entityAnchor).toBeUndefined();
    expect(diagram.relationships[0]?.connections[0]?.relationshipAnchor).toBe('bottom');

    // No-op em updates com valores idênticos retorna a mesma referência (não polui Undo)
    expect(updateEntity(diagram, 'e_1', { name: 'Cliente' }, T1)).toBe(diagram);
    expect(updateRelationship(diagram, 'r_1', { name: 'Faz' }, T1)).toBe(diagram);
    expect(updateConnection(diagram, 'r_1', 'c_1', { relationshipAnchor: 'bottom' }, T1)).toBe(
      diagram,
    );
  });

  it('atualiza, limita e limpa notes do diagrama preservando no-op', () => {
    const base = createEmptyDiagram('Notas', { id: 'diag_n', now: T0 });
    expect(updateDiagramNotes(base, '   ', T1)).toBe(base);

    const withNote = updateDiagramNotes(base, '  Modelo de aula  ', T1);
    expect(withNote.notes).toBe('Modelo de aula');
    expect(updateDiagramNotes(withNote, 'Modelo de aula', T1)).toBe(withNote);

    const capped = updateDiagramNotes(withNote, 'a'.repeat(MAX_NOTES_LENGTH + 50), T1);
    expect(capped.notes?.length).toBe(MAX_NOTES_LENGTH);

    const cleared = updateDiagramNotes(capped, null, T1);
    expect(cleared.notes).toBeUndefined();
  });

  it('translateNodes move grupos sem duplicar cascata de atributos nem par associativo e removeNodes apaga em lote', () => {
    let diagram = createEmptyDiagram('Lote', { id: 'diag_batch', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 100, y: 100 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a1', ownerId: 'e1', ownerKind: 'entity', name: 'nome', position: { x: 100, y: 40 } },
      T1,
    );
    diagram = addRelationship(diagram, { id: 'r1', name: 'Matricula', position: { x: 300, y: 100 } }, T1);
    diagram = addEntity(
      diagram,
      {
        id: 'e_assoc',
        name: 'Inscricao',
        kind: 'associative',
        associatedRelationshipId: 'r1',
        position: { x: 300, y: 100 },
      },
      T1,
    );

    // Selecionar e1 + a1 + e_assoc + r1 juntos deve mover cada um exatamente +40, +20 (nunca +80, +40!)
    const moved = translateNodes(
      diagram,
      [
        { kind: 'entity', id: 'e1' },
        { kind: 'attribute', id: 'a1' },
        { kind: 'entity', id: 'e_assoc' },
        { kind: 'relationship', id: 'r1' },
      ],
      40,
      20,
      T1,
    );

    expect(moved.entities.find((e) => e.id === 'e1')?.position).toEqual({ x: 140, y: 120 });
    expect(moved.attributes.find((a) => a.id === 'a1')?.position).toEqual({ x: 140, y: 60 });
    expect(moved.entities.find((e) => e.id === 'e_assoc')?.position).toEqual({ x: 340, y: 120 });
    expect(moved.relationships.find((r) => r.id === 'r1')?.position).toEqual({ x: 340, y: 120 });

    // removeNodes apaga tudo em 1 operação atômica
    const cleared = removeNodes(
      moved,
      [
        { kind: 'entity', id: 'e1' },
        { kind: 'attribute', id: 'a1' },
        { kind: 'entity', id: 'e_assoc' },
        { kind: 'relationship', id: 'r1' },
      ],
      T1,
    );
    expect(cleared.entities).toHaveLength(0);
    expect(cleared.relationships).toHaveLength(0);
    expect(cleared.attributes).toHaveLength(0);
  });

  it('expandCascadedTargets, translateNodes e removeNodes cobrem especializações, cascatas implícitas e guardas no-op', () => {
    let diagram = createEmptyDiagram('Cascata Completa', { id: 'diag_casc', now: T0 });
    diagram = addEntity(diagram, { id: 'e_pai', name: 'Pessoa', position: { x: 100, y: 100 } }, T1);
    diagram = addEntity(diagram, { id: 'e_filho', name: 'Aluno', position: { x: 100, y: 260 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a_end', ownerId: 'e_pai', ownerKind: 'entity', name: 'endereco', position: { x: 40, y: 80 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_rua', ownerId: 'a_end', ownerKind: 'attribute', name: 'rua', position: { x: 10, y: 60 } },
      T1,
    );
    diagram = addSpecialization(
      diagram,
      { id: 's1', parentEntityId: 'e_pai', childEntityIds: ['e_filho'], position: { x: 100, y: 180 } },
      T1,
    );

    const expanded = expandCascadedTargets(diagram, [
      { kind: 'entity', id: 'e_pai' },
      { kind: 'specialization', id: 's1' },
      { kind: 'entity', id: 'inexistente' },
    ]);
    expect(expanded.entityIds).toEqual(new Set(['e_pai']));
    expect(expanded.attributeIds).toEqual(new Set(['a_end', 'a_rua']));
    expect(expanded.specializationIds).toEqual(new Set(['s1']));

    // Guardas de no-op preservam referência
    expect(translateNodes(diagram, [], 20, 20, T1)).toBe(diagram);
    expect(translateNodes(diagram, [{ kind: 'entity', id: 'e_pai' }], 0, 0, T1)).toBe(diagram);
    expect(translateNodes(diagram, [{ kind: 'entity', id: 'e_pai' }], Number.NaN, 10, T1)).toBe(diagram);
    expect(translateNodes(diagram, [{ kind: 'entity', id: 'inexistente' }], 20, 20, T1)).toBe(diagram);
    expect(removeNodes(diagram, [{ kind: 'specialization', id: 'inexistente' }], T1)).toBe(diagram);

    const moved = translateNodes(
      diagram,
      [
        { kind: 'entity', id: 'e_pai' },
        { kind: 'specialization', id: 's1' },
      ],
      30,
      -10,
      T1,
    );
    expect(moved.attributes.find((a) => a.id === 'a_rua')?.position).toEqual({ x: 40, y: 50 });
    expect(moved.specializations.find((s) => s.id === 's1')?.position).toEqual({ x: 130, y: 170 });

    const removedSpec = removeNodes(moved, [{ kind: 'specialization', id: 's1' }], T1);
    expect(removedSpec.specializations).toHaveLength(0);
  });

  it('cria, atualiza, move, traduz em lote e remove canvasNotes omitindo campo quando vazio', () => {
    let diagram = createEmptyDiagram('Notas no Canvas', { id: 'diag_cn', now: T0 });
    diagram = addCanvasNote(
      diagram,
      { id: 'n1', text: '  Linha 1\r\nLinha 2  ', position: { x: 100, y: 100 }, width: 300 },
      T1,
    );
    expect(diagram.canvasNotes).toEqual([
      { id: 'n1', text: 'Linha 1\nLinha 2', position: { x: 100, y: 100 }, width: 300 },
    ]);

    expect(updateCanvasNote(diagram, 'n1', { text: 'Linha 1\nLinha 2' }, T1)).toBe(diagram);
    diagram = moveCanvasNote(diagram, 'n1', { x: 140, y: 120 }, T1);
    diagram = translateNodes(diagram, [{ kind: 'note', id: 'n1' }], 20, -20, T1);
    expect(diagram.canvasNotes?.[0]?.position).toEqual({ x: 160, y: 100 });

    const removed = removeCanvasNote(diagram, 'n1', T1);
    expect(removed.canvasNotes).toBeUndefined();
  });

  it('preserva largura da nota com NaN e respeita MAX_NOTES_LENGTH em UTF-16 sem partir emoji', () => {
    let diagram = createEmptyDiagram('Limites Unicode', { id: 'diag_u', now: T0 });
    diagram = addCanvasNote(
      diagram,
      { id: 'n1', text: 'Nota inicial', position: { x: 100, y: 100 }, width: 360 },
      T1,
    );

    // Largura não finita não deve resetar a largura customizada nem poluir histórico
    expect(updateCanvasNote(diagram, 'n1', { width: Number.NaN }, T1)).toBe(diagram);
    expect(updateCanvasNote(diagram, 'n1', { width: Number.POSITIVE_INFINITY }, T1)).toBe(diagram);

    // 2500 emojis = 5000 code units UTF-16; deve truncar para <= MAX_NOTES_LENGTH sem surrogate órfão
    const emojiOverflow = '😀'.repeat(2500);
    const updated = updateDiagramNotes(diagram, emojiOverflow, T1);
    expect(updated.notes).toBeDefined();
    expect(updated.notes!.length).toBeLessThanOrEqual(MAX_NOTES_LENGTH);
    expect(updated.notes!.length % 2).toBe(0);
    expect(updated.notes).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });

  it('duplicateNodes clona entidades com atributos, conexões internas, notas e atributos isolados sem quebrar referências', () => {
    let diagram = createEmptyDiagram('Duplicar', { id: 'diag_dup', now: T0 });
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 100, y: 200 } }, T1);
    diagram = addEntity(diagram, { id: 'e2', name: 'Pedido', position: { x: 400, y: 200 } }, T1);
    diagram = addAttribute(
      diagram,
      { id: 'a1', ownerId: 'e1', ownerKind: 'entity', name: 'cpf', isIdentifier: true, position: { x: 60, y: 120 } },
      T1,
    );
    diagram = addRelationship(diagram, { id: 'r1', name: 'Realiza', position: { x: 250, y: 200 } }, T1);
    diagram = connectEntityToRelationship(
      diagram,
      { id: 'c1', relationshipId: 'r1', entityId: 'e1', cardinality: { min: '1', max: '1' } },
      T1,
    );
    diagram = connectEntityToRelationship(
      diagram,
      { id: 'c2', relationshipId: 'r1', entityId: 'e2', cardinality: { min: '0', max: 'n' } },
      T1,
    );
    diagram = addCanvasNote(diagram, { id: 'n1', text: 'Nota de teste', position: { x: 600, y: 100 } }, T1);

    // No-op com lista vazia
    expect(duplicateNodes(diagram, [], { dx: 40, dy: 40 }, T1).diagram).toBe(diagram);

    // Duplica e1 + r1 + e2 + n1 juntos: conexões internas devem ser remapeadas para as novas entidades
    const res = duplicateNodes(
      diagram,
      [
        { kind: 'entity', id: 'e1' },
        { kind: 'entity', id: 'e2' },
        { kind: 'relationship', id: 'r1' },
        { kind: 'note', id: 'n1' },
      ],
      { dx: 40, dy: 60 },
      T1,
    );
    expect(res.diagram.entities).toHaveLength(4);
    expect(res.diagram.relationships).toHaveLength(2);
    expect(res.diagram.attributes).toHaveLength(2);
    expect(res.diagram.canvasNotes).toHaveLength(2);
    expect(res.createdRefs).toHaveLength(4);

    const clonedRel = res.diagram.relationships.find((r) => r.id !== 'r1')!;
    expect(clonedRel.connections).toHaveLength(2);
    expect(clonedRel.connections.every((c) => c.entityId !== 'e1' && c.entityId !== 'e2')).toBe(true);

    // Duplicar atributo isolado cria irmão no mesmo dono com nome único
    const attrDup = duplicateNodes(diagram, [{ kind: 'attribute', id: 'a1' }], { dx: 40, dy: 40 }, T1);
    expect(attrDup.diagram.attributes).toHaveLength(2);
    const clonedAttr = attrDup.diagram.attributes.find((a) => a.id !== 'a1')!;
    expect(clonedAttr.ownerId).toBe('e1');
    expect(clonedAttr.name).toBe('cpf_1');
  });

  it('duplicateNodes preserva par associativo, especializações, atributos compostos e filtra conexões parciais', () => {
    let diagram = createEmptyDiagram('Avancado', { id: 'diag_dup_adv', now: T0 });
    diagram = addEntity(diagram, { id: 'e_pai', name: 'Pessoa', position: { x: 100, y: 100 } }, T1);
    diagram = addEntity(diagram, { id: 'e_pf', name: 'PF', position: { x: 40, y: 260 } }, T1);
    diagram = addEntity(diagram, { id: 'e_pj', name: 'PJ', position: { x: 160, y: 260 } }, T1);
    diagram = addSpecialization(
      diagram,
      {
        id: 'sp1',
        parentEntityId: 'e_pai',
        childEntityIds: ['e_pf', 'e_pj'],
        total: true,
        disjoint: true,
        position: { x: 100, y: 180 },
      },
      T1,
    );

    // Par associativo (e_assoc encapsula r_assoc) + relacionamento parcial
    diagram = addRelationship(diagram, { id: 'r_assoc', name: 'Atendimento', position: { x: 400, y: 140 } }, T1);
    diagram = connectEntityToRelationship(
      diagram,
      { id: 'c_pa', relationshipId: 'r_assoc', entityId: 'e_pai', cardinality: { min: '0', max: 'n' } },
      T1,
    );
    diagram = addEntity(
      diagram,
      {
        id: 'e_assoc',
        name: 'Consulta',
        kind: 'associative',
        associatedRelationshipId: 'r_assoc',
        position: { x: 400, y: 140 },
      },
      T1,
    );

    // Atributo composto com sub-atributo
    diagram = addAttribute(
      diagram,
      { id: 'a_end', ownerId: 'e_pai', ownerKind: 'entity', name: 'endereco', position: { x: 100, y: 40 } },
      T1,
    );
    diagram = addAttribute(
      diagram,
      { id: 'a_rua', ownerId: 'a_end', ownerKind: 'attribute', name: 'rua', position: { x: 60, y: 0 } },
      T1,
    );

    // 1. Par associativo: selecionar apenas a entidade associativa clona o par e remapeia associatedRelationshipId
    const assocDup = duplicateNodes(diagram, [{ kind: 'entity', id: 'e_assoc' }], { dx: 40, dy: 40 }, T1);
    expect(assocDup.diagram.entities).toHaveLength(5);
    expect(assocDup.diagram.relationships).toHaveLength(2);
    const newAssoc = assocDup.diagram.entities.find((e) => e.id !== 'e_assoc' && e.kind === 'associative')!;
    const newRel = assocDup.diagram.relationships.find((r) => r.id !== 'r_assoc')!;
    expect(newAssoc.associatedRelationshipId).toBe(newRel.id);
    // Conexão parcial para e_pai (não duplicado) é filtrada
    expect(newRel.connections).toEqual([]);

    // 2. Especialização sem o pai é ignorada com segurança
    const orphanSpecDup = duplicateNodes(diagram, [{ kind: 'specialization', id: 'sp1' }], { dx: 40, dy: 40 }, T1);
    expect(orphanSpecDup.diagram.specializations).toHaveLength(1);
    expect(orphanSpecDup.createdRefs).toEqual([]);

    // 3. Especialização com pai + 1 filha remapeia apenas a filha duplicada
    const specWithParentDup = duplicateNodes(
      diagram,
      [
        { kind: 'entity', id: 'e_pai' },
        { kind: 'entity', id: 'e_pf' },
        { kind: 'specialization', id: 'sp1' },
      ],
      { dx: 40, dy: 40 },
      T1,
    );
    expect(specWithParentDup.diagram.specializations).toHaveLength(2);
    const clonedSpec = specWithParentDup.diagram.specializations.find((s) => s.id !== 'sp1')!;
    expect(clonedSpec.parentEntityId).not.toBe('e_pai');
    expect(clonedSpec.childEntityIds).toHaveLength(1);
    expect(clonedSpec.childEntityIds[0]).not.toBe('e_pf');

    // 4. Atributo composto isolado + sub-atributo selecionado junto não clona em dobro
    const compDup = duplicateNodes(
      diagram,
      [
        { kind: 'attribute', id: 'a_end' },
        { kind: 'attribute', id: 'a_rua' },
      ],
      { dx: 40, dy: 40 },
      T1,
    );
    expect(compDup.diagram.attributes).toHaveLength(4);
    const clonedEnd = compDup.diagram.attributes.find((a) => a.id !== 'a_end' && a.ownerId === 'e_pai')!;
    const clonedSub = compDup.diagram.attributes.find((a) => a.ownerId === clonedEnd.id);
    expect(clonedSub?.name).toBe('rua');
  });

  it('mantém invariantes alinhados ao serializador (limites de nome/coordenada, associativa única, flags e especialização)', () => {
    let diagram = createEmptyDiagram('Invariantes', { id: 'diag_inv', now: T0 });
    const hugeName = 'A'.repeat(260);
    diagram = addEntity(diagram, { id: 'e1', name: hugeName, position: { x: Number.NaN, y: 2_000_000 } }, T1);
    expect(diagram.entities[0]!.name.length).toBe(200);
    expect(diagram.entities[0]!.position).toEqual({ x: 0, y: 1_000_000 });

    // Rejeita colisão de ID
    const sameId = addEntity(diagram, { id: 'e1', name: 'Outra', position: { x: 10, y: 10 } }, T1);
    expect(sameId).toBe(diagram);

    // updateAttribute: isIdentifier e isMultivalued são mutuamente exclusivos
    diagram = addAttribute(diagram, { id: 'a1', ownerId: 'e1', ownerKind: 'entity', name: 'tel', isMultivalued: true, position: { x: 0, y: 0 } }, T1);
    diagram = updateAttribute(diagram, 'a1', { isIdentifier: true }, T1);
    expect(diagram.attributes[0]!.isIdentifier).toBe(true);
    expect(diagram.attributes[0]!.isMultivalued).toBe(false);
    diagram = updateAttribute(diagram, 'a1', { isMultivalued: true }, T1);
    expect(diagram.attributes[0]!.isIdentifier).toBe(false);
    expect(diagram.attributes[0]!.isMultivalued).toBe(true);

    // Associativa não pode ser duplicada no mesmo relacionamento nem se conectar ao próprio relacionamento
    diagram = addRelationship(diagram, { id: 'r1', name: 'Atende', position: { x: 100, y: 100 } }, T1);
    diagram = addEntity(diagram, { id: 'ea1', name: 'Consulta', kind: 'associative', associatedRelationshipId: 'r1', position: { x: 100, y: 100 } }, T1);
    diagram = addEntity(diagram, { id: 'ea2', name: 'Duplicada', kind: 'associative', associatedRelationshipId: 'r1', position: { x: 140, y: 100 } }, T1);
    expect(diagram.entities.find((e) => e.id === 'ea2')!.associatedRelationshipId).toBeUndefined();
    const selfConn = connectEntityToRelationship(diagram, { relationshipId: 'r1', entityId: 'ea1' }, T1);
    expect(selfConn).toBe(diagram);

    // Especialização filtra auto-filho mesmo ao trocar parentEntityId
    diagram = addSpecialization(diagram, { id: 's1', parentEntityId: 'e1', childEntityIds: ['ea1', 'e1'], position: { x: 50, y: 50 } }, T1);
    expect(diagram.specializations[0]!.childEntityIds).toEqual(['ea1']);
    diagram = updateSpecialization(diagram, 's1', { parentEntityId: 'ea1' }, T1);
    expect(diagram.specializations[0]!.childEntityIds).toEqual([]);

    // normalizeCanvasNoteText remove espaços residuais à direita após truncamento em MAX_NOTES_LENGTH
    const paddedOverflow = `${'A'.repeat(MAX_NOTES_LENGTH - 5)}     extra`;
    diagram = addCanvasNote(diagram, { id: 'n_trim', text: paddedOverflow, position: { x: 20, y: 20 } }, T1);
    expect(diagram.canvasNotes?.[0]?.text).toBe('A'.repeat(MAX_NOTES_LENGTH - 5));
  });
});
