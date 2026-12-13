# ADR-003: Política de IA — OpenRouter + DeepSeek Local e Desabilitada na VPS Pública

- **Status:** Aceito
- **Data:** 2026-12-09
- **Decisores:** Adriano (AkDev64)

## Contexto
O SimpleDeck Web inclui um assistente de IA integrado (na lógica do Karu) para gerar e refinar apresentações dentro do próprio app. Entretanto, expor um endpoint de LLM aberto ao público em uma VPS própria gera risco direto de abuso por bots, esgotamento de créditos e custos imprevisíveis.

## Decisão
1. **Provider padrão (uso pessoal/local):** adotar a mesma estratégia do Karu — **OpenRouter com modelo DeepSeek**, através de uma interface `AIProvider` plugável no módulo `server/modules/ai-gateway` (permitindo extensões futuras para Ollama local, Gemini, etc.).
2. **Feature flag de proteção (`AI_ENABLED`):**
   - Em **VPS pública (`APP_MODE=vps`):** `AI_ENABLED=false` por padrão. A instância online opera como **estúdio completo com modo demonstração e galeria de modelos prontos**, sem chamadas de LLM para o público geral.
   - Em **modo local (`APP_MODE=local`):** `AI_ENABLED=true` quando a chave `OPENROUTER_API_KEY` estiver configurada no ambiente local do usuário.
3. **Controle humano:** a IA nunca sobrescreve silenciosamente o `.mdx` do usuário; toda proposta passa por resumo/diff e pilha de Undo.

## Consequências
- **Positivas:** Risco financeiro zero na VPS pública; experiência completa com IA no uso pessoal local; código do `ai-gateway` limpo, testável com mocks sem rede e pronto para evoluir.
- **Negativas:** Visitantes da demonstração online não terão geração por IA ao vivo (o que será comunicado de forma transparente na UI, incentivando o uso local/self-hosted com a própria chave).
