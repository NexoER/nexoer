import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  MAX_EXERCISE_AUTHOR_LENGTH,
  MAX_EXERCISE_PROMPT_LENGTH,
  MAX_EXERCISE_TITLE_LENGTH,
  MAX_REFERENCE_ELEMENTS,
  buildStudentExerciseDiagram,
  canEmbedReferenceDiagram,
  compareDiagrams,
  countDiagramElements,
  renderComparisonReportMarkdown,
  sanitizeLabelText,
  type ConceptualDiagram,
  type ExerciseMode,
  type SetExerciseInput,
  type StudentExerciseStarter,
} from '../../core/index.ts';
import {
  downloadComparisonReportMarkdown,
  downloadDiagramJson,
  readDiagramFromFile,
} from '../../app/fileIo.ts';
import type { Selection, WorkspaceTab } from '../../app/store.ts';
import styles from './ExerciseModal.module.css';

export type ExerciseModalTab = 'setup' | 'compare';

export interface ExerciseModalProps {
  readonly open: boolean;
  readonly initialTab: ExerciseModalTab;
  readonly activeTabId: string;
  readonly diagram: ConceptualDiagram;
  readonly otherTabs: readonly WorkspaceTab[];
  readonly onClose: () => void;
  readonly onSaveExercise: (input: SetExerciseInput) => void;
  readonly onClearExercise: () => void;
  readonly onAttachReferenceDiagram: (referenceDiagram: ConceptualDiagram) => boolean;
  readonly onClearReferenceDiagram: () => void;
  readonly onOpenSampleExercise: () => void;
  readonly onSelectStudentTarget: (target: Selection) => void;
}

type ReferenceSourceKind = 'embedded' | 'tab' | 'file';
type ComparisonFilter = 'all' | 'attention' | 'match' | 'extra';
type PendingConfirmAction = 'clear-exercise' | 'clear-reference' | null;

const STATUS_LABELS = {
  match: 'Compatível',
  partial: 'Parcial',
  missing: 'Ausente',
  extra: 'Adicional',
} as const;

const CATEGORY_LABELS = {
  entity: 'Entidade',
  attribute: 'Atributo',
  relationship: 'Relacionamento',
  specialization: 'Especialização',
} as const;

export function ExerciseModal({
  open,
  initialTab,
  activeTabId,
  diagram,
  otherTabs,
  onClose,
  onSaveExercise,
  onClearExercise,
  onAttachReferenceDiagram,
  onClearReferenceDiagram,
  onOpenSampleExercise,
  onSelectStudentTarget,
}: ExerciseModalProps) {
  const titleId = useId();
  const subtitleId = useId();
  const setupTabId = useId();
  const compareTabId = useId();
  const setupPanelId = useId();
  const comparePanelId = useId();
  const formErrorId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const setupTabBtnRef = useRef<HTMLButtonElement>(null);
  const compareTabBtnRef = useRef<HTMLButtonElement>(null);
  const embedRefFileInputRef = useRef<HTMLInputElement>(null);
  const compareFileInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [activeSection, setActiveSection] = useState<ExerciseModalTab>(initialTab);

  // Estado do formulário de autoria (sincronizado ao abrir ou trocar de aba/diagrama, preservando rascunho)
  const tabIdentityKey = `${activeTabId}:${diagram.id}`;
  const [title, setTitle] = useState(diagram.exercise?.title ?? diagram.name);
  const [author, setAuthor] = useState(diagram.exercise?.author ?? '');
  const [prompt, setPrompt] = useState(diagram.exercise?.prompt ?? '');
  const [mode, setMode] = useState<ExerciseMode>(diagram.exercise?.mode ?? 'assessment');
  const [formError, setFormError] = useState<string | null>(null);
  const [inlineStatus, setInlineStatus] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction>(null);

  // Estado de exportação para alunos (sempre resetado ao abrir ou trocar de aba para evitar vazamento)
  const [starter, setStarter] = useState<StudentExerciseStarter>('blank');
  const [exportWithReference, setExportWithReference] = useState(false);

  // Estado de comparação
  const hasEmbeddedRef = diagram.exercise?.referenceDiagram !== undefined;
  const [refSource, setRefSource] = useState<ReferenceSourceKind>(
    hasEmbeddedRef ? 'embedded' : otherTabs.length > 0 ? 'tab' : 'file',
  );
  const [selectedRefTabId, setSelectedRefTabId] = useState<string>(otherTabs[0]?.id ?? '');
  const [loadedFileRef, setLoadedFileRef] = useState<ConceptualDiagram | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ComparisonFilter>('all');

  // Sincronização limpa apenas quando o modal abre ou muda de aba/diagrama
  useEffect(() => {
    if (!open) return;
    setActiveSection(initialTab);
    setTitle(diagram.exercise?.title ?? diagram.name);
    setAuthor(diagram.exercise?.author ?? '');
    setPrompt(diagram.exercise?.prompt ?? '');
    setMode(diagram.exercise?.mode ?? 'assessment');
    setFormError(null);
    setInlineStatus(null);
    setConfirmAction(null);
    setStarter('blank');
    setExportWithReference(false);
    setLoadedFileRef(null);
    setCompareError(null);
    setFilter('all');
    setRefSource(
      diagram.exercise?.referenceDiagram !== undefined
        ? 'embedded'
        : otherTabs.length > 0
          ? 'tab'
          : 'file',
    );
    setSelectedRefTabId(otherTabs[0]?.id ?? '');
    closeBtnRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tabIdentityKey, initialTab]);

  // Se o modo do formulário mudar para assessment, desativa imediatamente exportWithReference
  useEffect(() => {
    if (mode === 'assessment' && exportWithReference) {
      setExportWithReference(false);
    }
  }, [mode, exportWithReference]);

  // Se o gabarito embutido for removido enquanto refSource === 'embedded', alterna para fonte válida
  useEffect(() => {
    if (!open) return;
    if (refSource === 'embedded' && !hasEmbeddedRef) {
      setRefSource(otherTabs.length > 0 ? 'tab' : 'file');
    }
    if (refSource === 'tab' && otherTabs.length === 0) {
      setRefSource(hasEmbeddedRef ? 'embedded' : 'file');
    }
    if (otherTabs.length > 0 && !otherTabs.some((t) => t.id === selectedRefTabId)) {
      setSelectedRefTabId(otherTabs[0]!.id);
    }
  }, [open, hasEmbeddedRef, otherTabs, refSource, selectedRefTabId]);

  useEffect(() => {
    if (!open) return;
    const handleWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), [href], input:not(:disabled):not([hidden]), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => !el.hasAttribute('hidden') && el.getClientRects().length > 0);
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
    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [open]);

  const activeReferenceDiagram = useMemo<ConceptualDiagram | null>(() => {
    if (refSource === 'embedded') {
      return diagram.exercise?.referenceDiagram ?? null;
    }
    if (refSource === 'tab') {
      const targetTab = otherTabs.find((t) => t.id === selectedRefTabId);
      return targetTab ? targetTab.history.present : null;
    }
    return loadedFileRef;
  }, [refSource, diagram.exercise?.referenceDiagram, otherTabs, selectedRefTabId, loadedFileRef]);

  const comparisonReport = useMemo(() => {
    if (!open || activeSection !== 'compare' || !activeReferenceDiagram) {
      return null;
    }
    return compareDiagrams(diagram, activeReferenceDiagram);
  }, [open, activeSection, diagram, activeReferenceDiagram]);

  const filteredItems = useMemo(() => {
    if (!comparisonReport) return [];
    switch (filter) {
      case 'attention':
        return comparisonReport.items.filter(
          (item) => item.status === 'missing' || item.status === 'partial',
        );
      case 'match':
        return comparisonReport.items.filter((item) => item.status === 'match');
      case 'extra':
        return comparisonReport.items.filter((item) => item.status === 'extra');
      default:
        return comparisonReport.items;
    }
  }, [comparisonReport, filter]);

  if (!open) return null;

  const switchSection = (next: ExerciseModalTab) => {
    setActiveSection(next);
    setConfirmAction(null);
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  };

  const handleTabListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const next: ExerciseModalTab =
        event.key === 'Home'
          ? 'setup'
          : event.key === 'End'
            ? 'compare'
            : activeSection === 'setup'
              ? 'compare'
              : 'setup';
      switchSection(next);
      if (next === 'setup') {
        setupTabBtnRef.current?.focus();
      } else {
        compareTabBtnRef.current?.focus();
      }
    }
  };

  const reportFormError = (message: string) => {
    setFormError(message);
    setInlineStatus(null);
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  };

  const handleSaveForm = () => {
    if (!sanitizeLabelText(title, MAX_EXERCISE_TITLE_LENGTH)) {
      reportFormError('Informe um título visível para o exercício.');
      return;
    }
    if (!sanitizeLabelText(prompt, MAX_EXERCISE_PROMPT_LENGTH)) {
      reportFormError('Informe um enunciado visível para o exercício.');
      return;
    }
    setFormError(null);
    setConfirmAction(null);
    onSaveExercise({
      title,
      prompt,
      author: author.trim() || null,
      mode,
    });
    setInlineStatus(
      mode === 'assessment' && hasEmbeddedRef
        ? 'Enunciado salvo em modo Avaliação (o gabarito embutido foi removido para segurança).'
        : 'Enunciado do exercício salvo nesta aba.',
    );
  };

  const handleUseCurrentAsReference = () => {
    if (!diagram.exercise) {
      reportFormError('Salve primeiro o título e o enunciado antes de anexar o gabarito.');
      return;
    }
    if (!canEmbedReferenceDiagram(diagram, diagram)) {
      reportFormError(
        `O diagrama atual excede o limite de ${MAX_REFERENCE_ELEMENTS} elementos para gabarito embutido.`,
      );
      return;
    }
    setFormError(null);
    setConfirmAction(null);
    const ok = onAttachReferenceDiagram(diagram);
    if (!ok) {
      reportFormError('Não foi possível embutir o gabarito (verifique o limite de elementos).');
    } else {
      setInlineStatus(`Gabarito "${diagram.name}" embutido para autoavaliação.`);
    }
  };

  const handleEmbedReferenceFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const result = await readDiagramFromFile(file);
    if (!result.ok) {
      reportFormError(result.error);
      return;
    }
    if (!canEmbedReferenceDiagram(diagram, result.diagram)) {
      reportFormError(
        `O gabarito escolhido excede o limite de ${MAX_REFERENCE_ELEMENTS} elementos para embutir.`,
      );
      return;
    }
    setFormError(null);
    setConfirmAction(null);
    const ok = onAttachReferenceDiagram(result.diagram);
    if (!ok) {
      reportFormError('Não foi possível embutir o gabarito escolhido.');
    } else {
      setInlineStatus(`Gabarito "${result.diagram.name}" carregado e embutido.`);
    }
  };

  const handleLoadCompareFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const result = await readDiagramFromFile(file);
    if (!result.ok) {
      setCompareError(result.error);
      return;
    }
    setCompareError(null);
    setLoadedFileRef(result.diagram);
    setRefSource('file');
  };

  const handleExportForStudents = () => {
    if (
      !sanitizeLabelText(title, MAX_EXERCISE_TITLE_LENGTH) ||
      !sanitizeLabelText(prompt, MAX_EXERCISE_PROMPT_LENGTH)
    ) {
      reportFormError('Preencha título e enunciado antes de exportar o arquivo para alunos.');
      return;
    }
    const includeRef = mode === 'self-study' && exportWithReference;
    setFormError(null);
    const studentDiagram = buildStudentExerciseDiagram(diagram, {
      starter,
      includeReference: includeRef,
      exercise: {
        title,
        prompt,
        author: author.trim() || null,
        mode: includeRef ? 'self-study' : 'assessment',
      },
    });
    if (!studentDiagram) {
      reportFormError(
        `Não foi possível gerar o arquivo do aluno. Verifique se o gabarito respeita o limite de ${MAX_REFERENCE_ELEMENTS} elementos.`,
      );
      return;
    }
    try {
      const filename = downloadDiagramJson(studentDiagram);
      const msg = includeRef
        ? `Arquivo de autoavaliação "${filename}" exportado (com gabarito embutido).`
        : starter === 'copy'
          ? `Arquivo para alunos "${filename}" exportado (cópia do canvas, sem gabarito embutido).`
          : `Arquivo para alunos "${filename}" exportado (sem gabarito).`;
      setInlineStatus(msg);
    } catch (error) {
      reportFormError(
        error instanceof Error
          ? error.message
          : 'Não foi possível exportar o arquivo .nexoer.json.',
      );
    }
  };

  const handleCopyMarkdown = async () => {
    if (!comparisonReport) return;
    const markdown = renderComparisonReportMarkdown(comparisonReport, {
      exerciseTitle: diagram.exercise?.title,
    });
    try {
      await navigator.clipboard.writeText(markdown);
      setInlineStatus('Relatório de conferência copiado em Markdown.');
    } catch {
      setInlineStatus(
        'Não foi possível acessar a área de transferência. Use "Baixar relatório (.md)".',
      );
    }
  };

  const handleDownloadMarkdown = () => {
    if (!comparisonReport) return;
    const filename = downloadComparisonReportMarkdown(comparisonReport, {
      exerciseTitle: diagram.exercise?.title,
    });
    setInlineStatus(`Relatório "${filename}" baixado.`);
  };

  const referenceTargetLabel =
    diagram.exercise?.referenceDiagram !== undefined
      ? `gabarito embutido "${diagram.exercise.referenceDiagram.name}"`
      : `diagrama atual da aba ("${diagram.name}")`;

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      {/* Inputs de arquivo mantidos fora de dialogRef para não interferir no focus trap */}
      <input
        ref={embedRefFileInputRef}
        type="file"
        accept=".nexoer.json,.json,application/json"
        hidden
        onChange={(event) => {
          void handleEmbedReferenceFile(event);
        }}
      />
      <input
        ref={compareFileInputRef}
        type="file"
        accept=".nexoer.json,.json,application/json"
        hidden
        onChange={(event) => {
          void handleLoadCompareFile(event);
        }}
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
      >
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <h2 id={titleId} className={styles.title}>
              Modo Exercício e Gabarito
            </h2>
            <p id={subtitleId} className={styles.subtitle}>
              Crie enunciados para distribuir em .nexoer.json ou compare a aba atual com um gabarito.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className={styles.closeBtn}
            aria-label="Fechar janela de exercício"
            onClick={onClose}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>

        <div
          className={styles.tabBar}
          role="tablist"
          aria-label="Seções do modo exercício"
          onKeyDown={handleTabListKeyDown}
        >
          <button
            ref={setupTabBtnRef}
            id={setupTabId}
            type="button"
            role="tab"
            aria-selected={activeSection === 'setup'}
            aria-controls={setupPanelId}
            tabIndex={activeSection === 'setup' ? 0 : -1}
            className={`${styles.tabButton} ${activeSection === 'setup' ? styles.tabButtonActive : ''}`}
            onClick={() => switchSection('setup')}
          >
            Enunciado e Exportação
          </button>
          <button
            ref={compareTabBtnRef}
            id={compareTabId}
            type="button"
            role="tab"
            aria-selected={activeSection === 'compare'}
            aria-controls={comparePanelId}
            tabIndex={activeSection === 'compare' ? 0 : -1}
            className={`${styles.tabButton} ${activeSection === 'compare' ? styles.tabButtonActive : ''}`}
            onClick={() => switchSection('compare')}
          >
            Comparar com Gabarito
          </button>
        </div>

        {inlineStatus && (
          <div className={styles.statusBanner} role="status" aria-live="polite">
            <span>{inlineStatus}</span>
            <button
              type="button"
              className={styles.inlineDismiss}
              aria-label="Fechar aviso"
              onClick={() => {
                setInlineStatus(null);
                closeBtnRef.current?.focus();
              }}
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        )}

        <div ref={bodyRef} className={styles.body}>

          {activeSection === 'setup' ? (
            <div
              id={setupPanelId}
              role="tabpanel"
              aria-labelledby={setupTabId}
              className={styles.sectionStack}
            >
              {!diagram.exercise && (
                <div className={styles.sampleCallout}>
                  <span>Quer testar o fluxo completo agora?</span>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => {
                      onOpenSampleExercise();
                      onClose();
                    }}
                  >
                    Abrir exercício de exemplo (Biblioteca)
                  </button>
                </div>
              )}

              {formError && (
                <div id={formErrorId} className={styles.errorBox} role="alert">
                  {formError}
                </div>
              )}

              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span className={styles.label}>Título do exercício</span>
                  <input
                    type="text"
                    required
                    className={styles.input}
                    maxLength={MAX_EXERCISE_TITLE_LENGTH}
                    aria-invalid={Boolean(formError && !sanitizeLabelText(title, MAX_EXERCISE_TITLE_LENGTH))}
                    aria-describedby={
                      formError && !sanitizeLabelText(title, MAX_EXERCISE_TITLE_LENGTH)
                        ? formErrorId
                        : undefined
                    }
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Ex.: Lista 02 — Clínica Médica"
                  />
                </label>

                <label className={styles.field}>
                  <span className={styles.label}>Autor / Disciplina (opcional)</span>
                  <input
                    type="text"
                    className={styles.input}
                    maxLength={MAX_EXERCISE_AUTHOR_LENGTH}
                    value={author}
                    onChange={(event) => setAuthor(event.target.value)}
                    placeholder="Ex.: Prof. Ana · Banco de Dados I"
                  />
                </label>
              </div>

              <label className={styles.field}>
                <span className={styles.label}>Enunciado e regras de negócio</span>
                <textarea
                  required
                  className={styles.textarea}
                  rows={5}
                  maxLength={MAX_EXERCISE_PROMPT_LENGTH}
                  aria-invalid={Boolean(formError && !sanitizeLabelText(prompt, MAX_EXERCISE_PROMPT_LENGTH))}
                  aria-describedby={
                    formError && !sanitizeLabelText(prompt, MAX_EXERCISE_PROMPT_LENGTH)
                      ? formErrorId
                      : undefined
                  }
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder="Descreva o minimundo, entidades principais, cardinalidades e restrições esperadas..."
                />
              </label>

              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>Modo do exercício nesta aba</legend>
                <div className={styles.radioGroup}>
                  <label className={styles.radioOption}>
                    <input
                      type="radio"
                      name="exercise-mode"
                      checked={mode === 'assessment'}
                      onChange={() => setMode('assessment')}
                    />
                    <span>
                      <strong>Avaliação / Entrega</strong> — nunca embute gabarito no arquivo (ideal para provas e entregas no Moodle/Classroom).
                    </span>
                  </label>
                  <label className={styles.radioOption}>
                    <input
                      type="radio"
                      name="exercise-mode"
                      checked={mode === 'self-study'}
                      onChange={() => setMode('self-study')}
                    />
                    <span>
                      <strong>Autoavaliação</strong> — permite embutir um gabarito para o aluno conferir sua solução na hora (indicado para treino, não provas).
                    </span>
                  </label>
                </div>
                {mode === 'assessment' && hasEmbeddedRef && (
                  <p className={styles.warnHint}>
                    Atenção: ao salvar em modo Avaliação, o gabarito embutido atual será removido desta aba.
                  </p>
                )}
              </fieldset>

              <div className={styles.actionRow}>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={handleSaveForm}
                >
                  Salvar enunciado nesta aba
                </button>
                {diagram.exercise && confirmAction !== 'clear-exercise' && (
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    onClick={() => setConfirmAction('clear-exercise')}
                  >
                    Remover exercício desta aba
                  </button>
                )}
                {diagram.exercise && confirmAction === 'clear-exercise' && (
                  <div className={styles.confirmRow} role="group" aria-label="Confirmar remoção do exercício">
                    <span className={styles.boxHint}>Confirmar remoção?</span>
                    <button
                      type="button"
                      className={styles.dangerConfirmBtn}
                      onClick={() => {
                        onClearExercise();
                        setConfirmAction(null);
                        setInlineStatus(
                          'Exercício removido desta aba (feche esta janela e use Ctrl+Z para desfazer).',
                        );
                        closeBtnRef.current?.focus();
                      }}
                    >
                      Sim, remover
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => {
                        setConfirmAction(null);
                        closeBtnRef.current?.focus();
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>

              {mode === 'self-study' && !diagram.exercise && (
                <p className={styles.boxHint}>
                  Salve o enunciado acima para habilitar o anexo de gabarito embutido nesta aba.
                </p>
              )}

              {mode === 'self-study' && diagram.exercise && (
                <div className={styles.panelBox}>
                  <h3 className={styles.boxTitle}>Gabarito embutido (Autoavaliação)</h3>
                  {diagram.exercise.referenceDiagram ? (
                    <p className={styles.boxHint}>
                      Gabarito ativo:{' '}
                      <strong>{diagram.exercise.referenceDiagram.name}</strong> (
                      {countDiagramElements(diagram.exercise.referenceDiagram)} elementos).
                    </p>
                  ) : (
                    <p className={styles.boxHint}>
                      Nenhum gabarito embutido ainda. Use o diagrama atual ou carregue um arquivo .nexoer.json.
                    </p>
                  )}
                  <div className={styles.actionRow}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={handleUseCurrentAsReference}
                    >
                      Usar diagrama atual como gabarito
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => embedRefFileInputRef.current?.click()}
                    >
                      Carregar arquivo de gabarito...
                    </button>
                    {diagram.exercise.referenceDiagram && confirmAction !== 'clear-reference' && (
                      <button
                        type="button"
                        className={styles.dangerBtn}
                        onClick={() => setConfirmAction('clear-reference')}
                      >
                        Remover gabarito
                      </button>
                    )}
                    {diagram.exercise.referenceDiagram && confirmAction === 'clear-reference' && (
                      <div className={styles.confirmRow} role="group" aria-label="Confirmar remoção do gabarito">
                        <span className={styles.boxHint}>Remover gabarito?</span>
                        <button
                          type="button"
                          className={styles.dangerConfirmBtn}
                          onClick={() => {
                            onClearReferenceDiagram();
                            setConfirmAction(null);
                            setInlineStatus('Gabarito embutido removido.');
                            closeBtnRef.current?.focus();
                          }}
                        >
                          Sim, remover
                        </button>
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={() => {
                            setConfirmAction(null);
                            closeBtnRef.current?.focus();
                          }}
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className={styles.panelBox}>
                <h3 className={styles.boxTitle}>Exportar arquivo para alunos (.nexoer.json)</h3>
                <p className={styles.boxHint}>
                  Gera um novo arquivo pronto para enviar à turma sem alterar sua aba atual.
                </p>

                <div className={styles.exportControls}>
                  <label className={styles.field}>
                    <span className={styles.label}>Modelo inicial no canvas do aluno</span>
                    <select
                      className={styles.select}
                      value={starter}
                      onChange={(event) =>
                        setStarter(event.target.value as StudentExerciseStarter)
                      }
                    >
                      <option value="blank">Tela em branco (somente o enunciado)</option>
                      <option value="entities-only">
                        Somente entidades (esqueleto inicial sem atributos, ligações ou notas)
                      </option>
                      <option value="copy">Cópia completa do canvas atual</option>
                    </select>
                  </label>

                  {mode === 'assessment' &&
                    starter === 'copy' &&
                    countDiagramElements(diagram) > 0 && (
                      <p className={styles.warnHint}>
                        Atenção: "Cópia completa do canvas atual" envia os elementos desenhados nesta aba para o aluno. Para provas, prefira "Tela em branco" ou "Somente entidades".
                      </p>
                    )}

                  <label
                    className={`${styles.checkboxOption} ${
                      mode === 'assessment' ? styles.checkboxDisabled : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={mode === 'assessment'}
                      checked={mode === 'self-study' && exportWithReference}
                      onChange={(event) => setExportWithReference(event.target.checked)}
                    />
                    <span>
                      {mode === 'assessment'
                        ? 'Modo Avaliação ativo: o arquivo exportado nunca inclui gabarito. Para gerar uma lista com autoavaliação, selecione o modo "Autoavaliação" acima.'
                        : `Incluir gabarito embutido para autoavaliação (será incluído o ${referenceTargetLabel} em JSON — use apenas para listas de estudo).`}
                    </span>
                  </label>
                </div>

                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={handleExportForStudents}
                  >
                    {mode === 'self-study' && exportWithReference
                      ? 'Exportar .nexoer.json (com gabarito)'
                      : 'Exportar .nexoer.json para alunos (sem gabarito)'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              id={comparePanelId}
              role="tabpanel"
              aria-labelledby={compareTabId}
              className={styles.sectionStack}
            >
              <fieldset className={styles.panelBox}>
                <legend className={styles.boxTitle}>Fonte do gabarito de referência</legend>
                <div className={styles.sourceRow}>
                  {hasEmbeddedRef && (
                    <label className={styles.radioChip}>
                      <input
                        type="radio"
                        name="ref-source"
                        checked={refSource === 'embedded'}
                        onChange={() => setRefSource('embedded')}
                      />
                      <span>Gabarito embutido</span>
                    </label>
                  )}

                  <label
                    className={`${styles.radioChip} ${
                      otherTabs.length === 0 ? styles.radioChipDisabled : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="ref-source"
                      checked={refSource === 'tab'}
                      disabled={otherTabs.length === 0}
                      onChange={() => setRefSource('tab')}
                    />
                    <span>Outra aba aberta ({otherTabs.length})</span>
                  </label>

                  <label className={styles.radioChip}>
                    <input
                      type="radio"
                      name="ref-source"
                      checked={refSource === 'file'}
                      onChange={() => setRefSource('file')}
                    />
                    <span>Arquivo .nexoer.json</span>
                  </label>
                </div>

                {refSource === 'tab' && otherTabs.length > 0 && (
                  <select
                    className={styles.select}
                    aria-label="Escolher aba de gabarito"
                    value={selectedRefTabId}
                    onChange={(event) => setSelectedRefTabId(event.target.value)}
                  >
                    {otherTabs.map((tab) => (
                      <option key={tab.id} value={tab.id}>
                        {tab.history.present.name}
                      </option>
                    ))}
                  </select>
                )}

                {refSource === 'file' && (
                  <div className={styles.actionRow}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => compareFileInputRef.current?.click()}
                    >
                      Escolher arquivo de gabarito (.nexoer.json)...
                    </button>
                    {loadedFileRef && (
                      <span className={styles.boxHint} role="status">
                        Carregado: <strong>{loadedFileRef.name}</strong>
                      </span>
                    )}
                  </div>
                )}

                {compareError && (
                  <div className={styles.errorBox} role="alert">
                    {compareError}
                  </div>
                )}
              </fieldset>

              {comparisonReport ? (
                <>
                  <div className={styles.pedagogicNote}>
                    <strong>Verificação auxiliar:</strong> modelagem conceitual admite soluções
                    equivalentes válidas. Use este relatório como apoio à revisão, não como nota
                    absoluta.
                  </div>

                  <div className={styles.summaryGrid}>
                    <div className={`${styles.metricCard} ${styles.metricCardPrimary}`}>
                      <span className={styles.metricLabel}>Aderência de referência</span>
                      <strong className={styles.metricValue}>
                        {comparisonReport.adherencePercent}%
                      </strong>
                    </div>
                    <div className={styles.metricCard}>
                      <span className={styles.metricLabel}>Entidades</span>
                      <strong className={styles.metricSub}>
                        {comparisonReport.summary.entities.matched}/
                        {comparisonReport.summary.entities.expected}
                      </strong>
                    </div>
                    <div className={styles.metricCard}>
                      <span className={styles.metricLabel}>Atributos</span>
                      <strong className={styles.metricSub}>
                        {comparisonReport.summary.attributes.matched}/
                        {comparisonReport.summary.attributes.expected}
                      </strong>
                    </div>
                    <div className={styles.metricCard}>
                      <span className={styles.metricLabel}>Relacionamentos</span>
                      <strong className={styles.metricSub}>
                        {comparisonReport.summary.relationships.matched}/
                        {comparisonReport.summary.relationships.expected}
                      </strong>
                    </div>
                    <div className={styles.metricCard}>
                      <span className={styles.metricLabel}>Especializações</span>
                      <strong className={styles.metricSub}>
                        {comparisonReport.summary.specializations.matched}/
                        {comparisonReport.summary.specializations.expected}
                      </strong>
                    </div>
                  </div>

                  {(comparisonReport.studentValidationCount > 0 ||
                    comparisonReport.referenceValidationCount > 0) && (
                    <div className={styles.validationHints}>
                      {comparisonReport.studentValidationCount > 0 && (
                        <span>
                          Modelo analisado tem {comparisonReport.studentValidationCount} alerta(s) no
                          validador didático.
                        </span>
                      )}
                      {comparisonReport.referenceValidationCount > 0 && (
                        <span>
                          Nota: o gabarito de referência possui{' '}
                          {comparisonReport.referenceValidationCount} alerta(s) no validador
                          didático.
                        </span>
                      )}
                    </div>
                  )}

                  <div className={styles.reportToolbar}>
                    <div className={styles.filterGroup} role="group" aria-label="Filtrar itens">
                      <button
                        type="button"
                        aria-pressed={filter === 'all'}
                        className={`${styles.filterBtn} ${filter === 'all' ? styles.filterBtnActive : ''}`}
                        onClick={() => setFilter('all')}
                      >
                        Todos ({comparisonReport.items.length})
                      </button>
                      <button
                        type="button"
                        aria-pressed={filter === 'attention'}
                        className={`${styles.filterBtn} ${filter === 'attention' ? styles.filterBtnActive : ''}`}
                        onClick={() => setFilter('attention')}
                      >
                        Revisar (
                        {comparisonReport.summary.totalMissing +
                          comparisonReport.summary.totalPartial}
                        )
                      </button>
                      <button
                        type="button"
                        aria-pressed={filter === 'match'}
                        className={`${styles.filterBtn} ${filter === 'match' ? styles.filterBtnActive : ''}`}
                        onClick={() => setFilter('match')}
                      >
                        Compatíveis ({comparisonReport.summary.totalMatched})
                      </button>
                      <button
                        type="button"
                        aria-pressed={filter === 'extra'}
                        className={`${styles.filterBtn} ${filter === 'extra' ? styles.filterBtnActive : ''}`}
                        onClick={() => setFilter('extra')}
                      >
                        Adicionais ({comparisonReport.summary.totalExtra})
                      </button>
                    </div>

                    <div className={styles.actionRow}>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => {
                          void handleCopyMarkdown();
                        }}
                      >
                        Copiar feedback (.md)
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={handleDownloadMarkdown}
                      >
                        Baixar relatório (.md)
                      </button>
                    </div>
                  </div>

                  {filteredItems.length === 0 ? (
                    <p className={styles.emptyState}>Nenhum item neste filtro.</p>
                  ) : (
                    <ul className={styles.itemList}>
                      {filteredItems.map((item) => {
                        const statusClass =
                          item.status === 'match'
                            ? styles.statusMatch
                            : item.status === 'partial'
                              ? styles.statusPartial
                              : item.status === 'missing'
                                ? styles.statusMissing
                                : styles.statusExtra;

                        const content = (
                          <>
                            <div className={styles.itemTop}>
                              <span className={`${styles.statusBadge} ${statusClass}`}>
                                {STATUS_LABELS[item.status]}
                              </span>
                              <span className={styles.categoryTag}>
                                · {CATEGORY_LABELS[item.category]} ·
                              </span>
                              <strong className={styles.itemTitle}>{item.title}</strong>
                            </div>
                            <p className={styles.itemDetails}>{item.details}</p>
                          </>
                        );

                        return (
                          <li key={item.id} className={styles.itemRow}>
                            {item.studentTarget ? (
                              <button
                                type="button"
                                className={styles.itemButton}
                                onClick={() => {
                                  onSelectStudentTarget(item.studentTarget!);
                                }}
                                title="Selecionar e centralizar elemento no canvas"
                              >
                                {content}
                              </button>
                            ) : (
                              <div className={styles.itemStatic}>{content}</div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              ) : (
                <p className={styles.emptyState}>
                  Selecione um gabarito acima (embutido, outra aba aberta ou arquivo .nexoer.json)
                  para gerar o relatório de conferência.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
