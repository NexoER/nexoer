# Contribuindo com o NexoER

Obrigado pelo interesse em ajudar a construir uma ferramenta aberta de modelagem de dados para estudantes e professores!

## Arquitetura e regras essenciais

Antes de codar, leia [docs/arquitetura.md](docs/arquitetura.md). A regra de ouro do projeto é:

- **`src/core/` é TypeScript puro:** nunca importe `react`, `react-dom` ou APIs do navegador (`window`, `document`, `localStorage`) dentro do núcleo de domínio. Isso garante testes rápidos e abre caminho para futuras camadas (Modelo Lógico na `2.0.0` e Físico na `3.0.0`).
- **Idioma:** código, tipos, funções e identificadores em inglês; interface do usuário, documentação e mensagens de commit em português (PT-BR).
- **Acessibilidade:** nunca comunique estados (seleção, erro, aviso, tipo) apenas por cor — combine forma, texto, ícone ou atributo ARIA.

## Fluxo de contribuição

1. Crie uma branch a partir da `main` (ex.: `feat/entidade-fraca`, `fix/atalho-zoom`).
2. Faça commits seguindo [Conventional Commits](https://www.conventionalcommits.org/pt-br/):
   - `feat:` nova funcionalidade
   - `fix:` correção de bug
   - `docs:` documentação
   - `refactor:` refatoração sem mudança de comportamento
   - `test:` adição ou ajuste de testes
   - `chore:` manutenção, build, dependências
3. Escreva testes Vitest (`*.test.ts`) ao lado dos módulos alterados em `src/core/` e `src/app/`.
4. Antes de abrir o Pull Request, garanta que todos os checks passam:

```bash
npm run typecheck
npm test
npm run build
```

## Versionamento

Seguimos **SemVer (`major.minor.patch`)** e registramos mudanças relevantes no [CHANGELOG.md](CHANGELOG.md).
