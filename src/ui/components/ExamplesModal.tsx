import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import type { ConceptualDiagram, DiagramNotation } from '../../core/index.ts';
import { BRAZILIAN_EXAMPLES } from '../../app/brazilianExamples.ts';
import { createStarterDiagram } from '../../app/sampleDiagram.ts';
import styles from './ExamplesModal.module.css';

export interface ExamplesModalProps {
  readonly open: boolean;
  readonly notation?: DiagramNotation;
  readonly onClose: () => void;
  readonly onSelectExample: (diagram: ConceptualDiagram, label: string) => void;
}

/**
 * Galeria acessível (WAI-ARIA dialog) de estudos de caso brasileiros de modelagem EER
 * (Comércio, Indústria, Saúde, Serviços e Agronegócio) + exemplo inicial rápido.
 */
export function ExamplesModal({
  open,
  notation = 'heuser',
  onClose,
  onSelectExample,
}: ExamplesModalProps) {
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [open]);

  if (!open) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab' && dialogRef.current) {
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      const isInsideFocusable = active !== null && focusable.includes(active);
      if (event.shiftKey) {
        if (!isInsideFocusable || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!isInsideFocusable || active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
        onKeyDown={handleKeyDown}
      >
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <h2 id={titleId} className={styles.title}>
              Exemplos didáticos brasileiros
            </h2>
            <p id={subtitleId} className={styles.subtitle}>
              Casos reais de comércio, indústria, saúde, serviços e agronegócio com minimundo e observações
              para o Dicionário de Dados. O exemplo abre em uma nova aba sem sobrescrever seus diagramas abertos.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className={styles.closeBtn}
            aria-label="Fechar galeria de exemplos"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className={styles.body}>
          {BRAZILIAN_EXAMPLES.map((example) => (
            <article key={example.id} className={styles.card}>
              <div className={styles.cardTop}>
                <div className={styles.metaRow}>
                  <span className={styles.sectorBadge}>{example.sector}</span>
                  <span className={styles.levelBadge}>{example.level}</span>
                </div>
                <h3 className={styles.cardTitle}>{example.title}</h3>
                <p className={styles.cardSummary}>{example.summary}</p>
                <div className={styles.conceptsRow}>
                  {example.concepts.map((concept) => (
                    <span key={concept} className={styles.conceptTag}>
                      {concept}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className={styles.openBtn}
                aria-label={`Abrir no estúdio: ${example.title}`}
                onClick={() => {
                  onSelectExample(example.create(notation), example.title);
                  onClose();
                }}
              >
                Abrir no estúdio
              </button>
            </article>
          ))}

          <article className={styles.card}>
            <div className={styles.cardTop}>
              <div className={styles.metaRow}>
                <span className={styles.sectorBadge}>Comércio</span>
                <span className={styles.levelBadge}>Iniciante</span>
              </div>
              <h3 className={styles.cardTitle}>Exemplo rápido — Loja Online</h3>
              <p className={styles.cardSummary}>
                Modelo enxuto com Cliente, Realiza e Pedido para demonstrações rápidas nos primeiros
                minutos de aula.
              </p>
              <div className={styles.conceptsRow}>
                <span className={styles.conceptTag}>1:N</span>
                <span className={styles.conceptTag}>Identificador ●</span>
              </div>
            </div>
            <button
              type="button"
              className={styles.openBtn}
              aria-label="Abrir no estúdio: Exemplo rápido — Loja Online"
              onClick={() => {
                onSelectExample(createStarterDiagram(notation), 'Exemplo — Loja Online');
                onClose();
              }}
            >
              Abrir no estúdio
            </button>
          </article>
        </div>
      </div>
    </div>
  );
}
