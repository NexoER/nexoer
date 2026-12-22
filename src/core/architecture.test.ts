import { describe, expect, it } from 'vitest';

const CORE_SOURCES = import.meta.glob<string>(['./**/*.ts', '!./**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

describe('arquitetura (src/core/ puro)', () => {
  it('mantém src/core/ livre de imports de React, DOM e APIs de navegador', () => {
    const entries = Object.entries(CORE_SOURCES);
    expect(entries.length).toBeGreaterThan(5);

    const forbiddenImports = /\bfrom\s+['"](react|react-dom|react\/jsx-runtime)['"]/;
    const forbiddenGlobals = /\b(window|document|localStorage|sessionStorage|DOMParser|navigator)\s*[.(]/;

    const violations: string[] = [];
    for (const [relPath, rawSource] of entries) {
      const cleaned = stripComments(rawSource);
      if (forbiddenImports.test(cleaned)) {
        violations.push(`${relPath}: importa React`);
      }
      if (forbiddenGlobals.test(cleaned)) {
        violations.push(`${relPath}: acessa API de navegador/DOM`);
      }
    }

    expect(violations).toEqual([]);
  });
});
