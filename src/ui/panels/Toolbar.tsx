import type { Selection } from '../../app/store.ts';
import styles from './Toolbar.module.css';

export interface ToolbarProps {
  readonly selection: Selection | null;
  readonly selectedCount: number;
  readonly connectMode: boolean;
  readonly panMode: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly snapEnabled: boolean;
  readonly zoom: number;
  readonly onAddEntity: () => void;
  readonly onAddRelationship: () => void;
  readonly onAddAttribute: () => void;
  readonly onAddSpecialization: () => void;
  readonly onAddNote: () => void;
  readonly onToggleConnectMode: () => void;
  readonly onTogglePanMode: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onDeleteSelected: () => void;
  readonly onToggleSnap: () => void;
  readonly onZoomOut: () => void;
  readonly onZoomIn: () => void;
  readonly onFitToScreen: () => void;
  readonly onResetView: () => void;
}

export function Toolbar({
  selection,
  selectedCount,
  connectMode,
  panMode,
  canUndo,
  canRedo,
  snapEnabled,
  zoom,
  onAddEntity,
  onAddRelationship,
  onAddAttribute,
  onAddSpecialization,
  onAddNote,
  onToggleConnectMode,
  onTogglePanMode,
  onUndo,
  onRedo,
  onDeleteSelected,
  onToggleSnap,
  onZoomOut,
  onZoomIn,
  onFitToScreen,
  onResetView,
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
            selection?.kind === 'attribute'
              ? 'Adicionar atributo irmão na entidade ou relacionamento raiz'
              : canAddAttribute
                ? 'Adicionar atributo na entidade ou relacionamento selecionado'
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
          className={styles.btn}
          onClick={onAddNote}
          title="Adicionar bloco de nota livre no canvas (ex.: enunciado de exercício)"
        >
          + Nota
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
          disabled={selectedCount === 0}
          title="Remover selecionado(s) (Delete)"
        >
          {selectedCount > 1 ? `Remover (${selectedCount})` : 'Remover'}
        </button>
      </div>

      <span className={styles.separator} aria-hidden="true" />

      <div className={styles.group}>
        <button
          type="button"
          className={`${styles.btn} ${panMode ? styles.btnActive : ''}`}
          onClick={onTogglePanMode}
          aria-pressed={panMode}
          title="Mover tela com botão esquerdo (ou segure Espaço / botão do meio)"
        >
          Mover tela
        </button>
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
        <button
          type="button"
          className={`${styles.btn} ${styles.zoomBtn}`}
          onClick={onResetView}
          aria-label={`Zoom atual ${Math.round(zoom * 100)}%, clique para resetar visualização`}
          title="Resetar zoom para 100% e centralizar"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className={styles.btn} onClick={onZoomIn} aria-label="Aumentar zoom">
          +
        </button>
        <button
          type="button"
          className={styles.btn}
          onClick={onFitToScreen}
          title="Ajustar diagrama inteiro à tela (Ctrl+0)"
        >
          Ajustar
        </button>
      </div>
    </nav>
  );
}
