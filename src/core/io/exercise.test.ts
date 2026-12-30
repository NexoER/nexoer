import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addEntity,
  addRelationship,
  buildStudentExerciseDiagram,
  clearExercise,
  clearExerciseReferenceDiagram,
  connectEntityToRelationship,
  createEmptyDiagram,
  createHistory,
  deserializeDiagram,
  pushHistory,
  renderDataDictionaryMarkdown,
  serializeDiagram,
  setExercise,
  setExerciseReferenceDiagram,
  undoHistory,
  validateDiagram,
} from '../index.ts';
import {
  createSampleExerciseDiagram,
  createSampleExerciseReference,
} from '../../app/sampleExercise.ts';

describe('modo exercício — comandos, serialização e invariantes anti-vazamento', () => {
  it('persiste e restaura exercício em modo assessment e self-study com globalIds isolados', () => {
    let teacher = createEmptyDiagram('Gabarito Loja');
    teacher = addEntity(teacher, { id: 'shared_ent_1', name: 'Cliente', position: { x: 100, y: 100 } });
    teacher = setExercise(teacher, {
      title: 'Lista 01 — Loja',
      author: 'Prof. Carla',
      prompt: 'Modele a entidade Cliente com CPF e nome.',
      mode: 'self-study',
    });
    teacher = setExerciseReferenceDiagram(teacher, teacher);

    const json = serializeDiagram(teacher);
    const parsed = deserializeDiagram(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.diagram.exercise?.title).toBe('Lista 01 — Loja');
    expect(parsed.diagram.exercise?.author).toBe('Prof. Carla');
    expect(parsed.diagram.exercise?.mode).toBe('self-study');
    expect(parsed.diagram.exercise?.referenceDiagram?.entities[0]?.id).toBe('shared_ent_1');
    expect(parsed.diagram.exercise?.referenceDiagram?.exercise).toBeUndefined();
  });

  it('remove referenceDiagram ao mudar modo para assessment e rejeita arquivo adulterado (fail-closed)', () => {
    let d = createEmptyDiagram('Prova');
    d = addEntity(d, { name: 'Pedido', position: { x: 0, y: 0 } });
    d = setExercise(d, {
      title: 'Prova 1',
      prompt: 'Modele Pedido.',
      mode: 'self-study',
    });
    d = setExerciseReferenceDiagram(d, d);
    expect(d.exercise?.referenceDiagram).toBeDefined();

    // Camada 1: comando remove gabarito ao mudar para assessment
    const asAssessment = setExercise(d, {
      title: 'Prova 1',
      prompt: 'Modele Pedido.',
      mode: 'assessment',
    });
    expect(asAssessment.exercise?.referenceDiagram).toBeUndefined();

    // Camada 2: serializeDiagram nunca vaza referenceDiagram se mode === 'assessment'
    const forcedBad = {
      ...d,
      exercise: {
        ...d.exercise!,
        mode: 'assessment' as const,
      },
    };
    const serialized = serializeDiagram(forcedBad);
    expect(serialized).not.toContain('referenceDiagram');

    // Camada 3: deserializeDiagram rejeita JSON adulterado com mode assessment + referenceDiagram
    const rawTampered = JSON.parse(serializeDiagram(d));
    rawTampered.exercise.mode = 'assessment';
    const tamperedResult = deserializeDiagram(JSON.stringify(rawTampered));
    expect(tamperedResult.ok).toBe(false);
  });

  it('rejeita recursão de exercise aninhado dentro de referenceDiagram', () => {
    let d = createEmptyDiagram('Teste');
    d = setExercise(d, {
      title: 'Ex',
      prompt: 'Enunciado',
      mode: 'self-study',
    });
    d = setExerciseReferenceDiagram(d, d);

    const raw = JSON.parse(serializeDiagram(d));
    raw.exercise.referenceDiagram.exercise = {
      title: 'Aninhado',
      prompt: 'Não permitido',
      mode: 'assessment',
    };
    const result = deserializeDiagram(JSON.stringify(raw));
    expect(result.ok).toBe(false);
  });

  it('buildStudentExerciseDiagram gera arquivo limpo (blank, entities-only e copy) sem vazar gabarito em avaliação', () => {
    let teacher = createEmptyDiagram('Gabarito');
    teacher = addEntity(teacher, { id: 'e1', name: 'Aluno', position: { x: 0, y: 0 } });
    teacher = addEntity(teacher, { id: 'e2', name: 'Curso', position: { x: 300, y: 0 } });
    teacher = addRelationship(teacher, { id: 'r1', name: 'Matricula', position: { x: 150, y: 0 } });
    teacher = connectEntityToRelationship(teacher, {
      relationshipId: 'r1',
      entityId: 'e1',
      cardinality: { min: '0', max: 'n' },
    });
    teacher = connectEntityToRelationship(teacher, {
      relationshipId: 'r1',
      entityId: 'e2',
      cardinality: { min: '0', max: 'n' },
    });
    teacher = addEntity(teacher, {
      id: 'e3',
      name: 'Inscricao',
      kind: 'associative',
      associatedRelationshipId: 'r1',
      position: { x: 150, y: 0 },
    });
    teacher = addAttribute(teacher, {
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'id',
      isIdentifier: true,
      position: { x: 0, y: -60 },
    });

    const exercise = {
      title: 'Avaliação N1',
      prompt: 'Modele Aluno e Curso.',
      mode: 'assessment' as const,
    };

    const blank = buildStudentExerciseDiagram(teacher, {
      starter: 'blank',
      includeReference: false,
      exercise,
    });
    expect(blank?.entities).toHaveLength(0);
    expect(blank?.exercise?.mode).toBe('assessment');
    expect(blank?.exercise?.referenceDiagram).toBeUndefined();
    expect(deserializeDiagram(serializeDiagram(blank!)).ok).toBe(true);

    const entitiesOnly = buildStudentExerciseDiagram(teacher, {
      starter: 'entities-only',
      includeReference: false,
      exercise,
    });
    expect(entitiesOnly?.entities).toHaveLength(3);
    expect(entitiesOnly?.relationships).toHaveLength(0);
    expect(entitiesOnly?.attributes).toHaveLength(0);
    // Associativa sem relacionamento é convertida para strong para manter invariante referencial
    expect(entitiesOnly?.entities.find((e) => e.id === 'e3')?.kind).toBe('strong');
    expect(deserializeDiagram(serializeDiagram(entitiesOnly!)).ok).toBe(true);

    const selfStudy = buildStudentExerciseDiagram(teacher, {
      starter: 'copy',
      includeReference: true,
      exercise,
    });
    expect(selfStudy?.exercise?.mode).toBe('self-study');
    expect(selfStudy?.exercise?.referenceDiagram?.entities).toHaveLength(3);
    expect(deserializeDiagram(serializeDiagram(selfStudy!)).ok).toBe(true);
  });

  it('suporta undo/redo em comandos de exercício e não vaza gabarito no Dicionário de Dados', () => {
    const initial = createEmptyDiagram('Base');
    let history = createHistory(initial);
    const withEx = setExercise(history.present, {
      title: 'Ex *1*',
      prompt: 'Enunciado <script>alert(1)</script>',
      mode: 'self-study',
    });
    history = pushHistory(history, withEx);
    const withRef = setExerciseReferenceDiagram(history.present, {
      ...createEmptyDiagram('SEGREDO_GABARITO'),
    });
    history = pushHistory(history, withRef);

    const md = renderDataDictionaryMarkdown(history.present);
    expect(md).toContain('Ex \\*1\\*');
    expect(md).toContain('&lt;script&gt;');
    expect(md).not.toContain('SEGREDO_GABARITO');

    const clearedRef = clearExerciseReferenceDiagram(history.present);
    expect(clearedRef.exercise?.referenceDiagram).toBeUndefined();

    const cleared = clearExercise(history.present);
    history = pushHistory(history, cleared);
    expect(history.present.exercise).toBeUndefined();

    const undone = undoHistory(history);
    expect(undone.present.exercise?.title).toBe('Ex *1*');
  });

  it('exercício de exemplo pronto (Biblioteca Universitária) tem gabarito válido e round-trip limpo', () => {
    const ref = createSampleExerciseReference();
    expect(validateDiagram(ref)).toHaveLength(0);

    const sample = createSampleExerciseDiagram();
    expect(sample.exercise?.mode).toBe('self-study');
    expect(sample.exercise?.referenceDiagram).toBeDefined();
    expect(sample.entities.length).toBe(2);

    const parsed = deserializeDiagram(serializeDiagram(sample));
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
  });

  it('regressão Rodada 1: remove notes em entities-only, filtra BiDi Unicode e bloqueia vazamento ao converter self-study para assessment', () => {
    let teacher = createEmptyDiagram('Gabarito Prova');
    teacher = addEntity(teacher, {
      id: 'e1',
      name: 'Cliente',
      notes: 'DICA DO PROFESSOR: usar CPF como chave',
      position: { x: 0, y: 0 },
    });
    teacher = setExercise(teacher, {
      title: 'Prova\u202E 01',
      prompt: 'Enunciado\u202E seguro',
      mode: 'self-study',
    });
    teacher = setExerciseReferenceDiagram(teacher, teacher);

    expect(teacher.exercise?.title).toBe('Prova 01');
    expect(teacher.exercise?.prompt).toBe('Enunciado seguro');

    // Converter self-study (com referenceDiagram) em arquivo de prova (includeReference: false)
    const studentEntitiesOnly = buildStudentExerciseDiagram(teacher, {
      starter: 'entities-only',
      includeReference: false,
    });
    expect(studentEntitiesOnly?.exercise?.mode).toBe('assessment');
    expect(studentEntitiesOnly?.exercise?.referenceDiagram).toBeUndefined();
    expect(studentEntitiesOnly?.entities[0]?.notes).toBeUndefined();
  });
});
