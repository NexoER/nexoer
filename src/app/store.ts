import { useCallback, useEffect, useState } from 'react';
import { createEmptyDiagram, type ConceptualDiagram } from '../core/index.ts';

export type ThemeMode = 'light' | 'dark';

export interface AppSessionState {
  readonly diagram: ConceptualDiagram;
  readonly theme: ThemeMode;
  readonly toggleTheme: () => void;
}

function resolveInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem('nexoer:theme');
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Estado inicial da camada de aplicação (será expandido na Fase 1/2 com undo/redo e auto-save).
 */
export function useAppSession(): AppSessionState {
  const [diagram] = useState<ConceptualDiagram>(() =>
    createEmptyDiagram('Exemplo — Loja Online'),
  );
  const [theme, setTheme] = useState<ThemeMode>(resolveInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('nexoer:theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  return { diagram, theme, toggleTheme };
}
