import {
  getEntityById,
  getRelationshipById,
  type Cardinality,
  type ConceptualDiagram,
  type ConceptualEntity,
  type RelationshipConnection,
} from '../model/diagram.ts';

export interface CardinalityReading {
  readonly relationshipId: string;
  readonly relationshipName: string;
  readonly sentences: readonly string[];
}

interface ResolvedConnection {
  readonly connection: RelationshipConnection;
  readonly entity: ConceptualEntity;
}

/**
 * Converte um par (min, max) em descrição natural em português (padrão Heuser).
 */
export function describeCardinality(cardinality: Cardinality): string {
  const key = `${cardinality.min},${cardinality.max}`;
  switch (key) {
    case '0,1':
      return 'no máximo 1 ocorrência';
    case '1,1':
      return '1 única ocorrência';
    case '0,n':
      return 'nenhuma ou várias ocorrências';
    case '1,n':
      return '1 ou mais ocorrências';
    default:
      return `${cardinality.min} a ${cardinality.max} ocorrências`;
  }
}

function formatParticipantLabel(resolved: ResolvedConnection): string {
  const role = resolved.connection.role?.trim();
  return role ? `${resolved.entity.name} (como ${role})` : resolved.entity.name;
}

function formatPortugueseList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} e ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

function formatBinarySentence(
  subjectLabel: string,
  relName: string,
  targetCardinality: Cardinality,
  targetLabel: string,
): string {
  const key = `${targetCardinality.min},${targetCardinality.max}`;
  switch (key) {
    case '0,1':
      return `Cada ocorrência de ${subjectLabel} pode estar associada a no máximo 1 ocorrência de ${targetLabel} em "${relName}".`;
    case '1,1':
      return `Cada ocorrência de ${subjectLabel} está associada, obrigatoriamente, a 1 única ocorrência de ${targetLabel} em "${relName}".`;
    case '0,n':
      return `Cada ocorrência de ${subjectLabel} pode estar associada a várias ocorrências (ou a nenhuma) de ${targetLabel} em "${relName}".`;
    case '1,n':
      return `Cada ocorrência de ${subjectLabel} está associada, obrigatoriamente, a 1 ou mais ocorrências de ${targetLabel} em "${relName}".`;
    default:
      return `Cada ocorrência de ${subjectLabel} associa-se a ${describeCardinality(targetCardinality)} de ${targetLabel} em "${relName}".`;
  }
}

function formatNarySentence(
  others: string,
  relName: string,
  targetCardinality: Cardinality,
  targetLabel: string,
): string {
  const key = `${targetCardinality.min},${targetCardinality.max}`;
  switch (key) {
    case '0,1':
      return `Para cada combinação de ${others}, "${relName}" pode associar no máximo 1 ocorrência de ${targetLabel}.`;
    case '1,1':
      return `Para cada combinação de ${others}, "${relName}" associa, obrigatoriamente, 1 única ocorrência de ${targetLabel}.`;
    case '0,n':
      return `Para cada combinação de ${others}, "${relName}" pode associar várias ocorrências (ou nenhuma) de ${targetLabel}.`;
    case '1,n':
      return `Para cada combinação de ${others}, "${relName}" associa, obrigatoriamente, 1 ou mais ocorrências de ${targetLabel}.`;
    default:
      return `Para cada combinação de ${others}, "${relName}" associa ${describeCardinality(targetCardinality)} de ${targetLabel}.`;
  }
}

/**
 * Gera frases naturais para um relacionamento seguindo a convenção Heuser (look-across).
 */
export function readRelationshipCardinalities(
  diagram: ConceptualDiagram,
  relationshipId: string,
): CardinalityReading | undefined {
  const relationship = getRelationshipById(diagram, relationshipId);
  if (!relationship) {
    return undefined;
  }

  const resolved: ResolvedConnection[] = [];
  for (const connection of relationship.connections) {
    const entity = getEntityById(diagram, connection.entityId);
    if (entity) {
      resolved.push({ connection, entity });
    }
  }

  if (resolved.length < 2) {
    return {
      relationshipId: relationship.id,
      relationshipName: relationship.name,
      sentences: [],
    };
  }

  if (resolved.length === 2) {
    const [first, second] = resolved as [ResolvedConnection, ResolvedConnection];
    const isUnroledSelfRel =
      first.entity.id === second.entity.id &&
      !first.connection.role?.trim() &&
      !second.connection.role?.trim();
    const labelFirst = isUnroledSelfRel
      ? `${first.entity.name} (1ª participação)`
      : formatParticipantLabel(first);
    const labelSecond = isUnroledSelfRel
      ? `${second.entity.name} (2ª participação)`
      : formatParticipantLabel(second);

    return {
      relationshipId: relationship.id,
      relationshipName: relationship.name,
      sentences: [
        formatBinarySentence(labelFirst, relationship.name, second.connection.cardinality, labelSecond),
        formatBinarySentence(labelSecond, relationship.name, first.connection.cardinality, labelFirst),
      ],
    };
  }

  const sentences = resolved.map((target, index) => {
    const others = formatPortugueseList(
      resolved
        .filter((_, otherIndex) => otherIndex !== index)
        .map(formatParticipantLabel),
    );
    const targetLabel = formatParticipantLabel(target);
    return formatNarySentence(others, relationship.name, target.connection.cardinality, targetLabel);
  });

  return {
    relationshipId: relationship.id,
    relationshipName: relationship.name,
    sentences,
  };
}

/**
 * Gera leituras em frase natural para todos os relacionamentos completos do diagrama.
 */
export function readDiagramCardinalities(
  diagram: ConceptualDiagram,
): readonly CardinalityReading[] {
  const readings: CardinalityReading[] = [];
  for (const relationship of diagram.relationships) {
    const reading = readRelationshipCardinalities(diagram, relationship.id);
    if (reading && reading.sentences.length > 0) {
      readings.push(reading);
    }
  }
  return readings;
}
