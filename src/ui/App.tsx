import { useCallback, useEffect, useState } from 'react';
import {
  addAttribute,
  addEntity,
  addRelationship,
  addSpecialization,
  connectEntityToRelationship,
  createId,
  disconnectEntityFromRelationship,
  getEntityById,
  getNextNodePosition,
  getRelationshipById,
  moveAttribute,
  moveEntity,
  moveRelationship,
  moveSpecialization,
  removeAttribute,
  removeEntity,
  removeRelationship,
  removeSpecialization,
  renameDiagram,
  updateAttribute,
  updateConnection,
  updateEntity,
  updateRelationship,
  updateSpecialization,
  type Position,
} from '../core/index.ts';
import { createStarterDiagram } from '../app/sampleDiagram.ts';
import { useAppSession, type Selection, type SelectionKind } from '../app/store.ts';
import { HeuserCanvas } from './canvas/HeuserCanvas.tsx';
import { QuickEditBar } from './panels/QuickEditBar.tsx';
import { Toolbar } from './panels/Toolbar.tsx';
import styles from './App.module.css';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function App() {
  const {
    diagram,
    canUndo,
    canRedo,
    undo,
    redo,
    dispatch,
    selection,
    setSelection,
    clearSelection,
    viewport,
    panBy,
    zoomBy,
    resetViewport,
    snapEnabled,
    toggleSnap,
    loadDiagram,
    resetToEmptyDiagram,
    theme,
    toggleTheme,
  } = useAppSession();

  const [connectMode, setConnectMode] = useState(false);
  const [connectSource, setConnectSource] = useState<Selection | null>(null);
  const isDark = theme === 'dark';

  const handleDeleteSelected = useCallback(() => {
    if (!selection) return;
    dispatch((current) => {
      switch (selection.kind) {
        case 'entity':
          return removeEntity(current, selection.id);
        case 'relationship':
          return removeRelationship(current, selection.id);
        case 'attribute':
          return removeAttribute(current, selection.id);
        case 'specialization':
          return removeSpecialization(current, selection.id);
      }
    });
    clearSelection();
  }, [clearSelection, dispatch, selection]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) return;

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
        return;
      }

      if (mod && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault();
        redo();
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selection) {
          event.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (event.key === 'Escape') {
        setConnectMode(false);
        setConnectSource(null);
        clearSelection();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clearSelection, handleDeleteSelected, redo, selection, undo]);

  const handleAddEntity = () => {
    const id = createId('ent');
    const existingPositions = [
      ...diagram.entities.map((e) => e.position),
      ...diagram.relationships.map((r) => r.position),
    ];
    const pos = getNextNodePosition(existingPositions, { x: 160, y: 160 });
    const name = `Entidade_${diagram.entities.length + 1}`;
    dispatch((current) => addEntity(current, { id, name, position: pos }));
    setSelection({ kind: 'entity', id });
    setConnectMode(false);
    setConnectSource(null);
  };

  const handleAddRelationship = () => {
    const id = createId('rel');
    const existingPositions = [
      ...diagram.entities.map((e) => e.position),
      ...diagram.relationships.map((r) => r.position),
    ];
    const pos = getNextNodePosition(existingPositions, { x: 380, y: 180 });
    const name = `Relacao_${diagram.relationships.length + 1}`;
    dispatch((current) => addRelationship(current, { id, name, position: pos }));
    setSelection({ kind: 'relationship', id });
    setConnectMode(false);
    setConnectSource(null);
  };

  const handleAddAttribute = () => {
    if (!selection) return;
    let ownerPos: Position | undefined;
    if (selection.kind === 'entity') {
      ownerPos = getEntityById(diagram, selection.id)?.position;
    } else if (selection.kind === 'relationship') {
      ownerPos = getRelationshipById(diagram, selection.id)?.position;
    } else if (selection.kind === 'attribute') {
      ownerPos = diagram.attributes.find((a) => a.id === selection.id)?.position;
    }
    if (!ownerPos || selection.kind === 'specialization') return;

    const ownerAttrs = diagram.attributes.filter((a) => a.ownerId === selection.id);
    const id = createId('attr');
    const pos: Position = {
      x: ownerPos.x - 40 + ownerAttrs.length * 40,
      y: ownerPos.y - 80,
    };

    const ownerKind = selection.kind;
    dispatch((current) =>
      addAttribute(current, {
        id,
        ownerId: selection.id,
        ownerKind,
        name: `attr_${ownerAttrs.length + 1}`,
        position: pos,
      }),
    );
    setSelection({ kind: 'attribute', id });
  };

  const handleAddSpecialization = () => {
    if (selection?.kind !== 'entity') return;
    const parent = getEntityById(diagram, selection.id);
    if (!parent) return;

    const id = createId('spec');
    const pos: Position = { x: parent.position.x, y: parent.position.y + 100 };
    dispatch((current) =>
      addSpecialization(current, {
        id,
        parentEntityId: parent.id,
        childEntityIds: [],
        total: false,
        disjoint: true,
        position: pos,
      }),
    );
    setSelection({ kind: 'specialization', id });
  };

  const handleMoveNode = (kind: SelectionKind, id: string, position: Position) => {
    dispatch((current) => {
      switch (kind) {
        case 'entity':
          return moveEntity(current, id, position);
        case 'relationship':
          return moveRelationship(current, id, position);
        case 'attribute':
          return moveAttribute(current, id, position);
        case 'specialization':
          return moveSpecialization(current, id, position);
      }
    });
  };

  const handleConnectClick = (kind: 'entity' | 'relationship', id: string) => {
    if (!connectSource) {
      setConnectSource({ kind, id });
      return;
    }

    if (connectSource.kind === kind) {
      setConnectSource({ kind, id });
      return;
    }

    const entityId = connectSource.kind === 'entity' ? connectSource.id : id;
    const relationshipId = connectSource.kind === 'relationship' ? connectSource.id : id;

    dispatch((current) =>
      connectEntityToRelationship(current, {
        relationshipId,
        entityId,
        cardinality: { min: '0', max: 'n' },
      }),
    );
    setSelection({ kind: 'relationship', id: relationshipId });
    setConnectSource(null);
    setConnectMode(false);
  };

  const handleToggleConnectMode = () => {
    setConnectMode((prev) => {
      const next = !prev;
      if (!next) setConnectSource(null);
      return next;
    });
  };

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.brand}>
          <img src="./logo.svg" alt="" className={styles.logo} />
          <h1 className={styles.title}>NexoER</h1>
          <span className={styles.badge}>v0.3.0</span>
          <input
            type="text"
            className={styles.diagramNameInput}
            aria-label="Nome do diagrama"
            value={diagram.name}
            onChange={(e) => {
              const value = e.target.value;
              dispatch((current) => renameDiagram(current, value));
            }}
          />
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

      <Toolbar
        selection={selection}
        connectMode={connectMode}
        canUndo={canUndo}
        canRedo={canRedo}
        snapEnabled={snapEnabled}
        zoom={viewport.zoom}
        onAddEntity={handleAddEntity}
        onAddRelationship={handleAddRelationship}
        onAddAttribute={handleAddAttribute}
        onAddSpecialization={handleAddSpecialization}
        onToggleConnectMode={handleToggleConnectMode}
        onUndo={undo}
        onRedo={redo}
        onDeleteSelected={handleDeleteSelected}
        onToggleSnap={toggleSnap}
        onZoomOut={() => zoomBy(-0.1)}
        onZoomIn={() => zoomBy(0.1)}
        onResetView={resetViewport}
        onLoadExample={() => {
          loadDiagram(createStarterDiagram());
          setConnectMode(false);
          setConnectSource(null);
        }}
        onNewDiagram={() => {
          resetToEmptyDiagram();
          setConnectMode(false);
          setConnectSource(null);
        }}
      />

      <main className={styles.studioMain}>
        <HeuserCanvas
          diagram={diagram}
          selection={selection}
          viewport={viewport}
          snapEnabled={snapEnabled}
          connectMode={connectMode}
          connectSource={connectSource}
          onSelect={setSelection}
          onMoveNode={handleMoveNode}
          onPanBy={panBy}
          onZoomBy={zoomBy}
          onConnectClick={handleConnectClick}
        />

        <QuickEditBar
          diagram={diagram}
          selection={selection}
          onUpdateEntity={(entityId, patch) =>
            dispatch((current) => updateEntity(current, entityId, patch))
          }
          onUpdateAttribute={(attributeId, patch) =>
            dispatch((current) => updateAttribute(current, attributeId, patch))
          }
          onUpdateRelationship={(relationshipId, patch) =>
            dispatch((current) => updateRelationship(current, relationshipId, patch))
          }
          onUpdateConnection={(relationshipId, connectionId, patch) =>
            dispatch((current) => updateConnection(current, relationshipId, connectionId, patch))
          }
          onDisconnect={(relationshipId, connectionId) =>
            dispatch((current) =>
              disconnectEntityFromRelationship(current, relationshipId, connectionId),
            )
          }
          onUpdateSpecialization={(specializationId, patch) =>
            dispatch((current) => updateSpecialization(current, specializationId, patch))
          }
        />
      </main>
    </div>
  );
}
