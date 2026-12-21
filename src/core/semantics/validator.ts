import {
  getAttributesOf,
  getConnectionsOfEntity,
  getEntityById,
  getIdentifierAttributes,
  getRelationshipById,
  type ConceptualAttribute,
  type ConceptualDiagram,
} from '../model/diagram.ts';

export type ValidationSeverity = 'error' | 'warning' | 'info';
export type ValidationTargetKind =
  | 'diagram'
  | 'entity'
  | 'relationship'
  | 'attribute'
  | 'specialization';

export interface ValidationIssue {
  readonly id: string;
  readonly code: string;
  readonly severity: ValidationSeverity;
  readonly targetKind: ValidationTargetKind;
  readonly targetId: string;
  readonly title: string;
  readonly explanation: string;
  readonly suggestion: string;
}

const SEVERITY_ORDER: Record<ValidationSeverity, number> = {
  error: 0,
  warning: 1,
  info: 2,
};

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase('pt-BR');
}

function collectSubtypeEntityIds(diagram: ConceptualDiagram): ReadonlySet<string> {
  const parentsByChild = new Map<string, string[]>();
  const allSubtypes = new Set<string>();
  for (const spec of diagram.specializations) {
    for (const childId of spec.childEntityIds) {
      if (childId === spec.parentEntityId) continue;
      allSubtypes.add(childId);
      const list = parentsByChild.get(childId) ?? [];
      list.push(spec.parentEntityId);
      parentsByChild.set(childId, list);
    }
  }

  // Só considera herança válida se houver caminho acíclico até uma superentidade raiz (não-subtipo) ou com identificador próprio
  const inherits = new Set<string>();
  for (const childId of allSubtypes) {
    const visited = new Set<string>([childId]);
    const queue = [...(parentsByChild.get(childId) ?? [])];
    while (queue.length > 0) {
      const parentId = queue.shift()!;
      if (visited.has(parentId)) continue;
      visited.add(parentId);
      if (!allSubtypes.has(parentId) || getIdentifierAttributes(diagram, parentId).length > 0) {
        inherits.add(childId);
        break;
      }
      for (const grandParentId of parentsByChild.get(parentId) ?? []) {
        if (!visited.has(grandParentId)) queue.push(grandParentId);
      }
    }
  }
  return inherits;
}

function hasAcyclicStrongOwner(diagram: ConceptualDiagram, weakEntityId: string): boolean {
  const visited = new Set<string>([weakEntityId]);
  const queue: string[] = [weakEntityId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const identifyingRefs = getConnectionsOfEntity(diagram, currentId).filter(
      (ref) => ref.relationship.identifying,
    );
    for (const ref of identifyingRefs) {
      for (const conn of ref.relationship.connections) {
        if (conn.entityId === currentId) continue;
        if (conn.cardinality.min !== '1' || conn.cardinality.max !== '1') continue;
        const owner = getEntityById(diagram, conn.entityId);
        if (!owner) continue;
        if (owner.kind === 'strong' || owner.kind === 'associative') {
          return true;
        }
        if (owner.kind === 'weak' && !visited.has(owner.id)) {
          visited.add(owner.id);
          queue.push(owner.id);
        }
      }
    }
  }

  return false;
}

function validateEntities(diagram: ConceptualDiagram, issues: ValidationIssue[]): void {
  const subtypes = collectSubtypeEntityIds(diagram);
  const byName = new Map<string, string[]>();

  for (const entity of diagram.entities) {
    const key = normalizeName(entity.name);
    if (key) {
      const list = byName.get(key) ?? [];
      list.push(entity.id);
      byName.set(key, list);
    }

    if (entity.kind === 'strong') {
      const hasIdentifier = getIdentifierAttributes(diagram, entity.id).length > 0;
      const inheritsIdentifier = subtypes.has(entity.id);
      if (!hasIdentifier && !inheritsIdentifier) {
        issues.push({
          id: `STRONG_ENTITY_NO_IDENTIFIER:${entity.id}`,
          code: 'STRONG_ENTITY_NO_IDENTIFIER',
          severity: 'warning',
          targetKind: 'entity',
          targetId: entity.id,
          title: `Entidade "${entity.name}" sem identificador`,
          explanation:
            'Toda entidade forte precisa de ao menos um atributo identificador (●) para distinguir suas ocorrências, salvo quando herda a chave de uma superentidade.',
          suggestion: `Adicione um atributo identificador em "${entity.name}" ou marque um atributo existente como identificador.`,
        });
      }
    }

    if (entity.kind === 'weak') {
      const connections = getConnectionsOfEntity(diagram, entity.id);
      const identifyingRefs = connections.filter((ref) => ref.relationship.identifying);
      if (identifyingRefs.length === 0) {
        issues.push({
          id: `WEAK_ENTITY_NO_IDENTIFYING_REL:${entity.id}`,
          code: 'WEAK_ENTITY_NO_IDENTIFYING_REL',
          severity: 'error',
          targetKind: 'entity',
          targetId: entity.id,
          title: `Entidade fraca "${entity.name}" sem relacionamento identificador`,
          explanation:
            'Uma entidade fraca depende de uma entidade forte para existir e precisa estar ligada a um relacionamento identificador.',
          suggestion: `Conecte "${entity.name}" a um relacionamento e marque o relacionamento como identificador.`,
        });
      } else {
        const hasDirectOwner = identifyingRefs.some((ref) =>
          ref.relationship.connections.some((conn) => {
            if (conn.entityId === entity.id) return false;
            const owner = getEntityById(diagram, conn.entityId);
            return (
              owner !== undefined &&
              conn.cardinality.min === '1' &&
              conn.cardinality.max === '1'
            );
          }),
        );
        if (!hasDirectOwner) {
          issues.push({
            id: `WEAK_ENTITY_OWNER_CARDINALITY:${entity.id}`,
            code: 'WEAK_ENTITY_OWNER_CARDINALITY',
            severity: 'warning',
            targetKind: 'entity',
            targetId: entity.id,
            title: `Entidade fraca "${entity.name}" sem proprietária (1,1)`,
            explanation:
              'Na notação Heuser, cada ocorrência da entidade fraca pertence a exatamente uma entidade proprietária, indicada por cardinalidade (1,1) na ponta da proprietária.',
            suggestion: `Conecte o relacionamento identificador de "${entity.name}" a uma entidade proprietária com cardinalidade (1,1).`,
          });
        } else if (!hasAcyclicStrongOwner(diagram, entity.id)) {
          issues.push({
            id: `WEAK_ENTITY_NO_IDENTIFYING_REL:${entity.id}`,
            code: 'WEAK_ENTITY_NO_IDENTIFYING_REL',
            severity: 'error',
            targetKind: 'entity',
            targetId: entity.id,
            title: `Entidade fraca "${entity.name}" em ciclo sem entidade forte proprietária`,
            explanation:
              'Uma cadeia de entidades fracas precisa terminar em uma entidade forte ou associativa que forneça a chave primária raiz — entidades fracas não podem depender apenas umas das outras em ciclo.',
            suggestion: `Torne uma das entidades proprietárias forte ou conecte "${entity.name}" a uma entidade forte com cardinalidade (1,1).`,
          });
        }
      }

      const hasPartialKey = getAttributesOf(diagram, entity.id, 'entity').some(
        (attr) => attr.isPartialKey,
      );
      if (!hasPartialKey) {
        issues.push({
          id: `WEAK_ENTITY_NO_PARTIAL_KEY:${entity.id}`,
          code: 'WEAK_ENTITY_NO_PARTIAL_KEY',
          severity: 'warning',
          targetKind: 'entity',
          targetId: entity.id,
          title: `Entidade fraca "${entity.name}" sem chave parcial`,
          explanation:
            'Entidades fracas costumam usar uma chave parcial (discriminador) para diferenciar registros ligados à mesma entidade proprietária.',
          suggestion: `Marque um atributo de "${entity.name}" como chave parcial (ex.: numeroItem).`,
        });
      }
    }

    if (entity.kind === 'associative') {
      const linked = entity.associatedRelationshipId
        ? getRelationshipById(diagram, entity.associatedRelationshipId)
        : undefined;
      if (!linked) {
        issues.push({
          id: `ASSOCIATIVE_ENTITY_NO_REL:${entity.id}`,
          code: 'ASSOCIATIVE_ENTITY_NO_REL',
          severity: 'error',
          targetKind: 'entity',
          targetId: entity.id,
          title: `Entidade associativa "${entity.name}" sem relacionamento ligado`,
          explanation:
            'Uma entidade associativa encapsula um relacionamento existente para que ele possa participar de outros relacionamentos.',
          suggestion: `Associe "${entity.name}" a um relacionamento válido do diagrama.`,
        });
      } else {
        const duplicateOwners = diagram.entities.filter(
          (other) =>
            other.kind === 'associative' &&
            other.associatedRelationshipId === linked.id,
        );
        if (duplicateOwners.length > 1) {
          issues.push({
            id: `DUPLICATE_ASSOCIATIVE_RELATIONSHIP:${entity.id}`,
            code: 'DUPLICATE_ASSOCIATIVE_RELATIONSHIP',
            severity: 'error',
            targetKind: 'entity',
            targetId: entity.id,
            title: `Relacionamento "${linked.name}" encapsulado por múltiplas associativas`,
            explanation:
              'Na notação Heuser, cada relacionamento pode ser encapsulado por no máximo uma entidade associativa.',
            suggestion: `Remova a associação duplicada em "${entity.name}" ou vincule-a a outro relacionamento.`,
          });
        }
        if (linked.connections.some((conn) => conn.entityId === entity.id)) {
          issues.push({
            id: `ASSOCIATIVE_SELF_CONNECTION:${entity.id}`,
            code: 'ASSOCIATIVE_SELF_CONNECTION',
            severity: 'error',
            targetKind: 'entity',
            targetId: entity.id,
            title: `Associativa "${entity.name}" ligada ao próprio relacionamento "${linked.name}"`,
            explanation:
              'Uma entidade associativa representa o próprio relacionamento que encapsula e deve conectar-se apenas a outros relacionamentos.',
            suggestion: `Desconecte "${entity.name}" das ligações diretas de "${linked.name}".`,
          });
        }
      }
    }
  }

  for (const [, entityIds] of byName) {
    if (entityIds.length < 2) continue;
    for (const entityId of entityIds) {
      const entity = diagram.entities.find((e) => e.id === entityId)!;
      issues.push({
        id: `DUPLICATE_ENTITY_NAME:${entityId}`,
        code: 'DUPLICATE_ENTITY_NAME',
        severity: 'error',
        targetKind: 'entity',
        targetId: entityId,
        title: `Nome de entidade duplicado: "${entity.name}"`,
        explanation:
          'Entidades com o mesmo nome no diagrama causam ambiguidade na leitura e na conversão para tabelas.',
        suggestion: `Renomeie "${entity.name}" para um nome único no modelo.`,
      });
    }
  }
}

function validateRelationships(diagram: ConceptualDiagram, issues: ValidationIssue[]): void {
  for (const rel of diagram.relationships) {
    if (rel.connections.length < 2) {
      issues.push({
        id: `RELATIONSHIP_TOO_FEW_CONNECTIONS:${rel.id}`,
        code: 'RELATIONSHIP_TOO_FEW_CONNECTIONS',
        severity: 'error',
        targetKind: 'relationship',
        targetId: rel.id,
        title: `Relacionamento "${rel.name}" com menos de duas ligações`,
        explanation:
          'Um relacionamento liga pelo menos duas pontas de entidade (mesmo em auto-relacionamentos, são duas ligações com a mesma entidade).',
        suggestion: `Conecte pelo menos duas pontas de entidade ao relacionamento "${rel.name}".`,
      });
    }

    if (rel.identifying && rel.connections.length >= 2) {
      const hasWeakParticipant = rel.connections.some(
        (conn) => getEntityById(diagram, conn.entityId)?.kind === 'weak',
      );
      if (!hasWeakParticipant) {
        issues.push({
          id: `IDENTIFYING_RELATIONSHIP_WITHOUT_WEAK_ENTITY:${rel.id}`,
          code: 'IDENTIFYING_RELATIONSHIP_WITHOUT_WEAK_ENTITY',
          severity: 'warning',
          targetKind: 'relationship',
          targetId: rel.id,
          title: `Relacionamento identificador "${rel.name}" sem entidade fraca`,
          explanation:
            'O losango duplo (relacionamento identificador) existe para fornecer a chave primária de uma entidade proprietária a uma entidade fraca.',
          suggestion: `Desmarque "Relacionamento identificador" em "${rel.name}" ou marque a entidade dependente como fraca.`,
        });
      }
    }

    const countsByEntity = new Map<string, number>();
    for (const conn of rel.connections) {
      countsByEntity.set(conn.entityId, (countsByEntity.get(conn.entityId) ?? 0) + 1);
    }

    const repeatedEntityIds = new Set(
      [...countsByEntity.entries()].filter(([, count]) => count > 1).map(([id]) => id),
    );

    if (repeatedEntityIds.size > 0) {
      const missingRole = rel.connections.some(
        (conn) => repeatedEntityIds.has(conn.entityId) && !conn.role?.trim(),
      );
      if (missingRole) {
        issues.push({
          id: `SELF_RELATIONSHIP_NO_ROLES:${rel.id}`,
          code: 'SELF_RELATIONSHIP_NO_ROLES',
          severity: 'info',
          targetKind: 'relationship',
          targetId: rel.id,
          title: `Auto-relacionamento "${rel.name}" sem papéis`,
          explanation:
            'Quando uma entidade se relaciona com ela mesma, definir papéis em cada ponta evita confusão ao ler as cardinalidades.',
          suggestion: `Informe o papel (ex.: "gerente" e "subordinado") em todas as pontas repetidas de "${rel.name}".`,
        });
      }
    }
  }
}

function validateAttributes(diagram: ConceptualDiagram, issues: ValidationIssue[]): void {
  const byOwnerAndName = new Map<string, ConceptualAttribute[]>();

  for (const attr of diagram.attributes) {
    const ownerEntity =
      attr.ownerKind === 'entity' ? getEntityById(diagram, attr.ownerId) : undefined;

    if (attr.isIdentifier) {
      if (attr.ownerKind !== 'entity' || ownerEntity?.kind === 'weak') {
        issues.push({
          id: `INVALID_IDENTIFIER_OWNER:${attr.id}`,
          code: 'INVALID_IDENTIFIER_OWNER',
          severity: 'warning',
          targetKind: 'attribute',
          targetId: attr.id,
          title: `Identificador "${attr.name}" em elemento não adequado`,
          explanation:
            'Atributos identificadores completos (●) pertencem a entidades fortes ou associativas. Entidades fracas usam chave parcial, e relacionamentos/sub-atributos não possuem chave própria.',
          suggestion:
            ownerEntity?.kind === 'weak'
              ? `Troque "${attr.name}" para chave parcial ou torne "${ownerEntity.name}" uma entidade forte.`
              : `Desmarque "Identificador" em "${attr.name}".`,
        });
      }

      if (attr.isPartialKey || attr.isOptional || attr.isMultivalued || attr.isDerived) {
        issues.push({
          id: `CONFLICTING_IDENTIFIER_FLAGS:${attr.id}`,
          code: 'CONFLICTING_IDENTIFIER_FLAGS',
          severity: 'warning',
          targetKind: 'attribute',
          targetId: attr.id,
          title: `Identificador "${attr.name}" com propriedade incompatível`,
          explanation:
            'Um atributo identificador (●) deve ser obrigatório, monovalorado e armazenado — não pode ser opcional, multivalorado, derivado ou chave parcial ao mesmo tempo.',
          suggestion: `Mantenha apenas "Identificador" marcado em "${attr.name}".`,
        });
      }
    }

    if (!attr.isIdentifier && attr.isPartialKey && (attr.isOptional || attr.isMultivalued || attr.isDerived)) {
      issues.push({
        id: `CONFLICTING_PARTIAL_KEY_FLAGS:${attr.id}`,
        code: 'CONFLICTING_PARTIAL_KEY_FLAGS',
        severity: 'warning',
        targetKind: 'attribute',
        targetId: attr.id,
        title: `Chave parcial "${attr.name}" com propriedade incompatível`,
        explanation:
          'A chave parcial de uma entidade fraca ajuda a identificá-la: ela é sempre obrigatória e monovalorada (1,1), e não pode ser derivada.',
        suggestion: `Deixe "${attr.name}" apenas como chave parcial, sem opcional, multivalorado ou derivado.`,
      });
    }

    if (attr.isPartialKey && (attr.ownerKind !== 'entity' || ownerEntity?.kind !== 'weak')) {
      issues.push({
        id: `INVALID_PARTIAL_KEY_OWNER:${attr.id}`,
        code: 'INVALID_PARTIAL_KEY_OWNER',
        severity: 'warning',
        targetKind: 'attribute',
        targetId: attr.id,
        title: `Chave parcial "${attr.name}" fora de entidade fraca`,
        explanation:
          'Na notação Heuser, chave parcial (discriminador) aplica-se apenas a atributos de entidades fracas.',
        suggestion:
          attr.ownerKind === 'entity'
            ? `Marque "${attr.name}" como identificador ou altere a entidade para fraca.`
            : `Desmarque "Chave parcial" em "${attr.name}".`,
      });
    }

    const subAttributes = getAttributesOf(diagram, attr.id, 'attribute');
    if (subAttributes.length === 1) {
      issues.push({
        id: `COMPOSITE_ATTRIBUTE_SINGLE_CHILD:${attr.id}`,
        code: 'COMPOSITE_ATTRIBUTE_SINGLE_CHILD',
        severity: 'warning',
        targetKind: 'attribute',
        targetId: attr.id,
        title: `Atributo composto "${attr.name}" com apenas 1 sub-atributo`,
        explanation:
          'Na notação Heuser/brModelo, um atributo composto serve para decompor uma informação em duas ou mais partes (ex.: rua, número, cep).',
        suggestion: `Adicione outros sub-atributos em "${attr.name}" ou mantenha-o como atributo simples.`,
      });
    }

    const normalized = normalizeName(attr.name);
    if (!normalized) continue;
    const groupKey = `${attr.ownerKind}:${attr.ownerId}:${normalized}`;
    const list = byOwnerAndName.get(groupKey) ?? [];
    list.push(attr);
    byOwnerAndName.set(groupKey, list);
  }

  for (const [, attrs] of byOwnerAndName) {
    if (attrs.length < 2) continue;
    for (const attr of attrs) {
      issues.push({
        id: `DUPLICATE_ATTRIBUTE_NAME:${attr.id}`,
        code: 'DUPLICATE_ATTRIBUTE_NAME',
        severity: 'warning',
        targetKind: 'attribute',
        targetId: attr.id,
        title: `Atributo duplicado: "${attr.name}"`,
        explanation:
          'Um mesmo elemento não deve ter dois atributos com o mesmo nome, pois isso gera conflito no mapeamento lógico.',
        suggestion: `Renomeie ou remova o atributo duplicado "${attr.name}".`,
      });
    }
  }
}

function hasIndirectSpecializationCycle(
  startEntityId: string,
  directChildren: readonly string[],
  childrenByParent: ReadonlyMap<string, readonly string[]>,
): boolean {
  const visited = new Set<string>();
  const stack = directChildren.filter((id) => id !== startEntityId);

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === startEntityId) return true;
    if (visited.has(current)) continue;
    visited.add(current);

    for (const next of childrenByParent.get(current) ?? []) {
      if (next === startEntityId) return true;
      if (!visited.has(next)) {
        stack.push(next);
      }
    }
  }

  return false;
}

function validateSpecializations(diagram: ConceptualDiagram, issues: ValidationIssue[]): void {
  const childrenByParent = new Map<string, string[]>();
  for (const spec of diagram.specializations) {
    const list = childrenByParent.get(spec.parentEntityId) ?? [];
    for (const childId of spec.childEntityIds) {
      list.push(childId);
    }
    childrenByParent.set(spec.parentEntityId, list);
  }

  for (const spec of diagram.specializations) {
    if (spec.childEntityIds.length === 0) {
      issues.push({
        id: `SPECIALIZATION_NO_CHILDREN:${spec.id}`,
        code: 'SPECIALIZATION_NO_CHILDREN',
        severity: 'error',
        targetKind: 'specialization',
        targetId: spec.id,
        title: 'Especialização sem entidades filhas',
        explanation:
          'Uma especialização precisa conectar a entidade genérica a pelo menos uma entidade especializada.',
        suggestion: 'Adicione ao menos uma entidade filha à especialização ou remova-a.',
      });
    }

    if (spec.childEntityIds.includes(spec.parentEntityId)) {
      issues.push({
        id: `SPECIALIZATION_SELF_CHILD:${spec.id}`,
        code: 'SPECIALIZATION_SELF_CHILD',
        severity: 'error',
        targetKind: 'specialization',
        targetId: spec.id,
        title: 'Especialização referencia a própria entidade pai como filha',
        explanation:
          'Uma entidade não pode herdar de si mesma dentro da mesma hierarquia de especialização.',
        suggestion: 'Remova a entidade pai da lista de entidades filhas da especialização.',
      });
    } else if (
      hasIndirectSpecializationCycle(spec.parentEntityId, spec.childEntityIds, childrenByParent)
    ) {
      issues.push({
        id: `SPECIALIZATION_CYCLE:${spec.id}`,
        code: 'SPECIALIZATION_CYCLE',
        severity: 'error',
        targetKind: 'specialization',
        targetId: spec.id,
        title: 'Ciclo detectado na hierarquia de especialização',
        explanation:
          'Existe uma dependência circular entre entidades na especialização (ex.: A especializa B e B especializa A).',
        suggestion: 'Quebre o ciclo removendo a ligação circular entre as especializações.',
      });
    }
  }
}

/**
 * Executa todas as regras didáticas sobre o diagrama e retorna os avisos ordenados por severidade.
 */
export function validateDiagram(diagram: ConceptualDiagram): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  validateEntities(diagram, issues);
  validateRelationships(diagram, issues);
  validateAttributes(diagram, issues);
  validateSpecializations(diagram, issues);

  return issues.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}
