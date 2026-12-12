const MAX_BASE_FILENAME_LENGTH = 80;
const DUPLICATE_SUFFIX_PATTERN = /(?:\.nexoer\.json|\.nexo\.json|\.nexoer|\.json|\.svg|\.png)+$/i;
const WINDOWS_RESERVED_NAME_PATTERN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * Converte o nome de um diagrama em um nome de arquivo seguro para Windows, macOS e Linux.
 */
export function toSafeFilename(diagramName: string, extension = '.nexoer.json'): string {
  const normalizedExt =
    extension.startsWith('.') || extension.startsWith('-') ? extension : `.${extension}`;

  let base = diagramName
    .normalize('NFC')
    .trim()
    .replace(DUPLICATE_SUFFIX_PATTERN, '')
    .replace(/[\u0000-\u001F\u007F<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-{2,}/g, '-')
    .replace(/^[\s.-]+|[\s.-]+$/g, '');

  if (base.length > MAX_BASE_FILENAME_LENGTH) {
    base = base.slice(0, MAX_BASE_FILENAME_LENGTH).replace(/[\s.-]+$/g, '');
  }

  if (!base) {
    base = 'diagrama';
  } else if (WINDOWS_RESERVED_NAME_PATTERN.test(base)) {
    base = `diagrama-${base}`;
  }

  return `${base}${normalizedExt}`;
}
