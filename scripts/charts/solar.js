'use strict';

(function () {
    const ALIASES_CAMPOS_SOLARES = {
        dawn: {
            hours: ["HoraAmanhecer", "HourAmanhecer"],
            minutes: ["MinuteAmanhecer", "MinutoAmanhecer"],
        },
        sunrise: {
            hours: ["HourNascerDoSol", "HoraNascerDoSol"],
            minutes: ["MinuteNascerDoSol", "MinutoNascerDoSol"],
        },
        sunset: {
            hours: ["HoraPorDoSol", "HourPorDoSol"],
            minutes: ["MinutePorDoSol", "MinutoPorDoSol"],
        },
        dusk: {
            hours: ["HourAnoitecer", "HoraAnoitecer"],
            minutes: ["MinuteAnoitecer", "MinutoAnoitecer"],
        },
        zenith: {
            hours: ["HoraZenite", "HourZenith", "HoraZenith", "HourZenite", "HoraZênite"],
            minutes: ["MinuteZenite", "MinutoZenite", "MinuteZenith", "MinutoZenith", "MinutoZênite"],
        },
    };

    function obterValorNumero(item, nomes) {
        for (const nome of nomes) {
            const valor = Number(item[nome]);
            if (Number.isFinite(valor)) return valor;
        }
        return null;
    }

    function lerHorarioSegundos(item, nomesHora, nomesMinuto) {
        const hora = obterValorNumero(item, nomesHora);
        const minuto = obterValorNumero(item, nomesMinuto) || 0;
        if (hora == null) return null;
        return hora * 3600 + minuto * 60;
    }

    function temCamposSolares(item) {
        return item &&
            typeof item === "object" &&
            (
                temAlgumAlias(item, ALIASES_CAMPOS_SOLARES.sunrise.hours) ||
                temAlgumAlias(item, ALIASES_CAMPOS_SOLARES.dawn.hours)
            );
    }

    function lerSegundosEventosSolares(item) {
        if (!item) return null;

        const amanhecerSolar = lerHorarioSegundosPorAlias(item, ALIASES_CAMPOS_SOLARES.dawn);
        const nascerSolar = lerHorarioSegundosPorAlias(item, ALIASES_CAMPOS_SOLARES.sunrise);
        const porSolar = lerHorarioSegundosPorAlias(item, ALIASES_CAMPOS_SOLARES.sunset);
        const anoitecerSolar = lerHorarioSegundosPorAlias(item, ALIASES_CAMPOS_SOLARES.dusk);
        const zeniteDosDados = lerHorarioSegundosPorAlias(item, ALIASES_CAMPOS_SOLARES.zenith);

        if ([amanhecerSolar, nascerSolar, porSolar, anoitecerSolar].some(valor => valor == null)) return null;

        return {
            dawn: amanhecerSolar,
            sunrise: nascerSolar,
            zenith: zeniteDosDados != null ? zeniteDosDados : nascerSolar + ((porSolar - nascerSolar) / 2),
            sunset: porSolar,
            dusk: anoitecerSolar,
        };
    }

    function lerHorarioSegundosPorAlias(item, apelidos) {
        return lerHorarioSegundos(item, apelidos.hours, apelidos.minutes);
    }

    function temAlgumAlias(item, nomes) {
        return nomes.some(nome => item[nome] != null);
    }

    function obterPrimeiroItemData(dados, dataReferencia) {
        const dadosData = dados[dataReferencia];
        if (!dadosData || typeof dadosData !== "object") return null;
        for (const chave of Object.keys(dadosData).sort().reverse()) {
            const item = dadosData[chave];
            if (!item || typeof item !== "object") continue;
            if (temCamposSolares(item)) {
                return item;
            }
            for (const chaveAninhada of Object.keys(item).sort().reverse()) {
                const itemAninhado = item[chaveAninhada];
                if (temCamposSolares(itemAninhado)) return itemAninhado;
            }
        }
        return null;
    }

    function obterEventosSolaresDataSelecionada(dados, dataSelecionada) {
        const item = dataSelecionada ? obterPrimeiroItemData(dados, dataSelecionada) : null;
        const segundosEventos = lerSegundosEventosSolares(item);
        if (!segundosEventos) return null;

        return {
            date: dataSelecionada,
            dawn: ClimateData.secondsToHours(segundosEventos.dawn),
            sunrise: ClimateData.secondsToHours(segundosEventos.sunrise),
            zenith: ClimateData.secondsToHours(segundosEventos.zenith),
            sunset: ClimateData.secondsToHours(segundosEventos.sunset),
            dusk: ClimateData.secondsToHours(segundosEventos.dusk)
        };
    }

    function obterDadosNascerPorSol(dados) {
        const datas = [], horariosNascer = [], horariosPor = [], horariosAmanhecer = [], horariosAnoitecer = [];

        for (const dataReferencia of Object.keys(dados).sort((a,b) => ClimateData.parseFirebaseDate(a)-ClimateData.parseFirebaseDate(b))) {
            const item = obterPrimeiroItemData(dados, dataReferencia);
            const segundosEventos = lerSegundosEventosSolares(item);
            if (!segundosEventos) continue;

            datas.push(dataReferencia);
            horariosNascer.push(segundosEventos.sunrise);
            horariosPor.push(segundosEventos.sunset);
            horariosAmanhecer.push(segundosEventos.dawn);
            horariosAnoitecer.push(segundosEventos.dusk);
        }
        return { dates: datas, sunriseTimes: horariosNascer, sunsetTimes: horariosPor, amanhecerTimes: horariosAmanhecer, anoitecerTimes: horariosAnoitecer };
    }

    function rotuloDica(contexto) {
        return `${contexto.dataset.label || ""}: ${ClimateData.formatTime(contexto.raw)}`;
    }

    function ordenarTooltipPorPosicaoVisual(a, b) {
        const pixelA = obterPixelTooltip(a);
        const pixelB = obterPixelTooltip(b);

        if (Number.isFinite(pixelA) && Number.isFinite(pixelB)) {
            return pixelA - pixelB;
        }

        const valorA = Number(a.parsed?.y);
        const valorB = Number(b.parsed?.y);
        if (!Number.isFinite(valorA)) return 1;
        if (!Number.isFinite(valorB)) return -1;
        return valorB - valorA;
    }

    function obterPixelTooltip(contexto) {
        const serieGrafico = contexto.chart?.data?.datasets?.[contexto.datasetIndex];
        const escala = contexto.chart?.scales?.[serieGrafico?.yAxisID || "y"];
        const valor = Number(contexto.parsed?.y);
        if (!escala || !Number.isFinite(valor)) return null;
        return escala.getPixelForValue(valor);
    }

    function obterOpcoesHistoricoSolar({ legend: legenda = true, tickSize: tamanhoMarcador = 11, labelSize: tamanhoRotulo = 11, defaults: padroes, colors: cores } = {}) {
        return {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 600 },
            interaction: {
                mode: 'index',
                intersect: false,
                axis: 'x'
            },
            hover: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    display: legenda,
                    position: 'top',
                    labels: { color: cores.text, font: { size: tamanhoRotulo }, boxWidth: 12, padding: 16 }
                },
                tooltip: {
                    ...padroes.plugins.tooltip,
                    mode: "index",
                    intersect: false,
                    itemSort: ordenarTooltipPorPosicaoVisual,
                    callbacks: { label: rotuloDica }
                }
            },
            scales: {
                x: {
                    grid:  { color: cores.grid, drawBorder: false },
                    ticks: { color: cores.text, font: { size: tamanhoMarcador }, maxRotation: 45 }
                },
                yLeft: {
                    type: "linear", position: "right",
                    min: 4, max: 7,
                    grid: { color: cores.grid, drawBorder: false },
                    ticks: { callback: ClimateData.formatTime, color: cores.text, font: { size: tamanhoMarcador } }
                },
                yRight: {
                    type: "linear", position: "left",
                    min: 17, max: 21,
                    grid: { drawOnChartArea: false },
                    ticks: { callback: ClimateData.formatTime, color: cores.text, font: { size: tamanhoMarcador } }
                }
            }
        };
    }

    function criarGraficoNascerPorSol({ data: dados, ctx: contextoDesenho, existingChart: graficoExistente, defaults: padroes, colors: cores, onEmpty: aoEstarVazio }) {
        const { dates: datas, sunriseTimes: horariosNascer, sunsetTimes: horariosPor, amanhecerTimes: horariosAmanhecer, anoitecerTimes: horariosAnoitecer } = obterDadosNascerPorSol(dados);
        const datasFormatadas = datas.map(d => d.replace(/-/g, "/"));
        const remapear = (listaValores, i1, i2, o1, o2) => listaValores.map(t => ClimateData.mapRange(t, i1, i2, o1, o2));

        const graficoAtivo = graficoExistente?.canvas === contextoDesenho.canvas ? graficoExistente : null;

        if (!datas.length) {
            graficoAtivo?.destroy();
            if (aoEstarVazio) aoEstarVazio();
            return null;
        }

        const dadosAtualizados = {
            labels: datasFormatadas,
            datasets: [
                { label: "Amanhecer",     yAxisID: "yLeft",  data: remapear(horariosAmanhecer,14400,25200,4,7),  borderColor: "#fde68a", backgroundColor: "transparent", tension: 0.4, borderWidth: 2, pointRadius: 0, pointHitRadius: 18, pointHoverRadius: 6, order: 1 },
                { label: "Nascer do sol", yAxisID: "yLeft",  data: remapear(horariosNascer,  14400,25200,4,7),  borderColor: "#fb923c", backgroundColor: "transparent", tension: 0.4, borderWidth: 2, pointRadius: 0, pointHitRadius: 18, pointHoverRadius: 6, order: 2 },
                { label: "Pôr do sol",    yAxisID: "yRight", data: remapear(horariosPor,   61200,75600,17,21), borderColor: "#f87171", backgroundColor: "transparent", tension: 0.4, borderWidth: 2, pointRadius: 0, pointHitRadius: 18, pointHoverRadius: 6, order: 3 },
                { label: "Anoitecer",     yAxisID: "yRight", data: remapear(horariosAnoitecer,61200,75600,17,21), borderColor: "#818cf8", backgroundColor: "transparent", tension: 0.4, borderWidth: 2, pointRadius: 0, pointHitRadius: 18, pointHoverRadius: 6, order: 4 }
            ]
        };
        const opcoes = obterOpcoesHistoricoSolar({ defaults: padroes, colors: cores });
        if (graficoAtivo) {
            graficoAtivo.data = dadosAtualizados;
            graficoAtivo.options = opcoes;
            graficoAtivo.update("none");
            return graficoAtivo;
        }
        return new Chart(contextoDesenho, { type: "line", data: dadosAtualizados, options: opcoes });
    }

    const corNoite = "rgba(15, 23, 42, 0.72)";
    const simboloSol = "☀︎";

    function obterFaixasDia({ dawn, sunrise, sunset, dusk }) {
        return [
            [0, dawn, [corNoite]],
            [dawn, sunrise, ["rgba(148, 163, 184, 0.24)", "rgba(251, 191, 36, 0.22)"]],
            [sunrise, sunset, ["rgba(251, 191, 36, 0.20)", "rgba(254, 240, 138, 0.38)", "rgba(251, 191, 36, 0.20)"]],
            [sunset, dusk, ["rgba(251, 146, 60, 0.24)", "rgba(129, 140, 248, 0.18)"]],
            [dusk, 24, [corNoite]],
        ];
    }

    const pluginFundoDiaSolar = {
        id: "solarDayBackground",
        beforeDatasetsDraw(grafico) {
            const horarios = grafico.$solarDayTimes;
            const escalaX = grafico.scales.x;
            const areaDesenho = grafico.chartArea;
            if (!horarios || !escalaX || !areaDesenho) return;

            const contextoDesenho = grafico.ctx;
            const zeniteX = escalaX.getPixelForValue(horarios.zenith);

            contextoDesenho.save();
            for (const [inicio, fim, cores] of obterFaixasDia(horarios)) {
                const x = escalaX.getPixelForValue(inicio);
                const finalX = escalaX.getPixelForValue(fim);
                if (finalX <= x) continue;
                if (cores.length === 1) {
                    contextoDesenho.fillStyle = cores[0];
                } else {
                    const gradiente = contextoDesenho.createLinearGradient(x, 0, finalX, 0);
                    cores.forEach((cor, indice) => gradiente.addColorStop(indice / (cores.length - 1), cor));
                    contextoDesenho.fillStyle = gradiente;
                }
                contextoDesenho.fillRect(x, areaDesenho.top, finalX - x, areaDesenho.bottom - areaDesenho.top);
            }

            contextoDesenho.strokeStyle = "rgba(251, 191, 36, 0.35)";
            contextoDesenho.lineWidth = 1;
            contextoDesenho.beginPath();
            contextoDesenho.moveTo(zeniteX, areaDesenho.top);
            contextoDesenho.lineTo(zeniteX, areaDesenho.bottom);
            contextoDesenho.stroke();
            contextoDesenho.restore();
        },
        afterDatasetsDraw(grafico) {
            const hora = grafico.$horaSolarAtual;
            if (!Number.isFinite(hora) || !grafico.chartArea || !grafico.isDatasetVisible(0)) return;
            const x = grafico.scales.x.getPixelForValue(hora);
            const ponto = grafico.getDatasetMeta(0).dataset?.interpolate({ x }, "x");
            if (!ponto || !Number.isFinite(ponto.y)) return;
            const y = Math.min(grafico.chartArea.bottom - 9, ponto.y);
            const ctx = grafico.ctx;
            ctx.save();
            ctx.font = '22px "Segoe UI Symbol", system-ui';
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#0b1120";
            ctx.fillStyle = "#facc15";
            ctx.strokeText(simboloSol, x, y);
            ctx.fillText(simboloSol, x, y);
            ctx.restore();
        },
    };

    function atualizarFaixaSolar(faixa, eventos) {
        if (!faixa) return;
        faixa.hidden = !eventos;
        if (!eventos) return;
        if (!faixa.firstElementChild) {
            const marcas = Array.from({ length: 25 }, (_, hora) =>
                `<span style="--posicao: ${hora / 24 * 100}%">${hora}</span>`
            ).join("");
            faixa.innerHTML = `
                <div class="solar-day-strip__hours" aria-hidden="true">${marcas}</div>
                <div class="solar-day-strip__bar" role="img" aria-label="Faixa de 24 horas com noite, crepúsculo e luz do dia">
                    <span class="solar-day-strip__sun" aria-hidden="true" hidden>${simboloSol}</span>
                </div>
                <p class="solar-day-strip__now" hidden></p>`;
        }
        const pontos = obterFaixasDia(eventos).flatMap(([inicio, fim, cores]) => {
            if (cores.length === 1) return [`${cores[0]} ${inicio / 24 * 100}% ${fim / 24 * 100}%`];
            return cores.map((cor, indice) => `${cor} ${(inicio + (fim - inicio) * indice / (cores.length - 1)) / 24 * 100}%`);
        });
        faixa.style.setProperty("--faixas-sol", `linear-gradient(to right, ${pontos.join(", ")})`);
    }

    function atualizarMarcadorSolar(grafico, agora) {
        const relogio = grafico.$relogioSolar;
        if (!relogio) return false;
        const horario = relogio.data.format(agora) === relogio.dia ? relogio.hora.format(agora) : "";
        const [horas, minutos] = horario.split(":").map(Number);
        const valor = horario ? horas + minutos / 60 : null;
        const mudou = grafico.$horaSolarAtual !== valor;
        grafico.$horaSolarAtual = valor;

        const faixa = relogio.faixa;
        if (faixa) {
            faixa.style.setProperty("--posicao-sol", `${valor / 24 * 100}%`);
            faixa.querySelector(".solar-day-strip__sun").hidden = !horario;
            const texto = faixa.querySelector(".solar-day-strip__now");
            texto.hidden = !horario;
            texto.textContent = horario ? `Agora · ${horario}` : "";
        }
        return mudou;
    }

    function atualizarRelogiosSolares(agora = new Date()) {
        for (const grafico of Object.values(window.Chart?.instances || {})) {
            if (grafico.canvas?.isConnected && atualizarMarcadorSolar(grafico, agora)) grafico.draw();
        }
    }

    function obterOpcoesSolarDia({ tickSize: tamanhoMarcador = 11, labelSize: tamanhoRotulo = 11, defaults: padroes, colors: cores } = {}) {
        registrarPosicionadorTooltipSolar();

        return {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 600 },
            interaction: {
                mode: "nearest",
                intersect: true
            },
            hover: {
                mode: "nearest",
                intersect: true
            },
            plugins: {
                legend: {
                    display: true,
                    position: "top",
                    labels: { color: cores.text, font: { size: tamanhoRotulo }, boxWidth: 12, padding: 16 }
                },
                tooltip: {
                    ...padroes.plugins.tooltip,
                    mode: "nearest",
                    intersect: true,
                    position: "solarEvent",
                    filter: contexto => contexto.dataset.label === "Eventos solares",
                    callbacks: {
                        title: itens => itens[0]?.raw?.label || "",
                        label: contexto => {
                            const bruto = contexto.raw;
                            return bruto && bruto.timeLabel ? bruto.timeLabel : ClimateData.formatTime(contexto.parsed.x);
                        }
                    }
                }
            },
            scales: {
                x: {
                    type: "linear",
                    min: 0,
                    max: 24,
                    grid: { color: "rgba(99,132,200,0.13)", drawBorder: false },
                    ticks: {
                        stepSize: 2,
                        color: cores.text,
                        font: { size: tamanhoMarcador },
                        callback: valor => `${valor}h`
                    }
                },
                y: {
                    min: 0,
                    max: 1.12,
                    grid: { color: "rgba(99,132,200,0.10)", drawBorder: false },
                    ticks: { display: false }
                }
            }
        };
    }

    function obterOpcoesPontosEventosSolares() {
        const movel = !!window.matchMedia?.("(max-width: 640px)")?.matches;
        return {
            pointRadius: movel ? 7 : 5,
            pointHitRadius: movel ? 24 : 18,
            pointHoverRadius: movel ? 9 : 7,
        };
    }

    function registrarPosicionadorTooltipSolar() {
        const posicionadores = window.Chart?.Tooltip?.positioners;
        if (!posicionadores || posicionadores.solarEvent) return;

        posicionadores.solarEvent = function (elementos, posicaoEvento) {
            const elementoEvento = elementos.find(item => {
                const serieGrafico = this.chart?.data?.datasets?.[item.datasetIndex];
                return serieGrafico?.label === "Eventos solares";
            }) || elementos[0];

            return elementoEvento?.element?.tooltipPosition?.() || posicaoEvento;
        };
    }

    function formatarDuracaoDia(eventos) {
        const duracaoSegundos = Number(eventos?.daylightDuration);
        if (Number.isFinite(duracaoSegundos) && duracaoSegundos > 0) {
            return formatarTotalMinutos(Math.round(duracaoSegundos / 60));
        }

        const nascer = Number(eventos?.sunrise);
        const por = Number(eventos?.sunset);
        if (!Number.isFinite(nascer) || !Number.isFinite(por) || por < nascer) return null;

        return formatarTotalMinutos(Math.round((por - nascer) * 60));
    }

    function formatarTotalMinutos(totalMinutos) {
        const horas = Math.floor(totalMinutos / 60);
        const minutos = totalMinutos % 60;
        return `${horas}h${String(minutos).padStart(2, "0")}`;
    }

    async function calcularCicloLocal(origem, dia, fusoHorario) {
        const { latitude, longitude } = origem || {};
        if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
            || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;

        const dataLocal = new Intl.DateTimeFormat("sv-SE", { timeZone: fusoHorario, dateStyle: "short" });
        const data = dia || dataLocal.format(new Date());
        const referencia = Date.parse(`${data}T12:00:00Z`) - longitude * 240000;
        if (!Number.isFinite(referencia)) return null;

        try {
            await window.ClimateAssets.carregarScriptUmaVez(
                "https://cdn.jsdelivr.net/npm/suncalc@1.9.0/suncalc.js", () => !!window.SunCalc
            );
        } catch (erro) {
            window.ClimateDiagnostics?.depurar("Falha ao carregar o cálculo solar local.", erro);
            return null;
        }

        const horaLocal = new Intl.DateTimeFormat("pt-BR", {
            timeZone: fusoHorario, hourCycle: "h23", hour: "2-digit", minute: "2-digit",
        });
        const horaDecimal = instante => {
            const [hora, minuto] = horaLocal.format(instante).split(":").map(Number);
            return hora + minuto / 60;
        };
        for (const ajuste of [0, -86400000, 86400000]) {
            const { dawn, sunrise, solarNoon, sunset, dusk } = window.SunCalc.getTimes(new Date(referencia + ajuste), latitude, longitude);
            if (dataLocal.format(solarNoon) !== data) continue;
            const instantes = [Number(sunrise), Number(solarNoon), Number(sunset)];
            if (!instantes.every(Number.isFinite) || !(sunrise < solarNoon && solarNoon < sunset)) return null;
            const [nascer, meioDia, por] = instantes.map(horaDecimal);
            if (!(nascer <= meioDia && meioDia <= por)) return null;
            return {
                dia: data,
                instantes,
                eventos: {
                    dawn: Number.isFinite(+dawn) && dataLocal.format(dawn) === data ? horaDecimal(dawn) : 0,
                    sunrise: nascer,
                    zenith: meioDia,
                    sunset: por,
                    dusk: Number.isFinite(+dusk) && dataLocal.format(dusk) === data ? horaDecimal(dusk) : 24,
                    daylightDuration: (sunset - sunrise) / 1000,
                },
            };
        }
        return null;
    }

    function criarGraficoSolarDia({ data: dados, selectedDate: dataSelecionada, ctx: contextoDesenho, existingChart: graficoExistente, defaults: padroes, colors: cores, onEmpty: aoEstarVazio, eventos = obterEventosSolaresDataSelecionada(dados, dataSelecionada), dia = dataSelecionada?.split("-").reverse().join("-"), fusoHorario }) {
        const graficoAtivo = graficoExistente?.canvas === contextoDesenho.canvas ? graficoExistente : null;
        const faixa = contextoDesenho.canvas.closest?.(".chart-card")?.querySelector(".solar-day-strip");
        atualizarFaixaSolar(faixa, eventos);

        if (!eventos) {
            graficoAtivo?.destroy();
            if (aoEstarVazio) aoEstarVazio();
            return null;
        }

        const pontosLuzDiurna = [
            { x: 0, y: 0 },
            { x: eventos.dawn, y: 0.08, label: "Amanhecer", timeLabel: ClimateData.formatTime(eventos.dawn) },
            { x: eventos.sunrise, y: 0.52, label: "Nascer do sol", timeLabel: ClimateData.formatTime(eventos.sunrise) },
            { x: eventos.zenith, y: 1, label: "Meio-dia solar", timeLabel: ClimateData.formatTime(eventos.zenith) },
            { x: eventos.sunset, y: 0.52, label: "Pôr do sol", timeLabel: ClimateData.formatTime(eventos.sunset) },
            { x: eventos.dusk, y: 0.08, label: "Anoitecer", timeLabel: ClimateData.formatTime(eventos.dusk) },
            { x: 24, y: 0 }
        ];
        const pontosEventos = [
            pontosLuzDiurna[1],
            pontosLuzDiurna[2],
            pontosLuzDiurna[3],
            pontosLuzDiurna[4],
            pontosLuzDiurna[5]
        ];

        const configuracao = {
            type: "line",
            data: {
                datasets: [
                    {
                        label: "Luz do dia",
                        data: pontosLuzDiurna,
                        borderColor: "#facc15",
                        backgroundColor: "rgba(250, 204, 21, 0.22)",
                        fill: true,
                        tension: 0.42,
                        pointRadius: 0,
                        pointHitRadius: 0,
                        pointHoverRadius: 0,
                        order: 2
                    },
                    {
                        type: "scatter",
                        label: "Eventos solares",
                        data: pontosEventos,
                        borderColor: "#f8fafc",
                        backgroundColor: ["#fde68a", "#fb923c", "#facc15", "#f87171", "#818cf8"],
                        pointBorderColor: "#0b1120",
                        pointBorderWidth: 2,
                        ...obterOpcoesPontosEventosSolares(),
                        order: 1
                    }
                ]
            },
            options: obterOpcoesSolarDia({ defaults: padroes, colors: cores }),
            plugins: [pluginFundoDiaSolar]
        };
        const grafico = graficoAtivo || new Chart(contextoDesenho, configuracao);

        if (graficoAtivo) {
            grafico.data = configuracao.data;
            grafico.options = configuracao.options;
        }
        grafico.$solarDayTimes = eventos;
        grafico.$relogioSolar = dia ? {
            dia, faixa,
            data: new Intl.DateTimeFormat("sv-SE", { timeZone: fusoHorario, dateStyle: "short" }),
            hora: new Intl.DateTimeFormat("pt-BR", { timeZone: fusoHorario, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }),
        } : null;
        atualizarMarcadorSolar(grafico, new Date());
        if (graficoAtivo) grafico.update("none");
        else grafico.draw?.();
        return grafico;
    }

    window.ClimateSolar = {
        createSunriseSunsetChart: criarGraficoNascerPorSol,
        createSolarTodayChart: criarGraficoSolarDia,
        getSolarEventsForSelectedDate: obterEventosSolaresDataSelecionada,
        formatarDuracaoDia,
        getSunHistoryOptions: obterOpcoesHistoricoSolar,
        getSolarTodayOptions: obterOpcoesSolarDia,
        getSolarEventPointOptions: obterOpcoesPontosEventosSolares,
        solarDayBackgroundPlugin: pluginFundoDiaSolar,
        atualizarRelogiosSolares,
        calcularCicloLocal,
    };
})();
