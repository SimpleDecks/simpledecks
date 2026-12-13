# ADR-001: Arquitetura Web-First (TS puro + Vite) com Backend Modular Node.js 22

- **Status:** Aceito
- **Data:** 2026-12-09
- **Decisores:** Adriano (AkDev64)

## Contexto
A versão legada do SimpleDeck (C++ + Tcl/Tk) cumpriu o papel de estudo e prototipação, mas renderizar diagramas Mermaid, Markdown completo, Dark Mode e exportar PPTX editável sobre Canvas Tk cria alto acoplamento e custo de manutenção. Avaliamos Tauri 2.0, Python GUI e Web-First.

## Decisão
Adotar arquitetura **Web-First** em dois planos desacoplados:
1. **Frontend:** TypeScript estrito + Vite, **sem framework pesado** (alinhado ao Karu-Live e SavorChess), mantendo bundle leve, controle total de DOM/segurança e tradução direta de LSD para CSS Grid.
2. **Backend modular:** Node.js 22 (ESM/TypeScript) estruturado em módulos independentes (`auth`, `library`, `assets`, `ai-gateway`, `observability`), capaz de operar em **Dual-Mode**:
   - **Local (`127.0.0.1`):** single-user sem login, persistência local ou Postgres efêmero.
   - **VPS (Online):** multi-usuário com Google OAuth e PostgreSQL 18.

## Consequências
- **Positivas:** 1 linguagem principal (TypeScript) entre motor de domínio, frontend e backend; Mermaid.js e `PptxGenJS` rodam nativamente sem headless browser; distribuição imediata via web ou self-hosted; possibilidade futura de empacotar em Tauri sem reescrever o motor.
- **Negativas:** Automação headless de terminal fica para a Fase 2 (`simpledeck-cli` em Python), mitigada pelo contrato JSON formal (`specs/07-python-cli-contract.md`).
