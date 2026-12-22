# Política de Segurança e Privacidade — NexoER

## Arquitetura 100% local

O **NexoER** foi projetado para uso educacional em universidades, escolas técnicas e estudos individuais com exposição mínima de superfície de ataque:

- **Zero servidor de aplicação e zero banco de dados externo:** todos os diagramas ficam exclusivamente no navegador do usuário (`localStorage`) ou nos arquivos `.nexoer.json` salvos localmente.
- **Privacidade e métricas sem cookies (aderente à LGPD):** o app nunca envia conteúdo de diagramas, nomes de entidades, cookies ou identificadores pessoais para terceiros. No site oficial (`nexoer.github.io`), há apenas contagem agregada e anônima de acessos via [Umami Cloud](https://umami.is/) sem cookies (`data-domains="nexoer.github.io"`), desativada em uso local/offline e sem impacto caso bloqueada pelo navegador.
- **Defesas no navegador:**
  - `Content-Security-Policy` restritiva (liberando apenas a própria origem e os endpoints do Umami Cloud para contagem sem cookies) e `Referrer-Policy: no-referrer` em `index.html`.
  - Validação estrita de schema, limites de tamanho/coordenadas e prevenção de prototype pollution no parser `.nexoer.json` (`src/core/io/serializer.ts`).
  - Escape completo de XML 1.0 nas exportações SVG (`src/core/io/svgExporter.ts`) e de blocos/HTML no Dicionário de Dados Markdown (`src/core/io/dataDictionary.ts`).
  - Service Worker (`public/sw.js`) restrito à mesma origem, protocolo HTTP/HTTPS, escopo do app e `cacheName` isolado.

## Como reportar uma vulnerabilidade

Se você encontrar qualquer problema de segurança (XSS em importação/exportação, bypass de validação no parser JSON, falha no Service Worker ou exposição indevida):

1. **Não abra uma Issue pública** descrevendo como explorar a falha.
2. Utilize o canal privado **Security → Advisories → Report a vulnerability** no repositório `https://github.com/NexoER/nexoer`.
3. Inclua passos para reprodução e, se possível, um arquivo `.nexoer.json` mínimo que demonstre o problema.

Responderemos o quanto antes com a análise e a correção em uma release de patch (`1.0.x`).
