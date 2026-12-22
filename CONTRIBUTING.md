# Contribuindo com o NexoER

Este guia reúne o que você precisa saber antes de enviar código ou documentação para o projeto.

## Arquitetura e regras do código

Leia [docs/arquitetura.md](docs/arquitetura.md) antes de mexer na estrutura. Alguns pontos não mudam:

- **`src/core/` é TypeScript puro:** não importe `react`, `react-dom` nem APIs do navegador (`window`, `document`, `localStorage`) dentro do núcleo. Isso mantém os testes rápidos e prepara o terreno para o Modelo Lógico (`2.0.0`) e o Físico (`3.0.0`).
- **Idioma:** código, tipos, funções e identificadores em inglês. Interface, documentação e mensagens de commit em português (PT-BR), com textos claros e diretos (sem jargão artificial ou frases infladas).
- **Acessibilidade:** nenhum estado (seleção, erro, aviso, tipo de atributo) pode depender só de cor. Combine forma, texto, ícone ou atributo ARIA.

## Como enviar mudanças

1. Crie uma branch a partir da `main` (ex.: `feat/entidade-fraca`, `fix/atalho-zoom`).
2. Escreva commits seguindo [Conventional Commits](https://www.conventionalcommits.org/pt-br/):
   - `feat:` nova funcionalidade
   - `fix:` correção de bug
   - `docs:` documentação
   - `refactor:` refatoração sem mudança de comportamento
   - `test:` adição ou ajuste de testes
   - `chore:` manutenção, build ou dependências
3. Adicione testes Vitest (`*.test.ts`) ao lado dos arquivos alterados em `src/core/` e `src/app/`.
4. Rode todas as verificações antes de abrir o Pull Request:

```bash
npm run typecheck
npm test
npm run build
```

## Versionamento e checklist de release

O projeto segue **SemVer (`major.minor.patch`)**. Mudanças visíveis para quem usa ou desenvolve entram no [CHANGELOG.md](CHANGELOG.md).

Ao subir a versão do projeto:
1. Atualize `"version"` em `package.json` e `package-lock.json`.
2. Atualize o selo de versão em `src/ui/App.tsx`, `CACHE_NAME` em `public/sw.js` e o destaque de versão em `README.md` (o teste em `src/app/pwa.test.ts` valida a sincronia de `package.json`, `App.tsx` e `sw.js` automaticamente).
3. Se alterar a marca visual, regenere os ícones PNG e o card Open Graph rodando `npm run icons`.
