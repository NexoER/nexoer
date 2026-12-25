import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import styles from './HelpModal.module.css';

export interface HelpModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

const SHORTCUTS: readonly { readonly keys: string; readonly label: string }[] = [
  { keys: 'Duplo clique / F2', label: 'Editar o nome direto na tela (Enter confirma, Esc cancela; na nota, Ctrl+Enter confirma)' },
  { keys: 'Arrastar a borda da nota', label: 'Ajustar a largura da nota selecionada (setas ← → no teclado, Home/End para o mínimo e o máximo)' },
  { keys: 'Ctrl+D', label: 'Duplicar elementos selecionados (preserva atributos e ligações internas)' },
  { keys: 'Ctrl+0', label: 'Ajustar o diagrama inteiro à tela' },
  { keys: 'Ctrl+Z / Ctrl+Y', label: 'Desfazer / Refazer alterações' },
  { keys: 'Ctrl+S / Ctrl+O', label: 'Salvar (.nexoer.json) / Abrir arquivo (.nexoer.json, .brM3 ou .xml) em nova aba' },
  { keys: 'Alt+1 .. Alt+6', label: 'Alternar entre abas abertas (na barra de abas: ←/→/Home/End navegam e botão do meio fecha)' },
  { keys: 'Ctrl+A', label: 'Selecionar todos os elementos do diagrama' },
  { keys: 'Setas / Shift+Setas', label: 'Mover nó focado na grade (20 px) ou com ajuste fino (5 px)' },
  { keys: 'Delete', label: 'Remover elementos selecionados' },
  { keys: 'Espaço / Botão do meio', label: 'Arrastar para mover a tela (no celular: arraste com 1 dedo na área livre ou use pinça para zoom)' },
  { keys: '?', label: 'Abrir este guia rápido' },
];

const HEUSER_GUIDE: readonly { readonly symbol: string; readonly title: string; readonly detail: string }[] = [
  {
    symbol: '●',
    title: 'Identificador (chave primária)',
    detail: 'Bolinha preenchida em entidades fortes e associativas. Obrigatório, monovalorado e único.',
  },
  {
    symbol: '◉',
    title: 'Entidade Fraca + Chave Parcial',
    detail: 'Retângulo duplo ligado por losango duplo (identificador) a uma proprietária (1,1), com discriminador sublinhado.',
  },
  {
    symbol: '[ ◇ ]',
    title: 'Entidade Associativa',
    detail: 'Encapsula um relacionamento (geralmente N:N) para que ele possa participar de outros relacionamentos (ex.: Consulta → Solicita → Exame).',
  },
  {
    symbol: '△ (t,e)',
    title: 'Especialização / Generalização',
    detail: 'Linha dupla indica total (t) e linha simples parcial (p); exclusiva (e) ou sobreposta (s). Subtipos herdam o identificador.',
  },
  {
    symbol: '(0,n)',
    title: 'Cardinalidade de atributos',
    detail: 'Sem marca = (1,1), obrigatório. (0,1) opcional; (1,n) multivalorado obrigatório; (0,n) multivalorado opcional. Linha tracejada = derivado; subatributos ligados a um atributo formam um composto.',
  },
  {
    symbol: '(min,max)',
    title: 'Leitura look-across (Heuser / brModelo)',
    detail: 'Leia a cardinalidade na ponta oposta: Cliente — (1,1) — Realiza — (0,n) — Pedido significa que cada Cliente pode ter 0 ou vários Pedidos.',
  },
];

const CHEN_GUIDE: readonly { readonly symbol: string; readonly title: string; readonly detail: string }[] = [
  {
    symbol: '( id )',
    title: 'Atributo em Elipse e Chave',
    detail: 'Atributos são desenhados em elipses ligadas diretamente ao dono. Identificadores (chaves) têm o nome sublinhado sólido; chaves parciais usam sublinhado tracejado.',
  },
  {
    symbol: '((tel))',
    title: 'Multivalorado, Derivado e Opcional',
    detail: 'Elipse dupla indica atributo multivalorado; elipse com borda tracejada indica derivado; o sufixo (0,1) ou (0,n) preserva atributos opcionais na visualização e exportação.',
  },
  {
    symbol: '◯ d / s',
    title: 'Especialização (Elmasri & Navathe)',
    detail: 'Círculo com "d" (disjunta) ou "s" (sobreposta — equivalente a "o" na edição em inglês). Linha dupla indica total; linha simples indica parcial.',
  },
  {
    symbol: '(min,max)',
    title: 'Semântica preservada (mesmo .nexoer.json)',
    detail: 'Alternar entre Heuser e Chen muda apenas a notação visual (preferência local do navegador): as cardinalidades permanecem (min,max) look-across e compatíveis com relacionamentos ternários.',
  },
];

/**
 * Modal acessível (WAI-ARIA dialog) com resumo de atalhos de teclado/toque e guias rápidos Heuser e Peter Chen.
 */
export function HelpModal({ open, onClose }: HelpModalProps) {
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
              Ajuda rápida e atalhos — NexoER
            </h2>
            <p id={subtitleId} className={styles.subtitle}>
              Referência rápida de comandos do estúdio e símbolos das notações Heuser / brModelo e Peter Chen.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className={styles.closeBtn}
            aria-label="Fechar janela de ajuda"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className={styles.body} role="region" tabIndex={0} aria-label="Conteúdo da ajuda">
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Atalhos de teclado e gestos</h3>
            <ul className={styles.shortcutList}>
              {SHORTCUTS.map((item) => (
                <li key={item.keys} className={styles.shortcutRow}>
                  <kbd className={styles.kbd}>{item.keys}</kbd>
                  <span className={styles.shortcutLabel}>{item.label}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Guia rápido Heuser / brModelo</h3>
            <ul className={styles.guideList}>
              {HEUSER_GUIDE.map((item) => (
                <li key={item.title} className={styles.guideCard}>
                  <span className={styles.guideSymbol} aria-hidden="true">
                    {item.symbol}
                  </span>
                  <div className={styles.guideText}>
                    <strong>{item.title}</strong>
                    <p>{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Guia rápido Peter Chen (Elipses)</h3>
            <ul className={styles.guideList}>
              {CHEN_GUIDE.map((item) => (
                <li key={item.title} className={styles.guideCard}>
                  <span className={styles.guideSymbol} aria-hidden="true">
                    {item.symbol}
                  </span>
                  <div className={styles.guideText}>
                    <strong>{item.title}</strong>
                    <p>{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
