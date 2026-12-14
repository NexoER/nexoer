import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  addSpecialization,
  alignNodes,
  autoArrangeAttributes,
  buildDiagramScene,
  connectEntityToRelationship,
  createId,
  disconnectEntityFromRelationship,
  distributeNodes,
  duplicateNodes,
  getAttributesOf,
  getCanvasNotes,
  getEntityById,
  getNextAttributePosition,
  getNextNodePosition,
  getNextUniqueName,
  removeAttribute,
  removeNodes,
  renameDiagram,
  resolveRootAttributeOwner,
  snapPosition,
  translateNodes,
  updateAttribute,
  updateCanvasNote,
  updateConnection,
  updateDiagramNotes,
  updateEntity,
  updateRelationship,
  updateSpecialization,
  validateDiagram,
  type AlignmentAxis,
  type AttributeOwnerKind,
  type ConceptualDiagram,
  type DistributionAxis,
  type ExportSvgTheme,
  type Position,
} from '../core/index.ts';
import { exportDiagramPngFile, exportDiagramSvgFile } from '../app/exportImage.ts';
import {
  downloadDataDictionaryMarkdown,
  downloadDiagramJson,
  readDiagramFromFile,
  validateIncomingFiles,
} from '../app/fileIo.ts';
import { createStarterDiagram } from '../app/sampleDiagram.ts';
import {
  computeFitToScreenViewport,
  selectionExists,
  useAppSession,
  type AutosaveStatus,
  type Selection,
} from '../app/store.ts';
import { HeuserCanvas } from './canvas/HeuserCanvas.tsx';
import { DraftTextInput } from './components/DraftTextInput.tsx';
import { ExamplesModal } from './components/ExamplesModal.tsx';
import { NexoLogo } from './components/NexoLogo.tsx';
import { QuickEditBar } from './panels/QuickEditBar.tsx';
import { Toolbar } from './panels/Toolbar.tsx';
import styles from './App.module.css';

interface ToastState {
  readonly message: string;
  readonly canUndoAction?: boolean;
}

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

function hasDraggedFiles(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false;
  return Array.from(dataTransfer.types).includes('Files');
}

function formatAutosaveLabel(status: AutosaveStatus): string {
  switch (status) {
    case 'saving':
      return 'Salvando...';
    case 'saved':
      return 'Salvo no navegador';
    case 'unavailable':
      return 'Auto-save indisponível';
    case 'paused-conflict':
      return 'Outra aba editou';
    case 'idle':
      return 'Rascunho local';
  }
}

export function App() {
  const {
    diagram,
    getLatestDiagram,
    canUndo,
    canRedo,
    undo,
    redo,
    dispatch,
    selection,
    selectedItems,
    setSelection,
    setSelectedItems,
    toggleSelectionItem,
    selectAll,
    clearSelection,
    viewport,
    setViewport,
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
    autosaveStatus,
    storageWarning,
    dismissStorageWarning,
    externalConflict,
    acceptExternalConflict,
    keepCurrentTabVersion,
  } = useAppSession();

  const [connectMode, setConnectMode] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [connectSource, setConnectSource] = useState<Selection | null>(null);
  const [connectWarning, setConnectWarning] = useState<string | null>(null);

  const [openMenu, setOpenMenu] = useState<'file' | 'export' | null>(null);
  const [isExamplesOpen, setIsExamplesOpen] = useState(false);
  const [isInspectorCollapsed, setIsInspectorCollapsed] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const fileMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const exportMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const exportMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastPausedRef = useRef(false);
  const dragDepthRef = useRef(0);
  const loadRequestIdRef = useRef(0);
  const isExportingRef = useRef(false);
  const pendingMenuFocusRef = useRef<'first' | 'last' | null>(null);
  const fitRafRef = useRef<number | null>(null);
  const selectedItemsRef = useRef(selectedItems);
  selectedItemsRef.current = selectedItems;

  const isDark = theme === 'dark';
  const issueCount = useMemo(() => validateDiagram(diagram).length, [diagram]);
  const isDiagramEmpty =
    diagram.entities.length === 0 &&
    diagram.relationships.length === 0 &&
    diagram.attributes.length === 0 &&
    diagram.specializations.length === 0 &&
    getCanvasNotes(diagram).length === 0;
  const validConnectSource = selectionExists(diagram, connectSource) ? connectSource : null;

  useEffect(() => {
    if (connectSource !== null && validConnectSource === null) {
      setConnectSource(null);
    }
  }, [connectSource, validConnectSource]);

  useEffect(() => {
    if (isDiagramEmpty && openMenu === 'export') {
      setOpenMenu(null);
    }
  }, [isDiagramEmpty, openMenu]);

  useEffect(() => {
    if (!openMenu) return;
    const container =
      openMenu === 'file' ? fileMenuContainerRef.current : exportMenuContainerRef.current;
    const items = container
      ? Array.from(
          container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
        )
      : [];
    const target = pendingMenuFocusRef.current === 'last' ? items[items.length - 1] : items[0];
    pendingMenuFocusRef.current = null;
    target?.focus();
  }, [openMenu]);

  const scheduleToastDismiss = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      if (!toastPausedRef.current) {
        setToast(null);
      }
      toastTimerRef.current = null;
    }, 5500);
  }, []);

  const showToast = useCallback(
    (message: string, canUndoAction = false) => {
      toastPausedRef.current = false;
      setToast({ message, canUndoAction });
      scheduleToastDismiss();
    },
    [scheduleToastDismiss],
  );

  const pauseToastTimer = useCallback(() => {
    toastPausedRef.current = true;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const resumeToastTimer = useCallback(() => {
    toastPausedRef.current = false;
    scheduleToastDismiss();
  }, [scheduleToastDismiss]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (fitRafRef.current !== null) {
        window.cancelAnimationFrame(fitRafRef.current);
      }
    };
  }, []);

  const commitActiveInputIfNeeded = useCallback(() => {
    if (document.activeElement instanceof HTMLElement && isEditableElement(document.activeElement)) {
      document.activeElement.blur();
    }
  }, []);

  const resetConnectState = useCallback(() => {
    setConnectMode(false);
    setConnectSource(null);
    setConnectWarning(null);
  }, []);

  const fitDiagramToScreen = useCallback(
    (targetDiagram?: ConceptualDiagram) => {
      const container = canvasWrapperRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const currentDiagram = targetDiagram ?? getLatestDiagram();
      const { bounds } = buildDiagramScene(currentDiagram);
      setViewport(computeFitToScreenViewport(bounds, rect.width, rect.height));
    },
    [getLatestDiagram, setViewport],
  );

  const applyLoadedDiagram = useCallback(
    (next: ConceptualDiagram, feedbackMessage: string) => {
      const expectedRequestId = loadRequestIdRef.current;
      loadDiagram(next);
      resetConnectState();
      setOpenMenu(null);
      setFileError(null);
      showToast(feedbackMessage, true);
      if (fitRafRef.current !== null) {
        window.cancelAnimationFrame(fitRafRef.current);
      }
      fitRafRef.current = window.requestAnimationFrame(() => {
        fitRafRef.current = null;
        if (loadRequestIdRef.current !== expectedRequestId) return;
        fitDiagramToScreen(next);
      });
    },
    [fitDiagramToScreen, loadDiagram, resetConnectState, showToast],
  );

  const handleSaveFile = useCallback(() => {
    commitActiveInputIfNeeded();
    setOpenMenu(null);
    try {
      const latest = getLatestDiagram();
      const filename = downloadDiagramJson(latest);
      setFileError(null);
      showToast(`Arquivo salvo: ${filename}`);
    } catch (error) {
      setFileError(
        error instanceof Error
          ? error.message
          : 'Não foi possível baixar o arquivo .nexoer.json neste navegador.',
      );
    }
  }, [commitActiveInputIfNeeded, getLatestDiagram, showToast]);

  const handleExportSvg = useCallback(
    (exportTheme: ExportSvgTheme) => {
      commitActiveInputIfNeeded();
      setOpenMenu(null);
      exportMenuButtonRef.current?.focus();
      try {
        const latest = getLatestDiagram();
        const filename = exportDiagramSvgFile(latest, exportTheme);
        setFileError(null);
        showToast(`SVG exportado: ${filename}`);
      } catch (error) {
        setFileError(
          error instanceof Error
            ? error.message
            : 'Não foi possível exportar o arquivo SVG neste navegador.',
        );
      }
    },
    [commitActiveInputIfNeeded, getLatestDiagram, showToast],
  );

  const handleExportDataDictionary = useCallback(() => {
    commitActiveInputIfNeeded();
    setOpenMenu(null);
    exportMenuButtonRef.current?.focus();
    try {
      const latest = getLatestDiagram();
      const filename = downloadDataDictionaryMarkdown(latest);
      setFileError(null);
      showToast(`Dicionário exportado: ${filename}`);
    } catch (error) {
      setFileError(
        error instanceof Error
          ? error.message
          : 'Não foi possível exportar o Dicionário de Dados neste navegador.',
      );
    }
  }, [commitActiveInputIfNeeded, getLatestDiagram, showToast]);

  const handleExportPng = useCallback(
    async (exportTheme: ExportSvgTheme) => {
      if (isExportingRef.current) return;
      isExportingRef.current = true;
      commitActiveInputIfNeeded();
      const latest = getLatestDiagram();
      setOpenMenu(null);
      exportMenuButtonRef.current?.focus();
      setFileError(null);
      setIsExporting(true);
      try {
        const filename = await exportDiagramPngFile(latest, exportTheme);
        showToast(`PNG exportado: ${filename}`);
      } catch (error) {
        setFileError(
          error instanceof Error
            ? error.message
            : 'Não foi possível exportar a imagem PNG neste navegador.',
        );
      } finally {
        isExportingRef.current = false;
        setIsExporting(false);
      }
    },
    [commitActiveInputIfNeeded, getLatestDiagram, showToast],
  );

  const handleTriggerOpenFile = useCallback(() => {
    commitActiveInputIfNeeded();
    setOpenMenu(null);
    fileInputRef.current?.click();
  }, [commitActiveInputIfNeeded]);

  const handleOpenFileList = useCallback(
    async (files: readonly File[]) => {
      const requestId = ++loadRequestIdRef.current;
      const precheckError = validateIncomingFiles(files);
      if (precheckError) {
        setFileError(precheckError);
        return;
      }

      const result = await readDiagramFromFile(files[0]!);
      if (requestId !== loadRequestIdRef.current) {
        return;
      }
      if (!result.ok) {
        setFileError(result.error);
        return;
      }

      applyLoadedDiagram(
        result.diagram,
        `Diagrama "${result.diagram.name}" aberto. Pressione Ctrl+Z para desfazer.`,
      );
    },
    [applyLoadedDiagram],
  );

  const handleFileInputChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files ? Array.from(event.target.files) : [];
      try {
        if (files.length > 0) {
          await handleOpenFileList(files);
        }
      } finally {
        event.target.value = '';
      }
    },
    [handleOpenFileList],
  );

  const handleNewDiagram = useCallback(() => {
    loadRequestIdRef.current += 1;
    commitActiveInputIfNeeded();
    resetToEmptyDiagram();
    resetConnectState();
    setOpenMenu(null);
    fileMenuButtonRef.current?.focus();
    setFileError(null);
    showToast('Novo diagrama criado. Pressione Ctrl+Z para voltar ao anterior.', true);
  }, [commitActiveInputIfNeeded, resetConnectState, resetToEmptyDiagram, showToast]);

  const handleLoadExample = useCallback(() => {
    loadRequestIdRef.current += 1;
    commitActiveInputIfNeeded();
    applyLoadedDiagram(
      createStarterDiagram(),
      'Exemplo "Loja Online" carregado. Pressione Ctrl+Z para desfazer.',
    );
    fileMenuButtonRef.current?.focus();
  }, [applyLoadedDiagram, commitActiveInputIfNeeded]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedItems.length === 0) return;
    dispatch((current) => removeNodes(current, selectedItems));
    clearSelection();
  }, [clearSelection, dispatch, selectedItems]);

  const handleDuplicateSelected = useCallback(() => {
    const currentSelection = selectedItemsRef.current;
    if (currentSelection.length === 0) return;
    const result = duplicateNodes(getLatestDiagram(), currentSelection);
    if (result.createdRefs.length === 0) return;
    dispatch(() => result.diagram);
    selectedItemsRef.current = result.createdRefs;
    setSelectedItems(result.createdRefs);
  }, [dispatch, getLatestDiagram, setSelectedItems]);

  const handleEditNode = useCallback(
    (target: Selection) => {
      setSelection(target);
      setIsInspectorCollapsed(false);
      window.requestAnimationFrame(() => {
        const editor = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          '#nexoer-inspector-panel [data-primary-editor="true"]',
        );
        if (!editor) return;
        editor.focus();
        if (editor instanceof HTMLTextAreaElement || editor.type === 'text') {
          editor.select();
        }
      });
    },
    [setSelection],
  );

  const handleCloseExamplesModal = useCallback(() => {
    setIsExamplesOpen(false);
    window.requestAnimationFrame(() => {
      fileMenuButtonRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!openMenu) return;

    const handlePointerDownOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      const inFile = fileMenuContainerRef.current?.contains(event.target) ?? false;
      const inExport = exportMenuContainerRef.current?.contains(event.target) ?? false;
      if (!inFile && !inExport) {
        setOpenMenu(null);
      }
    };

    document.addEventListener('pointerdown', handlePointerDownOutside, true);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside, true);
  }, [openMenu]);

  useEffect(() => {
    const resetDragState = () => {
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
    };

    window.addEventListener('blur', resetDragState);
    window.addEventListener('dragend', resetDragState);
    return () => {
      window.removeEventListener('blur', resetDragState);
      window.removeEventListener('dragend', resetDragState);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isExamplesOpen) return;

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && !event.altKey && key === 's') {
        event.preventDefault();
        handleSaveFile();
        return;
      }

      if (mod && !event.altKey && key === 'o') {
        event.preventDefault();
        handleTriggerOpenFile();
        return;
      }

      if (event.key === 'Escape' && openMenu !== null) {
        event.preventDefault();
        const menuToFocus = openMenu;
        setOpenMenu(null);
        if (menuToFocus === 'file') fileMenuButtonRef.current?.focus();
        else exportMenuButtonRef.current?.focus();
        return;
      }

      if (isEditableElement(event.target)) return;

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

      if (mod && !event.altKey && key === 'a') {
        event.preventDefault();
        selectAll();
        return;
      }

      if (mod && !event.altKey && key === 'd') {
        event.preventDefault();
        handleDuplicateSelected();
        return;
      }

      if (mod && !event.altKey && !event.shiftKey && (key === '0' || event.code === 'Digit0')) {
        event.preventDefault();
        fitDiagramToScreen();
        return;
      }

      if (
        event.key === 'Delete' ||
        (event.key === 'Backspace' && canBackspaceDeleteTarget(event.target))
      ) {
        if (selectedItems.length > 0) {
          event.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (event.key === 'Escape') {
        resetConnectState();
        setPanMode(false);
        clearSelection();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    clearSelection,
    fitDiagramToScreen,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleSaveFile,
    handleTriggerOpenFile,
    isExamplesOpen,
    openMenu,
    redo,
    resetConnectState,
    selectAll,
    selectedItems.length,
    undo,
  ]);

  const handleMenuTriggerKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    menu: 'file' | 'export',
  ) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      pendingMenuFocusRef.current = 'first';
      setOpenMenu(menu);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      pendingMenuFocusRef.current = 'last';
      setOpenMenu(menu);
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') {
      setOpenMenu(null);
      return;
    }

    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
    );
    if (items.length === 0) return;

    const currentIndex = items.findIndex((item) => item === document.activeElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    if (isExamplesOpen) return;
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    if (isExamplesOpen) {
      event.dataTransfer.dropEffect = 'none';
      return;
    }
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (dragDepthRef.current === 0) return;
    event.preventDefault();
    if (event.relatedTarget === null) {
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      return;
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);
    if (isExamplesOpen) return;
    commitActiveInputIfNeeded();
    const files = Array.from(event.dataTransfer.files);
    void handleOpenFileList(files);
  };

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
    resetConnectState();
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
    resetConnectState();
  };

  const handleAddAttributeForOwner = useCallback(
    (ownerKind: AttributeOwnerKind, ownerId: string, customName?: string) => {
      const id = createId('attr');
      dispatch((current) => {
        const pos = getNextAttributePosition(current, ownerKind, ownerId);
        if (!pos) return current;
        const ownerAttrs = getAttributesOf(current, ownerId, ownerKind);
        const trimmed = customName?.trim() ?? '';
        const name =
          trimmed.length > 0
            ? trimmed
            : getNextUniqueName(
                ownerKind === 'attribute' ? 'sub' : 'attr',
                ownerAttrs.map((a) => a.name),
              );
        return addAttribute(current, {
          id,
          ownerId,
          ownerKind,
          name,
          position: pos,
        });
      });
    },
    [dispatch],
  );

  const handleAddAttribute = () => {
    if (!selection || selection.kind === 'specialization' || selection.kind === 'note') return;
    const rootOwner = resolveRootAttributeOwner(getLatestDiagram(), selection.kind, selection.id);
    if (!rootOwner) return;
    handleAddAttributeForOwner(rootOwner.kind, rootOwner.id);
    // Mantém o foco na Entidade/Relacionamento raiz para que cliques seguidos criem atributos irmãos
    if (selection.kind !== rootOwner.kind || selection.id !== rootOwner.id) {
      setSelection({ kind: rootOwner.kind, id: rootOwner.id });
    }
  };

  const handleRemoveAttribute = useCallback(
    (attributeId: string) => {
      dispatch((current) => removeAttribute(current, attributeId));
    },
    [dispatch],
  );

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

  const handleAddNote = () => {
    const id = createId('note');
    const existingPositions = [
      ...diagram.entities.map((e) => e.position),
      ...diagram.relationships.map((r) => r.position),
      ...getCanvasNotes(diagram).map((n) => n.position),
    ];
    const origin = getViewportSpawnOrigin();
    const pos = getNextNodePosition(existingPositions, { x: origin.x + 120, y: origin.y - 60 });
    dispatch((current) =>
      addCanvasNote(current, {
        id,
        text: 'Nova anotação do diagrama',
        position: pos,
      }),
    );
    setSelection({ kind: 'note', id });
    resetConnectState();
    setPanMode(false);
  };

  const handleAlignSelected = (axis: AlignmentAxis) => {
    dispatch((current) => alignNodes(current, selectedItems, axis));
  };

  const handleDistributeSelected = (axis: DistributionAxis) => {
    dispatch((current) => distributeNodes(current, selectedItems, axis));
  };

  const handleAutoArrangeAttributes = (ownerKind: 'entity' | 'relationship', ownerId: string) => {
    dispatch((current) => autoArrangeAttributes(current, ownerKind, ownerId));
  };

  const handleTranslateNodes = (targets: readonly Selection[], dx: number, dy: number) => {
    dispatch((current) => translateNodes(current, targets, dx, dy));
  };

  const handleConnectClick = (
    kind: 'entity' | 'relationship',
    id: string,
    keepActive = false,
  ) => {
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
      if (keepActive) {
        setConnectSource(null);
        setConnectWarning(null);
      } else {
        resetConnectState();
      }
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
    if (keepActive) {
      setConnectSource(null);
      setConnectWarning(null);
    } else {
      resetConnectState();
    }
  };

  const handleToggleConnectMode = () => {
    const next = !connectMode;
    setConnectMode(next);
    if (next) {
      setPanMode(false);
    } else {
      setConnectSource(null);
    }
    setConnectWarning(null);
  };

  const handleTogglePanMode = () => {
    const next = !panMode;
    setPanMode(next);
    if (next) {
      resetConnectState();
    }
  };

  return (
    <div
      className={styles.shell}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".nexoer.json,.json,application/json"
        hidden
        onChange={(event) => {
          void handleFileInputChange(event);
        }}
      />

      <header className={styles.topbar}>
        <div className={styles.brand}>
          <NexoLogo className={styles.logo} />
          <h1 className={styles.title}>NexoER</h1>
          <span className={styles.badge}>v0.6.0</span>
          <DraftTextInput
            className={styles.diagramNameInput}
            aria-label="Nome do diagrama"
            resetKey={`${diagram.id}:${diagram.updatedAt}`}
            value={diagram.name}
            onCommit={(name) => dispatch((current) => renameDiagram(current, name))}
          />
        </div>

        <div className={styles.actions}>
          <span
            className={`${styles.autosaveStatus} ${
              autosaveStatus === 'unavailable' || autosaveStatus === 'paused-conflict'
                ? styles.autosaveWarn
                : ''
            }`}
            aria-live="polite"
          >
            {formatAutosaveLabel(autosaveStatus)}
          </span>

          <div
            className={styles.menuContainer}
            ref={fileMenuContainerRef}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setOpenMenu((prev) => (prev === 'file' ? null : prev));
              }
            }}
          >
            <button
              ref={fileMenuButtonRef}
              type="button"
              className={styles.topbarButton}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'file'}
              onKeyDown={(event) => handleMenuTriggerKeyDown(event, 'file')}
              onClick={() => {
                pendingMenuFocusRef.current = 'first';
                setOpenMenu((prev) => (prev === 'file' ? null : 'file'));
              }}
            >
              <span>Arquivo</span>
              <span aria-hidden="true">▾</span>
            </button>

            {openMenu === 'file' && (
              <div
                className={`${styles.dropdownMenu} ${styles.dropdownMenuStart}`}
                role="menu"
                aria-label="Menu de arquivo"
                onKeyDown={handleMenuKeyDown}
              >
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={handleNewDiagram}
                >
                  <span>Novo diagrama</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={handleTriggerOpenFile}
                >
                  <span>Abrir arquivo...</span>
                  <span className={styles.menuShortcut}>Ctrl+O</span>
                </button>
                <div className={styles.menuDivider} role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    setIsExamplesOpen(true);
                  }}
                >
                  <span>Exemplos didáticos (Brasil)...</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={handleLoadExample}
                >
                  <span>Exemplo rápido (Loja Online)</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`${styles.topbarButton} ${styles.topbarButtonPrimary}`}
            onClick={handleSaveFile}
            title="Baixar arquivo .nexoer.json (Ctrl+S)"
          >
            Salvar
          </button>

          <div
            className={styles.menuContainer}
            ref={exportMenuContainerRef}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setOpenMenu((prev) => (prev === 'export' ? null : prev));
              }
            }}
          >
            <button
              ref={exportMenuButtonRef}
              type="button"
              className={styles.topbarButton}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'export'}
              disabled={isDiagramEmpty || isExporting}
              title={
                isDiagramEmpty
                  ? 'Adicione elementos ao diagrama antes de exportar'
                  : 'Exportar imagem PNG 2x, SVG vetorial ou Dicionário de Dados (.md)'
              }
              onKeyDown={(event) => handleMenuTriggerKeyDown(event, 'export')}
              onClick={() => {
                pendingMenuFocusRef.current = 'first';
                setOpenMenu((prev) => (prev === 'export' ? null : 'export'));
              }}
            >
              <span>{isExporting ? 'Exportando...' : 'Exportar'}</span>
              <span aria-hidden="true">▾</span>
            </button>

            {openMenu === 'export' && (
              <div
                className={styles.dropdownMenu}
                role="menu"
                aria-label="Menu de exportação"
                onKeyDown={handleMenuKeyDown}
              >
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  disabled={isExporting}
                  onClick={() => {
                    void handleExportPng('light');
                  }}
                >
                  <span>PNG — Colorido Claro (2x)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  disabled={isExporting}
                  onClick={() => {
                    void handleExportPng('bw');
                  }}
                >
                  <span>PNG — Preto e Branco (ABNT / Prova)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  disabled={isExporting}
                  onClick={() => {
                    void handleExportPng('dark');
                  }}
                >
                  <span>PNG — Tema Escuro (2x)</span>
                </button>
                <div className={styles.menuDivider} role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => handleExportSvg('light')}
                >
                  <span>SVG — Vetorial Colorido</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => handleExportSvg('bw')}
                >
                  <span>SVG — Vetorial Preto e Branco</span>
                </button>
                <div className={styles.menuDivider} role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={handleExportDataDictionary}
                >
                  <span>Dicionário de Dados — Markdown (.md)</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`${styles.topbarButton} ${!isInspectorCollapsed ? styles.topbarButtonActive : ''}`}
            onClick={() => setIsInspectorCollapsed((prev) => !prev)}
            aria-expanded={!isInspectorCollapsed}
            aria-controls="nexoer-inspector-panel"
            aria-label={
              isInspectorCollapsed && issueCount > 0
                ? `Painel (${issueCount} aviso${issueCount > 1 ? 's' : ''} de validação)`
                : undefined
            }
            title={
              isInspectorCollapsed
                ? 'Mostrar painel lateral de propriedades e validação'
                : 'Recolher painel lateral para ampliar o canvas (modo projetor)'
            }
          >
            <span>Painel</span>
            {isInspectorCollapsed && issueCount > 0 && (
              <span className={styles.issuePill} aria-hidden="true">
                {issueCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className={styles.topbarButton}
            onClick={toggleTheme}
            aria-pressed={isDark}
            aria-label="Tema escuro"
            title={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
          >
            <span aria-hidden="true">{isDark ? '☀' : '☾'}</span>
            <span>{isDark ? 'Claro' : 'Escuro'}</span>
          </button>
        </div>
      </header>

      {externalConflict && (
        <div className={`${styles.banner} ${styles.bannerWarning}`} role="alert">
          <span>
            Este diagrama foi alterado em outra aba do navegador. O auto-save desta aba foi pausado
            para evitar sobrescrever o trabalho.
          </span>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={styles.bannerButton}
              onClick={() => {
                loadRequestIdRef.current += 1;
                acceptExternalConflict();
                resetConnectState();
                showToast('Versão da outra aba carregada. Pressione Ctrl+Z para desfazer.', true);
              }}
            >
              Carregar outra aba
            </button>
            <button
              type="button"
              className={styles.bannerButton}
              onClick={() => {
                const persisted = keepCurrentTabVersion();
                showToast(
                  persisted
                    ? 'Versão desta aba mantida e salva no navegador.'
                    : 'Versão desta aba mantida (armazenamento indisponível — use Salvar).',
                );
              }}
            >
              Manter esta aba
            </button>
          </div>
        </div>
      )}

      {(storageWarning || fileError) && (
        <div
          className={`${styles.banner} ${fileError ? styles.bannerError : styles.bannerWarning}`}
          role="alert"
        >
          <span>{fileError ?? storageWarning}</span>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={styles.bannerButton}
              onClick={() => {
                if (fileError) setFileError(null);
                else dismissStorageWarning();
              }}
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      <Toolbar
        selection={selection}
        selectedCount={selectedItems.length}
        connectMode={connectMode}
        panMode={panMode}
        canUndo={canUndo}
        canRedo={canRedo}
        snapEnabled={snapEnabled}
        zoom={viewport.zoom}
        onAddEntity={handleAddEntity}
        onAddRelationship={handleAddRelationship}
        onAddAttribute={handleAddAttribute}
        onAddSpecialization={handleAddSpecialization}
        onAddNote={handleAddNote}
        onToggleConnectMode={handleToggleConnectMode}
        onTogglePanMode={handleTogglePanMode}
        onUndo={undo}
        onRedo={redo}
        onDeleteSelected={handleDeleteSelected}
        onToggleSnap={toggleSnap}
        onZoomOut={() => zoomBy(-0.1)}
        onZoomIn={() => zoomBy(0.1)}
        onFitToScreen={() => fitDiagramToScreen()}
        onResetView={resetViewport}
      />

      <main className={styles.studioMain}>
        <HeuserCanvas
          diagram={diagram}
          selectedItems={selectedItems}
          viewport={viewport}
          snapEnabled={snapEnabled}
          panMode={panMode}
          connectMode={connectMode}
          connectSource={validConnectSource}
          connectWarning={connectWarning}
          containerRef={canvasWrapperRef}
          onSelect={setSelection}
          onSelectMany={setSelectedItems}
          onToggleSelect={toggleSelectionItem}
          onEditNode={handleEditNode}
          onTranslateNodes={handleTranslateNodes}
          onPanBy={panBy}
          onZoomAt={zoomAt}
          onConnectClick={handleConnectClick}
          onCancelConnect={resetConnectState}
        />

        <QuickEditBar
          diagram={diagram}
          hidden={isInspectorCollapsed}
          selection={selection}
          selectedItems={selectedItems}
          onSelectNode={setSelection}
          onClearSelection={clearSelection}
          onDuplicateSelected={handleDuplicateSelected}
          onDeleteSelected={handleDeleteSelected}
          onAlignSelected={handleAlignSelected}
          onDistributeSelected={handleDistributeSelected}
          onAutoArrangeAttributes={handleAutoArrangeAttributes}
          onAddAttribute={handleAddAttributeForOwner}
          onRemoveAttribute={handleRemoveAttribute}
          onUpdateDiagramNotes={(notes) =>
            dispatch((current) => updateDiagramNotes(current, notes))
          }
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
          onUpdateCanvasNote={(noteId, patch) =>
            dispatch((current) => updateCanvasNote(current, noteId, patch))
          }
        />
      </main>

      <div className={styles.toastRegion} role="status" aria-live="polite" aria-atomic="true">
        {toast && (
          <div
            className={styles.toast}
            onMouseEnter={pauseToastTimer}
            onMouseLeave={resumeToastTimer}
            onFocus={pauseToastTimer}
            onBlur={resumeToastTimer}
          >
            <span>{toast.message}</span>
            {toast.canUndoAction && canUndo && (
              <button
                type="button"
                className={styles.toastAction}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  undo();
                  setToast(null);
                }}
              >
                Desfazer
              </button>
            )}
            <button
              type="button"
              className={styles.toastClose}
              aria-label="Fechar aviso"
              onClick={() => setToast(null)}
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {isDraggingFile && (
        <div className={styles.dropOverlay} aria-hidden="true">
          <div className={styles.dropCard}>Solte o arquivo .nexoer.json para abrir</div>
        </div>
      )}

      <ExamplesModal
        open={isExamplesOpen}
        onClose={handleCloseExamplesModal}
        onSelectExample={(nextDiagram, title) => {
          loadRequestIdRef.current += 1;
          commitActiveInputIfNeeded();
          applyLoadedDiagram(
            nextDiagram,
            `Exemplo "${title}" carregado. Pressione Ctrl+Z para desfazer.`,
          );
        }}
      />
    </div>
  );
}
