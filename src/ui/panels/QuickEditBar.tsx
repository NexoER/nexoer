import { useId, useMemo, useRef } from 'react';
import {
  DEFAULT_CANVAS_NOTE_WIDTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_ROLE_LENGTH,
  countAlignableRoots,
  formatCardinality,
  getAttributesOf,
  getCanvasNotes,
  getEntityById,
  getRelationshipById,
  readDiagramCardinalities,
  validateDiagram,
  type AlignmentAxis,
  type AnchorSide,
  type AttributeOwnerKind,
  type Cardinality,
  type ConceptualDiagram,
  type DiagramNotation,
  type DistributionAxis,
  type EntityKind,
  type UpdateAttributePatch,
  type UpdateCanvasNotePatch,
  type UpdateConnectionPatch,
  type UpdateEntityPatch,
  type UpdateRelationshipPatch,
  type UpdateSpecializationPatch,
  type ValidationTargetKind,
} from '../../core/index.ts';
import type { Selection, SelectionKind } from '../../app/store.ts';
import { AttributeListEditor } from '../components/AttributeListEditor.tsx';
import { DraftTextarea } from '../components/DraftTextarea.tsx';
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
  readonly notation?: DiagramNotation;
  readonly hidden?: boolean;
  readonly selection: Selection | null;
  readonly selectedItems: readonly Selection[];
  readonly onSelectNode: (selection: Selection) => void;
  readonly onClearSelection: () => void;
  readonly onDuplicateSelected?: () => void;
  readonly onDeleteSelected: () => void;
  readonly onAlignSelected: (axis: AlignmentAxis) => void;
  readonly onDistributeSelected: (axis: DistributionAxis) => void;
  readonly onAutoArrangeAttributes: (ownerKind: 'entity' | 'relationship', ownerId: string) => void;
  readonly onAutoArrangeAllAttributes: () => void;
  readonly onAddAttribute: (ownerKind: AttributeOwnerKind, ownerId: string, name?: string) => void;
  readonly onRemoveAttribute: (attributeId: string) => void;
  readonly onUpdateDiagramNotes: (notes: string | null) => void;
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
  readonly onUpdateCanvasNote: (noteId: string, patch: UpdateCanvasNotePatch) => void;
}

const ATTRIBUTE_CARDINALITY_OPTIONS: readonly {
  readonly value: string;
  readonly label: string;
  readonly isOptional: boolean;
  readonly isMultivalued: boolean;
}[] = [
  { value: '1,1', label: 'Obrigatório (1,1) — padrão', isOptional: false, isMultivalued: false },
  { value: '0,1', label: 'Opcional (0,1)', isOptional: true, isMultivalued: false },
  { value: '1,n', label: 'Multivalorado obrigatório (1,n)', isOptional: false, isMultivalued: true },
  { value: '0,n', label: 'Multivalorado opcional (0,n)', isOptional: true, isMultivalued: true },
];

function attributeCardinalityValue(attr: {
  readonly isOptional: boolean;
  readonly isMultivalued: boolean;
}): string {
  return `${attr.isOptional ? '0' : '1'},${attr.isMultivalued ? 'n' : '1'}`;
}

function isSelectableKind(kind: ValidationTargetKind): kind is Exclude<SelectionKind, 'note'> {
  return (
    kind === 'entity' ||
    kind === 'relationship' ||
    kind === 'attribute' ||
    kind === 'specialization'
  );
}

export function QuickEditBar({
  diagram,
  notation = 'heuser',
  hidden = false,
  selection,
  selectedItems,
  onSelectNode,
  onClearSelection,
  onDuplicateSelected,
  onDeleteSelected,
  onAlignSelected,
  onDistributeSelected,
  onAutoArrangeAttributes,
  onAutoArrangeAllAttributes,
  onAddAttribute,
  onRemoveAttribute,
  onUpdateDiagramNotes,
  onUpdateEntity,
  onUpdateAttribute,
  onUpdateRelationship,
  onUpdateConnection,
  onDisconnect,
  onUpdateSpecialization,
  onUpdateCanvasNote,
}: QuickEditBarProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const selectedCount = selectedItems.length;
  const alignableCount = useMemo(
    () => (selectedCount > 1 ? countAlignableRoots(diagram, selectedItems) : 0),
    [diagram, selectedCount, selectedItems],
  );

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
  const selectedNote =
    selection?.kind === 'note'
      ? getCanvasNotes(diagram).find((n) => n.id === selection.id)
      : undefined;

  const encapsulatedRelAttrCount =
    selectedEntity?.kind === 'associative' && selectedEntity.associatedRelationshipId
      ? getAttributesOf(diagram, selectedEntity.associatedRelationshipId, 'relationship').length
      : 0;
  const otherEntitiesForSpec = selectedSpecialization
    ? diagram.entities.filter((entity) => entity.id !== selectedSpecialization.parentEntityId)
    : [];

  const readings = useMemo(() => readDiagramCardinalities(diagram), [diagram]);
  const selectedRelationshipReading = selectedRelationship
    ? readings.find((reading) => reading.relationshipId === selectedRelationship.id)
    : undefined;
  const issues = useMemo(() => validateDiagram(diagram), [diagram]);

  const attrOwnerEntity =
    selectedAttribute?.ownerKind === 'entity'
      ? getEntityById(diagram, selectedAttribute.ownerId)
      : undefined;
  const attrOwnerRelationship =
    selectedAttribute?.ownerKind === 'relationship'
      ? getRelationshipById(diagram, selectedAttribute.ownerId)
      : undefined;
  const attrOwnerParentAttr =
    selectedAttribute?.ownerKind === 'attribute'
      ? diagram.attributes.find((a) => a.id === selectedAttribute.ownerId)
      : undefined;
  const attrOwnerBackLabel = selectedAttribute
    ? selectedAttribute.ownerKind === 'entity'
      ? `a entidade ${attrOwnerEntity?.name ?? selectedAttribute.ownerId}`
      : selectedAttribute.ownerKind === 'relationship'
        ? `o relacionamento ${attrOwnerRelationship?.name ?? selectedAttribute.ownerId}`
        : `o atributo ${attrOwnerParentAttr?.name ?? selectedAttribute.ownerId}`
    : null;
  const isEntityAttribute = selectedAttribute?.ownerKind === 'entity';
  const canUseIdentifier = isEntityAttribute && attrOwnerEntity?.kind !== 'weak';
  const attrKeyHintId = useId();
  const attributeIsKey = selectedAttribute
    ? selectedAttribute.isIdentifier || selectedAttribute.isPartialKey
    : false;

  return (
    <aside
      ref={panelRef}
      id="nexoer-inspector-panel"
      hidden={hidden}
      className={styles.panel}
      aria-label="Inspetor e validação didática"
    >
      <section className={styles.section}>
        <h2 className={styles.heading}>Propriedades</h2>

        {!selection && selectedCount === 0 && (
          <>
            <p className={styles.emptyNote}>
              Selecione um elemento na tela para editar ou registre observações gerais do modelo
              para o Dicionário de Dados.
            </p>
            <label className={styles.field}>
              <span className={styles.label}>Observações do diagrama</span>
              <DraftTextarea
                className={styles.textarea}
                rows={3}
                maxLength={MAX_NOTES_LENGTH}
                resetKey={`${diagram.id}:${diagram.updatedAt}`}
                placeholder="Contexto do problema, regras de negócio ou enunciado..."
                value={diagram.notes ?? ''}
                onCommit={(notes) => onUpdateDiagramNotes(notes || null)}
              />
            </label>
            <button
              type="button"
              className={styles.neutralBtn}
              disabled={diagram.attributes.length === 0}
              onClick={onAutoArrangeAllAttributes}
              title="Organizar todos os atributos do diagrama conforme a notação ativa (1 passo de desfazer)"
            >
              Organizar todos os atributos
            </button>
          </>
        )}

        {!selection && selectedCount > 1 && (
          <div className={styles.connectionCard}>
            <p className={styles.emptyNote}>
              <strong>{selectedCount} elementos selecionados.</strong> Arraste qualquer item
              selecionado para mover o grupo ou pressione Delete para remover todos de uma vez.
            </p>

            {alignableCount >= 2 && (
              <div className={styles.field}>
                <span id="quickedit-align-label" className={styles.label}>
                  Alinhar nós ({alignableCount})
                </span>
                <div
                  className={styles.alignGrid}
                  role="group"
                  aria-labelledby="quickedit-align-label"
                >
                  <button
                    type="button"
                    className={styles.neutralBtn}
                    onClick={() => onAlignSelected('left')}
                    title="Alinhar à esquerda"
                  >
                    Esquerda
                  </button>
                  <button
                    type="button"
                    className={styles.neutralBtn}
                    onClick={() => onAlignSelected('center-x')}
                    title="Centralizar horizontalmente"
                    aria-label="Centro H — centralizar horizontalmente"
                  >
                    Centro H
                  </button>
                  <button
                    type="button"
                    className={styles.neutralBtn}
                    onClick={() => onAlignSelected('right')}
                    title="Alinhar à direita"
                  >
                    Direita
                  </button>
                  <button
                    type="button"
                    className={styles.neutralBtn}
                    onClick={() => onAlignSelected('top')}
                    title="Alinhar ao topo"
                  >
                    Topo
                  </button>
                  <button
                    type="button"
                    className={styles.neutralBtn}
                    onClick={() => onAlignSelected('center-y')}
                    title="Centralizar verticalmente"
                    aria-label="Centro V — centralizar verticalmente"
                  >
                    Centro V
                  </button>
                  <button
                    type="button"
                    className={styles.neutralBtn}
                    onClick={() => onAlignSelected('bottom')}
                    title="Alinhar à base"
                  >
                    Base
                  </button>
                </div>
              </div>
            )}

            {alignableCount >= 3 && (
              <div className={styles.field}>
                <span id="quickedit-distribute-label" className={styles.label}>
                  Distribuir espaçamento
                </span>
                <div
                  className={styles.distributeRow}
                  role="group"
                  aria-labelledby="quickedit-distribute-label"
                >
                  <button
                    type="button"
                    className={styles.neutralBtn}
                    onClick={() => onDistributeSelected('horizontal')}
                    aria-label="Horizontal — distribuir horizontalmente"
                  >
                    Horizontal
                  </button>
                  <button
                    type="button"
                    className={styles.neutralBtn}
                    onClick={() => onDistributeSelected('vertical')}
                    aria-label="Vertical — distribuir verticalmente"
                  >
                    Vertical
                  </button>
                </div>
              </div>
            )}

            <div className={styles.multiSelectActions}>
              {onDuplicateSelected && (
                <button
                  type="button"
                  className={styles.neutralBtn}
                  onClick={onDuplicateSelected}
                  title="Duplicar elementos selecionados (Ctrl+D)"
                >
                  Duplicar
                </button>
              )}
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
                key={selectedEntity.id}
                className={styles.input}
                data-primary-editor="true"
                maxLength={MAX_NAME_LENGTH}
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

            <AttributeListEditor
              diagram={diagram}
              ownerKind="entity"
              ownerId={selectedEntity.id}
              entityKind={selectedEntity.kind}
              heading="Atributos"
              inputPlaceholder="+ Novo atributo (Enter)..."
              onAddAttribute={onAddAttribute}
              onUpdateAttribute={onUpdateAttribute}
              onRemoveAttribute={onRemoveAttribute}
              onInspectAttribute={(id) => onSelectNode({ kind: 'attribute', id })}
              onAutoArrange={() => onAutoArrangeAttributes('entity', selectedEntity.id)}
            />

            {selectedEntity.kind === 'associative' &&
              selectedEntity.associatedRelationshipId &&
              encapsulatedRelAttrCount > 0 && (
                <button
                  type="button"
                  className={styles.backOwnerBtn}
                  onClick={() =>
                    onSelectNode({
                      kind: 'relationship',
                      id: selectedEntity.associatedRelationshipId!,
                    })
                  }
                >
                  Ver {encapsulatedRelAttrCount}{' '}
                  {encapsulatedRelAttrCount === 1 ? 'atributo' : 'atributos'} no relacionamento
                  encapsulado →
                </button>
              )}

            <label className={styles.field}>
              <span className={styles.label}>Observações (Dicionário de Dados)</span>
              <DraftTextarea
                className={styles.textarea}
                rows={2}
                maxLength={MAX_NOTES_LENGTH}
                resetKey={`${selectedEntity.id}:${diagram.updatedAt}`}
                placeholder="Descreva o papel desta entidade no domínio..."
                value={selectedEntity.notes ?? ''}
                onCommit={(notes) => onUpdateEntity(selectedEntity.id, { notes: notes || null })}
              />
            </label>
          </>
        )}

        {selectedAttribute && (
          <>
            {attrOwnerBackLabel && (
              <button
                type="button"
                className={styles.backOwnerBtn}
                onClick={() =>
                  onSelectNode({
                    kind: selectedAttribute.ownerKind,
                    id: selectedAttribute.ownerId,
                  })
                }
              >
                ← Voltar para {attrOwnerBackLabel}
              </button>
            )}

            <label className={styles.field}>
              <span className={styles.label}>Nome do atributo</span>
              <DraftTextInput
                key={selectedAttribute.id}
                className={styles.input}
                data-primary-editor="true"
                maxLength={MAX_NAME_LENGTH}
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
                    {notation === 'chen' ? 'Identificador (sublinhado)' : 'Identificador (●)'}
                    {!canUseIdentifier ? ' — entidade fraca usa chave parcial' : ''}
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

            <label className={styles.field}>
              <span className={styles.label}>Cardinalidade do atributo</span>
              <select
                className={styles.select}
                value={attributeCardinalityValue(selectedAttribute)}
                disabled={attributeIsKey}
                aria-describedby={attributeIsKey ? attrKeyHintId : undefined}
                onChange={(e) => {
                  const choice = ATTRIBUTE_CARDINALITY_OPTIONS.find((o) => o.value === e.target.value);
                  if (choice) {
                    onUpdateAttribute(selectedAttribute.id, {
                      isOptional: choice.isOptional,
                      isMultivalued: choice.isMultivalued,
                    });
                  }
                }}
              >
                {ATTRIBUTE_CARDINALITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {attributeIsKey && (
              <p id={attrKeyHintId} className={styles.emptyNote}>
                Identificador e chave parcial são sempre (1,1).
              </p>
            )}

            <label
              className={`${styles.checkboxRow} ${attributeIsKey ? styles.checkboxRowDisabled : ''}`}
            >
              <input
                type="checkbox"
                checked={selectedAttribute.isDerived}
                disabled={attributeIsKey}
                aria-describedby={attributeIsKey ? attrKeyHintId : undefined}
                onChange={(e) =>
                  onUpdateAttribute(selectedAttribute.id, { isDerived: e.target.checked })
                }
              />
              <span>
                {notation === 'chen' ? 'Derivado (elipse tracejada)' : 'Derivado (linha tracejada)'}
              </span>
            </label>

            <AttributeListEditor
              diagram={diagram}
              ownerKind="attribute"
              ownerId={selectedAttribute.id}
              heading="Subatributos (composto)"
              emptyHint="Decomponha em partes menores (ex.: rua, número, CEP) para torná-lo composto."
              inputPlaceholder="+ Novo subatributo (Enter)..."
              onAddAttribute={onAddAttribute}
              onUpdateAttribute={onUpdateAttribute}
              onRemoveAttribute={onRemoveAttribute}
              onInspectAttribute={(id) => onSelectNode({ kind: 'attribute', id })}
            />

            <label className={styles.field}>
              <span className={styles.label}>Observações (Dicionário de Dados)</span>
              <DraftTextarea
                className={styles.textarea}
                rows={2}
                maxLength={MAX_NOTES_LENGTH}
                resetKey={`${selectedAttribute.id}:${diagram.updatedAt}`}
                placeholder="Domínio de valores, formato esperado ou regra..."
                value={selectedAttribute.notes ?? ''}
                onCommit={(notes) =>
                  onUpdateAttribute(selectedAttribute.id, { notes: notes || null })
                }
              />
            </label>
          </>
        )}

        {selectedRelationship && (
          <>
            <label className={styles.field}>
              <span className={styles.label}>Nome do relacionamento</span>
              <DraftTextInput
                key={selectedRelationship.id}
                className={styles.input}
                data-primary-editor="true"
                maxLength={MAX_NAME_LENGTH}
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

            {selectedRelationshipReading && selectedRelationshipReading.sentences.length > 0 && (
              <ul
                className={styles.readingList}
                aria-label="Leitura rápida do relacionamento"
                aria-live="polite"
              >
                {selectedRelationshipReading.sentences.map((sentence, idx) => (
                  <li key={idx}>{sentence}</li>
                ))}
              </ul>
            )}

            <AttributeListEditor
              diagram={diagram}
              ownerKind="relationship"
              ownerId={selectedRelationship.id}
              heading="Atributos do relacionamento"
              emptyHint="Atributos próprios da associação (ex.: data, nota). Não inclua chaves das entidades ligadas."
              inputPlaceholder="+ Novo atributo (Enter)..."
              onAddAttribute={onAddAttribute}
              onUpdateAttribute={onUpdateAttribute}
              onRemoveAttribute={onRemoveAttribute}
              onInspectAttribute={(id) => onSelectNode({ kind: 'attribute', id })}
              onAutoArrange={() => onAutoArrangeAttributes('relationship', selectedRelationship.id)}
            />

            {selectedRelationship.connections.length === 0 ? (
              <p className={styles.emptyNote}>
                Nenhuma entidade ligada ainda. Use &quot;Conectar&quot; na barra superior.
              </p>
            ) : (
              selectedRelationship.connections.map((conn) => {
                const entity = getEntityById(diagram, conn.entityId);
                const currentCard = `${conn.cardinality.min},${conn.cardinality.max}`;
                return (
                  <div
                    key={conn.id}
                    className={styles.connectionCard}
                    role="group"
                    aria-label={`Conexão com ${entity?.name ?? conn.entityId}`}
                  >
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
                        maxLength={MAX_ROLE_LENGTH}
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

            <label className={styles.field}>
              <span className={styles.label}>Observações (Dicionário de Dados)</span>
              <DraftTextarea
                className={styles.textarea}
                rows={2}
                maxLength={MAX_NOTES_LENGTH}
                resetKey={`${selectedRelationship.id}:${diagram.updatedAt}`}
                placeholder="Regras de negócio deste relacionamento..."
                value={selectedRelationship.notes ?? ''}
                onCommit={(notes) =>
                  onUpdateRelationship(selectedRelationship.id, { notes: notes || null })
                }
              />
            </label>
          </>
        )}

        {selectedSpecialization && (
          <>
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                data-primary-editor="true"
                checked={selectedSpecialization.total}
                onChange={(e) =>
                  onUpdateSpecialization(selectedSpecialization.id, { total: e.target.checked })
                }
              />
              <span>
                {notation === 'chen'
                  ? 'Total (linha dupla) — caso contrário, parcial'
                  : 'Total (t) — caso contrário, parcial (p)'}
              </span>
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={selectedSpecialization.disjoint}
                onChange={(e) =>
                  onUpdateSpecialization(selectedSpecialization.id, { disjoint: e.target.checked })
                }
              />
              <span>
                {notation === 'chen'
                  ? 'Exclusiva (d) — caso contrário, sobreposta (s)'
                  : 'Exclusiva (e) — caso contrário, sobreposta (s)'}
              </span>
            </label>

            <div className={styles.field}>
              <span className={styles.label}>Entidades filhas</span>
              {otherEntitiesForSpec.length === 0 ? (
                <p className={styles.emptyNote}>
                  Crie outras entidades na tela para marcá-las como subtipos aqui.
                </p>
              ) : (
                otherEntitiesForSpec.map((entity) => {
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
                })
              )}
            </div>

            <label className={styles.field}>
              <span className={styles.label}>Observações (Dicionário de Dados)</span>
              <DraftTextarea
                className={styles.textarea}
                rows={3}
                maxLength={MAX_NOTES_LENGTH}
                resetKey={`${selectedSpecialization.id}:${diagram.updatedAt}`}
                placeholder="Critério de especialização ou regra de herança..."
                value={selectedSpecialization.notes ?? ''}
                onCommit={(notes) =>
                  onUpdateSpecialization(selectedSpecialization.id, { notes: notes || null })
                }
              />
            </label>
          </>
        )}

        {selectedNote && (
          <>
            <label className={styles.field}>
              <span className={styles.label}>Texto da nota</span>
              <DraftTextarea
                key={selectedNote.id}
                className={styles.textarea}
                data-primary-editor="true"
                rows={5}
                maxLength={MAX_NOTES_LENGTH}
                allowEmpty={false}
                resetKey={`${selectedNote.id}:${diagram.updatedAt}`}
                placeholder="Digite o enunciado ou anotação..."
                value={selectedNote.text}
                onCommit={(text) => onUpdateCanvasNote(selectedNote.id, { text })}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Largura da caixa</span>
              <select
                className={styles.select}
                value={String(selectedNote.width ?? DEFAULT_CANVAS_NOTE_WIDTH)}
                onChange={(e) =>
                  onUpdateCanvasNote(selectedNote.id, { width: Number(e.target.value) })
                }
              >
                <option value="180">Estreita (180 px)</option>
                <option value="240">Média (240 px)</option>
                <option value="320">Larga (320 px)</option>
                <option value="400">Muito larga (400 px)</option>
                {![180, 240, 320, 400].includes(selectedNote.width ?? DEFAULT_CANVAS_NOTE_WIDTH) && (
                  <option value={String(selectedNote.width)}>
                    Personalizada ({selectedNote.width} px)
                  </option>
                )}
              </select>
            </label>
          </>
        )}

        {selection && selection.kind !== 'specialization' && onDuplicateSelected && (
          <div className={styles.multiSelectActions}>
            <button
              type="button"
              className={styles.neutralBtn}
              onClick={onDuplicateSelected}
              title="Duplicar elemento selecionado (Ctrl+D)"
            >
              Duplicar (Ctrl+D)
            </button>
          </div>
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
        <h2 className={styles.heading} aria-live="polite" aria-atomic="true">
          Validador didático ({issues.length})
        </h2>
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
                        panelRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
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
