import { describe, expect, it } from 'vitest';
import { MAX_DIAGRAM_FILE_BYTES, validateIncomingFiles } from './fileIo.ts';

describe('fileIo (validateIncomingFiles)', () => {
  it('aceita um único arquivo .nexoer.json ou .json dentro do limite de 2 MB', () => {
    expect(validateIncomingFiles([{ name: 'modelo.nexoer.json', size: 1024 }])).toBeNull();
    expect(validateIncomingFiles([{ name: 'AULA.JSON', size: MAX_DIAGRAM_FILE_BYTES }])).toBeNull();
  });

  it('rejeita lista vazia, múltiplos arquivos, extensão inválida e arquivo acima de 2 MB', () => {
    expect(validateIncomingFiles([])).toContain('Nenhum arquivo');
    expect(
      validateIncomingFiles([
        { name: 'a.nexoer.json', size: 100 },
        { name: 'b.nexoer.json', size: 100 },
      ]),
    ).toContain('apenas um arquivo');
    expect(validateIncomingFiles([{ name: 'diagrama.pdf', size: 100 }])).toContain('Formato');
    expect(
      validateIncomingFiles([{ name: 'gigante.nexoer.json', size: MAX_DIAGRAM_FILE_BYTES + 1 }]),
    ).toContain('2 MB');
  });
});
