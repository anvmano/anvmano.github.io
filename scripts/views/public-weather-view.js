'use strict';

(function () {
    const CORES_AQI = [
        { min: 0, max: 50, texto: "Boa", classe: "good" },
        { min: 51, max: 100, texto: "Moderado", classe: "moderate" },
        { min: 101, max: 150, texto: "Sensível", classe: "sensitive" },
        { min: 151, max: 200, texto: "Insalubre", classe: "unhealthy" },
        { min: 201, max: 300, texto: "Muito insalubre", classe: "very-unhealthy" },
        { min: 301, max: 500, texto: "Perigoso", classe: "hazardous" },
    ];

    const graficos = {};
    const HORAS_PREVISAO_GRAFICOS = 12;
    const GRUPO_PREVISAO_QUINZE_DIAS = "publico-15-dias";
    const marcadorAgoraPlugin = {
        id: "marcadorAgoraPublico",
        afterDraw(grafico) {
            const marcador = grafico.$marcadorAgora;
            const escalaX = grafico.scales?.x;
            const areaDesenho = grafico.chartArea;
            if (!marcador || !escalaX || !areaDesenho || marcador.indice < 0) return;

            const x = escalaX.getPixelForValue(marcador.indice);
            if (!Number.isFinite(x) || x < areaDesenho.left || x > areaDesenho.right) return;

            const contexto = grafico.ctx;
            contexto.save();
            contexto.strokeStyle = "rgba(148, 163, 184, 0.65)";
            contexto.lineWidth = 1;
            contexto.setLineDash([4, 4]);
            contexto.beginPath();
            contexto.moveTo(x, areaDesenho.top);
            contexto.lineTo(x, areaDesenho.bottom);
            contexto.stroke();

            contexto.setLineDash([]);
            contexto.font = "600 10px sans-serif";
            contexto.textAlign = "center";
            contexto.textBaseline = "top";
            const larguraTexto = contexto.measureText("Agora").width;
            const centroSeguro = Math.min(Math.max(x, areaDesenho.left + larguraTexto / 2 + 7), areaDesenho.right - larguraTexto / 2 - 7);
            contexto.fillStyle = "rgba(15, 23, 42, 0.88)";
            contexto.fillRect(centroSeguro - larguraTexto / 2 - 5, areaDesenho.top + 4, larguraTexto + 10, 17);
            contexto.fillStyle = "#cbd5e1";
            contexto.fillText("Agora", centroSeguro, areaDesenho.top + 7);
            contexto.restore();
        },
    };
    const previsaoEstendidaPlugin = {
        id: "previsaoEstendidaPublica",
        beforeDraw(grafico) {
            const escalaX = grafico.scales?.x;
            const area = grafico.chartArea;
            if (!escalaX || !area || (grafico.data?.labels?.length || 0) < 8) return;

            const anterior = escalaX.getPixelForValue(6);
            const seguinte = escalaX.getPixelForValue(7);
            const inicio = (anterior + seguinte) / 2;
            const contexto = grafico.ctx;
            contexto.save();
            contexto.fillStyle = "rgba(148, 163, 184, 0.045)";
            contexto.fillRect(inicio, area.top, area.right - inicio, area.bottom - area.top);
            contexto.strokeStyle = "rgba(148, 163, 184, 0.38)";
            contexto.setLineDash([4, 4]);
            contexto.beginPath();
            contexto.moveTo(inicio, area.top);
            contexto.lineTo(inicio, area.bottom);
            contexto.stroke();
            contexto.restore();
        },
    };
    let elementos = {};
    let retornos = {};
    let sequenciaBusca = 0;
    let consultaRestaurada = false;
    let ultimaConsultaExibida = null;
    let modoBusca = "cep";
    let fusoHorarioConsulta;
    const valoresBusca = { cep: "", cidade: "", coordenada: "" };
    const modosBusca = {
        cep: { botao: "btnModoCep", rotulo: "CEP", exemplo: "00000-000", teclado: "numeric", completar: "postal-code", limite: 9 },
        cidade: { botao: "btnModoCidade", rotulo: "Cidade", exemplo: "Ex.: Campinas, SP", teclado: "search", completar: "address-level2", limite: 80 },
        coordenada: { botao: "btnModoCoordenada", rotulo: "Latitude e longitude", exemplo: "Ex.: -23.5505, -46.6333", teclado: "text", completar: "off", limite: 100 },
    };

    function configurarModulo({ onLogin: aoEntrar, onLogout: aoSair, getUsuario: obterUsuario, isOwner: ehProprietario } = {}) {
        elementos = obterElementos();
        retornos = { onLogin: aoEntrar, onLogout: aoSair };
        if (!elementos.publicApp) return;

        elementos.btnEntrar?.addEventListener("click", () => aoEntrar?.());
        elementos.btnSair?.addEventListener("click", () => aoSair?.());
        elementos.formBusca?.addEventListener("submit", async evento => {
            evento.preventDefault();
            await buscarPorEntrada();
        });
        elementos.btnLocalizacao?.addEventListener("click", buscarPorLocalizacao);
        for (const [modo, { botao }] of Object.entries(modosBusca)) {
            elementos[botao]?.addEventListener("click", () => alterarModoBusca(modo));
        }
        elementos.entradaBusca?.addEventListener("input", evento => {
            if (modoBusca === "cep") aplicarMascaraCep(evento.currentTarget);
            limparErroBusca();
            ocultarOpcoesCidades();
        });
        alterarModoBusca("cep", { focar: false });

        atualizarUsuario(obterUsuario?.(), ehProprietario?.());
        renderizarEstadoInicial();
    }

    function atualizarUsuario(usuario, usuarioInterno) {
        if (!elementos.publicUserStatus) return;

        if (!usuario) {
            elementos.publicUserStatus.innerHTML = `
                <button type="button" id="publicLoginButton">Entrar com Google</button>
            `;
            elementos.btnEntrar = document.getElementById("publicLoginButton");
            elementos.btnEntrar?.addEventListener("click", () => retornos.onLogin?.());
            return;
        }

        elementos.publicUserStatus.innerHTML = `
            <span>${usuarioInterno ? "Acesso interno" : "Modo público"} · ${usuario.email || "usuário Google"}</span>
            <button type="button" id="publicLogoutButton">Sair</button>
        `;
        elementos.btnSair = document.getElementById("publicLogoutButton");
        elementos.btnSair?.addEventListener("click", () => retornos.onLogout?.());
    }

    function mostrar() {
        const focoPrivado = elementos.privateApp?.contains(document.activeElement)
            || elementos.chat?.contains(document.activeElement);
        elementos.publicApp?.removeAttribute("hidden");
        elementos.privateApp?.setAttribute("hidden", "");
        elementos.chat?.setAttribute("hidden", "");
        elementos.chat?.classList.add("is-disabled");
        if (focoPrivado) elementos.entradaBusca?.focus({ preventScroll: true });
        window.ClimateAqi?.updateExternal?.(null);
        publicarEventosSolares(null);
        window.VentoView?.mostrarChipAtual(ultimaConsultaExibida?.climaAtual);
        if (!consultaRestaurada) {
            consultaRestaurada = true;
            restaurarUltimaConsulta().catch(erro => {
                window.ClimateDiagnostics?.depurar("Não foi possível restaurar a última consulta pública.", erro);
            });
        }
    }

    function ocultar() {
        window.ClimateUI?.closeHeaderChip();
        window.VentoView?.mostrarChipAtual(null);
        elementos.publicApp?.setAttribute("hidden", "");
        elementos.privateApp?.removeAttribute("hidden");
        elementos.chat?.removeAttribute("hidden");
        elementos.chat?.classList.remove("is-disabled");
    }

    async function buscarPorEntrada() {
        if (modoBusca === "cidade") {
            await pesquisarPorCidade();
            return;
        }

        const valor = elementos.entradaBusca?.value;
        if (modoBusca === "coordenada") {
            const ponto = window.BrowserLocationService.interpretarCoordenadas(valor);
            if (!ponto) {
                marcarErroBusca("Informe latitude e longitude válidas, em graus decimais ou em graus, minutos e segundos.");
                return;
            }
            await executarBusca(() => consultarPonto(ponto, "coordenadas", "Ponto informado por coordenadas"));
            return;
        }
        await executarBusca(() => window.ExternalWeatherService.buscarPorCep(valor), { marcarEntradaEmErro: true });
    }

    async function pesquisarPorCidade() {
        const idBusca = ++sequenciaBusca;
        const termo = elementos.entradaBusca?.value;
        definirEstadoBusca(true);
        limparErroBusca();
        ocultarOpcoesCidades();
        renderizarMensagem("Procurando cidades...", "loading");

        try {
            const cidades = await window.ExternalWeatherService.pesquisarCidades(termo);
            if (idBusca !== sequenciaBusca) return;

            if (cidades.length === 1) {
                const dados = await window.ExternalWeatherService.buscarPorCidade(cidades[0]);
                await concluirBusca(dados, idBusca);
                return;
            }

            renderizarMensagem("Escolha a cidade correta para continuar.", "empty");
            renderizarOpcoesCidades(cidades);
            anunciarEstado(`${cidades.length} cidades encontradas. Escolha uma opção.`, "status");
        } catch (erro) {
            if (idBusca !== sequenciaBusca) return;
            tratarErroBusca(erro, { marcarEntradaEmErro: true });
        } finally {
            if (idBusca === sequenciaBusca) definirEstadoBusca(false);
        }
    }

    async function selecionarCidade(cidade) {
        valoresBusca.cidade = cidade.nome || cidade.rotulo || "";
        if (elementos.entradaBusca) elementos.entradaBusca.value = valoresBusca.cidade;
        await executarBusca(() => window.ExternalWeatherService.buscarPorCidade(cidade), { marcarEntradaEmErro: true });
    }

    async function buscarPorLocalizacao() {
        await executarBusca(async () => {
            const localizacao = await window.BrowserLocationService.obterLocalizacaoAtual();
            return consultarPonto(localizacao, "localizacao", "Localização atual");
        });
    }

    function consultarPonto({ latitude, longitude, precisao }, tipo, rotulo) {
        return window.ExternalWeatherService.buscarPorCoordenadas({ latitude, longitude, origem: { tipo, rotulo, precisao } });
    }

    async function executarBusca(busca, { marcarEntradaEmErro = false } = {}) {
        const idBusca = ++sequenciaBusca;
        definirEstadoBusca(true);
        limparErroBusca();
        ocultarOpcoesCidades();
        renderizarMensagem("Consultando clima da localização...", "loading");
        try {
            const dados = await busca();
            await concluirBusca(dados, idBusca);
        } catch (erro) {
            if (idBusca !== sequenciaBusca) return;
            tratarErroBusca(erro, { marcarEntradaEmErro });
        } finally {
            if (idBusca === sequenciaBusca) definirEstadoBusca(false);
        }
    }

    async function concluirBusca(dados, idBusca) {
        if (idBusca !== sequenciaBusca) return false;
        const renderizada = await renderizarDados(dados, idBusca);
        if (!renderizada) return false;
        preservarUltimaConsulta(dados);
        anunciarEstado(`Dados climáticos carregados para ${dados.origem?.rotulo || "a localização"}.`, "status");
        return true;
    }

    function tratarErroBusca(erro, { marcarEntradaEmErro = false } = {}) {
        if (erro?.esperado) {
            window.ClimateDiagnostics?.depurar("Validação da consulta pública.", erro);
        } else {
            window.ClimateDiagnostics?.erro("Falha técnica na consulta pública.", erro);
        }
        const mensagem = erro.codigo === "localizacao_imprecisa"
            ? "A localização ficou imprecisa. Selecione Coordenada para informar o ponto exato."
            : erro.message || "Não foi possível carregar os dados públicos.";
        if (marcarEntradaEmErro) marcarErroBusca(mensagem);
        renderizarMensagem(mensagem, "error");
    }

    function renderizarEstadoInicial() {
        renderizarMensagem("Consulte o clima por CEP, cidade, coordenada ou pela localização do navegador.", "empty");
        renderizarContextoAstronomico(null);
    }

    function renderizarMensagem(mensagem, tipo = "empty") {
        if (!elementos.publicResults) return;
        elementos.publicApp?.classList.remove("has-results");
        if (ultimaConsultaExibida) {
            let aviso = elementos.publicResults.querySelector(".public-query-feedback");
            if (!aviso) {
                aviso = document.createElement("p");
                elementos.publicResults.prepend(aviso);
            }
            aviso.className = `public-query-feedback state-message state-message--${tipo}`;
            aviso.textContent = `${mensagem} Exibindo a consulta anterior: ${ultimaConsultaExibida.local}, atualizada em ${ultimaConsultaExibida.data}.`;
            anunciarEstado(aviso.textContent, tipo === "error" ? "alert" : "status");
            return;
        }
        limparContextoConsultaPublica();
        // A live region oculta anuncia o estado; a mensagem visível evita duplicar role=alert.
        elementos.publicResults.innerHTML = `<p class="state-message state-message--${tipo}">${mensagem}</p>`;
        anunciarEstado(mensagem, tipo === "error" ? "alert" : "status");
    }

    async function renderizarDados(dados, idBusca = sequenciaBusca) {
        const [, cicloLocal] = await Promise.all([
            window.ClimateAssets.carregarChart(),
            window.ClimateSolar.calcularCicloLocal(dados.origem, undefined, dados.fusoHorario),
        ]);
        if (idBusca !== sequenciaBusca) return false;
        if (cicloLocal) {
            dados.ciclosSolares = { ...dados.ciclosSolares, [cicloLocal.dia]: cicloLocal.eventos };
            if (cicloLocal.dia === dados.dataLocal) dados.cicloSolar = cicloLocal.eventos;
        }
        fusoHorarioConsulta = dados.fusoHorario;
        window.ClimateCharts.registerComfortBand();
        const insights = analisarDadosPublicos(dados);
        const atualidade = calcularAtualidade(dados.atualizadoEm);
        const buscaAproximada = ["cep", "cidade"].includes(dados.origem.tipo);
        limparGraficos();

        elementos.publicResults.innerHTML = `
            <div class="public-location ${atualidade.desatualizado ? "is-stale" : ""}">
                <div>
                    <span>${escaparHtml(dados.origem.rotulo)}</span>
                    <strong>Atualizado ${formatarDataHora(dados.atualizadoEm)} · ${atualidade.rotulo}</strong>
                    ${buscaAproximada ? "<span>Local aproximado. Selecione Coordenada para consultar um ponto exato.</span>" : ""}
                </div>
                <button class="public-change-location" type="button">Alterar local</button>
            </div>
            <div class="stats-grid public-stats-grid">
                ${card("Temperatura", dados.climaAtual.temperatura, "°C")}
                ${card("Sensação", dados.climaAtual.sensacaoTermica, "°C")}
                ${card("Umidade", dados.climaAtual.umidade, "%")}
                ${card("Pressão", dados.climaAtual.pressao, "hPa")}
                ${cardAqi(dados.aqi.valor)}
            </div>
            <div class="station-context-row">
                <section class="season-timeline public-season" id="publicSeasonTimeline"></section>
                <section class="moon-summary public-moon" id="publicMoonSummary"></section>
            </div>
            ${montarSecaoInsightsPublicos(insights, dados.climaAtual)}
            <div id="publicWind"></div>
            <div class="charts-grid public-metric-charts" tabindex="0" aria-label="Gráficos climáticos; deslize horizontalmente para alternar no celular">
                ${cardCanvas("publicChartTemperature", "Temperatura", "Temperatura externa")}
                ${cardCanvas("publicChartFeelsLike", "Sensação Térmica", "Sensação térmica externa")}
                ${cardCanvas("publicChartHumidity", "Umidade", "Umidade externa")}
                ${cardCanvas("publicChartPressure", "Pressão", "Pressão externa")}
                ${cardCanvas("publicChartRainPrecipitation", "Precipitação · 24h anteriores + próximas 12h", "Estimativa e previsão de precipitação")}
                ${cardCanvas("publicChartRainProbability", "Chance de chuva · 24h anteriores + próximas 12h", "Probabilidade de chuva")}
            </div>
            ${montarSecaoPrevisaoQuinzeDias(dados.previsaoQuinzeDias)}
            <div class="chart-card chart-card--wide" id="public-solar-container">
                <span class="chart-label">Ciclo Solar do Dia</span>
                <span class="chart-card__meta-chip" id="publicSolarDuration" hidden></span>
                <div class="solar-day-chart">
                    <canvas aria-label="Ciclo solar público" class="plot plot--solar-day" id="publicChartSolar" role="img"></canvas>
                </div>
                <div class="solar-day-strip" hidden></div>
                <div id="publicSolarMap" class="solar-map-slot"></div>
            </div>
        `;

        elementos.publicApp?.classList.add("has-results");
        elementos.publicResults.querySelector(".public-change-location")?.addEventListener("click", () => {
            elementos.publicApp?.classList.remove("has-results");
            document.querySelector(".public-hero")?.scrollIntoView({ behavior: "smooth", block: "start" });
            window.setTimeout(() => elementos.entradaBusca?.focus(), 320);
        });

        renderizarContextoAstronomico(dados);
        window.ClimateAqi?.updateExternal?.({
            valor: dados.aqi.valor,
            origem: dados.origem.rotulo,
            atualizadoEm: dados.atualizadoEm,
        });
        publicarEventosSolares(dados);
        const janelaGraficos = montarJanelaObservadaEPrevista(dados.seriesHorarias, dados.atualizadoEm);
        window.VentoView?.renderizar(document.getElementById("publicWind"), dados, graficos, "publico", janelaGraficos);
        renderizarGraficoLinha("publicChartTemperature", janelaGraficos, "temperatura", "Temperatura", "°C", window.AppConfig.colors.blue);
        renderizarGraficoLinha("publicChartFeelsLike", janelaGraficos, "sensacaoTermica", "Sensação térmica", "°C", window.AppConfig.colors.green);
        renderizarGraficoLinha("publicChartHumidity", janelaGraficos, "umidade", "Umidade", "%", window.AppConfig.colors.purple);
        renderizarGraficoLinha("publicChartPressure", janelaGraficos, "pressao", "Pressão", "hPa", window.AppConfig.colors.amber);
        renderizarGraficoChuva(dados);
        renderizarPrevisaoQuinzeDias(dados.previsaoQuinzeDias);
        renderizarGraficoSolar(cicloLocal?.eventos || dados.cicloSolar, cicloLocal?.dia || dados.dataLocal, dados.fusoHorario);
        window.SolarMap?.atualizar(document.getElementById("publicSolarMap"), dados.origem, dados.fusoHorario, cicloLocal);
        window.ClimateZoom?.registrarCards?.(elementos.publicResults, {
            chartInstances: graficos,
            getZoomOptions: obterOpcoesZoomPublico,
        });
        ultimaConsultaExibida = { climaAtual: dados.climaAtual, local: dados.origem.rotulo, data: formatarDataHora(dados.atualizadoEm) };
        return true;
    }

    function analisarDadosPublicos(dados) {
        const chuva = window.ClimateInsightsAmbientais.resumirChuva(
            dados.previsaoCurtoPrazo,
            dados.atualizadoEm,
            6, dados.fusoHorario
        );
        const indiceUv = window.ClimateInsightsAmbientais.analisarIndiceUv(
            dados.climaAtual.indiceUv,
            dados.previsaoDiaria.indiceUvMaximo
        );
        const riscoMofo = window.ClimateInsightsAmbientais.avaliarRiscoMofo({
            temperatura: dados.climaAtual.temperatura,
            umidade: dados.climaAtual.umidade,
            pontoOrvalho: dados.climaAtual.pontoOrvalho,
        });
        const ventilacao = window.ClimateInsightsAmbientais.recomendarVentilacaoExterna({
            climaAtual: dados.climaAtual,
            aqi: dados.aqi,
            chuva,
        });

        return { chuva, indiceUv, riscoMofo, ventilacao };
    }

    function montarSecaoInsightsPublicos({ chuva, indiceUv, riscoMofo, ventilacao }, climaAtual) {
        const pontoOrvalho = riscoMofo.pontoOrvalho;
        const valorOrvalho = Number.isFinite(pontoOrvalho) ? `${pontoOrvalho.toFixed(1)}°C` : "--";
        const chuvaAtual = window.ClimateChuva.analisarAgora(climaAtual);
        const valorChuva = chuvaAtual.disponivel ? chuvaAtual.rotulo : "--";
        const valorUv = Number.isFinite(indiceUv.valor) ? indiceUv.valor.toFixed(1) : "--";

        return `
            <section class="environment-insights" aria-label="Condições e recomendações da localização">
                <div class="environment-insights__grid" tabindex="0" aria-label="Recomendações ambientais; deslize horizontalmente para ver todas no celular">
                    ${montarCardInsight({
                        titulo: "Ventilação",
                        valor: ventilacao.rotulo,
                        status: "Agora",
                        classe: ventilacao.classe,
                        descricao: ventilacao.descricao,
                        detalhe: "Baseado em clima, chuva e AQI externos",
                    })}
                    ${montarCardInsight({
                        titulo: "Chuva · próximas 6h",
                        valor: valorChuva,
                        status: chuva.rotulo,
                        classe: chuva.classe,
                        descricao: chuva.descricao,
                        detalhe: chuva.classe === "indisponivel" ? "Sem previsão horária" : window.ClimateInsightsAmbientais.formatarDetalhesChuva(chuva),
                    })}
                    ${montarCardInsight({
                        titulo: "Índice UV",
                        valor: valorUv,
                        status: indiceUv.rotulo,
                        classe: indiceUv.classe,
                        descricao: indiceUv.descricao,
                        detalhe: Number.isFinite(indiceUv.maximo) ? `Máxima do dia: ${indiceUv.maximo.toFixed(1)}` : "Valor atual",
                    })}
                    ${montarCardInsight({
                        titulo: "Ponto de orvalho",
                        valor: valorOrvalho,
                        status: riscoMofo.rotulo,
                        classe: riscoMofo.classe,
                        descricao: riscoMofo.descricao,
                        detalhe: "Risco estimado de condensação e mofo",
                    })}
                </div>
            </section>
        `;
    }

    function montarCardInsight({ titulo, valor, status: estado, classe, descricao, detalhe }) {
        return `
            <article class="environment-insight environment-insight--${classe}">
                <div class="environment-insight__header">
                    <span>${titulo}</span>
                    <small>${estado}</small>
                </div>
                <strong>${valor}</strong>
                <p>${descricao}</p>
                <span class="environment-insight__detail">${detalhe}</span>
            </article>
        `;
    }

    function renderizarContextoAstronomico(dados) {
        const dataAtual = dataFirebasePublica(dados);
        const estadoEstacao = window.ClimateSeason?.getState?.();
        const estadoLua = window.ClimateMoon?.getState?.(dataAtual);

        const estacao = document.getElementById("publicSeasonTimeline");
        if (estacao && estadoEstacao) {
            estacao.innerHTML = `
                <div class="season-timeline__track" aria-label="Progresso anual das estações">
                    ${estadoEstacao.estacoes.map(item => `
                        <span class="season-timeline__segment season-timeline__segment--${item.chave}">
                            <i>${item.nome}</i>
                        </span>
                    `).join("")}
                    <span class="season-timeline__marker" style="left: ${estadoEstacao.progressoAno}%"></span>
                </div>
            `;
        }

        const lua = document.getElementById("publicMoonSummary");
        if (lua && estadoLua) {
            lua.innerHTML = `
                <div class="moon-summary__scene moon-summary__scene--${estadoLua.fase.chave}" style="--moon-shadow: ${estadoLua.sombra}%">
                    <span class="moon-summary__orb" aria-hidden="true"></span>
                </div>
                <div class="moon-summary__content">
                    <span>${estadoLua.fase.nome}</span>
                    <strong>${estadoLua.iluminacao}% iluminada</strong>
                </div>
                <dl class="moon-summary__details">
                    <div><dt>Idade</dt><dd>${estadoLua.idade.toFixed(1)} dias</dd></div>
                    <div><dt>Próxima cheia</dt><dd>${formatarDataCompleta(estadoLua.proximaCheia)}</dd></div>
                    <div><dt>Próxima nova</dt><dd>${formatarDataCompleta(estadoLua.proximaNova)}</dd></div>
                </dl>
            `;
        }
    }

    function montarSecaoPrevisaoQuinzeDias(previsao) {
        if (!Array.isArray(previsao) || !previsao.length) return "";
        return `
            <section class="public-forecast" aria-labelledby="publicForecastTitle">
                <div class="public-forecast__header">
                    <div>
                        <h2 id="publicForecastTitle">Previsão para os próximos 15 dias</h2>
                        <span>A incerteza aumenta a partir do 8º dia.</span>
                    </div>
                    <div class="forecast-nav">
                        <button type="button" id="forecastAnterior" aria-label="Dia anterior" aria-controls="publicForecastMap">‹</button>
                        <button type="button" id="forecastProximo" aria-label="Próximo dia" aria-controls="publicForecastMap">›</button>
                    </div>
                </div>
                <div class="public-forecast-map" id="publicForecastMap" role="group" aria-label="Resumo diário de temperaturas máxima e mínima, probabilidade de chuva, rajadas máximas e índice UV"></div>
                <p id="publicWindDay" class="wind-day" aria-live="polite" aria-atomic="true"></p>
                <div class="charts-grid public-forecast-charts" tabindex="0" aria-label="Gráficos da previsão de 15 dias; deslize horizontalmente para alternar no celular">
                    ${cardCanvas("publicChartForecastTemperature", "Temperatura mínima e máxima", "Temperaturas mínima e máxima previstas para 15 dias")}
                    ${cardCanvas("publicChartForecastRain", "Chuva", "Probabilidade e volume de chuva previstos para 15 dias")}
                    ${cardCanvas("publicChartForecastUv", "Índice UV", "Índice UV máximo previsto para 15 dias")}
                </div>
            </section>
        `;
    }

    function renderizarPrevisaoQuinzeDias(previsao) {
        if (!Array.isArray(previsao) || !previsao.length) return;
        const dias = previsao.slice(0, 15);
        renderizarMapaPrevisaoQuinzeDias(dias);
        renderizarGraficoTemperaturaQuinzeDias(dias);
        renderizarGraficoChuvaQuinzeDias(dias);
        renderizarGraficoUvQuinzeDias(dias);
        configurarInteracaoMapaPrevisao(dias);
    }

    function renderizarMapaPrevisaoQuinzeDias(dias) {
        const mapa = document.getElementById("publicForecastMap");
        if (!mapa) return;

        mapa.innerHTML = `
            <div class="public-forecast-map__labels" aria-hidden="true">
                <span>Dia</span><span>Máx. °C</span><span>Mín. °C</span><span>Chuva</span>
                <span>Rajadas<small>km/h</small></span><span>UV</span>
            </div>
            <div class="public-forecast-map__days">
                ${dias.map((dia, indice) => {
                    const maxima = numeroValido(dia.temperaturaMaxima);
                    const minima = numeroValido(dia.temperaturaMinima);
                    const rajada = numeroValido(dia.rajadaVentoMaxima);
                    const chuva = numeroValido(dia.probabilidadeChuva);
                    const uv = numeroValido(dia.indiceUv);
                    const rotulo = [
                        formatarDataCurta(dia.data),
                        `máxima ${formatarValor(maxima, "°C", 1)}`,
                        `mínima ${formatarValor(minima, "°C", 1)}`,
                        `chuva ${formatarValor(chuva, "%", 0)}`,
                        rajada === null ? "rajadas indisponíveis" : `rajadas de até ${formatarValor(rajada, " km/h", 0)}`,
                        `UV ${formatarValor(uv, "", 1)}`,
                    ].join(", ");
                    return `
                        <button class="public-forecast-day${indice >= 7 ? " public-forecast-day--extended" : ""}" type="button" data-forecast-index="${indice}" aria-label="${rotulo}">
                            <strong><small>${diaSemana(dia.data)}</small>${formatarDataCurta(dia.data)}</strong>
                            <span class="public-forecast-day__temperature" style="--nivel: ${normalizarNivel(maxima, 18, 40)}">${formatarValor(maxima, "°", 0)}</span>
                            <span class="public-forecast-day__minimum" style="--nivel: ${normalizarNivel(minima, 0, 25)}">${formatarValor(minima, "°", 0)}</span>
                            <span class="public-forecast-day__rain" style="--nivel: ${normalizarNivel(chuva, 0, 100)}">${formatarValor(chuva, "%", 0)}</span>
                            <span class="public-forecast-day__gust" style="--nivel: ${normalizarNivel(rajada, 0, 80)}">${formatarValor(rajada, "", 0)}</span>
                            <span class="public-forecast-day__uv" style="--nivel: ${normalizarNivel(uv, 0, 11)}">${formatarValor(uv, "", 1)}</span>
                        </button>
                    `;
                }).join("")}
            </div>
        `;
    }

    function renderizarGraficoTemperaturaQuinzeDias(dias) {
        const canvas = document.getElementById("publicChartForecastTemperature");
        if (!canvas) return;
        destruirGrafico("publicChartForecastTemperature");
        const cores = window.AppConfig.colors;
        const grafico = new Chart(canvas.getContext("2d"), {
            type: "line",
            data: {
                labels: dias.map(dia => formatarDataCurta(dia.data)),
                datasets: [
                    {
                        label: "Máxima",
                        data: dias.map(dia => dia.temperaturaMaxima),
                        borderColor: cores.amber,
                        backgroundColor: corComTransparencia(cores.amber, 0.08),
                        tension: 0.3,
                        pointRadius: 3,
                        pointHitRadius: 18,
                        spanGaps: false,
                    },
                    {
                        label: "Mínima",
                        data: dias.map(dia => dia.temperaturaMinima),
                        borderColor: cores.blue,
                        backgroundColor: corComTransparencia(cores.blue, 0.1),
                        fill: "-1",
                        tension: 0.3,
                        pointRadius: 3,
                        pointHitRadius: 18,
                        spanGaps: false,
                    },
                ],
            },
            options: criarOpcoesPrevisaoQuinzeDias({ unidade: "°C", casasDecimais: 1 }),
            plugins: [previsaoEstendidaPlugin],
        });
        registrarGraficoQuinzeDias("publicChartForecastTemperature", grafico, dias);
    }

    function renderizarGraficoChuvaQuinzeDias(dias) {
        const canvas = document.getElementById("publicChartForecastRain");
        if (!canvas) return;
        destruirGrafico("publicChartForecastRain");
        const cores = window.AppConfig.colors;
        const grafico = new Chart(canvas.getContext("2d"), {
            type: "bar",
            data: {
                labels: dias.map(dia => formatarDataCurta(dia.data)),
                datasets: [
                    {
                        label: "Volume",
                        data: dias.map(dia => dia.precipitacao),
                        yAxisID: "yMilimetros",
                        backgroundColor: corComTransparencia(cores.blue, 0.56),
                        borderColor: cores.blue,
                        borderWidth: 1,
                        borderRadius: 3,
                        order: 2,
                    },
                    {
                        type: "line",
                        label: "Probabilidade",
                        data: dias.map(dia => dia.probabilidadeChuva),
                        yAxisID: "yProbabilidade",
                        borderColor: cores.purple,
                        backgroundColor: "transparent",
                        tension: 0.3,
                        pointRadius: 3,
                        pointHitRadius: 18,
                        order: 1,
                    },
                ],
            },
            options: criarOpcoesChuvaQuinzeDias(),
            plugins: [previsaoEstendidaPlugin],
        });
        registrarGraficoQuinzeDias("publicChartForecastRain", grafico, dias);
    }

    function renderizarGraficoUvQuinzeDias(dias) {
        const canvas = document.getElementById("publicChartForecastUv");
        if (!canvas) return;
        destruirGrafico("publicChartForecastUv");
        const cores = window.AppConfig.colors;
        const grafico = new Chart(canvas.getContext("2d"), {
            type: "bar",
            data: {
                labels: dias.map(dia => formatarDataCurta(dia.data)),
                datasets: [{
                    label: "UV máximo",
                    data: dias.map(dia => dia.indiceUv),
                    backgroundColor: corComTransparencia(cores.amber, 0.66),
                    borderColor: cores.amber,
                    borderWidth: 1,
                    borderRadius: 3,
                }],
            },
            options: criarOpcoesPrevisaoQuinzeDias({ unidade: "", casasDecimais: 1, iniciarEmZero: true }),
            plugins: [previsaoEstendidaPlugin],
        });
        registrarGraficoQuinzeDias("publicChartForecastUv", grafico, dias);
    }

    function registrarGraficoQuinzeDias(id, grafico, dias) {
        grafico.$chavesSincronizacao = dias.map(dia => dia.data);
        grafico.$zoomPlugins = [previsaoEstendidaPlugin];
        graficos[id] = grafico;
        window.ClimateChartSync?.registrar(grafico, GRUPO_PREVISAO_QUINZE_DIAS);
        grafico.update("none");
    }

    function destruirGrafico(id) {
        if (!graficos[id]) return;
        window.ClimateChartSync?.desregistrar(graficos[id]);
        graficos[id].destroy();
        delete graficos[id];
    }

    function criarOpcoesPrevisaoQuinzeDias({ unidade, casasDecimais, iniciarEmZero = false }) {
        const opcoes = window.ClimateCharts.mergeDeep(window.ClimateCharts.createDefaults(window.AppConfig.colors), {
            interaction: { mode: "index", intersect: false, axis: "x" },
            plugins: {
                legend: {
                    display: true,
                    labels: { color: window.AppConfig.colors.text, boxWidth: 18, boxHeight: 2, padding: 12 },
                },
                tooltip: {
                    callbacks: {
                        label: contexto => `${contexto.dataset.label}: ${Number(contexto.parsed.y).toFixed(casasDecimais)}${unidade}`,
                    },
                },
            },
            scales: {
                x: { ticks: { maxTicksLimit: limiteTicksQuinzeDias() } },
                y: {
                    beginAtZero: iniciarEmZero,
                    title: { display: Boolean(unidade), text: unidade, color: window.AppConfig.colors.text },
                },
            },
        });
        return adicionarInteracaoMapaPrevisao(opcoes);
    }

    function criarOpcoesChuvaQuinzeDias() {
        const cores = window.AppConfig.colors;
        const opcoes = window.ClimateCharts.mergeDeep(window.ClimateCharts.createDefaults(cores), {
            interaction: { mode: "index", intersect: false, axis: "x" },
            plugins: {
                legend: {
                    display: true,
                    labels: { color: cores.text, boxWidth: 12, padding: 12 },
                },
                tooltip: {
                    callbacks: {
                        label: contexto => contexto.dataset.yAxisID === "yProbabilidade"
                            ? `${contexto.dataset.label}: ${Number(contexto.parsed.y).toFixed(0)}%`
                            : `${contexto.dataset.label}: ${Number(contexto.parsed.y).toFixed(1)} mm`,
                    },
                },
            },
            scales: {
                x: { ticks: { maxTicksLimit: limiteTicksQuinzeDias() } },
                yMilimetros: {
                    type: "linear",
                    position: "left",
                    beginAtZero: true,
                    title: { display: true, text: "mm", color: cores.text },
                    ticks: { color: cores.text, callback: valor => `${valor} mm` },
                    grid: { color: cores.grid },
                },
                yProbabilidade: {
                    type: "linear",
                    position: "right",
                    min: 0,
                    max: 100,
                    title: { display: true, text: "%", color: cores.text },
                    ticks: { color: cores.text, callback: valor => `${valor}%` },
                    grid: { drawOnChartArea: false },
                },
            },
        });
        delete opcoes.scales.y;
        return adicionarInteracaoMapaPrevisao(opcoes);
    }

    function adicionarInteracaoMapaPrevisao(opcoes) {
        const tratar = (evento, elementosAtivos, grafico) => {
            window.ClimateChartSync?.tratarInteracao(grafico, evento, elementosAtivos);
            const indice = elementosAtivos?.[0]?.index ?? -1;
            destacarDiaPrevisao(indice);
            if (indice >= 0) document.getElementById("publicForecastMap")?.dispatchEvent(new CustomEvent("dia-do-grafico", { detail: indice }));
        };
        opcoes.onHover = tratar;
        opcoes.onClick = tratar;
        return opcoes;
    }

    function configurarInteracaoMapaPrevisao(dias) {
        const mapa = document.getElementById("publicForecastMap");
        if (!mapa) return;
        const detalhe = document.getElementById("publicWindDay");
        const botoes = [...mapa.querySelectorAll("[data-forecast-index]")];
        const anterior = document.getElementById("forecastAnterior");
        const proximo = document.getElementById("forecastProximo");
        function selecionar(indice, revelar = false) {
            const dia = dias[indice];
            if (!dia) return;
            if (mapa.dataset.dia !== String(indice)) {
                mapa.dataset.dia = String(indice);
                anterior.disabled = indice === 0;
                proximo.disabled = indice === dias.length - 1;
                for (const botao of botoes) botao.setAttribute("aria-pressed", String(botao === botoes[indice]));
                if (detalhe && window.VentoView) {
                    const data = document.createElement("strong");
                    data.textContent = diaSemana(dia.data) + " " + formatarDataCurta(dia.data);
                    detalhe.replaceChildren(data, document.createTextNode(window.VentoView.detalheDia(dia)));
                }
            }
            if (revelar) {
                const alvo = botoes[indice].getBoundingClientRect();
                const area = mapa.getBoundingClientRect();
                const inicio = mapa.firstElementChild.getBoundingClientRect().right + 6;
                if (alvo.left < inicio) mapa.scrollLeft += alvo.left - inicio;
                else if (alvo.right > area.right - 6) mapa.scrollLeft += alvo.right - area.right + 6;
            }
        }
        function ativar(indice, revelar = false) {
            selecionar(indice, revelar);
            destacarDiaPrevisao(indice);
            window.ClimateChartSync?.sincronizarIndice(GRUPO_PREVISAO_QUINZE_DIAS, indice, dias[indice].data);
        }
        selecionar(0);
        anterior.onclick = () => ativar(Number(mapa.dataset.dia) - 1, true);
        proximo.onclick = () => ativar(Number(mapa.dataset.dia) + 1, true);
        mapa.addEventListener("dia-do-grafico", evento => selecionar(evento.detail, true));
        botoes.forEach((botao, indice) => {
            botao.addEventListener("pointerenter", evento => {
                if (evento.pointerType === "mouse") ativar(indice);
            });
            botao.addEventListener("focus", () => ativar(indice, true));
            botao.addEventListener("click", () => ativar(indice, true));
            botao.addEventListener("keydown", evento => {
                const destino = { ArrowLeft: indice - 1, ArrowRight: indice + 1, Home: 0, End: botoes.length - 1 }[evento.key];
                if (destino === undefined) return;
                evento.preventDefault();
                botoes[destino]?.focus({ preventScroll: true });
            });
        });
        mapa.addEventListener("pointerleave", limparDestaquePrevisao);
        mapa.addEventListener("focusout", evento => {
            if (!mapa.contains(evento.relatedTarget)) limparDestaquePrevisao();
        });
    }

    function destacarDiaPrevisao(indice) {
        document.querySelectorAll("#publicForecastMap [data-forecast-index]").forEach(botao => {
            botao.classList.toggle("is-active", Number(botao.dataset.forecastIndex) === indice);
        });
    }

    function limparDestaquePrevisao() {
        destacarDiaPrevisao(-1);
        window.ClimateChartSync?.limparGrupo(GRUPO_PREVISAO_QUINZE_DIAS);
    }

    function limiteTicksQuinzeDias() {
        return window.matchMedia?.("(max-width: 600px)")?.matches ? 5 : 15;
    }

    function normalizarNivel(valor, minimo, maximo) {
        const numero = numeroValido(valor);
        if (numero === null) return 0;
        return Math.max(0, Math.min(1, (numero - minimo) / (maximo - minimo))).toFixed(2);
    }

    function formatarValor(valor, unidade, casasDecimais) {
        return valor === null ? "--" : `${valor.toFixed(casasDecimais).replace(".", ",")}${unidade}`;
    }

    function diaSemana(valor) {
        const data = new Date(`${String(valor || "").slice(0, 10)}T12:00:00`);
        return ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][data.getDay()] || "";
    }

    function formatarDataCurta(valor) {
        const data = new Date(`${String(valor || "").slice(0, 10)}T12:00:00`);
        if (Number.isNaN(data.getTime())) return "--";
        return `${String(data.getDate()).padStart(2, "0")}/${String(data.getMonth() + 1).padStart(2, "0")}`;
    }

    function renderizarGraficoLinha(id, janela, chaveMetrica, rotulo, unidade, cor) {
        const canvas = document.getElementById(id);
        if (!canvas) return;
        if (graficos[id]) graficos[id].destroy();

        const valores = janela?.[chaveMetrica] || [];
        const valoresMedidos = valores.map((valor, indice) => janela.tipos[indice] === "medido" ? valor : null);
        const valoresPrevistos = valores.map((valor, indice) => janela.tipos[indice] === "previsao" ? valor : null);
        const valorTransicao = valoresMedidos[janela.indiceAgora];
        if (janela.indiceAgora >= 0 && numeroValido(valorTransicao) !== null && valoresPrevistos.some(valor => numeroValido(valor) !== null)) {
            valoresPrevistos[janela.indiceAgora] = valorTransicao;
        }

        const temMedicao = valoresMedidos.some(valor => numeroValido(valor) !== null);
        const temPrevisao = valoresPrevistos.some((valor, indice) => indice > janela.indiceAgora && numeroValido(valor) !== null);
        if (!temMedicao && !temPrevisao) return;

        const contextoDesenho = canvas.getContext("2d");
        const corPrevisao = corComTransparencia(cor, 0.58);
        const seriesGraficos = [];
        if (temMedicao) {
            seriesGraficos.push({
                label: "Estimativa",
                tipoDado: "medido",
                data: valoresMedidos,
                borderColor: cor,
                backgroundColor: `${cor}22`,
                fill: true,
                tension: 0.35,
                pointRadius: 0,
                pointHitRadius: 18,
                spanGaps: false,
            });
        }
        if (temPrevisao) {
            seriesGraficos.push({
                label: "Previsão",
                tipoDado: "previsao",
                data: valoresPrevistos,
                borderColor: corPrevisao,
                backgroundColor: corComTransparencia(cor, 0.05),
                borderDash: [6, 4],
                fill: false,
                tension: 0.35,
                pointRadius: 0,
                pointHitRadius: 18,
                spanGaps: false,
            });
        }

        const opcoes = criarOpcoesGraficoPublico({ janela, unidade });
        const grafico = new Chart(contextoDesenho, {
            type: "line",
            data: {
                labels: janela.horarios.map(formatarHoraIso),
                datasets: seriesGraficos,
            },
            options: opcoes,
            plugins: [marcadorAgoraPlugin],
        });
        grafico.$marcadorAgora = { indice: janela.indiceAgora };
        grafico.$chavesSincronizacao = [...janela.horarios];
        grafico.$zoomPlugins = [marcadorAgoraPlugin];
        grafico.update("none");
        graficos[id] = grafico;
        window.ClimateChartSync?.registrar(grafico, "publico");
    }

    function renderizarGraficoChuva(dados) {
        const janela = window.ClimateChuva.montarJanela(dados.previsaoCurtoPrazo, dados.atualizadoEm, 24, 12, dados.fusoHorario);
        [
            ["publicChartRainPrecipitation", "precipitacao"],
            ["publicChartRainProbability", "probabilidade"],
        ].forEach(([id, modo]) => {
            const grafico = window.ClimateChuva.criarGrafico({
                canvas: document.getElementById(id),
                janela,
                graficoExistente: graficos[id],
                cores: window.AppConfig.colors,
                grupoSincronizacao: "publico",
                modo,
            });
            if (grafico) {
                graficos[id] = grafico;
                window.ClimateUI.clearChartMessage(`${id}-container`);
            } else {
                delete graficos[id];
                window.ClimateUI.renderChartMessage(`${id}-container`, `Sem dados de ${modo === "precipitacao" ? "precipitação" : "chance de chuva"} para a localização.`);
            }
        });
    }

    function criarOpcoesGraficoPublico({ janela, unidade }) {
        const limiteTicks = window.matchMedia?.("(max-width: 600px)")?.matches ? 7 : 13;
        return window.ClimateCharts.mergeDeep(window.ClimateCharts.createDefaults(window.AppConfig.colors), {
            plugins: {
                legend: {
                    display: true,
                    labels: {
                        color: window.AppConfig.colors.text,
                        boxWidth: 18,
                        boxHeight: 2,
                        padding: 12,
                    },
                },
                tooltip: {
                    filter: contexto => !(contexto.dataset.tipoDado === "previsao" && contexto.dataIndex <= janela.indiceAgora),
                    callbacks: {
                        title: itens => formatarDataHoraTooltip(janela.horarios[itens[0]?.dataIndex]),
                        label: contexto => `${contexto.dataset.label}: ${Number(contexto.parsed.y).toFixed(2)}${unidade}`,
                    },
                },
            },
            scales: {
                x: {
                    ticks: { maxTicksLimit: limiteTicks },
                },
                y: {
                    title: { display: true, text: unidade, color: window.AppConfig.colors.text },
                },
            },
        });
    }

    function montarJanelaObservadaEPrevista(seriesDados, atualizadoEm, horasPrevisao = HORAS_PREVISAO_GRAFICOS) {
        return window.ClimateData.montarJanelaObservadaEPrevista(seriesDados, atualizadoEm, horasPrevisao);
    }

    function numeroValido(valor) {
        if (valor === null || valor === undefined || valor === "") return null;
        const numero = Number(valor);
        return Number.isFinite(numero) ? numero : null;
    }

    function corComTransparencia(cor, opacidade) {
        const hexadecimal = String(cor || "").replace("#", "");
        if (!/^[0-9a-f]{6}$/i.test(hexadecimal)) return cor;
        const vermelho = Number.parseInt(hexadecimal.slice(0, 2), 16);
        const verde = Number.parseInt(hexadecimal.slice(2, 4), 16);
        const azul = Number.parseInt(hexadecimal.slice(4, 6), 16);
        return `rgba(${vermelho}, ${verde}, ${azul}, ${opacidade})`;
    }

    function formatarDataHoraTooltip(valor) {
        const dados = new Date(valor);
        if (Number.isNaN(dados.getTime())) return "--";
        return formatarDataHora(dados);
    }

    function renderizarGraficoSolar(eventos, dia, fusoHorario) {
        const canvas = document.getElementById("publicChartSolar");
        atualizarChipDuracaoSolarPublica(eventos);
        if (!canvas || !eventos) return;

        graficos.publicChartSolar = window.ClimateSolar.createSolarTodayChart({
            eventos, dia, fusoHorario,
            ctx: canvas.getContext("2d"),
            defaults: window.ClimateCharts.createDefaults(window.AppConfig.colors),
            colors: window.AppConfig.colors,
        });
    }

    function obterOpcoesZoomPublico(idGrafico, graficoOrigem) {
        const padroes = window.ClimateCharts.createDefaults(window.AppConfig.colors);
        if (idGrafico === "publicChartSolar") {
            return window.ClimateSolar.getSolarTodayOptions({
                defaults: padroes,
                colors: window.AppConfig.colors,
            });
        }

        if (graficoOrigem?.config?.options) {
            const opcoes = window.ClimateCharts.mergeDeep({}, graficoOrigem.config.options);
            opcoes.animation = false;
            opcoes.maintainAspectRatio = false;
            delete opcoes.onResize;
            delete opcoes.onHover;
            delete opcoes.onClick;
            return opcoes;
        }

        if (idGrafico === "publicChartRainPrecipitation" || idGrafico === "publicChartRainProbability") {
            return window.ClimateChuva.obterOpcoes({
                cores: window.AppConfig.colors,
                modo: idGrafico === "publicChartRainPrecipitation" ? "precipitacao" : "probabilidade",
                controleResponsivo: false,
            });
        }

        if (idGrafico === "publicChartForecastRain") {
            return criarOpcoesChuvaQuinzeDias();
        }

        if (idGrafico === "publicChartForecastTemperature") {
            return criarOpcoesPrevisaoQuinzeDias({ unidade: "°C", casasDecimais: 1 });
        }

        if (idGrafico === "publicChartForecastUv") {
            return criarOpcoesPrevisaoQuinzeDias({ unidade: "", casasDecimais: 1, iniciarEmZero: true });
        }

        const unidades = {
            publicChartTemperature: "°C",
            publicChartFeelsLike: "°C",
            publicChartHumidity: "%",
            publicChartPressure: "hPa",
        };
        const unidade = unidades[idGrafico] || "";
        return window.ClimateCharts.mergeDeep(padroes, {
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true,
                    labels: {
                        color: window.AppConfig.colors.text,
                        boxWidth: 18,
                        boxHeight: 2,
                        padding: 12,
                    },
                },
                tooltip: {
                    filter: contexto => !(contexto.dataset.tipoDado === "previsao" && contexto.dataIndex <= contexto.chart.$marcadorAgora?.indice),
                    callbacks: {
                        label: contexto => `${contexto.dataset.label}: ${Number(contexto.parsed.y).toFixed(2)}${unidade}`,
                    },
                },
            },
            scales: {
                y: {
                    title: {
                        display: Boolean(unidade),
                        text: unidade,
                        color: window.AppConfig.colors.text,
                    },
                },
            },
        });
    }

    function atualizarChipDuracaoSolarPublica(eventos) {
        const chip = document.getElementById("publicSolarDuration");
        if (!chip) return;

        const duracao = window.ClimateSolar?.formatarDuracaoDia?.(eventos);
        chip.hidden = !duracao;
        chip.textContent = duracao ? `Duração do dia: ${duracao}` : "";
    }

    function card(titulo, valor, unidade) {
        const texto = Number.isFinite(valor)
            ? `<span class="public-card__number">${valor.toFixed(2)}</span><span class="public-card__unit">${unidade}</span>`
            : "--";
        return `
            <article class="stats-card public-card">
                <span class="stats-card__label">${titulo}</span>
                <strong class="stats-card__value">${texto}</strong>
                <span class="public-card__meta">Dado externo</span>
            </article>
        `;
    }

    function cardAqi(valor) {
        const categoria = classificarAqi(valor);
        return `
            <article class="stats-card public-card public-card--aqi">
                <span class="stats-card__label">AQI externo</span>
                <strong class="stats-card__value">${Number.isFinite(valor) ? Math.round(valor) : "--"}</strong>
                <span class="stats-card__trend stats-card__trend--stable">${categoria.texto}</span>
            </article>
        `;
    }

    function cardCanvas(id, titulo, ariaLabel, largo = false) {
        return `
            <div class="chart-card${largo ? " chart-card--wide" : ""}" id="${id}-container">
                <span class="chart-label">${titulo}</span>
                <canvas aria-label="${ariaLabel}" class="plot" id="${id}" role="img"></canvas>
            </div>
        `;
    }

    function classificarAqi(valor) {
        if (!Number.isFinite(valor)) return { texto: "--", classe: "unknown" };
        return CORES_AQI.find(categoria => valor >= categoria.min && valor <= categoria.max) || CORES_AQI[CORES_AQI.length - 1];
    }

    function publicarEventosSolares(dados) {
        window.dispatchEvent(new CustomEvent("public-solar-events-updated", {
            detail: {
                events: dados?.cicloSolar || null,
                origem: dados?.origem?.rotulo || null,
                fusoHorario: dados?.fusoHorario,
                ciclosSolares: dados?.ciclosSolares,
            }
        }));
    }

    function limparGraficos() {
        Object.values(graficos).forEach(grafico => {
            window.ClimateChartSync?.desregistrar(grafico);
            grafico?.destroy?.();
        });
        Object.keys(graficos).forEach(chave => delete graficos[chave]);
    }

    function limparContextoConsultaPublica() {
        window.VentoView?.mostrarChipAtual(null);
        limparGraficos();
        window.ClimateAqi?.updateExternal?.(null);
        publicarEventosSolares(null);
        renderizarContextoAstronomico(null);
    }

    function alterarModoBusca(novoModo, { focar = true, preservarValor = true } = {}) {
        if (!elementos.entradaBusca || !Object.hasOwn(modosBusca, novoModo)) return;
        if (preservarValor) valoresBusca[modoBusca] = elementos.entradaBusca.value;
        modoBusca = novoModo;

        const { rotulo, exemplo, teclado, completar, limite } = modosBusca[modoBusca];
        for (const [modo, { botao }] of Object.entries(modosBusca)) {
            elementos[botao]?.setAttribute("aria-pressed", String(modo === modoBusca));
            elementos[botao]?.classList.toggle("active", modo === modoBusca);
        }
        elementos.rotuloBusca.textContent = rotulo;
        elementos.entradaBusca.value = valoresBusca[modoBusca];
        elementos.entradaBusca.placeholder = exemplo;
        elementos.entradaBusca.inputMode = teclado;
        elementos.entradaBusca.autocomplete = completar;
        elementos.entradaBusca.maxLength = limite;
        elementos.entradaBusca.setAttribute("aria-label", rotulo);

        limparErroBusca();
        ocultarOpcoesCidades();
        if (focar) elementos.entradaBusca.focus();
    }

    function escaparHtml(valor) {
        const caracteres = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '\"': "&quot;",
            "'": "&#039;",
        };
        return String(valor ?? "").replace(/[&<>"']/g, caractere => caracteres[caractere]);
    }

    function renderizarOpcoesCidades(cidades) {
        const recipiente = elementos.opcoesCidades;
        if (!recipiente) return;
        recipiente.replaceChildren();

        const titulo = document.createElement("span");
        titulo.className = "public-city-results__title";
        titulo.textContent = "Escolha a localização";
        recipiente.appendChild(titulo);

        const lista = document.createElement("div");
        lista.className = "public-city-results__list";
        lista.setAttribute("role", "list");
        cidades.forEach(cidade => {
            const item = document.createElement("div");
            const botao = document.createElement("button");
            item.setAttribute("role", "listitem");
            botao.type = "button";
            botao.className = "public-city-option";
            botao.textContent = cidade.rotulo;
            botao.setAttribute("aria-label", `Consultar clima de ${cidade.rotulo}`);
            botao.addEventListener("click", () => selecionarCidade(cidade));
            item.appendChild(botao);
            lista.appendChild(item);
        });
        recipiente.appendChild(lista);
        recipiente.hidden = false;

        requestAnimationFrame(() => lista.querySelector("button")?.focus());
    }

    function ocultarOpcoesCidades() {
        if (!elementos.opcoesCidades) return;
        elementos.opcoesCidades.hidden = true;
        elementos.opcoesCidades.replaceChildren();
    }

    function definirEstadoBusca(carregando) {
        elementos.publicResults?.setAttribute("aria-busy", String(carregando));
        [
            elementos.btnBuscar,
            elementos.btnLocalizacao,
            elementos.entradaBusca,
            elementos.btnModoCep,
            elementos.btnModoCidade,
            elementos.btnModoCoordenada,
        ].forEach(controle => {
            if (controle) controle.disabled = carregando;
        });
    }

    function anunciarEstado(mensagem, papel = "status") {
        if (!elementos.statusBusca) return;
        elementos.statusBusca.setAttribute("role", papel === "alert" ? "alert" : "status");
        elementos.statusBusca.textContent = mensagem || "";
    }

    function marcarErroBusca(mensagem) {
        if (!elementos.entradaBusca) return;
        elementos.entradaBusca.setAttribute("aria-invalid", "true");
        elementos.entradaBusca.setAttribute("aria-describedby", "publicSearchStatus");
        anunciarEstado(mensagem, "alert");
    }

    function limparErroBusca() {
        if (elementos.entradaBusca?.getAttribute("aria-invalid") === "true") anunciarEstado("");
        elementos.entradaBusca?.removeAttribute("aria-invalid");
        elementos.entradaBusca?.removeAttribute("aria-describedby");
    }

    function aplicarMascaraCep(entrada) {
        if (!entrada) return;
        const digitos = String(entrada.value || "").replace(/\D/g, "").slice(0, 8);
        entrada.value = digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;
    }

    function preservarUltimaConsulta(dados) {
        const chave = window.AppConfig?.publicData?.sessionKey;
        if (!chave || !dados) return;
        try {
            const copia = {
                ...dados,
                origem: {
                    tipo: dados.origem?.tipo || "consulta",
                    rotulo: dados.origem?.rotulo || "Última consulta",
                },
            };
            sessionStorage.setItem(chave, JSON.stringify({
                salvoEm: new Date().toISOString(),
                dados: copia,
            }, (nome, valor) => ["latitude", "longitude", "precisao", "cep"].includes(nome) ? undefined : valor));
        } catch (erro) {
            window.ClimateDiagnostics?.depurar("Armazenamento da consulta pública indisponível.", erro);
        }
    }

    async function restaurarUltimaConsulta() {
        const chave = window.AppConfig?.publicData?.sessionKey;
        if (!chave) return;
        let salvo;
        try {
            salvo = JSON.parse(sessionStorage.getItem(chave) || "null");
        } catch {
            return;
        }
        if (!salvo?.dados || !salvo.salvoEm) return;
        const idadeMinutos = (Date.now() - new Date(salvo.salvoEm).getTime()) / 60000;
        const limite = Number(window.AppConfig?.publicData?.maxAgeMinutes) || 60;
        if (!Number.isFinite(idadeMinutos) || idadeMinutos > limite) {
            sessionStorage.removeItem(chave);
            return;
        }
        salvo.dados.atualizadoEm = new Date(salvo.dados.atualizadoEm);
        const renderizada = await renderizarDados(salvo.dados);
        if (renderizada) anunciarEstado("Última consulta desta sessão restaurada.", "status");
    }

    function calcularAtualidade(atualizadoEm) {
        const dados = atualizadoEm instanceof Date ? atualizadoEm : new Date(atualizadoEm);
        const minutos = Number.isNaN(dados.getTime()) ? Infinity : Math.max(0, Math.floor((Date.now() - dados.getTime()) / 60000));
        const limite = Number(window.AppConfig?.publicData?.staleAfterMinutes) || 20;
        if (!Number.isFinite(minutos)) return { desatualizado: true, rotulo: "horário indisponível" };
        if (minutos < 1) return { desatualizado: false, rotulo: "agora" };
        return {
            desatualizado: minutos > limite,
            rotulo: minutos > limite ? `há ${minutos} min · desatualizado` : `há ${minutos} min`,
        };
    }

    function obterElementos() {
        return {
            publicApp: document.getElementById("publicApp"),
            privateApp: document.getElementById("privateApp"),
            chat: document.getElementById("aiChat"),
            publicResults: document.getElementById("publicResults"),
            formBusca: document.getElementById("publicSearchForm"),
            entradaBusca: document.getElementById("publicSearchInput"),
            rotuloBusca: document.getElementById("publicSearchLabel"),
            btnBuscar: document.getElementById("publicSearchButton"),
            btnModoCep: document.getElementById("publicSearchModeCep"),
            btnModoCidade: document.getElementById("publicSearchModeCity"),
            btnModoCoordenada: document.getElementById("publicSearchModeCoordinate"),
            opcoesCidades: document.getElementById("publicCityResults"),
            btnLocalizacao: document.getElementById("publicLocationButton"),
            statusBusca: document.getElementById("publicSearchStatus"),
            publicUserStatus: document.getElementById("publicUserStatus"),
            btnEntrar: document.getElementById("publicLoginButton"),
            btnSair: document.getElementById("publicLogoutButton"),
        };
    }

    function formatarHoraIso(valor) {
        if (!valor) return "--";
        const dados = new Date(valor);
        if (Number.isNaN(dados.getTime())) return "--";
        return dados.toLocaleTimeString("pt-BR", { timeZone: fusoHorarioConsulta, hour: "2-digit", minute: "2-digit" });
    }

    function formatarDataHora(dados) {
        if (!(dados instanceof Date) || Number.isNaN(dados.getTime())) return "--";
        return dados.toLocaleString("pt-BR", { timeZone: fusoHorarioConsulta, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
    }

    function formatarDataCompleta(dados) {
        if (!(dados instanceof Date) || Number.isNaN(dados.getTime())) return "--";
        return `${String(dados.getDate()).padStart(2, "0")}/${String(dados.getMonth() + 1).padStart(2, "0")}/${dados.getFullYear()}`;
    }

    function dataFirebasePublica(dados) {
        if (dados?.dataLocal) return dados.dataLocal.split("-").reverse().join("-");
        const dataAtualizacao = dados?.atualizadoEm instanceof Date ? dados.atualizadoEm : null;
        if (!dataAtualizacao || Number.isNaN(dataAtualizacao.getTime())) {
            return window.ClimateData?.dataAtual?.();
        }
        return `${String(dataAtualizacao.getDate()).padStart(2, "0")}-${String(dataAtualizacao.getMonth() + 1).padStart(2, "0")}-${dataAtualizacao.getFullYear()}`;
    }

    window.PublicWeatherView = {
        setup: configurarModulo,
        mostrar,
        ocultar,
        atualizarUsuario,
        aplicarMascaraCep,
        calcularAtualidade,
        montarJanelaObservadaEPrevista,
    };
})();
