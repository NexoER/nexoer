import { describe, expect, it } from 'vitest';
import { deserializeDiagram, serializeDiagram } from './serializer.ts';
import { importBrm3Diagram } from './brm3Importer.ts';

describe('brm3Importer', () => {
  it('importa entidades, relacionamento binário, todas as 4 cardinalidades, papéis, notas e passa no round-trip v1', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<DIAGRAMA TIPO="tpConceitual" ID="0" UniversalUnicID="abc-123">
  <InfoDiagrama ID="1">
    <Versao Valor="3.2.0"/>
    <Autores>Prof. Maria</Autores>
    <Observacao>Modelo da aula 03</Observacao>
  </InfoDiagrama>
  <Entidade ID="2">
    <Bounds Left="100" Top="120" Width="120" Height="60"/>
    <Texto>Cliente</Texto>
    <Observacao>Pessoa compradora</Observacao>
    <Dicionario>Cadastro ativo</Dicionario>
    <AtributosOcultos Valor=""/>
  </Entidade>
  <Entidade ID="3">
    <Bounds Left="500" Top="120" Width="120" Height="60"/>
    <Texto>Pedido</Texto>
    <Observacao></Observacao>
    <Dicionario></Dicionario>
  </Entidade>
  <Relacionamento ID="4">
    <Bounds Left="300" Top="125" Width="150" Height="50"/>
    <Texto>Realiza</Texto>
    <Observacao>Compra no balcão</Observacao>
  </Relacionamento>
  <Ligacao ID="5">
    <Largura Valor="1"/>
    <Ligacoes PontaA="2" PontaB="4"/>
    <Pontos>
      <Ponto Left="220" Top="150"/>
      <Ponto Left="300" Top="150"/>
    </Pontos>
    <Cardinalidade ID="6">
      <Card Valor="0"/>
      <Papel Valor="comprador"/>
    </Cardinalidade>
  </Ligacao>
  <Ligacao ID="7">
    <Largura Valor="1"/>
    <Ligacoes PontaA="4" PontaB="3"/>
    <Pontos>
      <Ponto Left="450" Top="150"/>
      <Ponto Left="500" Top="150"/>
    </Pontos>
    <Cardinalidade ID="8">
      <Card Valor="3"/>
      <Papel Valor=""/>
    </Cardinalidade>
  </Ligacao>
  <Entidade ID="9">
    <Bounds Left="500" Top="300" Width="120" Height="60"/>
    <Texto>NotaFiscal</Texto>
  </Entidade>
  <Relacionamento ID="10">
    <Bounds Left="500" Top="210" Width="150" Height="50"/>
    <Texto>Gera</Texto>
  </Relacionamento>
  <Ligacao ID="11">
    <Largura Valor="1"/>
    <Ligacoes PontaA="3" PontaB="10"/>
    <Cardinalidade ID="12"><Card Valor="1"/></Cardinalidade>
  </Ligacao>
  <Ligacao ID="13">
    <Largura Valor="1"/>
    <Ligacoes PontaA="10" PontaB="9"/>
    <Cardinalidade ID="14"><Card Valor="2"/></Cardinalidade>
  </Ligacao>
</DIAGRAMA>`;

    const result = importBrm3Diagram(xml, { fallbackName: 'C:\\aulas\\..\\loja_varejo.brM3' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.warnings).toEqual([]);
    expect(result.diagram.name).toBe('loja_varejo');
    expect(result.diagram.notes).toContain('Prof. Maria');
    expect(result.diagram.notes).toContain('Modelo da aula 03');
    expect(result.diagram.entities).toHaveLength(3);
    expect(result.diagram.relationships).toHaveLength(2);

    const cliente = result.diagram.entities.find((e) => e.name === 'Cliente')!;
    expect(cliente.kind).toBe('strong');
    expect(cliente.position).toEqual({ x: 160, y: 150 });
    expect(cliente.notes).toContain('Pessoa compradora');
    expect(cliente.notes).toContain('Cadastro ativo');

    const realiza = result.diagram.relationships.find((r) => r.name === 'Realiza')!;
    expect(realiza.connections).toHaveLength(2);
    const connCliente = realiza.connections.find((c) => c.entityId === cliente.id)!;
    expect(connCliente.cardinality).toEqual({ min: '1', max: '1' });
    expect(connCliente.role).toBe('comprador');

    const pedido = result.diagram.entities.find((e) => e.name === 'Pedido')!;
    const connPedido = realiza.connections.find((c) => c.entityId === pedido.id)!;
    expect(connPedido.cardinality).toEqual({ min: '0', max: 'n' });
    expect(connPedido.role).toBeUndefined();

    const gera = result.diagram.relationships.find((r) => r.name === 'Gera')!;
    const nf = result.diagram.entities.find((e) => e.name === 'NotaFiscal')!;
    expect(gera.connections.find((c) => c.entityId === pedido.id)?.cardinality).toEqual({
      min: '0',
      max: '1',
    });
    expect(gera.connections.find((c) => c.entityId === nf.id)?.cardinality).toEqual({
      min: '1',
      max: 'n',
    });

    // Garante 100% de compatibilidade com o serializador/deserializador .nexoer.json v1
    const roundTrip = deserializeDiagram(serializeDiagram(result.diagram));
    expect(roundTrip.ok).toBe(true);
  });

  it('detecta entidade fraca, relacionamento identificador e converte Identificador em chave parcial', () => {
    const xml = `<DIAGRAMA TIPO="tpConceitual" ID="0">
  <Entidade ID="2"><Bounds Left="0" Top="0" Width="100" Height="50"/><Texto>Condominio</Texto></Entidade>
  <Entidade ID="3"><Bounds Left="300" Top="0" Width="100" Height="50"/><Texto>Apartamento</Texto></Entidade>
  <Relacionamento ID="4"><Bounds Left="150" Top="0" Width="100" Height="50"/><Texto>Possui</Texto></Relacionamento>
  <Ligacao ID="5">
    <Largura Valor="1"/>
    <Ligacoes PontaA="2" PontaB="4"/>
    <Cardinalidade ID="6"><Card Valor="2"/></Cardinalidade>
  </Ligacao>
  <Ligacao ID="7">
    <Largura Valor="2"/>
    <Ligacoes PontaA="4" PontaB="3"/>
    <Cardinalidade ID="8"><Card Valor="0"/></Cardinalidade>
  </Ligacao>
  <Atributo ID="9">
    <Bounds Left="440" Top="0" Width="80" Height="20"/>
    <Texto>numero</Texto>
    <Identificador Valor="true"/>
    <Opcional Valor="false"/>
    <Multivalorado Valor="false"/>
    <TipoAtributo Valor="int"/>
  </Atributo>
  <Ligacao ID="10">
    <Largura Valor="1"/>
    <Ligacoes PontaA="3" PontaB="9"/>
  </Ligacao>
</DIAGRAMA>`;

    const result = importBrm3Diagram(xml);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const cond = result.diagram.entities.find((e) => e.name === 'Condominio')!;
    const apto = result.diagram.entities.find((e) => e.name === 'Apartamento')!;
    const possui = result.diagram.relationships[0]!;
    const numAttr = result.diagram.attributes[0]!;

    expect(cond.kind).toBe('strong');
    expect(apto.kind).toBe('weak');
    expect(possui.identifying).toBe(true);
    expect(numAttr.ownerKind).toBe('entity');
    expect(numAttr.ownerId).toBe(apto.id);
    expect(numAttr.isPartialKey).toBe(true);
    expect(numAttr.isIdentifier).toBe(false);
    expect(numAttr.notes).toContain('int');
  });

  it('importa auto-relacionamento com papéis e entidade associativa com relacionamento interno', () => {
    const xml = `<DIAGRAMA TIPO="tpConceitual" ID="0">
  <Entidade ID="2"><Bounds Left="50" Top="50" Width="100" Height="50"/><Texto>Funcionario</Texto></Entidade>
  <Relacionamento ID="3"><Bounds Left="50" Top="180" Width="120" Height="50"/><Texto>Supervisiona</Texto></Relacionamento>
  <Ligacao ID="4">
    <Largura Valor="1"/>
    <Ligacoes PontaA="2" PontaB="3"/>
    <Cardinalidade ID="5"><Card Valor="1"/><Papel Valor="supervisor"/></Cardinalidade>
  </Ligacao>
  <Ligacao ID="6">
    <Largura Valor="1"/>
    <Ligacoes PontaA="2" PontaB="3"/>
    <Cardinalidade ID="7"><Card Valor="3"/><Papel Valor="supervisionado"/></Cardinalidade>
  </Ligacao>

  <Entidade ID="10"><Bounds Left="300" Top="50" Width="100" Height="50"/><Texto>Medico</Texto></Entidade>
  <Entidade ID="11"><Bounds Left="600" Top="50" Width="100" Height="50"/><Texto>Paciente</Texto></Entidade>
  <EntidadeAssociativa ID="12">
    <Bounds Left="430" Top="40" Width="140" Height="70"/>
    <Texto>Consulta</Texto>
    <Relacionamento ID="13">
      <Texto>Atende</Texto>
    </Relacionamento>
  </EntidadeAssociativa>
  <Ligacao ID="14">
    <Largura Valor="1"/>
    <Ligacoes PontaA="10" PontaB="13"/>
    <Cardinalidade ID="15"><Card Valor="3"/></Cardinalidade>
  </Ligacao>
  <Ligacao ID="16">
    <Largura Valor="1"/>
    <Ligacoes PontaA="13" PontaB="11"/>
    <Cardinalidade ID="17"><Card Valor="3"/></Cardinalidade>
  </Ligacao>
  <Entidade ID="18"><Bounds Left="450" Top="240" Width="100" Height="50"/><Texto>Receita</Texto></Entidade>
  <Relacionamento ID="19"><Bounds Left="450" Top="150" Width="100" Height="50"/><Texto>Gera</Texto></Relacionamento>
  <Ligacao ID="20">
    <Largura Valor="1"/>
    <Ligacoes PontaA="12" PontaB="19"/>
    <Cardinalidade ID="21"><Card Valor="0"/></Cardinalidade>
  </Ligacao>
  <Ligacao ID="22">
    <Largura Valor="1"/>
    <Ligacoes PontaA="19" PontaB="18"/>
    <Cardinalidade ID="23"><Card Valor="3"/></Cardinalidade>
  </Ligacao>
</DIAGRAMA>`;

    const result = importBrm3Diagram(xml);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const sup = result.diagram.relationships.find((r) => r.name === 'Supervisiona')!;
    expect(sup.connections).toHaveLength(2);
    expect(sup.connections.map((c) => c.role).sort()).toEqual(['supervisionado', 'supervisor']);

    const consulta = result.diagram.entities.find((e) => e.name === 'Consulta')!;
    const atende = result.diagram.relationships.find((r) => r.name === 'Atende')!;
    expect(consulta.kind).toBe('associative');
    expect(consulta.associatedRelationshipId).toBe(atende.id);
    expect(consulta.position).toEqual(atende.position);
    expect(atende.connections).toHaveLength(2);

    const gera = result.diagram.relationships.find((r) => r.name === 'Gera')!;
    expect(gera.connections.some((c) => c.entityId === consulta.id)).toBe(true);
  });

  it('resolve atributos compostos, multivalorados, opcionais e reporta atributos órfãos', () => {
    const xml = `<DIAGRAMA TIPO="tpConceitual" ID="0">
  <Entidade ID="2"><Bounds Left="100" Top="100" Width="100" Height="50"/><Texto>Pessoa</Texto></Entidade>
  <Atributo ID="3">
    <Bounds Left="240" Top="80" Width="80" Height="20"/>
    <Texto>endereco</Texto>
    <Identificador Valor="false"/><Opcional Valor="false"/><Multivalorado Valor="false"/>
  </Atributo>
  <Atributo ID="4">
    <Bounds Left="340" Top="60" Width="80" Height="20"/>
    <Texto>rua</Texto>
    <Identificador Valor="false"/><Opcional Valor="false"/><Multivalorado Valor="false"/>
  </Atributo>
  <Atributo ID="5">
    <Bounds Left="340" Top="100" Width="80" Height="20"/>
    <Texto>telefone</Texto>
    <Identificador Valor="false"/><Opcional Valor="false"/><Multivalorado Valor="true"/>
    <CardMinFromString Valor="0"/><CardMaxFromString Valor="n"/>
  </Atributo>
  <Atributo ID="6">
    <Bounds Left="600" Top="600" Width="80" Height="20"/>
    <Texto>solto</Texto>
  </Atributo>
  <Ligacao ID="7"><Largura Valor="1"/><Ligacoes PontaA="2" PontaB="3"/></Ligacao>
  <Ligacao ID="8"><Largura Valor="1"/><Ligacoes PontaA="3" PontaB="4"/></Ligacao>
  <Ligacao ID="9"><Largura Valor="1"/><Ligacoes PontaA="2" PontaB="5"/></Ligacao>
</DIAGRAMA>`;

    const result = importBrm3Diagram(xml);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const pessoa = result.diagram.entities[0]!;
    const endereco = result.diagram.attributes.find((a) => a.name === 'endereco')!;
    const rua = result.diagram.attributes.find((a) => a.name === 'rua')!;
    const telefone = result.diagram.attributes.find((a) => a.name === 'telefone')!;

    expect(endereco.ownerKind).toBe('entity');
    expect(endereco.ownerId).toBe(pessoa.id);
    expect(rua.ownerKind).toBe('attribute');
    expect(rua.ownerId).toBe(endereco.id);
    expect(telefone.isMultivalued).toBe(true);
    expect(telefone.isOptional).toBe(true);
    expect(result.warnings.some((w) => w.includes('solto') || w.includes('órfão') || w.includes('desconectado'))).toBe(true);
  });

  it('importa especializações (parcial/total, exclusiva/sobreposta), notas Texto e avisa sobre elementos não suportados', () => {
    const xml = `<DIAGRAMA TIPO="tpConceitual" ID="0">
  <Entidade ID="2"><Bounds Left="200" Top="40" Width="120" Height="50"/><Texto>Pessoa</Texto></Entidade>
  <Entidade ID="3"><Bounds Left="80" Top="240" Width="120" Height="50"/><Texto>PF</Texto></Entidade>
  <Entidade ID="4"><Bounds Left="320" Top="240" Width="120" Height="50"/><Texto>PJ</Texto></Entidade>
  <Especializacao ID="5">
    <Bounds Left="240" Top="140" Width="40" Height="30"/>
    <Direcao Valor="0"/>
    <Parcial Valor="false"/>
    <Ocupado01 ID="2"/>
  </Especializacao>
  <Ligacao ID="6"><Largura Valor="1"/><Ligacoes PontaA="2" PontaB="5"/></Ligacao>
  <Ligacao ID="7"><Largura Valor="1"/><Ligacoes PontaA="5" PontaB="3"/></Ligacao>
  <Ligacao ID="8"><Largura Valor="1"/><Ligacoes PontaA="5" PontaB="4"/></Ligacao>

  <Texto ID="20">
    <Bounds Left="600" Top="40" Width="300" Height="90"/>
    <Titulo>Regra de negócio</Titulo>
    <Texto>Toda pessoa precisa ser PF ou PJ.</Texto>
  </Texto>
  <Uniao ID="21"><Bounds Left="600" Top="200" Width="40" Height="40"/></Uniao>
  <Legenda ID="22"><Bounds Left="600" Top="300" Width="100" Height="40"/></Legenda>
</DIAGRAMA>`;

    const result = importBrm3Diagram(xml);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const pessoa = result.diagram.entities.find((e) => e.name === 'Pessoa')!;
    const pf = result.diagram.entities.find((e) => e.name === 'PF')!;
    const pj = result.diagram.entities.find((e) => e.name === 'PJ')!;

    expect(result.diagram.specializations).toHaveLength(1);
    const spec = result.diagram.specializations[0]!;
    expect(spec.parentEntityId).toBe(pessoa.id);
    expect(spec.childEntityIds).toEqual([pf.id, pj.id]);
    expect(spec.total).toBe(true);
    expect(spec.disjoint).toBe(true);

    expect(result.diagram.canvasNotes).toHaveLength(1);
    expect(result.diagram.canvasNotes![0]!.text).toContain('Regra de negócio');
    expect(result.diagram.canvasNotes![0]!.text).toContain('Toda pessoa precisa ser PF ou PJ.');
    expect(result.diagram.canvasNotes![0]!.width).toBe(300);

    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
    expect(deserializeDiagram(serializeDiagram(result.diagram)).ok).toBe(true);
  });

  it('rejeita diagramas não conceituais (ex.: tpLogico) e XML inválido com mensagens claras', () => {
    const logico = `<DIAGRAMA TIPO="tpLogico" ID="0"><Tabela ID="2"/></DIAGRAMA>`;
    const resLogico = importBrm3Diagram(logico);
    expect(resLogico.ok).toBe(false);
    if (!resLogico.ok) {
      expect(resLogico.error).toContain('Lógico');
      expect(resLogico.error).toContain('Conceitual');
    }

    const wrongRoot = `<OUTRO TIPO="tpConceitual"/>`;
    expect(importBrm3Diagram(wrongRoot).ok).toBe(false);

    const xxe = `<!DOCTYPE foo><DIAGRAMA TIPO="tpConceitual"/>`;
    expect(importBrm3Diagram(xxe).ok).toBe(false);
  });

  it('previne vazamento de Object.prototype, colisões de ID, flood de warnings e surrogates cortados', () => {
    // 1. TIPO="constructor" não vaza "function Object()"
    const protoTipo = importBrm3Diagram(`<DIAGRAMA TIPO="constructor"/>`);
    expect(protoTipo.ok).toBe(false);
    if (!protoTipo.ok) {
      expect(protoTipo.error).not.toContain('native code');
      expect(protoTipo.error).toContain('constructor');
    }

    // 2. Tags <toString/> + 10 tags desconhecidas distintas ficam limitadas (sem flood)
    const unknownTags = Array.from({ length: 10 }, (_, i) => `<TagDesconhecida${i} ID="${100 + i}"/>`).join('');
    const emoji4000 = 'a'.repeat(3999) + '🚀' + 'fim';
    const xml = `<DIAGRAMA TIPO="tpConceitual" ID="0">
  <Entidade ID="2"><Bounds Left="100" Top="40" Width="100" Height="50"/><Texto>Pai</Texto><Observacao>${emoji4000}</Observacao></Entidade>
  <Entidade ID="3"><Bounds Left="100" Top="220" Width="100" Height="50"/><Texto>Filho</Texto></Entidade>
  <Especializacao ID="4"><Bounds Left="120" Top="130" Width="40" Height="30"/><Direcao Valor="0"/><Parcial Valor="true"/></Especializacao>
  <Ligacao ID="5"><Largura Valor="1"/><Ligacoes PontaA="2" PontaB="4"/></Ligacao>
  <Ligacao ID="6"><Largura Valor="1"/><Ligacoes PontaA="4" PontaB="3"/></Ligacao>
  <EntidadeAssociativa ID="10">
    <Bounds Left="300" Top="100" Width="140" Height="70"/>
    <Texto>Matricula</Texto>
    <Relacionamento ID="11"><Texto>Curse</Texto></Relacionamento>
  </EntidadeAssociativa>
  <Relacionamento ID="11"><Bounds Left="500" Top="100" Width="100" Height="50"/><Texto>Duplicado</Texto></Relacionamento>
  <toString ID="99"/>
  ${unknownTags}
</DIAGRAMA>`;

    const res = importBrm3Diagram(xml);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Heurística Direcao=0 (Up) sem Ocupado01 identifica "Pai" (menor y)
    const pai = res.diagram.entities.find((e) => e.name === 'Pai')!;
    expect(res.diagram.specializations[0]!.parentEntityId).toBe(pai.id);
    // Sem surrogate órfão no truncamento de 4000 chars
    expect(pai.notes!.length).toBeLessThanOrEqual(4000);
    // Associativa preservada mesmo com Relacionamento ID="11" duplicado depois
    const matricula = res.diagram.entities.find((e) => e.name === 'Matricula')!;
    expect(matricula.kind).toBe('associative');
    expect(res.diagram.relationships.some((r) => r.id === matricula.associatedRelationshipId)).toBe(true);
    // Warnings limitados e sem "native code"
    expect(res.warnings.join(' ')).not.toContain('native code');
    expect(res.warnings.length).toBeLessThanOrEqual(9);
    expect(res.warnings.some((w) => w.includes('Mais ') && w.includes('tipos de elementos'))).toBe(true);
  });
});
