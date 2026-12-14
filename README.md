# NexoER

Editor aberto de modelagem de dados para uso em sala de aula, estudos e projetos do dia a dia.

Versão atual: `v0.6.0`. A versão `1.0.0` foca no **Modelo Conceitual (EER)** usando a notação de Heuser (a mesma adotada pelo brModelo).

Demo publicada: https://nexoer.github.io/nexoer/

## Por que o NexoER existe

O brModelo ajudou a consolidar o ensino de modelagem de dados no Brasil, mas parou de receber atualizações e atrapalha no uso diário. Alunos esbarram em problemas de instalação, interface antiga e pouca orientação na hora de errar uma cardinalidade.

O NexoER resolve isso rodando direto no navegador, sem precisar de servidor e com suporte a uso offline (PWA). Enquanto você desenha, a ferramenta explica as relações em português claro e aponta falhas comuns de modelagem.

## O que entra na v1.0.0 (Modelo Conceitual EER)

- **Notação Heuser / brModelo:** entidades (forte, fraca, associativa), relacionamentos (binário, ternário, auto-relacionamento, identificador), atributos em pirulito (`○` / `●`, composto, multivalorado, derivado, opcional), especialização/generalização (total/parcial, exclusiva/sobreposta) e cardinalidades `(min, max)`.
- **Leitura em frase natural:** tradução das cardinalidades para frases em português simples para conferir se o modelo faz sentido.
- **Validador didático em tempo real:** avisa sobre erros comuns de modelagem explicando o porquê e como corrigir.
- **Uso sem servidor, exemplos brasileiros e exportação:** salvamento automático no navegador, uso offline (PWA), galeria com 5 estudos de caso brasileiros e exportação em PNG, SVG, Dicionário de Dados Markdown (`.md`) e JSON (`.nexoer.json`).

## Arquitetura

O código segue Clean / Hexagonal enxuta com fluxo unidirecional por comandos. Todo o domínio EER fica em `src/core/`, sem depender de React nem do navegador. Os detalhes estão em [docs/arquitetura.md](docs/arquitetura.md).

## Como rodar localmente

Pré-requisitos: Node.js 22 ou superior e npm.

```bash
npm install
npm run dev
```

Outros comandos:

```bash
npm run typecheck   # Checa tipos TypeScript
npm test            # Roda os testes unitários (Vitest)
npm run build       # Gera os arquivos de produção em dist/
```

## Contribuindo

Veja as orientações de branch, testes e estilo em [CONTRIBUTING.md](CONTRIBUTING.md).

## Licença

[MIT](LICENSE)
