# Vento nos modos público e privado

## Objetivo

O card fechado mostra a velocidade, a intensidade, a origem e as rajadas. Ao expandir o card, a pessoa pode acompanhar a tendência, comparar as últimas 24 horas com as próximas 12 e consultar a previsão diária.

O escopo inclui o painel público, a aba Estação no modo privado e as respostas sobre vento na assistente climática existente. Preservar as permissões de acesso, o Firebase, os sensores da estação e as demais consultas da assistente. Identificar no painel os valores como estimativas da Open-Meteo a 10 m de altura.

## Integração nos dois painéis

O componente compartilhado em `scripts/views/vento-view.js` usa os cálculos de `scripts/data/vento.js` e a janela horária de `scripts/data/data-utils.js`. O gráfico é criado na primeira expansão. A seção **Detalhes** mostra a hora local da consulta e a fonte da estimativa a 10 m. Os limites inclusivos em km/h seguem a [tabela Beaufort do governo canadense](https://www.canada.ca/en/environment-climate-change/services/general-marine-weather-information/understanding-forecasts/beaufort-wind-scale-table.html), com a última classe aberta a partir de 118 km/h.

- [x] Exibir o mesmo card expansível em `#publicWind` e `#stationWind`. O chip de vento acompanha o card e mostra a velocidade arredondada. No histórico, o chip indica que o valor é uma média. Ao tocar, exibe o período, a velocidade, a intensidade, a direção e as rajadas sem nova consulta.
- [x] No cabeçalho, manter Estação, AQI, Vento, Sol e Lua do mesmo tamanho. Abrir um de cada vez sobre os vizinhos e fechar com toque no próprio painel, toque fora, botão de fechar ou Escape.
- [x] Na Estação, usar a localização autorizada ou as coordenadas informadas na consulta de clima externo. A data selecionada também controla o vento na aba Estação.
- [x] Conservar a expansão durante atualizações internas, descartar a série anterior ao mudar de ponto e limpar o card no encerramento da sessão.
- [x] Manter a assistente no modo privado. Usar uma consulta atualizada a cada pergunta sobre o tempo.

## Entrega 1 — Vento agora

- [x] Em `scripts/external/external-weather-service.js`, acrescentar `wind_direction_10m` a `current` e `hourly` em `buscarClima`. Manter velocidade e rajada já solicitadas. Usar a mesma requisição.
- [x] Mapear `direcaoVento` em `climaAtual` e `montarPrevisaoCurtoPrazo`. Incluir `velocidadeVento`, `rajadaVento` e `direcaoVento` em `seriesHorarias`, alinhados com `horarios`. Preservar nulos e zeros.
- [x] Criar funções puras em `scripts/data/vento.js`, carregadas em `index.html` antes da view pública. Converter graus em 16 setores de 22,5° centrados nos pontos cardeais e intermediários. Normalizar 360° para 0°. Usar N, NNE, NE, ENE, E, ESE, SE, SSE, S, SSO, SO, OSO, O, ONO, NO e NNO.
- [x] Classificar a velocidade pela escala Beaufort de 0 a 12. Documentar a referência e os limites em uma única tabela, testar as fronteiras e indicar que a classificação é aproximada para valores instantâneos. Usar a velocidade do vento, nunca a rajada.
- [x] Inserir o card em `scripts/views/public-weather-view.js` e `scripts/views/estacao-view.js` e aplicar os estilos em `styles/public-weather.css`. Destacar a velocidade em km/h, a intensidade, a origem por extenso e as rajadas. Em datas anteriores, exibir a data, a velocidade média, a direção predominante e a maior rajada do dia. Em **Detalhes**, mostrar a bússola apontando para a origem, os graus e a força Beaufort. Exibir a tendência somente no modo atual com histórico suficiente.

Os rótulos do resumo agrupam as forças Beaufort para facilitar a leitura. A força 0 indica “Calmaria”, 1 a 3 indicam “Fraco”, 4 e 5 indicam “Moderado”, 6 e 7 indicam “Forte” e 8 a 12 indicam “Muito forte”. Para datas anteriores, o rótulo usa a média dos horários disponíveis. Sem velocidade, omitir a classificação.

**Aceite** — Com 45°, ler “Vindo de nordeste” com uma seta no sentido do fluxo (↙) e “Vento de nordeste · 45°” nos detalhes. Com 0° e vento presente, indicar norte. Em calmaria, ocultar a seta e escrever “Calmaria”. Se a direção faltar, manter velocidade e rajada disponíveis. Garantir texto equivalente à bússola e respeitar a preferência de movimento reduzido.

## Entrega 2 — Estatísticas e gráfico

- [x] Estender `montarJanelaObservadaEPrevista` para copiar os três campos de vento. Reutilizar a janela dos gráficos públicos e o fuso da cidade. Manter os 13 horários solicitados para cobrir a hora de referência e as 12 seguintes.
- [x] Para as estatísticas, selecionar horários únicos no intervalo aberto no início e fechado no fim, de 24 horas antes até `atualizadoEm`. Excluir previsões futuras e evitar duplicar a hora atual com o bloco `current`.
- [x] Calcular mínima, média aritmética e máxima das velocidades horárias, além da maior rajada. Mostrar o primeiro horário em caso de empate. A rajada horária é o máximo da hora anterior. Exibir a faixa correspondente, por exemplo, “14h–15h”.
- [x] Ignorar lacunas por variável. Sem valores válidos, exibir “Indisponível”. Formatar números somente na apresentação.
- [x] Para a tendência, comparar a última velocidade horária com a de três horas antes. Mostrar a diferença em km/h. Como regra inicial de interface, considerar estável uma variação absoluta inferior a 1 km/h. Omitir a tendência se faltar um dos horários.
- [x] Criar gráfico com duas séries em km/h, velocidade e rajadas. Distinguir previsão por traço e legenda. Mostrar horário local, direção e valores no detalhe de cada ponto. Manter as lacunas visíveis.
- [x] Integrar com `graficos`, `ClimateChartSync`, `ClimateZoom.registrarCards` e `obterOpcoesZoomPublico`. Reutilizar ou destruir instâncias ao trocar de local. Remover dados antigos ao limpar a consulta.

**Aceite** — Para velocidades passadas de 4, 8 e 12 km/h, a mínima é 4, a média é 8 e a máxima é 12. Uma previsão de 40 km/h aparece apenas no trecho futuro. O gráfico e os horários se atualizam ao mudar de cidade.

## Entrega 3 — Direção predominante e previsão

- [x] Manter no card expandido a bússola, as estatísticas, a origem predominante e o gráfico com zoom. Mostrar a origem mais frequente ou “Variável” quando houver empate. Omitir a rosa dos ventos, os percentuais, as contagens de horários e a lista de 15 dias. O mapa público de 15 dias mostra máxima e mínima em °C, probabilidade de chuva, rajada máxima em km/h e índice UV. Ao selecionar uma data, mantém o detalhe de velocidade máxima, rajada e direção predominante.
- [x] Em `buscarClima`, ampliar `daily` e mapear os dados em `montarPrevisaoQuinzeDias` conforme a tabela. Exibir no detalhe de cada dia, sem aumentar a largura da previsão no celular.

| Campo da Open-Meteo | Propriedade sugerida | Rótulo |
|---|---|---|
| `wind_speed_10m_max` | `velocidadeVentoMaxima` | Vento máximo |
| `wind_gusts_10m_max` | `rajadaVentoMaxima` | Rajada máxima |
| `wind_direction_10m_dominant` | `direcaoVentoDominante` | Direção predominante |

**Aceite** — 359° e 1° pertencem ao norte. A máxima prevista para o dia civil fica separada da máxima das últimas 24 horas. Dados diários ausentes afetam apenas os respectivos campos.

## Entrega 4 — Perguntas sobre vento na assistente climática

### Reconhecer a pergunta e manter o contexto

- [x] Em `scripts/assistant/assistant-weather.js`, ampliar `ehPerguntaClimatica`. Em `scripts/assistant/assistant-intent.js`, orientar a classificação como `clima_externo` para vento, ventos, ventania, rajadas, calmaria, Beaufort e expressões como “de onde está soprando?”. Reconhecer perguntas diretas sem exigir “lá fora” ou “previsão”. Interpretar “máxima”, “mínima” e “direção” pelo contexto para evitar confusão com temperatura ou outras métricas.
- [x] Guardar o assunto vento e a variável solicitada na memória da conversa. Em “E amanhã?” manter a variável, em “E a mínima?” manter o período. Respeitar mudança explícita de assunto, local e encerramento da sessão.
- [x] Em `scripts/assistant/assistant-ui.js`, incluir um exemplo de pergunta sobre vento na abertura. Generalizar a mensagem de autorização em `responderPergunta` para “Para consultar o clima, preciso da sua localização”. Reutilizar a origem disponível no contexto ou a localização autorizada na sessão. Preservar o consentimento e omitir coordenadas da resposta.

### Preparar os dados para a resposta

- [x] Manter a consulta própria de 360 horas e a verificação de atualização. Compartilhar as funções de `scripts/data/vento.js` entre painel e assistente, inclusive no carregamento pelo `scripts/runtime-loader.js` se necessário. Calcular estatísticas no código antes de enviar à IA.
- [x] Separar a validação de vento da validação de chuva em `responderPergunta`. Validar cada variável solicitada separadamente. Em perguntas mistas, responder a parte disponível e indicar a lacuna. Evitar calcular máximas de listas vazias.
- [x] Acrescentar `direcaoVento` em graus aos campos horários e às unidades. Enviar o período local solicitado, a cobertura por variável e um resumo com velocidade, rajada, direção de origem em graus e sigla, Beaufort, tendência, extremos e horários quando disponíveis. Para o dia completo, incluir as máximas e a direção dominante da entrega 3.
- [x] Adaptar `selecionarPeriodo` e os filtros para as últimas 24 horas, inclusive quando atravessarem a meia-noite. Manter o limite de hoje mais 14 dias para previsão e informar quando o histórico pedido exceder a série disponível.
- [x] Para “agora”, usar `climaAtual`. Para “às 15h”, selecionar velocidade e direção do ponto das 15h. A rajada horária desse ponto representa 14h–15h. Corrigir essa distinção também nas instruções da IA. Preservar a seleção de chuva pelo início do intervalo. Para “daqui até o fim do dia”, excluir horários passados.
- [x] Para médias, mínimas e horários de pico, usar as amostras do período solicitado. Se a máxima diária não coincidir com o pico horário disponível, informar a máxima diária sem atribuir a ela o horário de outro valor. Distinguir rajada máxima de velocidade máxima.

### Responder com ou sem IA

- [x] Atualizar a instrução enviada a `ClimateAIService.generateText` e a resposta local de `formatarRespostaLocal`. Começar pela informação pedida, usar km/h, horários locais e direção de origem. Distinguir condições atuais de previsão. Responder em até três frases. Se faltar direção, manter a velocidade disponível. Preservar zero como valor válido.
- [x] Usar os exemplos abaixo como critérios de aceitação com dados fictícios. Validar os dados enviados à IA e a resposta local com a IA indisponível.

| Pergunta | Resposta esperada com os dados do exemplo |
|---|---|
| Quanto está ventando agora? | O vento está a 18 km/h, vindo de nordeste (45°), com rajadas de 30 km/h. |
| Qual foi a mínima, média e máxima nas últimas 24 horas? | Nas últimas 24 horas, a velocidade mínima foi de 4 km/h, a média de 8 km/h e a máxima de 12 km/h. |
| Quando foi a maior rajada hoje até agora? | A maior rajada estimada foi de 42 km/h, entre 14h e 15h. |
| O vento está aumentando? | A velocidade passou de 10 para 16 km/h nas últimas três horas. |
| De onde vai soprar amanhã às 15h? | A previsão para amanhã às 15h é de vento de oeste (270°). |
| Qual será o vento máximo amanhã? E a rajada? | Amanhã, a velocidade máxima prevista é de 24 km/h, com rajadas de até 41 km/h. |

### Calendário da Estação

Com o local já definido, selecionar uma data passada consulta o dia civil de 00h a 23h no fuso do ponto. O card exibe média, mínima, máxima, maior rajada e gráfico horário. A bússola usa a direção diária informada pelo serviço. Se a máxima diária diferir do pico horário, o card omite o horário desse extremo.

O botão **Hoje** volta a consultar o vento atual e restaura as previsões horária e diária. Trocar de dia mantém a expansão do card e cancela consultas de vento pendentes. Atualizações dos sensores não repetem a chamada. Chuva, UV e a consulta principal de clima externo mantêm seus próprios períodos.

### Histórico de vento por data

A assistente interpreta “ontem”, “anteontem”, “há três dias”, datas como 03/12/2026 e a data selecionada na Estação. Uma continuação como “E a rajada às 15h?” conserva a data da conversa. Os horários seguem o fuso da localização consultada.

Para um dia passado, a assistente consulta as estimativas de vento a 10 m da [Open-Meteo](https://open-meteo.com/en/docs) com início e fim explícitos. Para datas anteriores aos 92 dias recentes, usa a [API de reanálise histórica](https://open-meteo.com/en/docs/historical-weather-api) conforme a disponibilidade dos dados a partir de 1940. A reanálise não fornece a probabilidade de chuva prevista na época.

Intervalos móveis como “últimas 48 horas” abrangem até 92 dias e excluem os horários futuros. O painel público e a opção **Hoje** da Estação mostram as 24 horas anteriores e as próximas 12. As respostas históricas são estimativas externas e preservam lacunas na série.

## Validação antes de publicar

- [x] Em `tools/testar-assistente-clima.mjs` e `tools/testar-assistente.mjs`, cobrir perguntas diretas, continuações, troca de assunto, permissão de localização, vento sem chuva, pergunta mista com dados parciais, calmaria, direção ausente, virada do dia, histórico, previsão e falha da IA. Confirmar que uma pergunta de vento não retorna uma mensagem exclusiva de chuva e que as consultas de chuva continuam funcionando.

- [x] Em `tools/testar-modo-publico.mjs`, carregar o serviço real com respostas simuladas e cobrir parâmetros, mapeamento, respostas antigas sem direção e alinhamento das séries. Simular também erro da API de qualidade do ar.
- [x] Testar cálculos com 0°, 11,25°, 348,75°, 360°, valores nulos, calmaria, empates, horários duplicados, mudança de dia, fuso diferente do navegador e previsão mais forte que o histórico.
- [x] Em `tools/testar-consulta-publica.mjs` e `tools/testar-ui-ux.mjs`, verificar nos dois painéis, conforme os métodos de consulta disponíveis, CEP, cidade, localização, troca de consulta, zoom, teclado, fechamento e ausência de rolagem horizontal em 320, 390, 768 e 1440 px.
- [x] Executar os comandos abaixo. O serviço é compartilhado com o assistente, que solicita uma janela horária maior.

```powershell
npm run test:public-query
npm run test:public
npm run test:assistant-weather
npm run test:assistant
npm run test:ui-ux
npm test
```

- [x] Conferir uma resposta real para uma cidade brasileira e comparar os valores da tela com o JSON no mesmo horário e fuso. Registrar evidências do card, expansão e previsão diária.

### Evidências locais de 27/12/2026

Na consulta real para São Paulo às 12h45 locais, a tela e o JSON retornaram 5,1 km/h, direção de 197° e rajada de 29,9 km/h. O teste reproduziu a resposta com o navegador no fuso de Lisboa. O primeiro dia indicou máximas de 10 km/h e 30,2 km/h, com direção predominante de 162°. A captura da consulta (`ui-ux-evidence/vento/sao-paulo.png`) mostra o card recolhido.

As capturas expandidas usam dados simulados para repetir os testes de interface no painel público (`ui-ux-evidence/vento/publicWind-390.png`) e na Estação (`ui-ux-evidence/vento/stationWind-1440.png`). As respostas da IA foram simuladas e o modo local foi exercitado com a IA indisponível.

Referência do contrato em [Open-Meteo Forecast API](https://open-meteo.com/en/docs). O perfil de vento a 80, 120 e 180 m fica como evolução opcional após validar o painel a 10 m.
