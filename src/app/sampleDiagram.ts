import {
  addAttribute,
  addEntity,
  addRelationship,
  connectEntityToRelationship,
  createEmptyDiagram,
  type ConceptualDiagram,
} from '../core/index.ts';

/**
 * Monta o diagrama inicial de boas-vindas (Loja Online) pronto para edição no canvas.
 */
export function createStarterDiagram(): ConceptualDiagram {
  const now = '2026-12-11T16:00:00.000Z';
  let diagram = createEmptyDiagram('Exemplo — Loja Online', {
    id: 'diag_starter_loja',
    now,
  });

  diagram = addEntity(
    diagram,
    { id: 'ent_cliente', name: 'Cliente', kind: 'strong', position: { x: 160, y: 180 } },
    now,
  );
  diagram = addAttribute(
    diagram,
    {
      id: 'attr_cli_id',
      ownerId: 'ent_cliente',
      ownerKind: 'entity',
      name: 'id',
      isIdentifier: true,
      position: { x: 120, y: 100 },
    },
    now,
  );
  diagram = addAttribute(
    diagram,
    {
      id: 'attr_cli_nome',
      ownerId: 'ent_cliente',
      ownerKind: 'entity',
      name: 'nome',
      position: { x: 200, y: 100 },
    },
    now,
  );

  diagram = addEntity(
    diagram,
    { id: 'ent_pedido', name: 'Pedido', kind: 'strong', position: { x: 640, y: 180 } },
    now,
  );
  diagram = addAttribute(
    diagram,
    {
      id: 'attr_ped_num',
      ownerId: 'ent_pedido',
      ownerKind: 'entity',
      name: 'numero',
      isIdentifier: true,
      position: { x: 600, y: 100 },
    },
    now,
  );
  diagram = addAttribute(
    diagram,
    {
      id: 'attr_ped_data',
      ownerId: 'ent_pedido',
      ownerKind: 'entity',
      name: 'data',
      position: { x: 680, y: 100 },
    },
    now,
  );

  diagram = addRelationship(
    diagram,
    { id: 'rel_realiza', name: 'Realiza', identifying: false, position: { x: 400, y: 180 } },
    now,
  );
  diagram = connectEntityToRelationship(
    diagram,
    {
      id: 'conn_cli_realiza',
      relationshipId: 'rel_realiza',
      entityId: 'ent_cliente',
      cardinality: { min: '1', max: '1' },
    },
    now,
  );
  diagram = connectEntityToRelationship(
    diagram,
    {
      id: 'conn_ped_realiza',
      relationshipId: 'rel_realiza',
      entityId: 'ent_pedido',
      cardinality: { min: '0', max: 'n' },
    },
    now,
  );

  return diagram;
}
