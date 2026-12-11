# Arquitetura e Design System — NexoER

Este documento define o padrão arquitetural e visual seguido pelo **NexoER**.

## 1. Arquitetura de Software

O NexoER adota uma **Arquitetura Clean / Hexagonal enxuta combinada com Fluxo Unidirecional por Comandos**.

```text
src/
├── core/          # Domínio puro (TypeScript sem React, DOM ou navegador)
│   ├── model/     # AST semântica EER (desacoplada da notação visual)
│   ├── commands/  # Operações imutáveis (AddEntity, MoveNode, SetCardinality...)
│   ├── geometry/  # Cálculos de âncoras, snap à grade e posicionamento
│   ├── semantics/ # Leitura em frase natural e validador didático
│   └── io/        # Serialização/validação do formato .nexoer.json
├── app/           # Camada de aplicação (estado, histórico undo/redo, portas)
└── ui/            # Adaptador de apresentação (React + SVG interativo + CSS)
    ├── tokens/    # Design Tokens (claro/escuro) e estilos base
    ├── canvas/    # Renderizadores SVG (notação Heuser/brModelo)
    ├── panels/    # Barra de ferramentas, inspetor e validador
    └── components/
```

### Regras de dependência

- **`src/core/`** não importa nada de `src/app/` nem de `src/ui/`, e não usa APIs do navegador.
- **`src/app/`** depende de `src/core/` e define portas (ex.: persistência local, exportação de imagem) sem acoplar o domínio ao browser.
- **`src/ui/`** consome `src/app/` e `src/core/`, despachando comandos em vez de mutar o diagrama diretamente.
- **Modelo semântico desacoplado:** os dados do diagrama guardam *o que o modelo significa* (entidades, atributos, relacionamentos, cardinalidades, especializações) separados do estilo visual, permitindo adicionar outras notações (como elipses clássicas de Peter Chen) no futuro sem quebrar arquivos salvos.

## 2. Design System — "Estúdio Técnico Limpo"

Inspirado em ferramentas técnicas modernas (Figma / Linear) com foco em legibilidade para sala de aula e projeção em datashow.

### Paleta e Tokens Semânticos

| Papel | Tema Claro | Tema Escuro | Uso |
|---|---|---|---|
| Canvas (fundo) | `#F8FAFC` | `#0F172A` | Área de desenho com grade de pontos |
| Superfície | `#FFFFFF` | `#1E293B` | Painéis, cards e preenchimento de nós |
| Sutil / Grade | `#F1F5F9` / `#CBD5E1` | `#334155` | Fundos secundários e pontos da grade |
| Texto principal | `#0F172A` | `#F8FAFC` | Rótulos, títulos e corpo |
| Texto secundário | `#475569` | `#94A3B8` | Legendas, dicas e atalhos |
| Entidade | `#2563EB` | `#60A5FA` | Retângulos e foco primário |
| Relacionamento | `#0D9488` | `#2DD4BF` | Losangos e conexões semânticas |
| Aviso didático | `#D97706` | `#FBBF24` | Alertas pedagógicos no validador |
| Especialização | `#7C3AED` | `#A78BFA` | Triângulos de generalização/herança |
| Erro | `#DC2626` | `#F87171` | Violações estruturais |

### Tipografia

- **Interface e rótulos:** `Inter` (com fallback `system-ui, -apple-system, sans-serif`).
- **Cardinalidades, tipos e código:** `JetBrains Mono` (com fallback `ui-monospace, SFMono-Regular, monospace`).

### Acessibilidade

- **Nunca depender apenas de cor:** todo estado visual (chave identificadora `●` vs comum `○`, erro vs aviso, entidade fraca vs forte) é reforçado por forma, símbolo, texto ou atributo ARIA.
- **Navegação por teclado:** `:focus-visible` explícito em todos os controles interativos.
- **Suporte nativo a tema claro e escuro:** alternância manual com persistência e respeito à preferência do sistema (`prefers-color-scheme`).
