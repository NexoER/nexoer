import { useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from 'react';

export interface DraftTextInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  readonly value: string;
  readonly resetKey?: string;
  readonly allowEmpty?: boolean;
  readonly onCommit: (nextValue: string) => void;
}

/**
 * Campo de texto com estado de rascunho local: permite digitar espaços e apagar tudo
 * livremente, confirmando a alteração apenas no Blur ou Enter sem poluir o histórico Undo.
 */
export function DraftTextInput({
  value,
  resetKey,
  allowEmpty = false,
  onCommit,
  onBlur,
  onKeyDown,
  ...rest
}: DraftTextInputProps) {
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipBlurCommitRef = useRef(false);
  const latestRef = useRef({ draft: value, value, allowEmpty, onCommit });
  latestRef.current = { draft, value, allowEmpty, onCommit };

  useEffect(() => {
    setDraft(value);
    latestRef.current.draft = value;
    latestRef.current.value = value;
  }, [value, resetKey]);

  const commitDraft = () => {
    const current = latestRef.current;
    const trimmed = current.draft.trim();
    if (!trimmed && !current.allowEmpty) {
      setDraft(current.value);
      latestRef.current.draft = current.value;
      return;
    }

    if (trimmed !== current.value.trim()) {
      latestRef.current.value = trimmed;
      current.onCommit(trimmed);
    }
    setDraft(trimmed);
    latestRef.current.draft = trimmed;
  };

  useEffect(() => {
    const flushIfActive = () => {
      if (inputRef.current && document.activeElement === inputRef.current) {
        commitDraft();
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfActive();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushIfActive);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushIfActive);
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitDraft();
      skipBlurCommitRef.current = true;
      event.currentTarget.blur();
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(value);
      skipBlurCommitRef.current = true;
      event.currentTarget.blur();
      return;
    }

    onKeyDown?.(event);
  };

  return (
    <input
      {...rest}
      ref={inputRef}
      type="text"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={(event) => {
        if (skipBlurCommitRef.current) {
          skipBlurCommitRef.current = false;
        } else {
          commitDraft();
        }
        onBlur?.(event);
      }}
      onKeyDown={handleKeyDown}
    />
  );
}
