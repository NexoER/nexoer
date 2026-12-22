import { describe, expect, it } from 'vitest';
import {
  MAX_DIAGRAM_FILE_BYTES,
  decodeXmlBytes,
  detectDiagramFileFormat,
  readDiagramFromFile,
  validateIncomingFiles,
} from './fileIo.ts';

describe('fileIo', () => {
  it('aceita um único arquivo .nexoer.json, .json ou .brM3 dentro do limite de 2 MB', () => {
    expect(validateIncomingFiles([{ name: 'modelo.nexoer.json', size: 1024 }])).toBeNull();
    expect(validateIncomingFiles([{ name: 'AULA.JSON', size: MAX_DIAGRAM_FILE_BYTES }])).toBeNull();
    expect(validateIncomingFiles([{ name: 'clinica.brM3', size: 4096 }])).toBeNull();
    expect(validateIncomingFiles([{ name: 'PROVA.BRM3', size: 512 }])).toBeNull();
    expect(validateIncomingFiles([{ name: 'exportado.xml', size: 512 }])).toBeNull();
    expect(detectDiagramFileFormat('clinica.brM3')).toBe('brm3');
    expect(detectDiagramFileFormat('exportado.xml')).toBe('brm3');
    expect(detectDiagramFileFormat('modelo.nexoer.json')).toBe('nexoer');
    expect(detectDiagramFileFormat('diagrama.pdf')).toBeNull();
  });

  it('rejeita lista vazia, múltiplos arquivos, extensão inválida e arquivo acima de 2 MB', () => {
    expect(validateIncomingFiles([])).toContain('Nenhum arquivo');
    expect(
      validateIncomingFiles([
        { name: 'a.nexoer.json', size: 100 },
        { name: 'b.brM3', size: 100 },
      ]),
    ).toContain('apenas um arquivo');
    expect(validateIncomingFiles([{ name: 'diagrama.pdf', size: 100 }])).toContain('Formato');
    expect(
      validateIncomingFiles([{ name: 'gigante.brM3', size: MAX_DIAGRAM_FILE_BYTES + 1 }]),
    ).toContain('2 MB');
  });

  it('decodifica XML em UTF-8 e em ISO-8859-1 / Windows-1252 sem corromper acentos', () => {
    const utf8Bytes = new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><Texto>Ação &amp; Coração</Texto>');
    expect(decodeXmlBytes(utf8Bytes)).toContain('Ação');

    // "Ação" em ISO-8859-1 / Windows-1252: 'A' (0x41), 'ç' (0xE7), 'ã' (0xE3), 'o' (0x6F)
    const latin1Header = new TextEncoder().encode('<?xml version="1.0" encoding="ISO-8859-1"?><T>');
    const latin1Word = new Uint8Array([0x41, 0xe7, 0xe3, 0x6f]);
    const latin1Tail = new TextEncoder().encode('</T>');
    const combined = new Uint8Array(latin1Header.length + latin1Word.length + latin1Tail.length);
    combined.set(latin1Header, 0);
    combined.set(latin1Word, latin1Header.length);
    combined.set(latin1Tail, latin1Header.length + latin1Word.length);

    expect(decodeXmlBytes(combined)).toContain('Ação');
  });

  it('lê arquivo .brM3 via readDiagramFromFile retornando sourceFormat brm3 e warnings', async () => {
    const xml = `<DIAGRAMA TIPO="tpConceitual" ID="0">
  <Entidade ID="2"><Bounds Left="40" Top="40" Width="120" Height="50"/><Texto>Aluno</Texto></Entidade>
  <Legenda ID="3"><Bounds Left="200" Top="40" Width="80" Height="40"/></Legenda>
</DIAGRAMA>`;
    const file = new File([xml], 'turma_bd.brM3', { type: 'application/xml' });

    const res = await readDiagramFromFile(file);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.sourceFormat).toBe('brm3');
    expect(res.diagram.name).toBe('turma_bd');
    expect(res.diagram.entities).toHaveLength(1);
    expect(res.warnings.length).toBe(1);
  });
});
