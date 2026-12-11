import { useAppSession } from '../app/store.ts';
import styles from './App.module.css';

export function App() {
  const { diagram, theme, toggleTheme } = useAppSession();
  const isDark = theme === 'dark';

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.brand}>
          <img src="./logo.svg" alt="" className={styles.logo} />
          <h1 className={styles.title}>NexoER</h1>
          <span className={styles.badge}>v0.2.0</span>
          <span className={styles.diagramTitle}>· {diagram.name}</span>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.themeButton}
            onClick={toggleTheme}
            aria-pressed={isDark}
            aria-label={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
          >
            <span aria-hidden="true">{isDark ? '☀' : '☾'}</span>
            <span>{isDark ? 'Tema Claro' : 'Tema Escuro'}</span>
          </button>
        </div>
      </header>

      <main className={`${styles.workspace} dot-grid-bg`}>
        <section className={styles.previewCard} aria-labelledby="preview-heading">
          <div className={styles.previewHeader}>
            <h2 id="preview-heading" className={styles.previewTitle}>
              Fundação do Estúdio Conceitual (Notação Heuser / brModelo)
            </h2>
            <span className={styles.previewTag}>schema v{diagram.schemaVersion}</span>
          </div>

          <svg
            viewBox="0 0 760 220"
            className={styles.canvasSvg}
            role="img"
            aria-label="Exemplo conceitual: Entidade Cliente relacionada com Entidade Pedido por Realiza"
          >
            {/* Pirulito identificador ● id em Cliente */}
            <line x1="110" y1="78" x2="110" y2="48" stroke="var(--text-secondary)" strokeWidth="2" />
            <circle cx="110" cy="42" r="6" fill="var(--color-entity)" />
            <text
              x="124"
              y="46"
              fill="var(--text-primary)"
              fontFamily="var(--font-mono)"
              fontSize="13"
              fontWeight="600"
            >
              id
            </text>

            {/* Pirulito atributo comum ○ nome em Cliente */}
            <line x1="172" y1="78" x2="172" y2="48" stroke="var(--text-secondary)" strokeWidth="2" />
            <circle
              cx="172"
              cy="42"
              r="6"
              fill="var(--bg-surface)"
              stroke="var(--text-secondary)"
              strokeWidth="2"
            />
            <text
              x="184"
              y="46"
              fill="var(--text-primary)"
              fontFamily="var(--font-sans)"
              fontSize="13"
            >
              nome
            </text>

            {/* Entidade Cliente */}
            <rect
              x="70"
              y="78"
              width="140"
              height="64"
              rx="6"
              fill="var(--bg-surface)"
              stroke="var(--color-entity)"
              strokeWidth="2.5"
            />
            <text
              x="140"
              y="115"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontFamily="var(--font-sans)"
              fontSize="15"
              fontWeight="600"
            >
              Cliente
            </text>

            {/* Conexão Cliente — Realiza */}
            <line x1="210" y1="110" x2="316" y2="110" stroke="var(--text-secondary)" strokeWidth="2" />
            <text
              x="252"
              y="98"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontFamily="var(--font-mono)"
              fontSize="13"
              fontWeight="600"
            >
              (1,1)
            </text>

            {/* Relacionamento Realiza */}
            <polygon
              points="380,66 444,110 380,154 316,110"
              fill="var(--color-relationship-soft)"
              stroke="var(--color-relationship)"
              strokeWidth="2.5"
            />
            <text
              x="380"
              y="115"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontFamily="var(--font-sans)"
              fontSize="14"
              fontWeight="600"
            >
              Realiza
            </text>

            {/* Conexão Realiza — Pedido */}
            <line x1="444" y1="110" x2="550" y2="110" stroke="var(--text-secondary)" strokeWidth="2" />
            <text
              x="505"
              y="98"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontFamily="var(--font-mono)"
              fontSize="13"
              fontWeight="600"
            >
              (0,n)
            </text>

            {/* Pirulito identificador ● numero em Pedido */}
            <line x1="620" y1="78" x2="620" y2="48" stroke="var(--text-secondary)" strokeWidth="2" />
            <circle cx="620" cy="42" r="6" fill="var(--color-entity)" />
            <text
              x="634"
              y="46"
              fill="var(--text-primary)"
              fontFamily="var(--font-mono)"
              fontSize="13"
              fontWeight="600"
            >
              numero
            </text>

            {/* Entidade Pedido */}
            <rect
              x="550"
              y="78"
              width="140"
              height="64"
              rx="6"
              fill="var(--bg-surface)"
              stroke="var(--color-entity)"
              strokeWidth="2.5"
            />
            <text
              x="620"
              y="115"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontFamily="var(--font-sans)"
              fontSize="15"
              fontWeight="600"
            >
              Pedido
            </text>

            {/* Leitura natural didática */}
            <text
              x="380"
              y="192"
              textAnchor="middle"
              fill="var(--text-secondary)"
              fontFamily="var(--font-sans)"
              fontSize="13"
            >
              Leitura didática: “Um Cliente realiza zero ou vários Pedidos; cada Pedido é realizado por exatamente um Cliente.”
            </text>
          </svg>

          <p className={styles.legend}>
            Núcleo EER completo pronto em <code>src/core/</code> (modelo, comandos, undo/redo, leitura
            natural, validador e <code>.nexoer.json</code>). Na próxima fase entra o canvas SVG interativo.
          </p>
        </section>
      </main>
    </div>
  );
}
