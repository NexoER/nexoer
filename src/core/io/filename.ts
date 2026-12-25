const MAX_BASE_FILENAME_LENGTH = 80;
const DUPLICATE_SUFFIX_PATTERN =
  /(?:-dicionario\.md|(?:-chen)?(?:-pb|-escuro)?\.(?:svg|png)|-chen|\.nexoer\.json|\.nexo\.json|\.nexoer|\.json|\.svg|\.png|\.md)+$/i;
const WINDOWS_RESERVED_NAME_PATTERN =
  /^(con|prn|aux|nul|com[0-9\u00B2\u00B3\u00B9]|lpt[0-9\u00B2\u00B3\u00B9])(\..*)?$/i;
const BIDI_AND_CONTROL_PATTERN =
  /[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\uFFFE\uFFFF]/g;

const GRAPHEME_SEGMENTER =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' })
    : null;

function stripLoneSurrogates(value: string): string {
  return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) =>
    m.length === 2 ? m : '',
  );
}

/**
 * Converte o nome de um diagrama em um nome de arquivo seguro para Windows, macOS e Linux.
 */
export function toSafeFilename(diagramName: string, extension = '.nexoer.json'): string {
  const normalizedExt =
    extension.startsWith('.') || extension.startsWith('-') ? extension : `.${extension}`;

  let base = stripLoneSurrogates(diagramName)
    .normalize('NFC')
    .replace(BIDI_AND_CONTROL_PATTERN, '')
    .trim()
    .replace(DUPLICATE_SUFFIX_PATTERN, '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-{2,}/g, '-')
    .replace(/^[\s.-]+|[\s.-]+$/g, '');

  const graphemes = GRAPHEME_SEGMENTER
    ? Array.from(GRAPHEME_SEGMENTER.segment(base), (part) => part.segment)
    : Array.from(base);
  if (graphemes.length > MAX_BASE_FILENAME_LENGTH) {
    base = graphemes
      .slice(0, MAX_BASE_FILENAME_LENGTH)
      .join('')
      .replace(/[\s.-]+$/g, '');
  }

  if (!base) {
    base = 'diagrama';
  } else if (WINDOWS_RESERVED_NAME_PATTERN.test(base)) {
    base = `diagrama-${base}`;
  }

  return `${base}${normalizedExt}`;
}
