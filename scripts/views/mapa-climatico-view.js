"use strict";

(function () {
    const L = window.L;
    const cache = window.MapaCache;
    const el = (nome) => document.getElementById("mapa" + nome);
    const normalizar = (s) =>
        s
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .trim();
    const cidades = window.GeografiaBrasil.municipios.map(([id, nome, uf, lat, lon, capital]) => {
        const rotulo = nome + " - " + uf;
        return { id, nome, uf, ponto: [lat, lon], lat, lon, capital, rotulo, busca: normalizar(rotulo) };
    });
    const capitais = cidades.filter((c) => c.capital);
    const campos = {
        temperatura: ["Temperatura", "°C"],
        sensacaoTermica: ["Sensação térmica", "°C"],
        temperaturaMaxima: ["Máxima", "°C"],
        temperaturaMinima: ["Mínima", "°C"],
        umidade: ["Umidade", "%"],
        pontoOrvalho: ["Ponto de orvalho", "°C"],
        pressao: ["Pressão ao nível do mar", "hPa"],
        nebulosidade: ["Nebulosidade", "%"],
        probabilidadeChuva: ["Chance de chuva", "%"],
        precipitacao: ["Precipitação", "mm"],
        chuva: ["Chuva", "mm"],
        pancadas: ["Pancadas", "mm"],
        velocidadeVento: ["Vento a 10 m", "km/h"],
        rajadaVento: ["Rajadas", "km/h"],
        direcaoVento: ["Direção de origem", "°"],
        velocidadeVentoMaxima: ["Vento máximo", "km/h"],
        rajadaVentoMaxima: ["Rajada máxima", "km/h"],
        direcaoVentoDominante: ["Direção dominante", "°"],
        codigoTempo: ["Condição", ""],
        indiceUv: ["Índice UV", ""],
        aqi: ["Qualidade do ar", "AQI EUA"],
        sunrise: ["Nascer do sol", "local"],
        sunset: ["Pôr do sol", "local"],
        daylightDuration: ["Luz do dia", "h"],
    };
    const basicos = [
        "temperatura",
        "sensacaoTermica",
        "umidade",
        "pontoOrvalho",
        "pressao",
        "nebulosidade",
        "precipitacao",
        "chuva",
        "velocidadeVento",
        "rajadaVento",
        "direcaoVento",
        "codigoTempo",
        "indiceUv",
        "aqi",
    ];
    const sol = ["sunrise", "sunset", "daylightDuration"];
    const grupos = {
        agora: [...basicos, ...sol],
        hora: [...basicos, "probabilidadeChuva", "pancadas"],
        dia: [
            "temperaturaMaxima",
            "temperaturaMinima",
            "probabilidadeChuva",
            "precipitacao",
            "velocidadeVentoMaxima",
            "rajadaVentoMaxima",
            "direcaoVentoDominante",
            "codigoTempo",
            "indiceUv",
            ...sol,
        ],
    };
    const periodo = el("Periodo");
    const camada = el("Camada");
    const instante = el("Instante");
    const limites = [
        [-33.8, -74],
        [5.4, -34.7],
    ];
    let mapa,
        pontos,
        nacional,
        ativa = false,
        selecionada,
        timer,
        ajustando = false;
    const margem = () => (mapa.getSize().x < 520 ? [39, 20] : [15, 20]);
    const cidadesAtuais = () => (selecionada && !selecionada.capital ? [...capitais, selecionada] : capitais);
    const hora = (data, fuso) =>
        new Date(data).toLocaleTimeString("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" });

    function titulo(chave) {
        if (periodo.value === "dia") {
            const diario = {
                probabilidadeChuva: "Chance máxima de chuva",
                precipitacao: "Precipitação total",
                indiceUv: "UV máximo",
            };
            if (diario[chave]) return diario[chave];
        }
        return campos[chave][0];
    }

    function condicao(codigo) {
        if (codigo === 0) return "☀ Céu limpo";
        if (codigo === 1) return "🌤 Poucas nuvens";
        if (codigo === 2) return "⛅ Parcialmente nublado";
        if (codigo === 3) return "☁ Nublado";
        if (codigo <= 48) return "🌫 Nevoeiro";
        if (codigo <= 57) return "🌧 Garoa";
        if (codigo <= 67) return "🌧 Chuva";
        if (codigo <= 77 || [85, 86].includes(codigo)) return "❄ Neve";
        if (codigo <= 82) return "🌦 Pancadas";
        return "⛈ Trovoadas";
    }

    const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
    function valor(chave, v, curto = false) {
        if (!Number.isFinite(v)) return "—";
        if (chave === "codigoTempo") return curto ? condicao(v).split(" ")[0] : condicao(v);
        if (chave === "sunrise" || chave === "sunset") {
            const minutos = Math.round(v * 60);
            return String(Math.floor(minutos / 60)).padStart(2, "0") + ":" + String(minutos % 60).padStart(2, "0");
        }
        if (chave === "daylightDuration") v /= 3600;
        if (chave.startsWith("direcao")) {
            const seta = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"][Math.round(v / 45) % 8];
            return seta + (curto ? "" : " " + numero.format(v) + "°");
        }
        const unidade = campos[chave][1];
        return numero.format(v) + (curto || !unidade ? "" : " " + unidade);
    }

    function leitura(cidade) {
        const { clima, ar } = cache.obter(cidade);
        const dados = clima?.dados;
        if (periodo.value === "hora") {
            const h = instante.value;
            const registro = dados?.previsaoCurtoPrazo.find((p) => p.horario === h);
            const aqi = ar?.dados.serie[ar.dados.horarios.indexOf(h)];
            return { ...registro, aqi };
        }
        if (periodo.value === "dia") {
            const dia = instante.value;
            return { ...dados?.previsaoQuinzeDias.find((p) => p.data === dia), ...dados?.ciclosSolares[dia] };
        }
        return { ...dados?.climaAtual, ...dados?.cicloSolar, aqi: ar?.dados.valor };
    }

    function definirPeriodo() {
        const modo = periodo.value;
        const anterior = camada.value;
        camada.replaceChildren(
            ...grupos[modo].map((k) => {
                const unidade = campos[k][1];
                return new Option(titulo(k) + (unidade ? " · " + unidade : ""), k);
            })
        );
        if (grupos[modo].includes(anterior)) camada.value = anterior;
        el("Janela").hidden = modo === "agora";
        el("Fuso").textContent = modo === "hora" ? "Horário de Brasília" : "Dia local";
        el("Anterior").setAttribute("aria-label", modo === "hora" ? "Horário anterior" : "Dia anterior");
        el("Proximo").setAttribute("aria-label", modo === "hora" ? "Próximo horário" : "Próximo dia");
        atualizarInstantes();
    }

    function atualizarInstantes() {
        if (periodo.value === "agora") return;
        const horarios = periodo.value === "hora";
        const opcoes = new Set();
        for (const cidade of cidadesAtuais()) {
            const dados = cache.obter(cidade).clima?.dados;
            if (!dados) continue;
            if (horarios) dados.previsaoCurtoPrazo.forEach((p) => opcoes.add(p.horario));
            else dados.previsaoQuinzeDias.forEach((p) => opcoes.add(p.data));
        }
        const anterior = instante.value;
        const fuso = "America/Sao_Paulo";
        const formato = new Intl.DateTimeFormat("pt-BR", {
            timeZone: fuso,
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        });
        const lista = [...opcoes].sort();
        instante.replaceChildren(
            ...lista.map(
                (d) => new Option(horarios ? formato.format(new Date(d)) : d.split("-").reverse().join("/"), d)
            )
        );
        if (opcoes.has(anterior)) instante.value = anterior;
        else if (horarios && lista.length)
            instante.value = lista.filter((h) => Date.parse(h) <= Date.now()).at(-1) || lista[0];
    }

    function texto(tag, conteudo) {
        const item = document.createElement(tag);
        item.textContent = conteudo;
        return item;
    }

    let ordem = 0;
    let rolagemLista = 0;
    let focoOrigem;
    let colorir = () => "#75dcff";

    function fecharDetalhes() {
        const id = selecionada?.id;
        selecionada = null;
        el("Cidade").value = "";
        el("Cidade").oninput();
        renderizar();
        el("Detalhe").scrollTop = rolagemLista;
        const origem = focoOrigem && document.querySelector(focoOrigem + '[data-cidade="' + id + '"]');
        (origem || el("Cidade")).focus();
    }

    function detalhes() {
        const painel = el("Detalhe");
        const cidade = selecionada;
        const k = camada.value;
        const cabeca = document.createElement("div");
        cabeca.className = "mapa-cabeca";
        const acao = texto("button", cidade ? "Fechar ×" : ["A–Z", "Maior valor ↓", "Menor valor ↑"][ordem]);
        cabeca.append(texto("h2", cidade?.rotulo || "Capitais"), acao);
        painel.replaceChildren(cabeca);
        if (!cidade) {
            const ordenavel = !k.startsWith("direcao") && k !== "codigoTempo";
            acao.hidden = !ordenavel;
            acao.setAttribute("aria-label", "Ordem das capitais. " + acao.textContent + ". Alterar ordem");
            acao.onclick = () => {
                ordem = (ordem + 1) % 3;
                painel.scrollTop = 0;
                detalhes();
                painel.querySelector("button").focus({ preventScroll: true });
            };
            const linhas = capitais.map((c) => ({ c, v: leitura(c)[k] }));
            if (ordem && ordenavel) {
                linhas.sort((a, b) => {
                    if (a.v == null || b.v == null) return Number(a.v == null) - Number(b.v == null);
                    return ordem === 1 ? b.v - a.v : a.v - b.v;
                });
            }
            const opcoes = document.createElement("div");
            opcoes.className = "mapa-lista";
            for (const { c, v } of linhas) {
                const botao = document.createElement("button");
                botao.dataset.cidade = c.id;
                botao.style.setProperty("--indicador", colorir(v));
                botao.append(texto("small", c.uf), texto("span", c.nome), texto("b", valor(k, v)));
                botao.onclick = () => selecionar(c, false, ".mapa-lista button");
                opcoes.append(botao);
            }
            painel.append(texto("p", "Amplie o mapa para ver outros municípios."), opcoes);
            return;
        }
        const { clima, ar } = cache.obter(cidade);
        const fuso = clima?.dados.fusoHorario;
        const dados = leitura(cidade);
        acao.setAttribute("aria-label", "Fechar detalhes de " + cidade.nome);
        acao.onclick = fecharDetalhes;
        if (cache.carregando(cidade)) painel.append(texto("p", "Consultando…"));
        if (!clima && !ar) {
            if (!cache.carregando(cidade))
                painel.append(texto("p", "Sem dados para esta cidade. Use Atualizar para tentar de novo."));
            return;
        }
        const local =
            periodo.value === "hora" && instante.value && fuso
                ? new Date(instante.value).toLocaleString("pt-BR", {
                      timeZone: fuso,
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                  }) + " · hora local"
                : periodo.value === "dia"
                  ? instante.selectedOptions[0]?.textContent
                  : "";
        if (local) painel.append(texto("p", local));
        if (clima && (!local || cache.vencido(cidade, "clima"))) {
            painel.append(
                texto(
                    "p",
                    "Clima às " +
                        hora(clima.dados.atualizadoEm, fuso) +
                        " locais" +
                        (cache.vencido(cidade, "clima") ? " · desatualizado" : "")
                )
            );
        }
        if ((!ar && !cache.carregando(cidade)) || (ar && cache.vencido(cidade, "ar")))
            painel.append(texto("p", ar ? "AQI desatualizado" : "AQI indisponível"));
        const principal = document.createElement("div");
        principal.className = "mapa-valor";
        principal.style.setProperty("--indicador", colorir(dados[k]));
        principal.append(texto("h3", titulo(k)), texto("strong", valor(k, dados[k])));
        painel.append(principal);
        const lista = document.createElement("dl");
        for (const chave of grupos[periodo.value]) {
            if (chave !== k) lista.append(texto("dt", titulo(chave)), texto("dd", valor(chave, dados[chave])));
        }
        painel.append(lista);
    }

    async function selecionar(cidade, aproximar = false, origem = null) {
        if (!selecionada) rolagemLista = el("Detalhe").scrollTop;
        focoOrigem = origem;
        selecionada = cidade;
        el("Aviso").textContent = "";
        el("Cidade").value = cidade.rotulo;
        if (aproximar) mapa.setView(cidade.ponto, Math.max(mapa.getZoom(), 9.75), { animate: false });
        await cache.pronto;
        if (!ativa || selecionada !== cidade) return;
        cache.atualizar([cidade], aoReceber);
        aoReceber();
        el("Detalhe").scrollTop = 0;
        if (origem) el("Detalhe").querySelector("button").focus({ preventScroll: true });
        if (window.innerWidth < 851) el("Detalhe").scrollIntoView({ block: "nearest" });
    }

    function escala() {
        const k = camada.value;
        const valores = cidadesAtuais()
            .map((c) => leitura(c)[k])
            .filter(Number.isFinite);
        const min = Math.min(...valores);
        const max = Math.max(...valores);
        const legenda = el("Legenda");
        legenda.replaceChildren(texto("span", titulo(k)));
        if (min >= max || k.startsWith("direcao") || k === "codigoTempo") {
            legenda.hidden = true;
            return () => "#75dcff";
        }
        legenda.hidden = false;
        const cores = ["chuva", "precipitacao", "pancadas", "umidade", "probabilidadeChuva"].includes(k)
            ? ["#b6c3d3", "#74e9cb", "#54d6fa", "#89acff", "#cea2ff"]
            : ["#87c8ff", "#62e3db", "#d8ec93", "#ffd078", "#ff9581"];
        const barra = document.createElement("i");
        barra.style.background = "linear-gradient(90deg," + cores.join(",") + ")";
        legenda.append(texto("span", valor(k, min)), barra, texto("span", valor(k, max)));
        return (v) => (Number.isFinite(v) ? cores[Math.round(((v - min) / (max - min)) * 4)] : "#a7b4c8");
    }

    // Escolher a posição mais próxima da sede que não cubra botões ou outros rótulos.
    function posicionar(pos, largura, altura, tamanho, usadas, sedes, prioridade) {
        let melhor = null;
        let custo = Infinity;
        const centro = Math.round(pos.y - altura / 2);
        const opcoesY = new Set([centro, centro - altura - 4, centro + altura + 4]);
        const alcance = prioridade ? 8 * altura : 42;
        for (const outra of usadas) {
            const acima = outra.y - altura - 3;
            const abaixo = outra.y + outra.altura + 3;
            if (Math.abs(centro - acima) < alcance) opcoesY.add(acima);
            if (Math.abs(centro - abaixo) < alcance) opcoesY.add(abaixo);
        }
        for (const y of opcoesY) {
            if (y < 3 || y + altura > tamanho.y - 17) continue;
            const lados = Math.abs(centro - y) > altura / 2 + 4 ? [0, 1, -1, 2, -2] : [1, -1, 2, -2];
            for (const lado of lados) {
                const x = Math.round(
                    Math.max(3, Math.min(tamanho.x - largura - 3, pos.x - largura / 2 + lado * (largura / 2 + 6)))
                );
                const fim = x + largura;
                if (Math.abs(centro - y) < altura / 2 + 4 && pos.x >= x - 3 && pos.x <= fim + 3) continue;
                if ((x < 58 && y < 102) || (x < 128 && y + altura > tamanho.y - 60)) continue;
                if (
                    usadas.some(
                        (b) =>
                            x < b.x + b.largura + 3 && fim + 3 > b.x && y < b.y + b.altura + 3 && y + altura + 3 > b.y
                    )
                )
                    continue;
                const distancia = Math.hypot(Math.max(x - pos.x, pos.x - fim, 0), (y + altura / 2 - pos.y) * 1.05);
                if (distancia >= custo) continue;
                const cobertas = sedes.filter(
                    (p) => p.x > x - 4 && p.x < fim + 4 && p.y > y - 4 && p.y < y + altura + 4
                ).length;
                const peso = distancia + cobertas * 55;
                if (peso < custo) {
                    melhor = { x, y, largura };
                    custo = peso;
                }
            }
        }
        return melhor;
    }

    function desenhar() {
        pontos.clearLayers();
        const tamanho = mapa.getSize();
        const perto = mapa.getZoom() > nacional + 0.5;
        const compacta = tamanho.x < 780 && !perto;
        const usadas = [];
        colorir = escala();
        const litoral = ["RN", "PB", "PE", "AL", "SE"];
        const faixa = perto ? [] : litoral.map((uf) => capitais.find((c) => c.uf === uf));
        const sedes = capitais.map((c) => mapa.latLngToContainerPoint(c.ponto));
        const candidatas = new Set([...faixa, selecionada, ...capitais]);
        if (perto) {
            const centro = mapa.getCenter();
            const area = mapa.getBounds();
            const visiveis = cidades.filter((c) => area.contains(c.ponto));
            visiveis.sort((a, b) => centro.distanceTo(a.ponto) - centro.distanceTo(b.ponto));
            for (const c of visiveis) {
                candidatas.add(c);
                if (!c.capital && visiveis.length <= 180) sedes.push(mapa.latLngToContainerPoint(c.ponto));
            }
        }
        const limiteRotulos = Math.max(27, Math.ceil((tamanho.x * tamanho.y) / 6500));
        for (const c of candidatas) {
            if (usadas.length >= limiteRotulos) break;
            if (!c || !mapa.getBounds().contains(c.ponto)) continue;
            const pos = mapa.latLngToContainerPoint(c.ponto);
            const destaque = c === selecionada;
            const comDados = c.capital || destaque;
            const v = comDados ? valor(camada.value, leitura(c)[camada.value], true) : "";
            const nome = compacta && c.capital ? c.uf : c.nome;
            const largura = Math.ceil(
                nome.length * (compacta ? 8 : 6.9) +
                    (v ? (camada.value === "codigoTempo" ? 23 : v.length * 7.3) + 8 : 0) +
                    (compacta ? (tamanho.x > 500 ? 16 : 10) : 19)
            );
            const altura = compacta ? 25 : comDados ? 29 : 24;
            let caixa;
            // Dispor o trecho mais denso do litoral na ordem norte-sul.
            if (faixa.includes(c)) {
                const origem = mapa.latLngToContainerPoint(faixa[2].ponto);
                const x = Math.min(tamanho.x - largura - 3, origem.x + 22);
                const y = origem.y + (litoral.indexOf(c.uf) - 2.5) * (altura + 3);
                if (x > 50 && y > 0 && y + altura < tamanho.y - 16) caixa = { x, y, largura };
            }
            caixa ??= posicionar(pos, largura, altura, tamanho, usadas, sedes, comDados);
            if (!caixa && !comDados) continue;
            const cor = comDados ? colorir(leitura(c)[camada.value]) : "#70ddff";
            L.circleMarker(c.ponto, {
                radius: comDados ? 4 : 2,
                color: "#102438",
                fillColor: cor,
                weight: 1,
                fillOpacity: 1,
                interactive: false,
            }).addTo(pontos);
            if (!caixa) continue;
            usadas.push({ ...caixa, altura });
            const ancora = mapa.containerPointToLatLng([caixa.x, caixa.y]);
            if (
                faixa.includes(c) ||
                Math.abs(caixa.y + altura / 2 - pos.y) > (comDados ? 1 : 23) ||
                Math.abs(caixa.x + largura / 2 - pos.x) > largura / 2 + 10
            ) {
                const bordaX = Math.max(caixa.x + 5, Math.min(caixa.x + largura - 5, pos.x));
                L.polyline([c.ponto, mapa.containerPointToLatLng([bordaX, caixa.y + altura / 2])], {
                    color: cor,
                    weight: 1,
                    opacity: 0.65,
                    interactive: false,
                }).addTo(pontos);
            }
            const botao = document.createElement("button");
            botao.className = "mapa-pino" + (destaque ? " escolhido" : "");
            botao.setAttribute(
                "aria-label",
                c.rotulo + (comDados ? " · " + valor(camada.value, leitura(c)[camada.value]) : "")
            );
            botao.style.setProperty("--indicador", cor);
            botao.append(texto("span", nome));
            if (v) botao.append(texto("b", v));
            L.DomEvent.disableClickPropagation(botao);
            botao.dataset.cidade = c.id;
            botao.classList.toggle("sem-dados", !comDados);
            botao.onclick = () => selecionar(c, false, ".mapa-pino");
            const icon = L.divIcon({
                className: "mapa-rotulo",
                html: botao,
                iconSize: [largura, altura],
                iconAnchor: [0, 0],
            });
            L.marker(ancora, { icon, keyboard: false, interactive: false }).addTo(pontos);
        }
    }

    function estado() {
        const locais = cidadesAtuais();
        const carregando = locais.some(cache.carregando);
        const faltas = locais.filter((c) => cache.vencido(c, "clima") || cache.vencido(c, "ar")).length;
        const bloqueado = cache.retomarEm > Date.now();
        const total = capitais.filter((c) => cache.obter(c).clima).length;
        const mensagens = [total + "/27 capitais com clima"];
        if (bloqueado) mensagens.push("Limite da API. Tente após " + hora(cache.retomarEm));
        else if (carregando) mensagens.push("Consultando…");
        else if (faltas) mensagens.push(faltas + " com dados ausentes ou antigos");
        else mensagens.push("Consulta às " + hora(Math.min(...locais.map((c) => cache.obter(c).clima.coleta))));
        if (!cache.persistente) mensagens.push("Cache apenas nesta página");
        const status = mensagens.join(" · ");
        if (el("Estado").textContent !== status) el("Estado").textContent = status;
        el("Estado").toggleAttribute("data-alerta", bloqueado || (!carregando && faltas > 0));
        el("Atualizar").disabled = !!(bloqueado || carregando || !faltas);
    }

    function renderizar() {
        if (!ativa) return;
        const foco = document.activeElement;
        const id = foco.dataset.cidade;
        const origem = foco.matches(".mapa-pino") ? ".mapa-pino" : ".mapa-lista button";
        const acao = foco.closest(".mapa-cabeca");
        el("Anterior").disabled = instante.selectedIndex <= 0;
        el("Proximo").disabled = instante.selectedIndex >= instante.options.length - 1;
        desenhar();
        detalhes();
        estado();
        if (id) document.querySelector(origem + '[data-cidade="' + id + '"]')?.focus({ preventScroll: true });
        if (acao) el("Detalhe").querySelector("button")?.focus({ preventScroll: true });
    }

    function aoReceber() {
        if (!ativa) return;
        atualizarInstantes();
        renderizar();
    }

    function atualizar() {
        cache.atualizar(cidadesAtuais(), aoReceber);
        aoReceber();
    }

    function brasil() {
        selecionada = null;
        el("Cidade").value = "";
        el("Cidade").oninput();
        mapa.fitBounds(limites, { padding: margem(), animate: false });
        renderizar();
    }

    function ajustar() {
        if (!ativa || el("Base").clientWidth < 100 || el("Base").clientHeight < 100) return;
        const manterBrasil = !nacional || mapa.getZoom() <= nacional;
        ajustando = true;
        mapa.invalidateSize({ animate: false });
        mapa.setMinZoom(1);
        nacional = mapa.getBoundsZoom(
            limites,
            false,
            margem().map((n) => n * 2)
        );
        mapa.setMinZoom(nacional);
        if (manterBrasil) mapa.fitBounds(limites, { padding: margem(), animate: false });
        ajustando = false;
        desenhar();
    }

    function inicializar() {
        mapa = L.map(el("Base"), {
            zoomSnap: 0.25,
            maxZoom: 12,
            zoomAnimation: false,
            maxBounds: [
                [-50, -98],
                [25, -10],
            ],
            zoomControl: false,
        });
        L.control.zoom({ zoomInTitle: "Aproximar", zoomOutTitle: "Afastar" }).addTo(mapa);
        L.geoJSON(window.GeografiaBrasil.malha, {
            interactive: false,
            style: { color: "#5783a0", weight: 1, fillColor: "#193c52", fillOpacity: 1 },
        }).addTo(mapa);
        pontos = L.layerGroup().addTo(mapa);
        definirPeriodo();
        ajustar();
        let anterior = mapa.getZoom();
        mapa.on("moveend", () => {
            if (!ativa) return;
            const voltou = !ajustando && anterior > nacional && mapa.getZoom() <= nacional;
            anterior = mapa.getZoom();
            if (voltou) brasil();
            else desenhar();
        });
        new ResizeObserver(ajustar).observe(el("Base"));
        el("Brasil").onclick = brasil;
        for (const [id, delta] of [
            ["Anterior", -1],
            ["Proximo", 1],
        ]) {
            el(id).onclick = () => {
                instante.selectedIndex += delta;
                renderizar();
            };
        }
        el("Painel").addEventListener("keydown", (evento) => {
            if (evento.key === "Escape" && selecionada && evento.target !== el("Cidade")) fecharDetalhes();
        });
        el("Atualizar").onclick = atualizar;
        periodo.onchange = () => {
            definirPeriodo();
            renderizar();
        };
        instante.onchange = camada.onchange = renderizar;
        const entrada = el("Cidade");
        entrada.oninput = () => {
            el("Aviso").textContent = "";
            const busca = normalizar(entrada.value);
            const opcoes = busca
                ? cidades
                      .filter((c) => c.busca.includes(busca))
                      .sort((a, b) => Number(b.busca.startsWith(busca)) - Number(a.busca.startsWith(busca)))
                      .slice(0, 30)
                : capitais;
            el("Sugestoes").replaceChildren(...opcoes.map((c) => new Option(c.rotulo, c.rotulo)));
        };
        entrada.oninput();
        el("Busca").onsubmit = (evento) => {
            evento.preventDefault();
            const busca = normalizar(entrada.value);
            const lista = cidades.filter((c) => c.busca === busca || normalizar(c.nome) === busca);
            if (lista.length === 1) selecionar(lista[0], true);
            else
                el("Aviso").textContent = lista.length
                    ? "Escolha também a UF na lista."
                    : "Escolha um município da lista.";
        };
    }

    function pausar() {
        ativa = false;
        clearInterval(timer);
        cache.pausar();
    }

    function abrir() {
        if (ativa) return;
        ativa = true;
        try {
            if (!mapa) inicializar();
            else ajustar();
        } catch (erro) {
            ativa = false;
            throw erro;
        }
        cache.pronto.then(() => {
            if (ativa) atualizar();
        });
        timer = setInterval(() => {
            estado();
        }, 30000);
    }

    function origemSelecionada() {
        if (!ativa || !selecionada) return null;
        const { lat, lon, rotulo } = selecionada;
        return { tipo: "cidade", latitude: lat, longitude: lon, rotulo };
    }

    window.MapaClimatico = { abrir, pausar, origemSelecionada };
})();
