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
  getNextUniqueName,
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
  snapPosition,
  updateAttribute,
  updateConnection,
  updateEntity,
  updateRelationship,
  updateSpecialization,
  type Position,
} from '../core/index.ts';
import { createStarterDiagram } from '../app/sampleDiagram.ts';
import {
  selectionExists,
  useAppSession,
  type Selection,
  type SelectionKind,
} from '../app/store.ts';
import { HeuserCanvas } from './canvas/HeuserCanvas.tsx';
import { DraftTextInput } from './components/DraftTextInput.tsx';
import { QuickEditBar } from './panels/QuickEditBar.tsx';
import { Toolbar } from './panels/Toolbar.tsx';
import styles from './App.module.css';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function canBackspaceDeleteTarget(target: EventTarget | null): boolean {
  if (target === null) return false;
  if (target === document.body) return true;
  return target instanceof SVGElement;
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
    zoomAt,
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
  const [connectWarning, setConnectWarning] = useState<string | null>(null);
  const isDark = theme === 'dark';

  const validConnectSource = selectionExists(diagram, connectSource) ? connectSource : null;

  useEffect(() => {
    if (connectSource !== null && validConnectSource === null) {
      setConnectSource(null);
    }
  }, [connectSource, validConnectSource]);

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

      if (
        event.key === 'Delete' ||
        (event.key === 'Backspace' && canBackspaceDeleteTarget(event.target))
      ) {
        if (selection) {
          event.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (event.key === 'Escape') {
        setConnectMode(false);
        setConnectSource(null);
        setConnectWarning(null);
        clearSelection();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clearSelection, handleDeleteSelected, redo, selection, undo]);

  const getViewportSpawnOrigin = (): Position => {
    return snapPosition({
      x: (340 - viewport.panX) / viewport.zoom,
      y: (220 - viewport.panY) / viewport.zoom,
    });
  };

  const handleAddEntity = () => {
    const id = createId('ent');
    const existingPositions = [
      ...diagram.entities.map((e) => e.position),
      ...diagram.relationships.map((r) => r.position),
    ];
    const pos = getNextNodePosition(existingPositions, getViewportSpawnOrigin());
    const name = getNextUniqueName(
      'Entidade',
      diagram.entities.map((e) => e.name),
    );
    dispatch((current) => addEntity(current, { id, name, position: pos }));
    setSelection({ kind: 'entity', id });
    setConnectMode(false);
    setConnectSource(null);
    setConnectWarning(null);
  };

  const handleAddRelationship = () => {
    const id = createId('rel');
    const existingPositions = [
      ...diagram.entities.map((e) => e.position),
      ...diagram.relationships.map((r) => r.position),
    ];
    const origin = getViewportSpawnOrigin();
    const pos = getNextNodePosition(existingPositions, { x: origin.x + 180, y: origin.y });
    const name = getNextUniqueName(
      'Relacao',
      diagram.relationships.map((r) => r.name),
    );
    dispatch((current) => addRelationship(current, { id, name, position: pos }));
    setSelection({ kind: 'relationship', id });
    setConnectMode(false);
    setConnectSource(null);
    setConnectWarning(null);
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
    const col = ownerAttrs.length % 4;
    const row = Math.floor(ownerAttrs.length / 4);
    const pos: Position = {
      x: ownerPos.x - 60 + col * 60,
      y: ownerPos.y - 80 - row * 40,
    };

    const name = getNextUniqueName(
      'attr',
      ownerAttrs.map((a) => a.name),
    );
    const ownerKind = selection.kind;
    dispatch((current) =>
      addAttribute(current, {
        id,
        ownerId: selection.id,
        ownerKind,
        name,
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
    if (!validConnectSource) {
      setConnectSource({ kind, id });
      setConnectWarning(null);
      return;
    }

    if (validConnectSource.kind === 'entity' && kind === 'entity') {
      const entityA = getEntityById(diagram, validConnectSource.id);
      const entityB = getEntityById(diagram, id);
      if (!entityA || !entityB) return;

      const existingPositions = [
        ...diagram.entities.map((e) => e.position),
        ...diagram.relationships.map((r) => r.position),
      ];
      const desiredOrigin =
        entityA.id === entityB.id
          ? snapPosition({ x: entityA.position.x + 200, y: entityA.position.y })
          : snapPosition({
              x: (entityA.position.x + entityB.position.x) / 2,
              y: (entityA.position.y + entityB.position.y) / 2,
            });
      const relPos = getNextNodePosition(existingPositions, desiredOrigin);
      const relId = createId('rel');
      const relName = getNextUniqueName(
        'Relacao',
        diagram.relationships.map((r) => r.name),
      );

      dispatch((current) => {
        let next = addRelationship(current, { id: relId, name: relName, position: relPos });
        next = connectEntityToRelationship(next, {
          relationshipId: relId,
          entityId: entityA.id,
          cardinality: { min: '0', max: 'n' },
        });
        next = connectEntityToRelationship(next, {
          relationshipId: relId,
          entityId: entityB.id,
          cardinality: { min: '0', max: 'n' },
        });
        return next;
      });

      setSelection({ kind: 'relationship', id: relId });
      setConnectSource(null);
      setConnectWarning(null);
      return;
    }

    if (validConnectSource.kind === kind) {
      setConnectSource({ kind, id });
      setConnectWarning(
        'Origem trocada. Agora clique em uma Entidade (retângulo) para ligar ao Relacionamento.',
      );
      return;
    }

    const entityId = validConnectSource.kind === 'entity' ? validConnectSource.id : id;
    const relationshipId =
      validConnectSource.kind === 'relationship' ? validConnectSource.id : id;

    dispatch((current) =>
      connectEntityToRelationship(current, {
        relationshipId,
        entityId,
        cardinality: { min: '0', max: 'n' },
      }),
    );
    setSelection({ kind: 'relationship', id: relationshipId });
    setConnectSource(null);
    setConnectWarning(null);
  };

  const handleToggleConnectMode = () => {
    setConnectMode((prev) => {
      const next = !prev;
      if (!next) {
        setConnectSource(null);
      }
      setConnectWarning(null);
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
          <DraftTextInput
            className={styles.diagramNameInput}
            aria-label="Nome do diagrama"
            resetKey={`${diagram.id}:${diagram.updatedAt}`}
            value={diagram.name}
            onCommit={(name) => dispatch((current) => renameDiagram(current, name))}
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
          setConnectWarning(null);
        }}
        onNewDiagram={() => {
          resetToEmptyDiagram();
          setConnectMode(false);
          setConnectSource(null);
          setConnectWarning(null);
        }}
      />

      <main className={styles.studioMain}>
        <HeuserCanvas
          diagram={diagram}
          selection={selection}
          viewport={viewport}
          snapEnabled={snapEnabled}
          connectMode={connectMode}
          connectSource={validConnectSource}
          connectWarning={connectWarning}
          onSelect={setSelection}
          onMoveNode={handleMoveNode}
          onPanBy={panBy}
          onZoomAt={zoomAt}
          onConnectClick={handleConnectClick}
        />

        <QuickEditBar
          diagram={diagram}
          selection={selection}
          onSelectNode={setSelection}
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
