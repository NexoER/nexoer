# Changelog

Todas as mudanças notáveis deste projeto serão documentadas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto segue [Semantic Versioning](https://semver.org/lang/pt-BR/) (`major.minor.patch`).

## [0.3.0] - 2026-12-11

### Adicionado
- Geometria pura de grade, âncoras nas bordas de retângulos e losangos, posicionamento de cardinalidades e curvas de auto-relacionamento (`src/core/geometry/layout.ts`).
- Estado de sessão da aplicação com histórico undo/redo, seleção, viewport (pan/zoom) e diagrama inicial de exemplo (`src/app/store.ts`, `src/app/sampleDiagram.ts`).
- Canvas SVG interativo na notação Heuser/brModelo com suporte a entidades (forte, fraca, associativa), relacionamentos (normal e identificador), pirulitos (`○`/`●`, chave parcial, derivado, opcional, multivalorado), especialização/generalização e auto-relacionamentos (`src/ui/canvas/HeuserCanvas.tsx`).
- Barra de ferramentas, painel de edição rápida com leitura natural e validador didático ao vivo, além de atalhos de teclado (`Ctrl+Z`, `Ctrl+Y`, `Delete`, `Esc`).
- Pan arrastando com o botão do meio (scroll pressionado) em qualquer ponto do canvas, criação automática de losango ao ligar duas entidades diretamente (incluindo auto-relacionamento ao clicar duas vezes na mesma entidade) e escolha manual do lado da âncora de conexão (`Automático`, `Topo`, `Direita`, `Base`, `Esquerda`).

### Corrigido
- Edição de nomes com rascunho local (`DraftTextInput`), permitindo digitar espaços, limpar campos sem travar e gravar uma única entrada no histórico ao confirmar.
- Movimentação em cascata mantendo atributos, sub-atributos e o par entidade associativa / relacionamento encapsulado juntos ao arrastar.
- Representação da entidade associativa envolvendo o losango na notação Heuser/brModelo, sufixo `(0,n)` para atributo opcional multivalorado e linha dupla real na especialização total.
- Zoom ancorado sob o cursor com sensibilidade suavizada no scroll, largura dinâmica para nomes longos e criação de nós no centro da área visível com nomes únicos.
- Limpeza automática de seleção e origem de conexão após `Ctrl+Z` ou exclusão, além de preservação do histórico ao usar `Novo` ou `Exemplo`.
- Validação e serialização reforçadas contra ciclos em sub-atributos, ciclos indiretos em especializações, colisões de ID e regras de entidade fraca/identificador.
- Acessibilidade: foco visível por teclado nos nós do canvas, `aria-pressed`, movimentação pelas setas, `aria-label` em português, contraste WCAG AA na leitura de relacionamentos e avisos do validador clicáveis.

## [0.2.0] - 2026-12-11

### Adicionado
- Modelo semântico EER completo na notação Heuser/brModelo (`src/core/model/`), cobrindo entidades (forte, fraca, associativa), atributos (identificador, chave parcial, composto, multivalorado, derivado, opcional), relacionamentos com cardinalidades `(min,max)` e papéis, além de especialização/generalização.
- Comandos imutáveis para criar, editar, mover, conectar e remover elementos em cascata (`src/core/commands/commands.ts`).
- Pilha genérica de histórico undo/redo (`src/core/commands/history.ts`).
- Leitor em frase natural das cardinalidades na convenção Heuser (`src/core/semantics/cardinalityReader.ts`).
- Validador didático em tempo real com explicações e sugestões de correção (`src/core/semantics/validator.ts`).
- Serialização e validação completa do formato `.nexoer.json` com checagem de schema e referências (`src/core/io/serializer.ts`).

## [0.1.0] - 2026-12-11

### Adicionado
- Fundação do projeto **NexoER** sob licença MIT.
- Documentação de arquitetura Clean / Hexagonal enxuta e Design System em `docs/arquitetura.md`.
- Identidade visual "Estúdio Técnico Limpo" com tokens claro/escuro, manifesto PWA e logo SVG geométrico.
- Scaffold técnico com TypeScript, React, Vite, Vitest e workflows de CI e GitHub Pages.
- Esqueleto inicial de domínio (`ConceptualDiagram` com `schemaVersion: 1`) e testes unitários.
