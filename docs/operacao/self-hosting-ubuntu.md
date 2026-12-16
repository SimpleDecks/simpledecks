# Guia Público de Self-Hosting (Ubuntu + Docker)

Este guia mostra como colocar o **SimpleDecks** no ar em poucos minutos — sem PostgreSQL, sem contas de usuário e sem dependências pesadas — usando apenas **Node.js 22 LTS** (~25 MB de RAM em produção) ou **Docker Compose**.

---

## Qual modo escolher?

| Critério | Modo Pessoal (`APP_MODE=local`) | Modo Vitrine Pública (`APP_MODE=vps`) |
| :--- | :--- | :--- |
| **Para quem é** | Uso pessoal em notebook, homelab ou rede privada (VPN/Tailscale) | Demonstração pública na internet (qualquer visitante testa o estúdio) |
| **Persistência** | Pasta real no disco (`.mdx`, `<projeto>/layouts/*.mdl`, `assets/`) + SQLite auxiliar em `<pasta>/.simpledecks/state.sqlite` | **100% stateless no servidor** (zero escrita em disco; visitante salva temporariamente no `IndexedDB` do navegador e exporta `.pptx`/PDF/`.simpledeck.zip`) |
| **Assistente IA** | Opcional (`OPENROUTER_API_KEY` no `.env` local) | **Desabilitado por padrão** (`AI_ENABLED=false` → `403`, anti-abuso) |
| **Rotas de escrita** | Liberadas no servidor local | Bloqueadas (`403 LOCAL_ONLY_IN_PUBLIC_MODE`) |
| **Banco externo / OAuth** | Nenhum | Nenhum |

> **Aviso de segurança:** nunca exponha `APP_MODE=local` diretamente na internet pública sem proteção de rede (VPN, Tailscale ou autenticação externa no proxy), pois esse modo foi desenhado para uso single-user sem login. Para exposição pública aberta, utilize sempre `APP_MODE=vps`.

---

## Opção 1 — Docker Compose (menos de 2 minutos)

**Pré-requisitos:** Docker Engine e plugin `docker compose`.

### 1A. Modo Pessoal Local-First (pasta real montada em `/data`)

```bash
git clone https://github.com/SimpleDecks/simpledecks.git
cd simpledecks
docker compose up -d --build
```

- **Acesso:** `http://127.0.0.1:3000` (e landing em `http://127.0.0.1:3000/landing/`)
- **Onde ficam seus arquivos:** por padrão em `./.local-data/docker-data/workspace/` (`.mdx`, `.mdl` e `.simpledecks/state.sqlite`). Para apontar para outra pasta do host:
  ```bash
  SIMPLEDECKS_DATA_DIR=~/SimpleDecks docker compose up -d
  ```
- **Para ativar a IA local (opcional):** crie seu `.env` a partir de `.env.example`, preencha `OPENROUTER_API_KEY` (e opcionalmente `OPENROUTER_MODEL`) e rode `docker compose up -d`. A IA é ativada automaticamente em modo local.

### 1B. Modo Vitrine Pública Stateless (`read_only: true`, zero escrita em disco)

```bash
docker compose --profile vps up -d --build simpledecks-vps
```

- **Acesso (loopback do host):** `http://127.0.0.1:8080` (estúdio) e `http://127.0.0.1:8080/landing/` (página inicial).
- O container roda como usuário não-root (`node`), com `cap_drop: [ALL]`, `no-new-privileges:true`, filesystem raiz somente-leitura (`read_only: true`) e `AI_ENABLED=false`.
- Em uma VPS pública, basta apontar o **Caddy** (ou Nginx) para `127.0.0.1:8080`.

### 1C. Verificar saúde do container

```bash
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz   # ou :8080 no perfil vps
curl -fsS http://127.0.0.1:3000/readyz
```

---

## Opção 2 — Nativo em Ubuntu 22.04 / 24.04 LTS (`Node 22 + systemd + Caddy`)

Caminho ideal para VPS enxutas (1 vCPU / 512 MB–1 GB RAM), rodando com `systemd` endurecido (`ProtectSystem=strict`) e HTTPS automático via Caddy.

### 1. Instalar Node.js 22 LTS e Caddy

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg git caddy

# Node.js 22 LTS (NodeSource)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v   # esperado: v22.x
```

### 2. Criar usuário de serviço e diretórios

```bash
sudo useradd --system --home-dir /opt/simpledeck-web --shell /usr/sbin/nologin simpledeck
sudo mkdir -p /opt/simpledeck-web/releases /etc/simpledeck-web /var/lib/simpledeck-web
sudo chown simpledeck:simpledeck /var/lib/simpledeck-web
sudo chmod 0750 /var/lib/simpledeck-web
```

### 3. Baixar, compilar e ativar o release

```bash
RELEASE_DIR=/opt/simpledeck-web/releases/v0.1.1
sudo git clone --depth 1 https://github.com/SimpleDecks/simpledecks.git "$RELEASE_DIR"
cd "$RELEASE_DIR"
sudo npm ci --no-audit --no-fund
sudo npm run build

# Permissões somente-leitura para o processo Node
sudo chown -R root:simpledeck "$RELEASE_DIR"
sudo chmod -R a+rX,go-w "$RELEASE_DIR"
sudo ln -sfn "$RELEASE_DIR" /opt/simpledeck-web/current
```

### 4. Configurar `/etc/simpledeck-web/env`

Para **vitrine pública stateless** (recomendado para VPS aberta na internet):

```bash
sudo tee /etc/simpledeck-web/env >/dev/null <<'EOF'
NODE_ENV=production
APP_MODE=vps
HOST=127.0.0.1
PORT=3000
AI_ENABLED=false
APP_PUBLIC_URL=https://seu-dominio.exemplo
EOF
sudo chown simpledeck:simpledeck /etc/simpledeck-web/env
sudo chmod 0600 /etc/simpledeck-web/env
```

*(Para uma instância **pessoal privada** atrás de VPN/Tailscale, altere `APP_MODE=local` e adicione `SIMPLEDECKS_WORKSPACE_DIR=/var/lib/simpledeck-web/workspace`, `SIMPLEDECKS_WORKSPACE_CONFIG_PATH=/var/lib/simpledeck-web/workspace-config.json`, `ASSETS_DIR=/var/lib/simpledeck-web/assets`, `AI_HISTORY_DB_PATH=/var/lib/simpledeck-web/ai-conversations.sqlite` e `AI_REFERENCE_DIRS_PATH=/var/lib/simpledeck-web/reference-dirs.json`.)*

### 5. Ativar o serviço `systemd` (com `ProtectSystem=strict`)

```bash
sudo cp /opt/simpledeck-web/current/deploy/simpledeck-web.service /etc/systemd/system/simpledeck-web.service
sudo systemctl daemon-reload
sudo systemctl enable --now simpledeck-web.service
sudo systemctl status --no-pager simpledeck-web.service
```

### 6. Configurar Caddy (HTTPS automático + bloqueio de `/metrics`)

Copie [deploy/Caddyfile](../../deploy/Caddyfile) para `/etc/caddy/Caddyfile`, substitua `seu-dominio.exemplo` pelo seu domínio real (ou `:80` para teste local sem TLS) e recarregue:

```bash
sudo cp /opt/simpledeck-web/current/deploy/Caddyfile /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

No firewall da VPS (UFW), mantenha abertas apenas as portas essenciais:

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

---

## Verificação Pós-Deploy (Checklist Rápido)

```bash
# 1. Saúde e prontidão
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:3000/readyz

# 2. Redirecionamento da landing page (301 -> /landing/)
curl -sSI http://127.0.0.1:3000/landing | grep -iE '^(HTTP/|location:)'

# 3. No modo APP_MODE=vps, escrita e IA devem retornar 403
curl -sS -o /dev/null -w 'PUT /api/workspace: %{http_code}\n' \
  -X PUT -H 'Content-Type: application/json' -d '{"state":{}}' \
  http://127.0.0.1:3000/api/workspace

curl -sS -o /dev/null -w 'POST /api/ai/chat: %{http_code}\n' \
  -X POST -H 'Content-Type: application/json' -d '{"messages":[{"role":"user","content":"oi"}]}' \
  http://127.0.0.1:3000/api/ai/chat

# 4. Via Caddy, /metrics deve retornar 403
curl -sS -o /dev/null -w 'GET /metrics (Caddy): %{http_code}\n' http://127.0.0.1/metrics
```

Saída esperada em `APP_MODE=vps`:
- `/healthz`: `200` com `"mode":"vps"`
- `/readyz`: `200` com `"status":"ready"`
- `/landing`: `301` com `Location: /landing/`
- `PUT /api/workspace`: `403`
- `POST /api/ai/chat`: `403`
- `GET /metrics` via Caddy: `403`
- `find /var/lib/simpledeck-web -mindepth 1` vazio (`0` arquivos escritos)

---

## Atualização Atômica e Rollback

Para atualizar usando um tarball oficial da página de [GitHub Releases](https://github.com/SimpleDecks/simpledecks/releases) (com verificação automática de `SHA-256` e rollback se `/readyz` falhar):

```bash
bash /opt/simpledeck-web/current/deploy/release.sh v0.1.1 \
  /tmp/simpledecks-v0.1.1.tar.gz \
  /tmp/simpledecks-v0.1.1.tar.gz.sha256
```

Para inspecionar logs estruturados em JSON:

```bash
sudo journalctl -u simpledeck-web.service -f
```
