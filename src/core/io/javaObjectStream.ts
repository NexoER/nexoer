/**
 * Leitor somente-dados do protocolo Java Object Serialization Stream (AC ED 00 05)
 * em TypeScript puro (zero dependências, zero execução de código).
 *
 * Projetado especificamente para ler arquivos `.brM3` gerados pelo brModelo 3.x:
 * - Limite de tamanho (2 MB), profundidade (64) e handles (100.000).
 * - Campos armazenados em `Object.create(null)` (imune a prototype pollution).
 * - Verificação estrita de limites de buffer em toda leitura.
 */

export const JAVA_STREAM_MAGIC_0 = 0xac;
export const JAVA_STREAM_MAGIC_1 = 0xed;
export const JAVA_STREAM_VERSION_HI = 0x00;
export const JAVA_STREAM_VERSION_LO = 0x05;

export const MAX_JAVA_STREAM_BYTES = 2 * 1024 * 1024;
export const MAX_JAVA_HANDLES = 100_000;
export const MAX_JAVA_OBJECT_ARRAY_LEN = 50_000;
export const MAX_JAVA_DEPTH = 64;

const BASE_WIRE_HANDLE = 0x7e0000;

const TC_NULL = 0x70;
const TC_REFERENCE = 0x71;
const TC_CLASSDESC = 0x72;
const TC_OBJECT = 0x73;
const TC_STRING = 0x74;
const TC_ARRAY = 0x75;
const TC_CLASS = 0x76;
const TC_BLOCKDATA = 0x77;
const TC_ENDBLOCKDATA = 0x78;
const TC_RESET = 0x79;
const TC_BLOCKDATALONG = 0x7a;
const TC_LONGSTRING = 0x7c;
const TC_PROXYCLASSDESC = 0x7d;
const TC_ENUM = 0x7e;

const SC_WRITE_METHOD = 0x01;
const SC_SERIALIZABLE = 0x02;
const SC_EXTERNALIZABLE = 0x04;
const SC_BLOCK_DATA = 0x08;

export interface JavaBlockData {
  readonly $kind: 'block';
  readonly data: Uint8Array;
}

export interface JavaEnumValue {
  readonly $kind: 'enum';
  readonly className: string;
  readonly value: string;
}

export interface JavaClassRef {
  readonly $kind: 'class';
  readonly className: string;
}

export interface JavaExtraBlock {
  readonly className: string;
  readonly items: readonly JavaValue[];
}

export interface JavaObject {
  readonly $kind: 'object';
  readonly className: string;
  readonly fields: Record<string, JavaValue>;
  readonly extra: JavaExtraBlock[];
}

export type JavaValue =
  | null
  | boolean
  | number
  | bigint
  | string
  | Uint8Array
  | JavaValue[]
  | JavaObject
  | JavaEnumValue
  | JavaClassRef
  | JavaBlockData;

interface JavaFieldDesc {
  readonly typeCode: string;
  readonly fieldName: string;
}

interface JavaClassDesc {
  readonly $kind: 'classDesc';
  readonly name: string;
  flags: number;
  readonly fields: JavaFieldDesc[];
  superDesc: JavaClassDesc | null;
}

export type JavaStreamParseResult =
  | { readonly ok: true; readonly root: JavaValue }
  | { readonly ok: false; readonly error: string };

export function isJavaSerializedStream(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === JAVA_STREAM_MAGIC_0 &&
    bytes[1] === JAVA_STREAM_MAGIC_1 &&
    bytes[2] === JAVA_STREAM_VERSION_HI &&
    bytes[3] === JAVA_STREAM_VERSION_LO
  );
}

/**
 * Decodifica Modified UTF-8 do Java (usado em TC_STRING / nomes de classe / campos).
 */
function decodeModifiedUtf8(bytes: Uint8Array): string {
  const chars: string[] = [];
  let i = 0;
  const len = bytes.length;
  while (i < len) {
    const b1 = bytes[i++]!;
    if ((b1 & 0x80) === 0) {
      chars.push(String.fromCharCode(b1));
    } else if ((b1 & 0xe0) === 0xc0 && i < len) {
      const b2 = bytes[i++]!;
      chars.push(String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f)));
    } else if ((b1 & 0xf0) === 0xe0 && i + 1 < len) {
      const b2 = bytes[i++]!;
      const b3 = bytes[i++]!;
      chars.push(String.fromCharCode(((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)));
    } else {
      chars.push('\uFFFD');
    }
  }
  return chars.join('');
}

class JavaStreamReader {
  private readonly buf: Uint8Array;
  private readonly view: DataView;
  private pos = 0;
  private depth = 0;
  private readonly handles: Array<JavaValue | JavaClassDesc> = [];

  constructor(buf: Uint8Array) {
    this.buf = buf;
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  private ensure(n: number): void {
    if (n < 0 || this.pos + n > this.buf.length) {
      throw new Error('Fim inesperado do fluxo binário .brM3.');
    }
  }

  private enter(): void {
    this.depth += 1;
    if (this.depth > MAX_JAVA_DEPTH) {
      throw new Error('O arquivo .brM3 excede o limite de profundidade permitido.');
    }
  }

  private leave(): void {
    this.depth -= 1;
  }

  private u8(): number {
    this.ensure(1);
    return this.buf[this.pos++]!;
  }

  private i8(): number {
    this.ensure(1);
    const v = this.view.getInt8(this.pos);
    this.pos += 1;
    return v;
  }

  private u16(): number {
    this.ensure(2);
    const v = this.view.getUint16(this.pos);
    this.pos += 2;
    return v;
  }

  private i16(): number {
    this.ensure(2);
    const v = this.view.getInt16(this.pos);
    this.pos += 2;
    return v;
  }

  private i32(): number {
    this.ensure(4);
    const v = this.view.getInt32(this.pos);
    this.pos += 4;
    return v;
  }

  private i64(): bigint {
    this.ensure(8);
    const v = this.view.getBigInt64(this.pos);
    this.pos += 8;
    return v;
  }

  private f32(): number {
    this.ensure(4);
    const v = this.view.getFloat32(this.pos);
    this.pos += 4;
    return v;
  }

  private f64(): number {
    this.ensure(8);
    const v = this.view.getFloat64(this.pos);
    this.pos += 8;
    return v;
  }

  private bytes(n: number): Uint8Array {
    this.ensure(n);
    const slice = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return slice;
  }

  private utf(): string {
    const len = this.u16();
    return decodeModifiedUtf8(this.bytes(len));
  }

  private longUtf(): string {
    const rawLen = this.i64();
    if (rawLen < 0n || rawLen > BigInt(this.buf.length - this.pos)) {
      throw new Error('Tamanho de string inválido no fluxo binário .brM3.');
    }
    return decodeModifiedUtf8(this.bytes(Number(rawLen)));
  }

  private registerHandle<T extends JavaValue | JavaClassDesc>(val: T): T {
    if (this.handles.length >= MAX_JAVA_HANDLES) {
      throw new Error('O arquivo .brM3 excede o limite máximo de objetos suportados.');
    }
    this.handles.push(val);
    return val;
  }

  private readHandle(): JavaValue | JavaClassDesc {
    const idx = this.i32() - BASE_WIRE_HANDLE;
    if (idx < 0 || idx >= this.handles.length) {
      throw new Error('Referência interna inválida no fluxo binário .brM3.');
    }
    return this.handles[idx]!;
  }

  readStream(): JavaValue {
    if (!isJavaSerializedStream(this.buf)) {
      throw new Error('Cabeçalho binário .brM3 inválido.');
    }
    this.pos = 4;
    return this.readContent();
  }

  private readContent(): JavaValue {
    this.enter();
    try {
      const tc = this.u8();
      switch (tc) {
        case TC_NULL:
          return null;
        case TC_REFERENCE: {
          const ref = this.readHandle();
          if (ref !== null && typeof ref === 'object' && '$kind' in ref && ref.$kind === 'classDesc') {
            return { $kind: 'class', className: ref.name };
          }
          return ref as JavaValue;
        }
        case TC_OBJECT:
          return this.readObject();
        case TC_STRING:
          return this.registerHandle(this.utf());
        case TC_LONGSTRING:
          return this.registerHandle(this.longUtf());
        case TC_ARRAY:
          return this.readArray();
        case TC_CLASS: {
          const cd = this.readClassDescRef();
          return this.registerHandle<JavaClassRef>({
            $kind: 'class',
            className: cd ? cd.name : 'java.lang.Object',
          });
        }
        case TC_BLOCKDATA: {
          const len = this.u8();
          return { $kind: 'block', data: this.bytes(len) };
        }
        case TC_BLOCKDATALONG: {
          const len = this.i32();
          if (len < 0) throw new Error('Bloco de dados com tamanho negativo no .brM3.');
          return { $kind: 'block', data: this.bytes(len) };
        }
        case TC_ENUM:
          return this.readEnum();
        case TC_RESET:
          this.handles.length = 0;
          return this.readContent();
        case TC_CLASSDESC: {
          const cd = this.readClassDesc();
          return { $kind: 'class', className: cd.name };
        }
        case TC_PROXYCLASSDESC: {
          const cd = this.readProxyClassDesc();
          return { $kind: 'class', className: cd.name };
        }
        default:
          throw new Error(`Marcador binário não suportado (0x${tc.toString(16)}) no arquivo .brM3.`);
      }
    } finally {
      this.leave();
    }
  }

  private readClassDescRef(): JavaClassDesc | null {
    const tc = this.u8();
    if (tc === TC_NULL) return null;
    if (tc === TC_REFERENCE) {
      const ref = this.readHandle();
      if (ref !== null && typeof ref === 'object' && '$kind' in ref && ref.$kind === 'classDesc') {
        return ref;
      }
      throw new Error('Referência de descritor de classe inválida no .brM3.');
    }
    if (tc === TC_CLASSDESC) return this.readClassDesc();
    if (tc === TC_PROXYCLASSDESC) return this.readProxyClassDesc();
    throw new Error(`Descritor de classe inesperado (0x${tc.toString(16)}) no .brM3.`);
  }

  private readProxyClassDesc(): JavaClassDesc {
    const cd = this.registerHandle<JavaClassDesc>({
      $kind: 'classDesc',
      name: '$Proxy',
      flags: 0,
      fields: [],
      superDesc: null,
    });
    const ifaceCount = this.i32();
    if (ifaceCount < 0 || ifaceCount > 256) {
      throw new Error('Número inválido de interfaces proxy no .brM3.');
    }
    for (let i = 0; i < ifaceCount; i += 1) {
      this.utf();
    }
    this.readAnnotations();
    cd.superDesc = this.readClassDescRef();
    return cd;
  }

  private readClassDesc(): JavaClassDesc {
    const name = this.utf();
    this.i64(); // serialVersionUID
    const cd = this.registerHandle<JavaClassDesc>({
      $kind: 'classDesc',
      name,
      flags: 0,
      fields: [],
      superDesc: null,
    });
    cd.flags = this.u8();
    const fieldCount = this.u16();
    for (let i = 0; i < fieldCount; i += 1) {
      const typeCode = String.fromCharCode(this.u8());
      const fieldName = this.utf();
      if (typeCode === 'L' || typeCode === '[') {
        this.readContent(); // className1 (TC_STRING ou TC_REFERENCE)
      }
      cd.fields.push({ typeCode, fieldName });
    }
    this.readAnnotations();
    cd.superDesc = this.readClassDescRef();
    return cd;
  }

  private readAnnotations(): JavaValue[] {
    const items: JavaValue[] = [];
    while (true) {
      this.ensure(1);
      if (this.buf[this.pos] === TC_ENDBLOCKDATA) {
        this.pos += 1;
        return items;
      }
      items.push(this.readContent());
    }
  }

  private readFieldValue(typeCode: string): JavaValue {
    switch (typeCode) {
      case 'B':
        return this.i8();
      case 'C':
        return String.fromCharCode(this.u16());
      case 'D':
        return this.f64();
      case 'F':
        return this.f32();
      case 'I':
        return this.i32();
      case 'J':
        return this.i64();
      case 'S':
        return this.i16();
      case 'Z':
        return this.u8() !== 0;
      case 'L':
      case '[':
        return this.readContent();
      default:
        throw new Error(`Tipo de campo Java desconhecido (${typeCode}) no .brM3.`);
    }
  }

  private readObject(): JavaObject {
    const cd = this.readClassDescRef();
    if (!cd) {
      throw new Error('Objeto sem descritor de classe no .brM3.');
    }
    const obj = this.registerHandle<JavaObject>({
      $kind: 'object',
      className: cd.name,
      fields: Object.create(null) as Record<string, JavaValue>,
      extra: [],
    });

    const chain: JavaClassDesc[] = [];
    let cur: JavaClassDesc | null = cd;
    while (cur) {
      chain.push(cur);
      if (chain.length > MAX_JAVA_DEPTH) {
        throw new Error('Hierarquia de classes excede o limite permitido no .brM3.');
      }
      cur = cur.superDesc;
    }
    chain.reverse();

    for (const c of chain) {
      if ((c.flags & SC_SERIALIZABLE) !== 0) {
        for (const f of c.fields) {
          obj.fields[f.fieldName] = this.readFieldValue(f.typeCode);
        }
        if ((c.flags & SC_WRITE_METHOD) !== 0) {
          const items = this.readAnnotations();
          if (items.length > 0) {
            obj.extra.push({ className: c.name, items });
          }
        }
      } else if ((c.flags & SC_EXTERNALIZABLE) !== 0) {
        if ((c.flags & SC_BLOCK_DATA) !== 0) {
          const items = this.readAnnotations();
          if (items.length > 0) {
            obj.extra.push({ className: c.name, items });
          }
        } else {
          throw new Error(`Classe Externalizable sem block-data não suportada (${c.name}).`);
        }
      }
    }

    return obj;
  }

  private readArray(): Uint8Array | JavaValue[] {
    const cd = this.readClassDescRef();
    if (!cd || cd.name.length < 2) {
      throw new Error('Descritor de array inválido no .brM3.');
    }
    const len = this.i32();
    if (len < 0) {
      throw new Error('Array com tamanho negativo no .brM3.');
    }
    const elemType = cd.name[1]!;
    if (elemType === 'B') {
      const slice = this.bytes(len);
      return this.registerHandle(new Uint8Array(slice));
    }
    if (len > MAX_JAVA_OBJECT_ARRAY_LEN) {
      throw new Error('Array excede o limite máximo de itens suportados no .brM3.');
    }
    const arr = this.registerHandle<JavaValue[]>(new Array<JavaValue>(len));
    for (let i = 0; i < len; i += 1) {
      arr[i] = this.readFieldValue(elemType);
    }
    return arr;
  }

  private readEnum(): JavaEnumValue {
    const cd = this.readClassDescRef();
    const en = this.registerHandle<{ $kind: 'enum'; className: string; value: string }>({
      $kind: 'enum',
      className: cd ? cd.name : 'java.lang.Enum',
      value: '',
    });
    const val = this.readContent();
    en.value = typeof val === 'string' ? val : '';
    return en;
  }
}

export function parseJavaObjectStream(bytes: Uint8Array): JavaStreamParseResult {
  if (bytes.length > MAX_JAVA_STREAM_BYTES) {
    return { ok: false, error: 'O arquivo .brM3 excede o tamanho máximo suportado (2 MB).' };
  }
  if (!isJavaSerializedStream(bytes)) {
    return { ok: false, error: 'Arquivo não possui cabeçalho válido de .brM3 binário.' };
  }
  try {
    const reader = new JavaStreamReader(bytes);
    const root = reader.readStream();
    return { ok: true, root };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro desconhecido ao ler .brM3 binário.';
    return { ok: false, error: message };
  }
}
