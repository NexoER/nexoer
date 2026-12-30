# Changelog

Todas as mudanças notáveis deste projeto serão documentadas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto segue [Semantic Versioning](https://semver.org/lang/pt-BR/) (`major.minor.patch`).

## [1.4.0] - 2026-12-29

### Adicionado
- **Modo Exercício e Gabarito para professores e alunos (`src/core/`, `src/app/sampleExercise.ts`, `src/ui/components/ExerciseBanner.tsx`, `src/ui/components/ExerciseModal.tsx`):**
  - **Extensão retrocompatível de `.nexoer.json` v1 (`CURRENT_SCHEMA_VERSION = 1`):** novo campo opcional `exercise` (`title`, `prompt`, `author?`, `mode: 'assessment' | 'self-study'`, `referenceDiagram?`) com validação estrita em `serializer.ts` (anti-recursão, `globalIds` isolado, limite de 500 elementos no gabarito embutido e proteção fail-closed que impede vazamento de gabarito no modo `assessment`).
  - **Comandos puros com Undo/Redo (`commands.ts`):** `setExercise`, `clearExercise`, `setExerciseReferenceDiagram`, `clearExerciseReferenceDiagram` e `buildStudentExerciseDiagram` (exportação para a turma em tela em branco, somente entidades convertendo associativas com segurança, ou cópia do canvas).
  - **Comparador semântico EER (`src/core/semantics/comparator.ts`) e relatório Markdown (`src/core/io/comparisonReport.ts`):** normalização PT-BR em dois passes (exato + flexível conservador preservando palavras invariáveis como `status`, `pais`, `mes`, `campus`), comparação recursiva de atributos compostos e suas 5 flags, emparelhamento de relacionamentos por multiconjunto de entidades participantes (incluindo auto-relacionamentos com pontas invertidas e múltiplos relacionamentos entre o mesmo par), reconhecimento de equivalência parcial entre entidade associativa e N:M, e especializações independentes da ordem dos subtipos (sem penalizar disjunção com 1 subtipo).
  - **Interface dedicada no estúdio:** botão **Exercício** na barra superior e item no menu `Arquivo`, faixa recolhível de enunciado (`ExerciseBanner`) isolada por aba acima do canvas, modal acessível (`ExerciseModal`) para autoria, exportação para alunos e comparação contra gabarito embutido, outra aba aberta ou arquivo `.nexoer.json`, com itens clicáveis que selecionam o elemento no canvas e cópia/download de feedback em `.md`.
  - **Exercício guiado pronto (`Biblioteca Universitária`):** acessível em 1 clique para demonstrar e praticar o fluxo completo de autoavaliação.
  - **Proteção no Sistema de Abas e Dicionário de Dados:** `isTabEmptyPristine` preserva abas de exercício em branco; `renderDataDictionaryMarkdown` inclui o enunciado escapado sem nunca expor o gabarito embutido.

## [1.3.1] - 2026-12-25

### Corrigido
- **Experiência do Sistema de Abas e foco (`App.tsx`, `TabBar.tsx`, `ExamplesModal.tsx`, `HelpModal.tsx`):**
  - Limpeza de banners de erro/aviso de importação ao alternar de aba ou restaurar aba fechada, evitando vazamento visual entre projetos.
  - Atalhos `Alt+1`..`Alt+6` agora funcionam mesmo com foco em campos editáveis (confirmando o texto em edição antes de trocar de aba), assim como o botão *"Manter esta janela"* no aviso de conflito entre janelas.
  - Fechar aba pelo botão do meio do mouse restaura o foco para a aba ativa restante (sem cair no `<body>`).
  - Abas inativas restauradas do `localStorage` ou de outra janela fazem enquadramento automático na primeira visita.
  - Subtítulo do modal de Exemplos, drop overlay (`.nexoer.json`, `.brM3` ou `.xml`), toasts contextuais (aba atual vs nova aba), guia de atalhos (`?`) e legibilidade dos títulos na barra de abas em telas mobile (`<= 640px`) atualizados.
- **Legendas sensíveis à notação no painel lateral (`QuickEditBar.tsx`):** ao alternar para Peter Chen, os rótulos do inspetor refletem os símbolos reais da notação (`sublinhado`, `elipse tracejada`, `linha dupla` e `d`/`s`).
- **Paridade de invariantes no núcleo (`serializer.ts`, `commands.ts`):** `deserializeDiagram` agora valida `associatedRelationshipId` com `isValidId`, impede duas entidades associativas no mesmo relacionamento ou associativa conectada ao próprio relacionamento encapsulado, e normaliza quebras de linha/espaços múltiplos em rótulos de linha única; `normalizeCanvasNoteText` aplica `.trim()` após truncamento.
- **Documentação e metadados (`README.md`, `docs/arquitetura.md`, `CHANGELOG.md`, `index.html`, `manifest.webmanifest`, `pwa.test.ts`):** sincronização de versão e recursos da série `1.1.x`–`1.3.x`, com trava automática de versão no `README.md`.

## [1.3.0] - 2026-12-25

### Adicionado
- **Sistema de abas para múltiplos projetos simultâneos (`src/app/workspace.ts`, `src/app/storage.ts`, `src/app/store.ts`, `src/ui/components/TabBar.tsx`):**
  - Até **6 projetos abertos ao mesmo tempo** na barra de abas acessível (`<nav>`/`<ul>` com `aria-current="page"`, setas de navegação, `Home`/`End`, clique do meio para fechar e atalhos `Alt+1`..`Alt+6`).
  - **Estado totalmente isolado por aba:** cada aba mantém sua própria notação visual (`Heuser | Chen`), histórico de desfazer/refazer, seleção e viewport (`zoom`/`pan`), permitindo comparar projetos em notações diferentes lado a lado sem alterar o formato `.nexoer.json` v1.
  - **Abertura e fechamento ergonômicos:** `Arquivo → Novo diagrama`, `Abrir`, Drag & Drop e Exemplos abrem em nova aba (reaproveitando uma aba vazia intocada quando aplicável); fechar aba oferece **Desfazer** no toast restaurando a aba na mesma posição com histórico e viewport preservados.
  - **Persistência `nexoer:v2:workspace` e `nexoer:v2:active_tab` com migração automática:** restaura automaticamente todas as abas e a aba ativa ao recarregar, migrando de forma transparente qualquer rascunho salvo no formato legado `nexoer:v1:autosave`, sem serializar o workspace inteiro durante pan/zoom, seleção ou troca de aba.
  - **Fundação preparada para futuros tipos de modelagem:** discriminador `kind: 'conceptual'` por aba pronto para receber abas independentes de Modelo Lógico no futuro.

## [1.2.0] - 2026-12-23

### Adicionado
- **Notação clássica de Peter Chen (elipses) alternável sobre o mesmo modelo semântico (`src/core/geometry/`, `src/core/io/svgExporter.ts`, `src/ui/`):**
  - Seletor **`Heuser | Chen`** na barra superior (preferência local salva em `localStorage`, sem alterar o formato `.nexoer.json` v1).
  - **Atributos em elipses:** elipse simples, elipse dupla para multivalorado, elipse tracejada para derivado, sublinhado sólido para chave (`isIdentifier`), sublinhado tracejado para chave parcial (`isPartialKey`), sufixo discreto `(0,1)` / `(0,n)` preservando atributos opcionais e elipses filhas conectadas por hastes diretas à elipse do atributo composto (com camada de hastes abaixo das elipses opacas).
  - **Especialização em círculo (`d` / `s`):** padrão Elmasri & Navathe em PT-BR (disjunta / sobreposta), mantendo linha dupla para total e linha simples para parcial.
  - **Semântica preservada:** cardinalidades permanecem `(min,max)` *look-across* em ambas as notações, garantindo compatibilidade com relacionamentos ternários e com a leitura em frase natural.
  - **Auto-layout e exportação sensíveis à notação:** `autoArrangeAttributes`, `autoArrangeAllAttributes`, `getNextAttributePosition`, `findNodesInBox`, `InlineEditor`, exemplos didáticos brasileiros e exportação SVG/PNG 2x (Claro, Escuro e P&B ABNT) adaptam-se à notação ativa. Ao alternar notação em um diagrama com atributos, um banner inline discreto oferece reorganização e enquadramento em 1 clique (com suporte a `Ctrl+Z`).
  - **Guia rápido Peter Chen** adicionado ao modal de Ajuda (`?`).

### Corrigido
- **Ajuste de atributos em relacionamentos verticais (`layoutCommands.ts`, `scene.ts`):** `autoArrangeAttributes` agora analisa os 4 corredores (`top → bottom → right → left`) e posiciona atributos na lateral livre quando topo e base estão ocupados por ligações, eliminando o encosto entre `horas_acumuladas` de `Opera` e o rótulo `(0,n)` de `Maquina` no exemplo *Indústria Metalúrgica — PCP & BOM*.
- **Recolhimento automático do painel lateral ao redimensionar para mobile (`App.tsx`):** adicionado listener `matchMedia('(max-width: 920px)')` alinhado ao breakpoint CSS para recolher o painel automaticamente ao cruzar de desktop para mobile (sem reabrir à força ao voltar para desktop).

## [1.1.2] - 2026-12-22

### Corrigido
- **Revisão ortográfica (Acordo Ortográfico da Língua Portuguesa):** padronizados `subatributo`, `autorrelacionamento`, `multiaba`, `CEP`, `Muito larga (400 px)` e nomes padrão acentuados (`Relação`, `atributo`, `subatributo`, `Nova nota do diagrama`) na interface, no validador, no serializador, nos exemplos e na documentação.
- **Concordância, regência e pontuação:** corrigida a pluralização de subatributos no editor de atributos, a concordância de gênero nos avisos de elementos legados não suportados da importação `.brM3`, a regência em tooltips da barra de ferramentas, vírgulas ausentes e a uniformidade de pontuação nos toasts.
- **Consistência terminológica e clareza em PT-BR (UX Writing):** substituídos anglicismos e misturas de termos na interface (`auto-save` → `salvamento automático`, `canvas` → `tela`, `Grade ON/OFF` → `Grade ativa/inativa`, `resetar` → `restaurar`, remoção de `(Fit to screen)`), alinhados os rótulos do menu Exportar e do Dicionário de Dados, e atualizados metadados de `index.html`, `README.md`, `SECURITY.md` e `docs/arquitetura.md`.

## [1.1.1] - 2026-12-22

### Adicionado
- **Botão "Organizar todos os atributos" (`layoutCommands.ts`, `QuickEditBar.tsx`, `App.tsx`):** reorganiza todos os pirulitos de atributos do diagrama (entidades, relacionamentos, associativas e compostos) na escadinha `L` limpa em **1 único passo de desfazer (`Ctrl+Z`)**, disponível no painel lateral quando nenhum elemento está selecionado.

## [1.1.0] - 2026-12-22

### Adicionado
- **Importação de arquivos `.brM3` e `.xml` (brModelo 3.x conceitual):** agora é possível abrir modelos conceituais (`tpConceitual`) criados no brModelo desktop — tanto no formato binário nativo `.brM3` (Java Object Serialization) quanto no XML exportado — diretamente pelo menu **Arquivo → Abrir (`Ctrl+O`)** ou arrastando o arquivo para o canvas.
  - **Leitor binário Java e parser XML puros (`src/core/io/javaObjectStream.ts`, `src/core/io/brm3BinaryImporter.ts`, `src/core/io/xmlParser.ts`):** zero dependências externas, zero `DOMParser` e zero execução de código, com rejeição de `<!DOCTYPE>`/`<!ENTITY>` e limites de tamanho (2 MB), profundidade, handles e elementos.
  - **Conversor semântico completo (`src/core/io/brm3Importer.ts`):** mapeia entidades (fortes, fracas via linha dupla e associativas com relacionamento interno), relacionamentos (binários, n-ários, auto-relacionamento com papéis e identificadores), as 4 cardinalidades `(1,1)`/`(0,1)`/`(1,n)`/`(0,n)`, atributos (identificador, chave parcial em entidade fraca, opcional, multivalorado, composto com proteção contra ciclos e tipo preservado em observações), especializações (total/parcial, exclusiva/sobreposta) e blocos de texto (`<Texto>`).
  - **Decodificação UTF-8 e Windows-1252 (`src/app/fileIo.ts`):** preserva acentos em arquivos salvos por versões antigas do brModelo no Windows.
  - **Transparência na importação (`src/ui/App.tsx`):** exibe avisos dispensáveis quando o `.brM3` contém elementos legados sem equivalente direto (`Uniao`, `Legenda`, atributos ocultos ou ligações soltas), mantendo `Desfazer (Ctrl+Z)` e *Fit to screen* automáticos; arquivos não conceituais (ex.: `tpLogico`) recebem mensagem clara explicando o motivo.
- **Trava automática de pureza arquitetural (`src/core/architecture.test.ts`):** teste de CI garantindo que nenhum módulo em `src/core/` importe React nem acesse APIs de navegador (`window`, `document`, `localStorage`, `DOMParser`).

## [1.0.3] - 2026-12-21

### Corrigido
- **Foco e bordas da edição inline (`HeuserCanvas.tsx`):** `onBlur` não rouba mais o foco do controle clicado fora; `Enter` e `Esc` devolvem o foco ao nó `<g>` editado; e a caixa do editor agora respeita a largura/altura do canvas em mobile e zoom alto.
- **Gestos e acessibilidade da alça de nota (`HeuserCanvas.tsx` / `HeuserCanvas.module.css`):** guarda contra pan/pinch simultâneo durante o redimensionamento por toque, `blur()` do campo ativo, área de toque ampliada (`>= 24px`), suporte a `ArrowUp`/`ArrowDown` no `role="slider"` e anel de foco visível (WCAG 2.4.7).
- **Atalho `F2` global (`App.tsx`):** respeita `connectMode`, `panMode` e menus abertos, e evita disparo duplo com o nó SVG focado.
- **Paridade total do tema P&B Acadêmico (`tokens.css` / `HeuserCanvas.module.css`):** rótulo `NOTA` em `#000000` (`--node-tag-note`), borda tracejada (`6 3`) na nota e contorno `1px` nos badges de cardinalidade, espelhando 1:1 o exportador `PALETTES.bw`.
- **Acessibilidade e domínio (`QuickEditBar.tsx`, `HelpModal.tsx`, `commands.ts`, `store.ts`, `sw.js`):** `aria-describedby` e `.select:disabled` na cardinalidade do atributo, `aria-live="polite"` na leitura rápida, `role="group"` nas conexões, `role="region"` na ajuda, rótulo completo do tema atual, normalização simétrica de flags em `addAttribute`, `getNextThemeMode` puro, fallback offline no Cache-First do Service Worker e `theme_color` `#1D4ED8` no manifest.
- **Transparência e documentação (`SECURITY.md`, `README.md`, `docs/arquitetura.md`, `CONTRIBUTING.md`, `index.html`):** alinhada a política de privacidade descrevendo a contagem agregada sem cookies do Umami Cloud, atualizados os recursos e tabela de tokens `1.x`, e enxugada a CSP para os hosts exatos necessários.

## [1.0.2] - 2026-12-21

### Corrigido
- **CSP do Umami Cloud (`index.html`):** liberado `https://gateway.umami.is` (`https://*.umami.is`) em `connect-src` para o envio das métricas de acesso (`/api/send`).

## [1.0.1] - 2026-12-21

### Adicionado
- **Métricas de acesso sem cookies (Umami Cloud):** adicionado script `defer` restrito ao domínio de produção (`data-domains="nexoer.github.io"`) com CSP liberada apenas para `https://cloud.umami.is` e `https://api-gateway.umami.dev`, mantendo o estúdio 100% funcional offline e sem rastreamento por cookies.

## [1.0.0] - 2026-12-14

Primeiro lançamento estável do **NexoER** para **Modelagem de Dados Conceitual (EER)** na notação **Heuser / brModelo** — 100% web, open-source (MIT) e offline (PWA).

### Adicionado
- **Experiência mobile e toque (LinkedIn / smartphones e tablets):** enquadramento inicial automático (`fitDiagramToScreen`), painel lateral recolhido por padrão em telas `< 900 px`, `Toolbar` rolável horizontalmente em 1 linha, pan com 1 dedo no fundo do canvas e *pinch-to-zoom* com 2 dedos (`src/ui/canvas/HeuserCanvas.tsx`).
- **Modal acessível de Ajuda Rápida, Atalhos e Guia Heuser (`?`)** (`src/ui/components/HelpModal.tsx`), além de botão **`Duplicar (Ctrl+D)`** também para seleção única no inspetor e opção **`SVG — Vetorial Tema Escuro`** no menu **Exportar**.
- **Card Open Graph (`public/og-image.png`, `1200×630`)** e meta tags sociais (`og:*` e `twitter:card`) em `index.html`, mais `SECURITY.md`, templates `.github/` e documentação `1.0.0` atualizada (`README.md`, `docs/arquitetura.md`, `CONTRIBUTING.md`).
- **Novas regras didáticas EER no validador (`src/core/semantics/validator.ts`):** relacionamento identificador sem entidade fraca, detecção de ciclo fechado de entidades fracas sem proprietária forte raiz, atributo composto com apenas 1 sub-atributo e validações defensivas de entidade associativa.
- **Trava automática de sincronia de versão (`src/app/pwa.test.ts`):** garante no CI que `package.json`, `public/sw.js` (`CACHE_NAME`) e `src/ui/App.tsx` permaneçam sempre na mesma versão.
- **Edição do nome direto no canvas:** duplo clique ou `F2` abre um campo sobre a entidade, o relacionamento, o atributo ou a nota, sem abrir o painel lateral (bom para o projetor). `Enter` confirma, `Esc` cancela e a nota usa `Ctrl+Enter`. Cada edição gera um único passo no desfazer.
- **Largura da nota ajustável pela borda:** alça na borda direita da nota selecionada (mouse, toque e teclado com `←` `→` `Home` `End`). A altura continua automática e o canto superior esquerdo fica parado durante o arraste.
- **Cardinalidade explícita de atributos:** um seletor único com `(1,1)`, `(0,1)`, `(1,n)` e `(0,n)` no inspetor, mais um card novo no guia da Ajuda. O formato `.nexoer.json` não mudou.
- **Aviso de chave parcial incompatível** (`CONFLICTING_PARTIAL_KEY_FLAGS`) e leitura rápida do relacionamento logo abaixo do nome no inspetor.
- **Tema P&B Acadêmico ao vivo:** o botão de tema agora alterna entre Claro, Escuro e P&B (contorno preto sobre branco, como no livro do Heuser e em provas impressas).

### Alterado
- **Paleta revisada para daltonismo e projetor:** bordas mais escuras no tema claro, brilho das bordas reduzido no escuro, especialização em ameixa/magenta (antes confundia com o azul da entidade) e fundos dos nós mais marcados. A exportação SVG/PNG acompanha a mesma paleta.
- **Anel de seleção e origem da conexão com cores próprias**, que não se confundem mais com a cor do elemento selecionado.

### Corrigido
- **Invariantes unificados entre comandos e serializador (`src/core/`):** limites de tamanho de nome (`200`) e papel (`120`), sanitização de caracteres invisíveis/surrogates, clamp de coordenadas (`±1.000.000`), teto de `2000` elementos, contador monotônico em `createId`, unicidade de entidade associativa por relacionamento, bloqueio de auto-ligação associativa e exclusão mútua entre `isIdentifier` e `isMultivalued` em `updateAttribute`.
- **Paridade visual Dark Mode e P&B ABNT (`tokens.css`, `scene.ts`, `svgExporter.ts`):** preenchimentos opacos nos nós do tema escuro (eliminando vazamento da grade e da linha dupla de especialização total), alinhamento perpendicular de `parentLineEnd`, bordas pretas nos badges P&B, pilha de fontes macOS/iOS no exportador SVG, truncamento visual seguro para nomes longos e suporte a grafemas compostos (`Intl.Segmenter`) em notas e nomes de arquivo.
- **Sessão, Safari iOS e acessibilidade WCAG 2.1 AA:** limpeza do estado `externalConflict` ao abrir/criar novo diagrama, teto de `16 MP` na rasterização PNG para compatibilidade com WebKit Safari iOS/iPadOS, zoom centralizado nos botões `+`/`−`/`100%`, foco restaurado ao excluir nós no canvas, conformidade WCAG 2.5.3 (*Label in Name*) e 1.4.11 (*Non-text Contrast*) e endurecimento de permissões/`npm test` nos workflows do GitHub Actions.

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

[1.3.1]: https://github.com/NexoER/nexoer/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/NexoER/nexoer/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/NexoER/nexoer/compare/v1.1.2...v1.2.0
[1.1.2]: https://github.com/NexoER/nexoer/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/NexoER/nexoer/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/NexoER/nexoer/compare/v1.0.3...v1.1.0
[1.0.3]: https://github.com/NexoER/nexoer/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/NexoER/nexoer/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/NexoER/nexoer/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/NexoER/nexoer/releases/tag/v1.0.0
