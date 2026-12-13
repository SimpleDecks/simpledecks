# Runbook — Setup Local (1 Comando)

> **Objetivo:** subir o SimpleDeck Web localmente em `127.0.0.1` com modo single-user (sem login) e assistente IA opcional (OpenRouter + DeepSeek).

## Pré-requisitos
- **Node.js 22+** e `npm 10+`
- (Opcional) Chave de API da OpenRouter se desejar usar o assistente de IA na barra inferior.

## 1. Instalação
```bash
npm ci
```

## 2. Configuração opcional de IA (`.env` local)
Copie `.env.example` para `.env` (nunca versionado pelo Git):
```bash
cp .env.example .env
```
Edite `.env` localmente e defina:
```dotenv
APP_MODE=local
AI_ENABLED=true
OPENROUTER_API_KEY=sua_chave_local
OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash
```
*(Sem chave configurada, você ainda pode testar o fluxo completo da IA com `AI_ENABLED=true` usando o `MockAIProvider` local sem custo.)*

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
