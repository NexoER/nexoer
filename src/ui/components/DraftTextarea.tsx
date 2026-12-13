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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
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
      if (textareaRef.current && document.activeElement === textareaRef.current) {
        commitDraft();
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfActive();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange, true);
    window.addEventListener('pagehide', flushIfActive, true);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange, true);
      window.removeEventListener('pagehide', flushIfActive, true);
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      commitDraft();
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDraft(value);
      latestRef.current.draft = value;
      return;
    }

    onKeyDown?.(event);
  };

  return (
    <textarea
      {...rest}
      ref={textareaRef}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={(event) => {
        commitDraft();
        onBlur?.(event);
      }}
      onKeyDown={handleKeyDown}
    />
  );
}
