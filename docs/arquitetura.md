# Arquitetura e Design System do NexoER

Este documento descreve a organização do código e as decisões visuais seguidas pelo projeto.

## 1. Arquitetura de Software

O NexoER usa **Clean / Hexagonal enxuta com Fluxo Unidirecional por Comandos**.

```text
src/
├── core/          # Domínio puro (TypeScript sem React, DOM ou navegador)
│   ├── model/     # AST semântica EER (desacoplada da notação visual)
│   ├── commands/  # Operações imutáveis (AddEntity, MoveNode, SetCardinality...)
│   ├── geometry/  # Cálculos de âncoras, snap à grade e posicionamento
│   ├── semantics/ # Leitura em frase natural e validador didático
│   └── io/        # Serialização e validação do formato .nexoer.json
├── app/           # Camada de aplicação (estado, histórico undo/redo, portas)
└── ui/            # Camada visual (React + SVG interativo + CSS)
    ├── tokens/    # Design Tokens (claro/escuro) e estilos base
    ├── canvas/    # Renderizadores SVG (notação Heuser/brModelo)
    ├── panels/    # Barra de ferramentas, inspetor e validador
    └── components/
```

### Regras de dependência

- **`src/core/`** não importa nada de `src/app/` nem de `src/ui/`, e não acessa APIs do navegador.
- **`src/app/`** depende de `src/core/` e define as portas de integração (como persistência local e exportação de imagem) sem prender o domínio ao browser.
- **`src/ui/`** consome `src/app/` e `src/core/`, disparando comandos em vez de alterar o diagrama diretamente.
- **Modelo semântico desacoplado:** os dados guardam o significado do diagrama (entidades, atributos, relacionamentos, cardinalidades, especializações) separado do estilo visual. Isso permite adicionar outras notações no futuro, como as elipses clássicas de Peter Chen, sem quebrar arquivos antigos.

## 2. Design System: Estúdio Técnico Limpo

O visual prioriza contraste alto e leitura fácil tanto na tela do notebook quanto projetado em sala de aula.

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

- **Não depender apenas de cor:** estados visuais (chave identificadora `●` vs atributo comum `○`, erro vs aviso, entidade fraca vs forte) usam forma, símbolo, texto ou atributo ARIA em conjunto com a cor.
- **Navegação por teclado:** `:focus-visible` explícito em todos os controles interativos.
- **Tema claro e escuro:** alternância manual salva localmente, respeitando a preferência do sistema (`prefers-color-scheme`) por padrão.
