import {
  renderDiagramToSvgString,
  toSafeFilename,
  type ConceptualDiagram,
  type DiagramNotation,
  type ExportSvgTheme,
} from '../core/index.ts';
import { triggerBlobDownload } from './fileIo.ts';

export const MAX_CANVAS_SIDE = 8192;
export const MAX_CANVAS_AREA = 16_777_216; // 16 MP (limite seguro para WebKit Safari iOS/iPadOS e desktop)

export interface RasterDimensions {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/**
 * Calcula dimensões seguras de rasterização PNG limitadas por lado máximo (8192px)
 * e área máxima (16 MP) para evitar falhas silenciosas de memória no Safari iOS/iPadOS e desktop.
 */
export function computeRasterDimensions(
  svgWidth: number,
  svgHeight: number,
  requestedScale = 2,
): RasterDimensions {
  const safeW = Math.max(1, Number.isFinite(svgWidth) ? svgWidth : 320);
  const safeH = Math.max(1, Number.isFinite(svgHeight) ? svgHeight : 180);
  const safeRequested =
    Number.isFinite(requestedScale) && requestedScale > 0 ? requestedScale : 2;

  const maxScaleBySide = Math.min(MAX_CANVAS_SIDE / safeW, MAX_CANVAS_SIDE / safeH);
  const maxScaleByArea = Math.sqrt(MAX_CANVAS_AREA / (safeW * safeH));
  const scale = Math.min(safeRequested, maxScaleBySide, maxScaleByArea);

  return {
    width: Math.max(1, Math.floor(safeW * scale)),
    height: Math.max(1, Math.floor(safeH * scale)),
    scale: Number(scale.toFixed(4)),
  };
}

function getExportExtension(
  format: 'svg' | 'png',
  theme: ExportSvgTheme,
  notation: DiagramNotation = 'heuser',
): string {
  const notationSuffix = notation === 'chen' ? '-chen' : '';
  if (theme === 'bw') return `${notationSuffix}-pb.${format}`;
  if (theme === 'dark') return `${notationSuffix}-escuro.${format}`;
  return `${notationSuffix}.${format}`;
}

/**
 * Exporta e baixa o diagrama como arquivo SVG vetorial autocontido.
 */
export function exportDiagramSvgFile(
  diagram: ConceptualDiagram,
  theme: ExportSvgTheme,
  notation: DiagramNotation = 'heuser',
): string {
  const rendered = renderDiagramToSvgString(diagram, { theme, notation });
  const filename = toSafeFilename(diagram.name, getExportExtension('svg', theme, notation));
  const blob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Rasteriza o SVG puro em PNG de alta resolução (2x por padrão, com fundo sólido opaco)
 * e dispara o download no navegador.
 */
export async function exportDiagramPngFile(
  diagram: ConceptualDiagram,
  theme: ExportSvgTheme,
  requestedScale = 2,
  notation: DiagramNotation = 'heuser',
): Promise<string> {
  const rendered = renderDiagramToSvgString(diagram, { theme, notation });
  const dims = computeRasterDimensions(rendered.width, rendered.height, requestedScale);
  const filename = toSafeFilename(diagram.name, getExportExtension('png', theme, notation));

  const svgBlob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Falha ao carregar o SVG para gerar o PNG.'));
      image.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('O navegador não conseguiu inicializar o contexto 2D para exportar PNG.');
    }

    ctx.fillStyle = rendered.backgroundColor;
    ctx.fillRect(0, 0, dims.width, dims.height);
    ctx.drawImage(img, 0, 0, dims.width, dims.height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Não foi possível gerar a imagem PNG neste navegador.'));
      }, 'image/png');
    });

    triggerBlobDownload(pngBlob, filename);
    return filename;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
