'use strict';

(function () {
    const margemMaxima = 50;

    async function obterLocalizacaoAtual() {
        const localizacao = await localizarComNavegador();
        if (!(localizacao.precisao > 0 && localizacao.precisao <= margemMaxima)) {
            const erro = new Error("A localização ficou imprecisa. Use Informar coordenadas para consultar o ponto exato.");
            erro.codigo = "localizacao_imprecisa";
            throw erro;
        }
        return localizacao;
    }

    async function localizarComNavegador() {
        if (!navigator.geolocation) {
            throw new Error("Geolocalização não está disponível neste navegador.");
        }

        try {
            const inicial = await obterLocalizacaoComOpcoes({
                enableHighAccuracy: true,
                timeout: 20000,
                maximumAge: 0,
            });
            return inicial.precisao > margemMaxima && navigator.geolocation.watchPosition
                ? aguardarLeituraMelhor(inicial)
                : inicial;
        } catch (erro) {
            if (erro.codigo === 1) throw erro;
        }

        return obterLocalizacaoComOpcoes({
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 0,
        });
    }

    function aguardarLeituraMelhor(inicial) {
        return new Promise(resolver => {
            let melhor = inicial;
            const limite = setTimeout(concluir, 8000);
            const observador = navigator.geolocation.watchPosition(posicao => {
                const leitura = normalizarPosicao(posicao);
                if (leitura.precisao > 0 && leitura.precisao < melhor.precisao) melhor = leitura;
                if (melhor.precisao <= margemMaxima) concluir();
            }, concluir, { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 });

            function concluir() {
                clearTimeout(limite);
                navigator.geolocation.clearWatch(observador);
                resolver(melhor);
            }
        });
    }

    function obterLocalizacaoComOpcoes(opcoes) {
        return new Promise((resolver, rejeitar) => {
            navigator.geolocation.getCurrentPosition(
                posicao => resolver(normalizarPosicao(posicao)),
                erro => rejeitar(criarErroLocalizacao(erro)),
                opcoes
            );
        });
    }

    function normalizarPosicao(posicao) {
        return {
            latitude: posicao.coords.latitude,
            longitude: posicao.coords.longitude,
            precisao: posicao.coords.accuracy,
        };
    }

    function criarErroLocalizacao(erro) {
        const erroNormalizado = new Error(obterMensagemErro(erro));
        erroNormalizado.codigo = erro?.code;
        erroNormalizado.PERMISSION_DENIED = erro?.PERMISSION_DENIED;
        erroNormalizado.POSITION_UNAVAILABLE = erro?.POSITION_UNAVAILABLE;
        erroNormalizado.TIMEOUT = erro?.TIMEOUT;
        return erroNormalizado;
    }

    function obterMensagemErro(erro) {
        if (erro?.code === erro.PERMISSION_DENIED) return "Permissão de localização negada.";
        if (erro?.code === erro.POSITION_UNAVAILABLE) return "Localização indisponível no momento.";
        if (erro?.code === erro.TIMEOUT) return "Tempo esgotado ao obter localização. Tente novamente ou informe o CEP.";
        return "Não foi possível obter a localização.";
    }

    function interpretarCoordenadas(texto) {
        const decimal = texto.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,; ]\s*([+-]?\d+(?:\.\d+)?)$/);
        let latitude;
        let longitude;
        if (decimal) {
            latitude = Number(decimal[1]);
            longitude = Number(decimal[2]);
        } else {
            const graus = texto.trim().match(/^(\d{1,2})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:[.,]\d+)?)["″]\s*([NS])\s*,?\s*(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:[.,]\d+)?)["″]\s*([ELOW])$/i);
            if (!graus) return null;
            latitude = converterGraus(...graus.slice(1, 5));
            longitude = converterGraus(...graus.slice(5));
        }
        return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
    }

    function converterGraus(graus, minutos, segundos, hemisferio) {
        const segundosDecimais = Number(segundos.replace(",", "."));
        if (Number(minutos) >= 60 || segundosDecimais >= 60) return NaN;
        const magnitude = Number(graus) + Number(minutos) / 60 + segundosDecimais / 3600;
        return /[SOW]/i.test(hemisferio) ? -magnitude : magnitude;
    }

    function configurarEntrada(recipiente, consultar) {
        if (!recipiente) return;
        recipiente.innerHTML = `
            <form class="coordinates-entry">
                <label for="stationCoordinatesInput">Latitude e longitude</label>
                <input id="stationCoordinatesInput" type="text" autocomplete="off" spellcheck="false"
                    aria-describedby="stationCoordinatesError" required placeholder="Ex.: -16.73, -49.29">
                <button type="submit" class="environment-insights__location">Consultar este ponto</button>
                <p id="stationCoordinatesError" role="status"></p>
            </form>`;
        const formulario = recipiente.firstElementChild;
        const entrada = formulario.querySelector("input");
        const estado = formulario.querySelector("p");
        const botao = formulario.querySelector("button");
        entrada.addEventListener("input", () => {
            entrada.removeAttribute("aria-invalid");
            estado.textContent = "";
        });
        formulario.addEventListener("submit", async evento => {
            evento.preventDefault();
            if (botao.disabled) return;
            const ponto = interpretarCoordenadas(entrada.value);
            entrada.setAttribute("aria-invalid", String(!ponto));
            estado.textContent = ponto ? "" : "Informe duas coordenadas válidas, em graus decimais ou em graus, minutos e segundos.";
            if (!ponto) return;
            botao.disabled = true;
            try {
                await consultar(ponto);
            } finally {
                botao.disabled = false;
            }
        });
        return () => {
            formulario.reset();
            entrada.removeAttribute("aria-invalid");
            estado.textContent = "";
        };
    }

    window.BrowserLocationService = {
        obterLocalizacaoAtual,
        interpretarCoordenadas,
        configurarEntrada,
    };
})();
