import { describe, expect, it } from 'vitest';
import {
  MAX_JAVA_STREAM_BYTES,
  isJavaSerializedStream,
  parseJavaObjectStream,
} from './javaObjectStream.ts';

function encodeUtf(str: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(str));
  return [(bytes.length >> 8) & 0xff, bytes.length & 0xff, ...bytes];
}

describe('javaObjectStream', () => {
  it('identifica cabeçalho Java Object Serialization (AC ED 00 05)', () => {
    expect(isJavaSerializedStream(new Uint8Array([0xac, 0xed, 0x00, 0x05]))).toBe(true);
    expect(isJavaSerializedStream(new Uint8Array([0x3c, 0x3f, 0x78, 0x6d]))).toBe(false);
    expect(isJavaSerializedStream(new Uint8Array([0xac, 0xed]))).toBe(false);
  });

  it('lê string TC_STRING válida e rejeita fluxos truncados, inválidos ou acima de 2 MB', () => {
    const validStr = new Uint8Array([0xac, 0xed, 0x00, 0x05, 0x74, ...encodeUtf('Oficina Mecânica')]);
    const res = parseJavaObjectStream(validStr);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.root).toBe('Oficina Mecânica');
    }

    // Truncado
    const truncated = new Uint8Array([0xac, 0xed, 0x00, 0x05, 0x74, 0x00, 0x20, 0x41]);
    expect(parseJavaObjectStream(truncated).ok).toBe(false);

    // Marcador desconhecido
    const badTag = new Uint8Array([0xac, 0xed, 0x00, 0x05, 0x99]);
    expect(parseJavaObjectStream(badTag).ok).toBe(false);

    // Acima de 2 MB
    const huge = new Uint8Array(MAX_JAVA_STREAM_BYTES + 4);
    huge.set([0xac, 0xed, 0x00, 0x05], 0);
    expect(parseJavaObjectStream(huge).ok).toBe(false);
  });

  it('lê objeto Java simples com campos primitivos e armazena em Object.create(null)', () => {
    // TC_OBJECT (0x73) + TC_CLASSDESC (0x72) "Exemplo" + serialUID(8) + SC_SERIALIZABLE(0x02)
    // + 2 fields: I "ID", Z "parcial" + TC_ENDBLOCKDATA(0x78) + super TC_NULL(0x70)
    // + values: ID=42, parcial=true
    const stream = new Uint8Array([
      0xac, 0xed, 0x00, 0x05,
      0x73, 0x72,
      ...encodeUtf('diagramas.conceitual.Exemplo'),
      0, 0, 0, 0, 0, 0, 0, 1,
      0x02, // SC_SERIALIZABLE
      0x00, 0x02, // 2 fields
      0x49, ...encodeUtf('ID'), // 'I'
      0x5a, ...encodeUtf('parcial'), // 'Z'
      0x78, // TC_ENDBLOCKDATA
      0x70, // super = null
      0x00, 0x00, 0x00, 0x2a, // ID = 42
      0x01, // parcial = true
    ]);

    const res = parseJavaObjectStream(stream);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.root).toMatchObject({
      $kind: 'object',
      className: 'diagramas.conceitual.Exemplo',
    });
    if (res.root && typeof res.root === 'object' && '$kind' in res.root && res.root.$kind === 'object') {
      expect(Object.getPrototypeOf(res.root.fields)).toBeNull();
      expect(res.root.fields['ID']).toBe(42);
      expect(res.root.fields['parcial']).toBe(true);
    }
  });
});
