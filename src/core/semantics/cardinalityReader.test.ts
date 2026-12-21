import { describe, expect, it } from 'vitest';
import {
  addEntity,
  addRelationship,
  connectEntityToRelationship,
} from '../commands/commands.ts';
import { createEmptyDiagram } from '../model/diagram.ts';
import {
  describeCardinality,
  readDiagramCardinalities,
  readRelationshipCardinalities,
} from './cardinalityReader.ts';

describe('cardinalityReader', () => {
  it('descreve os quatro pares padrão de cardinalidade em português (padrão Heuser)', () => {
    expect(describeCardinality({ min: '0', max: '1' })).toBe('no máximo 1 ocorrência');
    expect(describeCardinality({ min: '1', max: '1' })).toBe('1 única ocorrência');
    expect(describeCardinality({ min: '0', max: 'n' })).toBe('nenhuma ou várias ocorrências');
    expect(describeCardinality({ min: '1', max: 'n' })).toBe('1 ou mais ocorrências');
  });

  it('lê relacionamento binário na convenção Heuser (look-across)', () => {
    let diagram = createEmptyDiagram('Loja');
    diagram = addEntity(diagram, { id: 'e_cli', name: 'Cliente', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_ped', name: 'Pedido', position: { x: 200, y: 0 } });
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

    const reading = readRelationshipCardinalities(diagram, 'r_realiza');
    expect(reading?.sentences).toEqual([
      'Cada ocorrência de Cliente pode estar associada a várias ocorrências (ou a nenhuma) de Pedido em "Realiza".',
      'Cada ocorrência de Pedido está associada, obrigatoriamente, a 1 única ocorrência de Cliente em "Realiza".',
    ]);
  });

  it('inclui papéis em auto-relacionamentos sem parênteses consecutivos', () => {
    let diagram = createEmptyDiagram('Empresa');
    diagram = addEntity(diagram, { id: 'e_func', name: 'Funcionário', position: { x: 0, y: 0 } });
    diagram = addRelationship(diagram, { id: 'r_ger', name: 'Gerencia', position: { x: 100, y: 0 } });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_ger',
      entityId: 'e_func',
      cardinality: { min: '0', max: '1' },
      role: 'gerente',
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_ger',
      entityId: 'e_func',
      cardinality: { min: '0', max: 'n' },
      role: 'subordinado',
    });

    const reading = readRelationshipCardinalities(diagram, 'r_ger');
    expect(reading?.sentences).toEqual([
      'Cada ocorrência de Funcionário (como gerente) pode estar associada a várias ocorrências (ou a nenhuma) de Funcionário (como subordinado) em "Gerencia".',
      'Cada ocorrência de Funcionário (como subordinado) pode estar associada a no máximo 1 ocorrência de Funcionário (como gerente) em "Gerencia".',
    ]);
  });

  it('gera leituras para relacionamento ternário e ignora incompletos no resumo geral', () => {
    let diagram = createEmptyDiagram('Universidade');
    diagram = addEntity(diagram, { id: 'e_prof', name: 'Professor', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_disc', name: 'Disciplina', position: { x: 100, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_turma', name: 'Turma', position: { x: 200, y: 0 } });

    diagram = addRelationship(diagram, { id: 'r_min', name: 'Ministra', position: { x: 100, y: 100 } });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_min',
      entityId: 'e_prof',
      cardinality: { min: '1', max: '1' },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_min',
      entityId: 'e_disc',
      cardinality: { min: '1', max: 'n' },
    });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_min',
      entityId: 'e_turma',
      cardinality: { min: '0', max: 'n' },
    });

    // Relacionamento incompleto (1 conexão)
    diagram = addRelationship(diagram, { id: 'r_solto', name: 'Solto', position: { x: 0, y: 200 } });
    diagram = connectEntityToRelationship(diagram, {
      relationshipId: 'r_solto',
      entityId: 'e_prof',
      cardinality: { min: '0', max: '1' },
    });

    expect(readRelationshipCardinalities(diagram, 'inexistente')).toBeUndefined();
    expect(readRelationshipCardinalities(diagram, 'r_solto')?.sentences).toEqual([]);

    const ternario = readRelationshipCardinalities(diagram, 'r_min');
    expect(ternario?.sentences).toEqual([
      'Para cada combinação de Disciplina e Turma, "Ministra" associa, obrigatoriamente, 1 única ocorrência de Professor.',
      'Para cada combinação de Professor e Turma, "Ministra" associa, obrigatoriamente, 1 ou mais ocorrências de Disciplina.',
      'Para cada combinação de Professor e Disciplina, "Ministra" pode associar várias ocorrências (ou nenhuma) de Turma.',
    ]);

    const all = readDiagramCardinalities(diagram);
    expect(all.map((r) => r.relationshipId)).toEqual(['r_min']);
  });

  it('enumera corretamente relacionamentos quaternários com vírgula e "e"', () => {
    let diagram = createEmptyDiagram('Logística');
    diagram = addEntity(diagram, { id: 'e_1', name: 'Motorista', position: { x: 0, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_2', name: 'Caminhão', position: { x: 100, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_3', name: 'Rota', position: { x: 200, y: 0 } });
    diagram = addEntity(diagram, { id: 'e_4', name: 'Carga', position: { x: 300, y: 0 } });
    diagram = addRelationship(diagram, { id: 'r_transp', name: 'Transporta', position: { x: 150, y: 100 } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_transp', entityId: 'e_1', cardinality: { min: '0', max: '1' } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_transp', entityId: 'e_2', cardinality: { min: '1', max: '1' } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_transp', entityId: 'e_3', cardinality: { min: '1', max: 'n' } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_transp', entityId: 'e_4', cardinality: { min: '0', max: 'n' } });

    const reading = readRelationshipCardinalities(diagram, 'r_transp');
    expect(reading?.sentences[0]).toBe(
      'Para cada combinação de Caminhão, Rota e Carga, "Transporta" pode associar no máximo 1 ocorrência de Motorista.',
    );
  });

  it('desambigua auto-relacionamento sem papéis preenchidos', () => {
    let diagram = createEmptyDiagram('Auto');
    diagram = addEntity(diagram, { id: 'e_p', name: 'Pessoa', position: { x: 0, y: 0 } });
    diagram = addRelationship(diagram, { id: 'r_ind', name: 'Indica', position: { x: 100, y: 0 } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_ind', entityId: 'e_p', cardinality: { min: '0', max: '1' } });
    diagram = connectEntityToRelationship(diagram, { relationshipId: 'r_ind', entityId: 'e_p', cardinality: { min: '0', max: 'n' } });

    const reading = readRelationshipCardinalities(diagram, 'r_ind');
    expect(reading?.sentences[0]).toContain('Pessoa (1ª participação)');
    expect(reading?.sentences[0]).toContain('Pessoa (2ª participação)');
  });
});
