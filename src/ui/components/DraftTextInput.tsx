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
  const skipBlurCommitRef = useRef(false);

  useEffect(() => {
    setDraft(value);
  }, [value, resetKey]);

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed && !allowEmpty) {
      setDraft(value);
      return;
    }

    if (trimmed !== value.trim()) {
      onCommit(trimmed);
    }
    setDraft(trimmed);
  };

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
