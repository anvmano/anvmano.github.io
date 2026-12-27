'use strict';

(function () {
    const { ids, fields: campos, colors: cores } = window.AppConfig;
    const canvasTemperatura = document.getElementById(ids.charts.globalTemperature).getContext("2d");
    const canvasUmidade = document.getElementById(ids.charts.globalHumidity).getContext("2d");
    const canvasChuva = document.getElementById(ids.charts.rain);
    let consultaVento = null;
    let dadosExternosAtuais = null;
    let estadoConsultaExterna = "ocioso";
    let mensagemConsultaExterna = "";
    let ultimosDadosInternos = null;
    let dependenciasGraficos = null;
    let geracaoConsultaExterna = 0;
    let sessaoAtiva = true;
    let pontoConsultaClima = null;
    let fusoMapaSolar;
    let dataEstacaoIso;
    let calculoSolarLocal;

    function renderizar({ latestData: dadosMaisRecentes, selectedDate: dataSelecionada, chartInstances: instanciasGraficos, defaults: padroes, colors: cores, ui: interfaceUsuario, ensureChart: garantirGrafico }) {
        dependenciasGraficos = { instanciasGraficos, padroes, cores, interfaceUsuario, garantirGrafico };
        ultimosDadosInternos = dadosMaisRecentes;
        dataEstacaoIso = dataSelecionada.split("-").reverse().join("-");
        renderizarResumoGlobal(dadosMaisRecentes, dataSelecionada);
        renderizarInsightsAmbientais(dadosMaisRecentes);
        renderizarClimaExterno();
        renderizarLinhaEstacoes();
        renderizarResumoLua(dataSelecionada);
        renderizarGraficoComparativo({
            canvasCtx: canvasTemperatura,
            containerId: ids.chartContainers.globalTemperature,
            chartInstances: instanciasGraficos,
            defaults: padroes,
            ui: interfaceUsuario,
            ensureChart: garantirGrafico,
            titulo: "Temperatura",
            unidade: "°",
            eixoY: "(°C)",
            series: [
                criarSerie("Sala", dadosMaisRecentes.livingRoom, campos.livingRoom.temperature, cores.blue),
                criarSerie("Quarto", dadosMaisRecentes.room, campos.room.temperature, cores.green),
                criarSerie("Aquário", dadosMaisRecentes.aquarium, campos.aquarium.temperature, cores.amber),
            ],
            selectedDate: dataSelecionada,
            mensagemVazia: `Sem dados comparativos de temperatura em ${dataSelecionada.replace(/-/g, "/")}.`,
        });
        renderizarGraficoComparativo({
            canvasCtx: canvasUmidade,
            containerId: ids.chartContainers.globalHumidity,
            chartInstances: instanciasGraficos,
            defaults: padroes,
            ui: interfaceUsuario,
            ensureChart: garantirGrafico,
            titulo: "Umidade",
            unidade: "%",
            eixoY: "%",
            series: [
                criarSerie("Sala", dadosMaisRecentes.livingRoom, campos.livingRoom.humidity, cores.purple),
                criarSerie("Quarto", dadosMaisRecentes.room, campos.room.humidity, cores.rose),
            ],
            selectedDate: dataSelecionada,
            mensagemVazia: `Sem dados comparativos de umidade em ${dataSelecionada.replace(/-/g, "/")}.`,
        });
        atualizarMapaSolar();
        if (dadosMaisRecentes.solar) {
            window.SolarView.render({
                data: dadosMaisRecentes.solar,
                selectedDate: dataSelecionada,
                chartInstances: instanciasGraficos,
                defaults: padroes,
                colors: cores,
                ensureChart: garantirGrafico,
                ui: interfaceUsuario
            });
        } else {
            window.SolarView?.limparFaixa?.();
            interfaceUsuario.renderChartMessage(ids.chartContainers.sunHistory, `Sem dados de nascer e pôr do sol em ${dataSelecionada.replace(/-/g, "/")}.`);
            interfaceUsuario.renderChartMessage(ids.chartContainers.solarToday, `Sem dados de ciclo solar em ${dataSelecionada.replace(/-/g, "/")}.`);
        }
    }

    function atualizarMapaSolar() {
        if (pontoConsultaClima) {
            const { latitude, longitude } = pontoConsultaClima;
            const chave = JSON.stringify([latitude, longitude, dataEstacaoIso, fusoMapaSolar]);
            if (calculoSolarLocal?.chave !== chave) {
                calculoSolarLocal = {
                    chave,
                    ciclo: window.ClimateSolar.calcularCicloLocal(pontoConsultaClima, dataEstacaoIso, fusoMapaSolar)
                };
            }
        } else {
            calculoSolarLocal = null;
        }
        window.SolarMap?.atualizar(
            document.getElementById("stationSolarMap"), pontoConsultaClima, fusoMapaSolar, calculoSolarLocal?.ciclo, dataEstacaoIso
        );
    }

    function renderizarInsightsAmbientais(dadosMaisRecentes) {
        const recipiente = document.getElementById("environmentInsights");
        if (!recipiente) return;

        const temperaturaSala = obterUltimoRegistro(dadosMaisRecentes.livingRoom, campos.livingRoom.temperature)?.valor ?? null;
        const umidadeSala = obterUltimoRegistro(dadosMaisRecentes.livingRoom, campos.livingRoom.humidity)?.valor ?? null;
        const temperaturaQuarto = obterUltimoRegistro(dadosMaisRecentes.room, campos.room.temperature)?.valor ?? null;
        const umidadeQuarto = obterUltimoRegistro(dadosMaisRecentes.room, campos.room.humidity)?.valor ?? null;
        const aqi = window.ClimateAqi.calculate(dadosMaisRecentes.livingRoom)?.aqi ?? null;
        const riscoSala = window.ClimateInsightsAmbientais.avaliarRiscoMofo({
            temperatura: temperaturaSala,
            umidade: umidadeSala,
        });
        const riscoQuarto = window.ClimateInsightsAmbientais.avaliarRiscoMofo({
            temperatura: temperaturaQuarto,
            umidade: umidadeQuarto,
        });
        const ventilacaoInterna = window.ClimateInsightsAmbientais.recomendarVentilacaoInterna({
            temperatura: temperaturaSala,
            umidade: umidadeSala,
            aqi,
            riscoMofo: riscoSala,
        });

        let chuva = null;
        let indiceUv = null;
        let ventilacao = ventilacaoInterna;
        if (dadosExternosAtuais) {
            chuva = window.ClimateInsightsAmbientais.resumirChuva(
                dadosExternosAtuais.previsaoCurtoPrazo,
                dadosExternosAtuais.atualizadoEm,
                6, dadosExternosAtuais.fusoHorario
            );
            indiceUv = window.ClimateInsightsAmbientais.analisarIndiceUv(
                dadosExternosAtuais.climaAtual.indiceUv,
                dadosExternosAtuais.previsaoDiaria.indiceUvMaximo
            );
            const ventilacaoExterna = window.ClimateInsightsAmbientais.recomendarVentilacaoExterna({
                climaAtual: dadosExternosAtuais.climaAtual,
                aqi: dadosExternosAtuais.aqi,
                chuva,
            });
            ventilacao = window.ClimateInsightsAmbientais.recomendarVentilacaoCombinada({
                interna: ventilacaoInterna,
                externa: ventilacaoExterna,
            });
        }

        const descricaoVentilacao = dadosExternosAtuais
            ? ventilacao.descricao
            : ventilacao.descricao.replace(/\s*Consulte o clima externo[^.]*\./i, "").trim();

        recipiente.innerHTML = `
            <div class="environment-insights__grid">
                ${montarCardInsight({
                    titulo: "Ventilação da Sala",
                    valor: ventilacao.rotulo,
                    status: dadosExternosAtuais ? "Interior + exterior" : "Sensores internos",
                    classe: ventilacao.classe,
                    descricao: descricaoVentilacao,
                    detalhe: dadosExternosAtuais ? `Clima externo: ${dadosExternosAtuais.origem.rotulo}` : "",
                })}
                ${montarCardPrevisaoChuva(chuva, dadosExternosAtuais?.climaAtual)}
                ${montarCardIndiceUv(indiceUv)}
                ${montarCardOrvalho("Sala", riscoSala)}
                ${montarCardOrvalho("Quarto", riscoQuarto)}
            </div>
        `;

        const detalhes = document.getElementById("environmentDetails");
        if (detalhes) {
            // Apenas condicoes favoraveis podem sair da area sempre visivel.
            detalhes.replaceChildren();
            recipiente.querySelectorAll(".environment-insight--favoravel").forEach(card => detalhes.appendChild(card));
            document.getElementById("stationEnvironmentDetails").hidden = !detalhes.childElementCount;
        }
        atualizarControlesLocalizacao();
    }

    async function consultarClimaExterno(ponto) {
        if (!sessaoAtiva || (!ponto && estadoConsultaExterna === "carregando")) return;
        const geracao = ++geracaoConsultaExterna;
        estadoConsultaExterna = "carregando";
        mensagemConsultaExterna = "Consultando clima do ponto selecionado...";
        renderizarInsightsAmbientais(ultimosDadosInternos || {});

        try {
            const localizacao = ponto || await window.BrowserLocationService.obterLocalizacaoAtual();
            if (geracao !== geracaoConsultaExterna) return;
            pontoConsultaClima = {
                ...localizacao,
                tipo: ponto ? "coordenadas" : "localizacao",
                rotulo: ponto ? "Ponto informado por coordenadas" : "Localização atual",
            };
            dadosExternosAtuais = null;
            fusoMapaSolar = undefined;
            dataEstacaoIso ??= window.ClimateData.dataAtual().split("-").reverse().join("-");
            calculoSolarLocal = null;
            atualizarMapaSolar();
            renderizarInsightsAmbientais(ultimosDadosInternos || {});
            renderizarClimaExterno();
            const dados = await window.ExternalWeatherService.buscarPorCoordenadas({
                latitude: localizacao.latitude,
                longitude: localizacao.longitude,
                origem: pontoConsultaClima,
            });
            if (geracao !== geracaoConsultaExterna) return;
            dadosExternosAtuais = dados;
            fusoMapaSolar = dados.fusoHorario;
            atualizarMapaSolar();
            estadoConsultaExterna = "sucesso";
            mensagemConsultaExterna = `Clima externo atualizado às ${formatarHoraData(dadosExternosAtuais.atualizadoEm)}.`;
        } catch (erro) {
            if (geracao !== geracaoConsultaExterna) return;
            if (erro?.codigo === "localizacao_imprecisa") {
                estadoConsultaExterna = "imprecisa";
                mensagemConsultaExterna = "Localização imprecisa";
                alternarEntradaCoordenadas(true, document.activeElement === document.body || document.activeElement === botaoLocalizacao);
            } else {
                estadoConsultaExterna = "erro";
                mensagemConsultaExterna = erro?.message || "Não foi possível consultar o clima externo.";
            }
        }

        renderizarInsightsAmbientais(ultimosDadosInternos || {});
        renderizarClimaExterno();
    }

    function montarCardPrevisaoChuva(chuva, climaAtual) {
        if (!chuva) {
            return montarCardInsight({
                titulo: "Chuva · próximas 6h",
                valor: "--",
                status: "Localização necessária",
                classe: "indisponivel",
                descricao: "Probabilidade e intensidade nas próximas 6h.",
                detalhe: "",
            });
        }

        const chuvaAtual = window.ClimateChuva.analisarAgora(climaAtual);
        return montarCardInsight({
            titulo: "Chuva · próximas 6h",
            valor: chuvaAtual.disponivel ? chuvaAtual.rotulo : "--",
            status: chuva.rotulo,
            classe: chuva.classe,
            descricao: chuva.descricao,
            detalhe: chuva.classe === "indisponivel" ? "Sem previsão horária" : window.ClimateInsightsAmbientais.formatarDetalhesChuva(chuva),
        });
    }

    function renderizarClimaExterno() {
        const dependencias = dependenciasGraficos;
        if (!dependencias) return;

        void atualizarVento(dependencias.instanciasGraficos);
        renderizarGraficoChuvaExterna(dependencias);
    }

    async function atualizarVento(graficos) {
        const raiz = document.getElementById("stationWind");
        if (!raiz || !window.VentoView) return;
        const dados = dadosExternosAtuais;
        const data = dataEstacaoIso;
        const anterior = consultaVento;
        if (!dados && !anterior) return;
        const hoje = window.ClimateData.dataAtual().split("-").reverse().join("-");
        // Atualizações dos sensores não devem reiniciar uma consulta ou fechar o card.
        if (anterior && anterior.dados === dados && anterior.data === data && anterior.hoje === hoje) return;
        anterior?.controle.abort();
        const aberto = raiz.querySelector(".wind-panel")?.open ?? anterior?.aberto ?? false;
        const controle = new AbortController();
        consultaVento = dados ? { dados, data, hoje, controle, aberto } : null;
        window.VentoView.renderizar(raiz, null, graficos, "estacao");
        if (!dados || !pontoConsultaClima || !sessaoAtiva) return;

        const { latitude, longitude } = pontoConsultaClima;
        const { fusoHorario } = dados;
        const ponto = { latitude, longitude, signal: controle.signal };
        const rotulo = data.split("-").reverse().join("/");
        const avisar = mensagem => {
            window.VentoView.avisarChip(`${rotulo} · ${mensagem}`);
            raiz.hidden = false;
            const estado = document.createElement("p");
            estado.className = "state-message";
            estado.setAttribute("role", "status");
            estado.textContent = `Vento · ${rotulo} · ${mensagem}`;
            raiz.replaceChildren(estado);
        };

        if (data > hoje) return avisar("Para consultar a previsão, selecione Hoje.");
        if (data < "1940-01-01") return avisar("O histórico começa em 1940.");
        try {
            if (data < hoje) {
                avisar("Consultando o histórico…");
                const historico = await window.ExternalWeatherService.buscarHistoricoVento({
                    ...ponto, fusoHorario, inicio: data, fim: data,
                });
                if (controle.signal.aborted) return;
                const formato = new Intl.DateTimeFormat("sv-SE", { timeZone: fusoHorario });
                const horas = window.ClimateVento.unicos(historico.horas).filter(item =>
                    formato.format(new Date(item.horario)) === data
                );
                if (!horas.some(item => Number.isFinite(item.velocidadeVento) || Number.isFinite(item.rajadaVento))
                    && !Number.isFinite(historico.dia?.velocidadeVentoMaxima) && !Number.isFinite(historico.dia?.rajadaVentoMaxima)) {
                    return avisar("Sem dados de vento para este dia.");
                }
                window.VentoView.renderizar(raiz, { dataHistorica: data, fusoHorario, horas, dia: historico.dia },
                    graficos, "estacao", null, aberto);
                return;
            }

            // A primeira consulta da localização já inclui o vento atual.
            let atuais = dados;
            if (anterior?.dados === dados) {
                avisar("Atualizando o vento…");
                atuais = await window.ExternalWeatherService.buscarVentoAtual(ponto);
                if (controle.signal.aborted) return;
            }
            const janela = window.ClimateData.montarJanelaObservadaEPrevista(atuais.seriesHorarias, atuais.atualizadoEm);
            window.VentoView.renderizar(raiz, atuais, graficos, "estacao", janela, aberto);
        } catch (erro) {
            if (controle.signal.aborted) return;
            window.ClimateDiagnostics?.depurar("Falha ao consultar vento na Estação.", { codigo: erro?.code });
            avisar("Não foi possível carregar os dados. Use Atualizar clima externo para tentar novamente.");
        }
    }

    function renderizarGraficoChuvaExterna(dependencias) {
        const recipiente = document.getElementById(ids.chartContainers.rain);
        if (!recipiente || !canvasChuva) return;
        const id = canvasChuva.id;
        if (!dadosExternosAtuais) {
            recipiente.hidden = true;
            if (dependencias.instanciasGraficos[id]) {
                window.ClimateChartSync?.desregistrar(dependencias.instanciasGraficos[id]);
                dependencias.instanciasGraficos[id].destroy();
                delete dependencias.instanciasGraficos[id];
            }
            return;
        }

        recipiente.hidden = false;
        window.ClimateUI.renderChartContext(ids.chartContainers.rain, `Consulta externa atualizada em ${new Date(dadosExternosAtuais.atualizadoEm).toLocaleString("pt-BR")} · independente da data selecionada`);
        if (!window.Chart) {
            dependencias.interfaceUsuario.renderChartMessage(ids.chartContainers.rain, "Carregando gráfico...", "loading");
            dependencias.garantirGrafico?.()?.catch(() => {});
            return;
        }

        dependencias.interfaceUsuario.clearChartMessage(ids.chartContainers.rain);
        const janela = window.ClimateChuva.montarJanela(
            dadosExternosAtuais.previsaoCurtoPrazo,
            dadosExternosAtuais.atualizadoEm, 24, 12, dadosExternosAtuais.fusoHorario
        );
        const grafico = window.ClimateChuva.criarGrafico({
            canvas: canvasChuva,
            janela,
            graficoExistente: dependencias.instanciasGraficos[id],
            cores: dependencias.cores,
            grupoSincronizacao: "estacao",
        });
        if (grafico) {
            dependencias.instanciasGraficos[id] = grafico;
        } else {
            delete dependencias.instanciasGraficos[id];
            dependencias.interfaceUsuario.renderChartMessage(ids.chartContainers.rain, "Sem dados horários de chuva para a localização.");
        }
    }

    function montarCardIndiceUv(indiceUv) {
        if (!indiceUv) {
            return montarCardInsight({
                titulo: "Índice UV",
                valor: "--",
                status: "Localização necessária",
                classe: "indisponivel",
                descricao: "Índice atual e recomendação solar.",
                detalhe: "",
            });
        }

        return montarCardInsight({
            titulo: "Índice UV atual",
            valor: Number.isFinite(indiceUv.valor) ? indiceUv.valor.toFixed(1) : "--",
            status: indiceUv.rotulo,
            classe: indiceUv.classe,
            descricao: indiceUv.descricao,
            detalhe: Number.isFinite(indiceUv.maximo) ? `Máxima prevista hoje: ${indiceUv.maximo.toFixed(1)}` : "Valor atual",
        });
    }

    function montarCardOrvalho(ambiente, risco) {
        const valor = Number.isFinite(risco.pontoOrvalho) ? `${risco.pontoOrvalho.toFixed(1)}°C` : "--";
        return montarCardInsight({
            titulo: `Ponto de orvalho · ${ambiente}`,
            valor,
            status: risco.rotulo,
            classe: risco.classe,
            descricao: risco.descricao,
            detalhe: "Risco estimado de condensação e mofo",
        });
    }

    function montarCardInsight({ titulo, valor, status: estado, classe, descricao, detalhe }) {
        const detalheHtml = detalhe ? `<span class="environment-insight__detail">${detalhe}</span>` : "";
        return `
            <article class="environment-insight environment-insight--${classe}">
                <div class="environment-insight__header">
                    <span>${titulo}</span>
                    <small>${estado}</small>
                </div>
                <strong>${valor}</strong>
                <p>${descricao}</p>
                ${detalheHtml}
            </article>
        `;
    }

    function atualizarControlesLocalizacao() {
        if (!botaoLocalizacao || !feedbackLocalizacao) return;
        const mensagem = mensagemConsultaExterna || "Chuva, vento, UV e mapa solar";
        feedbackLocalizacao.className = `environment-insight__feedback environment-insight__feedback--${estadoConsultaExterna}`;
        if (feedbackLocalizacao.textContent !== mensagem) feedbackLocalizacao.textContent = mensagem;
        botaoLocalizacao.disabled = estadoConsultaExterna === "carregando";
        botaoLocalizacao.textContent = textoBotaoLocalizacao();
    }

    function textoBotaoLocalizacao() {
        if (estadoConsultaExterna === "carregando") return "Consultando...";
        if (estadoConsultaExterna === "imprecisa") return "Tentar novamente";
        return dadosExternosAtuais ? "Atualizar clima externo" : "Usar localização";
    }

    function formatarHoraData(dados) {
        if (!(dados instanceof Date) || Number.isNaN(dados.getTime())) return "--:--";
        return `${String(dados.getHours()).padStart(2, "0")}:${String(dados.getMinutes()).padStart(2, "0")}`;
    }

    function renderizarResumoGlobal(dadosMaisRecentes, dataSelecionada) {
        const recipiente = document.getElementById("statsEstacao");
        if (!recipiente) return;

        recipiente.innerHTML = "";
        const cards = [
            montarCardAqi(dadosMaisRecentes.livingRoom),
            montarCardUltimaMedicao("Temp. Sala", dadosMaisRecentes.livingRoom, campos.livingRoom.temperature, "°C"),
            montarCardUltimaMedicao("Temp. Quarto", dadosMaisRecentes.room, campos.room.temperature, "°C"),
            montarCardUltimaMedicao("Temp. Aquário", dadosMaisRecentes.aquarium, campos.aquarium.temperature, "°C"),
            montarCardUltimaMedicao("Umidade Sala", dadosMaisRecentes.livingRoom, campos.livingRoom.humidity, "%"),
            montarCardUltimaMedicao("Umidade Quarto", dadosMaisRecentes.room, campos.room.humidity, "%"),
        ];

        cards.forEach(card => recipiente.appendChild(criarCardResumo(card)));

        if (!cards.some(card => card.temValor)) {
            const mensagem = document.createElement("p");
            mensagem.className = "state-message";
            mensagem.innerText = `Sem resumo global disponível para ${dataSelecionada.replace(/-/g, "/")}.`;
            recipiente.replaceChildren(mensagem);
        }
    }

    function montarCardAqi(dados) {
        const resultado = window.ClimateAqi.calculate(dados);
        if (!resultado) {
            return {
                titulo: "AQI estimado",
                valor: "--",
                detalhePrincipal: "Sem dados suficientes",
                detalheSecundario: "Dominante: --",
                tendencia: "--",
                classe: "stable",
                temValor: false,
            };
        }

        const desatualizado = window.ClimateDataQuality?.estaDesatualizada?.(resultado.timestamp) || false;

        return {
            titulo: "AQI estimado",
            valor: String(resultado.aqi),
            detalhePrincipal: desatualizado ? `${resultado.category.label} · Desatualizado` : resultado.category.label,
            detalheSecundario: `Dominante: ${resultado.dominant.label} · Última leitura: ${new Date(resultado.timestamp).toLocaleString("pt-BR")}`,
            tendencia: desatualizado ? "Desatualizado" : resultado.category.label,
            classe: desatualizado || resultado.category.className !== "good" ? "down" : "stable",
            temValor: true,
        };
    }

    function montarCardUltimaMedicao(titulo, dados, campo, unidade) {
        const registro = obterUltimoRegistro(dados, campo);
        if (!registro) {
            return {
                titulo,
                valor: "--",
                detalhePrincipal: "Sem medição disponível",
                detalheSecundario: "--",
                tendencia: "--",
                classe: "stable",
                temValor: false,
            };
        }

        const dadosUltimoDia = ClimateData.filterDataByDays(dados || {}, 1, registro.data);
        const qualidade = window.ClimateDataQuality?.analisarSerie?.(dadosUltimoDia, campo) || null;

        return {
            titulo,
            valor: formatarValor(registro.valor, unidade),
            detalhePrincipal: `Última leitura: ${registro.data.replace(/-/g, "/")} · ${registro.horario}`,
            detalheSecundario: montarDetalheQualidadeAtual(qualidade),
            tendencia: "",
            classe: "stable",
            temValor: true,
        };
    }

    function montarDetalheQualidadeAtual(qualidade) {
        if (!deveExibirQualidade(qualidade)) return "";
        const cobertura = qualidade.leiturasEsperadas > 0 ? `${qualidade.coberturaPercentual.toFixed(0)}%` : "0%";
        return `${qualidade.rotuloEstado} · ${qualidade.leiturasValidas}/${qualidade.leiturasEsperadas} · ${cobertura}`;
    }

    function deveExibirQualidade(qualidade) {
        if (!qualidade) return false;
        return qualidade.nivel !== "adequada" || qualidade.coberturaPercentual < 99.5;
    }

    function criarCardResumo(card) {
        const elemento = document.createElement("article");
        elemento.className = "stats-card station-summary-card";
        const tendencia = card.tendencia
            ? `<span class="stats-card__trend stats-card__trend--${card.classe}">${card.tendencia}</span>`
            : "";
        const detalheSecundario = card.detalheSecundario
            ? `<span>${card.detalheSecundario}</span>`
            : "";
        elemento.innerHTML = `
            <div class="stats-card__header">
                <span class="stats-card__label">${card.titulo}</span>
                ${tendencia}
            </div>
            <strong class="stats-card__value">${card.valor}</strong>
            <div class="station-summary-card__meta">
                <span>${card.detalhePrincipal}</span>
                ${detalheSecundario}
            </div>
        `;
        return elemento;
    }

    function renderizarLinhaEstacoes() {
        const recipiente = document.getElementById("seasonTimeline");
        if (!recipiente) return;

        const estado = window.ClimateSeason?.getState?.();
        if (!estado) {
            recipiente.innerHTML = "";
            return;
        }

        recipiente.innerHTML = `
            <div class="season-timeline__track" aria-label="Progresso anual das estações">
                ${estado.estacoes.map(estacao => `
                    <span class="season-timeline__segment season-timeline__segment--${estacao.chave}">
                        <i>${estacao.nome}</i>
                    </span>
                `).join("")}
                <span class="season-timeline__marker" style="left: ${estado.progressoAno}%"></span>
            </div>
        `;
    }

    function renderizarResumoLua(dataSelecionada) {
        const recipiente = document.getElementById("moonSummary");
        if (!recipiente) return;

        const estado = window.ClimateMoon?.getState?.(dataSelecionada);
        if (!estado) {
            recipiente.innerHTML = "";
            return;
        }

        recipiente.innerHTML = `
            <span class="station-context-badge" title="A fase lunar segue a data escolhida no calendário.">Data consultada: ${dataSelecionada.replace(/-/g, "/")}</span>
            <div class="moon-summary__scene moon-summary__scene--${estado.fase.chave}" style="--moon-shadow: ${estado.sombra}%">
                <span class="moon-summary__orb" aria-hidden="true"></span>
            </div>
            <div class="moon-summary__content">
                <span>${estado.fase.nome}</span>
                <strong>${estado.iluminacao}% iluminada</strong>
            </div>
            <dl class="moon-summary__details">
                <div><dt>Idade</dt><dd>${estado.idade.toFixed(1)} dias</dd></div>
                <div><dt>Próx. cheia</dt><dd>${formatarDataCompleta(estado.proximaCheia)}</dd></div>
                <div><dt>Próx. nova</dt><dd>${formatarDataCompleta(estado.proximaNova)}</dd></div>
            </dl>
        `;
    }

    function criarSerie(nome, dados, campo, cor) {
        return { nome, data: dados, campo, cor };
    }

    function renderizarGraficoComparativo({
        canvasCtx: contextoCanvas,
        containerId: idRecipiente,
        chartInstances: instanciasGraficos,
        defaults: padroes,
        ui: interfaceUsuario,
        ensureChart: garantirGrafico,
        titulo,
        unidade,
        eixoY,
        series: seriesDados,
        selectedDate: dataSelecionada,
        mensagemVazia,
    }) {
        const id = contextoCanvas.canvas.id;
        window.ClimateUI.renderRollingPeriod(idRecipiente, dataSelecionada);
        const graficoExistente = instanciasGraficos[id];

        const seriesNormalizadas = seriesDados.map(serie => ({
            ...serie,
            pontos: extrairPontosSerie(serie.data, dataSelecionada, serie.campo),
        }));
        const chaves = [...new Set(seriesNormalizadas.flatMap(serie => serie.pontos.map(ponto => ponto.chave)))].sort();
        const temDados = seriesNormalizadas.some(serie => serie.pontos.length);

        if (!temDados) {
            if (graficoExistente) {
                window.ClimateChartSync?.desregistrar(graficoExistente);
                graficoExistente.destroy();
            }
            delete instanciasGraficos[id];
            contextoCanvas.clearRect(0, 0, contextoCanvas.canvas.width, contextoCanvas.canvas.height);
            interfaceUsuario.renderChartMessage(idRecipiente, mensagemVazia);
            return;
        }

        if (!window.Chart) {
            interfaceUsuario.renderChartMessage(idRecipiente, "Carregando gráfico...", "loading");
            if (typeof garantirGrafico === "function") garantirGrafico()?.catch(() => {});
            return;
        }

        interfaceUsuario.clearChartMessage(idRecipiente);
        const rotulos = chaves.map((chave, indice) => (
            indice === 0 || chave.slice(0, 10) !== chaves[indice - 1].slice(0, 10)
                ? `${chave.slice(8, 10)}/${chave.slice(5, 7)} ${chave.slice(11)}`
                : chave.slice(11)
        ));
        const opcoes = ClimateCharts.mergeDeep(padroes, {
            plugins: {
                legend: {
                    display: true,
                    labels: { color: cores.text, boxWidth: 10, boxHeight: 10 },
                },
                tooltip: {
                    itemSort: (a, b) => {
                        const valorA = Number(a.parsed.y);
                        const valorB = Number(b.parsed.y);
                        if (!Number.isFinite(valorA)) return 1;
                        if (!Number.isFinite(valorB)) return -1;
                        return valorB - valorA;
                    },
                    callbacks: {
                        title: itens => {
                            const chave = chaves[itens[0]?.dataIndex];
                            return chave ? `${chave.slice(8, 10)}/${chave.slice(5, 7)} ${chave.slice(11)}` : "--";
                        },
                        label: contexto => {
                            const valor = Number(contexto.parsed.y);
                            const formatado = Number.isFinite(valor) ? valor.toFixed(2) : "--";
                            return `${contexto.dataset.label}: ${formatado}${unidade}`;
                        }
                    }
                }
            },
            scales: {
                y: {
                    title: {
                        display: true,
                        text: eixoY,
                        color: cores.text,
                        font: { size: 11 },
                    },
                    ticks: {
                        callback: valor => `${Number(valor).toFixed(unidade === "%" ? 0 : 1)}${unidade}`,
                    },
                },
            },
        });

        const dadosAtualizados = {
            labels: rotulos,
            datasets: seriesNormalizadas.map(serie => {
                const mapa = new Map(serie.pontos.map(ponto => [ponto.chave, ponto.valor]));
                return {
                    label: serie.nome,
                    data: chaves.map(chave => mapa.get(chave) ?? null),
                    borderColor: serie.cor,
                    backgroundColor: `${serie.cor}22`,
                    borderWidth: 2,
                    fill: false,
                    tension: 0.35,
                    pointRadius: 0,
                    pointHitRadius: 18,
                    pointHoverRadius: 5,
                };
            }),
        };
        const grafico = graficoExistente || new Chart(contextoCanvas, {
            type: "line",
            data: dadosAtualizados,
            options: opcoes,
        });
        if (graficoExistente) {
            window.ClimateChartSync?.desregistrar(grafico);
            grafico.data = dadosAtualizados;
            grafico.options = opcoes;
            grafico.update("none");
        }
        grafico.$comparisonTitle = titulo;
        grafico.$chavesSincronizacao = chaves.map(chave => chave.replace(" ", "T"));
        window.ClimateChartSync?.registrar(grafico, "estacao");
        instanciasGraficos[id] = grafico;
    }

    function extrairPontosSerie(dados, dataSelecionada, campo) {
        const filtrado = ClimateData.filtrarDadosGrafico(dados || {}, dataSelecionada);
        const pontosPorChave = new Map();

        for (const dataFirebase of Object.keys(filtrado).sort((a, b) => ClimateData.parseFirebaseDate(a) - ClimateData.parseFirebaseDate(b))) {
            const dadosData = filtrado[dataFirebase];
            if (!dadosData || typeof dadosData !== "object") continue;

            for (const horario of Object.keys(dadosData).sort()) {
                const valores = obterValoresDoHorario(dadosData[horario], campo);
                if (!valores.length) continue;

                const chave = `${formatarDataOrdenavel(dataFirebase)} ${formatarHorario(horario)}`;
                pontosPorChave.set(chave, media(valores));
            }
        }

        return [...pontosPorChave.entries()].map(([chave, valor]) => ({ chave, valor }));
    }

    function obterUltimoRegistro(dados, campo) {
        const agora = new Date();
        const datas = Object.keys(dados || {}).sort((a, b) => {
            const chaveA = formatarDataOrdenavel(a);
            const chaveB = formatarDataOrdenavel(b);
            return chaveA < chaveB ? 1 : chaveA > chaveB ? -1 : 0;
        });
        let ultimo = null;
        let ultimaData = null;

        for (const dataFirebase of datas) {
            const dataOrdenavel = formatarDataOrdenavel(dataFirebase);
            if (ultimo && dataOrdenavel !== ultimaData) break;
            const dadosData = dados[dataFirebase];
            if (!dadosData || typeof dadosData !== "object") continue;

            for (const horario of Object.keys(dadosData)) {
                const valores = obterValoresDoHorario(dadosData[horario], campo);
                if (!valores.length) continue;
                if (!ClimateData.isValidPastReading(dataFirebase, horario, agora)) continue;

                const chave = `${dataOrdenavel} ${formatarHorario(horario)}`;
                const valor = valores[valores.length - 1];
                if (!ultimo || chave > ultimo.chave) {
                    ultimo = {
                        chave,
                        valor,
                        data: dataFirebase,
                        horario: formatarHorario(horario),
                    };
                    ultimaData = dataOrdenavel;
                }
            }
        }

        return ultimo;
    }

    function obterValoresDoHorario(dadosHorario, campo) {
        const valores = [];
        if (!dadosHorario || typeof dadosHorario !== "object") return valores;

        for (const item of Object.values(dadosHorario)) {
            if (!item || typeof item !== "object") continue;
            const valor = ClimateData.normalizeMeasurementValue(campo, item[campo]);
            if (valor !== null) valores.push(valor);
        }

        return valores;
    }

    function formatarDataOrdenavel(dataFirebase) {
        const [dia, mes, ano] = String(dataFirebase || "").split("-");
        return `${ano}-${mes}-${dia}`;
    }

    function formatarHorario(horarioFirebase) {
        const [hora, minuto = "0"] = String(horarioFirebase || "").split("-");
        return `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`;
    }

    function formatarValor(valor, unidade) {
        return Number.isFinite(valor) ? `${valor.toFixed(2)}${unidade}` : "--";
    }

    function formatarDataCompleta(dados) {
        return `${String(dados.getDate()).padStart(2, "0")}/${String(dados.getMonth() + 1).padStart(2, "0")}/${dados.getFullYear()}`;
    }

    function media(valores) {
        return valores.reduce((soma, valor) => soma + valor, 0) / valores.length;
    }

    const botaoLocalizacao = document.getElementById("environmentLocationButton");
    const feedbackLocalizacao = document.getElementById("stationLocationFeedback");
    const botaoCoordenadas = document.getElementById("stationCoordinatesToggle");
    const painelCoordenadas = document.getElementById("stationCoordinates");

    function alternarEntradaCoordenadas(aberta, focar = false) {
        if (!botaoCoordenadas || !painelCoordenadas) return;
        painelCoordenadas.hidden = !aberta;
        botaoCoordenadas.setAttribute("aria-expanded", String(aberta));
        botaoCoordenadas.textContent = aberta ? "Ocultar coordenadas" : "Informar coordenadas";
        if (focar) painelCoordenadas.querySelector("input")?.focus();
    }

    const limparEntradaCoordenadas = window.BrowserLocationService?.configurarEntrada?.(painelCoordenadas, consultarClimaExterno);
    botaoLocalizacao?.addEventListener("click", () => consultarClimaExterno());
    botaoCoordenadas?.addEventListener("click", () => alternarEntradaCoordenadas(painelCoordenadas.hidden, painelCoordenadas.hidden));

    window.EstacaoView = {
        iniciarSessao: () => { sessaoAtiva = true; },
        encerrarSessao: () => {
            sessaoAtiva = false;
            geracaoConsultaExterna++;
            dadosExternosAtuais = null;
            pontoConsultaClima = null;
            fusoMapaSolar = undefined;
            dataEstacaoIso = undefined;
            atualizarMapaSolar();
            window.SolarView?.limparFaixa?.();
            limparEntradaCoordenadas?.();
            alternarEntradaCoordenadas(false);
            ultimosDadosInternos = null;
            estadoConsultaExterna = "ocioso";
            mensagemConsultaExterna = "";
            renderizarInsightsAmbientais({});
            renderizarClimaExterno();
        },
        render: renderizar,
        renderSummary: renderizarResumoGlobal,
        obterDadosExternosAtuais: () => dadosExternosAtuais,
        obterPontoConsultaClima: () => pontoConsultaClima,
    };
})();
