import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { DiagramNotation } from '../../core/index.ts';
import type { DocumentTabKind } from '../../app/workspace.ts';
import styles from './TabBar.module.css';

export interface TabBarItem {
  readonly id: string;
  readonly name: string;
  readonly notation: DiagramNotation;
  readonly kind: DocumentTabKind;
}

export interface TabBarProps {
  readonly tabs: readonly TabBarItem[];
  readonly activeTabId: string;
  readonly maxTabs: number;
  readonly onSelectTab: (tabId: string) => void;
  readonly onCreateTab: () => void;
  readonly onCloseTab: (tabId: string) => void;
}

/**
 * Barra de abas acessível (`<nav>` + `<ul>`, `aria-current="page"`, navegação por setas
 * e gerenciamento de foco ao fechar) para trabalhar com múltiplos projetos simultâneos.
 */
export function TabBar({
  tabs,
  activeTabId,
  maxTabs,
  onSelectTab,
  onCreateTab,
  onCloseTab,
}: TabBarProps) {
  const tabButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const shouldFocusActiveAfterCloseRef = useRef(false);
  const isAtLimit = tabs.length >= maxTabs;

  useEffect(() => {
    if (!shouldFocusActiveAfterCloseRef.current) return;
    shouldFocusActiveAfterCloseRef.current = false;
    tabButtonRefs.current.get(activeTabId)?.focus();
  }, [activeTabId, tabs]);

  const focusAndSelect = (index: number) => {
    const target = tabs[index];
    if (!target) return;
    onSelectTab(target.id);
    tabButtonRefs.current.get(target.id)?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (tabs.length <= 1) return;

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusAndSelect((index + 1) % tabs.length);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusAndSelect((index - 1 + tabs.length) % tabs.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusAndSelect(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusAndSelect(tabs.length - 1);
    }
  };

  const handleCloseClick = (tabId: string) => {
    shouldFocusActiveAfterCloseRef.current = true;
    onCloseTab(tabId);
  };

  return (
    <nav className={styles.bar} aria-label="Projetos abertos">
      <ul className={styles.tabList}>
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          const notationLabel = tab.notation === 'chen' ? 'Peter Chen' : 'Heuser / brModelo';
          return (
            <li
              key={tab.id}
              className={`${styles.tabItem} ${isActive ? styles.tabItemActive : ''}`}
              onMouseDown={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  handleCloseClick(tab.id);
                }
              }}
            >
              <button
                ref={(el) => {
                  if (el) {
                    tabButtonRefs.current.set(tab.id, el);
                  } else {
                    tabButtonRefs.current.delete(tab.id);
                  }
                }}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                className={styles.tabTrigger}
                title={`${tab.name} — Notação ${notationLabel} (Alt+${index + 1})`}
                onClick={() => onSelectTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                <span className={styles.tabName}>{tab.name}</span>
                <span className={styles.srOnly}>, notação {notationLabel}</span>
                <span
                  className={`${styles.notationPill} ${
                    tab.notation === 'chen' ? styles.notationPillChen : ''
                  }`}
                  aria-hidden="true"
                >
                  {tab.notation === 'chen' ? 'Chen' : 'Heuser'}
                </span>
              </button>
              <button
                type="button"
                className={styles.closeButton}
                aria-label={`Fechar aba ${index + 1}: ${tab.name}`}
                title={`Fechar aba "${tab.name}"`}
                onClick={() => handleCloseClick(tab.id)}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.addButton}
          disabled={isAtLimit}
          aria-label={
            isAtLimit
              ? `Limite de ${maxTabs} abas abertas atingido`
              : 'Abrir nova aba em branco'
          }
          title={
            isAtLimit
              ? `Limite de ${maxTabs} abas abertas atingido — feche uma aba para abrir outra`
              : `Nova aba em branco (${tabs.length}/${maxTabs})`
          }
          onClick={onCreateTab}
        >
          <span aria-hidden="true">+</span>
          <span className={styles.addLabel}>Nova aba</span>
        </button>
      </div>
    </nav>
  );
}
