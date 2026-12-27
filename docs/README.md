# Estacao Climática Web

Dashboard web estático para acompanhamento de dados climáticos da Estação, Sala, Quarto, Aquário e eventos solares. A aplicação lê dados do Firebase Realtime Database diretamente no navegador, filtra pela data selecionada e renderiza gráficos, estatísticas, tabelas, visualizações avançadas, contexto astronômico, chat com IA e exportação de dados.

O site também possui modo público sem login. Visitantes podem consultar clima por CEP, nome de cidade brasileira ou localização do navegador usando APIs públicas externas. O dashboard interno completo fica disponível somente após login Google com um dos e-mails autorizados.

## Requisitos

- Navegador moderno.
- Acesso à internet para carregar CDNs e consultar o Firebase Realtime Database.
- Node.js e `npm install` para executar lint, formatacao e testes locais automatizados; nao sao necessarios para abrir o site estatico em producao.
- Node.js apenas para executar a validação local do projeto.

Bibliotecas carregadas via CDN:

- Chart.js `4.5.1` sob demanda antes do primeiro gráfico real
- html2canvas `1.4.1` sob demanda ao exportar PDF
- jsPDF `2.5.2` sob demanda ao exportar PDF
- Firebase SDK modular `12.13.0`
- Firebase Auth para login Google opcional
- Firebase App Check
- Firebase AI Logic
- BrasilAPI/ViaCEP para CEP
- Open-Meteo Forecast, Air Quality e Geocoding para clima público
- Insights de ventilação, chuva, índice UV, ponto de orvalho e risco estimado de mofo

## Estrutura

```text
.
├── index.html                  Estrutura DOM, abas, canvases e ordem dos scripts
├── style.css                   Manifesto de imports CSS
├── package.json                Comando de validação local
├── scripts/
│   ├── config.js               Firebase, paths, ids, campos, cores e limites
│   ├── runtime-loader.js       Carregamento sob demanda de Chart, chat e PDF
│   ├── main.js                 Orquestração geral da aplicação
│   ├── firebase-service.js     Inicialização Firebase e listeners
│   ├── chat.js                 Fachada pública leve do chat com IA
│   ├── auth/
│   │   └── auth-service.js     Login Google e usuários internos
│   ├── external/
│   │   ├── browser-location-service.js Localização do navegador
│   │   └── external-weather-service.js CEP, geocoding, clima e AQI externos
│   ├── assistant/
│   │   ├── ai-service.js       Firebase AI Logic
│   │   ├── assistant-config.js Constantes, ambientes e aliases
│   │   ├── assistant-format.js Formatação e normalização
│   │   ├── assistant-ui.js     Painel e mensagens do chat
│   │   ├── assistant-intent.js Classificação de intenção
│   │   ├── assistant-planner.js Normalização do plano de consulta
│   │   ├── assistant-query.js  Execução das consultas
│   │   ├── assistant-metrics.js Estatísticas e métricas
│   │   ├── assistant-solar.js  Consultas solares do chat
│   │   └── assistant-aqi.js    Consultas AQI/qualidade do ar
│   ├── data/
│   │   ├── data-utils.js       Datas, filtros, tabelas e séries
│   │   ├── data-quality.js     Cobertura e qualidade das leituras
│   │   ├── analytics.js        Estatísticas e heatmaps
│   │   └── environmental-insights.js Recomendações ambientais
│   ├── charts/
│   │   ├── chart-utils.js      Gráficos comuns e faixa de conforto
│   │   ├── chart-sync.js       Sincronização temporal dos gráficos
│   │   ├── rain.js             Chuva atual, precipitação e probabilidade
│   │   ├── aqi.js              AQI estimado da Sala no header
│   │   ├── season.js           Estação do ano no header e aba Estação
│   │   ├── moon.js             Fase da lua no header e aba Estação
│   │   ├── solar.js            Eventos e gráficos solares
│   │   └── zoom.js             Zoom dos gráficos
│   ├── ui/
│   │   └── ui.js               Abas, swipe, data picker, mensagens e colapsáveis
│   ├── reports/
│   │   ├── pdf-report.js       Fachada pública leve da exportação
│   │   ├── pdf-report-config.js Configuração das abas do relatório
│   │   ├── pdf-report-format.js Formatação e status
│   │   ├── pdf-report-data.js  Coleta e resumo dos dados
│   │   ├── pdf-report-dom.js   HTML do relatório
│   │   ├── pdf-report-charts.js Imagens e gráficos do PDF
│   │   ├── pdf-report-pdf.js   Paginação A4 e jsPDF
│   │   └── pdf-report-export.js Orquestração PDF/JSON
│   └── views/
│       ├── estacao-view.js     Renderização da aba Estação
│       ├── quarto-view.js      Renderização da aba Quarto
│       ├── sala-view.js        Renderização da aba Sala
│       ├── aquario-view.js     Renderização da aba Aquário
│       ├── solar-view.js       Renderização dos gráficos solares
│       └── public-weather-view.js Modo público por CEP/cidade/localização
├── styles/
│   ├── tokens.css              Variáveis visuais
│   ├── base.css                Base e reset
│   ├── header.css              Cabeçalho, AQI, estação, lua, relógio e indicador astronômico
│   ├── layout.css              Layout principal
│   ├── tabs-toolbar.css        Abas, seletor de data e exportação
│   ├── feedback.css            Loading, mensagens e transições
│   ├── stats.css               Cards, faixa de estações e resumo lunar
│   ├── environment-insights.css Insights ambientais responsivos
│   ├── charts.css              Cards e canvases dos gráficos
│   ├── advanced-views.css      Heatmaps e visualizações climáticas
│   ├── zoom.css                Overlay de zoom
│   ├── tables.css              Tabelas
│   ├── chat.css                Chat com IA
│   ├── responsive.css          Ajustes mobile
│   └── reports/
│       └── pdf-report.css      Estilo usado na exportação PDF
├── tools/
│   ├── validate-project.mjs    Validação estrutural local
│   ├── testar-assistente.mjs   Regressões de intenção e respostas da assistente
│   ├── testar-relatorio.mjs    Consistência de dados e ausências no PDF/JSON
│   ├── testar-pdf-chuva.mjs    PDF real com card e gráfico de chuva
│   ├── testar-acessibilidade.mjs Navegação das abas e contrato do zoom
│   ├── testar-qualidade-dados.mjs Cobertura, anomalias e séries constantes
│   └── testar-modo-publico.mjs Concorrência, estados e zoom público
└── docs/
    ├── README.md
    ├── AI_QUICK_CONTEXT.md
    ├── AI_SYSTEM_PROMPT.md
    ├── ARCHITECTURE_AI.md
    ├── BUSINESS_RULES.md
    └── DEPENDENCY_MAP.md
```

## Configuração

As configurações principais ficam em:

```text
scripts/config.js
```

Pontos configuráveis:

- `firebase`: configuração do Firebase.
- `firebase.appCheckUrl`, `firebase.aiUrl`, `firebase.recaptchaEnterpriseSiteKey` e `firebase.aiModel`: App Check e Firebase AI Logic.
- `firebase.html2canvasUrl` e `firebase.jsPdfUrl`: bibliotecas carregadas sob demanda para exportar PDF.
- `auth.usuariosInternosAutorizados`: e-mails que podem acessar o dashboard completo.
- `externalApis`: BrasilAPI/ViaCEP e Open-Meteo usados no modo público.
- `firebasePaths`: caminhos do Realtime Database.
- `ids`: ids DOM usados por gráficos, tabelas, estados e controles.
- `fields`: nomes dos campos esperados nos sensores.
- `measurementUnits`: unidades exibidas nos valores das tabelas.
- `sensorSchemas`: unidade, faixa plausivel, resolucao, sentinelas, frequencia esperada e divisor de normalizacao por campo.
- `exports` e `publicData`: timeout da exportacao e validade/cache da consulta publica na sessao.
- Sala/MQ135: `CO`, `CO2`, `Aceton`, `Alcohol`, `NH4` e `Toluen`; `Toluen` aparece como Tolueno.
- AQI estimado: usa dados da Sala/MQ135 para exibir um chip no header. As categorias visuais seguem as faixas AQI, mas o cálculo é estimado e local.
- `colors`: cores usadas pelos gráficos.
- `comfortBand`: faixa de conforto térmico geral.
- `humidityComfortBand`: faixa de conforto da umidade.
- `aquariumComfortBand`: faixa de conforto do Aquário.

Caminhos Firebase usados:

- `historico/Temperatura`
- `historico/NascePorDoSol`
- `historico/Aquario`
- `historico/AirQuality`

Formato esperado dos dados:

```text
historico/<tipo>/<DD-MM-AAAA>/<HH-MM>/<id>/<campos>
```

O input de data usa `YYYY-MM-DD`, mas os dados no Firebase usam `DD-MM-AAAA`.

## Como Rodar

Por ser um projeto estático, a aplicação pode ser aberta pelo arquivo:

```text
index.html
```

Se o navegador ou alguma política local bloquear carregamentos, rode com um servidor estático simples na raiz do projeto:

```powershell
python -m http.server 8080
```

Depois acesse:

```text
http://localhost:8080
```

## Como Validar

Execute:

```powershell
npm test
```

O comando consolidado executa `validate`, `lint` e todos os `test:*` registrados em `package.json`. Para isolar os fluxos desta entrega:

```powershell
npm run test:audit-fixes
npm run test:mapa-anual
npm run test:ui-ux
npm run test:pdf-rain
npm run test:export
```


A validação verifica:

- Sintaxe dos arquivos JavaScript de forma recursiva.
- Referências locais em `index.html`.
- Imports CSS em `style.css`.
- IDs duplicados no HTML.
- Contratos entre `index.html` e `scripts/config.js`.
- Períodos, operações, atalhos e contratos de resposta da assistente.
- Consistência entre a fonte normalizada, cards, tabelas, estatísticas e gráficos do relatório.
- Preservação de valores ausentes como `null`, sem conversão indevida para zero.
- Navegação ARIA das abas e contrato de foco do diálogo de zoom.
- Cobertura, amostra única, pH suspeito e turbidez constante sem perda do valor medido.
- Concorrência, estados acessíveis, limpeza de contexto e zoom dos gráficos públicos.

## Funcionalidades

- Modo público sem login, com consulta por CEP, nome de cidade brasileira ou localização do navegador.
- Busca por cidade com até cinco resultados: um resultado segue direto e nomes ambíguos exibem opções com cidade e estado.
- Login Google opcional.
- Acesso interno completo somente para `anvmano@gmail.com` e `clarissamikado@gmail.com`.
- Usuários não autorizados permanecem no modo público.
- Tela pública com cards de temperatura, sensação térmica, umidade, pressão e AQI externo.
- Tela pública com ventilação recomendada, chuva nas próximas 6h, índice UV e ponto de orvalho/risco estimado de mofo.
- Tela pública com temperatura, sensação térmica, umidade, pressão, precipitação e chance de chuva na mesma grade de curto prazo, combinando 24h observadas e 12h de previsão. Precipitação e chance usam cards separados e sincronizados; a previsão começa na próxima hora completa e aparece mais clara e tracejada após o marcador `Agora`.
- Bloco público de previsão para 15 dias com mapa compacto de temperatura máxima, chuva e UV, seguido por gráficos sincronizados de temperatura mínima/máxima, probabilidade/volume de chuva e UV máximo. O trecho após o 7º dia sinaliza maior incerteza; o ciclo solar permanece como último gráfico da página.
- Tela pública com estação do ano e fase da lua.
- Aba global Estação e abas por dispositivo: Sala, Quarto e Aquário.
- Navegação por clique e swipe touch horizontal, sem capturar a rolagem lateral de tabelas e heatmaps.
- Seletor global de data.
- Persistência da aba ativa em `localStorage`.
- Cabeçalho com chips recolhido ao descer e reexibido ao subir em telas de até 640 px e em dispositivos touch em paisagem com até 540 px de altura. Popovers abertos mantêm o cabeçalho visível; movimento reduzido é respeitado.
- Gráficos globais de temperatura/umidade por ambiente na aba Estação.
- Aba Estação com ventilação e risco de mofo a partir dos sensores internos; chuva e UV entram por consulta opcional da localização, mantida somente em memória.
- No modo privado, o card e o gráfico de chuva permanecem ocultos até a consulta de localização retornar dados externos válidos; depois disso exibem a janela de 24h observadas + 12h previstas.
- Gráficos de temperatura, sensação térmica, umidade, pressão, qualidade do ar e aquário.
- Hover ou toque sincroniza o horário nos gráficos temporais compatíveis da mesma aba, inclusive chuva externa, sem transformar lacunas de dados em zero.
- Chuva atual no card; no modo público, precipitação em milímetros e chance de chuva em porcentagem usam gráficos separados com 24h anteriores + 12h futuras. Chance segue o padrão visual dos demais gráficos: escala à esquerda, legenda `Medido`/`Previsão` e futuro mais claro/tracejado. No modo privado e no PDF, permanecem combinadas conforme o contrato interno existente.
- Cards com média, mínima, máxima, delta e tendência.
- Indicadores de qualidade/cobertura aparecem somente quando houver anormalidade ou cobertura inferior a 100%; delta e tendência exigem pelo menos duas leituras válidas.
- Estado operacional por metrica: `ok`, `parcial`, `desatualizado`, `suspeito` ou `offline`, compartilhado entre UI, exportacao e assistente sem poluir cards integrais.
- Faixa de conforto térmico nos gráficos de temperatura e sensação.
- Faixa de conforto do Aquário entre 25°C e 27°C.
- Heatmaps e visualizações climáticas avançadas para Sala e Quarto.
- Destaque temporal nos heatmaps: dia selecionado no calendário, hora atual no heatmap horário de hoje e dia/hora atual no mapa semanal quando a data selecionada é hoje.
- Ciclo solar do dia com amanhecer, nascer do sol, zênite, pôr do sol, anoitecer e duração do dia na aba Estação e no modo público.
- Histórico de nascer e pôr do sol na aba Estação.
- Tooltips dos gráficos comparativos e do histórico Nascer & Pôr do Sol ordenados pela posição visual das linhas no ponto consultado.
- Estação do ano atual no header e faixa visual na aba Estação.
- Fase da lua atual no header e fase lunar da data selecionada na aba Estação.
- Zoom dos gráficos.
- Tabelas colapsáveis com cabeçalho fixo, ordenação temporal, contador e CSV da visão atual.
- Tabelas com unidades nos valores, sem espaco antes da unidade, como `26.40°C`, `57.50%`, `8.66ppm`, `1.20NTU` e `930.60hPa`.
- Leituras do Aquário normalizadas antes da exibição: TDS dividido por 10 e Turbidez dividido por 1000.
- Indicador astronômico no cabeçalho, alinhado ao tamanho do relógio, com estado de dia/noite e tooltip/popover com horários solares.
- Chips do header para estação do ano, AQI, ciclo solar e fase da lua, com popovers mutuamente exclusivos; no mobile, eles ocupam a largura útil do header.
- Chat com Firebase AI Logic para perguntas sobre os dados carregados, incluindo ambiente, periodo, hora, faixa horaria, ciclo solar, comparacoes solares, AQI/IAQ/qualidade do ar, gases do MQ135 e consultas equivalentes aos heatmaps, com atalhos para resumo, media, maxima e alertas.
- Chat com IA exclusivo para usuários internos autorizados.
- Exportação da aba ativa em PDF ou JSON.

## Exportação

A exportação usa os dados já carregados na tela. Ela não reconsulta o Firebase.
Os módulos internos de relatório são carregados apenas ao exportar. Exportar JSON não carrega Chart.js, CSS do PDF, `html2canvas` ou `jsPDF`. Exportar PDF carrega CSS do relatório, Chart.js, `html2canvas` e `jsPDF` sob demanda.

O relatório cria uma fonte normalizada única filtrada pela data selecionada. Resumo, alertas, gráficos, tabelas e JSON usam esse mesmo recorte; os gráficos do PDF não reutilizam os gráficos visíveis da interface, que podem representar a janela móvel das últimas 24 horas. Valores ausentes permanecem `null`, formam lacunas e não entram nos cálculos de média, mínima ou máxima.

Na aba Estação, depois de consultar a localização, o PDF também inclui o card `Chuva externa` e recria o gráfico de precipitação das últimas 24h + previsão de 12h. Em todas as abas, o JSON inclui somente os campos climáticos previstos em `climaExterno`, com origem textual permitida. Latitude, longitude e precisão são excluídas inclusive em objetos aninhados; a exportação não solicita localização nem reconsulta APIs.

Essa fonte também inclui qualidade e cobertura por métrica. Uma única leitura válida mantém seu valor, mas não gera delta/tendência. pH fora da faixa, saltos/repetições e turbidez constante são sinalizados sem substituir ou apagar o valor original.

Durante a exportacao, uma regiao `aria-live` informa o progresso. Falhas e timeout de 45 segundos exibem mensagem acionavel e botao para tentar novamente. `npm run test:pdf-artifact` baixa e abre um PDF sintetico com o mesmo paginador para validar paginas, textos e blocos graficos.

PDF:

- Usa resumo executivo na primeira página, com metadados, cards principais e alertas do dia.
- Monta páginas A4 manualmente para evitar cortes.
- Junta temperatura e sensação térmica no mesmo gráfico quando a aba possui as duas métricas.
- Estação inclui cards contextuais de Estação do ano e Fase da lua com rótulos próprios de detalhe, 6 cards globais, gráficos comparativos e ciclo solar; não possui tabela.
- Sala não inclui ciclo solar no PDF e usa tabela MQ135 com CO, CO2, Acetona, Álcool, Amônia e Tolueno.
- Quarto não inclui ciclo solar no PDF e usa tabela ambiental.
- Aquário não inclui ciclo solar no PDF.
- Aquário usa cards, gráficos e tabela de Temperatura, pH, TDS e Turbidez.
- Usa tabela resumida com uma linha por horário e status geral.
- Para a data atual ainda sem eventos solares processados, pode informar `Ciclo solar ainda não processado para hoje.`.
- Mantém tema escuro com cards, bordas azuladas e destaques ciano.

JSON:

- Inclui metadados.
- Inclui resumo.
- Inclui `tabelaResumida` e `tabelaDetalhada`.
- Mantém `tabela` como compatibilidade da tabela detalhada antiga.
- Inclui dados brutos filtrados da aba ativa.

## Decisões Técnicas

- O projeto não usa framework frontend.
- Os módulos são scripts clássicos e expõem objetos em `window.*`.
- As abas seguem o padrão ARIA com foco móvel: setas circulam entre as abas, `Home` abre Estação e `End` abre Aquário.
- O zoom usa diálogo modal nomeado, carrega seu CSS antes de abrir, preserva a posição da página, contém o foco enquanto aberto e o restaura ao botão disparador ao fechar.
- O modo público registra seus gráficos dinâmicos no zoom e mantém `Escape`, contenção e restauração de foco mesmo sem inicializar o dashboard privado.
- Consultas públicas são transacionais: desabilitam controles, anunciam carregamento/escolha/erro, ignoram respostas antigas e limpam AQI/solar/gráficos obsoletos.
- A ordem dos scripts em `index.html` é parte do contrato da aplicação.
- Recursos pesados usam `scripts/runtime-loader.js`: Chart.js entra no primeiro gráfico com dados, a assistente entra no primeiro clique do chat e os módulos de relatório entram somente ao exportar.
- O Firebase é lido no cliente com listeners `onValue`.
- Firebase Auth é usado como portão de experiência: modo público sem login e modo interno para e-mails autorizados.
- O modo público não inicia listeners internos do Realtime Database e não inicializa a assistente IA.
- A ultima resposta publica pode permanecer em `sessionStorage` durante a sessao por tempo limitado; coordenadas precisas, precisao, CEP e termo de cidade nunca sao persistidos. A interface mostra idade e marca dados desatualizados.
- O App Check usa reCAPTCHA Enterprise, fica sob demanda para evitar custo de carregamento inicial e deve ser validado antes de ativar enforcement.
- O chat envia ao Gemini apenas resumo compacto de dados carregados, nunca o histórico inteiro.
- Os módulos `scripts/assistant/*` e Firebase AI Logic não entram no carregamento inicial; `scripts/chat.js` inicializa e abre a assistente real no primeiro clique.
- Atalhos do chat usam `data-chat-question` e reutilizam o mesmo fluxo de envio da pergunta digitada.
- O chat usa duas etapas: Gemini classifica a intenção em JSON; JavaScript calcula os dados; Gemini apenas redige a resposta final.
- [Vento nos dois modos](ROTEIRO_VENTO_MODO_PUBLICO.md) usa estimativas da Open-Meteo a 10 m. Na aba Estação, escolha **Usar localização** ou **Informar coordenadas**. Abra **Detalhes** em **Vento agora** para consultar as últimas 24 horas, a rosa dos ventos, o gráfico com 12 horas de previsão e as máximas diárias de vento e rajada em até 15 dias. Ao selecionar um dia anterior, o card consulta o vento de 00h a 23h no fuso da localização. **Hoje** atualiza o vento e restaura a previsão.
- Para vento, chuva e previsão externa, `assistant-weather.js` consulta novamente a Open-Meteo a cada pergunta. Reutiliza a localização autorizada da Estação ou solicita acesso por um botão no chat. Envia à IA as condições atuais e todas as variáveis horárias do dia consultado, com data, fuso, fonte, atualização e ausências; coordenadas ficam na sessão e não seguem para a IA. A consulta horária da assistente cobre 360 horas, preservando o padrão público de 13 pontos futuros. Atende um dia por vez, de hoje até os próximos 14 dias, com hora ou intervalo dentro do mesmo dia; máxima horária não é probabilidade conjunta diária.
- Perguntas sobre ciclo solar no chat reutilizam o parser solar central do app, evitando leitura duplicada dos campos solares.
- Perguntas de comparacao solar no chat calculam localmente duracao do dia, maior/menor duracao de luz no ano da data selecionada por padrao, no mes quando informado ou entre duas datas explicitas, alem de tendencia de nascer/por do sol e comparacao semanal.
- Perguntas sobre AQI/IAQ/qualidade do ar no chat reutilizam `ClimateAqi.calculate`; CO, CO2, Acetona, Álcool, Amônia e Tolueno são tratados como métricas da Sala/MQ135 quando nenhum ambiente é citado ou quando a aba/ambiente atual não possui essa medição.
- Perguntas equivalentes aos heatmaps no chat calculam localmente calendário mensal por dia, hora típica do período e mapa semanal por dia/hora antes da redação da IA.
- Heatmaps visuais de Sala/Quarto montam o DOM quando `Visualizações Climáticas` é expandido; a limpeza de dados vazios também alcança seções recolhidas já montadas.
- Estação do ano e fase da lua são calculadas localmente para contexto visual. A fase lunar é aproximada e não deve ser tratada como efeméride astronômica de alta precisão.
- Quando ambiente, data, periodo ou operação aparecem de forma informal, a classificação em JSON ajuda a entender erros de digitação e fala natural.
- Consultas de período usam limite de 30 dias; `últimos dias` usa 7 dias por padrão. O calendário mensal pode consultar o mês completo.
- O CSS foi dividido em arquivos por responsabilidade dentro de `styles/`.
- Os renderizadores por aba ficam separados em `scripts/views/`.
- Copias antigas estao isoladas em `legacy/scripts/` e nao participam do runtime nem do validador. Arquivos ativos seguem a organizacao por responsabilidade em `scripts/`.
- ESLint valida contratos basicos do JavaScript; Prettier esta disponivel por `npm run format`; `scripts/schemas/contracts.js` valida fronteiras Firebase, chat e relatorio.
- Os listeners Firebase continuam em paths completos. Como as chaves usam `DD-MM-AAAA`, paginacao cronologica segura exige migracao para timestamp ou `AAAA-MM-DD`; nao aplicar `orderByKey` por intervalo no formato atual.
- A documentação técnica fica centralizada em `docs/`.
- O validador local reduz risco de quebrar ids, imports e caminhos ao reorganizar arquivos.

## Pontos de Atenção

- Não altere ids do HTML sem atualizar `scripts/config.js`.
- Não altere caminhos Firebase sem revisar `scripts/config.js` e os dados reais.
- Não altere nomes de campos dos sensores sem revisar `fields` em `scripts/config.js`.
- Não altere campos solares sem revisar `scripts/charts/solar.js`.
- Não mude a ordem dos scripts sem revisar dependências globais.
- Ao criar ou refatorar código interno, use nomes em PT-BR para métodos, funções e variáveis. Preserve nomes externos obrigatórios: campos Firebase, ids/classes DOM, contratos `window.*`, payloads já consumidos e opções exigidas por bibliotecas.
- O projeto não tem backend local próprio; autenticação é Firebase Auth e clima público vem de APIs externas.

## Documentação Técnica

Arquivos de apoio para manutenção:

- `docs/AI_QUICK_CONTEXT.md`: resumo rápido para retomada de contexto.
- `docs/DEPENDENCY_MAP.md`: mapa de dependências e impacto.
- `docs/ARCHITECTURE_AI.md`: arquitetura detalhada.
- `docs/BUSINESS_RULES.md`: regras funcionais, decisões e dívida técnica.
- `docs/AI_SYSTEM_PROMPT.md`: guia de comportamento para manutenção assistida por IA.

## Revisão funcional de 24/11/2026


O mapa anual de Sala e Quarto termina na data selecionada e inclui exatamente 365 datas civis, desde fim − 364 dias, inclusive 29/02 quando aplicável. Cada célula usa a média de todas as temperaturas válidas do dia, sem arredondamento intermediário, e informa a quantidade de horas distintas cobertas entre 0 e 23 (até 24 horários). Ausência permanece sem média. Usa a raiz já recebida do Firebase, sem 365 consultas adicionais, e monta a grade ao expandir Visualizações Climáticas. Reutiliza resumos por objeto de dia via `WeakMap`; snapshots novos invalidam pela identidade dos objetos. Mouse, toque e foco atualizam o detalhe; uma célula participa do Tab, setas verticais movem um dia e horizontais sete. A grade tem rolagem horizontal própria e começa no período mais recente. Não integra Aquário, página pública, PDF, JSON ou cálculos da assistente.

Calendário mensal e mapa anual compartilham `coresMediaDiaria` e `corMediaDiaria`: dez cores fixas. Faixas em °C: <15; 15 a <17,5; 17,5 a <20; 20 a <22,5; 22,5 a <25; 25 a <27,5; 27,5 a <30; 30 a <32,5; 32,5 a 35 (inclusive); >35. Dados ausentes têm cor própria. Os mapas horário e semanal usam escala relativa min/max dos valores exibidos, interpolada entre azul, verde e rosa; não compartilham os limites fixos de temperatura dos mapas diário e anual. O texto das células preenchidas usa `#000000`, preservando a paleta e contraste mínimo de 4,5:1.

- Exportação JSON: `montarClimaExternoExportavel` seleciona campos climáticos e origem textual (`tipo`, `rotulo`); a serialização exclui `latitude`, `longitude` e `precisao` em qualquer nível, em todas as abas. Não solicita localização nem consulta APIs ao exportar.
- Sessão: a transição de autenticação para o público fecha zoom e assistente sem focar controles privados, restaura os estados `inert` e a rolagem, limpa conversa/memória, cache externo privado, gráficos e `latestData`, e cancela listeners. Gerações de sessão invalidam conclusões tardias de carregamento, respostas, localização e exportação. Novo login reutiliza eventos e dependências com sucesso, sem duplicá-los.
- Snapshot Firebase `null`: limpa cards, gráficos, tabelas e mapas de Sala/Quarto/Aquário, inclusive apresentações inativas já montadas; nova abertura/data continua vazia até receber dados. Erro de conexão preserva as últimas medições com aviso de possível desatualização.
- Chuva: probabilidade e volume ausentes permanecem `null` de forma independente. Só zeros efetivamente informados indicam zero; previsão sem métricas é indisponível. Lacunas ou cobertura incompleta produzem ressalva e acumulado parcial; ventilação não interpreta ausência como condição externa favorável. Cards e relatório formatam valores ausentes como `--`.
- CEP: coordenadas fornecidas pela origem são reutilizadas; o fallback só aceita cidade, estado normalizado (sigla/nome) e país BR correspondentes. Sem correspondência segura, retorna erro acionável.
- Tempo público: Forecast e AQI pedem `timeformat=unixtime`, preservam `fusoHorario`, instantes ISO UTC, `dataLocal` e `ciclosSolares` por data local. Horários exibidos e dia/noite usam o fuso IANA do local consultado, inclusive ao atravessar meia-noite. O privado mantém a referência temporal existente dos sensores. Amanhecer/anoitecer públicos continuam aproximações de uma hora antes/depois de nascer/pôr do sol.
- Recursos: promessas rejeitadas e elementos de script/CSS com falha saem do cache; fachadas de gráfico, assistente e relatório liberam nova tentativa. Chamadas simultâneas são deduplicadas e sucessos são reutilizados.

Execute `npm test` para validação estrutural, lint e todos os `test:*` de `package.json`. `npm run test:audit-fixes` cobre as regressões desta revisão; `npm run test:mapa-anual` verifica o mapa e a paridade mensal/anual. Os testes de navegador usam Chrome/Edge e alguns exigem CDNs. Resultados e limites estão no [plano de correções](PLANO_CORRECOES_AUDITORIA_2026-11-24.md).
