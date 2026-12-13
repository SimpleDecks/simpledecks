# Como Contribuir / Contributing to SimpleDecks

Obrigado pelo interesse em contribuir com o **SimpleDecks**!  
*Thank you for your interest in contributing to **SimpleDecks**!*

---

## Fluxo de Trabalho (Spec-Driven Development)

O SimpleDecks segue **Spec-Driven Development (SDD)**:

1. **Verifique ou proponha a Spec:** leia [`specs/00-constitution.md`](specs/00-constitution.md) e a especificação relevante em [`specs/`](specs/). Mudanças de contrato ou novas funcionalidades começam atualizando a spec antes do código.
2. **Crie um ramo a partir de `main`:**
   ```bash
   git switch -c feat/nome-da-feature
   # ou: git switch -c fix/nome-da-correcao
   ```
3. **Implemente com testes:**
   - Domínio puro em `src/domain/` **não** pode depender de DOM, `window`, rede ou filesystem.
   - Todo comportamento novo exige teste automatizado em `vitest` (100% offline — sem rede).
   - **Zero `innerHTML`:** construa elementos via DOM seguro (`document.createElement` / `textContent`).
4. **Rode a porta única de verificação:**
   ```bash
   npm run verify
   ```
   O script `scripts/verify.sh` executa exatamente o mesmo conjunto do CI: validação de scripts shell, TypeScript estrito (`tsc --noEmit`), ESLint, suíte Vitest (incluindo guarda anti-XSS), build Vite + servidor, guarda de privacidade e varredura `gitleaks`.
5. **Abra um Pull Request para `main`:**
   - Preencha o template de PR indicando qual spec foi atendida, o que mudou, o que foi testado e o que não foi testado.
   - Toda alteração entra em `main` exclusivamente via PR aprovado com CI verde.

---

## Setup Local Rápido / Local Setup

```bash
git clone https://github.com/SimpleDecks/simpledecks.git
cd simpledecks
npm ci
npm run verify
npm run start:local
```

- **Node.js:** `>= 22.0.0`
- **Idioma no código:** identificadores técnicos em inglês; UI bilíngue PT-BR / EN (`src/i18n/messages.ts`).
- **Commits:** pequenos, claros e com e-mail configurado no Git (use um endereço `noreply` do GitHub se preferir manter seu e-mail privado — a guarda de privacidade exige `noreply` no histórico público).

---

## Segurança e Conduta

- **Nunca** versione `.env`, chaves de API, credenciais ou dados pessoais.
- Relatos de segurança devem seguir o processo privado descrito em [`SECURITY.md`](SECURITY.md).
- Todas as interações na comunidade seguem o [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
- Se você utiliza agentes de IA para colaborar, consulte também [`AGENTS.md`](AGENTS.md).
