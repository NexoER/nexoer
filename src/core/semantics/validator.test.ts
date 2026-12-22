import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addEntity,
  addRelationship,
  addSpecialization,
  connectEntityToRelationship,
} from '../commands/commands.ts';
import { createEmptyDiagram } from '../model/diagram.ts';
import { validateDiagram } from './validator.ts';

describe('validateDiagram', () => {
  it('retorna lista vazia para um diagrama válido e completo', () => {
    let diagram = createEmptyDiagram('Loja');
    diagram = addEntity(diagram, { id: 'e_cli', name: 'Cliente', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_ped', name: 'Pedido', position: { x: 200, y: 0 } });
    diagram = addAttribute(diagram, {
      id: 'a_cli_id',
      ownerId: 'e_cli',
      ownerKind: 'entity',
      name: 'id',
      isIdentifier: true,
      position: { x: 0, y: -30 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_ped_num',
      ownerId: 'e_ped',
      ownerKind: 'entity',
      name: 'numero',
      isIdentifier: true,
      position: { x: 200, y: -30 },
    });
    diagram = addRelationship(diagram, { id: 'r_realiza', name: 'Realiza', position: { x: 100, y: 0 } });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_realiza',
      entityId: 'e_cli',
      cardinality: { min: '1', max: '1' },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_realiza',
      entityId: 'e_ped',
      cardinality: { min: '0', max: 'n' },
    });

    expect(validateDiagram(diagram)).toEqual([]);
  });

  it('permite que subtipo de especialização herde identificador sem emitir aviso', () => {
    let diagram = createEmptyDiagram('Escola');
    diagram = addEntity(diagram, { id: 'e_pessoa', name: 'Pessoa', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_aluno', name: 'Aluno', position: { x: 0, y: 120 } });
    diagram = addAttribute(diagram, {
      id: 'a_cpf',
      ownerId: 'e_pessoa',
      ownerKind: 'entity',
      name: 'cpf',
      isIdentifier: true,
      position: { x: 0, y: -30 },
    });
    diagram = addSpecialization(diagram, {
      id: 's_1',
      parentEntityId: 'e_pessoa',
      childEntityIds: ['e_aluno'],
      position: { x: 0, y: 60 },
    });

    expect(validateDiagram(diagram)).toEqual([]);
  });

  it('detecta problemas em entidades fortes, fracas, associativas e nomes duplicados', () => {
    let diagram = createEmptyDiagram('Erros de Entidades');
    diagram = addEntity(diagram, { id: 'e_forte', name: 'Produto', kind: 'strong', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_dup', name: ' produto ', kind: 'strong', position: { x: 10, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_fraca', name: 'Item', kind: 'weak', position: { x: 100, y: 0 } });
    diagram = addEntity(diagram, {
      id: 'e_assoc',
      name: 'Matricula',
      kind: 'associative',
      associatedRelationshipId: 'rel_inexistente',
      position: { x: 200, y: 0 },
    });

    const codes = validateDiagram(diagram).map((issue) => issue.code);
    expect(codes).toContain('STRONG_ENTITY_NO_IDENTIFIER');
    expect(codes).toContain('DUPLICATE_ENTITY_NAME');
    expect(codes).toContain('WEAK_ENTITY_NO_IDENTIFYING_REL');
    expect(codes).toContain('WEAK_ENTITY_NO_PARTIAL_KEY');
    expect(codes).toContain('ASSOCIATIVE_ENTITY_NO_REL');
  });

  it('detecta falhas em relacionamentos, atributos duplicados e especializações, ordenando por severidade', () => {
    let diagram = createEmptyDiagram('Ordenação e Regras');
    diagram = addEntity(diagram, { id: 'e_func', name: 'Funcionário', position: { x: 0, y: 0 } });
    diagram = addAttribute(diagram, {
      id: 'a_1',
      ownerId: 'e_func',
      ownerKind: 'entity',
      name: 'id',
      isIdentifier: true,
      position: { x: 0, y: -20 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_2',
      ownerId: 'e_func',
      ownerKind: 'entity',
      name: 'nome',
      position: { x: 20, y: -20 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_3',
      ownerId: 'e_func',
      ownerKind: 'entity',
      name: 'NOME',
      position: { x: 40, y: -20 },
    });

    // Relacionamento solto (1 conexão -> error)
    diagram = addRelationship(diagram, { id: 'r_solto', name: 'Solto', position: { x: 50, y: 50 } });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_solto',
      entityId: 'e_func',
      cardinality: { min: '0', max: '1' },
    });

    // Auto-relacionamento sem papéis (info)
    diagram = addRelationship(diagram, { id: 'r_auto', name: 'Mentora', position: { x: 100, y: 50 } });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_auto',
      entityId: 'e_func',
      cardinality: { min: '0', max: '1' },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_auto',
      entityId: 'e_func',
      cardinality: { min: '0', max: 'n' },
    });

    // Especialização sem filhas e auto-filha (injetada como JSON legado para testar defesa do validador)
    diagram = addSpecialization(diagram, {
      id: 's_vazia',
      parentEntityId: 'e_func',
      childEntityIds: [],
      position: { x: 0, y: 80 },
    });
    diagram = {
      ...diagram,
      specializations: [
        ...diagram.specializations,
        {
          id: 's_ciclo',
          parentEntityId: 'e_func',
          childEntityIds: ['e_func'],
          total: false,
          disjoint: true,
          position: { x: 20, y: 80 },
        },
      ],
    };

    const issues = validateDiagram(diagram);
    const codes = issues.map((i) => i.code);
    expect(codes).toContain('RELATIONSHIP_TOO_FEW_CONNECTIONS');
    expect(codes).toContain('SELF_RELATIONSHIP_NO_ROLES');
    expect(codes).toContain('DUPLICATE_ATTRIBUTE_NAME');
    expect(codes).toContain('SPECIALIZATION_NO_CHILDREN');
    expect(codes).toContain('SPECIALIZATION_SELF_CHILD');

    // Garante ordenação error -> warning -> info
    const severities = issues.map((i) => i.severity);
    const firstWarning = severities.indexOf('warning');
    const firstInfo = severities.indexOf('info');
    expect(firstWarning).toBeGreaterThan(0);
    expect(firstInfo).toBeGreaterThan(firstWarning);
  });

  it('detecta ciclo indireto em especialização, proprietária (1,1) ausente em entidade fraca e identificador inválido', () => {
    let diagram = createEmptyDiagram('Regras Avançadas');
    diagram = addEntity(diagram, { id: 'e_a', name: 'EntA', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_b', name: 'EntB', position: { x: 100, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_fraca', name: 'Dependente', kind: 'weak', position: { x: 200, y: 0 } });

    diagram = addAttribute(diagram, {
      id: 'a_fraca_id',
      ownerId: 'e_fraca',
      ownerKind: 'entity',
      name: 'num',
      isIdentifier: true,
      position: { x: 200, y: -40 },
    });

    // Relacionamento identificador sem proprietária (1,1)
    diagram = addRelationship(diagram, {
      id: 'r_dep',
      name: 'Depende',
      identifying: true,
      position: { x: 150, y: 80 },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_dep',
      entityId: 'e_a',
      cardinality: { min: '0', max: 'n' },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_dep',
      entityId: 'e_fraca',
      cardinality: { min: '0', max: 'n' },
    });

    // Ciclo indireto A -> B -> A
    diagram = addSpecialization(diagram, {
      id: 's_ab',
      parentEntityId: 'e_a',
      childEntityIds: ['e_b'],
      position: { x: 50, y: 40 },
    });
    diagram = addSpecialization(diagram, {
      id: 's_ba',
      parentEntityId: 'e_b',
      childEntityIds: ['e_a'],
      position: { x: 50, y: 80 },
    });

    const codes = validateDiagram(diagram).map((i) => i.code);
    expect(codes).toContain('SPECIALIZATION_CYCLE');
    expect(codes).toContain('WEAK_ENTITY_OWNER_CARDINALITY');
    expect(codes).toContain('INVALID_IDENTIFIER_OWNER');
  });

  it('aceita cadeia de entidades fracas (Prédio -> Andar -> Sala) e alerta chave parcial/identificador inválidos', () => {
    let diagram = createEmptyDiagram('Cadeia Fraca');
    diagram = addEntity(diagram, { id: 'e_predio', name: 'Prédio', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_andar', name: 'Andar', kind: 'weak', position: { x: 200, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_sala', name: 'Sala', kind: 'weak', position: { x: 400, y: 0 } });

    diagram = addAttribute(diagram, {
      id: 'a_predio_id',
      ownerId: 'e_predio',
      ownerKind: 'entity',
      name: 'id_predio',
      isIdentifier: true,
      position: { x: 0, y: -40 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_predio_parcial_errado',
      ownerId: 'e_predio',
      ownerKind: 'entity',
      name: 'sigla',
      isPartialKey: true,
      position: { x: 40, y: -40 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_andar_num',
      ownerId: 'e_andar',
      ownerKind: 'entity',
      name: 'num_andar',
      isPartialKey: true,
      position: { x: 200, y: -40 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_sala_num',
      ownerId: 'e_sala',
      ownerKind: 'entity',
      name: 'num_sala',
      isPartialKey: true,
      position: { x: 400, y: -40 },
    });

    diagram = addRelationship(diagram, { id: 'r1', name: 'Contem', identifying: true, position: { x: 100, y: 0 } });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r1',
      entityId: 'e_predio',
      cardinality: { min: '1', max: '1' },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r1',
      entityId: 'e_andar',
      cardinality: { min: '1', max: 'n' },
    });

    diagram = addRelationship(diagram, { id: 'r2', name: 'Possui', identifying: true, position: { x: 300, y: 0 } });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r2',
      entityId: 'e_andar',
      cardinality: { min: '1', max: '1' },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r2',
      entityId: 'e_sala',
      cardinality: { min: '1', max: 'n' },
    });

    const codes = validateDiagram(diagram).map((i) => i.code);
    expect(codes).not.toContain('WEAK_ENTITY_OWNER_CARDINALITY');
    expect(codes).toContain('INVALID_PARTIAL_KEY_OWNER');
  });

  it('detecta relacionamento identificador sem fraca, ciclo fechado de fracas e composto com 1 filho', () => {
    let diagram = createEmptyDiagram('Regras 1.0');
    diagram = addEntity(diagram, { id: 'e_f1', name: 'Forte1', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_f2', name: 'Forte2', position: { x: 200, y: 0 } });
    diagram = addAttribute(diagram, {
      id: 'a_f1_id',
      ownerId: 'e_f1',
      ownerKind: 'entity',
      name: 'id1',
      isIdentifier: true,
      position: { x: 0, y: -40 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_f2_id',
      ownerId: 'e_f2',
      ownerKind: 'entity',
      name: 'id2',
      isIdentifier: true,
      position: { x: 200, y: -40 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_comp',
      ownerId: 'e_f1',
      ownerKind: 'entity',
      name: 'endereco',
      position: { x: 20, y: -60 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_sub1',
      ownerId: 'a_comp',
      ownerKind: 'attribute',
      name: 'rua',
      position: { x: 20, y: -90 },
    });

    diagram = addRelationship(diagram, { id: 'r_ident_err', name: 'IdentErrado', identifying: true, position: { x: 100, y: 0 } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_ident_err', entityId: 'e_f1', cardinality: { min: '1', max: '1' } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_ident_err', entityId: 'e_f2', cardinality: { min: '1', max: 'n' } });

    diagram = addEntity(diagram, { id: 'e_w1', name: 'FracaA', kind: 'weak', position: { x: 0, y: 200 } });
    diagram = addEntity(diagram, { id: 'e_w2', name: 'FracaB', kind: 'weak', position: { x: 200, y: 200 } });
    diagram = addAttribute(diagram, { id: 'a_w1', ownerId: 'e_w1', ownerKind: 'entity', name: 'codA', isPartialKey: true, position: { x: 0, y: 160 } });
    diagram = addAttribute(diagram, { id: 'a_w2', ownerId: 'e_w2', ownerKind: 'entity', name: 'codB', isPartialKey: true, position: { x: 200, y: 160 } });
    diagram = addRelationship(diagram, { id: 'r_wcycle', name: 'CicloFraca', identifying: true, position: { x: 100, y: 200 } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_wcycle', entityId: 'e_w1', cardinality: { min: '1', max: '1' } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_wcycle', entityId: 'e_w2', cardinality: { min: '1', max: '1' } });

    const codes = validateDiagram(diagram).map((i) => i.code);
    expect(codes).toContain('IDENTIFYING_RELATIONSHIP_WITHOUT_WEAK_ENTITY');
    expect(codes).toContain('COMPOSITE_ATTRIBUTE_SINGLE_CHILD');
    expect(codes).toContain('WEAK_ENTITY_NO_IDENTIFYING_REL');
  });

  it('avisa quando chave parcial acumula opcional, multivalorado ou derivado', () => {
    let diagram = createEmptyDiagram('Fraca');
    diagram = addEntity(diagram, { id: 'e_dep', name: 'Dependente', kind: 'weak', position: { x: 0, y: 0 } });
    diagram = addAttribute(diagram, {
      id: 'a_seq',
      ownerId: 'e_dep',
      ownerKind: 'entity',
      name: 'seq',
      position: { x: 0, y: -30 },
    });
    const corrupted = {
      ...diagram,
      attributes: diagram.attributes.map((a) => ({ ...a, isPartialKey: true, isMultivalued: true })),
    };

    const codes = validateDiagram(corrupted).map((issue) => issue.code);
    expect(codes).toContain('CONFLICTING_PARTIAL_KEY_FLAGS');

    const bothFlags = {
      ...diagram,
      attributes: diagram.attributes.map((a) => ({
        ...a,
        isIdentifier: true,
        isPartialKey: true,
        isMultivalued: true,
      })),
    };
    const bothCodes = validateDiagram(bothFlags).map((issue) => issue.code);
    expect(bothCodes).toContain('CONFLICTING_IDENTIFIER_FLAGS');
    expect(bothCodes).not.toContain('CONFLICTING_PARTIAL_KEY_FLAGS');
  });
});
