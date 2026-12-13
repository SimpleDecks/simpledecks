# Plano Mestre SDD — SimpleDeck Web (v1.0) & Preparação Python CLI (Fase 2)

> **Repositório (Fase 1):** `simpledeck-web`  
> **Licença:** MIT  
> **Metodologia:** Spec-Driven Development (SDD) moderno — *Specs como fonte da verdade executável*, ADRs, verificação única (`scripts/verify.sh`), testes sem rede e gates de CI/CD.  
> **Referências de engenharia:** UI/Navegação e modelo híbrido Local+VPS do **SavorChess**; Assistente IA integrado (OpenRouter + DeepSeek), governança de agentes (`AGENTS.md`) e higiene de segurança do **Karu-Live** — elevados em observabilidade, continuidade e modularidade.

---

## 1. Visão do Produto & Evolução a partir do SimpleDeck (`0.1.0`–`0.2.6`)

O repositório legado (`simpledeck`, em C++ / Tcl/Tk) permanece preservado como marco histórico e estudo concluído. O **SimpleDeck Web** inicia a nova geração open-source, mantendo 100% da filosofia original e elevando a barra técnica:

### 1.1 O que preservamos do SimpleDeck original
- **Filosofia:** Arquivos texto puro (`.mdx` + `.mdl`) + imagens locais, Git-friendly e sem vendor lock-in.
- **Linguagem LSD:** Grade matricial ASCII de 1º nível (`[ a | a | b ]`) + propriedades de 2º nível (`bgcolor`, `bgimage`, `font`, `fontsize`, `fontefect`, `valign`, `halign`, `padding`, `fontcolor`).
- **Sintaxe `.mdx`:** Separação de slides por `---`, direcionamento de conteúdo para quadriláteros por `:: <id>`, override por slide via `:: layout`, estilos inline (`**bold**`, `*italic*`), listas aninhadas e `blockquote`.
- **Modo Apresentação:** Tela cheia limpa com navegação por setas e `hjkl`, saída com `q`/`Esc`.

### 1.2 Decisões Fechadas pelo Mantenedor
1. **Licença:** `MIT`.
2. **Autenticação na VPS:** **Google OAuth** (e modo local sem login, single-user automático em `127.0.0.1`).
3. **Estratégia de IA (custo controlado + anti-abuso):**
   - **Uso pessoal / local:** mesma estratégia do Karu — **OpenRouter com DeepSeek** (com interface plugável para outros modelos/Ollama local).
   - **Na VPS (serviço público online):** **apenas demonstração e modelos prontos, SEM apoio de IA pública** (`AI_ENABLED=false` por padrão) para evitar abuso de usuários e bots.
4. **Repositório legado:** preservado intacto em `simpledeck` para ajustes finais e congelamento futuro.

### 1.3 Backlog Completo (Herdado + Novas Features v1.0)

| Origem | Feature | Prioridade |
| :--- | :--- | :---: |
| **Nova #1 (Karu)** | **Barra de IA integrada na base do estúdio (modo local/pessoal):** conversar com a IA via OpenRouter + DeepSeek na barra inferior centro-direita (estilo Karu no Karu-Live, com botão de envio e ícone de dúvidas `?`) para criar, reestruturar ou refinar `.mdx`, gerar diagramas Mermaid e propor layouts `.mdl` — com preview/diff e Undo antes/depois de aplicar | **P0** |
| **Nova #2 (Dor real)** | **Layout padrão vinculado à apresentação (`default_layout`):** frontmatter YAML no `.mdx` grava o layout escolhido na criação da apresentação (além de suportar `:: layout` por slide e layouts customizados embarcados) | **P0** |
| **Nova #3 (Core)** | **Diagramas Mermaid nativos:** blocos ` ```mermaid ` renderizados em SVG vetorial sanitizado dentro de qualquer quadrilátero LSD e exportados em alta resolução no PPTX/PDF | **P0** |
| **Backlog** | **Parser Markdown completo (CommonMark + GFM):** tabelas, blocos de código com syntax highlight, `~~strikethrough~~`, links, listas ordenadas/não ordenadas e **imagens inline** (`![alt](path)`) | **P0** |
| **Backlog** | **Exportação de alta fidelidade:** `.pptx` editável (caixas posicionadas pela matemática da grade LSD + Mermaid PNG 3x), PDF 16:9 nativo e pacote portável `.simpledeck.zip` | **P0** |
| **Backlog** | **Dark mode & Estética SavorChess:** interface escura sóbria (`#161512` / `#262421` / `#629924` / `#d4962a`), barra superior de menu completo, navegador esquerdo colapsável/redimensionável (`.mdx` e `.mdl`), palco expansível e barra inferior de IA, i18n PT/EN | **P0** |
| **Backlog** | **Estilos por token Markdown no LSD:** extensão retrocompatível permitindo estilizar `h1`, `h2`, `code`, `blockquote` por quadrilátero (ex: `a.h1.fontcolor="#d4962a"`) | **P1** |
| **Nova #4 (Visual → Texto)** | **Engenharia reversa PPTX / PDF → `.mdx` + `.mdl` via IA:** botão dedicado que aciona a IA para ler uma apresentação existente em `.pptx` ou `.pdf` (layout visual, caixas, tipografia e conteúdo) e gerar um par `.mdx` + `.mdl` LSD que emula a apresentação original — com preview/diff e validação pelo domínio | **P1** |
| **Arquitetura** | **Dual-mode (Local + VPS Online):** rodar 100% local em `127.0.0.1` com 1 comando **ou** na VPS com Google OAuth, PostgreSQL 18 (roles isolados), HTTPS, demonstração/modelos prontos (sem IA pública) e rollback por tag | **P0** |
| **Fase 2** | **Contrato compartilhado para Python CLI:** schema JSON formal do AST (`.mdx` + `.mdl` resolvido) para que o futuro `simpledeck-cli` (Python) valide, compile e automatize apresentações com 100% de compatibilidade | **P1** |

---

## 2. Arquitetura Modular e Escalável (Local + VPS)

```mermaid
flowchart LR
    subgraph Client["Frontend (TS + Vite — Estética SavorChess)"]
        UI["Shell 2 Colunas (Abas à Esquerda) + Tela Cheia"]
        Core["Domain Core (MDX v2 + LSD v2.1 + Mermaid)"]
        Exp["Export Engine (PPTX / PDF / ZIP)"]
        AIUI["Chat IA (Lógica Karu — Local Only)"]
    end

    subgraph Modes["Adaptador Dual-Mode"]
        Local["Modo Local (127.0.0.1 / Single-User / AI ON opcional)"]
        API["REST + SSE API (Node.js 22 Modular)"]
    end

    subgraph Backend["Server Modular (Local ou VPS)"]
        Auth["Auth Module (Google OAuth na VPS / Bypass local)"]
        Lib["Library & Templates Module"]
        Assets["Assets Module (Magic bytes + Cotas)"]
        AIGW["AI Gateway (OpenRouter+DeepSeek / Desligado na VPS)"]
        Obs["Observability (/healthz, /readyz, /metrics)"]
    end

    subgraph Infra["Persistência"]
        PG[("PostgreSQL 18 (Roles: simpledeck_auth / simpledeck_library)")]
        FS[("Storage de Assets")]
    end

    UI --> Core
    Core --> Exp
    UI --> AIUI
    Client --> Local
    Client --> API
    API --> Auth
    API --> Lib
    API --> Assets
    API --> AIGW
    API --> Obs
    Auth --> PG
    Lib --> PG
    Assets --> FS
```

---

## 3. Matriz de Excelência — As 9 Dimensões de Qualidade

| Dimensão | Padrão Alvo | Gate Objetivo |
| :--- | :--- | :--- |
| **1. Desenvolvimento** | SDD (`specs/` antes do código), `AGENTS.md`, TS `strict: true`, zero `any`, fluxo `spec → ramo → verify.sh → PR → CI → main` | `scripts/verify.sh` + revisão contra `specs/` |
| **2. Manutenibilidade** | `src/domain/` 100% puro; backend modular desacoplado por contrato; ADRs em `docs/adr/` | Cobertura >= 85% em domínio e módulos; zero ciclos |
| **3. Arquitetura** | Separação Domain / Render / Export / Storage / AI Gateway; Dual-Mode sem bifurcação; contrato JSON para Python CLI | Testes de contrato + round-trip `.mdx`/`.mdl`/`.zip` |
| **4. Segurança** | Zero `innerHTML` (teste automatizado); Mermaid sanitizado; CSP estrita; IA desligada na VPS por padrão (`AI_ENABLED=false`); Google OAuth com PKCE/state/cookies `HttpOnly+SameSite+Secure`; Postgres 18 com roles separados; magic bytes em uploads; Gitleaks com SHA-256 fixo | `no-innerhtml.test.ts`, `network-block.test.ts`, `check-isolation.sql`, `gitleaks` |
| **5. Operação** | `scripts/start-local.sh` sobe local em 1 comando; deploy VPS via systemd + Caddy/Nginx HTTPS; fail-fast na validação de env | Smoke test de startup local e runtime roles no CI |
| **6. Suporte** | Landing bilíngue PT/EN, guia LSD, mensagens de erro com `request_id`, runbooks em `docs/operacao/` | Checklist de docs + testes de erro |
| **7. Monitoramento** | Logs JSON estruturados (`request_id`, latência, sem PII/prompts); `/healthz`, `/readyz`, `/metrics` (Prometheus em loopback) | Testes de endpoints e schema de log |
| **8. Continuidade** | Backup automatizado PostgreSQL + `scripts/restore-drill.sh`; migrações idempotentes; portabilidade `.simpledeck.zip`; rollback por tag | Execução de `restore-drill.sh` + round-trip `.zip` |
| **9. CI/CD** | GitHub Actions com SHA pinado, Postgres 18 efêmero, `scripts/verify.sh`, pacote `.tar.gz` + `.sha256`, deploy por tag `vX.Y.Z` com aprovação manual em `production` | `.github/workflows/ci.yml` e `deploy.yml` verdes |

---

## 4. Fases de Execução

- **Fase 0 — Fundação SDD & Governança (`v0.1.0-alpha`):** árvore `specs/`, `docs/adr/`, `AGENTS.md`, `LICENSE` (MIT), `SECURITY.md`, esqueleto TS/Vite/Vitest + `scripts/verify.sh` + `ci.yml`.
- **Fase 1 — Motor de Domínio & Renderização (`v0.2.0`):** parser `.mdx` v2 (frontmatter `default_layout` + GFM + Mermaid) + parser/linter **LSD v2.1** + renderizador CSS Grid 1:1 + Tela Cheia (`hjkl`/setas).
- **Fase 2 — Interface SavorChess & Modo Local (`v0.3.0`):** barra superior de menu completo, explorer esquerdo colapsável/redimensionável (`.mdx` com projetos/pastas fixadas e `.mdl`), rodapé de documentação, editor ao vivo, barra inferior de IA + dúvidas, IndexedDB + `.simpledeck.zip`, i18n PT/EN, guarda `no-innerhtml.test.ts`.
- **Fase 3 — Exportação Profissional (`v0.4.0`):** PPTX editável (`PptxGenJS` com coordenadas LSD + Mermaid PNG 3x) e PDF 16:9.
- **Fase 4 — Backend Modular + Chat IA Local (`v0.5.0`):** `server/modules/` (`auth` Google OAuth, `library`, `assets`, `ai-gateway` OpenRouter+DeepSeek com `AI_ENABLED=false` na VPS, `observability`), PostgreSQL 18 com roles isolados + aba **Assistente IA** (estilo Karu).
- **Fase 5 — Operação VPS, Continuidade & Release (`v1.0.0`):** `/landing/` bilíngue, `start-local.sh`, `restore-drill.sh`, `deploy/`, runbooks, `deploy.yml` com rollback por tag, auditoria final das 9 dimensões.
- **Fase 6 — Python CLI (`simpledeck-cli`):** consumindo `specs/07-python-cli-contract.md` (`uv`, `ruff`, `mypy --strict`) para `watch`, `validate` e `build`.
