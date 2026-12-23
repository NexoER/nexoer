import {
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  addSpecialization,
  autoArrangeAllAttributes,
  connectEntityToRelationship,
  createEmptyDiagram,
  updateDiagramNotes,
  type ConceptualDiagram,
  type DiagramNotation,
} from '../core/index.ts';

export type ExampleSector = 'Comércio' | 'Indústria' | 'Saúde' | 'Serviços' | 'Agronegócio';
export type ExampleLevel = 'Iniciante' | 'Intermediário' | 'Avançado';

export interface DidacticExample {
  readonly id: string;
  readonly title: string;
  readonly sector: ExampleSector;
  readonly level: ExampleLevel;
  readonly concepts: readonly string[];
  readonly summary: string;
  readonly create: (notation?: DiagramNotation) => ConceptualDiagram;
}

const FIXED_NOW = '2026-12-14T09:00:00.000Z';

function arrangeAll(
  diagram: ConceptualDiagram,
  notation: DiagramNotation = 'heuser',
): ConceptualDiagram {
  return autoArrangeAllAttributes(diagram, FIXED_NOW, notation);
}

function createComercioVarejista(notation: DiagramNotation = 'heuser'): ConceptualDiagram {
  let d = createEmptyDiagram('Comércio Varejista & Pedidos', {
    id: 'ex_comercio_varejista',
    now: FIXED_NOW,
  });
  d = updateDiagramNotes(
    d,
    'Estudo de caso brasileiro de varejo: clientes realizam pedidos atendidos por vendedores e compostos por itens de produto com preço praticado na venda.',
    FIXED_NOW,
  );

  d = addEntity(
    d,
    {
      id: 'e_cli',
      name: 'Cliente',
      position: { x: 160, y: 280 },
      notes: 'Consumidor pessoa física cadastrado para faturamento e entrega.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_cli_cpf', ownerId: 'e_cli', ownerKind: 'entity', name: 'cpf', isIdentifier: true, position: { x: 112, y: 180 }, notes: '11 dígitos sem pontuação.' }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cli_nome', ownerId: 'e_cli', ownerKind: 'entity', name: 'nome', position: { x: 124, y: 204 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cli_tel', ownerId: 'e_cli', ownerKind: 'entity', name: 'telefone', isOptional: true, isMultivalued: true, position: { x: 136, y: 228 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cli_end', ownerId: 'e_cli', ownerKind: 'entity', name: 'endereco', position: { x: 148, y: 252 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cli_log', ownerId: 'a_cli_end', ownerKind: 'attribute', name: 'logradouro', position: { x: 260, y: 220 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cli_cep', ownerId: 'a_cli_end', ownerKind: 'attribute', name: 'cep', position: { x: 260, y: 244 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cli_uf', ownerId: 'a_cli_end', ownerKind: 'attribute', name: 'uf', position: { x: 260, y: 268 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_ped',
      name: 'Pedido',
      position: { x: 640, y: 280 },
      notes: 'Pedido de compra vinculado a uma emissão de NF-e/NFC-e.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_ped_nf', ownerId: 'e_ped', ownerKind: 'entity', name: 'numero_pedido', isIdentifier: true, position: { x: 592, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_ped_data', ownerId: 'e_ped', ownerKind: 'entity', name: 'data_emissao', position: { x: 604, y: 204 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_ped_tot', ownerId: 'e_ped', ownerKind: 'entity', name: 'valor_total', isDerived: true, position: { x: 616, y: 228 }, notes: 'Calculado pela soma de quantidade × preco_praticado.' }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_prod',
      name: 'Produto',
      position: { x: 1120, y: 280 },
      notes: 'Item de catálogo disponível em estoque.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_prod_sku', ownerId: 'e_prod', ownerKind: 'entity', name: 'sku', isIdentifier: true, position: { x: 1072, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_prod_desc', ownerId: 'e_prod', ownerKind: 'entity', name: 'descricao', position: { x: 1084, y: 204 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_prod_prec', ownerId: 'e_prod', ownerKind: 'entity', name: 'preco_tabela', position: { x: 1096, y: 228 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_vend',
      name: 'Vendedor',
      position: { x: 640, y: 540 },
      notes: 'Colaborador comissionado responsável pelo atendimento do pedido.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_vend_mat', ownerId: 'e_vend', ownerKind: 'entity', name: 'matricula', isIdentifier: true, position: { x: 592, y: 600 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_vend_nome', ownerId: 'e_vend', ownerKind: 'entity', name: 'nome', position: { x: 604, y: 624 } }, FIXED_NOW);

  d = addRelationship(d, { id: 'r_realiza', name: 'Realiza', position: { x: 400, y: 280 } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_real_cli', relationshipId: 'r_realiza', entityId: 'e_cli', cardinality: { min: '1', max: '1' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_real_ped', relationshipId: 'r_realiza', entityId: 'e_ped', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);

  d = addRelationship(
    d,
    {
      id: 'r_contem',
      name: 'Contem',
      position: { x: 880, y: 280 },
      notes: 'Registra a quantidade e o preço praticado no momento da venda (histórico).',
    },
    FIXED_NOW,
  );
  d = connectEntityToRelationship(d, { id: 'c_cont_ped', relationshipId: 'r_contem', entityId: 'e_ped', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_cont_prod', relationshipId: 'r_contem', entityId: 'e_prod', cardinality: { min: '1', max: 'n' } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cont_qtd', ownerId: 'r_contem', ownerKind: 'relationship', name: 'quantidade', position: { x: 880, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cont_prc', ownerId: 'r_contem', ownerKind: 'relationship', name: 'preco_praticado', position: { x: 892, y: 204 } }, FIXED_NOW);

  d = addRelationship(d, { id: 'r_atende', name: 'Atende', position: { x: 640, y: 410 } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_at_vend', relationshipId: 'r_atende', entityId: 'e_vend', cardinality: { min: '1', max: '1' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_at_ped', relationshipId: 'r_atende', entityId: 'e_ped', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);

  d = addCanvasNote(
    d,
    {
      id: 'n_comercio',
      text: 'Minimundo (Comércio Varejista):\nClientes (CPF, endereço composto e telefones) realizam vários pedidos atendidos por um vendedor. Cada pedido contém 1 ou mais produtos, guardando quantidade e preço praticado na venda.',
      position: { x: 240, y: 520 },
      width: 320,
    },
    FIXED_NOW,
  );

  return arrangeAll(d, notation);
}

function createIndustriaPcp(notation: DiagramNotation = 'heuser'): ConceptualDiagram {
  let d = createEmptyDiagram('Indústria Metalúrgica — PCP & BOM', {
    id: 'ex_industria_pcp',
    now: FIXED_NOW,
  });
  d = updateDiagramNotes(
    d,
    'Caso industrial brasileiro (estilo SENAI/PCP): controle de estrutura de produto (Bill of Materials / BOM em autorrelacionamento), ordens de produção, máquinas e operadores.',
    FIXED_NOW,
  );

  d = addEntity(
    d,
    {
      id: 'e_item',
      name: 'Peca_Produto',
      position: { x: 200, y: 280 },
      notes: 'Peça usinada, subconjunto ou produto acabado com estrutura multinível (BOM).',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_it_cod', ownerId: 'e_item', ownerKind: 'entity', name: 'codigo_peca', isIdentifier: true, position: { x: 150, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_it_desc', ownerId: 'e_item', ownerKind: 'entity', name: 'descricao', position: { x: 162, y: 204 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_it_un', ownerId: 'e_item', ownerKind: 'entity', name: 'unidade', position: { x: 174, y: 228 } }, FIXED_NOW);

  d = addRelationship(
    d,
    {
      id: 'r_bom',
      name: 'Compoe_BOM',
      position: { x: 200, y: 500 },
      notes: 'Autorrelacionamento clássico de Lista de Materiais (Bill of Materials).',
    },
    FIXED_NOW,
  );
  d = connectEntityToRelationship(d, { id: 'c_bom_pai', relationshipId: 'r_bom', entityId: 'e_item', cardinality: { min: '0', max: 'n' }, role: 'item_pai' }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_bom_comp', relationshipId: 'r_bom', entityId: 'e_item', cardinality: { min: '0', max: 'n' }, role: 'componente' }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_bom_qtd', ownerId: 'r_bom', ownerKind: 'relationship', name: 'qtd_montagem', position: { x: 200, y: 580 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_op',
      name: 'Ordem_Producao',
      position: { x: 660, y: 280 },
      notes: 'Ordem aberta pelo PCP para fabricar um lote de determinada peça.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_op_num', ownerId: 'e_op', ownerKind: 'entity', name: 'numero_op', isIdentifier: true, position: { x: 610, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_op_lote', ownerId: 'e_op', ownerKind: 'entity', name: 'lote_planejado', position: { x: 622, y: 204 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_maq',
      name: 'Maquina',
      position: { x: 1120, y: 280 },
      notes: 'Torno CNC, prensa ou centro de usinagem do chão de fábrica.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_maq_tag', ownerId: 'e_maq', ownerKind: 'entity', name: 'tag_patrimonio', isIdentifier: true, position: { x: 1070, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_maq_setor', ownerId: 'e_maq', ownerKind: 'entity', name: 'setor', position: { x: 1082, y: 204 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_oper',
      name: 'Operador',
      position: { x: 1120, y: 520 },
      notes: 'Técnico habilitado a operar máquinas nos turnos da planta.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_oper_cr', ownerId: 'e_oper', ownerKind: 'entity', name: 'cracha', isIdentifier: true, position: { x: 1070, y: 580 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_oper_nome', ownerId: 'e_oper', ownerKind: 'entity', name: 'nome', position: { x: 1082, y: 604 } }, FIXED_NOW);

  d = addRelationship(d, { id: 'r_fab', name: 'Fabrica', position: { x: 430, y: 280 } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_fab_it', relationshipId: 'r_fab', entityId: 'e_item', cardinality: { min: '1', max: '1' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_fab_op', relationshipId: 'r_fab', entityId: 'e_op', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);

  d = addRelationship(d, { id: 'r_exec', name: 'Executa_Em', position: { x: 890, y: 280 } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_ex_op', relationshipId: 'r_exec', entityId: 'e_op', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_ex_maq', relationshipId: 'r_exec', entityId: 'e_maq', cardinality: { min: '1', max: 'n' } }, FIXED_NOW);

  d = addRelationship(
    d,
    {
      id: 'r_aponta',
      name: 'Opera',
      position: { x: 1120, y: 400 },
      notes: 'Registra a alocação de cada Operador em cada Máquina e o total acumulado de horas operadas pelo par.',
    },
    FIXED_NOW,
  );
  d = connectEntityToRelationship(d, { id: 'c_ap_maq', relationshipId: 'r_aponta', entityId: 'e_maq', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_ap_oper', relationshipId: 'r_aponta', entityId: 'e_oper', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_ap_hrs', ownerId: 'r_aponta', ownerKind: 'relationship', name: 'horas_acumuladas', position: { x: 1200, y: 400 } }, FIXED_NOW);

  d = addCanvasNote(
    d,
    {
      id: 'n_industria',
      text: 'Minimundo (Indústria Metalúrgica / PCP):\nPeças podem compor conjuntos maiores (autorrelacionamento BOM com papéis item_pai e componente). Cada Ordem de Produção fabrica uma peça em uma ou mais máquinas operadas por técnicos.',
      position: { x: 660, y: 500 },
      width: 340,
    },
    FIXED_NOW,
  );

  return arrangeAll(d, notation);
}

function createClinicaUbs(notation: DiagramNotation = 'heuser'): ConceptualDiagram {
  let d = createEmptyDiagram('Clínica Médica / UBS — Entidade Associativa', {
    id: 'ex_clinica_ubs',
    now: FIXED_NOW,
  });
  d = updateDiagramNotes(
    d,
    'Caso didático de saúde no Brasil demonstrando o uso clássico de Entidade Associativa em Heuser: uma Consulta encapsula o encontro Paciente × Médico para poder solicitar Exames.',
    FIXED_NOW,
  );

  d = addEntity(
    d,
    {
      id: 'e_pac',
      name: 'Paciente',
      position: { x: 160, y: 280 },
      notes: 'Cidadão atendido na clínica ou Unidade Básica de Saúde.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_pac_cpf', ownerId: 'e_pac', ownerKind: 'entity', name: 'cpf', isIdentifier: true, position: { x: 112, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_pac_sus', ownerId: 'e_pac', ownerKind: 'entity', name: 'cartao_sus', isOptional: true, position: { x: 124, y: 204 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_pac_nome', ownerId: 'e_pac', ownerKind: 'entity', name: 'nome', position: { x: 136, y: 228 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_med',
      name: 'Medico',
      position: { x: 880, y: 280 },
      notes: 'Profissional com registro ativo no Conselho Regional de Medicina.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_med_crm', ownerId: 'e_med', ownerKind: 'entity', name: 'crm', isIdentifier: true, position: { x: 832, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_med_nome', ownerId: 'e_med', ownerKind: 'entity', name: 'nome', position: { x: 844, y: 204 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_med_esp', ownerId: 'e_med', ownerKind: 'entity', name: 'especialidade', isMultivalued: true, position: { x: 856, y: 228 } }, FIXED_NOW);

  d = addRelationship(
    d,
    {
      id: 'r_atend',
      name: 'Atendimento',
      position: { x: 520, y: 280 },
    },
    FIXED_NOW,
  );
  d = connectEntityToRelationship(d, { id: 'c_at_pac', relationshipId: 'r_atend', entityId: 'e_pac', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_at_med', relationshipId: 'r_atend', entityId: 'e_med', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_cons',
      name: 'Consulta',
      kind: 'associative',
      associatedRelationshipId: 'r_atend',
      position: { x: 520, y: 280 },
      notes: 'Entidade Associativa que eleva o relacionamento Atendimento para poder solicitar exames.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_cons_prot', ownerId: 'e_cons', ownerKind: 'entity', name: 'protocolo', isIdentifier: true, position: { x: 460, y: 150 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cons_dh', ownerId: 'e_cons', ownerKind: 'entity', name: 'data_hora', position: { x: 472, y: 174 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_exame',
      name: 'Exame',
      position: { x: 520, y: 560 },
      notes: 'Exame laboratorial ou de imagem padronizado na tabela TUSS/SUS.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_ex_cod', ownerId: 'e_exame', ownerKind: 'entity', name: 'codigo_tuss', isIdentifier: true, position: { x: 472, y: 620 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_ex_nome', ownerId: 'e_exame', ownerKind: 'entity', name: 'nome_exame', position: { x: 484, y: 644 } }, FIXED_NOW);

  d = addRelationship(d, { id: 'r_solicita', name: 'Solicita', position: { x: 520, y: 420 } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_sol_cons', relationshipId: 'r_solicita', entityId: 'e_cons', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_sol_ex', relationshipId: 'r_solicita', entityId: 'e_exame', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_sol_just', ownerId: 'r_solicita', ownerKind: 'relationship', name: 'justificativa', isOptional: true, position: { x: 620, y: 420 } }, FIXED_NOW);

  d = addCanvasNote(
    d,
    {
      id: 'n_clinica',
      text: 'Minimundo (Clínica / UBS):\nPacientes (CPF, Cartão SUS opcional) passam por atendimento com Médicos (CRM, especialidades). Como cada Consulta pode solicitar exames, encapsulamos Atendimento como Entidade Associativa.',
      position: { x: 180, y: 520 },
      width: 320,
    },
    FIXED_NOW,
  );

  return arrangeAll(d, notation);
}

function createCondominioResidencial(notation: DiagramNotation = 'heuser'): ConceptualDiagram {
  let d = createEmptyDiagram('Condomínio Residencial — Entidade Fraca', {
    id: 'ex_condominio_fraca',
    now: FIXED_NOW,
  });
  d = updateDiagramNotes(
    d,
    'Caso didático de Entidade Fraca em Heuser: um Apartamento só é identificado unicamente combinando sua chave parcial (numero_apto) com o Bloco proprietário.',
    FIXED_NOW,
  );

  d = addEntity(
    d,
    {
      id: 'e_bloco',
      name: 'Bloco',
      position: { x: 160, y: 280 },
      notes: 'Torre ou bloco do condomínio residencial.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_bl_cod', ownerId: 'e_bloco', ownerKind: 'entity', name: 'codigo_bloco', isIdentifier: true, position: { x: 112, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_bl_nome', ownerId: 'e_bloco', ownerKind: 'entity', name: 'nome_torre', position: { x: 124, y: 204 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_apto',
      name: 'Apartamento',
      kind: 'weak',
      position: { x: 640, y: 280 },
      notes: 'Entidade Fraca: o número 101 repete em blocos diferentes, dependendo de Bloco para identificação única.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_ap_num', ownerId: 'e_apto', ownerKind: 'entity', name: 'numero_apto', isPartialKey: true, position: { x: 592, y: 180 }, notes: 'Chave parcial (discriminador dentro do bloco).' }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_ap_area', ownerId: 'e_apto', ownerKind: 'entity', name: 'area_m2', position: { x: 604, y: 204 } }, FIXED_NOW);

  d = addRelationship(
    d,
    {
      id: 'r_pertence',
      name: 'Pertence_Bloco',
      identifying: true,
      position: { x: 400, y: 280 },
      notes: 'Relacionamento identificador (losango duplo) que fornece a chave do Bloco ao Apartamento.',
    },
    FIXED_NOW,
  );
  d = connectEntityToRelationship(d, { id: 'c_pert_bl', relationshipId: 'r_pertence', entityId: 'e_bloco', cardinality: { min: '1', max: '1' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_pert_ap', relationshipId: 'r_pertence', entityId: 'e_apto', cardinality: { min: '1', max: 'n' } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_mor',
      name: 'Morador',
      position: { x: 1120, y: 280 },
      notes: 'Titular ou residente cadastrado na portaria.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_mor_cpf', ownerId: 'e_mor', ownerKind: 'entity', name: 'cpf', isIdentifier: true, position: { x: 1072, y: 180 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_mor_nome', ownerId: 'e_mor', ownerKind: 'entity', name: 'nome', position: { x: 1084, y: 204 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_mor_cel', ownerId: 'e_mor', ownerKind: 'entity', name: 'celular', isMultivalued: true, position: { x: 1096, y: 228 } }, FIXED_NOW);

  d = addRelationship(d, { id: 'r_reside', name: 'Reside', position: { x: 880, y: 280 } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_res_ap', relationshipId: 'r_reside', entityId: 'e_apto', cardinality: { min: '1', max: '1' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_res_mor', relationshipId: 'r_reside', entityId: 'e_mor', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);

  d = addCanvasNote(
    d,
    {
      id: 'n_cond',
      text: 'Minimundo (Condomínio Residencial):\nUm Bloco possui 1 ou mais Apartamentos. Como o número do apartamento só é único dentro do bloco, Apartamento é Entidade Fraca com chave parcial (◉) ligada por relacionamento identificador duplo. Cada Morador reside em exatamente 1 Apartamento, e um Apartamento pode estar vago ou abrigar vários Moradores (0,n).',
      position: { x: 400, y: 460 },
      width: 360,
    },
    FIXED_NOW,
  );

  return arrangeAll(d, notation);
}

function createCooperativaAgro(notation: DiagramNotation = 'heuser'): ConceptualDiagram {
  let d = createEmptyDiagram('Cooperativa Agroindustrial — EER Completo', {
    id: 'ex_cooperativa_agro',
    now: FIXED_NOW,
  });
  d = updateDiagramNotes(
    d,
    'Estudo de caso avançado do agronegócio brasileiro combinando Especialização Total/Exclusiva (t,e) e Relacionamento Ternário de entrega de safra.',
    FIXED_NOW,
  );

  d = addEntity(
    d,
    {
      id: 'e_coop',
      name: 'Cooperado',
      position: { x: 260, y: 240 },
      notes: 'Produtor rural associado à cooperativa (entidade genérica).',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_cp_mat', ownerId: 'e_coop', ownerKind: 'entity', name: 'matricula_coop', isIdentifier: true, position: { x: 200, y: 140 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_cp_nome', ownerId: 'e_coop', ownerKind: 'entity', name: 'nome_razao', position: { x: 212, y: 164 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_pf',
      name: 'Cooperado_PF',
      position: { x: 140, y: 460 },
      notes: 'Produtor pessoa física (herda matricula_coop de Cooperado).',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_pf_cpf', ownerId: 'e_pf', ownerKind: 'entity', name: 'cpf', position: { x: 140, y: 520 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_pf_caf', ownerId: 'e_pf', ownerKind: 'entity', name: 'caf_pronaf', isOptional: true, position: { x: 128, y: 544 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_pj',
      name: 'Cooperado_PJ',
      position: { x: 380, y: 460 },
      notes: 'Empresa agrícola associada (herda matricula_coop de Cooperado).',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_pj_cnpj', ownerId: 'e_pj', ownerKind: 'entity', name: 'cnpj', position: { x: 380, y: 520 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_pj_ie', ownerId: 'e_pj', ownerKind: 'entity', name: 'inscricao_estadual', position: { x: 368, y: 544 } }, FIXED_NOW);

  d = addSpecialization(
    d,
    {
      id: 's_coop',
      parentEntityId: 'e_coop',
      childEntityIds: ['e_pf', 'e_pj'],
      total: true,
      disjoint: true,
      position: { x: 260, y: 350 },
      notes: 'Todo cooperado é obrigatoriamente PF ou PJ, mas nunca ambos.',
    },
    FIXED_NOW,
  );

  d = addEntity(
    d,
    {
      id: 'e_grao',
      name: 'Grao_Cultura',
      position: { x: 960, y: 240 },
      notes: 'Soja, milho, café ou trigo recebido pela cooperativa.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_gr_cod', ownerId: 'e_grao', ownerKind: 'entity', name: 'codigo_cultura', isIdentifier: true, position: { x: 912, y: 140 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_gr_nome', ownerId: 'e_grao', ownerKind: 'entity', name: 'nome_grao', position: { x: 924, y: 164 } }, FIXED_NOW);

  d = addEntity(
    d,
    {
      id: 'e_silo',
      name: 'Silo_Unidade',
      position: { x: 640, y: 480 },
      notes: 'Unidade armazenadora regional da cooperativa.',
    },
    FIXED_NOW,
  );
  d = addAttribute(d, { id: 'a_sl_cod', ownerId: 'e_silo', ownerKind: 'entity', name: 'codigo_silo', isIdentifier: true, position: { x: 640, y: 540 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_sl_cid', ownerId: 'e_silo', ownerKind: 'entity', name: 'cidade', position: { x: 628, y: 564 } }, FIXED_NOW);

  d = addRelationship(
    d,
    {
      id: 'r_entrega',
      name: 'Entrega_Safra',
      position: { x: 640, y: 240 },
      notes: 'Relacionamento ternário na safra vigente: registra o consolidado de qual Cooperado entregou qual Grão em qual Silo (peso líquido e umidade média).',
    },
    FIXED_NOW,
  );
  d = connectEntityToRelationship(d, { id: 'c_ent_cp', relationshipId: 'r_entrega', entityId: 'e_coop', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_ent_gr', relationshipId: 'r_entrega', entityId: 'e_grao', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = connectEntityToRelationship(d, { id: 'c_ent_sl', relationshipId: 'r_entrega', entityId: 'e_silo', cardinality: { min: '0', max: 'n' } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_ent_peso', ownerId: 'r_entrega', ownerKind: 'relationship', name: 'peso_liquido_ton', position: { x: 640, y: 140 } }, FIXED_NOW);
  d = addAttribute(d, { id: 'a_ent_umid', ownerId: 'r_entrega', ownerKind: 'relationship', name: 'umidade_percentual', position: { x: 652, y: 164 } }, FIXED_NOW);

  d = addCanvasNote(
    d,
    {
      id: 'n_agro',
      text: 'Minimundo (Cooperativa Agroindustrial):\nTodo Cooperado é obrigatoriamente PF ou PJ — especialização (t,e). Na safra vigente, registra-se num relacionamento ternário qual Cooperado entregou qual Grão em qual Silo, com peso líquido e umidade média.',
      position: { x: 960, y: 460 },
      width: 320,
    },
    FIXED_NOW,
  );

  return arrangeAll(d, notation);
}

export const BRAZILIAN_EXAMPLES: readonly DidacticExample[] = [
  {
    id: 'comercio-varejista',
    title: 'Comércio Varejista & Pedidos',
    sector: 'Comércio',
    level: 'Iniciante',
    concepts: ['1:N', 'N:N com atributos', 'Composto', 'Multivalorado', 'Derivado'],
    summary: 'Clientes, Vendedores, Pedidos e Produtos com endereço composto, telefone multivalorado e valor derivado.',
    create: createComercioVarejista,
  },
  {
    id: 'industria-pcp',
    title: 'Indústria Metalúrgica — PCP & BOM',
    sector: 'Indústria',
    level: 'Intermediário',
    concepts: ['Autorrelacionamento (BOM)', 'Papéis', 'N:N operacional'],
    summary: 'Chão de fábrica estilo SENAI com explosão de materiais (peça pai × componente), ordens de produção e máquinas.',
    create: createIndustriaPcp,
  },
  {
    id: 'clinica-ubs',
    title: 'Clínica Médica / UBS',
    sector: 'Saúde',
    level: 'Intermediário',
    concepts: ['Entidade associativa', 'Opcional', 'Multivalorado'],
    summary: 'Paciente e Médico em Atendimento encapsulado pela Entidade Associativa Consulta para solicitação de Exames.',
    create: createClinicaUbs,
  },
  {
    id: 'condominio-residencial',
    title: 'Condomínio Residencial',
    sector: 'Serviços',
    level: 'Intermediário',
    concepts: ['Entidade fraca', 'Chave parcial (◉)', 'Relacionamento identificador'],
    summary: 'Bloco e Apartamento (entidade fraca dependente do bloco com chave parcial) e moradores residentes.',
    create: createCondominioResidencial,
  },
  {
    id: 'cooperativa-agro',
    title: 'Cooperativa Agroindustrial',
    sector: 'Agronegócio',
    level: 'Avançado',
    concepts: ['Especialização (t,e)', 'Herança de chave', 'Relacionamento ternário'],
    summary: 'Cooperado especializado em PF e PJ (total e exclusiva) + entrega de safra ternária entre Cooperado, Grão e Silo.',
    create: createCooperativaAgro,
  },
];
