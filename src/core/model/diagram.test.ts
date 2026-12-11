import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  createEmptyDiagram,
  formatCardinality,
  getAttributesOf,
  getConnectionsOfEntity,
  getEntityById,
  getIdentifierAttributes,
  getRelationshipById,
  type ConceptualDiagram,
} from './diagram.ts';

function createSampleDiagram(): ConceptualDiagram {
  return {
    ...createEmptyDiagram('Loja Online', { id: 'diag_1', now: '2026-12-11T15:00:00.000Z' }),
    entities: [
      { id: 'ent_cliente', name: 'Cliente', kind: 'strong', position: { x: 100, y: 100 } },
      { id: 'ent_pedido', name: 'Pedido', kind: 'strong', position: { x: 400, y: 100 } },
    ],
    attributes: [
      {
        id: 'attr_id',
        ownerId: 'ent_cliente',
        ownerKind: 'entity',
        name: 'id',
        isIdentifier: true,
        isPartialKey: false,
        isMultivalued: false,
        isDerived: false,
        isOptional: false,
        position: { x: 80, y: 40 },
      },
      {
        id: 'attr_nome',
        ownerId: 'ent_cliente',
        ownerKind: 'entity',
        name: 'nome',
        isIdentifier: false,
        isPartialKey: false,
        isMultivalued: false,
        isDerived: false,
        isOptional: false,
        position: { x: 140, y: 40 },
      },
      {
        id: 'attr_data',
        ownerId: 'rel_realiza',
        ownerKind: 'relationship',
        name: 'data',
        isIdentifier: false,
        isPartialKey: false,
        isMultivalued: false,
        isDerived: false,
        isOptional: false,
        position: { x: 250, y: 40 },
      },
    ],
    relationships: [
      {
        id: 'rel_realiza',
        name: 'Realiza',
        identifying: false,
        position: { x: 250, y: 100 },
        connections: [
          { id: 'conn_1', entityId: 'ent_cliente', cardinality: { min: '1', max: '1' } },
          { id: 'conn_2', entityId: 'ent_pedido', cardinality: { min: '0', max: 'n' } },
        ],
      },
    ],
  };
}

describe('diagram model', () => {
  it('cria um diagrama vazio com schemaVersion 1 e listas vazias', () => {
    const diagram = createEmptyDiagram('Sistema Escolar', {
      id: 'diag_1',
      now: '2026-12-11T15:00:00.000Z',
    });

    expect(diagram).toEqual({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: 'diag_1',
      name: 'Sistema Escolar',
      createdAt: '2026-12-11T15:00:00.000Z',
      updatedAt: '2026-12-11T15:00:00.000Z',
      entities: [],
      relationships: [],
      attributes: [],
      specializations: [],
    });
  });

  it('usa nome padrão quando nenhum nome ou apenas espaços são informados', () => {
    expect(createEmptyDiagram().name).toBe('Diagrama sem título');
    expect(createEmptyDiagram('   ').name).toBe('Diagrama sem título');
  });

  it('consulta entidades, relacionamentos, atributos e conexões corretamente', () => {
    const diagram = createSampleDiagram();

    expect(getEntityById(diagram, 'ent_cliente')?.name).toBe('Cliente');
    expect(getEntityById(diagram, 'inexistente')).toBeUndefined();

    expect(getRelationshipById(diagram, 'rel_realiza')?.name).toBe('Realiza');
    expect(getRelationshipById(diagram, 'inexistente')).toBeUndefined();

    expect(getAttributesOf(diagram, 'ent_cliente')).toHaveLength(2);
    expect(getAttributesOf(diagram, 'rel_realiza', 'relationship')).toHaveLength(1);
    expect(getAttributesOf(diagram, 'rel_realiza', 'entity')).toHaveLength(0);

    expect(getIdentifierAttributes(diagram, 'ent_cliente').map((a) => a.name)).toEqual(['id']);
    expect(getIdentifierAttributes(diagram, 'ent_pedido')).toHaveLength(0);

    const refs = getConnectionsOfEntity(diagram, 'ent_cliente');
    expect(refs).toHaveLength(1);
    expect(refs[0]?.relationship.id).toBe('rel_realiza');
    expect(refs[0]?.connection.id).toBe('conn_1');
  });

  it('formata cardinalidades na notação (min,max)', () => {
    expect(formatCardinality({ min: '0', max: '1' })).toBe('(0,1)');
    expect(formatCardinality({ min: '1', max: '1' })).toBe('(1,1)');
    expect(formatCardinality({ min: '0', max: 'n' })).toBe('(0,n)');
    expect(formatCardinality({ min: '1', max: 'n' })).toBe('(1,n)');
  });
});
