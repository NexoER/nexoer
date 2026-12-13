import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from 'react';

export interface DraftTextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {
  readonly value: string;
  readonly resetKey?: string;
  readonly allowEmpty?: boolean;
  readonly onCommit: (nextValue: string) => void;
}

/**
 * Campo multilinha com estado de rascunho local: permite digitar livremente (com Enter
 * inserindo quebras de linha) e confirma no Blur ou Ctrl+Enter sem poluir o histórico Undo.
 */
export function DraftTextarea({
  value,
  resetKey,
  allowEmpty = true,
  onCommit,
  onBlur,
  onKeyDown,
  ...rest
}: DraftTextareaProps) {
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

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      commitDraft();
      skipBlurCommitRef.current = true;
      event.currentTarget.blur();
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDraft(value);
      skipBlurCommitRef.current = true;
      event.currentTarget.blur();
      return;
    }

    onKeyDown?.(event);
  };

  return (
    <textarea
      {...rest}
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
