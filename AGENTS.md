# Regras para agentes de IA neste repositório

Este arquivo vale para qualquer agente de IA (Claude, Codex, Gemini e outros) que trabalhe no **SimpleDecks**.
`CLAUDE.md` e `GEMINI.md` apenas importam este arquivo.

As especificações executáveis vivem em `specs/` (Spec-Driven Development — SDD) e as decisões duráveis em `docs/adr/`.
Se o arquivo privado local `interno/HANDOFF.md` existir na máquina do mantenedor, leia-o ao iniciar uma nova sessão para retomar o contexto e o backlog sem perda de continuidade — lembrando que `interno/` é estritamente privado (ignorado pelo `.gitignore` e bloqueado pelo `scripts/verify.sh`) e **nunca** deve ser versionado ou citado em commits/PRs públicos.

---

## 1. Fluxo de trabalho (SDD + Git)

`spec → ramo → implementação → verificação → PR → CI → main`

1. **Spec antes do código:** nenhuma feature ou mudança de contrato entra sem estar descrita ou atualizada em `specs/`. Se uma decisão arquitetural durável for tomada, registre um ADR em `docs/adr/`.
2. Trabalhe em um ramo dentro do clone do repositório (`git switch -c <tipo>/<nome>`), **um agente por vez**. Não crie worktrees fora do clone.
3. Faça commits pequenos, com mensagem clara que explique o **porquê** da mudança.
4. Rode `scripts/verify.sh` antes de pedir revisão. Ele precisa passar 100% verde.
5. Abra um PR. O CI roda exatamente o mesmo conjunto de verificações. **Nada vai direto ao `main`.**
6. Quem mescla é o mantenedor. Agentes **nunca** fazem `git push`, `git merge` em `main` nem criam tags remotas por conta própria.

---

## 2. Verificação

- `scripts/verify.sh` é o único comando de verificação local e no CI:
  - TypeScript estrito (`tsc --noEmit`), ESLint e build (`vite build` + `build:server`).
  - Testes unitários, de domínio, de contrato JSON e de integração (`vitest`).
  - Guarda de segurança anti-XSS (`no-innerhtml.test.ts`).
  - Guarda anti-rede nos testes (testes nunca acessam a internet nem APIs reais).
  - Guarda anti-`interno/` e anti-`.env` (nenhum arquivo de condução privada ou credencial pode ser rastreado).
  - Varredura de segredos (`gitleaks` com versão e SHA-256 fixados).
  - Guarda de privacidade / ausência de caminhos absolutos de máquina e e-mails `noreply`.
- Todo comportamento novo exige teste novo. Nunca afrouxe uma guarda ou teste para "fazer passar": corrija a causa raiz.
- Ao corrigir um bug apontado em revisão, corrija a **família** do problema, não apenas o exemplo citado.

---

## 3. Segurança e privacidade

- **Nunca** leia, imprima, logue ou grave `.env`, chaves de API (OpenRouter, Google OAuth, etc.), credenciais ou segredos. Só o mantenedor os gera e configura localmente/na VPS.
- **Pasta privada `/interno`:** caso exista localmente para notas de condução e auditoria do mantenedor, ela é ignorada pelo `.gitignore` e bloqueada por `scripts/verify.sh` — **nunca** force `git add -f` nem inclua conteúdo de `interno/` em commits ou PRs.
- **Nunca** acesse servidores, inicie conexões `ssh`, abra portas de rede públicas ou faça deploy por conta própria.
- **IA em modo público/VPS (anti-abuso):** em `APP_MODE=vps`, o assistente de IA (`AI_ENABLED`) é **desabilitado por padrão** (`false`). O chat com IA (OpenRouter + DeepSeek) é voltado para uso local/pessoal.
- **Zero `innerHTML`:** o frontend nunca usa `innerHTML`, `outerHTML` ou `insertAdjacentHTML` com dados de usuário, Markdown ou resposta de IA. Renderização de Markdown usa construção segura de DOM; SVGs do Mermaid passam por sanitização estrita.
- **Dados pessoais:** o repositório é público (MIT). Nunca versione nomes reais de terceiros, e-mails pessoais, caminhos absolutos de máquina, chaves ou apresentações privadas. Use fixtures sintéticas (`usuario-demo`, `apresentacao-exemplo`).

---

## 4. Arquitetura e código

- **Frontend:** TypeScript estrito (`strict: true`, sem `any`) + Vite, **sem framework pesado**, com layout simétrico: barra esquerda (Apresentações `.mdx` + Editor `.mdx`), palco central ao vivo com barra inferior de IA, e barra direita (Layouts `.mdl` escopados + mini-prévia + Editor `.mdl`) com sincronização Click-to-Source.
- **Domínio puro:** `src/domain/` não pode depender de DOM, `window`, rede ou filesystem — garantindo testabilidade total e paridade com a futura CLI Python (`specs/07-python-cli-contract.md`).
- **Backend modular:** Node.js 22 (ESM/TypeScript) em `server/modules/` (`core`, `workspace`, `assets`, `ai-gateway`, `observability`). Dual-mode sem login/OAuth: roda 100% local em `127.0.0.1` com persistência em pasta real `.mdx`/`.mdl` + SQLite auxiliar (`<pasta>/.simpledecks/state.sqlite`) ou em VPS pública como vitrine stateless (`AI_ENABLED=false`, zero escrita em disco).

---

## 5. Entrega e Releases

- Todo PR descreve: (1) qual spec foi implementada/alterada, (2) o que mudou, (3) o que foi testado e (4) o que **não** foi testado.
- Commits feitos por agentes terminam com o trailer `Co-Authored-By`.
- Releases públicas são geradas automaticamente por tag semântica `vX.Y.Z` via `.github/workflows/release.yml` (com tarball + `SHA-256`).
