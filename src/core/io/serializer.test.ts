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
import { MAX_NOTES_LENGTH, createEmptyDiagram } from '../model/diagram.ts';
import { deserializeDiagram, serializeDiagram } from './serializer.ts';

function buildFullDiagram() {
  let diagram = createEmptyDiagram('Sistema Completo', {
    id: 'diag_full',
    now: '2026-12-11T16:00:00.000Z',
  });
  diagram = addEntity(diagram, { id: 'e_pessoa', name: 'Pessoa', position: { x: 100, y: 50 } });
  diagram = addEntity(diagram, { id: 'e_aluno', name: 'Aluno', position: { x: 100, y: 200 } });
  diagram = addEntity(diagram, {
    id: 'e_dep',
    name: 'Dependente',
    kind: 'weak',
    position: { x: 400, y: 200 },
  });

  diagram = addRelationship(diagram, {
    id: 'r_possui',
    name: 'Possui',
    identifying: true,
    position: { x: 250, y: 200 },
  });
  diagram = connectEntityToRelationship(diagram, {
    id: 'c_1',
    relationshipId: 'r_possui',
    entityId: 'e_aluno',
    cardinality: { min: '1', max: '1' },
    role: 'responsável',
  });
  diagram = connectEntityToRelationship(diagram, {
    id: 'c_2',
    relationshipId: 'r_possui',
    entityId: 'e_dep',
    cardinality: { min: '0', max: 'n' },
  });

  diagram = addEntity(diagram, {
    id: 'e_assoc',
    name: 'Vínculo',
    kind: 'associative',
    associatedRelationshipId: 'r_possui',
    position: { x: 250, y: 200 },
  });

  diagram = addAttribute(diagram, {
    id: 'a_end',
    ownerId: 'e_pessoa',
    ownerKind: 'entity',
    name: 'endereco',
    position: { x: 40, y: 50 },
  });
  diagram = addAttribute(diagram, {
    id: 'a_rua',
    ownerId: 'a_end',
    ownerKind: 'attribute',
    name: 'rua',
    position: { x: 10, y: 20 },
  });

  diagram = addSpecialization(diagram, {
    id: 's_1',
    parentEntityId: 'e_pessoa',
    childEntityIds: ['e_aluno'],
    total: false,
    disjoint: true,
    position: { x: 100, y: 120 },
  });

  return diagram;
}

describe('serializer', () => {
  it('faz round-trip completo preservando todas as entidades, atributos, conexões e especializações', () => {
    const original = buildFullDiagram();
    const json = serializeDiagram(original);
    const parsed = deserializeDiagram(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.diagram).toEqual(original);
    }
  });

  it('rejeita JSON inválido e raiz não-objeto', () => {
    expect(deserializeDiagram('{ invalido')).toEqual({
      ok: false,
      error: 'O arquivo não contém um JSON válido.',
    });

    expect(deserializeDiagram('[]')).toEqual({
      ok: false,
      error: 'A raiz do arquivo precisa ser um objeto JSON.',
    });
  });

  it('rejeita versão de schema incompatível e metadados inválidos', () => {
    const base = buildFullDiagram();
    const wrongVersion = { ...base, schemaVersion: 99 };
    const resultVersion = deserializeDiagram(JSON.stringify(wrongVersion));
    expect(resultVersion.ok).toBe(false);
    if (!resultVersion.ok) {
      expect(resultVersion.error).toContain('schema');
    }

    const missingName = { ...base, name: '   ' };
    const resultMeta = deserializeDiagram(JSON.stringify(missingName));
    expect(resultMeta.ok).toBe(false);
  });

  it('rejeita posições inválidas, enums inválidos e IDs duplicados', () => {
    const base = buildFullDiagram();

    const badPosition = {
      ...base,
      entities: [{ ...base.entities[0]!, position: { x: 'abc', y: 10 } }],
    };
    expect(deserializeDiagram(JSON.stringify(badPosition)).ok).toBe(false);

    const badKind = {
      ...base,
      entities: [{ ...base.entities[0]!, kind: 'unknown' }],
    };
    expect(deserializeDiagram(JSON.stringify(badKind)).ok).toBe(false);

    const duplicateIds = {
      ...base,
      entities: [base.entities[0]!, base.entities[0]!],
    };
    const dupResult = deserializeDiagram(JSON.stringify(duplicateIds));
    expect(dupResult.ok).toBe(false);
    if (!dupResult.ok) {
      expect(dupResult.error).toContain('duplicado');
    }
  });

  it('rejeita referências quebradas entre entidades, relacionamentos, atributos e especializações', () => {
    const base = buildFullDiagram();

    const brokenConn = {
      ...base,
      relationships: [
        {
          ...base.relationships[0]!,
          connections: [
            { id: 'c_bad', entityId: 'e_fantasma', cardinality: { min: '1', max: '1' } },
          ],
        },
      ],
    };
    expect(deserializeDiagram(JSON.stringify(brokenConn)).ok).toBe(false);

    const brokenAttr = {
      ...base,
      attributes: [{ ...base.attributes[0]!, ownerId: 'e_fantasma' }],
    };
    expect(deserializeDiagram(JSON.stringify(brokenAttr)).ok).toBe(false);

    const brokenSpec = {
      ...base,
      specializations: [{ ...base.specializations[0]!, parentEntityId: 'e_fantasma' }],
    };
    expect(deserializeDiagram(JSON.stringify(brokenSpec)).ok).toBe(false);
  });

  it('rejeita ciclos em sub-atributos, especialização inválida, data ruim e arquivo acima de 2 MB', () => {
    const base = buildFullDiagram();

    // Auto-ciclo em sub-atributo
    const selfCycleAttr = {
      ...base,
      attributes: [{ ...base.attributes[0]!, ownerKind: 'attribute', ownerId: base.attributes[0]!.id }],
    };
    const selfCycleRes = deserializeDiagram(JSON.stringify(selfCycleAttr));
    expect(selfCycleRes.ok).toBe(false);
    if (!selfCycleRes.ok) {
      expect(selfCycleRes.error).toContain('Ciclo');
    }

    // Ciclo indireto A -> B -> A em sub-atributos
    const indirectCycle = {
      ...base,
      attributes: [
        { ...base.attributes[0]!, id: 'a_1', ownerKind: 'attribute', ownerId: 'a_2' },
        { ...base.attributes[1]!, id: 'a_2', ownerKind: 'attribute', ownerId: 'a_1' },
      ],
    };
    expect(deserializeDiagram(JSON.stringify(indirectCycle)).ok).toBe(false);

    // Child duplicado em especialização
    const dupChildSpec = {
      ...base,
      specializations: [
        { ...base.specializations[0]!, childEntityIds: ['e_aluno', 'e_aluno'] },
      ],
    };
    expect(deserializeDiagram(JSON.stringify(dupChildSpec)).ok).toBe(false);

    // Data inválida
    const badDate = { ...base, createdAt: 'data-invalida' };
    expect(deserializeDiagram(JSON.stringify(badDate)).ok).toBe(false);

    // Arquivo acima de 2 MB
    const huge = ' '.repeat(2 * 1024 * 1024 + 10);
    expect(deserializeDiagram(huge).ok).toBe(false);
  });

  it('preserva e valida âncoras manuais nas conexões durante serialização', () => {
    const base = buildFullDiagram();
    const withAnchors = {
      ...base,
      relationships: [
        {
          ...base.relationships[0]!,
          connections: [
            {
              ...base.relationships[0]!.connections[0]!,
              entityAnchor: 'top' as const,
              relationshipAnchor: 'right' as const,
            },
            base.relationships[0]!.connections[1]!,
          ],
        },
      ],
    };

    const roundTrip = deserializeDiagram(serializeDiagram(withAnchors));
    expect(roundTrip.ok).toBe(true);
    if (roundTrip.ok) {
      expect(roundTrip.diagram.relationships[0]?.connections[0]?.entityAnchor).toBe('top');
      expect(roundTrip.diagram.relationships[0]?.connections[0]?.relationshipAnchor).toBe('right');
    }

    const invalidAnchor = {
      ...base,
      relationships: [
        {
          ...base.relationships[0]!,
          connections: [
            {
              ...base.relationships[0]!.connections[0]!,
              entityAnchor: 'diagonal',
            },
          ],
        },
      ],
    };
    expect(deserializeDiagram(JSON.stringify(invalidAnchor)).ok).toBe(false);
  });

  it('preserva notes opcionais, aceita BOM UTF-8, serializa compacto e orienta sobre schema futuro', () => {
    let diagram = buildFullDiagram();
    diagram = updateDiagramNotes(diagram, '  Modelo de referência da aula 04  ');
    diagram = addEntity(diagram, {
      id: 'e_nota',
      name: 'Nota',
      position: { x: 20, y: 20 },
      notes: 'Observação da entidade',
    });

    const compact = serializeDiagram(diagram, { pretty: false });
    expect(compact.includes('\n')).toBe(false);

    const withBom = `\uFEFF${compact}`;
    const parsed = deserializeDiagram(withBom);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.diagram.notes).toBe('Modelo de referência da aula 04');
      expect(parsed.diagram.entities.find((e) => e.id === 'e_nota')?.notes).toBe(
        'Observação da entidade',
      );
    }

    const futureVersion = { ...diagram, schemaVersion: 2 };
    const futureRes = deserializeDiagram(JSON.stringify(futureVersion));
    expect(futureRes.ok).toBe(false);
    if (!futureRes.ok) {
      expect(futureRes.error).toContain('versão mais recente');
    }

    const hugeNotes = { ...diagram, notes: 'x'.repeat(MAX_NOTES_LENGTH + 1) };
    expect(deserializeDiagram(JSON.stringify(hugeNotes)).ok).toBe(false);
  });

  it('rejeita coordenadas extremas (1e308), nomes invisíveis/gigantes e valida cadeia profunda em tempo linear', () => {
    const base = buildFullDiagram();

    const extremePos = {
      ...base,
      entities: [{ ...base.entities[0]!, position: { x: 1e308, y: 0 } }],
    };
    expect(deserializeDiagram(JSON.stringify(extremePos)).ok).toBe(false);

    const invisibleName = {
      ...base,
      name: '\u200B\u0000\uFEFF',
    };
    expect(deserializeDiagram(JSON.stringify(invisibleName)).ok).toBe(false);

    const longName = {
      ...base,
      name: 'A'.repeat(250),
    };
    expect(deserializeDiagram(JSON.stringify(longName)).ok).toBe(false);

    // Cadeia de 500 sub-atributos acíclicos deve validar instantaneamente em O(N)
    let chainDiagram = createEmptyDiagram('Cadeia');
    chainDiagram = addEntity(chainDiagram, { id: 'e_root', name: 'Root', position: { x: 0, y: 0 } });
    const chainAttrs: {
      id: string;
      ownerId: string;
      ownerKind: 'entity' | 'attribute';
      name: string;
      isIdentifier: boolean;
      isPartialKey: boolean;
      isMultivalued: boolean;
      isDerived: boolean;
      isOptional: boolean;
      position: { x: number; y: number };
    }[] = [
      {
        id: 'a_0',
        ownerId: 'e_root',
        ownerKind: 'entity',
        name: 'n0',
        isIdentifier: false,
        isPartialKey: false,
        isMultivalued: false,
        isDerived: false,
        isOptional: false,
        position: { x: 10, y: 10 },
      },
    ];
    for (let i = 1; i < 500; i++) {
      chainAttrs.push({
        id: `a_${i}`,
        ownerId: `a_${i - 1}`,
        ownerKind: 'attribute' as const,
        name: `n${i}`,
        isIdentifier: false,
        isPartialKey: false,
        isMultivalued: false,
        isDerived: false,
        isOptional: false,
        position: { x: 10 + i, y: 10 },
      });
    }
    const chainPayload = { ...chainDiagram, attributes: chainAttrs };
    expect(deserializeDiagram(JSON.stringify(chainPayload)).ok).toBe(true);
  });

  it('serializa e valida canvasNotes mantendo retrocompatibilidade quando ausente', () => {
    let diagram = buildFullDiagram();
    diagram = addCanvasNote(diagram, {
      id: 'note_1',
      text: 'Enunciado:\nModele a clínica.',
      position: { x: 500, y: 120 },
      width: 320,
    });

    const parsed = deserializeDiagram(serializeDiagram(diagram));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.diagram.canvasNotes).toHaveLength(1);
      expect(parsed.diagram.canvasNotes?.[0]?.text).toBe('Enunciado:\nModele a clínica.');
      expect(parsed.diagram.canvasNotes?.[0]?.width).toBe(320);
    }

    const badWidth = {
      ...diagram,
      canvasNotes: [{ id: 'n_bad', text: 'Ok', position: { x: 0, y: 0 }, width: 50 }],
    };
    expect(deserializeDiagram(JSON.stringify(badWidth)).ok).toBe(false);

    const emptyText = {
      ...diagram,
      canvasNotes: [{ id: 'n_empty', text: '  \u200B  ', position: { x: 0, y: 0 } }],
    };
    expect(deserializeDiagram(JSON.stringify(emptyText)).ok).toBe(false);
  });

  it('higieniza surrogates órfãos e normaliza notes apenas zero-width para undefined', () => {
    const base = buildFullDiagram();
    const payload = {
      ...base,
      name: `Clínica\uD800 OK`,
      notes: '  \u200B\u200C  ',
      entities: [
        { ...base.entities[0]!, name: `Aluno\uDC00`, notes: 'Obs\uD800 válida\u0007' },
        ...base.entities.slice(1),
      ],
      canvasNotes: [
        { id: 'n_surr', text: 'Nota \uD800 com 😀 emoji', position: { x: 10, y: 10 } },
      ],
    };

    const parsed = deserializeDiagram(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.diagram.name).toBe('Clínica OK');
      expect(parsed.diagram.notes).toBeUndefined();
      expect(parsed.diagram.entities[0]?.name).toBe('Aluno');
      expect(parsed.diagram.entities[0]?.notes).toBe('Obs válida');
      expect(parsed.diagram.canvasNotes?.[0]?.text).toBe('Nota  com 😀 emoji');
    }

    // canvasNotes vazio normaliza para undefined e id duplicado colidindo com entidade é rejeitado
    const emptyArrParsed = deserializeDiagram(JSON.stringify({ ...base, canvasNotes: [] }));
    expect(emptyArrParsed.ok).toBe(true);
    if (emptyArrParsed.ok) {
      expect(emptyArrParsed.diagram.canvasNotes).toBeUndefined();
    }

    const dupIdPayload = {
      ...base,
      canvasNotes: [{ id: base.entities[0]!.id, text: 'Colisão', position: { x: 0, y: 0 } }],
    };
    expect(deserializeDiagram(JSON.stringify(dupIdPayload)).ok).toBe(false);

    // Nome composto apenas por surrogate órfão e IDs com controle/zero-width/surrogate são rejeitados
    expect(
      deserializeDiagram(
        JSON.stringify({ ...base, entities: [{ ...base.entities[0]!, name: '\uD800' }, ...base.entities.slice(1)] }),
      ).ok,
    ).toBe(false);
    expect(
      deserializeDiagram(
        JSON.stringify({ ...base, canvasNotes: [{ id: 'n_bad\u0000', text: 'Ok', position: { x: 0, y: 0 } }] }),
      ).ok,
    ).toBe(false);
    expect(
      deserializeDiagram(
        JSON.stringify({ ...base, canvasNotes: [{ id: 'n_bad\uD800', text: 'Ok', position: { x: 0, y: 0 } }] }),
      ).ok,
    ).toBe(false);
  });

  it('garante invariantes estruturais de entidade associativa e normaliza quebras/espaços em texto de linha única', () => {
    const base = buildFullDiagram();
    const relId = base.relationships[0]!.id;

    // 1. Duas entidades associativas encapsulando o mesmo relacionamento devem ser rejeitadas
    const dupAssociative = {
      ...base,
      entities: [
        ...base.entities,
        {
          id: 'e_assoc_1',
          name: 'Assoc1',
          kind: 'associative',
          associatedRelationshipId: relId,
          position: { x: 300, y: 100 },
        },
        {
          id: 'e_assoc_2',
          name: 'Assoc2',
          kind: 'associative',
          associatedRelationshipId: relId,
          position: { x: 340, y: 140 },
        },
      ],
    };
    const resDup = deserializeDiagram(JSON.stringify(dupAssociative));
    expect(resDup.ok).toBe(false);

    // 2. Entidade associativa participando como ponta do relacionamento que ela mesma encapsula deve ser rejeitada
    const selfConnAssociative = {
      ...base,
      entities: [
        ...base.entities,
        {
          id: 'e_assoc_self',
          name: 'AssocSelf',
          kind: 'associative',
          associatedRelationshipId: relId,
          position: { x: 300, y: 100 },
        },
      ],
      relationships: [
        {
          ...base.relationships[0]!,
          connections: [
            ...base.relationships[0]!.connections,
            {
              id: 'c_self_assoc',
              entityId: 'e_assoc_self',
              cardinality: { min: '1', max: '1' },
            },
          ],
        },
        ...base.relationships.slice(1),
      ],
    };
    const resSelf = deserializeDiagram(JSON.stringify(selfConnAssociative));
    expect(resSelf.ok).toBe(false);

    // 3. associatedRelationshipId com espaços/controle deve ser rejeitado por isValidId
    const badAssocId = {
      ...base,
      entities: [
        ...base.entities,
        {
          id: 'e_assoc_bad_id',
          name: 'AssocBad',
          kind: 'associative',
          associatedRelationshipId: ` ${relId} `,
          position: { x: 300, y: 100 },
        },
      ],
    };
    expect(deserializeDiagram(JSON.stringify(badAssocId)).ok).toBe(false);

    // 4. Quebras de linha e espaços múltiplos em nomes de linha única viram espaço simples
    const multilineNamePayload = {
      ...base,
      name: 'Clínica\n  Médica\t\tCentral',
      entities: [
        { ...base.entities[0]!, name: 'Paciente\r\n   VIP' },
        ...base.entities.slice(1),
      ],
    };
    const resNormalized = deserializeDiagram(JSON.stringify(multilineNamePayload));
    expect(resNormalized.ok).toBe(true);
    if (resNormalized.ok) {
      expect(resNormalized.diagram.name).toBe('Clínica Médica Central');
      expect(resNormalized.diagram.entities[0]?.name).toBe('Paciente VIP');
    }
  });
});
