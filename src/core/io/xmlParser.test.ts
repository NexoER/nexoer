import { describe, expect, it } from 'vitest';
import {
  MAX_XML_DEPTH,
  MAX_XML_SIZE_BYTES,
  findDirectChild,
  findDirectChildren,
  parseXmlDocument,
} from './xmlParser.ts';

describe('xmlParser', () => {
  it('faz parse de XML estilo brModelo com atributos, filhos, texto, self-closing e BOM', () => {
    const xml = `\uFEFF<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- comentário -->
<DIAGRAMA TIPO="tpConceitual" ID="0">
  <Entidade ID="2">
    <Bounds Left="100" Top="200" Width="120" Height="60"/>
    <Texto>Cliente &amp; Parceiro</Texto>
    <Observacao><![CDATA[Linha 1 <br> & "aspas"]]></Observacao>
  </Entidade>
</DIAGRAMA>`;

    const result = parseXmlDocument(xml);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.root.tag).toBe('DIAGRAMA');
    expect(result.root.attributes['TIPO']).toBe('tpConceitual');
    expect(result.root.attributes['ID']).toBe('0');

    const entidade = findDirectChild(result.root, 'Entidade');
    expect(entidade).toBeDefined();
    expect(findDirectChild(entidade!, 'Bounds')?.attributes).toEqual({
      Left: '100',
      Top: '200',
      Width: '120',
      Height: '60',
    });
    expect(findDirectChild(entidade!, 'Texto')?.text).toBe('Cliente & Parceiro');
    expect(findDirectChild(entidade!, 'Observacao')?.text).toBe('Linha 1 <br> & "aspas"');
    expect(findDirectChildren(result.root, 'Entidade')).toHaveLength(1);
  });

  it('decodifica entidades nomeadas, decimais e hexadecimais em atributos e texto', () => {
    const xml = `<Raiz attr="A&apos;B &quot;C&quot; &#231; &#xE3;">&lt;tag&gt; &#10; fim</Raiz>`;
    const result = parseXmlDocument(xml);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.root.attributes['attr']).toBe(`A'B "C" ç ã`);
    expect(result.root.text).toBe('<tag> \n fim');
  });

  it('rejeita declarações DOCTYPE e ENTITY por segurança (proteção contra XXE/expansão)', () => {
    const withDoctype = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe "boom">]><DIAGRAMA/>`;
    const result = parseXmlDocument(withDoctype);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('DOCTYPE');
    }
  });

  it('rejeita XML malformado (tags desbalanceadas, sem raiz, conteúdo extra, aspas abertas)', () => {
    expect(parseXmlDocument('').ok).toBe(false);
    expect(parseXmlDocument('   ').ok).toBe(false);
    expect(parseXmlDocument('<A><B></A>').ok).toBe(false);
    expect(parseXmlDocument('<A><B></B>').ok).toBe(false);
    expect(parseXmlDocument('<A/><B/>').ok).toBe(false);
    expect(parseXmlDocument('<A x="sem-fechar/>').ok).toBe(false);
    expect(parseXmlDocument('<A><!-- aberto').ok).toBe(false);
    expect(parseXmlDocument('<A><![CDATA[aberto</A>').ok).toBe(false);
  });

  it('rejeita XML acima do limite de tamanho e de profundidade máxima', () => {
    const huge = '<A>' + 'x'.repeat(MAX_XML_SIZE_BYTES + 10) + '</A>';
    expect(parseXmlDocument(huge).ok).toBe(false);

    const open = '<N>'.repeat(MAX_XML_DEPTH + 2);
    const close = '</N>'.repeat(MAX_XML_DEPTH + 2);
    const deep = parseXmlDocument(open + close);
    expect(deep.ok).toBe(false);
    if (!deep.ok) {
      expect(deep.error).toContain('profundidade');
    }
  });

  it('protege contra __proto__/constructor, caracteres C0/surrogates, duplo decode e tokens gigantes em erros', () => {
    const protoXml = `<Raiz __proto__="seguro" constructor="ok">&amp;lt; &#0; &#1; &#xD800; &#xFFFE;</Raiz>`;
    const parsed = parseXmlDocument(protoXml);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(Object.getPrototypeOf(parsed.root.attributes)).toBeNull();
      expect(parsed.root.attributes['__proto__']).toBe('seguro');
      expect(parsed.root.attributes['constructor']).toBe('ok');
      expect(parsed.root.text).toBe('&lt; &#0; &#1; &#xD800; &#xFFFE;');
    }

    const hugeTag = 'A'.repeat(200);
    const malformed = parseXmlDocument(`<${hugeTag}>`);
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.error.length).toBeLessThan(150);
      expect(malformed.error).toContain('…');
    }
  });
});
