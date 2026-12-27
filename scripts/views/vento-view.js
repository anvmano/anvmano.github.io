'use strict';

(function () {
    const vento = window.ClimateVento;
    const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
    const velocidade = valor => Number.isFinite(valor) ? `${numero.format(valor)} km/h` : "Indisponível";

    function origem(item) {
        if (vento.beaufort(item.velocidadeVento) === 0) return "Calmaria";
        const setor = vento.direcao(item.direcaoVento);
        return setor ? `Vento de ${setor.nome} · ${setor.graus}°` : "Direção indisponível";
    }

    function bussola(atual) {
        const setor = vento.direcao(atual.direcaoVento);
        const seta = setor && vento.beaufort(atual.velocidadeVento) !== 0
            ? `<g transform="rotate(${setor.graus} 60 60)"><path fill="currentColor" d="M60 23 69 65 60 60 51 65Z"/><path fill="#8290a6" d="M60 92 69 65 60 60 51 65Z"/></g>` : "";
        return `<svg class="wind-dial" viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="40" fill="none" stroke="currentColor" stroke-opacity=".35"/>
            ${Array.from({ length: 16 }, (_, i) => `<path transform="rotate(${i * 22.5} 60 60)" d="M60 20v${i % 4 ? 4 : 8}" stroke="currentColor"/>`).join("")}
            ${seta}<circle cx="60" cy="60" r="3" fill="white"/>
            <text x="60" y="13">N</text><text x="110" y="64">E</text><text x="60" y="116">S</text><text x="10" y="64">O</text>
        </svg>`;
    }

    function rosa(resumo, historico) {
        const { setores, predominantes, direcoes, calmarias } = resumo;
        const contagem = `${direcoes} horários com direção e vento · ${calmarias} em calmaria`;
        if (!direcoes) return `<p>${contagem}</p>`;
        const pico = Math.max(...setores.map(item => item.quantidade));
        const barras = setores.map(({ sigla, quantidade }, i) => {
            const angulo = i * 22.5;
            const rad = angulo * Math.PI / 180;
            const r = 78 * quantidade / pico;
            return `<path transform="rotate(${angulo} 110 110)" d="M110 110 l-${r * .175} -${r} h${r * .35}Z" fill="currentColor"/>
                <text x="${110 + 95 * Math.sin(rad)}" y="${114 - 95 * Math.cos(rad)}">${sigla}</text>`;
        }).join("");
        return `<div class="wind-rose"><svg class="wind-dial" viewBox="0 0 220 220" aria-hidden="true">
            ${[26, 52, 78].map(r => `<circle cx="110" cy="110" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".3"/>`).join("")}
            ${barras}</svg><div><strong>${historico ? "Setores mais frequentes" : "Origem predominante"} · ${predominantes.join(", ")}</strong>
            <p>${contagem}</p>${setores.filter(s => s.quantidade).map(s => `${s.sigla} ${numero.format(s.percentual)}%`).join(" · ")}</div></div>`;
    }

    function detalheDia(dia) {
        const setor = vento.direcao(dia.direcaoVentoDominante);
        const dominante = vento.beaufort(dia.velocidadeVentoMaxima) === 0 ? "Calmaria"
            : setor ? `${setor.nome} (${setor.graus}°)` : "Indisponível";
        return `Vento máximo ${velocidade(dia.velocidadeVentoMaxima)} · Rajada máxima ${velocidade(dia.rajadaVentoMaxima)} · Direção predominante ${dominante}`;
    }

    function previsao(dias = []) {
        if (!dias.length) return "<p>Previsão diária indisponível</p>";
        return `<details class="wind-days"><summary>Previsão de vento · ${dias.length} dias</summary>
            ${dias.map(dia => `<p><strong>${new Date(dia.data + "T12:00:00Z").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })}</strong> ${detalheDia(dia)}</p>`).join("")}</details>`;
    }

    function estatisticas(resumo, fuso, data, dia) {
        const { minima, maxima, media, rajada, velocidades, rajadas } = resumo;
        const extremo = ponto => ponto ? `${velocidade(ponto.valor)} às ${vento.horaLocal(ponto.horario, fuso)}` : "Indisponível";
        // Um máximo diário pode diferir do maior ponto horário. Nesse caso não inferir a hora.
        const pico = (ponto, diario, rajada = false) => {
            if (Number.isFinite(diario) && diario !== ponto?.valor) return velocidade(diario);
            if (!rajada || !ponto) return extremo(ponto);
            return `${velocidade(ponto.valor)} · ${vento.intervalo(ponto.horario, fuso)}`;
        };
        return `<div class="wind-history"><div><h3>${data ? "Vento em " + data : "Últimas 24 horas"}</h3><dl class="wind-stats">
            <div><dt>Mínima</dt><dd>${extremo(minima)}</dd></div>
            <div><dt>Média</dt><dd>${velocidade(media)}</dd></div>
            <div><dt>Máxima</dt><dd>${pico(maxima, dia?.velocidadeVentoMaxima)}</dd></div>
            <div><dt>Maior rajada</dt><dd>${pico(rajada, dia?.rajadaVentoMaxima, true)}</dd></div>
        </dl><p>Velocidade em ${velocidades} de 24 horários · Rajadas em ${rajadas} de 24 horários</p></div>${rosa(resumo, data)}</div>`;
    }

    function criarGrafico(canvas, pontos, dados, grupo) {
        const fuso = dados.fusoHorario;
        const futuro = i => !dados.dataHistorica && Date.parse(pontos[i].horario) > new Date(dados.atualizadoEm).getTime();
        const serie = (campo, label, cor) => ({
            label, data: pontos.map(item => item[campo]), borderColor: cor, backgroundColor: cor,
            borderWidth: 2, pointRadius: 2, spanGaps: false,
            segment: { borderDash: ctx => futuro(ctx.p1DataIndex) ? [6, 4] : [] },
        });
        const opcoes = window.ClimateCharts.createDefaults(window.AppConfig.colors);
        opcoes.animation = false;
        opcoes.scales.y.beginAtZero = true;
        opcoes.scales.x.ticks.maxTicksLimit = 9;
        opcoes.plugins.legend = { display: true, labels: { color: "#f4f7fb", boxWidth: 12 } };
        opcoes.plugins.tooltip.callbacks = {
            title: itens => {
                const i = itens[0].dataIndex;
                const local = new Date(pontos[i].horario).toLocaleString("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
                return `${local} · ${futuro(i) ? "Previsão" : "Estimativa"}`;
            },
            label: ctx => `${ctx.dataset.label}: ${velocidade(ctx.raw)}${ctx.datasetIndex ? " · " + vento.intervalo(pontos[ctx.dataIndex].horario, fuso) : ""}`,
            footer: itens => origem(pontos[itens[0].dataIndex]),
        };
        const grafico = new window.Chart(canvas.getContext("2d"), {
            type: "line", options: opcoes,
            data: { labels: pontos.map(p => vento.horaLocal(p.horario, fuso)), datasets: [
                serie("velocidadeVento", "Vento", "#38bdf8"), serie("rajadaVento", "Rajadas", "#fbbf24"),
            ] },
        });
        grafico.$chavesSincronizacao = pontos.map(p => p.horario);
        window.ClimateChartSync?.registrar(grafico, grupo);
        return grafico;
    }

    function cabecalhoHistorico(resumo, dia, data) {
        const direcao = vento.direcao(dia?.direcaoVentoDominante);
        const calmaria = Number.isFinite(dia?.velocidadeVentoMaxima)
            ? vento.beaufort(dia.velocidadeVentoMaxima) === 0
            : resumo.velocidades > 0 && resumo.calmarias === resumo.velocidades;
        const origemDia = calmaria ? "Calmaria" : direcao ? `De ${direcao.nome} · ${direcao.graus}°`
            : resumo.predominantes.length ? `De ${resumo.predominantes.join(" e ")}` : "Direção indisponível";
        const forca = vento.beaufort(resumo.media);
        return `${bussola({ velocidadeVento: calmaria ? 0 : null, direcaoVento: direcao?.graus })}
            <span>Vento médio<strong>${velocidade(resumo.media)}</strong>${origemDia}</span>
            <span>Máxima · ${velocidade(dia?.velocidadeVentoMaxima ?? resumo.maxima?.valor)}
                <span>Maior rajada · ${velocidade(dia?.rajadaVentoMaxima ?? resumo.rajada?.valor)}</span>
                ${forca === null ? "" : `<span>Beaufort pela média ≈ ${forca}</span>`}</span>
            <span>Histórico · ${data}<span>00h–23h · hora local</span><span>Estimativa Open-Meteo a 10 m</span></span>`;
    }

    function cabecalhoAtual(dados, resumo) {
        const atual = dados.climaAtual;
        const delta = resumo.tendencia?.diferenca;
        const tendencia = delta == null ? "" : `<span>${Math.abs(delta) < 1 ? "Estável" : delta > 0 ? "Aumentou" : "Diminuiu"} · ${delta > 0 ? "+" : ""}${velocidade(delta)} em 3h</span>`;
        const data = new Date(dados.atualizadoEm).toLocaleString("pt-BR", { timeZone: dados.fusoHorario, dateStyle: "short", timeStyle: "short" });
        return `${bussola(atual)}
            <span>Vento agora<strong>${velocidade(atual.velocidadeVento)}</strong>${origem(atual)}</span>
            <span>Rajadas · ${velocidade(atual.rajadaVento)}<span>Beaufort ${Number.isFinite(atual.velocidadeVento) ? "≈ " + vento.beaufort(atual.velocidadeVento) : "indisponível"}</span>${tendencia}</span>
            <span>Estimativa Open-Meteo a 10 m<span>${data} · hora local</span></span>`;
    }

    function renderizar(raiz, dados, graficos, grupo, janela, aberto = false) {
        if (!raiz) return;
        const id = grupo === "publico" ? "publicChartWind" : "plotWind";
        if (graficos[id]) {
            window.ClimateChartSync?.desregistrar(graficos[id]);
            graficos[id].destroy();
            delete graficos[id];
        }
        raiz.hidden = !dados;
        if (!dados) {
            raiz.replaceChildren();
            return;
        }
        const data = dados.dataHistorica?.split("-").reverse().join("/");
        const pontos = data ? dados.horas : vento.unicos(janela.horarios.map((horario, i) => ({
            horario, velocidadeVento: janela.velocidadeVento[i], rajadaVento: janela.rajadaVento[i], direcaoVento: janela.direcaoVento[i],
        })));
        const resumo = vento.resumir(data ? pontos : vento.historico(pontos, dados.atualizadoEm));
        const temSerie = pontos.some(p => Number.isFinite(p.velocidadeVento) || Number.isFinite(p.rajadaVento));
        const periodo = data ? `em ${data}, de 00h a 23h` : "nas últimas 24 e próximas 12 horas";
        raiz.innerHTML = `<details class="wind-panel">
            <summary>${data ? cabecalhoHistorico(resumo, dados.dia, data) : cabecalhoAtual(dados, resumo)}
                <span class="wind-action">Detalhes</span>
            </summary>
            <div class="wind-content">${estatisticas(resumo, dados.fusoHorario, data, dados.dia)}
                ${temSerie ? `<div class="chart-card chart-card--wide"><span class="chart-label">Vento e rajadas · km/h</span>
                    <canvas class="plot" id="${id}" role="img" aria-label="Vento e rajadas ${periodo}"></canvas></div>
                    <p>${data ? `${data} · 00h–23h · hora local` : "Linha contínua · últimas 24h &nbsp; Linha tracejada · previsão de 12h"}</p>` : "<p>Gráfico horário indisponível</p>"}
                ${data ? "" : previsao(dados.previsaoQuinzeDias)}
            </div></details>`;
        const painel = raiz.querySelector(".wind-panel");
        painel.open = aberto;
        if (!temSerie) return;
        painel.addEventListener("toggle", async () => {
            if (!painel.open || !painel.isConnected || graficos[id]) return;
            if (!window.Chart) {
                try {
                    await window.ClimateAssets.carregarChart();
                } catch {
                    painel.querySelector(".chart-card").textContent = "Não foi possível carregar o gráfico de vento.";
                    return;
                }
                if (!painel.open || !painel.isConnected || graficos[id]) return;
            }
            graficos[id] = criarGrafico(painel.querySelector("canvas"), pontos, dados, grupo);
        });
        if (grupo === "estacao") window.ClimateZoom?.registrarCards(raiz, {
            chartInstances: graficos,
            getZoomOptions: (id, grafico) => ({ ...grafico.config.options, onHover: undefined, onClick: undefined }),
        });
    }

    window.VentoView = { renderizar, detalheDia };
})();
