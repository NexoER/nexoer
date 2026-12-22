<p align="center">
  <img src="public/logo.svg" alt="NexoER — marca Nexo Negativo" width="68" height="68" />
</p>

<h1 align="center">NexoER</h1>

<p align="center">
  Estúdio web open-source de <strong>Modelagem de Dados Conceitual (EER)</strong> na notação <strong>Heuser / brModelo</strong> — gratuito, sem servidor e pronto para sala de aula.
</p>

<p align="center">
  <a href="https://github.com/NexoER/nexoer/actions/workflows/ci.yml"><img src="https://github.com/NexoER/nexoer/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-2563EB.svg" alt="Licença MIT" /></a>
  <a href="https://nexoer.github.io/nexoer/"><img src="https://img.shields.io/badge/est%C3%BAdio-PWA%20offline-0D9488.svg" alt="Abrir estúdio online" /></a>
</p>

**Versão atual:** `v1.1.2` (Modelo Conceitual EER completo + importação `.brM3`) · **Abrir no navegador:** https://nexoer.github.io/nexoer/

---

## Por que o NexoER existe

O brModelo ajudou a formar gerações de alunos de Banco de Dados no Brasil, mas parou de receber atualizações e trava o ritmo da aula com instalação trabalhosa, interface datada e pouco retorno quando alguém inverte uma cardinalidade.

O **NexoER** roda direto no navegador (inclusive offline como **PWA**), sem conta, sem servidor e sem cookies ou rastreamento pessoal (no site oficial há apenas contagem agregada e anônima de acessos via Umami Cloud; seus diagramas nunca saem do navegador — veja [SECURITY.md](SECURITY.md)). Enquanto você modela, ele traduz cada relacionamento para português claro na convenção de Heuser e aponta erros comuns de modelagem em tempo real.

## Principais recursos

- **Notação Heuser / brModelo completa:** entidades (forte, fraca, associativa encapsulando relacionamento), relacionamentos (binário, ternário/n-ário, autorrelacionamento com papéis, identificador em losango duplo), atributos em pirulito com escadinha ortogonal `L` (`●` identificador, `◉` chave parcial, composto em garfo, cardinalidade explícita `(1,1)` / `(0,1)` / `(1,n)` / `(0,n)` e derivado tracejado), especialização/generalização `(t,e)` / `(p,s)` e blocos de nota livres na tela (`+ Nota`) com ajuste manual da largura pela borda.
- **Leitura em frase natural (Heuser / look-across):** traduz cada ponta de cardinalidade em frases objetivas (*"Cada ocorrência de Cliente pode estar associada a várias ocorrências (ou a nenhuma) de Pedido..."*), imune a concordâncias estranhas.
- **Validador didático ao vivo:** alerta sobre entidades fortes sem identificador, entidades fracas sem proprietária `(1,1)` ou em ciclo, relacionamentos identificadores sem fraca, atributos compostos unitários, ciclos em especialização e nomes duplicados — sempre explicando o porquê e como corrigir.
- **5 estudos de caso brasileiros prontos (`Arquivo ▾ → Exemplos didáticos`):**
  1. *Comércio Varejista & Pedidos* (iniciante: 1:N, N:N com atributos, composto, multivalorado, derivado)
  2. *Indústria Metalúrgica — PCP & BOM* (autorrelacionamento com papéis e chão de fábrica)
  3. *Clínica Médica / UBS* (entidade associativa `Consulta` encapsulando `Atendimento`)
  4. *Condomínio Residencial* (entidade fraca `Apartamento` + chave parcial + relacionamento identificador)
  5. *Cooperativa Agroindustrial* (especialização `(t,e)` + relacionamento ternário)
- **Exportação acadêmica e profissional:**
  - **PNG 2x** e **SVG vetorial autocontido** em **Colorido Claro**, **Tema Escuro** e **Preto e Branco (ABNT / Prova)** em `#000000`/`#FFFFFF` puros.
  - **Dicionário de Dados em Markdown (`.md`)** com entidades, atributos, propriedades, observações, relacionamentos, especializações e notas.
  - **Arquivo local `.nexoer.json` e importação `.brM3` (brModelo 3.x):** abra modelos conceituais legados do brModelo pelo menu **Arquivo** (`Ctrl+O`) ou arrastando para a tela, com salvamento automático no navegador e proteção multiaba.
- **Produtividade em laboratório, projetor e celular:** ajuste à tela (`Ctrl+0`), duplicação rápida (`Ctrl+D`), edição direta na tela por duplo clique ou `F2` (sem abrir o painel), alça de largura nas notas, alinhamento e distribuição de nós, reorganização rápida de atributos, painel recolhível (modo projetor), modal de ajuda (`?`), gestos de toque com 1 dedo e pinça (zoom), paleta revisada para daltonismo e projetores com **temas Claro, Escuro e P&B Acadêmico ao vivo**, e suporte a Alto Contraste (`forced-colors`).

## Atalhos principais

| Atalho / Gesto | Ação |
| :--- | :--- |
| `Duplo clique` ou `F2` | Editar nome/texto do elemento selecionado |
| `Ctrl+D` | Duplicar seleção (com atributos e conexões internas) |
| `Ctrl+0` | Ajustar o diagrama inteiro à tela |
| `Ctrl+Z` / `Ctrl+Y` | Desfazer / Refazer |
| `Ctrl+S` / `Ctrl+O` | Salvar `.nexoer.json` / Abrir arquivo |
| `Ctrl+A` / `Delete` | Selecionar tudo / Remover seleção |
| `Setas` / `Shift+Setas` | Mover nós na grade (`20 px`) ou com ajuste fino (`5 px`) |
| `Espaço` + arraste / botão do meio | Mover a tela (no celular: arraste com 1 dedo na área livre ou use pinça) |
| `?` | Abrir guia rápido de atalhos e notação Heuser |

## Arquitetura

O projeto usa **Clean / Hexagonal enxuta com Fluxo Unidirecional por Comandos**. Todo o domínio EER em `src/core/` é TypeScript puro, sem depender de React nem do navegador. Os detalhes completos estão em [docs/arquitetura.md](docs/arquitetura.md).

## Como rodar localmente

Pré-requisitos: Node.js 22 ou superior e npm.

```bash
npm install
npm run dev
```

Outros comandos:

```bash
npm run typecheck   # Checagem estrita de tipos TypeScript
npm test            # Suíte de testes Vitest
npm run build       # Typecheck + bundle de produção em dist/
npm run icons       # Regenera ícones PNG/maskable e card Open Graph (zero deps)
```

## Próximos passos

- **1.x:** Notação clássica de Peter Chen (elipses) alternável sobre o mesmo modelo semântico; modo exercício/gabarito para professores.
- **2.0.0:** Modelo Lógico Relacional com derivação passo a passo explicada (Conceitual → Lógico).
- **3.0.0:** Modelo Físico e geração de DDL SQL (PostgreSQL, MySQL, SQLite).

## Contribuindo e segurança

- Guia de contribuição: [CONTRIBUTING.md](CONTRIBUTING.md)
- Política de privacidade e segurança: [SECURITY.md](SECURITY.md)
- Histórico de versões: [CHANGELOG.md](CHANGELOG.md)

## Licença

[MIT](LICENSE)
