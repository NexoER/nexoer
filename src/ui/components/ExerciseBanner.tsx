import { useId } from 'react';
import type { ConceptualExercise } from '../../core/index.ts';
import styles from './ExerciseBanner.module.css';

export interface ExerciseBannerProps {
  readonly exercise: ConceptualExercise;
  readonly expanded: boolean;
  readonly onToggleExpanded: () => void;
  readonly onOpenCompare: () => void;
  readonly onOpenManage: () => void;
}

/**
 * Faixa discreta e recolhível exibida acima do canvas quando a aba ativa possui um exercício.
 * Renderiza título, autor e enunciado estritamente como texto puro (sem HTML/Markdown interpretado).
 */
export function ExerciseBanner({
  exercise,
  expanded,
  onToggleExpanded,
  onOpenCompare,
  onOpenManage,
}: ExerciseBannerProps) {
  const promptId = useId();
  const modeLabel =
    exercise.mode === 'self-study' ? 'Autoavaliação' : 'Exercício';
  const compareLabel =
    exercise.referenceDiagram !== undefined ? 'Conferir com gabarito' : 'Comparar com gabarito';

  return (
    <section
      className={styles.banner}
      aria-label={`Enunciado do exercício: ${exercise.title}`}
    >
      <div className={styles.header}>
        <div className={styles.meta}>
          <span
            className={`${styles.modeBadge} ${
              exercise.mode === 'self-study' ? styles.modeSelfStudy : styles.modeAssessment
            }`}
          >
            {modeLabel}
          </span>
          <strong className={styles.title} title={exercise.title}>
            {exercise.title}
          </strong>
          {exercise.author && (
            <span className={styles.author} title={exercise.author}>
              · {exercise.author}
            </span>
          )}
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.button}
            aria-expanded={expanded}
            aria-controls={promptId}
            onClick={onToggleExpanded}
          >
            {expanded ? 'Recolher enunciado' : 'Ver enunciado'}
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonPrimary}`}
            onClick={onOpenCompare}
          >
            {compareLabel}
          </button>
          <button
            type="button"
            className={styles.button}
            onClick={onOpenManage}
          >
            Gerenciar
          </button>
        </div>
      </div>

      {expanded && (
        <div id={promptId} className={styles.promptBody}>
          <p className={styles.promptText}>{exercise.prompt}</p>
        </div>
      )}
    </section>
  );
}
