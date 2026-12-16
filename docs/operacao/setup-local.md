# Runbook — Setup Local (1 Comando)

> **Objetivo:** subir o **SimpleDecks** localmente em `127.0.0.1` com persistência em pasta real (`.mdx` + `.mdl` + SQLite auxiliar), modo single-user sem login e assistente IA opcional via **OpenRouter**.

## Pré-requisitos
- **Node.js 22+** e `npm 10+` *(no Windows, utilize Git Bash ou WSL — ou rode diretamente com `docker compose up -d --build`)*
- *(Opcional)* Chave de API da [OpenRouter](https://openrouter.ai/keys) se desejar ativar o assistente de IA na barra inferior.

## 1. Instalação
```bash
npm ci
```

## 2. Configuração opcional de pasta de trabalho e IA (`.env` local)
Copie `.env.example` para `.env` (nunca versionado pelo Git):
```bash
cp .env.example .env
```

### Ativando o Assistente de IA com sua chave OpenRouter
1. Gere uma chave pessoal em [openrouter.ai/keys](https://openrouter.ai/keys) (sua conta precisa ter créditos ativos ou utilizar um modelo compatível).
2. Edite o `.env` local e preencha `OPENROUTER_API_KEY` (em `APP_MODE=local`, a IA ativa **automaticamente** assim que a chave está definida):

```dotenv
APP_MODE=local
SIMPLEDECKS_WORKSPACE_DIR=~/SimpleDecks
OPENROUTER_API_KEY=sk-or-v1-sua-chave-local
OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash
```

- **Trocar de modelo:** você pode informar qualquer identificador de modelo da OpenRouter em `OPENROUTER_MODEL` (ex.: `deepseek/deepseek-v4.1-flash`, `deepseek/deepseek-chat`).
- **Desligar a IA temporariamente:** defina `AI_ENABLED=false` no `.env` (mesmo mantendo a chave salva).
- **Testar o fluxo sem chave (custo $0):** deixe `OPENROUTER_API_KEY=` vazio e defina `AI_ENABLED=true` para usar o `MockAIProvider` local.
- **Pasta de trabalho:** por padrão, seus `.mdx`, layouts `.mdl` e o SQLite auxiliar (`.simpledecks/state.sqlite`) ficam em `.local-data/workspace`. Você pode escolher ou trocar essa pasta a qualquer momento pela interface em **`Arquivo ▾ → Definir pasta de trabalho...`**, com opção de copiar suas apresentações e layouts atuais para a nova pasta sem reiniciar o servidor.

## 3. Subir em 1 comando
```bash
npm run start:local
# ou: bash scripts/start-local.sh
```
- Backend local: `http://127.0.0.1:3000` (`/healthz`, `/readyz`, `/api/*`)
- Estúdio web: `http://127.0.0.1:5173`
- Se a chave estiver configurada corretamente, o log inicial mostrará `Status IA: {"enabled":true,...}`.
- Pressione `Ctrl+C` para encerrar ambos os processos com limpeza.

*(Alternativa com Docker: após criar seu `.env`, rode `docker compose up -d --build` e acesse `http://127.0.0.1:3000`.)*

## 4. Verificação local (= CI)
```bash
npm run verify
```
