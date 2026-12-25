import { describe, expect, it } from 'vitest';
import { toSafeFilename } from './filename.ts';

describe('toSafeFilename', () => {
  it('preserva acentos e espaços simples adicionando extensão padrão .nexoer.json', () => {
    expect(toSafeFilename('Sistema Acadêmico 2026')).toBe('Sistema Acadêmico 2026.nexoer.json');
  });

  it('remove sufixos duplicados conhecidos antes de anexar a extensão', () => {
    expect(toSafeFilename('Loja Online.nexoer.json')).toBe('Loja Online.nexoer.json');
    expect(toSafeFilename('Loja.json', '.svg')).toBe('Loja.svg');
    expect(toSafeFilename('Prova.nexoer.json', '-pb.png')).toBe('Prova-pb.png');
    expect(toSafeFilename('Cliente-chen.svg', '-chen.svg')).toBe('Cliente-chen.svg');
    expect(toSafeFilename('Cliente-chen-pb.png', '-chen-pb.png')).toBe('Cliente-chen-pb.png');
  });

  it('sanitiza caracteres proibidos no Windows, macOS e Linux e caracteres de controle', () => {
    expect(toSafeFilename('A/B:C*D?"E<F>G|H\u0000I')).toBe('A-B-C-D-E-F-G-HI.nexoer.json');
  });

  it('protege nomes reservados do Windows (CON, AUX, NUL, COM1, LPT9)', () => {
    expect(toSafeFilename('CON')).toBe('diagrama-CON.nexoer.json');
    expect(toSafeFilename('aux.txt')).toBe('diagrama-aux.txt.nexoer.json');
    expect(toSafeFilename('lpt9')).toBe('diagrama-lpt9.nexoer.json');
    expect(toSafeFilename('nul', '.svg')).toBe('diagrama-nul.svg');
  });

  it('usa fallback "diagrama" para strings vazias ou compostas apenas por pontos/espaços', () => {
    expect(toSafeFilename('   ...   ')).toBe('diagrama.nexoer.json');
    expect(toSafeFilename('///')).toBe('diagrama.nexoer.json');
  });

  it('limita a base a 80 caracteres sem deixar ponto ou espaço pendente no final', () => {
    const longName = `${'a'.repeat(79)}.${'b'.repeat(40)}`;
    const result = toSafeFilename(longName);
    const base = result.slice(0, -'.nexoer.json'.length);
    expect(base.length).toBeLessThanOrEqual(80);
    expect(base.endsWith('.')).toBe(false);
    expect(base.endsWith(' ')).toBe(false);
  });

  it('não corta surrogate pairs (emojis) ao meio e remove caracteres Bidi Override (RLO)', () => {
    const emojiEdge = `${'a'.repeat(79)}🚀extra`;
    const emojiRes = toSafeFilename(emojiEdge);
    // Sem lone surrogate (\uD800-\uDFFF solto)
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(emojiRes)).toBe(false);
    expect(emojiRes).toBe(`${'a'.repeat(79)}🚀.nexoer.json`);

    const bidiName = `modelo\u202Egpj.exe`;
    const bidiRes = toSafeFilename(bidiName);
    expect(bidiRes).not.toContain('\u202E');
    expect(bidiRes.endsWith('.nexoer.json')).toBe(true);

    // Zero-width, sufixo .md/-dicionario.md e COM0/LPT¹ reservados do Windows
    expect(toSafeFilename('\u200B\uFEFF')).toBe('diagrama.nexoer.json');
    expect(toSafeFilename('Loja-dicionario.md', '-dicionario.md')).toBe('Loja-dicionario.md');
    expect(toSafeFilename('COM0')).toBe('diagrama-COM0.nexoer.json');
    expect(toSafeFilename('LPT¹')).toBe('diagrama-LPT¹.nexoer.json');
  });
});
