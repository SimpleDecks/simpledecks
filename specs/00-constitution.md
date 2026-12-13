# Spec 00 — Constituição do SimpleDeck Web

> **Status:** Aprovada (v1.0)  
> **Escopo:** Princípios invioláveis que governam todas as demais especificações, código e operações.

## 1. Propósito
Construir um estúdio de apresentações **LLM-first**, open-source (licença **MIT**), centrado em arquivos texto puro (`.mdx` + `.mdl` LSD + Mermaid), capaz de operar tanto **100% local** (uso pessoal com IA integrada) quanto em **VPS online** (modo demonstração e modelos prontos, com Google OAuth e sem IA pública).

## 2. Princípios Invioláveis (MUST)

1. **Spec-Driven Development (SDD):** Toda funcionalidade, formato de arquivo, endpoint ou regra de UX **DEVE** existir em `specs/` antes de ser implementada. Todo critério de aceitação nas specs **DEVE** mapear para pelo menos um teste automatizado.
2. **Domínio Puro e Portável:** `src/domain/` **DEVE** ser 100% livre de dependências de DOM, rede, banco de dados ou Node-only APIs, produzindo um AST JSON determinístico compartilhável com a Fase 2 (`simpledeck-cli` em Python).
3. **Sem Framework Pesado no Frontend:** A interface **DEVE** ser escrita em TypeScript estrito (`strict: true`, sem `any`) + Vite, seguindo a identidade visual e tokens CSS do **SavorChess**, organizada em layout de **2 colunas** (barra superior de menu completo + navegador lateral esquerdo colapsável/redimensionável com abas `.mdx` e `.mdl` + área principal do slide com barra inferior de IA estilo Karu-Live).
4. **Segurança Estrutural:**
   - Proibido `innerHTML`, `outerHTML` e `insertAdjacentHTML` em código de aplicação (`no-innerhtml.test.ts`).
   - Segredos (OpenRouter, Google OAuth, Postgres) **NUNCA** entram no repositório nem no bundle frontend.
   - Em modo VPS público (`APP_MODE=vps`), a IA **DEVE** permanecer desabilitada por padrão (`AI_ENABLED=false`).
5. **Portabilidade Total (Zero Lock-in):** Todo deck **DEVE** poder ser importado e exportado como arquivos `.mdx`/`.mdl` ou pacote `.simpledeck.zip` sem perda de fidelidade.
6. **Autoria Humana Preservada:** O assistente de IA **NUNCA** sobrescreve silenciosamente o trabalho do usuário; toda sugestão requer confirmação explícita e suporta desfazer (Undo).
7. **Verificação Única:** O comando `scripts/verify.sh` **DEVE** ser a fonte única de verdade entre desenvolvimento local e GitHub Actions.
