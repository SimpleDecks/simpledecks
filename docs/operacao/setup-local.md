# Runbook — Setup Local (1 Comando)

> **Objetivo:** subir o SimpleDeck Web localmente em `127.0.0.1` com modo single-user (sem login) e assistente IA opcional (OpenRouter + DeepSeek).

## Pré-requisitos
- **Node.js 22+** e `npm 10+`
- (Opcional) Chave de API da OpenRouter se desejar usar o assistente de IA na barra inferior.

## 1. Instalação
```bash
npm ci
```

## 2. Configuração opcional de pasta de trabalho e IA (`.env` local)
Copie `.env.example` para `.env` (nunca versionado pelo Git):
```bash
cp .env.example .env
```
Edite `.env` localmente se desejar apontar sua pasta de trabalho para outro diretório no disco (por padrão, seus `.mdx`, layouts customizados `.mdl` e o SQLite auxiliar `.simpledecks/state.sqlite` ficam em `.local-data/workspace`) ou ativar a IA local:
```dotenv
APP_MODE=local
SIMPLEDECKS_WORKSPACE_DIR=~/SimpleDecks
AI_ENABLED=true
OPENROUTER_API_KEY=sua_chave_local
OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash
```
*(Você também pode escolher ou trocar a pasta de trabalho a qualquer momento diretamente pela interface em **`Arquivo ▾ → Definir pasta de trabalho...`**, com opção de copiar suas apresentações e layouts atuais para a nova pasta sem reiniciar o servidor. Sem chave OpenRouter, ainda é possível testar o fluxo da IA com `AI_ENABLED=true` usando o `MockAIProvider` local sem custo.)*

## 3. Subir em 1 comando
```bash
npm run start:local
# ou: bash scripts/start-local.sh
```
- Backend local: `http://127.0.0.1:3000` (`/healthz`, `/readyz`, `/api/*`)
- Estúdio web: `http://127.0.0.1:5173`
- Pressione `Ctrl+C` para encerrar ambos os processos com limpeza.

## 4. Verificação local (= CI)
```bash
npm run verify
```
