# Roteiro de implementação da aba Mapa

**Implementação local · 27/12/2026**
A aba está disponível no painel privado, onde já ficam Estação, Sala, Quarto e Aquário. A aplicação pública permanece como está.

## Entrega e verificação

Para desativar a aba, definir `AppConfig.mapaAtivo` como `false` em `scripts/config.js`. O painel volta às quatro abas anteriores mesmo quando a última aba salva era Mapa. A ativação é local e não inclui publicação.

A [base cartográfica e o catálogo](../assets/mapa/README.md) ficam no próprio projeto. O catálogo contém 5.571 localidades. Os marcadores indicam estimativas para as coordenadas da sede. Em telas pequenas, as siglas identificam as capitais. A escala usa a faixa dos valores disponíveis para o indicador e o instante escolhidos.

| Consulta real de 27/12/2026 | Tempo de uma requisição | Bytes de resposta |
| --- | ---: | ---: |
| Previsão de uma capital | 1.160 ms | 6.213 |
| Qualidade do ar de uma capital | 1.080 ms | 1.077 |
| Previsão das 27 capitais em lote | 1.446 ms | 167.723 |
| Qualidade do ar das 27 capitais em lote | 1.097 ms | 29.549 |

São amostras individuais. As duas fontes podem responder em paralelo. O teste de integração com dados reais e autenticação simulada carregou 27 capitais e 15 dias. A consulta de previsão retornou 37 horários e a de ar retornou 48. A interface horária alinha a qualidade do ar à janela do clima pelo instante em UTC. Dias e eventos solares seguem o fuso da cidade. Perguntas climáticas no assistente usam a cidade selecionada e mantêm a consulta própria da assistente.

O teste isolado com respostas simuladas mediu 1.438 ms na primeira abertura e 91 e 110 ms nas reaberturas da mesma página. As reaberturas não fizeram consultas meteorológicas. O teste de recarga também verificou o reaproveitamento do IndexedDB.

Controles de qualidade

- Antes da alteração, 26 dos 30 comandos passaram no ambiente sem rede. Houve falhas em `test:pdf-rain`, `test:zoom`, `test:ui-ux` e `test:audit-fixes`. Os testes existentes de gráficos dependem do CDN do Chart.js.
- `npm run test:mapa-climatico` executa o teste local com Playwright, respostas simuladas e axe. A variável de ambiente `FOTOS_MAPA=1` habilita capturas temporárias. A execução local salvou cópias em `ui-ux-evidence/2026-12-27-mapa/`, pasta ignorada pelo controle de versão.
- Com as dependências de rede disponíveis, 30 de 31 comandos passaram juntos. O teste restante, `test:axe`, ainda exigia quatro abas. Após verificar os dois cenários, cinco abas com o mapa ativo e quatro com o mapa desativado, o teste passou em execução individual.
- A validação automatizada inclui teclado, toque simulado e análise de acessibilidade. Não houve teste manual com leitor de tela, gesto de pinça em aparelho físico ou autenticação real de proprietário.

## Como usar

Ao abrir **Mapa**, a pessoa vê o Brasil com as 26 capitais estaduais e Brasília. Cada marcador apresenta o valor da camada selecionada. Ao aproximar o mapa, aparecem nomes de municípios. Selecionar um nome abre as condições locais e a previsão. Ao afastar até a visão nacional, o mapa volta a mostrar os dados das capitais com a mesma camada e o mesmo horário.

| Ação | Comportamento da interface | Consulta meteorológica |
| --- | --- | --- |
| Abrir outra aba do projeto | Mapa inativo | Nenhuma do mapa |
| Abrir Mapa pela primeira vez | Mostrar a base e preencher marcadores progressivamente | Clima e qualidade do ar das 27 capitais |
| Reabrir com cache válido | Exibir imediatamente as capitais salvas | Nenhuma |
| Alternar camada, mover, ampliar ou afastar | Redesenhar os dados e rótulos visíveis | Nenhuma |
| Selecionar uma capital carregada | Abrir o detalhe com os dados em memória | Nenhuma enquanto válidos |
| Selecionar outro município | Mostrar nome, UF e estado de carregamento | Apenas a cidade escolhida, se necessário |
| Retornar à visão nacional | Fechar detalhe municipal e restaurar capitais em memória | Nenhuma pelo gesto de zoom |
| Reabrir com cache vencido | Mostrar hora da última atualização e indicar dados antigos | Revalidar somente entradas vencidas ou ausentes |

## Etapa 1 — Validar dados e custo antes de integrar

- [x] Registrar o resultado inicial de `npm test` e `npm run test:ui-ux`. Separar falhas preexistentes das introduzidas pela mudança.
- [x] Preparar catálogo local versionado com código IBGE, nome, UF, coordenadas da sede e identificação das capitais. Conferir Brasília, municípios homônimos e acentos. Registrar fonte, data e licença.
- [x] Prototipar a base com Leaflet e limites estaduais locais. Garantir que os nomes sejam interativos usando uma camada própria de municípios. Nomes desenhados numa imagem de mapa não fornecem por si só um alvo clicável.
- [x] Medir tempo, bytes e chamadas de uma capital e depois das 27. Conferir as janelas retornadas, os fusos e quantos dias efetivamente têm dados. Comparar fila limitada por cidade e lotes de coordenadas antes de escolher uma otimização.
- [x] Conferir atribuição, licença e [contabilização da Open-Meteo](https://open-meteo.com/en/pricing) para o uso previsto. Avaliar separadamente qualquer provedor externo de mapas. Preferir a base local para o primeiro teste.

**Referência de consumo.** Hoje `buscarPorCoordenadas` dispara duas requisições HTTP por local, uma de previsão e outra de qualidade do ar. O mapa agrupa coordenadas e reduz de 54 para duas requisições na carga completa sem cache ou repetições. A estimativa preliminar de 6 unidades de cota por local dá 162 por carga completa e 606 para três cargas completas mais 20 municípios inéditos. Validar os pesos por variável, período e local antes de usar esses números como orçamento. A redução no número de requisições HTTP não implica desconto equivalente de cota. Somar o consumo existente da aplicação e considerar cada navegador com cache independente.

**Critério de saída** — demonstrar com dados de teste a sequência Brasil → cidade → Brasil e registrar o custo estimado da consulta completa. Se o orçamento não comportar a carga, apresentar o impacto antes de reduzir campos ou períodos.

## Etapa 2 — Integrar a quinta aba

- [x] Em `index.html`, adicionar `tabMapa` e `Tab4` após Aquário em `#privateApp`. Associar botão e painel via ARIA e atualizar o rótulo da navegação.
- [x] Em `scripts/main.js`, incluir `Tab4` em `tabOrder` e tratar o mapa em `renderizarPainelDaDataSelecionada`. Reutilizar a navegação de `scripts/ui/ui.js`. Verificar teclado, toque e conflito entre arrastar o mapa e trocar de aba.
- [x] Carregar a biblioteca, a geometria e o catálogo somente na primeira abertura. Criar uma instância e recalcular o tamanho ao reexibir o painel. Pausar trabalho ao ocultar a aba, sair da conta ou mudar para o modo público.
- [x] Isolar o estilo em `styles/mapa-climatico.css`, importado por `style.css`. Usar os tokens existentes. Ocultar no mapa os filtros de data e as exportações exclusivas dos sensores. Restaurá-los ao sair.
- [x] Não associar o mapa a um novo sensor Firebase. Revisar atalhos, assistente e geração de relatórios para evitar que a nova aba seja interpretada como um ambiente físico.

**Critério de saída** — abrir e fechar o mapa repetidamente sem duplicar eventos, alterar a data dos sensores ou iniciar consultas nas demais abas.

## Etapa 3 — Reutilizar a API e persistir os resultados

- [x] Reutilizar os parâmetros e a normalização de `buscarPorCoordenadas` por meio de `ExternalWeatherService.buscarLoteMapa` em `scripts/external/external-weather-service.js`. Conferir os campos da resposta normalizada contra os solicitados. Preservar o contrato do modo público e da assistente.
- [x] Criar um módulo de cache IndexedDB por código IBGE e fonte, com versão do banco para alterações de campos e janela. Salvar horários de coleta e validade, fuso e dados normalizados. Manter uma cópia em memória para restaurar a visão nacional.
- [x] Começar com validade de 60 minutos para clima e AQI, controlados separadamente. A previsão diária vem junto com o clima. Testar validade de três horas para a previsão apenas se separar as consultas trouxer economia medida.
- [x] Revalidar ao abrir o mapa ou selecionar uma cidade vencida. Se permanecer aberto além da validade, sinalizar a defasagem e oferecer atualização manual. Evitar atualizações periódicas em segundo plano.
- [x] Limitar a concorrência a duas requisições, com as capitais agrupadas por fonte, compartilhar consultas idênticas em andamento e descartar respostas atrasadas na interface. Uma falha de AQI deve preservar o clima. Em caso de HTTP 429, pausar a fila e respeitar o tempo de espera informado.
- [x] Preservar o último resultado disponível em caso de falha, com indicação de horário. Usar memória se IndexedDB estiver indisponível. Limitar o histórico aos 100 municípios com coleta mais recente sem expulsar as 27 capitais.

**Critério de saída** — recarregar a página dentro da validade sem consultar novamente as capitais. Uma falha isolada deve permitir atualizar apenas a fonte e a cidade afetadas.

## Etapa 4 — Mostrar todas as informações já consultadas

Em `scripts/views/mapa-climatico-view.js`, separar o indicador exibido nos marcadores do detalhe completo da cidade. Usar legenda com unidade e período. Exibir a procedência e o horário local dos dados.

| Grupo | Informações disponíveis na interface |
| --- | --- |
| Temperatura | Temperatura, sensação térmica, mínima e máxima diárias em °C |
| Umidade e pressão | Umidade relativa, ponto de orvalho e pressão ao nível do mar |
| Chuva | Precipitação, chuva, pancadas, probabilidade horária, probabilidade máxima e acumulado diário |
| Vento a 10 m | Velocidade, direção, rajadas, máximas diárias e direção predominante |
| Céu e UV | Condição do tempo traduzida, nebulosidade, índice UV e máximo diário |
| Qualidade do ar | AQI dos EUA atual e horário, separado do sensor da Sala |
| Sol | Nascer, pôr do sol e duração do dia no horário local |

- [x] Abrir com temperatura e oferecer seletor de camadas por período. Mostrar direção por setas e condição por ícone com texto acessível. Permitir consultar todos os campos no detalhe lateral ou inferior no celular.
- [x] Organizar o detalhe em Agora, Por hora e Até 15 dias. Mostrar somente os intervalos disponíveis para cada variável. Usar o mesmo instante para comparar capitais em fusos diferentes e o dia local para resumos diários.
- [x] Diferenciar zero de dado ausente e probabilidade de volume. Identificar valores como estimativas da Open-Meteo. Evitar atribuir a todo o estado a leitura de sua capital.

**Critério de saída** — cada campo meteorológico solicitado tem um destino verificável na interface. Trocar camada ou horário usa os dados já carregados.

## Etapa 5 — Zoom e seleção de municípios

- [x] Incluir botões de zoom, gesto de pinça e ação “Ver Brasil”. Filtrar nomes pela área visível e nível de zoom, priorizando rótulos sem sobreposição. Oferecer busca local por nome e UF como alternativa por teclado.
- [x] Selecionar o município pelo código IBGE e consultar as coordenadas cadastradas. Manter os dados das capitais separados da seleção municipal. Cliques rápidos em cidades diferentes devem exibir o último local selecionado.
- [x] Ao retornar ao enquadramento nacional pelo zoom ou por “Ver Brasil”, restaurar a camada e o horário, sem descartar o cache municipal.

**Critério de saída** — testar Brasília → Goiânia → Anápolis → Brasil → Anápolis. Com as capitais válidas, apenas a primeira seleção de Anápolis deve gerar consultas meteorológicas.

## Etapa 6 — Testar e liberar

- [x] Criar `tools/testar-mapa-climatico.mjs` com respostas simuladas, relógio controlado e contagem separada de chamadas de clima e AQI. Cobrir cache frio, válido, vencido, indisponível, falha parcial, falta de rede, HTTP 429 e seleção concorrente.
- [x] Testar em 390, 768 e 1440 px, com teclado e toque. Conferir foco, legenda, contraste, sobreposição de nomes e retorno à aba anterior com Playwright e axe.
- [x] Executar o teste novo, `npm run validate`, `npm run lint`, `npm test`, `npm run test:inactive-tabs`, `npm run test:public-query`, `npm run test:firebase-cycle`, `npm run test:accessibility` e `npm run test:ui-ux`.
- [x] Comparar com a linha de base. Registrar capturas, consumo e tempos com cache frio e quente. Confirmar que o painel público, as quatro abas originais, os relatórios e o assistente continuam funcionando.
- [x] Liberar inicialmente no painel privado com uma opção de configuração para ocultar a aba e impedir seu carregamento se houver regressão ou excesso de consultas.

## Evoluções após validação

Avaliar interpolação identificada como estimativa, animações de vento, mapa público e cache compartilhado conforme os resultados. Radar real, satélite e detecção de raios dependem de outras fontes e ficam fora da primeira entrega.
