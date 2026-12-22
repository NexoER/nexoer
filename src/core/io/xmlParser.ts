/**
 * Parser XML minimalista e endurecido em TypeScript puro (sem DOMParser nem dependências).
 * Projetado especificamente para arquivos .brM3 do brModelo 3.x:
 * - Rejeita <!DOCTYPE> e <!ENTITY> (proteção contra XXE / billion laughs).
 * - Impõe limites de tamanho, profundidade, quantidade de elementos e atributos.
 * - Decodifica entidades XML padrão e numéricas e preserva seções CDATA.
 */

export const MAX_XML_SIZE_BYTES = 2 * 1024 * 1024;
export const MAX_XML_DEPTH = 32;
export const MAX_XML_ELEMENTS = 50_000;
export const MAX_XML_ATTRIBUTES_PER_ELEMENT = 64;

export interface XmlElement {
  readonly tag: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: readonly XmlElement[];
  readonly text: string;
}

export type XmlParseResult =
  | { readonly ok: true; readonly root: XmlElement }
  | { readonly ok: false; readonly error: string };

interface MutableXmlElement {
  tag: string;
  attributes: Record<string, string>;
  children: MutableXmlElement[];
  textParts: string[];
}

const NAME_START_RE = /[A-Za-z_]/;
const NAME_CHAR_RE = /[A-Za-z0-9_.:-]/;
const MAX_ERROR_TOKEN_LENGTH = 60;

function formatTokenForError(token: string): string {
  if (token.length <= MAX_ERROR_TOKEN_LENGTH) return token;
  return `${token.slice(0, MAX_ERROR_TOKEN_LENGTH)}…`;
}

function isValidXml10CodePoint(code: number): boolean {
  if (!Number.isInteger(code)) return false;
  if (code === 0x09 || code === 0x0a || code === 0x0d) return true;
  if (code >= 0x20 && code <= 0xd7ff) return true;
  if (code >= 0xe000 && code <= 0xfffd) return true;
  if (code >= 0x10000 && code <= 0x10ffff) return true;
  return false;
}

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function decodeXmlEntities(raw: string): string {
  if (!raw.includes('&')) return raw;
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);/g, (match, body: string) => {
    switch (body) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        if (body.startsWith('#x') || body.startsWith('#X')) {
          const code = Number.parseInt(body.slice(2), 16);
          if (isValidXml10CodePoint(code)) {
            return String.fromCodePoint(code);
          }
          return match;
        }
        if (body.startsWith('#')) {
          const code = Number.parseInt(body.slice(1), 10);
          if (isValidXml10CodePoint(code)) {
            return String.fromCodePoint(code);
          }
          return match;
        }
        return match;
      }
    }
  });
}

function freezeElement(el: MutableXmlElement): XmlElement {
  return {
    tag: el.tag,
    attributes: el.attributes,
    children: el.children.map(freezeElement),
    text: el.textParts.join(''),
  };
}

export function parseXmlDocument(rawInput: string): XmlParseResult {
  if (typeof rawInput !== 'string') {
    return { ok: false, error: 'Conteúdo XML inválido.' };
  }
  if (rawInput.length > MAX_XML_SIZE_BYTES) {
    return { ok: false, error: 'O arquivo XML excede o tamanho máximo suportado (2 MB).' };
  }

  const input = rawInput.startsWith('\uFEFF') ? rawInput.slice(1) : rawInput;
  const len = input.length;
  let pos = 0;

  const stack: MutableXmlElement[] = [];
  let root: MutableXmlElement | null = null;
  let elementCount = 0;

  const skipSpaces = (): void => {
    while (pos < len && isWhitespace(input[pos]!)) {
      pos += 1;
    }
  };

  const readName = (): string => {
    const start = pos;
    if (pos < len && NAME_START_RE.test(input[pos]!)) {
      pos += 1;
      while (pos < len && NAME_CHAR_RE.test(input[pos]!)) {
        pos += 1;
      }
    }
    return input.slice(start, pos);
  };

  while (pos < len) {
    if (input[pos] === '<') {
      // Comentário <!-- ... -->
      if (input.startsWith('<!--', pos)) {
        const end = input.indexOf('-->', pos + 4);
        if (end === -1) {
          return { ok: false, error: 'Comentário XML não fechado.' };
        }
        pos = end + 3;
        continue;
      }

      // Seção CDATA <![CDATA[ ... ]]>
      if (input.startsWith('<![CDATA[', pos)) {
        const end = input.indexOf(']]>', pos + 9);
        if (end === -1) {
          return { ok: false, error: 'Seção CDATA não fechada.' };
        }
        if (stack.length === 0) {
          return { ok: false, error: 'Seção CDATA fora do elemento raiz.' };
        }
        stack[stack.length - 1]!.textParts.push(input.slice(pos + 9, end));
        pos = end + 3;
        continue;
      }

      // Instrução de processamento <? ... ?>
      if (input.startsWith('<?', pos)) {
        const end = input.indexOf('?>', pos + 2);
        if (end === -1) {
          return { ok: false, error: 'Declaração XML (<?...?>) não fechada.' };
        }
        pos = end + 2;
        continue;
      }

      // Declarações DOCTYPE / ENTITY (rejeitadas por segurança)
      if (input.startsWith('<!', pos)) {
        return {
          ok: false,
          error: 'Declarações XML DOCTYPE/ENTITY não são permitidas por segurança.',
        };
      }

      // Tag de fechamento </Tag>
      if (input.startsWith('</', pos)) {
        pos += 2;
        const closeTag = readName();
        skipSpaces();
        if (!closeTag || pos >= len || input[pos] !== '>') {
          return { ok: false, error: 'Tag de fechamento XML malformada.' };
        }
        pos += 1;
        const current = stack.pop();
        if (!current || current.tag !== closeTag) {
          return {
            ok: false,
            error: `Tag de fechamento </${formatTokenForError(closeTag)}> não corresponde à tag aberta.`,
          };
        }
        continue;
      }

      // Tag de abertura <Tag ...> ou <Tag ... />
      pos += 1;
      const tag = readName();
      if (!tag) {
        return { ok: false, error: 'Nome de tag XML inválido ou ausente.' };
      }

      if (root !== null && stack.length === 0) {
        return { ok: false, error: 'Documento XML possui múltiplos elementos raiz.' };
      }

      elementCount += 1;
      if (elementCount > MAX_XML_ELEMENTS) {
        return { ok: false, error: 'Arquivo XML excede o limite máximo de elementos suportados.' };
      }
      if (stack.length + 1 > MAX_XML_DEPTH) {
        return { ok: false, error: 'Arquivo XML excede o limite máximo de profundidade permitido.' };
      }

      const attributes: Record<string, string> = Object.create(null) as Record<string, string>;
      let attrCount = 0;
      let selfClosing = false;

      while (pos < len) {
        skipSpaces();
        if (pos >= len) {
          return { ok: false, error: `Tag <${formatTokenForError(tag)}> não foi fechada.` };
        }
        if (input.startsWith('/>', pos)) {
          selfClosing = true;
          pos += 2;
          break;
        }
        if (input[pos] === '>') {
          pos += 1;
          break;
        }

        const attrName = readName();
        if (!attrName) {
          return { ok: false, error: `Atributo inválido na tag <${formatTokenForError(tag)}>.` };
        }
        attrCount += 1;
        if (attrCount > MAX_XML_ATTRIBUTES_PER_ELEMENT) {
          return { ok: false, error: `Tag <${formatTokenForError(tag)}> excede o limite de atributos permitidos.` };
        }

        skipSpaces();
        if (pos >= len || input[pos] !== '=') {
          return {
            ok: false,
            error: `Era esperado "=" após o atributo "${formatTokenForError(attrName)}" em <${formatTokenForError(tag)}>.`,
          };
        }
        pos += 1;
        skipSpaces();

        const quote = input[pos];
        if (quote !== '"' && quote !== "'") {
          return {
            ok: false,
            error: `Valor do atributo "${formatTokenForError(attrName)}" em <${formatTokenForError(tag)}> deve estar entre aspas.`,
          };
        }
        pos += 1;
        const valueStart = pos;
        const valueEnd = input.indexOf(quote, valueStart);
        if (valueEnd === -1) {
          return {
            ok: false,
            error: `Aspas do atributo "${formatTokenForError(attrName)}" em <${formatTokenForError(tag)}> não foram fechadas.`,
          };
        }
        attributes[attrName] = decodeXmlEntities(input.slice(valueStart, valueEnd));
        pos = valueEnd + 1;
      }

      const element: MutableXmlElement = {
        tag,
        attributes,
        children: [],
        textParts: [],
      };

      if (stack.length > 0) {
        stack[stack.length - 1]!.children.push(element);
      } else {
        root = element;
      }

      if (!selfClosing) {
        stack.push(element);
      }
      continue;
    }

    // Texto entre tags
    const nextTag = input.indexOf('<', pos);
    const sliceEnd = nextTag === -1 ? len : nextTag;
    const rawText = input.slice(pos, sliceEnd);
    pos = sliceEnd;

    if (stack.length === 0) {
      if (rawText.trim().length > 0) {
        return { ok: false, error: 'Conteúdo de texto inesperado fora do elemento raiz.' };
      }
    } else {
      stack[stack.length - 1]!.textParts.push(decodeXmlEntities(rawText));
    }
  }

  if (stack.length > 0) {
    return {
      ok: false,
      error: `Tag <${formatTokenForError(stack[stack.length - 1]!.tag)}> não foi fechada antes do fim do arquivo.`,
    };
  }
  if (!root) {
    return { ok: false, error: 'Arquivo XML vazio ou sem elemento raiz.' };
  }

  return { ok: true, root: freezeElement(root) };
}

export function findDirectChild(parent: XmlElement, tag: string): XmlElement | undefined {
  return parent.children.find((child) => child.tag === tag);
}

export function findDirectChildren(parent: XmlElement, tag: string): readonly XmlElement[] {
  return parent.children.filter((child) => child.tag === tag);
}

export function getDirectChildAttr(parent: XmlElement, tag: string, attr = 'Valor'): string | undefined {
  const child = findDirectChild(parent, tag);
  if (!child) return undefined;
  return child.attributes[attr];
}

export function getDirectChildText(parent: XmlElement, tag: string): string | undefined {
  const child = findDirectChild(parent, tag);
  return child ? child.text : undefined;
}
