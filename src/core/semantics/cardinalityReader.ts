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
 * Converte um par (min, max) em descrição natural em português.
 */
export function describeCardinality(cardinality: Cardinality): string {
  const key = `${cardinality.min},${cardinality.max}`;
  switch (key) {
    case '0,1':
      return 'zero ou um';
    case '1,1':
      return 'exatamente um';
    case '0,n':
      return 'zero ou vários';
    case '1,n':
      return 'um ou vários';
    default:
      return `${cardinality.min} a ${cardinality.max}`;
  }
}

function formatParticipantLabel(resolved: ResolvedConnection): string {
  const role = resolved.connection.role?.trim();
  return role ? `${resolved.entity.name} (como ${role})` : resolved.entity.name;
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
    const labelFirst = formatParticipantLabel(first);
    const labelSecond = formatParticipantLabel(second);

    return {
      relationshipId: relationship.id,
      relationshipName: relationship.name,
      sentences: [
        `Cada ${labelFirst} participa de "${relationship.name}" com ${describeCardinality(second.connection.cardinality)} ${labelSecond}.`,
        `Cada ${labelSecond} participa de "${relationship.name}" com ${describeCardinality(first.connection.cardinality)} ${labelFirst}.`,
      ],
    };
  }

  const sentences = resolved.map((target, index) => {
    const others = resolved
      .filter((_, otherIndex) => otherIndex !== index)
      .map(formatParticipantLabel)
      .join(' e ');
    const targetLabel = formatParticipantLabel(target);
    return `Para cada combinação de ${others}, "${relationship.name}" associa ${describeCardinality(target.connection.cardinality)} ${targetLabel}.`;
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
