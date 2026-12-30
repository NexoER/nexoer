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
  MAX_NAME_LENGTH,
  addAttribute,
  addCanvasNote,
  addEntity,
  addRelationship,
  addSpecialization,
  alignNodes,
  autoArrangeAllAttributes,
  autoArrangeAttributes,
  buildDiagramScene,
  canEmbedReferenceDiagram,
  clearExercise,
  clearExerciseReferenceDiagram,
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
  setExercise,
  setExerciseReferenceDiagram,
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
import { createSampleExerciseDiagram } from '../app/sampleExercise.ts';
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
import { ExerciseBanner } from './components/ExerciseBanner.tsx';
import { ExerciseModal, type ExerciseModalTab } from './components/ExerciseModal.tsx';
import { HelpModal } from './components/HelpModal.tsx';
import { NexoLogo } from './components/NexoLogo.tsx';
import { TabBar } from './components/TabBar.tsx';
import { QuickEditBar } from './panels/QuickEditBar.tsx';
import { Toolbar } from './panels/Toolbar.tsx';
import styles from './App.module.css';

interface ToastState {
  readonly message: string;
  readonly undoKind?: 'diagram' | 'restore-tab';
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
      return 'Salvamento automático indisponível';
    case 'paused-conflict':
      return 'Outra janela editou';
    case 'idle':
      return 'Rascunho local';
  }
}

export function App() {
  const {
    tabs,
    activeTabId,
    maxTabs,
    selectTab,
    createNewTab,
    openDiagramInTab,
    closeTab,
    restoreLastClosedTab,
    canRestoreClosedTab,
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
    zoomAt,
    resetViewport,
    snapEnabled,
    toggleSnap,
    theme,
    toggleTheme,
    notation,
    setNotation,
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
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isExerciseOpen, setIsExerciseOpen] = useState(false);
  const [exerciseModalTab, setExerciseModalTab] = useState<ExerciseModalTab>('setup');
  const [exerciseBannerExpandedByTab, setExerciseBannerExpandedByTab] = useState<
    Record<string, boolean>
  >({});
  const [isInspectorCollapsed, setIsInspectorCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 920,
  );
  const [notationArrangeBanner, setNotationArrangeBanner] = useState<'heuser' | 'chen' | null>(
    null,
  );
  const [isExporting, setIsExporting] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const fileMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const exportMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const exportMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const helpButtonRef = useRef<HTMLButtonElement | null>(null);
  const exerciseButtonRef = useRef<HTMLButtonElement | null>(null);
  const lastExerciseOpenerRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastPausedRef = useRef(false);
  const dragDepthRef = useRef(0);
  const loadRequestIdRef = useRef(0);
  const isExportingRef = useRef(false);
  const pendingMenuFocusRef = useRef<'first' | 'last' | null>(null);
  const fitRafRef = useRef<number | null>(null);
  const fittedTabIdsRef = useRef<Set<string>>(new Set());
  const selectedItemsRef = useRef(selectedItems);
  selectedItemsRef.current = selectedItems;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const currentThemeLabel =
    theme === 'light' ? 'Claro' : theme === 'dark' ? 'Escuro' : 'P&B Acadêmico';
  const nextThemeLabel = theme === 'light' ? 'Escuro' : theme === 'dark' ? 'P&B' : 'Claro';
  const nextThemeFullLabel =
    theme === 'light' ? 'tema escuro' : theme === 'dark' ? 'tema P&B acadêmico' : 'tema claro';
  const nextThemeIcon = theme === 'light' ? '☾' : theme === 'dark' ? '◐' : '☀';
  const isModalOpen = isExamplesOpen || isHelpOpen || isExerciseOpen;
  const defaultBannerExpanded =
    typeof window === 'undefined' || (window.innerWidth > 680 && window.innerHeight > 720);
  const isExerciseBannerExpanded =
    exerciseBannerExpandedByTab[activeTabId] ?? defaultBannerExpanded;
  const otherTabs = useMemo(
    () => tabs.filter((tab) => tab.id !== activeTabId),
    [tabs, activeTabId],
  );

  const openExerciseModal = useCallback((tab: ExerciseModalTab) => {
    lastExerciseOpenerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpenMenu(null);
    setExerciseModalTab(tab);
    setIsExerciseOpen(true);
  }, []);

  const closeExerciseModal = useCallback((restoreFocus = true) => {
    setIsExerciseOpen(false);
    if (!restoreFocus) return;
    window.requestAnimationFrame(() => {
      const opener = lastExerciseOpenerRef.current;
      if (opener && opener.isConnected) {
        opener.focus();
      } else {
        exerciseButtonRef.current?.focus();
      }
    });
  }, []);
  const issueCount = useMemo(() => validateDiagram(diagram).length, [diagram]);
  const isDiagramEmpty =
    diagram.entities.length === 0 &&
    diagram.relationships.length === 0 &&
    diagram.attributes.length === 0 &&
    diagram.specializations.length === 0 &&
    getCanvasNotes(diagram).length === 0;
  const validConnectSource = selectionExists(diagram, connectSource) ? connectSource : null;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 920px)');
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsInspectorCollapsed(true);
      }
    };
    media.addEventListener('change', handleViewportChange);
    return () => media.removeEventListener('change', handleViewportChange);
  }, []);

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
    (message: string, undoAction: boolean | 'diagram' | 'restore-tab' = false) => {
      toastPausedRef.current = false;
      const undoKind =
        undoAction === true ? 'diagram' : undoAction === false ? undefined : undoAction;
      setToast({ message, undoKind });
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
    (targetDiagram?: ConceptualDiagram, targetNotation = notation) => {
      const container = canvasWrapperRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const currentDiagram = targetDiagram ?? getLatestDiagram();
      const { bounds } = buildDiagramScene(currentDiagram, undefined, undefined, targetNotation);
      setViewport(computeFitToScreenViewport(bounds, rect.width, rect.height));
    },
    [getLatestDiagram, notation, setViewport],
  );

  useEffect(() => {
    if (diagram.attributes.length === 0 && notationArrangeBanner !== null) {
      setNotationArrangeBanner(null);
    }
  }, [diagram.attributes.length, notationArrangeBanner]);

  // Enquadra cada aba na primeira visita (evita resetar zoom ao trocar notação ou revisitar a aba)
  useEffect(() => {
    if (fittedTabIdsRef.current.has(activeTabId)) return;
    fittedTabIdsRef.current.add(activeTabId);
    const rafId = window.requestAnimationFrame(() => {
      fitDiagramToScreen();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [activeTabId, fitDiagramToScreen]);

  const handleZoomStep = useCallback(
    (delta: number) => {
      const rect = canvasWrapperRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        zoomAt(delta, rect.width / 2, rect.height / 2);
      } else {
        zoomAt(delta, 400, 300);
      }
    },
    [zoomAt],
  );

  const handleResetView = useCallback(() => {
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    const { bounds } = buildDiagramScene(getLatestDiagram(), undefined, undefined, notation);
    if (!rect || rect.width <= 0 || rect.height <= 0 || bounds.isEmpty) {
      resetViewport();
      return;
    }
    const centerWorldX = bounds.minX + bounds.width / 2;
    const centerWorldY = bounds.minY + bounds.height / 2;
    setViewport({
      panX: Math.round(rect.width / 2 - centerWorldX),
      panY: Math.round(rect.height / 2 - centerWorldY),
      zoom: 1,
    });
  }, [getLatestDiagram, notation, resetViewport, setViewport]);

  const handleSelectAndRevealNode = useCallback(
    (target: Selection) => {
      setSelection(target);
      const rect = canvasWrapperRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const current = getLatestDiagram();
      let pos: Position | undefined;
      if (target.kind === 'entity') {
        pos = current.entities.find((e) => e.id === target.id)?.position;
      } else if (target.kind === 'relationship') {
        pos = current.relationships.find((r) => r.id === target.id)?.position;
      } else if (target.kind === 'attribute') {
        pos = current.attributes.find((a) => a.id === target.id)?.position;
      } else if (target.kind === 'specialization') {
        pos = current.specializations.find((s) => s.id === target.id)?.position;
      } else if (target.kind === 'note') {
        pos = getCanvasNotes(current).find((n) => n.id === target.id)?.position;
      }
      if (!pos) return;
      setViewport((prev) => {
        const screenX = prev.panX + pos.x * prev.zoom;
        const screenY = prev.panY + pos.y * prev.zoom;
        const margin = 48;
        if (
          screenX >= margin &&
          screenX <= rect.width - margin &&
          screenY >= margin &&
          screenY <= rect.height - margin
        ) {
          return prev;
        }
        return {
          ...prev,
          panX: Math.round(rect.width / 2 - pos.x * prev.zoom),
          panY: Math.round(rect.height / 2 - pos.y * prev.zoom),
        };
      });
    },
    [getLatestDiagram, setSelection, setViewport],
  );

  const clearTransientUiOnTabChange = useCallback(() => {
    loadRequestIdRef.current += 1;
    if (fitRafRef.current !== null) {
      window.cancelAnimationFrame(fitRafRef.current);
      fitRafRef.current = null;
    }
    resetConnectState();
    setNotationArrangeBanner(null);
    setOpenMenu(null);
    setInlineEditRequest(null);
  }, [resetConnectState]);

  const handleSelectTab = useCallback(
    (tabId: string) => {
      if (tabId === activeTabId) return;
      commitActiveInputIfNeeded();
      clearTransientUiOnTabChange();
      setFileError(null);
      setImportNotice(null);
      selectTab(tabId);
    },
    [activeTabId, clearTransientUiOnTabChange, commitActiveInputIfNeeded, selectTab],
  );

  const handleCreateNewTab = useCallback(() => {
    commitActiveInputIfNeeded();
    const result = createNewTab('conceptual');
    if (!result.ok) {
      setOpenMenu(null);
      setFileError(
        `Limite de ${maxTabs} abas abertas atingido. Feche uma aba para criar um novo diagrama.`,
      );
      return;
    }
    clearTransientUiOnTabChange();
    setFileError(null);
    setImportNotice(null);
    showToast('Nova aba criada.');
  }, [clearTransientUiOnTabChange, commitActiveInputIfNeeded, createNewTab, maxTabs, showToast]);

  const handleCloseTab = useCallback(
    (tabId: string) => {
      commitActiveInputIfNeeded();
      const outcome = closeTab(tabId);
      if (!outcome) return;
      clearTransientUiOnTabChange();
      setFileError(null);
      setImportNotice(null);
      showToast(`Aba "${outcome.closedName}" fechada.`, 'restore-tab');
    },
    [clearTransientUiOnTabChange, closeTab, commitActiveInputIfNeeded, showToast],
  );

  const applyLoadedDiagram = useCallback(
    (
      next: ConceptualDiagram,
      feedbackMessage: string | ((reusedActiveTab: boolean) => string),
      notice: string | null = null,
    ) => {
      const opened = openDiagramInTab(next, { notation });
      if (!opened.ok) {
        setOpenMenu(null);
        setImportNotice(null);
        setFileError(
          `Limite de ${maxTabs} abas abertas atingido. Feche uma aba para abrir "${next.name}".`,
        );
        return;
      }

      fittedTabIdsRef.current.add(opened.tabId);
      const expectedRequestId = loadRequestIdRef.current;
      resetConnectState();
      setNotationArrangeBanner(null);
      setOpenMenu(null);
      setInlineEditRequest(null);
      setFileError(null);
      setImportNotice(notice);
      showToast(
        typeof feedbackMessage === 'function'
          ? feedbackMessage(opened.reusedActiveTab)
          : feedbackMessage,
      );
      if (fitRafRef.current !== null) {
        window.cancelAnimationFrame(fitRafRef.current);
      }
      fitRafRef.current = window.requestAnimationFrame(() => {
        fitRafRef.current = null;
        if (loadRequestIdRef.current !== expectedRequestId) return;
        fitDiagramToScreen(next);
      });
    },
    [fitDiagramToScreen, maxTabs, notation, openDiagramInTab, resetConnectState, showToast],
  );

  const handleSaveFile = useCallback(() => {
    commitActiveInputIfNeeded();
    setOpenMenu(null);
    try {
      const latest = getLatestDiagram();
      const filename = downloadDiagramJson(latest);
      setFileError(null);
      showToast(`Arquivo salvo: ${filename}.`);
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
        const filename = exportDiagramSvgFile(latest, exportTheme, notation);
        setFileError(null);
        showToast(`SVG exportado: ${filename}.`);
      } catch (error) {
        setFileError(
          error instanceof Error
            ? error.message
            : 'Não foi possível exportar o arquivo SVG neste navegador.',
        );
      }
    },
    [commitActiveInputIfNeeded, getLatestDiagram, notation, showToast],
  );

  const handleExportDataDictionary = useCallback(() => {
    commitActiveInputIfNeeded();
    setOpenMenu(null);
    exportMenuButtonRef.current?.focus();
    try {
      const latest = getLatestDiagram();
      const filename = downloadDataDictionaryMarkdown(latest);
      setFileError(null);
      showToast(`Dicionário exportado: ${filename}.`);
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
        const filename = await exportDiagramPngFile(latest, exportTheme, 2, notation);
        showToast(`PNG exportado: ${filename}.`);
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
    [commitActiveInputIfNeeded, getLatestDiagram, notation, showToast],
  );

  const handleTriggerOpenFile = useCallback(() => {
    commitActiveInputIfNeeded();
    setOpenMenu(null);
    fileMenuButtonRef.current?.focus();
    fileInputRef.current?.click();
  }, [commitActiveInputIfNeeded]);

  const handleOpenFileList = useCallback(
    async (files: readonly File[]) => {
      const requestId = ++loadRequestIdRef.current;
      const precheckError = validateIncomingFiles(files);
      if (precheckError) {
        setImportNotice(null);
        setFileError(precheckError);
        return;
      }

      const result = await readDiagramFromFile(files[0]!);
      if (requestId !== loadRequestIdRef.current) {
        return;
      }
      if (!result.ok) {
        setImportNotice(null);
        setFileError(result.error);
        return;
      }

      const formatToastMsg = (reused: boolean) => {
        const target = reused ? 'na aba atual' : 'em nova aba';
        return result.sourceFormat === 'brm3'
          ? `Diagrama brModelo "${result.diagram.name}" importado ${target}.`
          : `Diagrama "${result.diagram.name}" aberto ${target}.`;
      };
      const notice =
        result.warnings.length > 0
          ? `Importação .brM3 concluída com avisos: ${result.warnings.join(' ')}`
          : null;

      applyLoadedDiagram(result.diagram, formatToastMsg, notice);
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
    handleCreateNewTab();
    fileMenuButtonRef.current?.focus();
  }, [handleCreateNewTab]);

  const handleLoadExample = useCallback(() => {
    loadRequestIdRef.current += 1;
    commitActiveInputIfNeeded();
    setNotationArrangeBanner(null);
    applyLoadedDiagram(
      createStarterDiagram(notation),
      (reused) =>
        `Exemplo "Loja Online" aberto ${reused ? 'na aba atual' : 'em nova aba'}.`,
    );
    fileMenuButtonRef.current?.focus();
  }, [applyLoadedDiagram, commitActiveInputIfNeeded, notation]);

  const handleUndo = useCallback(() => {
    loadRequestIdRef.current += 1;
    commitActiveInputIfNeeded();
    setImportNotice(null);
    undo();
  }, [commitActiveInputIfNeeded, undo]);

  const handleRedo = useCallback(() => {
    loadRequestIdRef.current += 1;
    commitActiveInputIfNeeded();
    setImportNotice(null);
    redo();
  }, [commitActiveInputIfNeeded, redo]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedItems.length === 0) return;
    const activeWasSvgNode = document.activeElement instanceof SVGElement;
    dispatch((current) => removeNodes(current, selectedItems));
    clearSelection();
    if (activeWasSvgNode) {
      window.requestAnimationFrame(() => {
        canvasWrapperRef.current?.querySelector<SVGSVGElement>('[data-nexoer-canvas="true"]')?.focus();
      });
    }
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

  const [inlineEditRequest, setInlineEditRequest] = useState<{
    target: Selection;
    nonce: number;
  } | null>(null);

  const handleCommitInlineEdit = useCallback(
    (target: Selection, value: string) => {
      dispatch((current) => {
        switch (target.kind) {
          case 'entity':
            return updateEntity(current, target.id, { name: value });
          case 'relationship':
            return updateRelationship(current, target.id, { name: value });
          case 'attribute':
            return updateAttribute(current, target.id, { name: value });
          case 'note':
            return updateCanvasNote(current, target.id, { text: value });
          default:
            return current;
        }
      });
    },
    [dispatch],
  );

  const handleResizeNote = useCallback(
    (noteId: string, width: number, position: Position) => {
      dispatch((current) => updateCanvasNote(current, noteId, { width, position }));
    },
    [dispatch],
  );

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

  const handleCloseHelpModal = useCallback(() => {
    setIsHelpOpen(false);
    window.requestAnimationFrame(() => {
      helpButtonRef.current?.focus();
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
      if (isModalOpen) return;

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

      if (
        !mod &&
        event.altKey &&
        !event.shiftKey &&
        !event.getModifierState?.('AltGraph') &&
        /^Digit[1-6]$/.test(event.code)
      ) {
        const tabIndex = Number(event.code.slice(5)) - 1;
        const targetTab = tabsRef.current[tabIndex];
        if (targetTab) {
          event.preventDefault();
          handleSelectTab(targetTab.id);
        }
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

      if (!mod && !event.altKey && event.key === '?') {
        event.preventDefault();
        setOpenMenu(null);
        setIsHelpOpen(true);
        return;
      }

      if (
        event.key === 'F2' &&
        !mod &&
        !event.altKey &&
        !connectMode &&
        !panMode &&
        openMenu === null &&
        selectedItems.length === 1
      ) {
        const only = selectedItems[0]!;
        event.preventDefault();
        if (only.kind === 'specialization') {
          handleEditNode(only);
        } else {
          setInlineEditRequest((prev) => ({ target: only, nonce: (prev?.nonce ?? 0) + 1 }));
        }
        return;
      }

      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        canBackspaceDeleteTarget(event.target)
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
    connectMode,
    fitDiagramToScreen,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleSaveFile,
    handleTriggerOpenFile,
    isModalOpen,
    openMenu,
    panMode,
    redo,
    resetConnectState,
    selectAll,
    selectedItems.length,
    selectedItems,
    handleEditNode,
    handleSelectTab,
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
      event.preventDefault();
      const trigger = openMenu === 'file' ? fileMenuButtonRef.current : exportMenuButtonRef.current;
      setOpenMenu(null);
      trigger?.focus();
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
    if (isModalOpen) return;
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    if (isModalOpen) {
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
    if (isModalOpen) return;
    commitActiveInputIfNeeded();
    const files = Array.from(event.dataTransfer.files);
    void handleOpenFileList(files);
  };

  const getViewportSpawnOrigin = (): Position => {
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    const centerX = rect && rect.width > 0 ? rect.width / 2 : 340;
    const centerY = rect && rect.height > 0 ? rect.height / 2 : 220;
    return snapPosition({
      x: (centerX - viewport.panX) / viewport.zoom,
      y: (centerY - viewport.panY) / viewport.zoom,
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
    setPanMode(false);
  };

  const handleAddRelationship = () => {
    const id = createId('rel');
    const existingPositions = [
      ...diagram.entities.map((e) => e.position),
      ...diagram.relationships.map((r) => r.position),
    ];
    const origin = getViewportSpawnOrigin();
    const pos = getNextNodePosition(existingPositions, { x: origin.x + 120, y: origin.y });
    const name = getNextUniqueName(
      'Relação',
      diagram.relationships.map((r) => r.name),
    );
    dispatch((current) => addRelationship(current, { id, name, position: pos }));
    setSelection({ kind: 'relationship', id });
    resetConnectState();
    setPanMode(false);
  };

  const handleAddAttributeForOwner = useCallback(
    (ownerKind: AttributeOwnerKind, ownerId: string, customName?: string) => {
      const id = createId('attr');
      dispatch((current) => {
        const pos = getNextAttributePosition(current, ownerKind, ownerId, notation);
        if (!pos) return current;
        const ownerAttrs = getAttributesOf(current, ownerId, ownerKind);
        const trimmed = customName?.trim() ?? '';
        const name =
          trimmed.length > 0
            ? trimmed
            : getNextUniqueName(
                ownerKind === 'attribute' ? 'subatributo' : 'atributo',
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
    [dispatch, notation],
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
    const existingSpecPositions = diagram.specializations.map((s) => s.position);
    const pos = getNextNodePosition(existingSpecPositions, {
      x: parent.position.x,
      y: parent.position.y + 100,
    });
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
    resetConnectState();
    setPanMode(false);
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
        text: 'Nova nota do diagrama',
        position: pos,
      }),
    );
    setSelection({ kind: 'note', id });
    resetConnectState();
    setPanMode(false);
  };

  const handleAlignSelected = (axis: AlignmentAxis) => {
    dispatch((current) => alignNodes(current, selectedItems, axis, undefined, notation));
  };

  const handleDistributeSelected = (axis: DistributionAxis) => {
    dispatch((current) => distributeNodes(current, selectedItems, axis, undefined, notation));
  };

  const handleAutoArrangeAttributes = (ownerKind: 'entity' | 'relationship', ownerId: string) => {
    dispatch((current) => autoArrangeAttributes(current, ownerKind, ownerId, undefined, notation));
  };

  const handleAutoArrangeAllAttributes = (targetNotation = notation, fitAfter = false) => {
    commitActiveInputIfNeeded();
    let changed = false;
    let arrangedDiagram: ConceptualDiagram | null = null;
    dispatch((current) => {
      const next = autoArrangeAllAttributes(current, undefined, targetNotation);
      changed = next !== current;
      arrangedDiagram = next;
      return next;
    });
    setNotationArrangeBanner(null);
    if (fitAfter && arrangedDiagram) {
      const target = arrangedDiagram;
      window.requestAnimationFrame(() => {
        fitDiagramToScreen(target, targetNotation);
      });
    }
    if (changed) {
      showToast('Todos os atributos foram organizados. Pressione Ctrl+Z para desfazer.', true);
    } else {
      showToast('Os atributos já estavam organizados.');
    }
  };

  const handleSelectNotation = (next: 'heuser' | 'chen') => {
    if (next === notation) return;
    setNotation(next);
    if (getLatestDiagram().attributes.length > 0) {
      setNotationArrangeBanner((prev) => (prev !== null && prev !== next ? null : next));
    } else {
      setNotationArrangeBanner(null);
    }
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
        'Relação',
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
        accept=".nexoer.json,.json,.brM3,.brm3,.xml,application/json,application/xml,text/xml"
        hidden
        onChange={(event) => {
          void handleFileInputChange(event);
        }}
      />

      <header className={styles.topbar}>
        <div className={styles.brand}>
          <NexoLogo className={styles.logo} />
          <h1 className={styles.title}>NexoER</h1>
          <span className={styles.badge}>v1.4.0</span>
          <DraftTextInput
            className={styles.diagramNameInput}
            aria-label="Nome do diagrama"
            maxLength={MAX_NAME_LENGTH}
            resetKey={`${activeTabId}:${diagram.id}:${diagram.updatedAt}`}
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
                  <span>Abrir (.nexoer.json / .brM3)...</span>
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
                <div className={styles.menuDivider} role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    openExerciseModal(diagram.exercise ? 'compare' : 'setup');
                  }}
                >
                  <span>Modo exercício / Gabarito...</span>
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
                  <span>PNG — Preto e Branco (ABNT / Prova, 2x)</span>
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
                  <span>SVG — Vetorial Colorido Claro</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => handleExportSvg('bw')}
                >
                  <span>SVG — Vetorial Preto e Branco</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => handleExportSvg('dark')}
                >
                  <span>SVG — Vetorial Tema Escuro</span>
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

          <div
            className={styles.notationSwitch}
            role="group"
            aria-label="Notação visual do diagrama"
            title="Alterna apenas a notação visual (preferência local, sem alterar o arquivo .nexoer.json)"
          >
            <button
              type="button"
              className={`${styles.notationOption} ${notation === 'heuser' ? styles.notationOptionActive : ''}`}
              aria-pressed={notation === 'heuser'}
              onClick={() => handleSelectNotation('heuser')}
            >
              Heuser
            </button>
            <button
              type="button"
              className={`${styles.notationOption} ${notation === 'chen' ? styles.notationOptionActive : ''}`}
              aria-pressed={notation === 'chen'}
              onClick={() => handleSelectNotation('chen')}
            >
              Chen
            </button>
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
                : 'Recolher painel lateral para ampliar a tela (modo projetor)'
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
            ref={exerciseButtonRef}
            type="button"
            className={`${styles.topbarButton} ${diagram.exercise ? styles.topbarButtonActive : ''}`}
            aria-haspopup="dialog"
            aria-label={diagram.exercise ? 'Exercício (ativo nesta aba)' : 'Exercício'}
            onClick={() => {
              openExerciseModal(diagram.exercise ? 'compare' : 'setup');
            }}
            title="Criar enunciado de exercício para alunos ou comparar a aba atual com um gabarito"
          >
            <span>{diagram.exercise ? 'Exercício ●' : 'Exercício'}</span>
          </button>

          <button
            ref={helpButtonRef}
            type="button"
            className={styles.topbarButton}
            onClick={() => {
              setOpenMenu(null);
              setIsHelpOpen(true);
            }}
            aria-label="Ajuda — atalhos e guia rápido de notações"
            title="Atalhos de teclado e guia rápido Heuser / Peter Chen (?)"
          >
            <span aria-hidden="true">?</span>
            <span>Ajuda</span>
          </button>

          <button
            type="button"
            className={styles.topbarButton}
            onClick={toggleTheme}
            aria-label={`${nextThemeLabel} — tema atual: ${currentThemeLabel}; ativar ${nextThemeFullLabel}`}
            title={`Tema atual: ${currentThemeLabel} — clique para ativar ${nextThemeFullLabel}`}
          >
            <span aria-hidden="true">{nextThemeIcon}</span>
            <span>{nextThemeLabel}</span>
          </button>
        </div>
      </header>

      <TabBar
        tabs={tabs.map((tab) => ({
          id: tab.id,
          name: tab.history.present.name,
          notation: tab.notation,
          kind: tab.kind,
        }))}
        activeTabId={activeTabId}
        maxTabs={maxTabs}
        onSelectTab={handleSelectTab}
        onCreateTab={handleCreateNewTab}
        onCloseTab={handleCloseTab}
      />

      {externalConflict && (
        <div className={`${styles.banner} ${styles.bannerWarning}`} role="alert">
          <span>
            As abas foram alteradas em outra janela do navegador. O salvamento automático desta
            janela foi pausado para evitar sobrescrever alterações.
          </span>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={styles.bannerButton}
              onClick={() => {
                commitActiveInputIfNeeded();
                clearTransientUiOnTabChange();
                fittedTabIdsRef.current.clear();
                acceptExternalConflict();
                setFileError(null);
                setImportNotice(null);
                showToast('Abas da outra janela carregadas.');
              }}
            >
              Carregar outra janela
            </button>
            <button
              type="button"
              className={styles.bannerButton}
              onClick={() => {
                commitActiveInputIfNeeded();
                const persisted = keepCurrentTabVersion();
                showToast(
                  persisted
                    ? 'Versão desta janela mantida e salva no navegador.'
                    : 'Versão desta janela mantida (armazenamento indisponível — use "Salvar").',
                );
              }}
            >
              Manter esta janela
            </button>
          </div>
        </div>
      )}

      {storageWarning && (
        <div className={`${styles.banner} ${styles.bannerWarning}`} role="alert">
          <span>{storageWarning}</span>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={styles.bannerButton}
              aria-label="Fechar aviso de armazenamento"
              onClick={() => {
                dismissStorageWarning();
                fileMenuButtonRef.current?.focus();
              }}
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {(fileError || importNotice) && (
        <div
          className={`${styles.banner} ${fileError ? styles.bannerError : styles.bannerWarning}`}
          role={fileError ? 'alert' : 'note'}
        >
          <span>{fileError ?? importNotice}</span>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={styles.bannerButton}
              aria-label="Fechar aviso"
              onClick={() => {
                if (fileError) setFileError(null);
                else setImportNotice(null);
                fileMenuButtonRef.current?.focus();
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
        onUndo={handleUndo}
        onRedo={handleRedo}
        onDeleteSelected={handleDeleteSelected}
        onToggleSnap={toggleSnap}
        onZoomOut={() => handleZoomStep(-0.1)}
        onZoomIn={() => handleZoomStep(0.1)}
        onFitToScreen={() => fitDiagramToScreen()}
        onResetView={handleResetView}
      />

      {diagram.exercise && (
        <ExerciseBanner
          exercise={diagram.exercise}
          expanded={isExerciseBannerExpanded}
          onToggleExpanded={() =>
            setExerciseBannerExpandedByTab((prev) => ({
              ...prev,
              [activeTabId]: !(prev[activeTabId] ?? defaultBannerExpanded),
            }))
          }
          onOpenCompare={() => openExerciseModal('compare')}
          onOpenManage={() => openExerciseModal('setup')}
        />
      )}

      {notationArrangeBanner && diagram.attributes.length > 0 && (
        <div className={`${styles.banner} ${styles.bannerInfo}`} role="status">
          <span>
            {notationArrangeBanner === 'chen'
              ? 'Notação Peter Chen (elipses) ativa. Quer redistribuir os atributos para evitar sobreposição?'
              : 'Notação Heuser / brModelo ativa. Quer organizar os atributos em escadinha compacta?'}
          </span>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={`${styles.bannerButton} ${styles.bannerButtonPrimary}`}
              onClick={() => handleAutoArrangeAllAttributes(notationArrangeBanner, true)}
            >
              {notationArrangeBanner === 'chen'
                ? 'Organizar para Peter Chen'
                : 'Organizar para Heuser'}
            </button>
            <button
              type="button"
              className={styles.bannerButton}
              aria-label="Fechar sugestão de organização"
              onClick={() => setNotationArrangeBanner(null)}
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      <main className={styles.studioMain}>
        <HeuserCanvas
          key={`canvas:${activeTabId}`}
          diagram={diagram}
          notation={notation}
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
          inlineEditRequest={inlineEditRequest}
          onCommitInlineEdit={handleCommitInlineEdit}
          onResizeNote={handleResizeNote}
          onTranslateNodes={handleTranslateNodes}
          onPanBy={panBy}
          onZoomAt={zoomAt}
          onConnectClick={handleConnectClick}
          onCancelConnect={resetConnectState}
        />

        <QuickEditBar
          key={`inspector:${activeTabId}`}
          diagram={diagram}
          notation={notation}
          hidden={isInspectorCollapsed}
          selection={selection}
          selectedItems={selectedItems}
          onSelectNode={handleSelectAndRevealNode}
          onClearSelection={clearSelection}
          onDuplicateSelected={handleDuplicateSelected}
          onDeleteSelected={handleDeleteSelected}
          onAlignSelected={handleAlignSelected}
          onDistributeSelected={handleDistributeSelected}
          onAutoArrangeAttributes={handleAutoArrangeAttributes}
          onAutoArrangeAllAttributes={() => handleAutoArrangeAllAttributes()}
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
            {toast.undoKind === 'diagram' && canUndo && (
              <button
                type="button"
                className={styles.toastAction}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  loadRequestIdRef.current += 1;
                  setImportNotice(null);
                  undo();
                  setToast(null);
                }}
              >
                Desfazer
              </button>
            )}
            {toast.undoKind === 'restore-tab' && canRestoreClosedTab && (
              <button
                type="button"
                className={styles.toastAction}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  clearTransientUiOnTabChange();
                  setFileError(null);
                  setImportNotice(null);
                  const restored = restoreLastClosedTab();
                  if (!restored) {
                    setFileError(
                      `Limite de ${maxTabs} abas abertas atingido. Feche uma aba para restaurar a anterior.`,
                    );
                  }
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
          <div className={styles.dropCard}>
            Solte o arquivo .nexoer.json, .brM3 ou .xml para abrir
          </div>
        </div>
      )}

      <ExamplesModal
        open={isExamplesOpen}
        notation={notation}
        onClose={handleCloseExamplesModal}
        onSelectExample={(nextDiagram, title) => {
          loadRequestIdRef.current += 1;
          commitActiveInputIfNeeded();
          setNotationArrangeBanner(null);
          applyLoadedDiagram(
            nextDiagram,
            (reused) => `Exemplo "${title}" aberto ${reused ? 'na aba atual' : 'em nova aba'}.`,
          );
        }}
      />

      <HelpModal open={isHelpOpen} onClose={handleCloseHelpModal} />

      <ExerciseModal
        open={isExerciseOpen}
        initialTab={exerciseModalTab}
        activeTabId={activeTabId}
        diagram={diagram}
        otherTabs={otherTabs}
        onClose={() => closeExerciseModal(true)}
        onSaveExercise={(input) => {
          dispatch((current) => setExercise(current, input));
        }}
        onClearExercise={() => {
          dispatch((current) => clearExercise(current));
        }}
        onAttachReferenceDiagram={(refDiagram) => {
          const latest = getLatestDiagram();
          if (!latest.exercise || !canEmbedReferenceDiagram(latest, refDiagram)) {
            return false;
          }
          dispatch((current) => setExerciseReferenceDiagram(current, refDiagram));
          return true;
        }}
        onClearReferenceDiagram={() => {
          dispatch((current) => clearExerciseReferenceDiagram(current));
        }}
        onOpenSampleExercise={() => {
          loadRequestIdRef.current += 1;
          commitActiveInputIfNeeded();
          setNotationArrangeBanner(null);
          const sample = createSampleExerciseDiagram();
          applyLoadedDiagram(
            sample,
            (reused) =>
              `Exercício guiado "Biblioteca Universitária" aberto ${reused ? 'na aba atual' : 'em nova aba'}.`,
          );
        }}
        onSelectStudentTarget={(target) => {
          closeExerciseModal(false);
          handleSelectAndRevealNode(target);
          window.requestAnimationFrame(() => {
            canvasWrapperRef.current
              ?.querySelector<SVGSVGElement>('[data-nexoer-canvas="true"]')
              ?.focus();
          });
        }}
      />
    </div>
  );
}
