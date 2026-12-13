// Roteiros sintéticos distribuídos no estúdio e na biblioteca pública.
export const EDITORIAL_DECKS: Readonly<Record<string, string>> = {
  'modelos-prontos/revisao-orcamentaria.mdx': `---
title: Revisão orçamentária do primeiro trimestre
default_layout: tabela-com-leitura.mdl
aspect_ratio: 16:9
---

:: t
# A despesa superou o plano em R$ 12 mil
:: a
| Despesa | Orçado | Realizado | Desvio |
| :--- | ---: | ---: | ---: |
| Infraestrutura | 60 | 75 | +15 |
| Serviços | 40 | 37 | −3 |
| **Total** | **100** | **112** | **+12** |
:: b
T1 · R$ mil · Fonte simulada de controle de despesas. Desvio = realizado menos orçado.
:: notes
O total excedeu o plano em 12%. Em despesas, o sinal positivo indica gasto acima do previsto.

---

:: layout evidencia-comentada.mdl
:: t
# Capacidade extra explica o excesso
:: a
| Componente do desvio | R$ mil |
| :--- | ---: |
| Capacidade extra durante a migração | +15 |
| Economia em serviços | −3 |
| **Efeito líquido no trimestre** | **+12** |
:: b
A economia em serviços compensou R$ 3 mil do acréscimo de infraestrutura.
:: notes
A base de R$ 100 mil, somada aos efeitos de +15 e −3, reconcilia com R$ 112 mil realizados.

---

:: layout decisao.mdl
:: t
# Encerrar a capacidade temporária em abril
:: a
### Justificativa
A migração terminou. A capacidade extra já pode ser retirada após o teste de carga.
:: b
### Risco
Picos de uso podem elevar a latência. Operação acompanhará o serviço durante a redução.
:: c
**Pedido** · Diretoria aprova até 5 de abril. Operação testa e executa a redução até dia 12.
`,
  'modelos-prontos/relato-executivo.mdx': `---
title: Relato mensal de atendimento
default_layout: indicadores.mdl
---
:: t
# O tempo de resposta ficou acima da meta
:: a
## 6 horas
Primeira resposta · meta de 4 h
:: b
## 92%
Resolução no prazo · meta de 90%
:: c
## 18
Casos abertos · limite de 20

---
:: layout evidencia-comentada.mdl
:: t
# A espera se concentra no turno da tarde
:: a
| Turno | Primeira resposta |
| --- | ---: |
| Manhã | 3 h |
| Tarde | 9 h |
:: b
Os dois turnos receberam o mesmo volume em março. A tarde tem menos cobertura.

---
:: layout decisao.mdl
:: t
# Testar um turno de reforço por duas semanas
:: a
### Benefício esperado
Reduzir a espera na tarde para até quatro horas.
:: b
### Restrição
Preservar a cobertura da manhã.
:: c
**Pedido** · Gestão aprova a escala até sexta. Supervisão revisa o resultado após duas semanas.
`,
  'modelos-prontos/proposta-produto.mdx': `---
title: Piloto de aprovação de pedidos
default_layout: duas-colunas.mdl
---
:: t
# Pedidos parados precisam de um responsável visível
:: a
### Hoje
A equipe busca pendências em três listas.
:: b
### Proposta
Uma fila única mostra quem decide e há quanto tempo o pedido aguarda.

---
:: layout numero-destaque.mdl
:: t
# O protótipo reduziu o tempo de triagem
:: a
# 4 min
:: b
Mediana por pedido em 20 simulações, ante 7 minutos no fluxo atual.
:: notes
A amostra é sintética. Validar o ganho no uso diário antes de ampliar.

---
:: layout etapas.mdl
:: t
# Validar a fila com uma equipe
:: a
### Semana 1 · Configuração
Importar os pedidos abertos.
:: b
### Semana 2 · Piloto
Medir tempo e retrabalho.
:: c
### Semana 3 · Decisão
Gestão revisa a mediana e autoriza a expansão se ficar abaixo de cinco minutos.
`,
  'modelos-prontos/planejamento.mdx': `---
title: Plano de implantação regional
default_layout: titulo-conteudo.mdl
---
:: t
# Levar o atendimento digital a três unidades
:: a
- Objetivo do semestre: ativar três unidades.
- Critério de aceite: equipe treinada e primeiro pedido atendido.
- Restrição: uma implantação por vez.

---
:: layout etapas.mdl
:: t
# Cada unidade valida o processo antes da próxima
:: a
### Abril · Unidade piloto
Validar treinamento e roteiro de ativação.
:: b
### Maio · Segunda unidade
Aplicar os ajustes e medir o tempo de ativação.
:: c
### Junho · Terceira unidade
Transferir o acompanhamento para operação.

---
:: layout tabela-com-leitura.mdl
:: t
# Reservar os recursos antes de abril
:: a
| Entrega | Responsável | Prazo |
| --- | --- | --- |
| Confirmar instrutores | Formação | 20 de março |
| Liberar acesso | Operação | 25 de março |
:: b
A coordenação confirma a data de início quando as duas entregas estiverem concluídas.
`,
  'modelos-prontos/controle-projeto.mdx': `---
title: Acompanhamento semanal da integração
default_layout: tabela-com-leitura.mdl
---
:: t
# A homologação aguarda a base de teste
:: a
| Entrega | Prazo | Situação |
| --- | --- | --- |
| Protótipo | 4 de maio | Concluído dia 3 |
| Base de teste | 6 de maio | Pendente |
| Homologação | 10 de maio | Em risco |
:: b
Posição em 7 de maio. A entrega da base é o único bloqueio para iniciar a homologação.

---
:: layout evidencia-comentada.mdl
:: t
# A dependência afeta o próximo marco
:: a
\`\`\`mermaid
flowchart LR
  A[Base de teste] --> B[Homologação] --> C[Aceite]
\`\`\`
:: b
A equipe precisa de dois dias após receber a base para emitir o aceite.

---
:: layout decisao.mdl
:: t
# Priorizar a entrega da base nesta semana
:: a
### Ação
Dados reserva um turno para preparar a amostra.
:: b
### Risco
Sem amostra até o dia 8, o aceite muda de data.
:: c
**Pedido** · Patrocínio confirma a prioridade hoje. Gestão atualiza a previsão amanhã.
`,
  'modelos-prontos/arquitetura-tecnica.mdx': `---
title: Processamento assíncrono de pedidos
default_layout: diagrama.mdl
---
:: t
# Separar o recebimento da execução
:: m
\`\`\`mermaid
flowchart LR
  A[Receber pedido] --> B[Fila] --> C[Processar] --> D[Registrar resultado]
\`\`\`

---
:: layout duas-colunas.mdl
:: t
# A fila troca resposta imediata por tolerância a picos
:: a
### Chamada síncrona
O cliente espera a conclusão. Um pico prolonga o tempo de resposta.
:: b
### Fila
O cliente recebe um protocolo. A operação precisa acompanhar pedidos pendentes.

---
:: layout decisao.mdl
:: t
# Validar a fila em uma rota de baixo volume
:: a
### Critério de aceite
Processar todos os pedidos do lote de teste uma única vez.
:: b
### Falha a testar
Reiniciar o consumidor durante uma entrega e conferir o resultado.
:: c
**Encaminhamento** · Engenharia apresenta o relatório de reprocessamento na próxima revisão.
`,
  'modelos-prontos/aula-com-pratica.mdx': `---
title: Médias e valores extremos
default_layout: titulo-conteudo.mdl
---
:: t
# Qual medida descreve um dia típico?
:: a
Ao final da aula, escolha entre média e mediana para resumir tempos de espera.

---
:: layout duas-colunas.mdl
:: t
# Um valor extremo muda a média
:: a
### Média
Para 2, 3 e 10 minutos, a soma é 15. Dividir por três resulta em 5 minutos.
:: b
### Mediana
Ordene os três valores. O valor central continua sendo 3 minutos.

---
:: t
# E se o último atendimento demorar 25 minutos?
:: a
Calcule as duas medidas para 2, 3 e 25. Escolha uma delas para descrever a espera típica e justifique.
:: notes
Média de 10 minutos e mediana de 3 minutos. Peça a justificativa antes de revelar a resposta.

---
:: layout painel_ia.mdl
:: t
# Escolha a medida pela pergunta
:: a
Para descrever o atendimento central, use a mediana. Para estimar a soma dos tempos a partir da contagem, use a média.
:: b
> Com a mesma fila, cada medida responde a uma pergunta diferente.
`,
};
