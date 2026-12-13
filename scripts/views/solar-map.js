'use strict';

(function () {
    const mapas = new WeakMap();
    const tamanho = 400;
    const centro = tamanho / 2;
    const raio = 169;
    const radianos = Math.PI / 180;
    const minuto = 60000;
    const etiquetas = ["Nascer", "Meio-dia solar", "Pôr do sol"];

    function atualizar(recipiente, origem, fusoHorario, cicloLocal, dataFixa) {
        if (!recipiente) return;
        const { latitude, longitude, precisao } = origem || {};
        if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
            || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
            mapas.delete(recipiente);
            recipiente.replaceChildren();
            return;
        }

        const fuso = fusoHorario || Intl.DateTimeFormat().resolvedOptions().timeZone;
        const chave = JSON.stringify([latitude, longitude, precisao, fuso, dataFixa]);
        const anterior = mapas.get(recipiente);
        if (anterior?.chave === chave && anterior.cicloLocal === cicloLocal) return;
        mapas.set(recipiente, { chave, cicloLocal });
        const aberto = recipiente.querySelector("details")?.open || false;
        recipiente.innerHTML = `
            <details class="solar-map">
                <summary>Ver trajetória no mapa</summary>
                <div class="solar-map__body">
                    <div>
                        <div class="solar-map__stage" hidden>
                            <img alt="" referrerpolicy="no-referrer" hidden>
                            <canvas width="800" height="800" role="img"
                                aria-label="Trajetória solar com o norte para cima. Consulte os horários no controle abaixo."></canvas>
                        </div>
                        <p class="solar-map__basemap-status" role="status" hidden></p>
                        <p class="solar-map__credit" hidden>
                            © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> ·
                            <a href="https://eox.at/">EOX</a> e <a href="https://mapserver.org/">MapServer</a>
                        </p>
                    </div>
                    <div class="solar-map__controls">
                        <p class="solar-map__accuracy" hidden></p>
                        ${dataFixa ? '<p class="solar-map__date"></p>' : ""}
                        <p class="solar-map__status" role="status"></p>
                        <div class="solar-map__times" hidden>
                            <dl class="solar-map__events"></dl>
                            <label class="solar-map__hour">
                                Explorar horário
                                <input type="range" min="0" step="1">
                            </label>
                            <p class="solar-map__reading"></p>
                            <div class="solar-map__legend">
                                <strong>Linha amarela com números</strong>
                                <p>Trajetória aparente do Sol no local consultado, na data selecionada. Cada número representa uma hora do dia, e cada ponto indica a posição solar naquele horário.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </details>`;

        const painel = recipiente.firstElementChild;
        const buscar = seletor => painel.querySelector(seletor);
        const dataLocal = new Intl.DateTimeFormat("sv-SE", { timeZone: fuso, dateStyle: "short" });
        const horaLocal = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
        const controleHora = buscar('input[type="range"]');
        const canvas = buscar("canvas");
        const estado = buscar(".solar-map__status");
        const palco = buscar(".solar-map__stage");
        const horarios = buscar(".solar-map__times");
        let pontos = [];
        let eventos = [];
        let inicioDia = 0;
        let carregando = false;

        if (Number.isFinite(precisao) && precisao > 0) {
            const margem = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(
                precisao >= 1000 ? precisao / 1000 : Math.ceil(precisao)
            );
            const unidade = precisao >= 1000 ? "km" : "m";
            const aviso = buscar(".solar-map__accuracy");
            aviso.textContent = `Localização do navegador · margem estimada de ${margem} ${unidade}`;
            aviso.hidden = false;
        } else if (origem.tipo === "coordenadas") {
            const aviso = buscar(".solar-map__accuracy");
            aviso.textContent = "Ponto informado por coordenadas";
            aviso.hidden = false;
        }
        if (dataFixa) buscar(".solar-map__date").textContent = dataFixa.split("-").reverse().join("/");

        async function renderizar() {
            if (!painel.open || carregando || !painel.isConnected) return;
            carregando = true;
            estado.textContent = "Calculando trajetória solar…";
            palco.hidden = true;
            horarios.hidden = true;
            try {
                const ciclo = await cicloLocal;
                if (!painel.isConnected || !painel.open) return;
                if (!ciclo) {
                    estado.textContent = "Trajetória indisponível para esta data e localização.";
                    return;
                }
                const agora = new Date();
                const hoje = dataLocal.format(agora);
                const { dia, instantes: horariosSolares } = ciclo;
                eventos = horariosSolares;

                const [nascer, meioDia, por] = eventos;
                const instantes = [nascer, meioDia];
                for (let instante = Math.ceil(nascer / minuto) * minuto; instante < por; instante += minuto) instantes.push(instante);
                instantes.push(por);
                pontos = [...new Set(instantes)].sort((a, b) => a - b).map(instante => {
                    const hora = horaLocal.format(instante);
                    return {
                        ...projetar(instante, latitude, longitude),
                        rotulo: instante % minuto === 0 && hora.endsWith(":00") ? hora.slice(0, 2) : "",
                    };
                });
                inicioDia = obterInicioDia(dia, dataLocal);
                const diaSeguinte = new Date(Date.parse(dia) + 86400000).toISOString().slice(0, 10);
                const ultimoMinuto = (obterInicioDia(diaSeguinte, dataLocal) - inicioDia) / minuto - 1;
                controleHora.max = String(ultimoMinuto);
                controleHora.value = String(hoje === dia
                    ? Math.floor((agora - inicioDia) / minuto)
                    : obterMinutoLocal(horaLocal.format(agora), horaLocal, inicioDia, ultimoMinuto));
                const { sunrise, zenith, sunset } = ciclo.eventos;
                buscar(".solar-map__events").innerHTML = [sunrise, zenith, sunset].map((horario, indice) =>
                    `<div><dt>${etiquetas[indice]}</dt><dd>${window.ClimateData.formatTime(horario)}</dd></div>`
                ).join("");
                atualizarHorario();
                palco.hidden = false;
                horarios.hidden = false;
                estado.textContent = "";
                carregarMapaBase(buscar("img"), buscar(".solar-map__credit"), buscar(".solar-map__basemap-status"), latitude, longitude, atualizarHorario);
            } catch (erro) {
                estado.textContent = "Não foi possível calcular a trajetória. Reabra o mapa para tentar novamente.";
                window.ClimateDiagnostics?.depurar("Falha no mapa solar.", erro);
            } finally {
                carregando = false;
            }
        }

        function atualizarHorario() {
            if (!pontos.length) return;
            const instante = inicioDia + Number(controleHora.value) * minuto;
            const hora = horaLocal.format(instante);
            const [nascer, , por] = eventos;
            const temSol = instante >= Math.floor(nascer / minuto) * minuto && instante <= Math.floor(por / minuto) * minuto;
            const ponto = temSol ? projetar(Math.max(nascer, instante), latitude, longitude) : null;
            let texto = `${hora} · Sol abaixo do horizonte`;
            if (ponto) {
                const direcao = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"][Math.round(ponto.azimute / 45) % 8];
                const elevacao = Math.max(0, Math.round(ponto.elevacao));
                texto = elevacao === 90 ? `${hora} · Próximo ao zênite` : `${hora} · ${direcao} · ${elevacao}° acima do horizonte`;
            }
            controleHora.setAttribute("aria-valuetext", texto);
            buscar(".solar-map__reading").textContent = texto;
            desenhar(canvas, pontos, eventos, ponto);
        }

        controleHora.addEventListener("input", atualizarHorario);
        canvas.addEventListener("click", evento => {
            const limites = canvas.getBoundingClientRect();
            const x = (evento.clientX - limites.left) * tamanho / limites.width;
            const y = (evento.clientY - limites.top) * tamanho / limites.height;
            let distancia = 22;
            pontos.forEach(ponto => {
                const atual = Math.hypot(ponto.x - x, ponto.y - y);
                if (atual >= distancia) return;
                distancia = atual;
                controleHora.value = String(Math.floor((ponto.instante - inicioDia) / minuto));
            });
            atualizarHorario();
        });
        painel.addEventListener("toggle", renderizar);
        painel.open = aberto;
    }

    function obterInicioDia(dia, dataLocal) {
        const referencia = Date.parse(dia) / minuto;
        let inicio = referencia - 1440;
        let fim = referencia + 1440;
        while (inicio < fim) {
            const meio = Math.floor((inicio + fim) / 2);
            if (dataLocal.format(meio * minuto) < dia) inicio = meio + 1;
            else fim = meio;
        }
        return inicio * minuto;
    }

    function obterMinutoLocal(hora, horaLocal, inicioDia, ultimoMinuto) {
        const [horas, minutos] = hora.split(":").map(Number);
        const esperado = Math.min(horas * 60 + minutos, ultimoMinuto);
        if (horaLocal.format(inicioDia + esperado * minuto) === hora) return esperado;
        for (let indice = 0; indice <= ultimoMinuto; indice++) {
            if (horaLocal.format(inicioDia + indice * minuto) === hora) return indice;
        }
        return esperado;
    }

    function projetar(instante, latitude, longitude) {
        const { azimuth, altitude } = window.SunCalc.getPosition(new Date(instante), latitude, longitude);
        const angulo = azimuth + Math.PI;
        const elevacao = altitude / radianos;
        const distancia = raio * (1 - Math.max(0, elevacao) / 90);
        return {
            instante,
            azimute: (angulo / radianos + 360) % 360,
            elevacao,
            x: centro + distancia * Math.sin(angulo),
            y: centro - distancia * Math.cos(angulo),
        };
    }

    function desenhar(canvas, pontos, eventos, selecionado) {
        const ctx = canvas.getContext("2d");
        ctx.setTransform(canvas.width / tamanho, 0, 0, canvas.height / tamanho, 0, 0);
        ctx.clearRect(0, 0, tamanho, tamanho);
        ctx.beginPath();
        ctx.arc(centro, centro, raio, 0, Math.PI * 2);
        const mapaBaseVisivel = !canvas.previousElementSibling.hidden;
        ctx.strokeStyle = mapaBaseVisivel ? "#20344c99" : "#d3e9ffb3";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = "600 15px system-ui";
        ctx.textAlign = "center";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#111a23";
        ctx.strokeText("N", centro, 23);
        ctx.fillStyle = "#fff";
        ctx.fillText("N", centro, 23);

        ctx.beginPath();
        ctx.moveTo(pontos[0].x, pontos[0].y);
        for (const ponto of pontos.slice(1)) ctx.lineTo(ponto.x, ponto.y);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = 7;
        ctx.strokeStyle = "#15171a";
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#ffd366";
        ctx.stroke();

        pontos.forEach((ponto, indice) => {
            if (eventos.includes(ponto.instante)) desenharPonto(ctx, ponto.x, ponto.y, 5, "#ffd366");
            if (!ponto.rotulo) return;
            desenharPonto(ctx, ponto.x, ponto.y, 3, "#ffd366");
            const anterior = pontos[Math.max(0, indice - 1)];
            const proximo = pontos[Math.min(pontos.length - 1, indice + 1)];
            const dx = proximo.x - anterior.x;
            const dy = proximo.y - anterior.y;
            const escala = 15 / (Math.hypot(dx, dy) || 1);
            const x = Math.max(12, Math.min(tamanho - 12, ponto.x - dy * escala));
            const y = Math.max(16, Math.min(tamanho - 10, ponto.y + dx * escala + 5));
            ctx.font = "700 15px system-ui";
            ctx.lineWidth = 3.5;
            ctx.strokeStyle = "#15171a";
            ctx.fillStyle = "#ffe297";
            ctx.strokeText(ponto.rotulo, x, y);
            ctx.fillText(ponto.rotulo, x, y);
        });
        if (selecionado) desenharPonto(ctx, selecionado.x, selecionado.y, 8, "#ffd366");
        desenharPonto(ctx, centro, centro, 6, "#a9ddff");
    }

    function desenharPonto(ctx, x, y, tamanhoPonto, cor) {
        ctx.beginPath();
        ctx.arc(x, y, tamanhoPonto, 0, Math.PI * 2);
        ctx.fillStyle = cor;
        ctx.fill();
        ctx.strokeStyle = "#15171a";
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    function carregarMapaBase(imagem, credito, mensagem, latitude, longitude, aoCarregar) {
        if (imagem.hasAttribute("src")) return;
        const terra = 6378137;
        const x = terra * longitude * radianos;
        const y = terra * Math.asinh(Math.tan(latitude * radianos));
        const margem = 1400;
        const limite = Math.PI * terra;
        if (Math.abs(x) + margem > limite || Math.abs(y) + margem > limite) {
            mensagem.textContent = "Mapa de ruas indisponível para este local.";
            mensagem.hidden = false;
            return;
        }

        const parametros = new URLSearchParams({
            service: "WMS", version: "1.1.1", request: "GetMap",
            layers: "osm_3857", styles: "", srs: "EPSG:3857",
            bbox: [x - margem, y - margem, x + margem, y + margem].map(Math.round).join(","),
            width: "640", height: "640", format: "image/jpeg",
        });
        imagem.onload = () => {
            imagem.hidden = false;
            credito.hidden = false;
            mensagem.hidden = true;
            aoCarregar();
        };
        imagem.onerror = () => {
            imagem.removeAttribute("src");
            mensagem.textContent = "Mapa de ruas indisponível. O arco mostra a trajetória calculada.";
            mensagem.hidden = false;
        };
        imagem.src = `https://tiles.maps.eox.at/map?${parametros}`;
    }

    window.SolarMap = { atualizar };
})();
