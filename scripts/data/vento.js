'use strict';

(function () {
    const hora = 3600000;
    const siglas = "N NNE NE ENE E ESE SE SSE S SSO SO OSO O ONO NO NNO".split(" ");
    const nomes = "norte norte-nordeste nordeste leste-nordeste leste leste-sudeste sudeste sul-sudeste sul sul-sudoeste sudoeste oeste-sudoeste oeste oeste-noroeste noroeste norte-noroeste".split(" ");
    // Limite inferior inclusivo em km/h por força (índice). Força 12 inclui todas as superiores.
    // https://www.canada.ca/en/environment-climate-change/services/general-marine-weather-information/understanding-forecasts/beaufort-wind-scale-table.html
    const limites = [0, 1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
    const valido = valor => Number.isFinite(valor) && valor >= 0;

    function beaufort(velocidade) {
        return valido(velocidade) ? limites.filter(limite => velocidade >= limite).length - 1 : null;
    }

    function direcao(valor) {
        if (!valido(valor) || valor > 360) return null;
        const graus = valor % 360;
        const indice = Math.floor((graus + 11.25) / 22.5) % 16;
        return { graus, indice, sigla: siglas[indice], nome: nomes[indice] };
    }

    function unicos(pontos) {
        const porHora = new Map();
        for (const ponto of pontos) {
            const instante = Date.parse(ponto.horario);
            if (Number.isFinite(instante) && !porHora.has(instante)) porHora.set(instante, ponto);
        }
        return [...porHora.entries()].sort(([a], [b]) => a - b).map(([, ponto]) => ponto);
    }

    function historico(pontos, referencia) {
        const fim = new Date(referencia).getTime();
        return unicos(pontos.filter(ponto => {
            const tempo = Date.parse(ponto.horario);
            return tempo > fim - 24 * hora && tempo <= fim;
        }));
    }

    function resumir(pontos) {
        const setores = siglas.map(sigla => ({ sigla, quantidade: 0, percentual: 0 }));
        let minima = null, maxima = null, rajada = null;
        let soma = 0, velocidades = 0, rajadas = 0, calmarias = 0, direcoes = 0;
        const serie = unicos(pontos);
        for (const { horario, velocidadeVento: v, rajadaVento: r, direcaoVento } of serie) {
            if (valido(r)) {
                rajadas++;
                if (!rajada || r > rajada.valor) rajada = { valor: r, horario };
            }
            if (!valido(v)) continue;
            velocidades++;
            soma += v;
            if (!minima || v < minima.valor) minima = { valor: v, horario };
            if (!maxima || v > maxima.valor) maxima = { valor: v, horario };
            const origem = direcao(direcaoVento);
            if (beaufort(v) === 0) calmarias++;
            else if (origem) {
                setores[origem.indice].quantidade++;
                direcoes++;
            }
        }
        const pico = Math.max(...setores.map(item => item.quantidade));
        for (const setor of setores) setor.percentual = direcoes ? setor.quantidade * 100 / direcoes : 0;
        const predominantes = setores.filter(item => pico && item.quantidade === pico).map(item => item.sigla);
        const ultimo = serie.at(-1);
        const anterior = serie.find(item => Date.parse(item.horario) === Date.parse(ultimo.horario) - 3 * hora);
        const tendencia = valido(ultimo?.velocidadeVento) && valido(anterior?.velocidadeVento)
            ? { de: anterior.velocidadeVento, para: ultimo.velocidadeVento, diferenca: ultimo.velocidadeVento - anterior.velocidadeVento } : null;
        return { minima, maxima, media: velocidades ? soma / velocidades : null, rajada, tendencia,
            velocidades, rajadas, direcoes, calmarias, setores, predominantes };
    }

    function horaLocal(horario, fusoHorario) {
        return new Intl.DateTimeFormat("pt-BR", { timeZone: fusoHorario, hour: "2-digit", hourCycle: "h23" }).format(new Date(horario)).slice(0, 2) + "h";
    }

    function intervalo(horario, fusoHorario) {
        return horaLocal(Date.parse(horario) - hora, fusoHorario) + "–" + horaLocal(horario, fusoHorario);
    }

    window.ClimateVento = { beaufort, direcao, historico, resumir, unicos, horaLocal, intervalo };
})();
