# Changelog

Todas as mudanças notáveis deste projeto serão documentadas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto segue [Semantic Versioning](https://semver.org/lang/pt-BR/) (`major.minor.patch`).

## [0.6.0] - 2026-12-14

### Adicionado
- **Nova identidade visual (`Nexo Negativo`)**: monograma `N` geométrico com losango de relacionamento no espaço negativo em 2 caminhos vetoriais, componente `<NexoLogo />` sensível ao tema, `public/favicon.svg` adaptativo para abas claras/escuras e gerador puro em Node (`scripts/generate-brand-icons.mjs`) produzindo ícones PNG (`192×192`, `512×512`), `maskable` (zona segura W3C) e `apple-touch-icon` (`180×180`).
- **PWA instalável e funcionamento offline**: Service Worker (`public/sw.js`, cache `nexoer-shell-v0.6.0`) com estratégia *Network-First* para navegação/manifest e *Cache-First* para assets estáticos no escopo do GitHub Pages, registrado de forma segura via `src/app/pwa.ts`.
- **Galeria de 5 estudos de caso brasileiros (`Arquivo ▾ → Exemplos didáticos (Brasil)...`)**: modelos EER prontos com nota de Minimundo e observações para Dicionário de Dados cobrindo *Comércio Varejista & Pedidos*, *Indústria Metalúrgica — PCP & Estrutura de Produto (BOM)*, *Clínica Médica / UBS* (entidade associativa), *Condomínio Residencial* (entidade fraca + chave parcial) e *Cooperativa Agroindustrial* (especialização `(t,e)` + relacionamento ternário), em modal acessível (`ExamplesModal`).
- **Ajustar à tela (`Ajustar` / `Ctrl+0`)**: enquadra e centraliza automaticamente o diagrama inteiro na área visível do canvas (`computeFitToScreenViewport`), também acionado ao abrir exemplos ou arquivos `.nexoer.json`.
- **Duplicação rápida (`Ctrl+D` / botão `Duplicar`)**: comando puro `duplicateNodes` que clona entidades (com subárvores de atributos e pares associativos), relacionamentos (preservando ligações internas entre nós duplicados), especializações e notas em um único passo de Undo.
- **Duplo clique para editar**: clicar duas vezes em qualquer entidade, relacionamento, atributo ou nota no canvas abre o painel lateral (se recolhido) e já foca e seleciona o campo principal de edição.
- **Modo projetor (botão `Painel` recolhível)**: recolhe ou reabre o painel lateral pela barra superior, exibindo um contador discreto de avisos de validação quando recolhido.
- **Grade de pontos SVG escalável (`<pattern>`)** alinhada ao zoom e pan reais do canvas e suporte a **Alto Contraste do sistema (`@media (forced-colors: active)`)**.

### Alterado
- **Leitura de cardinalidades na fraseologia clássica de Heuser** (`src/core/semantics/cardinalityReader.ts`): frases agora utilizam *"Cada ocorrência de `<Entidade>`..."* e *"ocorrência(s) de `<Outra>`"*, eliminando concordâncias artificiais independentemente do gênero ou número do nome escolhido pelo aluno.

## [0.5.0] - 2026-12-13

### Adicionado
- Editor de **Observações** com rascunho local (`DraftTextarea`) no painel lateral para o diagrama geral, entidades, atributos, relacionamentos e especializações (`src/ui/components/DraftTextarea.tsx`, `src/ui/panels/QuickEditBar.tsx`).
- Gerador puro de **Dicionário de Dados em Markdown** (`src/core/io/dataDictionary.ts`) e opção **`Dicionário de Dados — Markdown (.md)`** no menu **Exportar**, documentando entidades, atributos (com propriedades, sub-atributos e cardinalidades), relacionamentos com leitura Heuser, especializações e notas.
- **Blocos de nota livres no canvas (`+ Nota`)** com quebra automática de linhas compartilhada entre canvas interativo e exportação SVG/PNG/P&B (retrocompatível com `schemaVersion: 1`), participando de seleção por área, arraste em grupo e `Delete` em lote.
- **Alinhamento e distribuição de múltiplos nós** (*Esquerda*, *Centro H*, *Direita*, *Topo*, *Centro V*, *Base*, *Horizontal* e *Vertical*) no cartão de multi-seleção da `QuickEditBar`, preservando atributos filhos e pares associativos em um único passo de Undo (`src/core/commands/layoutCommands.ts`).
- **Lista e criação rápida de atributos no painel lateral (`AttributeListEditor`)** em Entidades, Relacionamentos e Atributos Compostos (com criação em rajada por `Enter`, edição inline, toggle rápido de `●` identificador / `◉` chave parcial e botão `← Voltar` para o dono), além de manter o foco na entidade/relacionamento raiz ao clicar em `+ Atributo` na barra superior.
- **Hastes ortogonais em escadinha `L` (estilo brModelo Desktop)** para atributos acima/abaixo de entidades e relacionamentos (e garfo ortogonal para atributos compostos) compartilhadas entre o canvas e as exportações SVG/PNG/P&B (`src/core/geometry/scene.ts`).
- **Organização automática de atributos (`Organizar atributos`)** para entidades e relacionamentos, empilhando identificadores primeiro em escadinha `L` acima do elemento (ou abaixo se o topo estiver ocupado) e liberando as laterais para relacionamentos.

## [0.4.0] - 2026-12-12

### Adicionado
- Auto-save local no navegador (`nexoer:v1:autosave`) com debounce de 400 ms, flush síncrono ao ocultar ou fechar a aba, restauração automática no carregamento e cópia de segurança caso o conteúdo salvo esteja corrompido (`src/app/storage.ts`).
- Detecção de conflito entre múltiplas abas abertas (`tabId`), pausando a sobrescrita silenciosa e oferecendo escolha entre carregar a versão da outra aba (com suporte a `Ctrl+Z`) ou manter a atual.
- Menu acessível **Arquivo** (*Novo diagrama*, *Abrir arquivo*, *Carregar exemplo*), botão **Salvar** e menu **Exportar** na barra superior, além de atalhos globais `Ctrl+S` e `Ctrl+O` e abertura de `.nexoer.json` por arrastar-e-soltar no estúdio (`src/app/fileIo.ts`, `src/ui/App.tsx`).
- Sanitizador multiplataforma de nomes de arquivo (`toSafeFilename`) tratando caracteres proibidos, sufixos duplicados, limite de 80 caracteres e nomes reservados do Windows (`src/core/io/filename.ts`).
- Campo opcional `notes` nos elementos EER (preparado para o Dicionário de Dados da `0.5.0`), migrador de schema com aviso claro para arquivos de versões futuras e suporte a BOM UTF-8 na importação (`src/core/io/serializer.ts`).
- Cena geométrica EER compartilhada (`src/core/geometry/scene.ts`) e gerador puro de SVG autocontido (`src/core/io/svgExporter.ts`) com cálculo exato de bounding box e três temas: **Colorido Claro**, **Tema Escuro** e **Preto e Branco (ABNT / Prova)**.
- Rasterizador seguro SVG → PNG em alta resolução (2x) com fundo sólido opaco e limite de segurança de `8192px` / `32 MP` (`src/app/exportImage.ts`).
- Campos `"id": "./"` e `"scope": "./"` em `public/manifest.webmanifest` preparando o escopo PWA no subcaminho do GitHub Pages.
- Seleção por área (retângulo marquee) com o botão esquerdo do mouse no fundo do canvas, suporte a multi-seleção (`Shift+Clique`, `Shift+Área`, `Ctrl+A`), arraste e exclusão em grupo em um único passo de Undo (`translateNodes`, `removeNodes`) e pan via botão do meio (scroll pressionado), `Espaço + arraste` ou botão **Mover tela**.

### Corrigido
- Modo **Conectar** agora desativa automaticamente após concluir uma ligação (voltando ao seletor padrão, com `Shift` opcional para manter ativo em ligações seguidas e clique no fundo para cancelar).
- Acesso seguro ao `localStorage` (`safeStorage`) evitando erro `SecurityError` em navegadores com armazenamento bloqueado ou iframes restritos (como Moodle/Canvas).
- Espaçamento da linha dupla na especialização total ajustado para manter nitidez em impressão P&B e zoom padrão.
- Reorganização da `Toolbar` removendo `Exemplo` e `Novo` para manter a barra em uma única linha em telas `1366×768`.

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
