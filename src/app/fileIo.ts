import {
  deserializeDiagram,
  renderDataDictionaryMarkdown,
  serializeDiagram,
  toSafeFilename,
  type ConceptualDiagram,
  type DeserializeResult,
} from '../core/index.ts';

export const MAX_DIAGRAM_FILE_BYTES = 2 * 1024 * 1024;
const BLOB_REVOKE_DELAY_MS = 10_000;

export interface IncomingFileMeta {
  readonly name: string;
  readonly size: number;
}

/**
 * Valida quantidade, extensão e tamanho de arquivos recebidos antes de ler o conteúdo em memória.
 */
export function validateIncomingFiles(files: readonly IncomingFileMeta[]): string | null {
  if (files.length === 0) {
    return 'Nenhum arquivo selecionado.';
  }
  if (files.length > 1) {
    return 'Selecione ou solte apenas um arquivo .nexoer.json por vez.';
  }
  const file = files[0]!;
  if (!file.name.toLowerCase().endsWith('.json')) {
    return 'Formato não suportado. Escolha um arquivo .nexoer.json ou .json.';
  }
  if (file.size > MAX_DIAGRAM_FILE_BYTES) {
    return 'O arquivo excede o tamanho máximo suportado (2 MB).';
  }
  return null;
}

/**
 * Lê e valida um arquivo .nexoer.json selecionado pelo usuário ou arrastado para o canvas.
 */
export async function readDiagramFromFile(file: File): Promise<DeserializeResult> {
  const precheckError = validateIncomingFiles([file]);
  if (precheckError) {
    return { ok: false, error: precheckError };
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: 'Não foi possível ler o arquivo selecionado.' };
  }

  return deserializeDiagram(text);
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
  const json = serializeDiagram(diagram, { pretty: true });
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
