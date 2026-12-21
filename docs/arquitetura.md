# Arquitetura e Design System do NexoER

Este documento descreve a organização do código, as fronteiras de dependência e as decisões visuais da versão `1.0.0`.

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
│   │   ├── layoutCommands.ts     # Alinhamento, distribuição e autoArrangeAttributes (escadinha L)
│   │   └── history.ts            # Pilha imutável de undo/redo com limite configurável
│   ├── geometry/
│   │   ├── layout.ts             # Grade, âncoras em retângulos/losangos e curvas de auto-relacionamento
│   │   └── scene.ts              # Cena geométrica compartilhada (canvas + SVG/PNG + bounds + grafemas)
│   ├── semantics/
│   │   ├── cardinalityReader.ts  # Leitura em frase natural Heuser (look-across)
│   │   └── validator.ts          # Validador didático EER em tempo real
│   └── io/
│       ├── serializer.ts         # Validação e migração estrita de .nexoer.json
│       ├── svgExporter.ts        # Gerador puro de SVG autocontido (Claro, Escuro, P&B ABNT)
│       ├── dataDictionary.ts     # Gerador de Dicionário de Dados em Markdown (.md)
│       └── filename.ts           # Sanitizador multiplataforma de nomes de arquivo
├── app/                          # Camada de aplicação (estado, sessão e adaptadores web)
│   ├── store.ts                  # Hook de sessão, histórico, viewport, tema e conflito multi-aba
│   ├── storage.ts                # Auto-save resiliente em localStorage (safeStorage)
│   ├── fileIo.ts                 # Abertura/download seguro de arquivos locais
│   ├── exportImage.ts            # Rasterizador SVG -> PNG 2x (teto 8192px / 16 MP iOS-safe)
│   ├── pwa.ts                    # Registro resiliente do Service Worker offline
│   ├── sampleDiagram.ts          # Exemplo inicial rápido (Loja Online)
│   └── brazilianExamples.ts      # Catálogo didático com 5 estudos de caso brasileiros
└── ui/                           # Camada visual (React + SVG interativo + CSS Modules)
    ├── tokens/                   # Design Tokens (claro/escuro/opacos) e base.css (forced-colors)
    ├── canvas/                   # HeuserCanvas SVG (mouse, teclado, 1-dedo pan e 2-dedos pinch)
    ├── panels/                   # Toolbar e QuickEditBar (inspetor, leitura e validador)
    └── components/               # NexoLogo, ExamplesModal, HelpModal, AttributeListEditor, DraftInputs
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
- **Modelo semântico desacoplado:** os dados guardam o significado EER separado da renderização visual, permitindo adicionar outras notações (como elipses clássicas de Peter Chen) e a derivação Lógica/Física sem quebrar arquivos `.nexoer.json`.

## 2. Design System: Estúdio Técnico Limpo

O visual prioriza contraste WCAG 2.1 AA e leitura confortável tanto em laboratório (`1366×768`) quanto projetado em sala de aula ou aberto no celular.

### Paleta e Tokens Semânticos

| Papel | Tema Claro | Tema Escuro | Uso |
| :--- | :--- | :--- | :--- |
| Canvas (fundo) | `#F8FAFC` | `#0F172A` | Área de desenho com grade de pontos SVG `<pattern>` |
| Superfície | `#FFFFFF` | `#1E293B` | Painéis, cards e preenchimento de entidades |
| Sutil / Grade | `#F1F5F9` / `#CBD5E1` | `#334155` | Fundos secundários e pontos da grade |
| Texto principal | `#0F172A` | `#F8FAFC` | Rótulos, títulos e corpo |
| Texto secundário | `#475569` | `#CBD5E1` | Legendas, dicas e atalhos |
| Entidade | `#2563EB` | `#60A5FA` | Retângulos, identificadores e foco primário |
| Relacionamento | `#0D9488` | `#2DD4BF` | Losangos e conexões semânticas |
| Aviso didático / Nota | `#D97706` | `#FBBF24` | Alertas pedagógicos e blocos de nota |
| Especialização | `#7C3AED` | `#A78BFA` | Triângulos de generalização/herança |
| Erro | `#DC2626` | `#F87171` | Violações estruturais |
| Preenchimentos opacos de nós | `#EFF6FF` / `#F0FDFA` / `#F5F3FF` / `#FFFBEB` | `#172554` / `#13383A` / `#271A45` / `#332711` | Impedem vazamento da grade e garantem paridade 1:1 com o exportador SVG/PNG |

### Identidade visual (`Nexo Negativo`) e PWA offline

- A marca **Nexo Negativo** é composta por apenas 2 caminhos vetoriais simétricos formando um monograma `N` com losango de relacionamento no espaço negativo.
- O `public/favicon.svg` adapta automaticamente sua paleta para abas claras e escuras via `@media (prefers-color-scheme: dark)`.
- O Service Worker (`public/sw.js`) usa isolamento estrito por `cacheName`, pré-cache dos assets com hash já na primeira visita e `Content-Security-Policy` restritiva em `index.html`.

### Acessibilidade (WCAG 2.1 AA)

- **Não depender apenas de cor:** estados visuais (chave `●` vs atributo `○`, chave parcial `◉` sublinhada, erro vs aviso, entidade fraca vs forte) combinam forma, símbolo, texto e ARIA.
- **Teclado e Alto Contraste:** foco visível (`:focus-visible`), `F2`/duplo clique para edição, atalhos documentados no modal `?` e suporte completo a `@media (forced-colors: active)` preservando `Highlight`, `Canvas` e `CanvasText`.
