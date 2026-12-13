# Política de Segurança / Security Policy — SimpleDecks

## Versões Suportadas / Supported Versions

| Versão | Suporte de Segurança |
| --- | --- |
| `0.1.x` | :white_check_mark: Suportada |

## Relatando Vulnerabilidades / Reporting a Vulnerability

Se você encontrar uma vulnerabilidade de segurança no **SimpleDecks**, **não abra uma issue pública**.  
Utilize o mecanismo privado do GitHub (**Security → Advisories → Report a vulnerability**) em `https://github.com/SimpleDecks/simpledecks/security/advisories`.

Inclua, sempre que possível:
- Descrição clara do problema e impacto potencial;
- Passos para reproduzir (ou payload mínimo em `.mdx` / `.mdl`);
- Versão ou commit afetado.

*If you discover a security vulnerability in SimpleDecks, please **do not open a public issue**. Report it privately via GitHub Private Vulnerability Reporting under **Security → Advisories**.*

## Premissas de Segurança do Projeto

- **Proteção contra XSS:** o frontend proíbe `innerHTML`, `outerHTML` e `insertAdjacentHTML` (verificado por teste automatizado em `src/security/no-innerhtml.test.ts`), valida URLs (`src/domain/url-safety.ts`) e sanitiza SVGs gerados pelo Mermaid.
- **Segredos fora do cliente e fora do Git:** chaves de API (OpenRouter, OAuth, banco de dados) jamais são enviadas ao navegador ou versionadas.
- **Anti-abuso em instâncias públicas (`APP_MODE=vps`):** o assistente de IA é desabilitado por padrão (`AI_ENABLED=false`), retornando `403 AI_DISABLED_IN_PUBLIC_MODE`.
- **Proteção contra Path Traversal e Zip Slip:** uploads de `.simpledeck.zip`, `.pptx`, `.pdf` e `/add-dir` validam caminhos canônicos e bloqueiam `.env`, chaves e diretórios fora do escopo autorizado.
- **Isolamento no PostgreSQL 18:** roles separados (`simpledeck_auth` e `simpledeck_library`) com privilégio mínimo, validados no CI via `server/db/check-isolation.sql`.
- **Varredura contínua:** todos os PRs e pushes passam por `gitleaks` (versão e SHA-256 fixados) e auditoria de dependências (`npm audit`).
