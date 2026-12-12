import { useMemo } from 'react';
import {
  formatCardinality,
  getEntityById,
  readDiagramCardinalities,
  validateDiagram,
  type AnchorSide,
  type Cardinality,
  type ConceptualDiagram,
  type EntityKind,
  type UpdateAttributePatch,
  type UpdateConnectionPatch,
  type UpdateEntityPatch,
  type UpdateRelationshipPatch,
  type UpdateSpecializationPatch,
  type ValidationTargetKind,
} from '../../core/index.ts';
import type { Selection, SelectionKind } from '../../app/store.ts';
import { DraftTextInput } from '../components/DraftTextInput.tsx';
import styles from './QuickEditBar.module.css';

const CARDINALITY_OPTIONS: readonly { readonly value: string; readonly cardinality: Cardinality }[] = [
  { value: '0,1', cardinality: { min: '0', max: '1' } },
  { value: '1,1', cardinality: { min: '1', max: '1' } },
  { value: '0,n', cardinality: { min: '0', max: 'n' } },
  { value: '1,n', cardinality: { min: '1', max: 'n' } },
];

const ANCHOR_OPTIONS: readonly { readonly value: AnchorSide; readonly label: string }[] = [
  { value: 'auto', label: 'Automático' },
  { value: 'top', label: 'Topo' },
  { value: 'right', label: 'Direita' },
  { value: 'bottom', label: 'Base' },
  { value: 'left', label: 'Esquerda' },
];

export interface QuickEditBarProps {
  readonly diagram: ConceptualDiagram;
  readonly selection: Selection | null;
  readonly selectedCount: number;
  readonly onSelectNode: (selection: Selection) => void;
  readonly onClearSelection: () => void;
  readonly onDeleteSelected: () => void;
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

function isSelectableKind(kind: ValidationTargetKind): kind is SelectionKind {
  return (
    kind === 'entity' ||
    kind === 'relationship' ||
    kind === 'attribute' ||
    kind === 'specialization'
  );
}

export function QuickEditBar({
  diagram,
  selection,
  selectedCount,
  onSelectNode,
  onClearSelection,
  onDeleteSelected,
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

  const readings = useMemo(() => readDiagramCardinalities(diagram), [diagram]);
  const issues = useMemo(() => validateDiagram(diagram), [diagram]);

  const attrOwnerEntity =
    selectedAttribute?.ownerKind === 'entity'
      ? getEntityById(diagram, selectedAttribute.ownerId)
      : undefined;
  const isEntityAttribute = selectedAttribute?.ownerKind === 'entity';
  const canUseIdentifier = isEntityAttribute && attrOwnerEntity?.kind !== 'weak';

  return (
    <aside className={styles.panel} aria-label="Inspetor e validação didática">
      <section className={styles.section}>
        <h2 className={styles.heading}>Propriedades</h2>

        {!selection && selectedCount === 0 && (
          <p className={styles.emptyNote}>
            Selecione uma entidade, atributo, relacionamento ou especialização no canvas para editar.
          </p>
        )}

        {!selection && selectedCount > 1 && (
          <div className={styles.connectionCard}>
            <p className={styles.emptyNote}>
              <strong>{selectedCount} elementos selecionados.</strong> Arraste qualquer item
              selecionado para mover o grupo ou pressione Delete para remover todos de uma vez.
            </p>
            <div className={styles.multiSelectActions}>
              <button
                type="button"
                className={styles.smallBtn}
                onClick={onDeleteSelected}
              >
                Remover selecionados
              </button>
              <button
                type="button"
                className={styles.neutralBtn}
                onClick={onClearSelection}
              >
                Limpar seleção
              </button>
            </div>
          </div>
        )}

        {selectedEntity && (
          <>
            <label className={styles.field}>
              <span className={styles.label}>Nome da entidade</span>
              <DraftTextInput
                className={styles.input}
                resetKey={`${selectedEntity.id}:${diagram.updatedAt}`}
                value={selectedEntity.name}
                onCommit={(name) => onUpdateEntity(selectedEntity.id, { name })}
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
              <DraftTextInput
                className={styles.input}
                resetKey={`${selectedAttribute.id}:${diagram.updatedAt}`}
                value={selectedAttribute.name}
                onCommit={(name) => onUpdateAttribute(selectedAttribute.id, { name })}
              />
            </label>

            {isEntityAttribute && (
              <>
                <label
                  className={`${styles.checkboxRow} ${!canUseIdentifier && !selectedAttribute.isIdentifier ? styles.checkboxRowDisabled : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={selectedAttribute.isIdentifier}
                    disabled={!canUseIdentifier && !selectedAttribute.isIdentifier}
                    onChange={(e) =>
                      onUpdateAttribute(selectedAttribute.id, { isIdentifier: e.target.checked })
                    }
                  />
                  <span>
                    Identificador (●){!canUseIdentifier ? ' — entidade fraca usa chave parcial' : ''}
                  </span>
                </label>

                <label
                  className={`${styles.checkboxRow} ${selectedAttribute.isIdentifier && canUseIdentifier ? styles.checkboxRowDisabled : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={selectedAttribute.isPartialKey}
                    disabled={selectedAttribute.isIdentifier && canUseIdentifier}
                    onChange={(e) =>
                      onUpdateAttribute(selectedAttribute.id, { isPartialKey: e.target.checked })
                    }
                  />
                  <span>Chave parcial (entidade fraca)</span>
                </label>
              </>
            )}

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

            <label
              className={`${styles.checkboxRow} ${selectedAttribute.isIdentifier && canUseIdentifier ? styles.checkboxRowDisabled : ''}`}
            >
              <input
                type="checkbox"
                checked={selectedAttribute.isOptional}
                disabled={selectedAttribute.isIdentifier && canUseIdentifier}
                onChange={(e) =>
                  onUpdateAttribute(selectedAttribute.id, { isOptional: e.target.checked })
                }
              />
              <span>Opcional (0,1)</span>
            </label>

            <label
              className={`${styles.checkboxRow} ${selectedAttribute.isIdentifier && canUseIdentifier ? styles.checkboxRowDisabled : ''}`}
            >
              <input
                type="checkbox"
                checked={selectedAttribute.isDerived}
                disabled={selectedAttribute.isIdentifier && canUseIdentifier}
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
              <DraftTextInput
                className={styles.input}
                resetKey={`${selectedRelationship.id}:${diagram.updatedAt}`}
                value={selectedRelationship.name}
                onCommit={(name) => onUpdateRelationship(selectedRelationship.id, { name })}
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
                      <DraftTextInput
                        className={styles.input}
                        resetKey={`${conn.id}:${diagram.updatedAt}`}
                        allowEmpty
                        placeholder="ex.: gestor"
                        value={conn.role ?? ''}
                        onCommit={(role) =>
                          onUpdateConnection(selectedRelationship.id, conn.id, {
                            role: role || null,
                          })
                        }
                      />
                    </label>

                    <label className={styles.field}>
                      <span className={styles.label}>Saída na entidade</span>
                      <select
                        className={styles.select}
                        value={conn.entityAnchor ?? 'auto'}
                        onChange={(e) =>
                          onUpdateConnection(selectedRelationship.id, conn.id, {
                            entityAnchor: e.target.value as AnchorSide,
                          })
                        }
                      >
                        {ANCHOR_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={styles.field}>
                      <span className={styles.label}>Saída no relacionamento</span>
                      <select
                        className={styles.select}
                        value={conn.relationshipAnchor ?? 'auto'}
                        onChange={(e) =>
                          onUpdateConnection(selectedRelationship.id, conn.id, {
                            relationshipAnchor: e.target.value as AnchorSide,
                          })
                        }
                      >
                        {ANCHOR_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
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

      <section className={styles.section} aria-live="polite">
        <h2 className={styles.heading}>Validador didático ({issues.length})</h2>
        {issues.length === 0 ? (
          <span className={styles.okBadge}>Nenhum problema encontrado</span>
        ) : (
          <ul className={styles.issueList}>
            {issues.map((issue) => {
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
              const targetKind = issue.targetKind;
              const selectable = isSelectableKind(targetKind);

              return (
                <li key={issue.id}>
                  <button
                    type="button"
                    className={`${styles.issueButton} ${severityClass}`}
                    disabled={!selectable}
                    onClick={() => {
                      if (selectable) {
                        onSelectNode({ kind: targetKind, id: issue.targetId });
                      }
                    }}
                  >
                    <span className={styles.issueTitle}>
                      [{prefix}] {issue.title}
                    </span>
                    <p className={styles.issueSuggestion}>{issue.suggestion}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}
