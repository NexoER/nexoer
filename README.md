# NexoER

Modelador de dados open-source pensado para **aprendizado, ensino em sala de aula e uso diário**.

> **Status:** `v0.1.0` — Fundação do projeto. O foco do ciclo `1.0.0` é o **Modelo Conceitual (EER)** na notação **Heuser / brModelo**.

## Por que o NexoER existe?

Ferramentas clássicas como o brModelo padronizaram o ensino de modelagem conceitual no Brasil, mas ficaram paradas no tempo. O **NexoER** nasce como uma alternativa web moderna, gratuita, sem servidor e instalável como PWA offline — unindo um canvas fluido ao apoio pedagógico em tempo real.

## Escopo da v1.0.0 (Modelo Conceitual EER)

- **Notação Heuser / brModelo:** entidades (forte, fraca, associativa), relacionamentos (binário, ternário, auto-relacionamento, identificador), atributos em "pirulito" (`○` / `●`, composto, multivalorado, derivado, opcional), especialização/generalização (total/parcial, exclusiva/sobreposta) e cardinalidades `(min, max)`.
- **Leitura em frase natural:** tradução automática das cardinalidades para frases em português claro para ajudar alunos a validar o modelo.
- **Validador didático em tempo real:** aponta erros comuns de modelagem explicando o motivo e como corrigir.
- **100% Web + PWA Offline:** roda direto no navegador sem backend, com auto-save local e exportação para **PNG**, **SVG** e **JSON** (`.nexoer.json`).

## Arquitetura

O projeto segue **Clean / Hexagonal enxuta + Fluxo Unidirecional por Comandos**, mantendo o domínio EER (`src/core/`) totalmente isolado de React e DOM. Veja os detalhes em [docs/arquitetura.md](docs/arquitetura.md).

## Como rodar localmente

Pré-requisitos: Node.js 22+ e npm.

```bash
npm install
npm run dev
```

Outros comandos úteis:

```bash
npm run typecheck   # Checagem estrita de tipos TypeScript
npm test            # Executa os testes unitários (Vitest)
npm run build       # Gera o build de produção em dist/
```

## Contribuindo

Contribuições são muito bem-vindas! Leia [CONTRIBUTING.md](CONTRIBUTING.md) antes de abrir seu primeiro Pull Request.

## Licença

Distribuído sob a licença [MIT](LICENSE).
