import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

function carregar(modulos, globais = {}) {
    const contexto = { ...globais };
    contexto.window = contexto;
    vm.createContext(contexto);
    for (const filename of modulos) {
        vm.runInContext(readFileSync(filename, "utf8"), contexto, { filename });
    }
    return contexto;
}

const insights = carregar(["scripts/data/environmental-insights.js"]).ClimateInsightsAmbientais;
const {
    calcularPontoOrvalho, avaliarRiscoMofo, analisarIndiceUv,
    recomendarVentilacaoInterna, recomendarVentilacaoExterna, recomendarVentilacaoCombinada,
} = insights;

test("classifica UV nos limites e usa o máximo quando não há medição atual", () => {
    for (const [valor, rotulo] of [
        [0, "Baixo"], [2.99, "Baixo"], [3, "Moderado"], [5.99, "Moderado"],
        [6, "Alto"], [7.99, "Alto"], [8, "Muito alto"], [10.99, "Muito alto"], [11, "Extremo"],
    ]) {
        assert.equal(analisarIndiceUv(valor, 12).rotulo, rotulo, `UV ${valor}`);
    }
    const estimado = analisarIndiceUv(null, 7);
    assert.equal(estimado.valor, 7);
    assert.equal(estimado.rotulo, "Alto");
    assert.equal(analisarIndiceUv(undefined, null).classe, "indisponivel");
});

test("orvalho e risco de mofo distinguem saturação, ausência e margens de condensação", () => {
    assert.ok(Math.abs(calcularPontoOrvalho(24, 100) - 24) < 0.01);
    assert.ok(Math.abs(calcularPontoOrvalho(24, 50) - 12.94) < 0.1);
    for (const umidade of [0, -1, 101, NaN]) {
        assert.equal(calcularPontoOrvalho(24, umidade), null);
    }
    assert.equal(avaliarRiscoMofo({ temperatura: null, umidade: 80 }).classe, "indisponivel");
    for (const [umidade, pontoOrvalho, nivel] of [
        [59, 19, "muito_baixo"], [60, 19, "baixo"], [70, 19, "moderado"],
        [80, 19, "alto"], [55, 20, "moderado"], [55, 22, "alto"],
    ]) {
        const risco = avaliarRiscoMofo({ temperatura: 24, umidade, pontoOrvalho });
        assert.equal(risco.nivel, nivel, `Umidade ${umidade}%, orvalho ${pontoOrvalho}°C`);
        assert.equal(risco.margemCondensacao, 24 - pontoOrvalho);
    }
});

test("ventilação externa desfavorável prevalece sobre um ambiente interno que precisa de renovação", () => {
    const interna = recomendarVentilacaoInterna({ temperatura: 27, umidade: 61, aqi: 101 });
    const favoravel = recomendarVentilacaoExterna({
        climaAtual: { temperatura: 23, umidade: 50 }, aqi: { valor: 100 }, chuva: { classe: "favoravel" },
    });
    const ressalva = recomendarVentilacaoExterna({ climaAtual: { temperatura: 23, umidade: 50 } });
    const impedimento = recomendarVentilacaoExterna({
        climaAtual: { temperatura: 23, umidade: 50, rajadaVento: 40 },
        aqi: { valor: 101 }, chuva: { classe: "alerta" },
    });
    assert.equal(interna.rotulo, "Renovação recomendada");
    assert.equal(recomendarVentilacaoCombinada({ interna, externa: favoravel }).rotulo, "Ventile agora");
    assert.equal(recomendarVentilacaoCombinada({ interna, externa: ressalva }).rotulo, "Ventile brevemente");
    const combinada = recomendarVentilacaoCombinada({ interna, externa: impedimento });
    assert.equal(combinada.rotulo, "Evite por enquanto");
    assert.match(combinada.descricao, /qualidade do ar.*chuva provável.*rajadas fortes/);
    assert.equal(recomendarVentilacaoCombinada({ interna }).rotulo, "Renovação recomendada");
});

function simularApis(respostas) {
    const chamadas = [];
    const contexto = carregar(["scripts/external/external-weather-service.js"], {
        URL,
        AppConfig: { externalApis: {
            brasilApiCepUrl: "https://estacao.test/brasilapi", viaCepUrl: "https://estacao.test/viacep",
            openMeteoGeocodingUrl: "https://estacao.test/geo", openMeteoForecastUrl: "https://estacao.test/clima",
            openMeteoAirQualityUrl: "https://estacao.test/aqi",
        } },
        fetch: async entrada => {
            const url = new URL(entrada);
            chamadas.push(url);
            const rota = url.pathname.split("/")[1];
            if (!Object.hasOwn(respostas, rota)) throw new Error(`Chamada inesperada a ${rota}`);
            const resposta = respostas[rota];
            if (resposta instanceof Error) throw resposta;
            return { ok: resposta !== null, json: async () => resposta };
        },
    });
    return { externo: contexto.ExternalWeatherService, chamadas };
}

const clima = {
    timezone: "America/Sao_Paulo",
    current: { time: Date.parse("2026-12-09T15:00:00Z") / 1000, temperature_2m: 24, precipitation: 0 },
};

test("ViaCEP recupera falha da BrasilAPI e usa somente município e UF confirmados", async () => {
    const { externo, chamadas } = simularApis({
        brasilapi: new Error("Rede indisponível"),
        viacep: { localidade: "Goiânia", uf: "GO" },
        geo: { results: [
            { name: "Goiânia", admin1: "São Paulo", country_code: "BR", latitude: -23, longitude: -46 },
            { name: "Goiânia", admin1: "Goiás", country_code: "BR", latitude: -16.7, longitude: -49.3 },
        ] },
        clima, aqi: null,
    });
    const consulta = await externo.buscarPorCep("74000-000");
    assert.deepEqual(chamadas.map(url => url.pathname),
        ["/brasilapi/74000000", "/viacep/74000000/json/", "/geo", "/clima", "/aqi"]);
    assert.equal(chamadas[3].searchParams.get("latitude"), "-16.7");
    assert.equal(chamadas[4].searchParams.get("longitude"), "-49.3");
    assert.equal(consulta.origem.rotulo, "Goiânia - GO");
    assert.equal(consulta.climaAtual.precipitacao, 0);
    assert.equal(consulta.aqi.valor, null);
    assert.equal(consulta.aqi.serie.length, 0);
});

test("CEP malformado não consulta a rede, e CEP inexistente para antes do clima", async () => {
    const { externo, chamadas } = simularApis({ brasilapi: null, viacep: { erro: true } });
    await assert.rejects(externo.buscarPorCep("123"), { codigo: "cep_invalido" });
    assert.deepEqual(chamadas, []);
    await assert.rejects(externo.buscarPorCep("74000-000"), { codigo: "cep_nao_encontrado" });
    assert.deepEqual(chamadas.map(url => url.pathname), ["/brasilapi/74000000", "/viacep/74000000/json/"]);
});

test("falha da previsão impede o resultado mesmo com AQI disponível", async () => {
    const { externo } = simularApis({ clima: null, aqi: { current: { us_aqi: 42 } } });
    await assert.rejects(externo.buscarPorCoordenadas({ latitude: -16.7, longitude: -49.3 }), /consultar o clima externo/);
});

test("coordenadas decimais e em graus aceitam extremos geográficos e recusam componentes inválidos", () => {
    const { interpretarCoordenadas } = carregar(["scripts/external/browser-location-service.js"]).BrowserLocationService;
    for (const [texto, latitude, longitude] of [
        ["90; -180", 90, -180], ["0 0", 0, 0],
        ['23°30′00″S 46°30′00″O', -23.5, -46.5],
        ['23°30′00″N, 46°30′00″E', 23.5, 46.5],
    ]) {
        const ponto = interpretarCoordenadas(texto);
        assert.equal(ponto?.latitude, latitude);
        assert.equal(ponto?.longitude, longitude);
    }
    for (const texto of ["", "90.1, 0", "0, 180.1", "0,0,0",
        '24°60′00″N 46°30′00″E', '24°30′60″N 46°30′00″E',
        '90°00′01″N 46°30′00″E']) {
        assert.equal(interpretarCoordenadas(texto), null, texto);
    }
});

const { ClimateSeason, ClimateMoon } = carregar([
    "scripts/data/data-utils.js", "scripts/charts/season.js", "scripts/charts/moon.js",
]);

test("estações mudam nos limites civis e separam progresso anual do progresso da estação", () => {
    for (const [anterior, data, antes, depois, progressoAno] of [
        ["19-03-2026", "20-03-2026", "verao", "outono", "25.00"],
        ["20-06-2026", "21-06-2026", "outono", "inverno", "50.00"],
        ["21-09-2026", "22-09-2026", "inverno", "primavera", "75.00"],
        ["20-12-2026", "21-12-2026", "primavera", "verao", "0.00"],
    ]) {
        assert.equal(ClimateSeason.getState(anterior).estacao.chave, antes);
        const estado = ClimateSeason.getState(data);
        assert.equal(estado.estacao.chave, depois);
        assert.equal(estado.progressoAno, progressoAno);
        assert.equal(estado.progressoEstacao, "0.00");
    }
    assert.equal(ClimateSeason.getState("01-01-2027").estacao.inicio.getFullYear(), 2026);
});

test("fase lunar aproximada diferencia a referência de lua nova e o meio do ciclo", () => {
    const nova = ClimateMoon.getState("06-01-2000");
    const cheia = ClimateMoon.getState("21-01-2000");
    assert.equal(nova.fase.chave, "nova");
    assert.ok(nova.iluminacao <= 2);
    assert.equal(cheia.fase.chave, "cheia");
    assert.ok(cheia.iluminacao >= 98);
    assert.ok(cheia.proximaNova > cheia.data);
    assert.ok(cheia.proximaCheia >= cheia.data);
});
