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
import {
  buildDiagramScene,
  clampCanvasNoteWidth,
  computeCanvasNoteHeight,
  findNodesInBox,
  wrapCanvasNoteLines,
} from './scene.ts';

describe('notas redimensionáveis', () => {
  it('aplica resolveNoteWidth com clamp e calcula altura coerente com a cena', () => {
    let diagram = createEmptyDiagram('Notas');
    diagram = addCanvasNote(diagram, {
      id: 'n1',
      text: 'Uma nota com texto razoavelmente longo para quebrar em várias linhas quando estreita.',
      position: { x: 0, y: 0 },
    });
    const wide = buildDiagramScene(diagram, undefined, () => 480).notes[0]!;
    const narrow = buildDiagramScene(diagram, undefined, () => 100).notes[0]!;
    expect(wide.width).toBe(480);
    expect(narrow.width).toBe(160);
    expect(narrow.height).toBeGreaterThanOrEqual(wide.height);
    expect(narrow.height).toBe(computeCanvasNoteHeight(diagram.canvasNotes![0]!.text, 160));
    expect(clampCanvasNoteWidth(Number.NaN)).toBe(240);
  });
});

describe('buildDiagramScene', () => {
  it('retorna fallback seguro de bounding box para diagrama vazio', () => {
    const scene = buildDiagramScene(createEmptyDiagram('Vazio'));
    expect(scene.bounds.isEmpty).toBe(true);
    expect(scene.bounds.width).toBe(320);
    expect(scene.bounds.height).toBe(180);
  });

  it('inclui pirulitos à esquerda e à direita com sufixo (0,n) no bounding box', () => {
    let diagram = createEmptyDiagram('Pirulitos');
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 300, y: 200 } });
    diagram = addAttribute(diagram, {
      id: 'a_left',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'telefone_residencial',
      isOptional: true,
      isMultivalued: true,
      position: { x: 160, y: 200 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_right',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'endereco_cobranca',
      position: { x: 440, y: 200 },
    });

    const scene = buildDiagramScene(diagram);
    expect(scene.bounds.isEmpty).toBe(false);
    // Texto à esquerda ultrapassa bastante attrPos.x = 160
    expect(scene.bounds.minX).toBeLessThan(20);
    // Texto à direita ultrapassa bastante attrPos.x = 440
    expect(scene.bounds.maxX).toBeGreaterThan(560);
  });

  it('cobre moldura da entidade associativa, extremos da Bézier de auto-relacionamento, role e rótulo (t,e)', () => {
    let diagram = createEmptyDiagram('Casos Completos');
    diagram = addEntity(diagram, { id: 'e_func', name: 'Funcionário', position: { x: 100, y: 100 } });
    diagram = addEntity(diagram, { id: 'e_sub', name: 'Gerente', position: { x: 100, y: 300 } });
    diagram = addRelationship(diagram, {
      id: 'r_sup',
      name: 'Supervisiona',
      position: { x: 340, y: 100 },
    });
    diagram = connectEntityToRelationship(diagram, {
      id: 'c1',
      relationshipId: 'r_sup',
      entityId: 'e_func',
      cardinality: { min: '0', max: '1' },
      role: 'supervisor',
    });
    diagram = connectEntityToRelationship(diagram, {
      id: 'c2',
      relationshipId: 'r_sup',
      entityId: 'e_func',
      cardinality: { min: '0', max: 'n' },
      role: 'subordinado',
    });
    diagram = addEntity(diagram, {
      id: 'e_assoc',
      name: 'Supervisão',
      kind: 'associative',
      associatedRelationshipId: 'r_sup',
      position: { x: 9999, y: 9999 }, // posição obsoleta deve ser ignorada
    });
    diagram = addSpecialization(diagram, {
      id: 's1',
      parentEntityId: 'e_func',
      childEntityIds: ['e_sub'],
      total: true,
      disjoint: true,
      position: { x: 100, y: 200 },
    });

    const scene = buildDiagramScene(diagram);
    expect(scene.linkedAssociativeEntities).toHaveLength(1);
    expect(scene.linkedAssociativeEntities[0]?.pos).toEqual({ x: 340, y: 100 });
    expect(scene.bounds.maxX).toBeLessThan(1000); // não usou o 9999 obsoleto
    expect(scene.connections).toHaveLength(2);
    expect(scene.connections.every((c) => Boolean(c.pathD))).toBe(true);
    expect(scene.specializations[0]?.constraintLabel).toBe('(t,e)');
  });

  it('findNodesInBox seleciona nós que intersectam a área independente da direção do arraste', () => {
    let diagram = createEmptyDiagram('Area');
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 100, y: 100 } });
    diagram = addEntity(diagram, { id: 'e2', name: 'Pedido', position: { x: 500, y: 400 } });
    diagram = addAttribute(diagram, {
      id: 'a1',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'cpf',
      position: { x: 100, y: 30 },
    });

    const scene = buildDiagramScene(diagram);
    // Arraste invertido (da direita-baixo para esquerda-cima) cobrindo apenas e1 e a1
    const hits = findNodesInBox(scene, { minX: 200, minY: 160, maxX: 0, maxY: 0 });
    expect(hits).toEqual(
      expect.arrayContaining([
        { kind: 'entity', id: 'e1' },
        { kind: 'attribute', id: 'a1' },
      ]),
    );
    expect(hits.some((h) => h.id === 'e2')).toBe(false);

    // Área vazia retorna []
    expect(findNodesInBox(scene, { minX: -500, minY: -500, maxX: -400, maxY: -400 })).toEqual([]);

    // Cobre relacionamentos, especializações e entidades associativas vinculadas
    let rich = createEmptyDiagram('Todos os Tipos');
    rich = addEntity(rich, { id: 'e_p', name: 'Pessoa', position: { x: 100, y: 100 } });
    rich = addEntity(rich, { id: 'e_f', name: 'Aluno', position: { x: 100, y: 300 } });
    rich = addRelationship(rich, { id: 'r1', name: 'Matricula', position: { x: 320, y: 100 } });
    rich = addEntity(rich, {
      id: 'e_assoc',
      name: 'Inscricao',
      kind: 'associative',
      associatedRelationshipId: 'r1',
      position: { x: 320, y: 100 },
    });
    rich = addSpecialization(rich, {
      id: 's1',
      parentEntityId: 'e_p',
      childEntityIds: ['e_f'],
      position: { x: 100, y: 200 },
    });

    const richScene = buildDiagramScene(rich);
    const richHits = findNodesInBox(richScene, { minX: 50, minY: 50, maxX: 420, maxY: 230 });
    expect(richHits).toEqual(
      expect.arrayContaining([
        { kind: 'entity', id: 'e_p' },
        { kind: 'entity', id: 'e_assoc' },
        { kind: 'relationship', id: 'r1' },
        { kind: 'specialization', id: 's1' },
      ]),
    );
    expect(richHits.some((h) => h.id === 'e_f')).toBe(false);
  });

  it('inclui canvasNotes na cena, no bounding box, na quebra de linhas e em findNodesInBox', () => {
    const wrapped = wrapCanvasNoteLines('Exercício 01:\nPalavraMuitoLongaSemEspacoQueDeveQuebrar', 14);
    expect(wrapped.length).toBeGreaterThanOrEqual(3);

    let diagram = createEmptyDiagram('Com Nota');
    diagram = addCanvasNote(diagram, {
      id: 'n1',
      text: 'Nota de aula sobre cardinalidades.',
      position: { x: 200, y: 150 },
      width: 240,
    });

    const scene = buildDiagramScene(diagram);
    expect(scene.notes).toHaveLength(1);
    expect(scene.bounds.isEmpty).toBe(false);
    expect(findNodesInBox(scene, { minX: 150, minY: 120, maxX: 250, maxY: 180 })).toEqual([
      { kind: 'note', id: 'n1' },
    ]);

    // Largura não finita (NaN) deve cair para DEFAULT_CANVAS_NOTE_WIDTH (240) sem propagar NaN
    const nanDiagram = {
      ...diagram,
      canvasNotes: [
        {
          ...diagram.canvasNotes![0]!,
          width: Number.NaN,
        },
      ],
    };
    const nanScene = buildDiagramScene(nanDiagram);
    expect(nanScene.notes[0]?.width).toBe(240);
    expect(Number.isFinite(nanScene.bounds.width)).toBe(true);
    expect(Number.isFinite(nanScene.bounds.height)).toBe(true);

    // Fallback de texto vazio/espaços e truncamento com reticências acima de 24 linhas
    expect(wrapCanvasNoteLines('   \n  ', 20)).toEqual(['Nota']);
    const manyLines = Array.from({ length: 30 }, (_, i) => `Linha ${i + 1} completa`).join('\n');
    const truncated = wrapCanvasNoteLines(manyLines, 16, 24);
    expect(truncated).toHaveLength(24);
    expect(truncated[23]?.endsWith('…')).toBe(true);
  });

  it('gera hastes ortogonais em L acima da entidade e garfo ortogonal para atributos compostos', () => {
    let diagram = createEmptyDiagram('Escadinha');
    diagram = addEntity(diagram, { id: 'e1', name: 'Cliente', position: { x: 160, y: 180 } });
    diagram = addAttribute(diagram, {
      id: 'a_id',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'id',
      isIdentifier: true,
      position: { x: 112, y: 100 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_end',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'endereco',
      position: { x: 124, y: 124 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_rua',
      ownerId: 'a_end',
      ownerKind: 'attribute',
      name: 'rua',
      position: { x: 240, y: 112 },
    });

    const scene = buildDiagramScene(diagram);
    const idItem = scene.attributes.find((a) => a.attribute.id === 'a_id')!;
    const endItem = scene.attributes.find((a) => a.attribute.id === 'a_end')!;
    const ruaItem = scene.attributes.find((a) => a.attribute.id === 'a_rua')!;

    // Haste em L com 3 vértices (topo -> cotovelo -> bolinha) e rótulo sempre à direita (┌─● id)
    expect(idItem.stemPoints.split(' ')).toHaveLength(3);
    expect(idItem.anchor.y).toBe(150);
    expect(idItem.labelOnLeft).toBe(false);

    // Atributo composto eleva o rótulo acima do galho horizontal (textY < pos.y)
    expect(endItem.textY).toBeLessThan(endItem.pos.y);
    // Sub-atributo usa garfo ortogonal de 4 pontos
    expect(ruaItem.stemPoints.split(' ')).toHaveLength(4);

    // Atributo de relacionamento encapsulado por associativa ancora na borda externa da moldura
    let assocDiag = createEmptyDiagram('AssocAttr');
    assocDiag = addRelationship(assocDiag, { id: 'r1', name: 'Matricula', position: { x: 300, y: 200 } });
    assocDiag = addEntity(assocDiag, {
      id: 'e_assoc',
      name: 'Inscricao',
      kind: 'associative',
      associatedRelationshipId: 'r1',
      position: { x: 300, y: 200 },
    });
    assocDiag = addAttribute(assocDiag, {
      id: 'a_rel',
      ownerId: 'r1',
      ownerKind: 'relationship',
      name: 'data',
      position: { x: 230, y: 110 },
    });
    const assocScene = buildDiagramScene(assocDiag);
    const assocBox = assocScene.linkedAssociativeEntities[0]!;
    const relAttr = assocScene.attributes.find((a) => a.attribute.id === 'a_rel')!;
    expect(relAttr.anchor.y).toBe(assocBox.top);
  });

  it('protege wrapCanvasNoteLines contra maxLines<=0, preserva emojis compostos e trunca displayName longo', () => {
    expect(wrapCanvasNoteLines('Linha 1\nLinha 2', 20, 0)).toHaveLength(1);
    const wrappedFlags = wrapCanvasNoteLines('🇧🇷'.repeat(12), 12, 4);
    // Nenhuma linha deve conter half-flag solto
    for (const line of wrappedFlags) {
      expect(line.length % 4).toBe(0);
    }

    let longDiag = createEmptyDiagram('NomesLongos');
    const longName = 'DepartamentoDeEngenhariaDeSoftwareCorporativoInternacional';
    longDiag = addEntity(longDiag, { id: 'e_long', name: longName, position: { x: 200, y: 200 } });
    const scene = buildDiagramScene(longDiag);
    expect(scene.standaloneEntities[0]!.displayName.endsWith('…')).toBe(true);
    expect(scene.standaloneEntities[0]!.entity.name).toBe(longName);
  });

  it('gera cena Peter Chen com elipses, sublinhado tracejado de chave parcial, círculo d/s e seleção por área na borda da elipse', () => {
    let diagram = createEmptyDiagram('ChenScene');
    diagram = addEntity(diagram, { id: 'e1', name: 'Apartamento', kind: 'weak', position: { x: 200, y: 240 } });
    diagram = addEntity(diagram, { id: 'e2', name: 'Subtipo', position: { x: 200, y: 460 } });
    diagram = addSpecialization(diagram, {
      id: 's1',
      parentEntityId: 'e1',
      childEntityIds: ['e2'],
      total: true,
      disjoint: false,
      position: { x: 200, y: 350 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_pk',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'numero_apto',
      isPartialKey: true,
      position: { x: 200, y: 120 },
    });
    diagram = addAttribute(diagram, {
      id: 'a_tel',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'telefone',
      isMultivalued: true,
      isOptional: true,
      position: { x: 380, y: 120 },
    });

    const scene = buildDiagramScene(diagram, undefined, undefined, 'chen');
    expect(scene.notation).toBe('chen');

    const pkItem = scene.attributes.find((a) => a.attribute.id === 'a_pk')!;
    const telItem = scene.attributes.find((a) => a.attribute.id === 'a_tel')!;
    expect(pkItem.ellipseRx).toBeGreaterThanOrEqual(44);
    expect(pkItem.ellipseRy).toBe(20);
    expect(pkItem.partialKeyUnderline).toBeDefined();
    expect(pkItem.partialKeyUnderline!.x2).toBeGreaterThan(pkItem.partialKeyUnderline!.x1);
    expect(pkItem.stemPoints.split(' ')).toHaveLength(2);

    // Atributo opcional multivalorado preserva sufixo (0,n) em Chen
    expect(telItem.suffix).toBe(' (0,n)');

    // Especialização em Chen usa símbolo 's' (sobreposta) e círculo
    const specItem = scene.specializations[0]!;
    expect(specItem.chenSymbol).toBe('s');
    expect(specItem.circleRadius).toBe(20);

    // findNodesInBox detecta a borda direita da elipse (além do raio de 6px de Heuser)
    const edgeX = pkItem.pos.x + pkItem.ellipseRx - 4;
    const hits = findNodesInBox(scene, {
      minX: edgeX - 2,
      minY: pkItem.pos.y - 2,
      maxX: edgeX + 2,
      maxY: pkItem.pos.y + 2,
    });
    expect(hits.some((h) => h.kind === 'attribute' && h.id === 'a_pk')).toBe(true);
  });
});
