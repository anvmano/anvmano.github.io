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
        el("Janela").firstChild.textContent = modo === "hora" ? "Horário de Brasília" : "Dia local";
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

    function detalhes() {
        const painel = el("Detalhe");
        const cidade = selecionada;
        const k = camada.value;
        const lista = document.createElement("dl");
        if (!cidade) {
            painel.replaceChildren(
                texto("h2", "Capitais"),
                texto("p", "Selecione uma capital ou amplie para consultar outros municípios.")
            );
            const opcoes = document.createElement("div");
            opcoes.className = "mapa-lista";
            for (const c of capitais) {
                const botao = document.createElement("button");
                botao.append(texto("span", c.nome), texto("b", valor(k, leitura(c)[k])));
                botao.onclick = () => selecionar(c);
                opcoes.append(botao);
            }
            painel.append(opcoes);
            return;
        }
        const { clima, ar } = cache.obter(cidade);
        const fuso = clima?.dados.fusoHorario;
        const dados = leitura(cidade);
        const fechar = texto("button", "×");
        fechar.setAttribute("aria-label", "Fechar detalhes");
        fechar.onclick = () => {
            selecionada = null;
            renderizar();
            el("Cidade").focus();
        };
        painel.replaceChildren(fechar, texto("h2", cidade.rotulo));
        if (cache.carregando(cidade)) painel.append(texto("p", "Consultando…"));
        if (!clima && !ar && !cache.carregando(cidade))
            painel.append(texto("p", "Dados indisponíveis. Tente atualizar os pendentes."));
        if (clima) {
            const local =
                periodo.value === "hora" && instante.value
                    ? hora(instante.value, fuso) + " locais"
                    : "Atualização às " + hora(clima.dados.atualizadoEm, fuso) + " locais";
            painel.append(texto("p", local + (cache.vencido(cidade, "clima") ? " · desatualizado" : "")));
        }
        if (!ar || cache.vencido(cidade, "ar"))
            painel.append(texto("p", ar ? "AQI desatualizado" : "AQI indisponível"));
        painel.append(texto("h3", titulo(k)), texto("strong", valor(k, dados[k])));
        for (const chave of grupos[periodo.value]) {
            if (chave !== k) lista.append(texto("dt", titulo(chave)), texto("dd", valor(chave, dados[chave])));
        }
        painel.append(lista);
    }

    async function selecionar(cidade, aproximar = false) {
        selecionada = cidade;
        el("Aviso").textContent = "";
        el("Cidade").value = cidade.rotulo;
        if (aproximar) mapa.setView(cidade.ponto, Math.max(mapa.getZoom(), 9), { animate: false });
        await cache.pronto;
        if (!ativa || selecionada !== cidade) return;
        cache.atualizar([cidade], aoReceber);
        aoReceber();
        el("Detalhe").scrollTop = 0;
        if (window.innerWidth < 851) el("Detalhe").scrollIntoView({ block: "center" });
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
        const cores = ["#87c8ff", "#62e3db", "#d8ec93", "#ffd078", "#ff9581"];
        const barra = document.createElement("i");
        barra.style.background = "linear-gradient(90deg," + cores.join(",") + ")";
        legenda.append(texto("span", valor(k, min)), barra, texto("span", valor(k, max)));
        return (v) => (Number.isFinite(v) ? cores[Math.round(((v - min) / (max - min)) * 4)] : "#a7b4c8");
    }

    function desenhar() {
        pontos.clearLayers();
        const tamanho = mapa.getSize();
        const perto = mapa.getZoom() > nacional + 0.5;
        const compacta = tamanho.x < 760 && !perto;
        const usadas = [];
        const colorir = escala();
        const litoral = ["RN", "PB", "PE", "AL", "SE"];
        const faixa = perto ? [] : litoral.map((uf) => capitais.find((c) => c.uf === uf));
        const candidatas = new Set([...faixa, selecionada, ...capitais]);
        if (perto) {
            const centro = mapa.getCenter();
            const area = mapa.getBounds();
            const visiveis = cidades.filter((c) => area.contains(c.ponto));
            visiveis.sort((a, b) => centro.distanceTo(a.ponto) - centro.distanceTo(b.ponto));
            visiveis.forEach((c) => candidatas.add(c));
        }
        for (const c of candidatas) {
            if (!c || !mapa.getBounds().contains(c.ponto)) continue;
            const pos = mapa.latLngToContainerPoint(c.ponto);
            const destaque = c === selecionada;
            const comDados = c.capital || destaque;
            const v = comDados ? valor(camada.value, leitura(c)[camada.value], true) : "";
            const nome = compacta && c.capital ? c.uf : c.nome;
            const largura = Math.ceil(nome.length * 6.3 + (v ? v.length * 7 + 8 : 0) + (compacta ? 10 : 17));
            const altura = compacta ? 23 : 27;
            // Os rótulos podem ser deslocados. A linha continua ancorada na sede.
            const deslocamentos = comDados ? [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5] : [0, 1, -1];
            let caixa;
            // Dispor o trecho mais denso do litoral na ordem norte-sul.
            if (faixa.includes(c)) {
                const origem = mapa.latLngToContainerPoint(faixa[2].ponto);
                const x = Math.min(tamanho.x - largura - 3, origem.x + 22);
                const y = origem.y + (litoral.indexOf(c.uf) - 2.5) * (altura + 3);
                if (x > 50 && y > 0 && y + altura < tamanho.y - 16) caixa = { x, y, largura };
            }
            for (const d of deslocamentos) {
                if (caixa) break;
                for (const lado of d ? [1, -1, 0, 2, -2] : [1, -1]) {
                    const x = Math.max(
                        2,
                        Math.min(tamanho.x - largura - 2, pos.x - largura / 2 + lado * (largura / 2 + 5))
                    );
                    if (!d && x < pos.x + 3 && x + largura > pos.x - 3) continue;
                    const y = pos.y - altura / 2 + d * (altura + 2);
                    if (x < 1 || x + largura > tamanho.x || y < 1 || y + altura > tamanho.y - 15 || (x < 51 && y < 90))
                        continue;
                    if (
                        usadas.some(
                            (b) => x < b.x + b.largura + 2 && x + largura + 2 > b.x && Math.abs(y - b.y) < altura + 2
                        )
                    )
                        continue;
                    caixa = { x, y, largura };
                    break;
                }
                if (caixa) break;
            }
            if (!caixa && !comDados) continue;
            const cor = comDados ? colorir(leitura(c)[camada.value]) : "#70ddff";
            L.circleMarker(c.ponto, {
                radius: comDados ? 3 : 2,
                color: cor,
                weight: 1,
                fillOpacity: 1,
                interactive: false,
            }).addTo(pontos);
            if (!caixa) continue;
            usadas.push(caixa);
            const ancora = mapa.containerPointToLatLng([caixa.x, caixa.y]);
            if (faixa.includes(c) || Math.abs(caixa.y + altura / 2 - pos.y) > 1) {
                L.polyline([c.ponto, mapa.containerPointToLatLng([caixa.x + largura / 2, caixa.y + altura / 2])], {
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
            botao.onclick = () => selecionar(c);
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
        el("Estado").textContent = mensagens.join(" · ");
        el("Atualizar").disabled = !!(bloqueado || carregando || !faltas);
    }

    function renderizar() {
        if (!ativa) return;
        const foco = document.activeElement;
        const rotulo = foco.closest(".mapa-pino")?.querySelector("span")?.textContent;
        const indice = [...el("Detalhe").querySelectorAll("button")].indexOf(foco);
        desenhar();
        detalhes();
        estado();
        if (rotulo)
            [...el("Base").querySelectorAll(".mapa-pino")]
                .find((b) => b.firstChild.textContent === rotulo)
                ?.focus({ preventScroll: true });
        if (indice >= 0) el("Detalhe").querySelectorAll("button")[indice]?.focus({ preventScroll: true });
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
        el("Aviso").textContent = "";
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
            style: { color: "#4d7494", weight: 1, fillColor: "#1a3c53", fillOpacity: 1 },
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
            const opcoes = busca ? cidades.filter((c) => c.busca.includes(busca)).slice(0, 30) : capitais;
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
