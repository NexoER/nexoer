import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addEntity,
  addRelationship,
  addSpecialization,
  compareDiagrams,
  connectEntityToRelationship,
  createEmptyDiagram,
  normalizeExactName,
  normalizeFlexibleName,
  renderComparisonReportMarkdown,
} from '../index.ts';

describe('comparator — normalização PT-BR', () => {
  it('normaliza acentos, caixa, camelCase, e-mail e separadores no passe exato', () => {
    expect(normalizeExactName('Código_Cliente')).toBe('codigo cliente');
    expect(normalizeExactName('  Data-Nascimento  ')).toBe('data nascimento');
    expect(normalizeExactName('idCliente')).toBe('id cliente');
    expect(normalizeExactName('ID_Cliente')).toBe('id cliente');
    expect(normalizeExactName('PessoaFisica')).toBe('pessoa fisica');
    expect(normalizeExactName('e-mail')).toBe('email');
  });

  it('singulariza plurais PT-BR (incluindo irregulares) preservando palavras invariáveis', () => {
    expect(normalizeFlexibleName('Clientes')).toBe('cliente');
    expect(normalizeFlexibleName('Fornecedores')).toBe('fornecedor');
    expect(normalizeFlexibleName('Itens')).toBe('item');
    expect(normalizeFlexibleName('Funções')).toBe('funcao');
    expect(normalizeFlexibleName('Papéis')).toBe('papel');
    expect(normalizeFlexibleName('Meses')).toBe('mes');
    expect(normalizeFlexibleName('Países')).toBe('pais');
    expect(normalizeFlexibleName('Gases')).toBe('gas');
    expect(normalizeFlexibleName('Semestres')).toBe('semestre');
    expect(normalizeFlexibleName('Árvores')).toBe('arvore');
    expect(normalizeFlexibleName('Perfis')).toBe('perfil');

    // Exceções invariáveis não podem ser corrompidas
    expect(normalizeFlexibleName('Status')).toBe('status');
    expect(normalizeFlexibleName('País')).toBe('pais');
    expect(normalizeFlexibleName('Mês')).toBe('mes');
    expect(normalizeFlexibleName('Campus')).toBe('campus');
    expect(normalizeFlexibleName('Ônibus')).toBe('onibus');
    expect(normalizeFlexibleName('Lápis')).toBe('lapis');
    expect(normalizeFlexibleName('Dados')).toBe('dados');
  });
});

describe('comparator — comparação semântica EER', () => {
  it('casa entidades por nome flexível e detecta divergência de tipo (strong/weak)', () => {
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'e1', name: 'Cliente', kind: 'strong', position: { x: 0, y: 0 } });
    ref = addEntity(ref, { id: 'e2', name: 'Dependente', kind: 'weak', position: { x: 200, y: 0 } });

    let stu = createEmptyDiagram('Aluno');
    stu = addEntity(stu, { id: 's1', name: 'Clientes', kind: 'strong', position: { x: 50, y: 50 } });
    stu = addEntity(stu, { id: 's2', name: 'Dependente', kind: 'strong', position: { x: 250, y: 50 } });
    stu = addEntity(stu, { id: 's3', name: 'LogAuditoria', kind: 'strong', position: { x: 400, y: 50 } });

    const report = compareDiagrams(stu, ref);
    expect(report.summary.entities.expected).toBe(2);
    expect(report.summary.entities.matched).toBe(1);
    expect(report.summary.entities.partial).toBe(1);
    expect(report.summary.entities.extra).toBe(1);
  });

  it('compara atributos compostos recursivamente e todas as flags', () => {
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'e1', name: 'Pessoa', position: { x: 0, y: 0 } });
    ref = addAttribute(ref, {
      id: 'a1',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'cpf',
      isIdentifier: true,
      position: { x: 0, y: 0 },
    });
    ref = addAttribute(ref, {
      id: 'a2',
      ownerId: 'e1',
      ownerKind: 'entity',
      name: 'endereco',
      position: { x: 0, y: 0 },
    });
    ref = addAttribute(ref, {
      id: 'a2_1',
      ownerId: 'a2',
      ownerKind: 'attribute',
      name: 'rua',
      position: { x: 0, y: 0 },
    });
    ref = addAttribute(ref, {
      id: 'a2_2',
      ownerId: 'a2',
      ownerKind: 'attribute',
      name: 'cep',
      position: { x: 0, y: 0 },
    });

    let stu = createEmptyDiagram('Aluno');
    stu = addEntity(stu, { id: 'se1', name: 'Pessoa', position: { x: 0, y: 0 } });
    stu = addAttribute(stu, {
      id: 'sa1',
      ownerId: 'se1',
      ownerKind: 'entity',
      name: 'CPF',
      isIdentifier: true,
      position: { x: 0, y: 0 },
    });
    stu = addAttribute(stu, {
      id: 'sa2',
      ownerId: 'se1',
      ownerKind: 'entity',
      name: 'Endereço',
      position: { x: 0, y: 0 },
    });
    stu = addAttribute(stu, {
      id: 'sa2_1',
      ownerId: 'sa2',
      ownerKind: 'attribute',
      name: 'rua',
      position: { x: 0, y: 0 },
    });

    const report = compareDiagrams(stu, ref);
    expect(report.summary.attributes.expected).toBe(4);
    expect(report.summary.attributes.matched).toBe(3);
    expect(report.summary.attributes.missing).toBe(1);
    const missingCep = report.items.find((i) => i.status === 'missing' && i.title.includes('cep'));
    expect(missingCep).toBeDefined();
  });

  it('trata auto-relacionamento com pontas invertidas sem falso negativo', () => {
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'e1', name: 'Empregado', position: { x: 0, y: 0 } });
    ref = addRelationship(ref, { id: 'r1', name: 'Supervisiona', position: { x: 100, y: 0 } });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'r1',
      entityId: 'e1',
      role: 'supervisor',
      cardinality: { min: '0', max: 'n' },
    });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'r1',
      entityId: 'e1',
      role: 'supervisionado',
      cardinality: { min: '0', max: '1' },
    });

    let stu = createEmptyDiagram('Aluno');
    stu = addEntity(stu, { id: 'se1', name: 'Empregado', position: { x: 0, y: 0 } });
    stu = addRelationship(stu, { id: 'sr1', name: 'Gerencia', position: { x: 100, y: 0 } });
    // Pontas na ordem inversa e sem roles explícitos
    stu = connectEntityToRelationship(stu, {
      relationshipId: 'sr1',
      entityId: 'se1',
      cardinality: { min: '0', max: '1' },
    });
    stu = connectEntityToRelationship(stu, {
      relationshipId: 'sr1',
      entityId: 'se1',
      cardinality: { min: '0', max: 'n' },
    });

    const report = compareDiagrams(stu, ref);
    expect(report.summary.relationships.matched).toBe(1);
    expect(report.summary.relationships.partial).toBe(0);
  });

  it('emparelha múltiplos relacionamentos entre o mesmo par de entidades', () => {
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'p', name: 'Professor', position: { x: 0, y: 0 } });
    ref = addEntity(ref, { id: 'd', name: 'Disciplina', position: { x: 200, y: 0 } });
    ref = addRelationship(ref, { id: 'r1', name: 'Leciona', position: { x: 100, y: -50 } });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'r1',
      entityId: 'p',
      cardinality: { min: '0', max: 'n' },
    });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'r1',
      entityId: 'd',
      cardinality: { min: '1', max: 'n' },
    });
    ref = addRelationship(ref, { id: 'r2', name: 'Coordena', position: { x: 100, y: 50 } });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'r2',
      entityId: 'p',
      cardinality: { min: '0', max: '1' },
    });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'r2',
      entityId: 'd',
      cardinality: { min: '1', max: '1' },
    });

    const report = compareDiagrams(ref, ref);
    expect(report.summary.relationships.expected).toBe(2);
    expect(report.summary.relationships.matched).toBe(2);
    expect(report.adherencePercent).toBe(100);
  });

  it('reconhece equivalência parcial entre entidade associativa no gabarito e N:M no aluno', () => {
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'a', name: 'Aluno', position: { x: 0, y: 0 } });
    ref = addEntity(ref, { id: 'c', name: 'Curso', position: { x: 400, y: 0 } });
    ref = addRelationship(ref, { id: 'rm', name: 'MatriculaRel', position: { x: 200, y: 0 } });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'rm',
      entityId: 'a',
      cardinality: { min: '0', max: 'n' },
    });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'rm',
      entityId: 'c',
      cardinality: { min: '0', max: 'n' },
    });
    ref = addEntity(ref, {
      id: 'ea',
      name: 'Matricula',
      kind: 'associative',
      associatedRelationshipId: 'rm',
      position: { x: 200, y: 0 },
    });
    ref = addAttribute(ref, {
      id: 'nota_ref',
      ownerId: 'ea',
      ownerKind: 'entity',
      name: 'nota',
      position: { x: 200, y: 80 },
    });

    let stu = createEmptyDiagram('Aluno');
    stu = addEntity(stu, { id: 'sa', name: 'Aluno', position: { x: 0, y: 0 } });
    stu = addEntity(stu, { id: 'sc', name: 'Curso', position: { x: 400, y: 0 } });
    stu = addRelationship(stu, { id: 'srm', name: 'Curse', position: { x: 200, y: 0 } });
    stu = connectEntityToRelationship(stu, {
      relationshipId: 'srm',
      entityId: 'sa',
      cardinality: { min: '0', max: 'n' },
    });
    stu = connectEntityToRelationship(stu, {
      relationshipId: 'srm',
      entityId: 'sc',
      cardinality: { min: '0', max: 'n' },
    });
    stu = addAttribute(stu, {
      id: 'nota_stu',
      ownerId: 'srm',
      ownerKind: 'relationship',
      name: 'nota',
      position: { x: 200, y: 80 },
    });

    const report = compareDiagrams(stu, ref);
    const assocItem = report.items.find((i) => i.title === 'Matricula' && i.category === 'entity');
    expect(assocItem?.status).toBe('partial');
    const notaItem = report.items.find((i) => i.title === 'Matricula.nota');
    expect(notaItem?.status).toBe('match');
  });

  it('compara especialização ignorando ordem dos filhos e não penaliza disjoint com 1 subtipo', () => {
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'p', name: 'Pessoa', position: { x: 0, y: 0 } });
    ref = addEntity(ref, { id: 'pf', name: 'PessoaFisica', position: { x: -100, y: 150 } });
    ref = addEntity(ref, { id: 'pj', name: 'PessoaJuridica', position: { x: 100, y: 150 } });
    ref = addSpecialization(ref, {
      id: 'sp1',
      parentEntityId: 'p',
      childEntityIds: ['pf', 'pj'],
      total: true,
      disjoint: true,
      position: { x: 0, y: 75 },
    });

    let stu = createEmptyDiagram('Aluno');
    stu = addEntity(stu, { id: 'sp', name: 'Pessoa', position: { x: 0, y: 0 } });
    stu = addEntity(stu, { id: 'spj', name: 'PessoaJuridica', position: { x: 100, y: 150 } });
    stu = addEntity(stu, { id: 'spf', name: 'PessoaFisica', position: { x: -100, y: 150 } });
    stu = addSpecialization(stu, {
      id: 'ssp1',
      parentEntityId: 'sp',
      childEntityIds: ['spj', 'spf'],
      total: true,
      disjoint: true,
      position: { x: 0, y: 75 },
    });

    expect(compareDiagrams(stu, ref).summary.specializations.matched).toBe(1);

    // 1 subtipo: disjoint divergente não deve gerar parcial
    let refSingle = createEmptyDiagram('Gabarito 1');
    refSingle = addEntity(refSingle, { id: 'p', name: 'Conta', position: { x: 0, y: 0 } });
    refSingle = addEntity(refSingle, { id: 'c1', name: 'ContaPoupanca', position: { x: 0, y: 150 } });
    refSingle = addSpecialization(refSingle, {
      parentEntityId: 'p',
      childEntityIds: ['c1'],
      total: false,
      disjoint: true,
      position: { x: 0, y: 75 },
    });

    let stuSingle = createEmptyDiagram('Aluno 1');
    stuSingle = addEntity(stuSingle, { id: 'p2', name: 'Conta', position: { x: 0, y: 0 } });
    stuSingle = addEntity(stuSingle, { id: 'c2', name: 'ContaPoupanca', position: { x: 0, y: 150 } });
    stuSingle = addSpecialization(stuSingle, {
      parentEntityId: 'p2',
      childEntityIds: ['c2'],
      total: false,
      disjoint: false,
      position: { x: 0, y: 75 },
    });

    expect(compareDiagrams(stuSingle, refSingle).summary.specializations.matched).toBe(1);
  });

  it('gera relatório Markdown escapando HTML e caracteres especiais', () => {
    let ref = createEmptyDiagram('Gabarito <script>');
    ref = addEntity(ref, { id: 'e1', name: 'Cliente [VIP]', position: { x: 0, y: 0 } });
    const stu = createEmptyDiagram('Entrega *Aluno*');

    const report = compareDiagrams(stu, ref);
    const md = renderComparisonReportMarkdown(report, { exerciseTitle: 'Lista *01*' });

    expect(md).toContain('Verificação auxiliar');
    expect(md).toContain('&lt;script&gt;');
    expect(md).toContain('\\*Aluno\\*');
    expect(md).toContain('\\[VIP\\]');
  });

  it('regressão C1: gabarito N:M vs aluno entidade associativa compara atributos sem falso missing', () => {
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'a', name: 'Aluno', position: { x: 0, y: 0 } });
    ref = addEntity(ref, { id: 'c', name: 'Curso', position: { x: 400, y: 0 } });
    ref = addRelationship(ref, { id: 'r1', name: 'Matricula', position: { x: 200, y: 0 } });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'r1',
      entityId: 'a',
      cardinality: { min: '0', max: 'n' },
    });
    ref = connectEntityToRelationship(ref, {
      relationshipId: 'r1',
      entityId: 'c',
      cardinality: { min: '0', max: 'n' },
    });
    ref = addAttribute(ref, {
      id: 'nota_ref',
      ownerId: 'r1',
      ownerKind: 'relationship',
      name: 'nota',
      position: { x: 200, y: 80 },
    });

    let stu = createEmptyDiagram('Aluno');
    stu = addEntity(stu, { id: 'sa', name: 'Aluno', position: { x: 0, y: 0 } });
    stu = addEntity(stu, { id: 'sc', name: 'Curso', position: { x: 400, y: 0 } });
    stu = addRelationship(stu, { id: 'sr1', name: 'Inscreve', position: { x: 200, y: 0 } });
    stu = connectEntityToRelationship(stu, {
      relationshipId: 'sr1',
      entityId: 'sa',
      cardinality: { min: '0', max: 'n' },
    });
    stu = connectEntityToRelationship(stu, {
      relationshipId: 'sr1',
      entityId: 'sc',
      cardinality: { min: '0', max: 'n' },
    });
    stu = addEntity(stu, {
      id: 'sea',
      name: 'Inscricao',
      kind: 'associative',
      associatedRelationshipId: 'sr1',
      position: { x: 200, y: 0 },
    });
    stu = addAttribute(stu, {
      id: 'nota_stu',
      ownerId: 'sea',
      ownerKind: 'entity',
      name: 'nota',
      position: { x: 200, y: 80 },
    });

    const report = compareDiagrams(stu, ref);
    expect(report.items.find((i) => i.title === 'Matricula.nota')?.status).toBe('match');
    expect(report.summary.attributes.missing).toBe(0);
    expect(report.summary.relationships.partial).toBe(1);
    expect(report.summary.relationships.missing).toBe(0);
  });

  it('regressão I1: emitir subatributos faltantes quando composto inteiro está ausente (expected invariante)', () => {
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'e1', name: 'Pessoa', position: { x: 0, y: 0 } });
    ref = addAttribute(ref, { id: 'cpf', ownerId: 'e1', ownerKind: 'entity', name: 'cpf', isIdentifier: true, position: { x: 0, y: 0 } });
    ref = addAttribute(ref, { id: 'end', ownerId: 'e1', ownerKind: 'entity', name: 'endereco', position: { x: 0, y: 0 } });
    ref = addAttribute(ref, { id: 'rua', ownerId: 'end', ownerKind: 'attribute', name: 'rua', position: { x: 0, y: 0 } });
    ref = addAttribute(ref, { id: 'cep', ownerId: 'end', ownerKind: 'attribute', name: 'cep', position: { x: 0, y: 0 } });

    let stuA = createEmptyDiagram('Sem endereço');
    stuA = addEntity(stuA, { id: 's1', name: 'Pessoa', position: { x: 0, y: 0 } });
    stuA = addAttribute(stuA, { id: 'scpf', ownerId: 's1', ownerKind: 'entity', name: 'cpf', isIdentifier: true, position: { x: 0, y: 0 } });

    let stuB = createEmptyDiagram('Com endereço + rua');
    stuB = addEntity(stuB, { id: 's2', name: 'Pessoa', position: { x: 0, y: 0 } });
    stuB = addAttribute(stuB, { id: 'scpf2', ownerId: 's2', ownerKind: 'entity', name: 'cpf', isIdentifier: true, position: { x: 0, y: 0 } });
    stuB = addAttribute(stuB, { id: 'send', ownerId: 's2', ownerKind: 'entity', name: 'endereco', position: { x: 0, y: 0 } });
    stuB = addAttribute(stuB, { id: 'srua', ownerId: 'send', ownerKind: 'attribute', name: 'rua', position: { x: 0, y: 0 } });

    const repA = compareDiagrams(stuA, ref);
    const repB = compareDiagrams(stuB, ref);
    expect(repA.summary.attributes.expected).toBe(4);
    expect(repB.summary.attributes.expected).toBe(4);
    expect(repB.adherencePercent).toBeGreaterThan(repA.adherencePercent);
  });

  it('regressão I2 e I3: auto-relacionamento 3 vs 2 pontas e múltiplos relacionamentos com nomes diferentes e ordem invertida', () => {
    let refAuto = createEmptyDiagram('Auto');
    refAuto = addEntity(refAuto, { id: 'e1', name: 'No', position: { x: 0, y: 0 } });
    refAuto = addRelationship(refAuto, { id: 'r1', name: 'Liga', position: { x: 100, y: 0 } });
    refAuto = connectEntityToRelationship(refAuto, { relationshipId: 'r1', entityId: 'e1', cardinality: { min: '0', max: '1' } });
    refAuto = connectEntityToRelationship(refAuto, { relationshipId: 'r1', entityId: 'e1', cardinality: { min: '0', max: 'n' } });
    refAuto = connectEntityToRelationship(refAuto, { relationshipId: 'r1', entityId: 'e1', cardinality: { min: '1', max: '1' } });

    let stuAuto = createEmptyDiagram('Auto Aluno');
    stuAuto = addEntity(stuAuto, { id: 'se1', name: 'No', position: { x: 0, y: 0 } });
    stuAuto = addRelationship(stuAuto, { id: 'sr1', name: 'Liga', position: { x: 100, y: 0 } });
    stuAuto = connectEntityToRelationship(stuAuto, { relationshipId: 'sr1', entityId: 'se1', cardinality: { min: '0', max: 'n' } });
    stuAuto = connectEntityToRelationship(stuAuto, { relationshipId: 'sr1', entityId: 'se1', cardinality: { min: '1', max: '1' } });

    const autoReport = compareDiagrams(stuAuto, refAuto);
    const autoRelItem = autoReport.items.find((i) => i.category === 'relationship');
    expect(autoRelItem?.details).toContain('falta ligação');
    expect(autoRelItem?.details).not.toContain('cardinalidade em No');

    // I3: múltiplos relacionamentos com nomes diferentes e ordem invertida
    let refMulti = createEmptyDiagram('Gabarito');
    refMulti = addEntity(refMulti, { id: 'p', name: 'Professor', position: { x: 0, y: 0 } });
    refMulti = addEntity(refMulti, { id: 'd', name: 'Disciplina', position: { x: 200, y: 0 } });
    refMulti = addRelationship(refMulti, { id: 'r1', name: 'Leciona', position: { x: 100, y: -50 } });
    refMulti = connectEntityToRelationship(refMulti, { relationshipId: 'r1', entityId: 'p', cardinality: { min: '0', max: 'n' } });
    refMulti = connectEntityToRelationship(refMulti, { relationshipId: 'r1', entityId: 'd', cardinality: { min: '1', max: 'n' } });
    refMulti = addRelationship(refMulti, { id: 'r2', name: 'Coordena', position: { x: 100, y: 50 } });
    refMulti = connectEntityToRelationship(refMulti, { relationshipId: 'r2', entityId: 'p', cardinality: { min: '0', max: '1' } });
    refMulti = connectEntityToRelationship(refMulti, { relationshipId: 'r2', entityId: 'd', cardinality: { min: '1', max: '1' } });

    let stuMulti = createEmptyDiagram('Aluno');
    stuMulti = addEntity(stuMulti, { id: 'sp', name: 'Professor', position: { x: 0, y: 0 } });
    stuMulti = addEntity(stuMulti, { id: 'sd', name: 'Disciplina', position: { x: 200, y: 0 } });
    stuMulti = addRelationship(stuMulti, { id: 'sr2', name: 'Responsavel', position: { x: 100, y: 50 } });
    stuMulti = connectEntityToRelationship(stuMulti, { relationshipId: 'sr2', entityId: 'sp', cardinality: { min: '0', max: '1' } });
    stuMulti = connectEntityToRelationship(stuMulti, { relationshipId: 'sr2', entityId: 'sd', cardinality: { min: '1', max: '1' } });
    stuMulti = addRelationship(stuMulti, { id: 'sr1', name: 'Ministra', position: { x: 100, y: -50 } });
    stuMulti = connectEntityToRelationship(stuMulti, { relationshipId: 'sr1', entityId: 'sp', cardinality: { min: '0', max: 'n' } });
    stuMulti = connectEntityToRelationship(stuMulti, { relationshipId: 'sr1', entityId: 'sd', cardinality: { min: '1', max: 'n' } });

    const multiReport = compareDiagrams(stuMulti, refMulti);
    expect(multiReport.summary.relationships.matched).toBe(2);
    expect(multiReport.summary.relationships.partial).toBe(0);
  });

  it('regressão Rodada 2: não rouba N:M de mesmo nome no passo 1c/1d, exige N:M na associativa e normaliza id_e-mail/e-mails', () => {
    expect(normalizeExactName('id_e-mail')).toBe('id email');
    expect(normalizeFlexibleName('e-mails')).toBe('email');
    expect(normalizeFlexibleName('E-MAILS')).toBe('email');

    // Gabarito tem associativa Matricula + N:M Favorita; aluno modela só Favorita
    let ref = createEmptyDiagram('Gabarito');
    ref = addEntity(ref, { id: 'a', name: 'Aluno', position: { x: 0, y: 0 } });
    ref = addEntity(ref, { id: 'c', name: 'Curso', position: { x: 300, y: 0 } });
    ref = addRelationship(ref, { id: 'rm', name: 'MatRel', position: { x: 150, y: -60 } });
    ref = connectEntityToRelationship(ref, { relationshipId: 'rm', entityId: 'a', cardinality: { min: '0', max: 'n' } });
    ref = connectEntityToRelationship(ref, { relationshipId: 'rm', entityId: 'c', cardinality: { min: '0', max: 'n' } });
    ref = addEntity(ref, {
      id: 'ea',
      name: 'Matricula',
      kind: 'associative',
      associatedRelationshipId: 'rm',
      position: { x: 150, y: -60 },
    });
    ref = addRelationship(ref, { id: 'rf', name: 'Favorita', position: { x: 150, y: 60 } });
    ref = connectEntityToRelationship(ref, { relationshipId: 'rf', entityId: 'a', cardinality: { min: '0', max: 'n' } });
    ref = connectEntityToRelationship(ref, { relationshipId: 'rf', entityId: 'c', cardinality: { min: '0', max: 'n' } });

    let stu = createEmptyDiagram('Aluno');
    stu = addEntity(stu, { id: 'sa', name: 'Aluno', position: { x: 0, y: 0 } });
    stu = addEntity(stu, { id: 'sc', name: 'Curso', position: { x: 300, y: 0 } });
    stu = addRelationship(stu, { id: 'sf', name: 'Favorita', position: { x: 150, y: 60 } });
    stu = connectEntityToRelationship(stu, { relationshipId: 'sf', entityId: 'sa', cardinality: { min: '0', max: 'n' } });
    stu = connectEntityToRelationship(stu, { relationshipId: 'sf', entityId: 'sc', cardinality: { min: '0', max: 'n' } });

    const rep = compareDiagrams(stu, ref);
    expect(rep.items.find((i) => i.title === 'Favorita')?.status).toBe('match');
    expect(rep.items.find((i) => i.title === 'Matricula' && i.category === 'entity')?.status).toBe('missing');
  });
});
