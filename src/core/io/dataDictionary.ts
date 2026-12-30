import {
  formatCardinality,
  getAttributesOf,
  getCanvasNotes,
  getEntityById,
  getRelationshipById,
  type ConceptualAttribute,
  type ConceptualDiagram,
  type EntityKind,
} from '../model/diagram.ts';
import { readRelationshipCardinalities } from '../semantics/cardinalityReader.ts';

const ENTITY_KIND_LABELS: Record<EntityKind, string> = {
  strong: 'Forte',
  weak: 'Fraca',
  associative: 'Associativa',
};

/**
 * Escapa texto para uso seguro dentro de células de tabela Markdown (sem quebrar colunas nem injetar links/HTML).
 */
export function escapeMarkdownCell(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '\\|')
    .replace(/([\[\]`*_~!])/g, '\\$1')
    .replace(/\r\n?|\n/g, '<br>');
}

export function escapeMarkdownSingleLine(value: string): string {
  return value
    .replace(/\r\n?|\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\[\]`*_~!])/g, '\\$1');
}

function escapeMarkdownBlockLine(line: string): string {
  const escaped = line
    .trimStart()
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '\\|')
    .replace(/([\[\]`*_~!])/g, '\\$1');
  return escaped
    .replace(/^(#{1,6}(?:\s|$)|[-+=]+)/, '\\$1')
    .replace(/^(\d+)([.)](?:\s|$))/, '$1\\$2');
}

function escapeMarkdownListText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(escapeMarkdownBlockLine)
    .join('<br>');
}

export function escapeMarkdownParagraph(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(escapeMarkdownBlockLine)
    .join('\n');
}

function formatAttributeCardinality(attr: ConceptualAttribute): string {
  if (attr.isOptional && attr.isMultivalued) return '(0,n)';
  if (attr.isOptional) return '(0,1)';
  if (attr.isMultivalued) return '(1,n)';
  return '(1,1)';
}

function formatAttributeProperties(
  diagram: ConceptualDiagram,
  attr: ConceptualAttribute,
): string {
  const tags: string[] = [];
  if (attr.isIdentifier) tags.push('Identificador (●)');
  if (attr.isPartialKey) tags.push('Chave parcial');
  if (getAttributesOf(diagram, attr.id, 'attribute').length > 0) tags.push('Composto');
  if (attr.isDerived) tags.push('Derivado');
  if (tags.length === 0) tags.push('Simples');
  return tags.join(', ');
}

function renderAttributeRows(
  diagram: ConceptualDiagram,
  ownerId: string,
  ownerKind: 'entity' | 'relationship' | 'attribute',
  depth = 0,
  visited = new Set<string>(),
): string[] {
  const rows: string[] = [];
  const attrs = getAttributesOf(diagram, ownerId, ownerKind);
  for (const attr of attrs) {
    if (visited.has(attr.id)) continue;
    visited.add(attr.id);

    const prefix = depth > 0 ? `${'&nbsp;&nbsp;'.repeat(depth)}↳ ` : '';
    const nameCell = `${prefix}${escapeMarkdownCell(attr.name)}`;
    const propsCell = escapeMarkdownCell(formatAttributeProperties(diagram, attr));
    const cardCell = formatAttributeCardinality(attr);
    const notesCell = attr.notes ? escapeMarkdownCell(attr.notes) : '—';
    rows.push(`| ${nameCell} | ${propsCell} | ${cardCell} | ${notesCell} |`);

    rows.push(...renderAttributeRows(diagram, attr.id, 'attribute', depth + 1, visited));
  }
  return rows;
}

/**
 * Gera um Dicionário de Dados completo em Markdown a partir do modelo conceitual EER.
 */
export function renderDataDictionaryMarkdown(diagram: ConceptualDiagram): string {
  const lines: string[] = [];
  const canvasNotes = getCanvasNotes(diagram);

  lines.push(`# Dicionário de Dados — ${escapeMarkdownSingleLine(diagram.name)}`);
  lines.push('');

  if (diagram.exercise) {
    lines.push(`> **Exercício:** ${escapeMarkdownSingleLine(diagram.exercise.title)}`);
    if (diagram.exercise.author) {
      lines.push(`> **Autor / Disciplina:** ${escapeMarkdownSingleLine(diagram.exercise.author)}`);
    }
    lines.push('');
    lines.push(escapeMarkdownParagraph(diagram.exercise.prompt));
    lines.push('');
  }

  if (diagram.notes) {
    lines.push(escapeMarkdownParagraph(diagram.notes));
    lines.push('');
  }

  lines.push('## 1. Resumo do Modelo');
  lines.push('');
  lines.push(`- **Entidades:** ${diagram.entities.length}`);
  lines.push(`- **Relacionamentos:** ${diagram.relationships.length}`);
  lines.push(`- **Atributos:** ${diagram.attributes.length}`);
  lines.push(`- **Especializações e Generalizações:** ${diagram.specializations.length}`);
  if (canvasNotes.length > 0) {
    lines.push(`- **Notas do Diagrama:** ${canvasNotes.length}`);
  }
  lines.push('');

  lines.push('## 2. Entidades');
  lines.push('');
  if (diagram.entities.length === 0) {
    lines.push('_Nenhuma entidade cadastrada neste diagrama._');
    lines.push('');
  } else {
    for (const entity of diagram.entities) {
      let kindLabel = ENTITY_KIND_LABELS[entity.kind];
      if (entity.kind === 'associative' && entity.associatedRelationshipId) {
        const linkedRel = getRelationshipById(diagram, entity.associatedRelationshipId);
        if (linkedRel) {
          kindLabel = `${kindLabel} (encapsula "${escapeMarkdownSingleLine(linkedRel.name)}")`;
        }
      }

      lines.push(`### ${escapeMarkdownSingleLine(entity.name)}`);
      lines.push('');
      lines.push(`- **Tipo:** ${kindLabel}`);
      if (entity.notes) {
        lines.push(`- **Observações:** ${escapeMarkdownListText(entity.notes)}`);
      }
      lines.push('');

      const attrRows = renderAttributeRows(diagram, entity.id, 'entity');
      if (attrRows.length === 0) {
        lines.push('_Sem atributos definidos._');
        lines.push('');
      } else {
        lines.push('| Atributo | Propriedades | Cardinalidade | Observações |');
        lines.push('| :--- | :--- | :---: | :--- |');
        lines.push(...attrRows);
        lines.push('');
      }
    }
  }

  lines.push('## 3. Relacionamentos');
  lines.push('');
  if (diagram.relationships.length === 0) {
    lines.push('_Nenhum relacionamento cadastrado neste diagrama._');
    lines.push('');
  } else {
    for (const rel of diagram.relationships) {
      lines.push(`### ${escapeMarkdownSingleLine(rel.name)}`);
      lines.push('');
      lines.push(`- **Tipo:** ${rel.identifying ? 'Identificador (entidade fraca)' : 'Normal'}`);
      if (rel.notes) {
        lines.push(`- **Observações:** ${escapeMarkdownListText(rel.notes)}`);
      }

      if (rel.connections.length > 0) {
        const participants = rel.connections.map((conn) => {
          const ent = getEntityById(diagram, conn.entityId);
          const entName = escapeMarkdownSingleLine(ent?.name ?? conn.entityId);
          const rolePart = conn.role ? ` _(${escapeMarkdownSingleLine(conn.role)})_` : '';
          return `${entName} ${formatCardinality(conn.cardinality)}${rolePart}`;
        });
        lines.push(`- **Participantes:** ${participants.join(' · ')}`);
      }

      const reading = readRelationshipCardinalities(diagram, rel.id);
      if (reading && reading.sentences.length > 0) {
        lines.push('- **Leitura Heuser:**');
        for (const sentence of reading.sentences) {
          lines.push(`  - ${escapeMarkdownSingleLine(sentence)}`);
        }
      }
      lines.push('');

      const relAttrRows = renderAttributeRows(diagram, rel.id, 'relationship');
      if (relAttrRows.length > 0) {
        lines.push('| Atributo do relacionamento | Propriedades | Cardinalidade | Observações |');
        lines.push('| :--- | :--- | :---: | :--- |');
        lines.push(...relAttrRows);
        lines.push('');
      }
    }
  }

  if (diagram.specializations.length > 0) {
    lines.push('## 4. Especializações e Generalizações');
    lines.push('');
    for (const spec of diagram.specializations) {
      const parent = getEntityById(diagram, spec.parentEntityId);
      const parentName = escapeMarkdownSingleLine(parent?.name ?? spec.parentEntityId);
      const children = spec.childEntityIds.map((id) =>
        escapeMarkdownSingleLine(getEntityById(diagram, id)?.name ?? id),
      );
      const totalLabel = spec.total ? 'Total (t)' : 'Parcial (p)';
      const disjointLabel = spec.disjoint ? 'Exclusiva (e)' : 'Sobreposta (s)';

      lines.push(`- **${parentName}** → ${children.length > 0 ? children.join(', ') : '_sem subtipos_'} — ${totalLabel}, ${disjointLabel}`);
      if (spec.notes) {
        lines.push(`  - **Observações:** ${escapeMarkdownListText(spec.notes)}`);
      }
    }
    lines.push('');
  }

  if (canvasNotes.length > 0) {
    const sectionNum = diagram.specializations.length > 0 ? 5 : 4;
    lines.push(`## ${sectionNum}. Notas do Diagrama`);
    lines.push('');
    for (let i = 0; i < canvasNotes.length; i++) {
      lines.push(`${i + 1}. ${escapeMarkdownListText(canvasNotes[i]!.text)}`);
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
