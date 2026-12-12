import type { Selection } from '../../app/store.ts';
import styles from './Toolbar.module.css';

export interface ToolbarProps {
  readonly selection: Selection | null;
  readonly connectMode: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly snapEnabled: boolean;
  readonly zoom: number;
  readonly onAddEntity: () => void;
  readonly onAddRelationship: () => void;
  readonly onAddAttribute: () => void;
  readonly onAddSpecialization: () => void;
  readonly onToggleConnectMode: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onDeleteSelected: () => void;
  readonly onToggleSnap: () => void;
  readonly onZoomOut: () => void;
  readonly onZoomIn: () => void;
  readonly onResetView: () => void;
  readonly onLoadExample: () => void;
  readonly onNewDiagram: () => void;
}

export function Toolbar({
  selection,
  connectMode,
  canUndo,
  canRedo,
  snapEnabled,
  zoom,
  onAddEntity,
  onAddRelationship,
  onAddAttribute,
  onAddSpecialization,
  onToggleConnectMode,
  onUndo,
  onRedo,
  onDeleteSelected,
  onToggleSnap,
  onZoomOut,
  onZoomIn,
  onResetView,
  onLoadExample,
  onNewDiagram,
}: ToolbarProps) {
  const canAddAttribute =
    selection !== null &&
    (selection.kind === 'entity' ||
      selection.kind === 'relationship' ||
      selection.kind === 'attribute');
  const canAddSpecialization = selection?.kind === 'entity';

  return (
    <nav className={styles.toolbar} aria-label="Ferramentas de modelagem">
      <div className={styles.group}>
        <button type="button" className={styles.btn} onClick={onAddEntity}>
          + Entidade
        </button>
        <button type="button" className={styles.btn} onClick={onAddRelationship}>
          + Relacionamento
        </button>
        <button
          type="button"
          className={styles.btn}
          onClick={onAddAttribute}
          disabled={!canAddAttribute}
          title={
            canAddAttribute
              ? 'Adicionar atributo ao elemento selecionado'
              : 'Selecione uma entidade, relacionamento ou atributo primeiro'
          }
        >
          + Atributo
        </button>
        <button
          type="button"
          className={styles.btn}
          onClick={onAddSpecialization}
          disabled={!canAddSpecialization}
          title={
            canAddSpecialization
              ? 'Criar especialização a partir da entidade selecionada'
              : 'Selecione a entidade pai primeiro'
          }
        >
          + Especialização
        </button>
        <button
          type="button"
          className={`${styles.btn} ${connectMode ? styles.btnActive : ''}`}
          onClick={onToggleConnectMode}
          aria-pressed={connectMode}
        >
          {connectMode ? 'Conectando...' : 'Conectar'}
        </button>
      </div>

      <span className={styles.separator} aria-hidden="true" />

      <div className={styles.group}>
        <button
          type="button"
          className={styles.btn}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onUndo}
          disabled={!canUndo}
          title="Desfazer (Ctrl+Z)"
        >
          Desfazer
        </button>
        <button
          type="button"
          className={styles.btn}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRedo}
          disabled={!canRedo}
          title="Refazer (Ctrl+Y)"
        >
          Refazer
        </button>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnDanger}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onDeleteSelected}
          disabled={selection === null}
          title="Remover selecionado (Delete)"
        >
          Remover
        </button>
      </div>

      <span className={styles.separator} aria-hidden="true" />

      <div className={styles.group}>
        <button
          type="button"
          className={`${styles.btn} ${snapEnabled ? styles.btnSnapActive : ''}`}
          onClick={onToggleSnap}
          aria-pressed={snapEnabled}
          title="Alinhar nós automaticamente à grade"
        >
          Grade {snapEnabled ? 'ON' : 'OFF'}
        </button>
        <button type="button" className={styles.btn} onClick={onZoomOut} aria-label="Reduzir zoom">
          −
        </button>
        <span className={styles.zoomLabel} aria-label={`Zoom atual ${Math.round(zoom * 100)}%`}>
          {Math.round(zoom * 100)}%
        </span>
        <button type="button" className={styles.btn} onClick={onZoomIn} aria-label="Aumentar zoom">
          +
        </button>
        <button type="button" className={styles.btn} onClick={onResetView}>
          Resetar vista
        </button>
      </div>

      <span className={styles.separator} aria-hidden="true" />

      <div className={styles.group}>
        <button type="button" className={styles.btn} onClick={onLoadExample}>
          Exemplo
        </button>
        <button type="button" className={styles.btn} onClick={onNewDiagram}>
          Novo
        </button>
      </div>
    </nav>
  );
}
