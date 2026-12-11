import {
  formatCardinality,
  getEntityById,
  readDiagramCardinalities,
  validateDiagram,
  type Cardinality,
  type ConceptualDiagram,
  type EntityKind,
  type UpdateAttributePatch,
  type UpdateConnectionPatch,
  type UpdateEntityPatch,
  type UpdateRelationshipPatch,
  type UpdateSpecializationPatch,
} from '../../core/index.ts';
import type { Selection } from '../../app/store.ts';
import styles from './QuickEditBar.module.css';

const CARDINALITY_OPTIONS: readonly { readonly value: string; readonly cardinality: Cardinality }[] = [
  { value: '0,1', cardinality: { min: '0', max: '1' } },
  { value: '1,1', cardinality: { min: '1', max: '1' } },
  { value: '0,n', cardinality: { min: '0', max: 'n' } },
  { value: '1,n', cardinality: { min: '1', max: 'n' } },
];

export interface QuickEditBarProps {
  readonly diagram: ConceptualDiagram;
  readonly selection: Selection | null;
  readonly onUpdateEntity: (entityId: string, patch: UpdateEntityPatch) => void;
  readonly onUpdateAttribute: (attributeId: string, patch: UpdateAttributePatch) => void;
  readonly onUpdateRelationship: (relationshipId: string, patch: UpdateRelationshipPatch) => void;
  readonly onUpdateConnection: (
    relationshipId: string,
    connectionId: string,
    patch: UpdateConnectionPatch,
  ) => void;
  readonly onDisconnect: (relationshipId: string, connectionId: string) => void;
  readonly onUpdateSpecialization: (
    specializationId: string,
    patch: UpdateSpecializationPatch,
  ) => void;
}

export function QuickEditBar({
  diagram,
  selection,
  onUpdateEntity,
  onUpdateAttribute,
  onUpdateRelationship,
  onUpdateConnection,
  onDisconnect,
  onUpdateSpecialization,
}: QuickEditBarProps) {
  const selectedEntity =
    selection?.kind === 'entity'
      ? diagram.entities.find((e) => e.id === selection.id)
      : undefined;
  const selectedAttribute =
    selection?.kind === 'attribute'
      ? diagram.attributes.find((a) => a.id === selection.id)
      : undefined;
  const selectedRelationship =
    selection?.kind === 'relationship'
      ? diagram.relationships.find((r) => r.id === selection.id)
      : undefined;
  const selectedSpecialization =
    selection?.kind === 'specialization'
      ? diagram.specializations.find((s) => s.id === selection.id)
      : undefined;

  const readings = readDiagramCardinalities(diagram);
  const issues = validateDiagram(diagram);

  return (
    <aside className={styles.panel} aria-label="Inspetor e validação didática">
      <section className={styles.section}>
        <h2 className={styles.heading}>Propriedades</h2>

        {!selection && (
          <p className={styles.emptyNote}>
            Selecione uma entidade, atributo, relacionamento ou especialização no canvas para editar.
          </p>
        )}

        {selectedEntity && (
          <>
            <label className={styles.field}>
              <span className={styles.label}>Nome da entidade</span>
              <input
                type="text"
                className={styles.input}
                value={selectedEntity.name}
                onChange={(e) => onUpdateEntity(selectedEntity.id, { name: e.target.value })}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Tipo</span>
              <select
                className={styles.select}
                value={selectedEntity.kind}
                onChange={(e) =>
                  onUpdateEntity(selectedEntity.id, { kind: e.target.value as EntityKind })
                }
              >
                <option value="strong">Forte</option>
                <option value="weak">Fraca</option>
                <option value="associative">Associativa</option>
              </select>
            </label>

            {selectedEntity.kind === 'associative' && (
              <label className={styles.field}>
                <span className={styles.label}>Relacionamento encapsulado</span>
                <select
                  className={styles.select}
                  value={selectedEntity.associatedRelationshipId ?? ''}
                  onChange={(e) =>
                    onUpdateEntity(selectedEntity.id, {
                      associatedRelationshipId: e.target.value || null,
                    })
                  }
                >
                  <option value="">Nenhum</option>
                  {diagram.relationships.map((rel) => (
                    <option key={rel.id} value={rel.id}>
                      {rel.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}

        {selectedAttribute && (
          <>
            <label className={styles.field}>
              <span className={styles.label}>Nome do atributo</span>
              <input
                type="text"
                className={styles.input}
                value={selectedAttribute.name}
                onChange={(e) => onUpdateAttribute(selectedAttribute.id, { name: e.target.value })}
              />
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedAttribute.isIdentifier}
                onChange={(e) =>
                  onUpdateAttribute(selectedAttribute.id, { isIdentifier: e.target.checked })
                }
              />
              <span>Identificador (●)</span>
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedAttribute.isPartialKey}
                onChange={(e) =>
                  onUpdateAttribute(selectedAttribute.id, { isPartialKey: e.target.checked })
                }
              />
              <span>Chave parcial (entidade fraca)</span>
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedAttribute.isMultivalued}
                onChange={(e) =>
                  onUpdateAttribute(selectedAttribute.id, { isMultivalued: e.target.checked })
                }
              />
              <span>Multivalorado (1,n)</span>
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedAttribute.isOptional}
                onChange={(e) =>
                  onUpdateAttribute(selectedAttribute.id, { isOptional: e.target.checked })
                }
              />
              <span>Opcional (0,1)</span>
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedAttribute.isDerived}
                onChange={(e) =>
                  onUpdateAttribute(selectedAttribute.id, { isDerived: e.target.checked })
                }
              />
              <span>Derivado (linha tracejada)</span>
            </label>
          </>
        )}

        {selectedRelationship && (
          <>
            <label className={styles.field}>
              <span className={styles.label}>Nome do relacionamento</span>
              <input
                type="text"
                className={styles.input}
                value={selectedRelationship.name}
                onChange={(e) =>
                  onUpdateRelationship(selectedRelationship.id, { name: e.target.value })
                }
              />
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedRelationship.identifying}
                onChange={(e) =>
                  onUpdateRelationship(selectedRelationship.id, { identifying: e.target.checked })
                }
              />
              <span>Relacionamento identificador (entidade fraca)</span>
            </label>

            {selectedRelationship.connections.length === 0 ? (
              <p className={styles.emptyNote}>
                Nenhuma entidade ligada ainda. Use &quot;Conectar&quot; na barra superior.
              </p>
            ) : (
              selectedRelationship.connections.map((conn) => {
                const entity = getEntityById(diagram, conn.entityId);
                const currentCard = `${conn.cardinality.min},${conn.cardinality.max}`;
                return (
                  <div key={conn.id} className={styles.connectionCard}>
                    <div className={styles.connectionTop}>
                      <span>{entity?.name ?? conn.entityId}</span>
                      <button
                        type="button"
                        className={styles.smallBtn}
                        onClick={() => onDisconnect(selectedRelationship.id, conn.id)}
                      >
                        Desconectar
                      </button>
                    </div>

                    <label className={styles.field}>
                      <span className={styles.label}>Cardinalidade</span>
                      <select
                        className={styles.select}
                        value={currentCard}
                        onChange={(e) => {
                          const found = CARDINALITY_OPTIONS.find(
                            (opt) => opt.value === e.target.value,
                          );
                          if (found) {
                            onUpdateConnection(selectedRelationship.id, conn.id, {
                              cardinality: found.cardinality,
                            });
                          }
                        }}
                      >
                        {CARDINALITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {formatCardinality(opt.cardinality)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={styles.field}>
                      <span className={styles.label}>Papel (opcional)</span>
                      <input
                        type="text"
                        className={styles.input}
                        placeholder="ex.: gestor"
                        value={conn.role ?? ''}
                        onChange={(e) =>
                          onUpdateConnection(selectedRelationship.id, conn.id, {
                            role: e.target.value || null,
                          })
                        }
                      />
                    </label>
                  </div>
                );
              })
            )}
          </>
        )}

        {selectedSpecialization && (
          <>
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedSpecialization.total}
                onChange={(e) =>
                  onUpdateSpecialization(selectedSpecialization.id, { total: e.target.checked })
                }
              />
              <span>Total (t) — caso contrário parcial (p)</span>
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedSpecialization.disjoint}
                onChange={(e) =>
                  onUpdateSpecialization(selectedSpecialization.id, { disjoint: e.target.checked })
                }
              />
              <span>Exclusiva (e) — caso contrário sobreposta (s)</span>
            </label>

            <div className={styles.field}>
              <span className={styles.label}>Entidades filhas</span>
              {diagram.entities
                .filter((entity) => entity.id !== selectedSpecialization.parentEntityId)
                .map((entity) => {
                  const checked = selectedSpecialization.childEntityIds.includes(entity.id);
                  return (
                    <label key={entity.id} className={styles.checkboxRow}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const nextChildren = e.target.checked
                            ? [...selectedSpecialization.childEntityIds, entity.id]
                            : selectedSpecialization.childEntityIds.filter(
                                (id) => id !== entity.id,
                              );
                          onUpdateSpecialization(selectedSpecialization.id, {
                            childEntityIds: nextChildren,
                          });
                        }}
                      />
                      <span>{entity.name}</span>
                    </label>
                  );
                })}
            </div>
          </>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>Leitura em frase natural</h2>
        {readings.length === 0 ? (
          <p className={styles.emptyNote}>
            Conecte duas ou mais entidades a um relacionamento para ver a leitura automática.
          </p>
        ) : (
          readings.map((reading) => (
            <div key={reading.relationshipId} className={styles.readingGroup}>
              <span className={styles.readingTitle}>{reading.relationshipName}</span>
              <ul className={styles.readingList}>
                {reading.sentences.map((sentence, idx) => (
                  <li key={idx}>{sentence}</li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>Validador didático ({issues.length})</h2>
        {issues.length === 0 ? (
          <span className={styles.okBadge}>Nenhum problema encontrado</span>
        ) : (
          issues.map((issue) => {
            const severityClass =
              issue.severity === 'error'
                ? styles.issueError
                : issue.severity === 'warning'
                  ? styles.issueWarning
                  : styles.issueInfo;
            const prefix =
              issue.severity === 'error'
                ? 'Erro'
                : issue.severity === 'warning'
                  ? 'Aviso'
                  : 'Dica';
            return (
              <div key={issue.id} className={`${styles.issueCard} ${severityClass}`}>
                <span className={styles.issueTitle}>
                  [{prefix}] {issue.title}
                </span>
                <p className={styles.issueSuggestion}>{issue.suggestion}</p>
              </div>
            );
          })
        )}
      </section>
    </aside>
  );
}
