# ADR-004: Segurança Estrutural — Zero `innerHTML`, Mermaid Sanitizado e Isolamento de Roles no PostgreSQL 18

- **Status:** Aceito
- **Data:** 2026-12-09
- **Decisores:** Adriano (AkDev64)

## Contexto
O SimpleDeck renderiza conteúdo Markdown arbitrário, diagramas Mermaid (SVG) e imagens enviadas por usuários, além de suportar contas via Google OAuth na VPS. Vulnerabilidades de XSS em renderizadores Markdown/SVG e escalada de privilégio no banco de dados são os principais vetores de risco.

## Decisão
1. **Zero `innerHTML`:** proibir `innerHTML`, `outerHTML` e `insertAdjacentHTML` em todo `src/`, garantindo conformidade via teste automatizado (`no-innerhtml.test.ts`, inspirado no Karu-Live).
2. **Mermaid seguro:** executar Mermaid com `securityLevel: 'strict'` e sanitizar rigorosamente o SVG gerado antes de inseri-lo no DOM via `DOMParser` seguro (removendo `<script>`, handlers `on*`, `javascript:` URIs e `foreignObject` inseguro quando aplicável).
3. **PostgreSQL 18 com roles separados (padrão SavorChess):** separar a conexão de autenticação (`simpledeck_auth`) da conexão de biblioteca/decks (`simpledeck_library`), verificando o isolamento em todo PR com `server/db/check-isolation.sql`.
4. **Google OAuth na VPS:** usar Authorization Code Flow com PKCE + `state` criptográfico, cookies de sessão `HttpOnly`, `SameSite=Lax`, `Secure` (em HTTPS) e CSP estrita.

## Consequências
- **Positivas:** Proteção estrutural verificada automaticamente a cada commit/PR, sem depender apenas de revisão manual.
- **Negativas:** Exige disciplina na construção de elementos DOM via helpers tipados em vez de templates HTML em string.
