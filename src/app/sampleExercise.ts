import {
  addAttribute,
  addEntity,
  addRelationship,
  autoArrangeAllAttributes,
  buildStudentExerciseDiagram,
  connectEntityToRelationship,
  createEmptyDiagram,
  type ConceptualDiagram,
} from '../core/index.ts';

const SAMPLE_EXERCISE_TITLE = 'Exercício Guiado — Biblioteca Universitária';
const SAMPLE_EXERCISE_AUTHOR = 'NexoER · Exemplo Didático';
const SAMPLE_EXERCISE_PROMPT = [
  'Modele o diagrama conceitual EER para o controle de empréstimos de uma Biblioteca Universitária:',
  '',
  '1. Cada Leitor possui matrícula (identificador), nome e e-mail (opcional).',
  '2. Cada Livro possui ISBN (identificador), título e ano.',
  '3. Cada Exemplar possui tombo (identificador) e pertence obrigatoriamente a 1 único Livro; um Livro possui obrigatoriamente 1 ou vários Exemplares.',
  '4. Um Leitor pode emprestar nenhum ou vários Exemplares, e um Exemplar pode ser emprestado por nenhum ou vários Leitores ao longo do tempo, registrando data_retirada e data_devolucao (opcional).',
  '',
  'Dica: as entidades Leitor e Livro já foram criadas como ponto de partida. Complete o modelo e clique em "Conferir com gabarito" para testar a correção assistida.',
].join('\n');

/**
 * Cria o gabarito completo do exercício guiado da Biblioteca Universitária.
 */
export function createSampleExerciseReference(): ConceptualDiagram {
  let d = createEmptyDiagram('Gabarito — Biblioteca Universitária');

  d = addEntity(d, { id: 'ref_leitor', name: 'Leitor', kind: 'strong', position: { x: 140, y: 200 } });
  d = addEntity(d, { id: 'ref_exemplar', name: 'Exemplar', kind: 'strong', position: { x: 560, y: 200 } });
  d = addEntity(d, { id: 'ref_livro', name: 'Livro', kind: 'strong', position: { x: 960, y: 200 } });

  d = addAttribute(d, {
    id: 'ref_leitor_mat',
    ownerId: 'ref_leitor',
    ownerKind: 'entity',
    name: 'matricula',
    isIdentifier: true,
    position: { x: 100, y: 120 },
  });
  d = addAttribute(d, {
    id: 'ref_leitor_nome',
    ownerId: 'ref_leitor',
    ownerKind: 'entity',
    name: 'nome',
    position: { x: 160, y: 120 },
  });
  d = addAttribute(d, {
    id: 'ref_leitor_email',
    ownerId: 'ref_leitor',
    ownerKind: 'entity',
    name: 'email',
    isOptional: true,
    position: { x: 220, y: 120 },
  });

  d = addAttribute(d, {
    id: 'ref_ex_tombo',
    ownerId: 'ref_exemplar',
    ownerKind: 'entity',
    name: 'tombo',
    isIdentifier: true,
    position: { x: 560, y: 120 },
  });

  d = addAttribute(d, {
    id: 'ref_livro_isbn',
    ownerId: 'ref_livro',
    ownerKind: 'entity',
    name: 'isbn',
    isIdentifier: true,
    position: { x: 920, y: 120 },
  });
  d = addAttribute(d, {
    id: 'ref_livro_titulo',
    ownerId: 'ref_livro',
    ownerKind: 'entity',
    name: 'titulo',
    position: { x: 980, y: 120 },
  });
  d = addAttribute(d, {
    id: 'ref_livro_ano',
    ownerId: 'ref_livro',
    ownerKind: 'entity',
    name: 'ano',
    position: { x: 1040, y: 120 },
  });

  d = addRelationship(d, {
    id: 'ref_rel_empresta',
    name: 'Empresta',
    position: { x: 350, y: 200 },
  });
  d = connectEntityToRelationship(d, {
    id: 'ref_conn_emp_leitor',
    relationshipId: 'ref_rel_empresta',
    entityId: 'ref_leitor',
    cardinality: { min: '0', max: 'n' },
  });
  d = connectEntityToRelationship(d, {
    id: 'ref_conn_emp_ex',
    relationshipId: 'ref_rel_empresta',
    entityId: 'ref_exemplar',
    cardinality: { min: '0', max: 'n' },
  });
  d = addAttribute(d, {
    id: 'ref_emp_ret',
    ownerId: 'ref_rel_empresta',
    ownerKind: 'relationship',
    name: 'data_retirada',
    position: { x: 310, y: 300 },
  });
  d = addAttribute(d, {
    id: 'ref_emp_dev',
    ownerId: 'ref_rel_empresta',
    ownerKind: 'relationship',
    name: 'data_devolucao',
    isOptional: true,
    position: { x: 400, y: 300 },
  });

  d = addRelationship(d, {
    id: 'ref_rel_pertence',
    name: 'Pertence',
    position: { x: 760, y: 200 },
  });
  d = connectEntityToRelationship(d, {
    id: 'ref_conn_pert_ex',
    relationshipId: 'ref_rel_pertence',
    entityId: 'ref_exemplar',
    cardinality: { min: '1', max: 'n' },
  });
  d = connectEntityToRelationship(d, {
    id: 'ref_conn_pert_livro',
    relationshipId: 'ref_rel_pertence',
    entityId: 'ref_livro',
    cardinality: { min: '1', max: '1' },
  });

  return autoArrangeAllAttributes(d);
}

/**
 * Cria o diagrama de exercício guiado pronto para autoavaliação (com 2 entidades iniciais e gabarito embutido).
 */
export function createSampleExerciseDiagram(): ConceptualDiagram {
  const reference = createSampleExerciseReference();
  const studentStarter = buildStudentExerciseDiagram(reference, {
    starter: 'blank',
    includeReference: true,
    exercise: {
      title: SAMPLE_EXERCISE_TITLE,
      prompt: SAMPLE_EXERCISE_PROMPT,
      author: SAMPLE_EXERCISE_AUTHOR,
      mode: 'self-study',
    },
  });

  if (!studentStarter) {
    return reference;
  }

  let withStarter = addEntity(studentStarter, {
    name: 'Leitor',
    kind: 'strong',
    position: { x: 180, y: 220 },
  });
  withStarter = addEntity(withStarter, {
    name: 'Livro',
    kind: 'strong',
    position: { x: 640, y: 220 },
  });
  return withStarter;
}
