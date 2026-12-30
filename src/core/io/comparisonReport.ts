import { escapeMarkdownSingleLine } from './dataDictionary.ts';
import type {
  ComparisonCategory,
  ComparisonStatus,
  DiagramComparisonReport,
} from '../semantics/comparator.ts';

const CATEGORY_LABELS: Record<ComparisonCategory, string> = {
  entity: 'Entidades',
  attribute: 'Atributos e Chaves',
  relationship: 'Relacionamentos e Cardinalidades',
  specialization: 'Especializações e Generalizações',
};

const STATUS_LABELS: Record<ComparisonStatus, string> = {
  match: 'Compatível',
  partial: 'Parcial',
  missing: 'Ausente',
  extra: 'Adicional',
};

export interface RenderComparisonReportOptions {
  readonly exerciseTitle?: string;
}

/**
 * Gera um relatório de conferência didática em Markdown para feedback no Moodle/Classroom.
 */
export function renderComparisonReportMarkdown(
  report: DiagramComparisonReport,
  options: RenderComparisonReportOptions = {},
): string {
  const lines: string[] = [];

  const title = options.exerciseTitle
    ? `Relatório de Conferência — ${escapeMarkdownSingleLine(options.exerciseTitle)}`
    : `Relatório de Conferência — ${escapeMarkdownSingleLine(report.studentDiagramName)}`;

  lines.push(`# ${title}`);
  lines.push('');
  lines.push(
    '> **Verificação auxiliar:** modelagem conceitual admite soluções equivalentes válidas. Use este relatório como apoio à revisão pedagógica, não como nota automática absoluta.',
  );
  lines.push('');
  lines.push(`- **Modelo analisado:** ${escapeMarkdownSingleLine(report.studentDiagramName)}`);
  lines.push(`- **Gabarito de referência:** ${escapeMarkdownSingleLine(report.referenceDiagramName)}`);
  lines.push(`- **Aderência estrutural de referência:** ${report.adherencePercent}%`);
  lines.push(
    `- **Alertas do validador didático no modelo analisado:** ${report.studentValidationCount}`,
  );
  if (report.referenceValidationCount > 0) {
    lines.push(
      `- **Nota sobre o gabarito:** o diagrama de referência possui ${report.referenceValidationCount} alerta(s) no validador didático.`,
    );
  }
  lines.push('');

  lines.push('## Resumo por categoria');
  lines.push('');
  lines.push('| Categoria | Esperados | Compatíveis | Parciais | Ausentes | Adicionais |');
  lines.push('| :--- | :---: | :---: | :---: | :---: | :---: |');
  const categories: readonly [string, typeof report.summary.entities][] = [
    ['Entidades', report.summary.entities],
    ['Atributos e Chaves', report.summary.attributes],
    ['Relacionamentos', report.summary.relationships],
    ['Especializações', report.summary.specializations],
  ];
  for (const [label, stats] of categories) {
    lines.push(
      `| ${label} | ${stats.expected} | ${stats.matched} | ${stats.partial} | ${stats.missing} | ${stats.extra} |`,
    );
  }
  lines.push('');

  const orderedCategories: readonly ComparisonCategory[] = [
    'entity',
    'attribute',
    'relationship',
    'specialization',
  ];

  lines.push('## Detalhamento');
  lines.push('');

  for (const category of orderedCategories) {
    const catItems = report.items.filter((item) => item.category === category);
    if (catItems.length === 0) continue;

    lines.push(`### ${CATEGORY_LABELS[category]}`);
    lines.push('');
    for (const item of catItems) {
      lines.push(
        `- **[${STATUS_LABELS[item.status]}] ${escapeMarkdownSingleLine(item.title)}:** ${escapeMarkdownSingleLine(item.details)}`,
      );
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
