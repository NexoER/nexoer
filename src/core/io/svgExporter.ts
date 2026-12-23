import { ATTRIBUTE_RADIUS } from '../geometry/layout.ts';
import {
  CANVAS_NOTE_LINE_HEIGHT,
  SPEC_TOTAL_LINE_OFFSET,
  SPEC_TOTAL_LINE_STROKE_WIDTH,
  buildDiagramScene,
  type CanvasNoteSceneItem,
  type EntitySceneItem,
} from '../geometry/scene.ts';
import type { ConceptualDiagram, DiagramNotation } from '../model/diagram.ts';

export type ExportSvgTheme = 'light' | 'dark' | 'bw';

export interface ExportSvgOptions {
  readonly theme?: ExportSvgTheme;
  readonly padding?: number;
  readonly notation?: DiagramNotation;
}

export interface RenderedSvgResult {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
  readonly viewBox: string;
  readonly backgroundColor: string;
  readonly isEmpty: boolean;
}

interface ResolvedPalette {
  readonly background: string;
  readonly surface: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly entityStroke: string;
  readonly entitySoft: string;
  readonly relationshipStroke: string;
  readonly relationshipSoft: string;
  readonly specializationStroke: string;
  readonly specializationSoft: string;
  readonly noteFill: string;
  readonly noteStroke: string;
  readonly noteTag: string;
  readonly noteDashed: boolean;
  readonly badgeBg: string;
  readonly badgeOpacity: string;
}

const FONT_SANS =
  "Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_MONO =
  "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace";

const PALETTES: Record<ExportSvgTheme, ResolvedPalette> = {
  light: {
    background: '#FFFFFF',
    surface: '#FFFFFF',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    entityStroke: '#1D4ED8',
    entitySoft: '#DBEAFE',
    relationshipStroke: '#0F766E',
    relationshipSoft: '#E6F7F5',
    specializationStroke: '#86198F',
    specializationSoft: '#FAE8FF',
    noteFill: '#FEF3C7',
    noteStroke: '#B45309',
    noteTag: '#92400E',
    noteDashed: false,
    badgeBg: '#FFFFFF',
    badgeOpacity: '0.94',
  },
  dark: {
    background: '#0F172A',
    surface: '#1E293B',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    entityStroke: '#60A5FA',
    entitySoft: '#172554',
    relationshipStroke: '#26B8A6',
    relationshipSoft: '#13383A',
    specializationStroke: '#E879F9',
    specializationSoft: '#271A45',
    noteFill: '#332711',
    noteStroke: '#E5A31A',
    noteTag: '#FBBF24',
    noteDashed: false,
    badgeBg: '#0F172A',
    badgeOpacity: '0.94',
  },
  bw: {
    background: '#FFFFFF',
    surface: '#FFFFFF',
    textPrimary: '#000000',
    textSecondary: '#000000',
    entityStroke: '#000000',
    entitySoft: '#FFFFFF',
    relationshipStroke: '#000000',
    relationshipSoft: '#FFFFFF',
    specializationStroke: '#000000',
    specializationSoft: '#FFFFFF',
    noteFill: '#FFFFFF',
    noteStroke: '#000000',
    noteTag: '#000000',
    noteDashed: true,
    badgeBg: '#FFFFFF',
    badgeOpacity: '1',
  },
};

/**
 * Escapa texto para inclusão segura em XML/SVG, removendo controles, noncharacters e surrogates soltos proibidos em XML 1.0.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) => (m.length === 2 ? m : ''))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(2)).toString();
}

function renderCanvasNoteSvg(item: CanvasNoteSceneItem, palette: ResolvedPalette): string {
  const { left, top, width, height, lines } = item;
  const fold = 14;
  const dashAttr = palette.noteDashed ? ' stroke-dasharray="6 3"' : '';
  const bodyPoints = `${fmt(left)},${fmt(top)} ${fmt(left + width - fold)},${fmt(top)} ${fmt(left + width)},${fmt(top + fold)} ${fmt(left + width)},${fmt(top + height)} ${fmt(left)},${fmt(top + height)}`;
  const foldPoints = `${fmt(left + width - fold)},${fmt(top)} ${fmt(left + width - fold)},${fmt(top + fold)} ${fmt(left + width)},${fmt(top + fold)}`;

  const parts: string[] = [
    `<polygon points="${bodyPoints}" fill="${palette.noteFill}" stroke="${palette.noteStroke}" stroke-width="1.75"${dashAttr} />`,
    `<polyline points="${foldPoints}" fill="none" stroke="${palette.noteStroke}" stroke-width="1.5" />`,
    `<text x="${fmt(left + 12)}" y="${fmt(top + 18)}" fill="${palette.noteTag}" font-family="${FONT_MONO}" font-size="10" font-weight="700">NOTA</text>`,
  ];

  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i]!;
    if (!lineText) continue;
    parts.push(
      `<text x="${fmt(left + 12)}" y="${fmt(top + 36 + i * CANVAS_NOTE_LINE_HEIGHT)}" fill="${palette.textPrimary}" font-family="${FONT_SANS}" font-size="12.5">${escapeXml(lineText)}</text>`,
    );
  }

  return `<g>${parts.join('')}</g>`;
}

function renderEntitySvg(item: EntitySceneItem, palette: ResolvedPalette): string {
  const { entity, pos, width, height, left, top, isEncapsulated } = item;
  const fill = isEncapsulated ? palette.entitySoft : palette.surface;
  const dashAttr =
    entity.kind === 'associative' && !isEncapsulated ? ' stroke-dasharray="7 4"' : '';

  const parts: string[] = [
    `<rect x="${fmt(left)}" y="${fmt(top)}" width="${fmt(width)}" height="${fmt(height)}" rx="6" fill="${fill}" stroke="${palette.entityStroke}" stroke-width="2.5"${dashAttr} />`,
  ];

  if (entity.kind === 'weak') {
    parts.push(
      `<rect x="${fmt(left + 5)}" y="${fmt(top + 5)}" width="${fmt(width - 10)}" height="${fmt(height - 10)}" rx="3" fill="none" stroke="${palette.entityStroke}" stroke-width="1.75" />`,
    );
  }

  parts.push(
    `<text x="${fmt(pos.x)}" y="${fmt(isEncapsulated ? top + 16 : pos.y + 5)}" text-anchor="middle" fill="${palette.textPrimary}" font-family="${FONT_SANS}" font-size="${isEncapsulated ? '12.5' : '15'}" font-weight="600">${escapeXml(item.displayName)}</text>`,
  );
  if (item.displayName !== entity.name) {
    parts.push(`<title>${escapeXml(entity.name)}</title>`);
  }

  if (entity.kind === 'associative' && !isEncapsulated) {
    parts.push(
      `<text x="${fmt(pos.x)}" y="${fmt(top + height - 7)}" text-anchor="middle" fill="${palette.textSecondary}" font-family="${FONT_MONO}" font-size="10">sem relacionamento</text>`,
    );
  }

  return `<g>${parts.join('')}</g>`;
}

/**
 * Gera um documento SVG 100% autocontido (sem variáveis CSS nem classes externas) pronto para
 * download, inserção em documentos/slides, impressão P&B (ABNT) ou rasterização em PNG 2x.
 */
export function renderDiagramToSvgString(
  diagram: ConceptualDiagram,
  options: ExportSvgOptions = {},
): RenderedSvgResult {
  const theme: ExportSvgTheme = options.theme ?? 'light';
  const notation: DiagramNotation = options.notation ?? 'heuser';
  const padding =
    typeof options.padding === 'number' && Number.isFinite(options.padding) && options.padding >= 0
      ? options.padding
      : 32;
  const palette = PALETTES[theme];
  const scene = buildDiagramScene(diagram, undefined, undefined, notation);

  const minX = Math.floor(scene.bounds.minX - padding);
  const minY = Math.floor(scene.bounds.minY - padding);
  const width = Math.ceil(scene.bounds.width + padding * 2);
  const height = Math.ceil(scene.bounds.height + padding * 2);
  const viewBox = `${minX} ${minY} ${width} ${height}`;

  const chunks: string[] = [];

  // Fundo sólido opaco
  chunks.push(
    `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${palette.background}" />`,
  );

  // 0. Blocos de nota livres do canvas (abaixo dos elementos EER para não encobrir conexões)
  for (const noteItem of scene.notes) {
    chunks.push(renderCanvasNoteSvg(noteItem, palette));
  }

  // 1. Especializações / Generalizações
  for (const spec of scene.specializations) {
    const specParts: string[] = [];
    if (spec.specialization.total) {
      const dx = spec.normalX * SPEC_TOTAL_LINE_OFFSET;
      const dy = spec.normalY * SPEC_TOTAL_LINE_OFFSET;
      specParts.push(
        `<line x1="${fmt(spec.parentAnchor.x + dx)}" y1="${fmt(spec.parentAnchor.y + dy)}" x2="${fmt(spec.parentLineEnd.x + dx)}" y2="${fmt(spec.parentLineEnd.y + dy)}" stroke="${palette.specializationStroke}" stroke-width="${SPEC_TOTAL_LINE_STROKE_WIDTH}" />`,
        `<line x1="${fmt(spec.parentAnchor.x - dx)}" y1="${fmt(spec.parentAnchor.y - dy)}" x2="${fmt(spec.parentLineEnd.x - dx)}" y2="${fmt(spec.parentLineEnd.y - dy)}" stroke="${palette.specializationStroke}" stroke-width="${SPEC_TOTAL_LINE_STROKE_WIDTH}" />`,
      );
    } else {
      specParts.push(
        `<line x1="${fmt(spec.parentAnchor.x)}" y1="${fmt(spec.parentAnchor.y)}" x2="${fmt(spec.topApex.x)}" y2="${fmt(spec.topApex.y)}" stroke="${palette.specializationStroke}" stroke-width="2" />`,
      );
    }

    for (const childLine of spec.childLines) {
      specParts.push(
        `<line x1="${fmt(childLine.x1)}" y1="${fmt(childLine.y1)}" x2="${fmt(childLine.x2)}" y2="${fmt(childLine.y2)}" stroke="${palette.specializationStroke}" stroke-width="2" />`,
      );
    }

    if (notation === 'chen') {
      specParts.push(
        `<circle cx="${fmt(spec.pos.x)}" cy="${fmt(spec.pos.y)}" r="${fmt(spec.circleRadius)}" fill="${palette.specializationSoft}" stroke="${palette.specializationStroke}" stroke-width="2.5" />`,
        `<text x="${fmt(spec.pos.x)}" y="${fmt(spec.pos.y + 5)}" text-anchor="middle" fill="${palette.textPrimary}" font-family="${FONT_MONO}" font-size="14" font-weight="700">${escapeXml(spec.chenSymbol)}</text>`,
      );
    } else {
      specParts.push(
        `<polygon points="${spec.trianglePoints}" fill="${palette.specializationSoft}" stroke="${palette.specializationStroke}" stroke-width="2.5" />`,
        `<text x="${fmt(spec.labelPos.x)}" y="${fmt(spec.labelPos.y)}" fill="${palette.textPrimary}" font-family="${FONT_MONO}" font-size="12" font-weight="600">${escapeXml(spec.constraintLabel)}</text>`,
      );
    }

    chunks.push(`<g>${specParts.join('')}</g>`);
  }

  // 2. Entidades associativas vinculadas (moldura externa abaixo das conexões para mostrar ligações do losango interno)
  for (const entityItem of scene.linkedAssociativeEntities) {
    chunks.push(renderEntitySvg(entityItem, palette));
  }

  // 3. Linhas e curvas de ligação Entidade <-> Relacionamento
  for (const conn of scene.connections) {
    if (conn.pathD) {
      chunks.push(
        `<path d="${conn.pathD}" fill="none" stroke="${palette.textSecondary}" stroke-width="2" />`,
      );
    } else if (conn.line) {
      chunks.push(
        `<line x1="${fmt(conn.line.x1)}" y1="${fmt(conn.line.y1)}" x2="${fmt(conn.line.x2)}" y2="${fmt(conn.line.y2)}" stroke="${palette.textSecondary}" stroke-width="2" />`,
      );
    }
  }

  // 4. Atributos (elipses clássicas em Peter Chen ou pirulitos em escadinha L em Heuser)
  if (notation === 'chen') {
    // Camada 4a: hastes abaixo das elipses opacas (evita linhas de compostos cruzando sobre a elipse pai)
    for (const attrItem of scene.attributes) {
      chunks.push(
        `<polyline points="${attrItem.stemPoints}" fill="none" stroke="${palette.textSecondary}" stroke-width="1.75" stroke-linejoin="round" />`,
      );
    }
    // Camada 4b: elipses opacas e rótulos
    for (const attrItem of scene.attributes) {
      const {
        attribute: attr,
        displayName,
        pos,
        textX,
        textY,
        suffix,
        ellipseRx,
        ellipseRy,
        partialKeyUnderline,
      } = attrItem;
      const strokeColor =
        attr.isIdentifier || attr.isPartialKey ? palette.entityStroke : palette.textSecondary;
      const dashAttr = attr.isDerived ? ' stroke-dasharray="5 3"' : '';
      const fontFamily = attr.isIdentifier ? FONT_MONO : FONT_SANS;
      const fontWeight = attr.isIdentifier ? '600' : '400';

      const attrParts: string[] = [
        `<ellipse cx="${fmt(pos.x)}" cy="${fmt(pos.y)}" rx="${fmt(ellipseRx)}" ry="${fmt(ellipseRy)}" fill="${palette.surface}" stroke="${strokeColor}" stroke-width="2"${dashAttr} />`,
      ];

      if (attr.isMultivalued) {
        attrParts.push(
          `<ellipse cx="${fmt(pos.x)}" cy="${fmt(pos.y)}" rx="${fmt(Math.max(8, ellipseRx - 4))}" ry="${fmt(Math.max(6, ellipseRy - 4))}" fill="none" stroke="${strokeColor}" stroke-width="1.5"${dashAttr} />`,
        );
      }

      const nameContent = attr.isIdentifier
        ? `<tspan text-decoration="underline">${escapeXml(displayName)}</tspan>`
        : escapeXml(displayName);
      const suffixTspan = suffix
        ? `<tspan fill="${palette.textSecondary}" font-family="${FONT_MONO}" font-size="10.5" text-decoration="none">${escapeXml(suffix)}</tspan>`
        : '';

      attrParts.push(
        `<text x="${fmt(textX)}" y="${fmt(textY)}" text-anchor="middle" fill="${palette.textPrimary}" font-family="${fontFamily}" font-size="12" font-weight="${fontWeight}">${nameContent}${suffixTspan}</text>`,
      );

      if (partialKeyUnderline) {
        attrParts.push(
          `<line x1="${fmt(partialKeyUnderline.x1)}" y1="${fmt(partialKeyUnderline.y)}" x2="${fmt(partialKeyUnderline.x2)}" y2="${fmt(partialKeyUnderline.y)}" stroke="${palette.entityStroke}" stroke-width="1.4" stroke-dasharray="4 3" />`,
        );
      }

      if (displayName !== attr.name) {
        attrParts.push(`<title>${escapeXml(attr.name)}</title>`);
      }

      chunks.push(`<g>${attrParts.join('')}</g>`);
    }
  } else {
    for (const attrItem of scene.attributes) {
      const { attribute: attr, pos, stemPoints, labelOnLeft, textX, textY, suffix } = attrItem;
      const strokeColor = attr.isIdentifier ? palette.entityStroke : palette.textSecondary;
      const circleFill = attr.isIdentifier ? palette.entityStroke : palette.surface;
      const dashAttr = attr.isDerived ? ' stroke-dasharray="4 3"' : '';
      const underlineAttr = attr.isPartialKey ? ' text-decoration="underline"' : '';
      const fontFamily = attr.isIdentifier ? FONT_MONO : FONT_SANS;
      const fontWeight = attr.isIdentifier ? '600' : '400';

      const attrParts: string[] = [
        `<polyline points="${stemPoints}" fill="none" stroke="${palette.textSecondary}" stroke-width="1.75" stroke-linejoin="round"${dashAttr} />`,
        `<circle cx="${fmt(pos.x)}" cy="${fmt(pos.y)}" r="${ATTRIBUTE_RADIUS}" fill="${circleFill}" stroke="${strokeColor}" stroke-width="2" />`,
      ];

      if (attr.isPartialKey && !attr.isIdentifier) {
        attrParts.push(
          `<circle cx="${fmt(pos.x)}" cy="${fmt(pos.y)}" r="${fmt(ATTRIBUTE_RADIUS * 0.45)}" fill="${palette.entityStroke}" />`,
        );
      }

      const suffixTspan = suffix
        ? `<tspan fill="${palette.textSecondary}" font-family="${FONT_MONO}" font-size="11">${escapeXml(suffix)}</tspan>`
        : '';

      attrParts.push(
        `<text x="${fmt(textX)}" y="${fmt(textY)}" text-anchor="${labelOnLeft ? 'end' : 'start'}" fill="${palette.textPrimary}" font-family="${fontFamily}" font-size="13" font-weight="${fontWeight}"${underlineAttr}>${escapeXml(attr.name)}${suffixTspan}</text>`,
      );

      chunks.push(`<g>${attrParts.join('')}</g>`);
    }
  }

  // 5. Relacionamentos (Losangos)
  for (const relItem of scene.relationships) {
    const { relationship: rel, displayName, pos, outerPoints, innerPoints } = relItem;
    const relParts: string[] = [
      `<polygon points="${outerPoints}" fill="${palette.relationshipSoft}" stroke="${palette.relationshipStroke}" stroke-width="2.5" />`,
    ];

    if (innerPoints) {
      relParts.push(
        `<polygon points="${innerPoints}" fill="none" stroke="${palette.relationshipStroke}" stroke-width="1.75" />`,
      );
    }

    relParts.push(
      `<text x="${fmt(pos.x)}" y="${fmt(pos.y + 5)}" text-anchor="middle" fill="${palette.textPrimary}" font-family="${FONT_SANS}" font-size="14" font-weight="600">${escapeXml(displayName)}</text>`,
    );
    if (displayName !== rel.name) {
      relParts.push(`<title>${escapeXml(rel.name)}</title>`);
    }

    chunks.push(`<g>${relParts.join('')}</g>`);
  }

  // 6. Entidades independentes
  for (const entityItem of scene.standaloneEntities) {
    chunks.push(renderEntitySvg(entityItem, palette));
  }

  // 7. Badges de cardinalidade e papéis acima dos nós
  const badgeStrokeAttr = theme === 'bw' ? ' stroke="#000000" stroke-width="1"' : '';
  for (const conn of scene.connections) {
    const badgeParts: string[] = [
      `<rect x="${fmt(conn.labelPos.x - 22)}" y="${fmt(conn.labelPos.y - 10)}" width="44" height="18" rx="4" fill="${palette.badgeBg}" fill-opacity="${palette.badgeOpacity}"${badgeStrokeAttr} />`,
      `<text x="${fmt(conn.labelPos.x)}" y="${fmt(conn.labelPos.y + 3)}" text-anchor="middle" fill="${palette.textPrimary}" font-family="${FONT_MONO}" font-size="12" font-weight="600">${escapeXml(conn.cardText)}</text>`,
    ];

    if (conn.role && conn.roleBadgeWidth !== undefined) {
      badgeParts.push(
        `<rect x="${fmt(conn.labelPos.x - conn.roleBadgeWidth / 2)}" y="${fmt(conn.labelPos.y + 9)}" width="${fmt(conn.roleBadgeWidth)}" height="15" rx="3" fill="${palette.badgeBg}" fill-opacity="${palette.badgeOpacity}"${badgeStrokeAttr} />`,
        `<text x="${fmt(conn.labelPos.x)}" y="${fmt(conn.labelPos.y + 20)}" text-anchor="middle" fill="${palette.textSecondary}" font-family="${FONT_SANS}" font-size="11" font-style="italic">${escapeXml(conn.role)}</text>`,
      );
    }

    chunks.push(`<g>${badgeParts.join('')}</g>`);
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}" role="img" aria-labelledby="nexoer-diagram-title">`,
    `<title id="nexoer-diagram-title">${escapeXml(diagram.name)}</title>`,
    ...chunks,
    '</svg>',
  ].join('\n');

  return {
    svg,
    width,
    height,
    viewBox,
    backgroundColor: palette.background,
    isEmpty: scene.bounds.isEmpty,
  };
}
