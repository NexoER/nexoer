import {
  importBrm3XmlRoot,
  type Brm3ImportOptions,
  type Brm3ImportResult,
} from './brm3Importer.ts';
import {
  isJavaSerializedStream,
  parseJavaObjectStream,
  type JavaEnumValue,
  type JavaObject,
  type JavaValue,
} from './javaObjectStream.ts';
import type { XmlElement } from './xmlParser.ts';

function asJavaObject(val: JavaValue | undefined): JavaObject | null {
  return val !== null && typeof val === 'object' && '$kind' in val && val.$kind === 'object'
    ? val
    : null;
}

function asJavaEnum(val: JavaValue | undefined): JavaEnumValue | null {
  return val !== null && typeof val === 'object' && '$kind' in val && val.$kind === 'enum'
    ? val
    : null;
}

function asString(val: JavaValue | undefined): string {
  return typeof val === 'string' ? val : '';
}

function asNumber(val: JavaValue | undefined, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function asBoolean(val: JavaValue | undefined): boolean {
  return val === true;
}

function getArrayListItems(val: JavaValue | undefined): JavaValue[] {
  const listObj = asJavaObject(val);
  if (!listObj) return [];
  const results: JavaValue[] = [];
  for (const block of listObj.extra) {
    for (const item of block.items) {
      if (item !== null && typeof item === 'object' && '$kind' in item && item.$kind === 'block') {
        continue;
      }
      results.push(item);
    }
  }
  return results;
}

function simpleClassName(className: string): string {
  const dot = className.lastIndexOf('.');
  return dot === -1 ? className : className.slice(dot + 1);
}

function makeEl(
  tag: string,
  attrs: Record<string, string> = {},
  children: XmlElement[] = [],
  text = '',
): XmlElement {
  const safeAttrs = Object.create(null) as Record<string, string>;
  for (const [k, v] of Object.entries(attrs)) {
    safeAttrs[k] = v;
  }
  return { tag, attributes: safeAttrs, children, text };
}

function makeBoundsEl(fields: Record<string, JavaValue>): XmlElement {
  return makeEl('Bounds', {
    Left: String(Math.round(asNumber(fields['left'], 0))),
    Top: String(Math.round(asNumber(fields['top'], 0))),
    Width: String(Math.round(asNumber(fields['width'], 120))),
    Height: String(Math.round(asNumber(fields['height'], 50))),
  });
}

function makeCommonFormaChildren(fields: Record<string, JavaValue>, includeBounds = true): XmlElement[] {
  const children: XmlElement[] = [];
  if (includeBounds) {
    children.push(makeBoundsEl(fields));
  }
  const texto = asString(fields['Texto']);
  const obs = asString(fields['observacao']);
  const dic = asString(fields['textoAdicional']);
  children.push(makeEl('Texto', {}, [], texto));
  if (obs) children.push(makeEl('Observacao', {}, [], obs));
  if (dic) children.push(makeEl('Dicionario', {}, [], dic));
  return children;
}

function mapCardEnumToIndex(enumName: string): string {
  switch (enumName) {
    case 'C11':
      return '0';
    case 'C01':
      return '1';
    case 'C1N':
      return '2';
    case 'C0N':
    default:
      return '3';
  }
}

function mapDirecaoEnumToIndex(enumName: string): string {
  switch (enumName) {
    case 'Up':
      return '0';
    case 'Right':
      return '1';
    case 'Down':
      return '2';
    case 'Left':
      return '3';
    default:
      return '0';
  }
}

function convertDiagramObjectToXmlRoot(diagObj: JavaObject): XmlElement {
  const tipoEnum = asJavaEnum(diagObj.fields['tipo']);
  const tipo = tipoEnum?.value || (diagObj.className.includes('DiagramaConceitual') ? 'tpConceitual' : '');

  const rawItems = getArrayListItems(diagObj.fields['ListaDeItens']);
  const children: XmlElement[] = [];

  for (const item of rawItems) {
    const obj = asJavaObject(item);
    if (!obj) continue;
    const f = obj.fields;
    const cls = simpleClassName(obj.className);
    const id = String(asNumber(f['ID'], -1));

    // Cardinalidades avulsas na ListaDeItens já são serializadas dentro de suas respectivas Ligacoes
    if (cls === 'Cardinalidade') {
      continue;
    }

    switch (cls) {
      case 'InfoDiagrama': {
        const infoChildren: XmlElement[] = [];
        const autores = asString(f['autores']);
        const obs = asString(f['observacao']);
        if (autores) infoChildren.push(makeEl('Autores', {}, [], autores));
        if (obs) infoChildren.push(makeEl('Observacao', {}, [], obs));
        children.push(makeEl('InfoDiagrama', { ID: id }, infoChildren));
        break;
      }

      case 'Entidade': {
        const entChildren = makeCommonFormaChildren(f);
        const ocultos = asString(f['atributosOcultos']);
        if (ocultos) {
          entChildren.push(makeEl('AtributosOcultos', { Valor: ocultos }));
        }
        children.push(makeEl('Entidade', { ID: id }, entChildren));
        break;
      }

      case 'Relacionamento': {
        children.push(makeEl('Relacionamento', { ID: id }, makeCommonFormaChildren(f)));
        break;
      }

      case 'EntidadeAssociativa': {
        const eaChildren = makeCommonFormaChildren(f);
        const interno = asJavaObject(f['interno']);
        if (interno) {
          const innerId = String(asNumber(interno.fields['ID'], -1));
          eaChildren.push(
            makeEl('Relacionamento', { ID: innerId }, makeCommonFormaChildren(interno.fields, false)),
          );
        }
        children.push(makeEl('EntidadeAssociativa', { ID: id }, eaChildren));
        break;
      }

      case 'Atributo': {
        const attrChildren = makeCommonFormaChildren(f);
        attrChildren.push(makeEl('Identificador', { Valor: String(asBoolean(f['identificador'])) }));
        attrChildren.push(makeEl('Opcional', { Valor: String(asBoolean(f['opcional'])) }));
        attrChildren.push(makeEl('Multivalorado', { Valor: String(asBoolean(f['multivalorado'])) }));
        const cardMin = asNumber(f['cardMinima'], 1);
        attrChildren.push(makeEl('CardMinFromString', { Valor: String(cardMin) }));
        const tipoAtributo = asString(f['tipoAtributo']);
        if (tipoAtributo) {
          attrChildren.push(makeEl('TipoAtributo', { Valor: tipoAtributo }));
        }
        children.push(makeEl('Atributo', { ID: id }, attrChildren));
        break;
      }

      case 'Especializacao': {
        const espChildren = makeCommonFormaChildren(f);
        const dirEnum = asJavaEnum(f['direcao']);
        espChildren.push(makeEl('Direcao', { Valor: mapDirecaoEnumToIndex(dirEnum?.value ?? 'Up') }));
        espChildren.push(makeEl('Parcial', { Valor: String(asBoolean(f['parcial'])) }));

        let ocupado01Id = '-1';
        const ocupados = f['ocupados'];
        if (Array.isArray(ocupados) && ocupados.length > 0) {
          const pt0 = asJavaObject(ocupados[0]);
          const linhaDona = asJavaObject(pt0?.fields['linhaDona']);
          if (linhaDona) {
            const ligId = asNumber(linhaDona.fields['ID'], -1);
            if (ligId !== -1) {
              ocupado01Id = String(ligId);
            }
          }
        }
        espChildren.push(makeEl('Ocupado01', { ID: ocupado01Id }));
        children.push(makeEl('Especializacao', { ID: id }, espChildren));
        break;
      }

      case 'Ligacao': {
        const pontos = getArrayListItems(f['Pontos']);
        const firstPt = pontos.length > 0 ? asJavaObject(pontos[0]) : null;
        const lastPt = pontos.length > 1 ? asJavaObject(pontos[pontos.length - 1]) : null;
        const emA = asJavaObject(firstPt?.fields['em']);
        const emB = asJavaObject(lastPt?.fields['em']);
        const pontaA = emA ? String(asNumber(emA.fields['ID'], -1)) : '-1';
        const pontaB = emB ? String(asNumber(emB.fields['ID'], -1)) : '-1';
        const largura = Math.round(asNumber(f['largura'], 1));

        const ligChildren: XmlElement[] = [
          makeEl('Largura', { Valor: String(largura) }),
          makeEl('Ligacoes', { PontaA: pontaA, PontaB: pontaB }),
        ];

        const cardObj = asJavaObject(f['Card']);
        if (cardObj) {
          const cardEnum = asJavaEnum(cardObj.fields['Card']);
          const papel = asString(cardObj.fields['papel']);
          ligChildren.push(
            makeEl(
              'Cardinalidade',
              { ID: String(asNumber(cardObj.fields['ID'], -1)) },
              [
                makeEl('Card', { Valor: mapCardEnumToIndex(cardEnum?.value ?? 'C0N') }),
                makeEl('Papel', { Valor: papel }),
              ],
            ),
          );
        }

        children.push(makeEl('Ligacao', { ID: id }, ligChildren));
        break;
      }

      case 'Texto': {
        const txtChildren = makeCommonFormaChildren(f);
        const titulo = asString(f['titulo']);
        if (titulo) {
          txtChildren.push(makeEl('Titulo', {}, [], titulo));
        }
        children.push(makeEl('Texto', { ID: id }, txtChildren));
        break;
      }

      default: {
        children.push(makeEl(cls, { ID: id }));
        break;
      }
    }
  }

  return makeEl('DIAGRAMA', { TIPO: tipo, ID: '0' }, children);
}

/**
 * Converte um arquivo binário `.brM3` (Java Object Serialization do brModelo 3.x)
 * para `ConceptualDiagram` v1, reutilizando 100% das invariantes e validações do `brm3Importer`.
 */
export function importBrm3BinaryDiagram(
  bytes: Uint8Array,
  options: Brm3ImportOptions = {},
): Brm3ImportResult {
  if (!isJavaSerializedStream(bytes)) {
    return {
      ok: false,
      error: 'Arquivo .brM3 binário inválido: cabeçalho de serialização Java não encontrado.',
    };
  }

  const outerRes = parseJavaObjectStream(bytes);
  if (!outerRes.ok) {
    return { ok: false, error: `Arquivo .brM3 inválido: ${outerRes.error}` };
  }

  const outerObj = asJavaObject(outerRes.root);
  if (!outerObj) {
    return { ok: false, error: 'Arquivo .brM3 inválido: objeto raiz ausente.' };
  }

  let diagObj: JavaObject | null = null;

  if (outerObj.className.endsWith('.GuardaPadraoBrM')) {
    const innerBytes = outerObj.fields['diagrama'];
    if (!(innerBytes instanceof Uint8Array)) {
      return { ok: false, error: 'Arquivo .brM3 inválido: conteúdo interno do diagrama ausente.' };
    }
    const innerRes = parseJavaObjectStream(innerBytes);
    if (!innerRes.ok) {
      return { ok: false, error: `Arquivo .brM3 inválido: ${innerRes.error}` };
    }
    diagObj = asJavaObject(innerRes.root);
  } else if (outerObj.className.includes('Diagrama')) {
    diagObj = outerObj;
  }

  if (!diagObj) {
    return {
      ok: false,
      error: 'Arquivo .brM3 não reconhecido: estrutura interna de diagrama não encontrada.',
    };
  }

  const xmlRoot = convertDiagramObjectToXmlRoot(diagObj);
  return importBrm3XmlRoot(xmlRoot, options);
}
