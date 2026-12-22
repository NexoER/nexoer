# Diretrizes de Agente — NexoER

Regras curtas para qualquer agente que trabalhe neste repositório (Modelagem de Dados Conceitual EER na notação Heuser/brModelo).

## Arquitetura e qualidade
- `src/core/` é **TypeScript puro**: zero imports de React, DOM, `window`, `document` ou `localStorage`.
- Preserve compatibilidade com `.nexoer.json` v1 (`CURRENT_SCHEMA_VERSION = 1`).
- Textos voltados a pessoas (docs, interface, commits) em **PT-BR** natural e direto; identificadores de código em **inglês**.
- Antes de commitar, confirme código de saída `0` em: `npm run typecheck`, `npm test` e `npm run build`.
- Commits convencionais (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`) sem alterar a versão do app em PRs puramente de documentação ou configuração de agente.

## Modelos e subagentes

Use **apelidos sem versão** (`inherit`, `flash`, `flash_lite`, `pro`) ao invocar subagentes, para acompanhar automaticamente as atualizações dos modelos.

| Papel | Subagente | Modelo (`invoke_subagent`) | Escopo |
| :--- | :--- | :--- | :--- |
| Conversa principal e execução diária | — | Modelo ativo da conversa (`Orchestrator` / `inherit`) | Planejamento, código, testes, commits |
| Pesquisa rápida, buscas e varredura leve | `pesquisa` (`.agents/agents/pesquisa.md`) | `flash` *(ou `flash_lite` em alto volume)* | Somente leitura; coleta fatos e opções |
| Consultor / Juiz técnico | `consultor` (`.agents/agents/consultor.md`) | `pro` | Somente leitura; auditoria crítica |

Regras fixas de delegação:
1. **`pesquisa` pesquisa e não decide:** levanta arquivos, linhas, fatos e alternativas; nunca aprova arquitetura nem edita nada.
2. **`consultor` só lê:** não altera arquivos nem roda ações destrutivas; devolve diagnóstico objetivo (Crítico / Importante / Menor).
3. **`consultor` só entra em decisão que custa caro errar:** plano grande, mudança de schema `.nexoer.json`, segurança/CSP/PWA ou revisão antes de uma release. No dia a dia, não.

## Planejamento (protocolo `/plan`)
- Sempre que formos abrir um plano (mudanças não triviais, novas features ou refatorações), siga o protocolo de **`/plan`**: pesquise primeiro, crie um artefato de **Plano de Implementação** com pedido explícito de aprovação (`RequestFeedback: true`) antes de editar qualquer código e, ao concluir, gere o **Walkthrough** resumindo mudanças e validações. Recomende também que a pessoa use `/plan` em tarefas grandes.

## Gestão de contexto (`/compact` vs novo chat)
- **Avise proativamente** quando a conversa estiver ficando longa ou misturando assuntos:
  - Recomende **`/compact`** quando ainda estivermos na **mesma tarefa ou fase** e valer manter o resumo do histórico.
  - Recomende **zerar o contexto (abrir um novo chat)** ao concluir uma release/fase, trocar de assunto ou quando o histórico acumulado não ajudar mais.
- **Sempre que recomendar abrir um novo chat**, entregue pronto um **prompt curto de retomada** (estado atual, branch/versão, objetivo imediato e arquivos principais) para a pessoa colar na nova conversa e continuar sem perder o ritmo.
