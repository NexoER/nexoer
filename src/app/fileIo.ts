import {
  deserializeDiagram,
  importBrm3BinaryDiagram,
  importBrm3Diagram,
  isJavaSerializedStream,
  renderComparisonReportMarkdown,
  renderDataDictionaryMarkdown,
  serializeDiagram,
  toSafeFilename,
  type ConceptualDiagram,
  type DiagramComparisonReport,
  type RenderComparisonReportOptions,
} from '../core/index.ts';

export const MAX_DIAGRAM_FILE_BYTES = 2 * 1024 * 1024;
const BLOB_REVOKE_DELAY_MS = 10_000;

export type DiagramFileFormat = 'nexoer' | 'brm3';

export type ReadDiagramResult =
  | {
      readonly ok: true;
      readonly diagram: ConceptualDiagram;
      readonly sourceFormat: DiagramFileFormat;
      readonly warnings: readonly string[];
    }
  | { readonly ok: false; readonly error: string };

export interface IncomingFileMeta {
  readonly name: string;
  readonly size: number;
}

/**
 * Identifica o formato suportado a partir do nome do arquivo.
 */
export function detectDiagramFileFormat(filename: string): DiagramFileFormat | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) return 'nexoer';
  if (lower.endsWith('.brm3') || lower.endsWith('.xml')) return 'brm3';
  return null;
}

/**
 * Decodifica bytes de XML `.brM3` respeitando a declaração `encoding` (UTF-8 ou Windows-1252/ISO-8859-1).
 */
export function decodeXmlBytes(bytes: Uint8Array): string {
  const headerSlice = bytes.subarray(0, Math.min(bytes.length, 256));
  const asciiHeader = new TextDecoder('ascii', { fatal: false }).decode(headerSlice);
  const encodingMatch = /<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(asciiHeader);
  const declared = encodingMatch?.[1]?.trim().toLowerCase();

  if (declared === 'iso-8859-1' || declared === 'latin1' || declared === 'windows-1252' || declared === 'cp1252') {
    return new TextDecoder('windows-1252').decode(bytes);
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * Valida quantidade, extensão e tamanho de arquivos recebidos antes de ler o conteúdo em memória.
 */
export function validateIncomingFiles(files: readonly IncomingFileMeta[]): string | null {
  if (files.length === 0) {
    return 'Nenhum arquivo selecionado.';
  }
  if (files.length > 1) {
    return 'Selecione ou solte apenas um arquivo (.nexoer.json ou .brM3) por vez.';
  }
  const file = files[0]!;
  if (!detectDiagramFileFormat(file.name)) {
    return 'Formato não suportado. Escolha um arquivo .nexoer.json, .json, .brM3 ou .xml (brModelo).';
  }
  if (file.size > MAX_DIAGRAM_FILE_BYTES) {
    return 'O arquivo excede o tamanho máximo suportado (2 MB).';
  }
  return null;
}

/**
 * Lê e valida um arquivo `.nexoer.json` ou `.brM3` selecionado pelo usuário ou arrastado para o canvas.
 */
export async function readDiagramFromFile(file: File): Promise<ReadDiagramResult> {
  const precheckError = validateIncomingFiles([file]);
  if (precheckError) {
    return { ok: false, error: precheckError };
  }

  const format = detectDiagramFileFormat(file.name);
  if (format === 'brm3') {
    let bytes: Uint8Array;
    try {
      const buffer = await file.arrayBuffer();
      bytes = new Uint8Array(buffer);
    } catch {
      return { ok: false, error: 'Não foi possível ler o arquivo .brM3 selecionado.' };
    }

    const imported = isJavaSerializedStream(bytes)
      ? importBrm3BinaryDiagram(bytes, { fallbackName: file.name })
      : importBrm3Diagram(decodeXmlBytes(bytes), { fallbackName: file.name });

    if (!imported.ok) {
      return imported;
    }
    return {
      ok: true,
      diagram: imported.diagram,
      sourceFormat: 'brm3',
      warnings: imported.warnings,
    };
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: 'Não foi possível ler o arquivo selecionado.' };
  }

  const parsed = deserializeDiagram(text);
  if (!parsed.ok) {
    return parsed;
  }
  return {
    ok: true,
    diagram: parsed.diagram,
    sourceFormat: 'nexoer',
    warnings: [],
  };
}

/**
 * Dispara o download de um Blob no navegador revogando a Object URL apenas após o início seguro.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), BLOB_REVOKE_DELAY_MS);
}

/**
 * Serializa e baixa o diagrama atual como arquivo .nexoer.json (UTF-8 sem BOM).
 */
export function downloadDiagramJson(diagram: ConceptualDiagram): string {
  const encoder = new TextEncoder();
  let json = serializeDiagram(diagram, { pretty: true });
  if (encoder.encode(json).byteLength > MAX_DIAGRAM_FILE_BYTES) {
    json = serializeDiagram(diagram, { pretty: false });
  }
  if (encoder.encode(json).byteLength > MAX_DIAGRAM_FILE_BYTES) {
    throw new Error(
      'O arquivo excede o limite máximo de 2 MB mesmo compactado. Reduza observações ou exporte sem gabarito embutido.',
    );
  }
  const filename = toSafeFilename(diagram.name, '.nexoer.json');
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Gera e baixa o Dicionário de Dados do diagrama atual em formato Markdown (.md).
 */
export function downloadDataDictionaryMarkdown(diagram: ConceptualDiagram): string {
  const markdown = renderDataDictionaryMarkdown(diagram);
  const filename = toSafeFilename(diagram.name, '-dicionario.md');
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Gera e baixa o relatório de conferência do exercício em formato Markdown (.md).
 */
export function downloadComparisonReportMarkdown(
  report: DiagramComparisonReport,
  options: RenderComparisonReportOptions = {},
): string {
  const markdown = renderComparisonReportMarkdown(report, options);
  const baseName = options.exerciseTitle || report.studentDiagramName || 'conferencia';
  const filename = toSafeFilename(baseName, '-conferencia.md');
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}
