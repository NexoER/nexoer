import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  buildAttributeSuffix,
  getAttributesOf,
  type AttributeOwnerKind,
  type ConceptualDiagram,
  type EntityKind,
  type UpdateAttributePatch,
} from '../../core/index.ts';
import { DraftTextInput } from './DraftTextInput.tsx';
import styles from './AttributeListEditor.module.css';

export interface AttributeListEditorProps {
  readonly diagram: ConceptualDiagram;
  readonly ownerKind: AttributeOwnerKind;
  readonly ownerId: string;
  readonly entityKind?: EntityKind;
  readonly heading: string;
  readonly emptyHint?: string;
  readonly inputPlaceholder: string;
  readonly onAddAttribute: (ownerKind: AttributeOwnerKind, ownerId: string, name?: string) => void;
  readonly onUpdateAttribute: (attributeId: string, patch: UpdateAttributePatch) => void;
  readonly onRemoveAttribute: (attributeId: string) => void;
  readonly onInspectAttribute: (attributeId: string) => void;
  readonly onAutoArrange?: () => void;
}

/**
 * Lista compacta e criador rápido de atributos (Entidade, Relacionamento ou Subatributos compostos)
 * com edição inline, toggle rápido de chave fiel a Heuser e resgate de foco ao excluir.
 */
export function AttributeListEditor({
  diagram,
  ownerKind,
  ownerId,
  entityKind,
  heading,
  emptyHint,
  inputPlaceholder,
  onAddAttribute,
  onUpdateAttribute,
  onRemoveAttribute,
  onInspectAttribute,
  onAutoArrange,
}: AttributeListEditorProps) {
  const headingId = useId();
  const [quickName, setQuickName] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const quickInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const removeBtnRefs = useRef<Map<number, HTMLButtonElement | null>>(new Map());

  const attributes = getAttributesOf(diagram, ownerId, ownerKind);
  const isWeakEntity = ownerKind === 'entity' && entityKind === 'weak';
  const showKeyToggle = ownerKind === 'entity';
  const isSubAttribute = ownerKind === 'attribute';

  useEffect(() => {
    setQuickName('');
    setAnnouncement('');
  }, [ownerId, ownerKind]);

  const handleQuickAdd = (allowGeneratedName: boolean) => {
    const trimmed = quickName.trim();
    if (!trimmed && !allowGeneratedName) return;
    onAddAttribute(ownerKind, ownerId, trimmed || undefined);
    setQuickName('');
    setAnnouncement(
      trimmed
        ? `${isSubAttribute ? 'Subatributo' : 'Atributo'} ${trimmed} adicionado`
        : `${isSubAttribute ? 'Novo subatributo' : 'Novo atributo'} adicionado`,
    );
    requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
      quickInputRef.current?.focus();
    });
  };

  const handleQuickKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleQuickAdd(false);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setQuickName('');
    }
  };

  const handleRemove = (index: number, attrId: string, attrName: string) => {
    const nextFocusIndex = attributes.length > 1 ? Math.min(index, attributes.length - 2) : -1;
    onRemoveAttribute(attrId);
    setAnnouncement(`${isSubAttribute ? 'Subatributo' : 'Atributo'} ${attrName} removido`);
    requestAnimationFrame(() => {
      if (nextFocusIndex >= 0) {
        const target = removeBtnRefs.current.get(nextFocusIndex);
        if (target) {
          target.focus();
          return;
        }
      }
      quickInputRef.current?.focus();
    });
  };

  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <span id={headingId} className={styles.headingLabel}>
          {heading} ({attributes.length})
        </span>
        {onAutoArrange && attributes.length > 0 && (
          <button
            type="button"
            className={styles.arrangeBtn}
            onClick={onAutoArrange}
            title="Organizar atributos na tela conforme a notação ativa"
          >
            Organizar
          </button>
        )}
      </div>

      {attributes.length === 0 ? (
        emptyHint ? (
          <p className={styles.hint}>{emptyHint}</p>
        ) : null
      ) : (
        <ul ref={listRef} role="list" aria-labelledby={headingId} className={styles.list}>
          {attributes.map((attr, index) => {
            const subCount = getAttributesOf(diagram, attr.id, 'attribute').length;
            const suffixText = buildAttributeSuffix(attr).trim();
            const badgeParts: string[] = [];
            if (suffixText) badgeParts.push(suffixText);
            if (attr.isDerived) badgeParts.push('deriv.');
            if (subCount > 0) badgeParts.push(`↳${subCount}`);

            const isKeyActive = isWeakEntity ? attr.isPartialKey : attr.isIdentifier;
            const hasWeakIdentifierConflict = isWeakEntity && attr.isIdentifier;

            return (
              <li key={attr.id} className={styles.row}>
                {showKeyToggle && (
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${
                      hasWeakIdentifierConflict
                        ? styles.keyConflict
                        : isKeyActive
                          ? styles.keyActive
                          : ''
                    }`}
                    aria-pressed={isKeyActive}
                    aria-label={
                      hasWeakIdentifierConflict
                        ? `Converter ${attr.name} para chave parcial (entidade fraca)`
                        : isWeakEntity
                          ? `Chave parcial: ${attr.name}`
                          : `Identificador: ${attr.name}`
                    }
                    title={
                      hasWeakIdentifierConflict
                        ? 'Entidade fraca usa chave parcial — clique para converter'
                        : isWeakEntity
                          ? 'Marcar/desmarcar chave parcial (entidade fraca)'
                          : 'Marcar/desmarcar identificador (●)'
                    }
                    onClick={() => {
                      if (isWeakEntity) {
                        onUpdateAttribute(attr.id, {
                          isPartialKey: hasWeakIdentifierConflict ? true : !attr.isPartialKey,
                          ...(attr.isIdentifier ? { isIdentifier: false } : {}),
                        });
                      } else {
                        onUpdateAttribute(attr.id, { isIdentifier: !attr.isIdentifier });
                      }
                    }}
                  >
                    {isWeakEntity
                      ? attr.isPartialKey
                        ? '◉'
                        : hasWeakIdentifierConflict
                          ? '!'
                          : '○'
                      : attr.isIdentifier
                        ? '●'
                        : '○'}
                  </button>
                )}

                <DraftTextInput
                  className={styles.nameInput}
                  resetKey={`${attr.id}:${diagram.updatedAt}`}
                  value={attr.name}
                  aria-label={`Nome do ${isSubAttribute ? 'subatributo' : 'atributo'} ${attr.name}`}
                  onCommit={(name) => onUpdateAttribute(attr.id, { name })}
                />

                {badgeParts.length > 0 && (
                  <span
                    className={styles.badges}
                    title={
                      subCount > 0
                        ? `Atributo composto com ${subCount} ${subCount === 1 ? 'subatributo' : 'subatributos'}`
                        : undefined
                    }
                  >
                    {badgeParts.join(' ')}
                  </span>
                )}

                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={`Editar detalhes de ${attr.name}`}
                  title="Propriedades avançadas e subatributos"
                  onClick={() => onInspectAttribute(attr.id)}
                >
                  →
                </button>

                <button
                  ref={(el) => {
                    if (el) {
                      removeBtnRefs.current.set(index, el);
                    } else {
                      removeBtnRefs.current.delete(index);
                    }
                  }}
                  type="button"
                  className={`${styles.iconBtn} ${styles.removeBtn}`}
                  aria-label={
                    subCount > 0
                      ? `Remover ${isSubAttribute ? 'subatributo' : 'atributo'} ${attr.name} e ${subCount} ${subCount === 1 ? 'subatributo' : 'subatributos'}`
                      : `Remover ${isSubAttribute ? 'subatributo' : 'atributo'} ${attr.name}`
                  }
                  title={
                    subCount > 0
                      ? `Remover e apagar ${subCount} ${subCount === 1 ? 'subatributo' : 'subatributos'}`
                      : isSubAttribute
                        ? 'Remover subatributo'
                        : 'Remover atributo'
                  }
                  onClick={() => handleRemove(index, attr.id, attr.name)}
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className={styles.quickAddRow}>
        <input
          ref={quickInputRef}
          type="text"
          className={styles.quickAddInput}
          value={quickName}
          aria-label={isSubAttribute ? 'Novo subatributo' : 'Novo atributo'}
          placeholder={inputPlaceholder}
          onChange={(e) => setQuickName(e.target.value)}
          onKeyDown={handleQuickKeyDown}
        />
        <button
          type="button"
          className={styles.quickAddBtn}
          aria-label={isSubAttribute ? 'Adicionar subatributo' : 'Adicionar atributo'}
          title={
            isSubAttribute
              ? 'Adicionar subatributo (ou pressione Enter no campo)'
              : 'Adicionar atributo (ou pressione Enter no campo)'
          }
          onClick={() => handleQuickAdd(true)}
        >
          +
        </button>
      </div>

      <span className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
    </div>
  );
}
