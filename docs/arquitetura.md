# Arquitetura e Design System do NexoER

Este documento descreve a organização do código, as fronteiras de dependência e as decisões visuais da série `1.x`.

## 1. Arquitetura de Software

O NexoER segue **Clean / Hexagonal enxuta com Fluxo Unidirecional por Comandos**:

```text
src/
├── core/                         # Domínio puro (TypeScript sem React, DOM ou navegador)
│   ├── model/
│   │   ├── types.ts              # AST semântica EER (desacoplada da notação visual)
│   │   └── diagram.ts            # Invariantes, sanitizadores, limites e queries puras
│   ├── commands/
│   │   ├── commands.ts           # Operações imutáveis (addEntity, duplicateNodes, translateNodes...)
│   │   ├── layoutCommands.ts     # Alinhamento, distribuição e autoArrangeAttributes (Heuser L + elipses Chen)
│   │   └── history.ts            # Pilha imutável de undo/redo com limite configurável
│   ├── geometry/
│   │   ├── layout.ts             # Grade, âncoras em retângulos/losangos/elipses e curvas de autorrelacionamento
│   │   └── scene.ts              # Cena geométrica compartilhada (Heuser + Peter Chen, canvas + SVG/PNG + bounds)
│   ├── semantics/
│   │   ├── cardinalityReader.ts  # Leitura em frase natural Heuser (look-across)
│   │   └── validator.ts          # Validador didático EER em tempo real
│   ├── io/
│   │   ├── serializer.ts         # Validação e migração estrita de .nexoer.json
│   │   ├── javaObjectStream.ts   # Leitor binário Java Object Serialization puro (somente de dados)
│   │   ├── brm3BinaryImporter.ts # Conversor de .brM3 binário (brModelo 3.x) -> árvore XML interna
│   │   ├── xmlParser.ts          # Parser XML puro e endurecido (sem DOM, proteção contra XXE)
│   │   ├── brm3Importer.ts       # Conversor de modelos conceituais .brM3 / .xml (brModelo 3.x) -> v1
│   │   ├── svgExporter.ts        # Gerador puro de SVG autocontido (Claro, Escuro, P&B ABNT)
│   │   ├── dataDictionary.ts     # Gerador de Dicionário de Dados em Markdown (.md)
│   │   └── filename.ts           # Sanitizador multiplataforma de nomes de arquivo
│   ├── index.ts                  # API pública consolidada do domínio EER
│   └── architecture.test.ts      # Trava de CI que impede imports de React/DOM/navegador em src/core/
├── app/                          # Camada de aplicação (estado, sessão e adaptadores web)
│   ├── workspace.ts              # Operações puras de gerenciamento de múltiplas abas (até 6 projetos, notação independente e discriminador de tipo)
│   ├── store.ts                  # Hook de sessão multiabas (histórico, viewport e notação isolados por aba, tema e conflito entre janelas)
│   ├── storage.ts                # Salvamento automático resiliente em localStorage (nexoer:v2:workspace + nexoer:v2:active_tab, com migração de v1)
│   ├── fileIo.ts                 # Abertura/download seguro de arquivos locais
│   ├── exportImage.ts            # Rasterizador SVG -> PNG 2x (teto 8192px / 16 MP iOS-safe)
│   ├── pwa.ts                    # Registro resiliente do Service Worker offline
│   ├── sampleDiagram.ts          # Exemplo inicial rápido (Loja Online)
│   └── brazilianExamples.ts      # Catálogo didático com 5 estudos de caso brasileiros
└── ui/                           # Camada visual (React + SVG interativo + CSS Modules)
    ├── tokens/                   # Design Tokens (claro/escuro/opacos) e base.css (forced-colors)
    ├── canvas/                   # HeuserCanvas SVG (renderiza Heuser e Peter Chen; mouse, teclado, toque 1 dedo e pinça)
    ├── panels/                   # Toolbar e QuickEditBar (inspetor, leitura e validador)
    └── components/               # NexoLogo, TabBar, ExamplesModal, HelpModal, AttributeListEditor, DraftTextInput, DraftTextarea
public/
├── sw.js                         # Service Worker offline (Network-First navegação, Cache-First assets)
├── manifest.webmanifest          # Manifesto PWA com ícones any + maskable
├── logo.svg / favicon.svg        # Marca Nexo Negativo vetorial + favicon adaptativo claro/escuro
└── og-image.png                  # Card Open Graph 1200×630 para compartilhamento social
```

### Regras de dependência

- **`src/core/`** não importa nada de `src/app/` nem de `src/ui/`, e não acessa `window`, `document` ou `localStorage`.
- **`src/app/`** depende de `src/core/` e encapsula as portas do navegador (armazenamento, arquivos, rasterização PNG e Service Worker).
- **`src/ui/`** consome `src/app/` e `src/core/`, disparando comandos imutáveis em vez de mutar o diagrama diretamente.
- **Modelo semântico desacoplado:** os dados guardam o significado EER separado da renderização visual, permitindo alternar em tempo real entre a notação Heuser/brModelo e a notação clássica de Peter Chen (elipses) — além de preparar a derivação Lógica/Física — sem quebrar arquivos `.nexoer.json`.

## 2. Design System: Estúdio Técnico Limpo

O visual prioriza contraste WCAG 2.1 AA e leitura confortável tanto em laboratório (`1366×768`) quanto projetado em sala de aula ou aberto no celular.

### Paleta e Tokens Semânticos

| Papel | Tema Claro | Tema Escuro | Tema P&B Acadêmico | Uso |
| :--- | :--- | :--- | :--- | :--- |
| Canvas (fundo) | `#F8FAFC` | `#0F172A` | `#FFFFFF` | Área de desenho com grade de pontos SVG `<pattern>` |
| Superfície | `#FFFFFF` | `#1E293B` | `#FFFFFF` | Painéis, cards e preenchimento de entidades |
| Sutil / Grade | `#F1F5F9` / `#CBD5E1` | `#334155` | `#F4F4F5` / `#D4D4D8` | Fundos secundários e pontos da grade |
| Texto principal | `#0F172A` | `#F8FAFC` | `#000000` | Rótulos, títulos e corpo |
| Texto secundário | `#475569` | `#CBD5E1` | `#18181B` | Legendas, dicas e atalhos |
| Entidade | `#1D4ED8` | `#60A5FA` | `#000000` | Retângulos, identificadores e foco primário |
| Relacionamento | `#0F766E` | `#26B8A6` | `#000000` | Losangos e conexões semânticas |
| Aviso didático / Nota | `#B45309` | `#E5A31A` | `#B45309` (UI) / `#000000` (nota) | Alertas pedagógicos e blocos de nota (`--node-stroke-note`, `--node-tag-note`) |
| Especialização | `#86198F` | `#E879F9` | `#000000` | Triângulos de generalização/herança (distinguível de azul em deuteranopia) |
| Erro | `#DC2626` | `#F87171` | `#B91C1C` | Violações estruturais no validador |
| Seleção / Origem conexão | `#0F172A` / `#B45309` | `#F8FAFC` / `#FBBF24` | `#1D4ED8` / `#0F766E` | `--color-selection` e `--color-connect-source` desacoplados das cores dos nós |
| Preenchimentos opacos de nós | `#DBEAFE` / `#E6F7F5` / `#FAE8FF` / `#FEF3C7` | `#172554` / `#13383A` / `#271A45` / `#332711` | `#FFFFFF` | Impedem vazamento da grade e garantem paridade 1:1 com o exportador SVG/PNG |

### Identidade visual (`Nexo Negativo`) e PWA offline

- A marca **Nexo Negativo** é composta por apenas 2 caminhos vetoriais simétricos formando um monograma `N` com losango de relacionamento no espaço negativo.
- O `public/favicon.svg` adapta automaticamente sua paleta para abas claras e escuras via `@media (prefers-color-scheme: dark)`.
- O Service Worker (`public/sw.js`) usa isolamento estrito por `cacheName`, pré-cache dos assets com hash já na primeira visita e `Content-Security-Policy` restritiva em `index.html` (liberando apenas a própria origem e os endpoints do Umami Cloud sem cookies em produção).

### Acessibilidade (WCAG 2.1 AA)

- **Não depender apenas de cor:** estados visuais (chave `●` vs atributo `○`, chave parcial `◉` sublinhada, erro vs aviso, entidade fraca vs forte) combinam forma, símbolo, texto e ARIA.
- **Teclado e Alto Contraste:** foco visível (`:focus-visible`), `F2`/duplo clique para edição, atalhos documentados no modal `?` e suporte completo a `@media (forced-colors: active)` preservando `Highlight`, `Canvas` e `CanvasText`.
