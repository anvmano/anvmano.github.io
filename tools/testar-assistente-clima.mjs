import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { chromium } from "playwright-core";

let instante = Date.parse("2026-12-06T13:00:00Z");
class DataTeste extends Date {
    constructor(...args) { super(...(args.length ? args : [instante])); }
    static now() { return instante; }
}
const estado = { consultas: [], localizacoes: 0, instrucoes: [], probabilidade: 70, umidade: 85, falharApi: false, falharIa: false, negar: false, desatualizado: false, fuso: "America/Sao_Paulo" };
const contexto = { Date: DataTeste, console, URL, Intl, window: null };
contexto.window = contexto;
contexto.ClimateDiagnostics = { depurar() {} };
contexto.AppConfig = { externalApis: { openMeteoForecastUrl: "https://teste/clima", openMeteoArchiveUrl: "https://teste/arquivo", openMeteoAirQualityUrl: "https://teste/aqi" } };
contexto.ClimateAIService = { async generateText(instrucao) {
    if (instrucao.includes("Schema obrigatório")) return "{}";
    estado.instrucoes.push(instrucao);
    if (estado.falharIa) throw new Error("IA offline");
    return estado.textoIa ?? "Interpretação da API simulada.";
} };
contexto.BrowserLocationService = { async obterLocalizacaoAtual() {
    estado.localizacoes++;
    if (estado.negar) throw Object.assign(new Error("Negada"), { codigo: 1 });
    return { latitude: -23.12345, longitude: -46.54321 };
} };
contexto.fetch = async valor => {
    const url = new URL(valor);
    if (url.pathname === "/aqi") return { ok: true, json: async () => ({}) };
    estado.consultas.push(url);
    if (estado.falharApi) throw new Error("API offline");
    if (url.searchParams.has("start_date")) {
        if (estado.erroHistorico) return { ok: false };
        const primeiro = Date.parse(url.searchParams.get("start_date") + "T03:00:00Z") / 1000;
        const ultimo = Date.parse(url.searchParams.get("end_date") + "T03:00:00Z") / 1000;
        const time = Array.from({ length: (ultimo - primeiro) / 3600 + 24 }, (_, i) => primeiro + i * 3600);
        return { ok: true, json: async () => estado.semHistorico ? {} : {
            timezone: estado.fuso,
            hourly: { time, wind_speed_10m: time.map((_, i) => i % 24 === 15 ? 34 : 7),
                wind_gusts_10m: time.map((_, i) => i % 24 === 15 ? 52 : 11), wind_direction_10m: time.map(() => 90) },
            daily: { time: [primeiro], wind_speed_10m_max: [34], wind_gusts_10m_max: [52], wind_direction_10m_dominant: [90] },
        } };
    }
    const inicio = Date.parse("2026-12-05T00:00:00Z") / 1000;
    const time = Array.from({ length: 17 * 24 }, (_, i) => inicio + i * 3600);
    const serie = valor => time.map(() => valor);
    const horarioChuva = Date.parse("2026-12-07T18:00:00Z") / 1000;
    const dados = {
        timezone: estado.fuso, current: { wind_speed_10m: estado.calmaria ? 0 : 18, wind_direction_10m: estado.semDirecao ? null : 45, wind_gusts_10m: 30, time: (instante - (estado.desatualizado ? 7200000 : 0)) / 1000, temperature_2m: 26, relative_humidity_2m: 82, pressure_msl: 1010, precipitation: 0, rain: 0, weather_code: 3 },
        hourly: { time, temperature_2m: serie(26), apparent_temperature: serie(28), dew_point_2m: serie(23), relative_humidity_2m: serie(estado.umidade), pressure_msl: time.map((_, i) => 1010 - i / 100),
            precipitation_probability: time.map(t => estado.probabilidade === null ? null : t === horarioChuva ? estado.probabilidade : 20),
            precipitation: serie(1.2), rain: serie(1), showers: serie(0.2), weather_code: serie(61), cloud_cover: serie(90), wind_direction_10m: time.map(t => t === horarioChuva ? 270 : 0), wind_speed_10m: serie(12), wind_gusts_10m: serie(20), uv_index: serie(2) },
        daily: { wind_speed_10m_max: Array(15).fill(24), wind_gusts_10m_max: Array(15).fill(41), time: Array.from({ length: 15 }, (_, i) => Date.parse("2026-12-06T03:00:00Z") / 1000 + i * 86400), precipitation_probability_max: Array(15).fill(90), precipitation_sum: Array(15).fill(8) },
    };
    return { ok: true, json: async () => dados };
};
vm.createContext(contexto);
const modulos = ["scripts/data/vento.js", "scripts/data/data-utils.js", "scripts/external/external-weather-service.js", ...["config", "format", "metrics", "intent", "planner", "solar", "weather", "query"].map(nome => `scripts/assistant/assistant-${nome}.js`)];
for (const arquivo of modulos) vm.runInContext(fs.readFileSync(arquivo, "utf8"), contexto, { filename: arquivo });
const base = { activeTab: "Tab1", selectedDate: "01-01-2020", latestData: {} };
const responder = (pergunta, extras = {}) => contexto.ClimateAssistant.query.answerQuestionDetailed(pergunta, { ...base, ...extras });

// Sem localização, nenhuma chamada de IA, geolocalização ou clima ocorre antes do consentimento.
let resposta = await responder("Qual a chance de chuva amanhã às 14h?");
assert.equal(resposta.result.needsLocation, true);
assert.equal(estado.consultas.length, 0);
assert.equal(estado.localizacoes, 0);
assert.equal(estado.instrucoes.length, 0);
estado.negar = true;
resposta = await responder("Vai chover?", { autorizarLocalizacao: true });
assert.match(resposta.answer, /negado/);
assert.equal(estado.consultas.length, 0);
estado.negar = false;

resposta = await responder("Qual a chance de chuva amanhã às 14h?", { autorizarLocalizacao: true });
assert.equal(resposta.result.periodo.data, "2026-12-07");
assert.equal(resposta.result.periodo.hora, "14");
assert.equal(resposta.result.maiorProbabilidadeHoraria, 70);
assert.equal(resposta.result.coberturaParcial, false);
const memoriaClima = resposta.result.resolvedIntent;
assert.equal(resposta.result.previsaoHorariaDia.fimIntervalo.length, 24);
assert.ok(resposta.result.previsaoHorariaDia.inicioIntervalo.includes("2026-12-07 14:00"));
assert.equal(resposta.result.previsaoHorariaDia.umidade[0], 85);
assert.equal(resposta.result.previsaoHorariaDia.pressao[0] > 1000, true);
for (const campo of ["temperatura", "precipitacao", "nebulosidade", "velocidadeVento", "rajadaVento", "pontoOrvalho"]) assert.equal(resposta.result.previsaoHorariaDia[campo].length, 24);
const instrucao = estado.instrucoes.at(-1);
assert.ok(instrucao.includes('"umidade":[85'));
assert.ok(instrucao.includes('"pressao":['));
assert.equal(instrucao.includes("-23.12345"), false);
assert.equal(instrucao.includes("-46.54321"), false);
assert.equal(instrucao.includes("01-01-2020"), false);
assert.equal(estado.consultas.at(-1).searchParams.get("forecast_hours"), "360");
for (const campo of ["relative_humidity_2m", "pressure_msl", "precipitation_probability", "cloud_cover", "wind_speed_10m"]) assert.ok(estado.consultas.at(-1).searchParams.get("hourly").includes(campo));

// A conversa conserva a data e consulta novamente a API, sem pedir a localização outra vez.
const localizacoes = estado.localizacoes;
const consultas = estado.consultas.length;
resposta = await responder("E às 18h?", { chatMemory: resposta.result.resolvedIntent });
assert.equal(resposta.result.periodo.data, "2026-12-07");
assert.equal(resposta.result.periodo.hora, "18");
assert.equal(estado.localizacoes, localizacoes);
assert.equal(estado.consultas.length, consultas + 1);
resposta = await responder("Vai chover hoje entre 14h e 18h?");
assert.equal(resposta.result.periodo.data, "2026-12-06");
assert.equal(resposta.result.periodo.faixa.start, "14");
assert.equal(resposta.result.coberturaParcial, false);
resposta = await responder("Vai chover em 20/12/2026 às 23h?");
assert.equal(resposta.result.periodo.data, "2026-12-20");
assert.equal(resposta.result.coberturaParcial, false);
assert.match((await responder("Vai chover em 21/12/2026?")).answer, /fora da previsão/);
assert.match((await responder("Vai chover entre 22h e 4h?")).answer, /mesmo dia/);

// Percentual zero é válido; ausência não é convertida em zero e não vai à IA.
estado.probabilidade = 0;
resposta = await responder("Chuva amanhã às 14h?");
assert.equal(resposta.result.maiorProbabilidadeHoraria, 0);
estado.probabilidade = null;
const instrucoesAntes = estado.instrucoes.length;
resposta = await responder("Chuva amanhã às 14h?");
assert.match(resposta.answer, /não disponibilizou/);
assert.equal(estado.instrucoes.length, instrucoesAntes);
estado.falharIa = true;
resposta = await responder("Quanto está ventando agora?");
assert.match(resposta.answer, /nordeste .*45°.*18 km.h.*30 km.h/);
assert.equal(resposta.result.vento.beaufort, 3);
estado.calmaria = true;
assert.match((await responder("Está ventando?")).answer, /calmaria .*0 km.h/);
estado.calmaria = false;
estado.semDirecao = true;
assert.match((await responder("Vento agora?")).answer, /18 km.h.*direção indisponível.*30 km.h/);
estado.semDirecao = false;
assert.match((await responder("O vento está aumentando?")).answer, /12 km.h para 12 km.h/);
const restante = await responder("Vento daqui até o fim do dia?");
assert.equal(restante.result.vento.horarios[0], "2026-12-06 10:00");
assert.equal(restante.result.vento.horarios.at(-1), "2026-12-06 23:00");
const ateAgora = await responder("Quando foi a maior rajada hoje até agora?");
assert.equal(ateAgora.result.vento.horarios.at(-1), "2026-12-06 10:00");
assert.match(ateAgora.answer, /23h–00h/);
assert.match((await responder("Vento e chuva agora?")).answer, /18 km.h.*chuva indisponível/);
resposta = await responder("De onde vai soprar amanhã às 15h?");
assert.match(resposta.answer, /oeste .*270°/);
assert.equal(resposta.result.vento.horarios[0], "2026-12-07 15:00");
assert.match((await responder("E a rajada?", { chatMemory: resposta.result.resolvedIntent })).answer, /14h–15h/);
resposta = await responder("Qual foi a máxima do vento nas últimas 24 horas?");
assert.equal(resposta.result.vento.velocidades, 24);
assert.equal(resposta.result.vento.horarios[0], "2026-12-05 11:00");
assert.match((await responder("E a mínima?", { chatMemory: resposta.result.resolvedIntent })).answer, /24 horas.*mínima 12 km.h/);
resposta = await responder("E amanhã?", { chatMemory: resposta.result.resolvedIntent });
assert.match(resposta.answer, /máxima 24 km.h/);
assert.match((await responder("E a rajada?", { chatMemory: resposta.result.resolvedIntent })).answer, /rajada máxima 41 km.h/);
// A série normal não cobre esses dias inteiros. O histórico tem valores distintos dos atuais.
resposta = await responder("Como estava o vento ontem?");
assert.equal(resposta.result.periodo.data, "2026-12-05");
assert.equal(resposta.result.vento.velocidades, 24);
assert.equal(resposta.result.climaAtual, null);
assert.equal(resposta.result.previsaoHorariaDia.fimIntervalo[0], "2026-12-05 00:00");
assert.match(resposta.answer, /05\/12\/2026.*máxima 34 km.h.*rajada máxima 52 km.h/);
assert.equal(estado.consultas.at(-1).searchParams.get("start_date"), "2026-12-05");
assert.equal(estado.consultas.at(-1).searchParams.get("end_date"), "2026-12-05");
assert.equal(estado.consultas.at(-1).searchParams.get("timezone"), "America/Sao_Paulo");
assert.ok(estado.instrucoes.at(-1).includes('"tipo_resultado":"historico_vento"'));
assert.ok(!estado.instrucoes.at(-1).includes('"velocidadeVento":18'));
resposta = await responder("E anteontem às 15h?", { chatMemory: resposta.result.resolvedIntent });
assert.match(resposta.answer, /04\/12\/2026 às 15h.*34 km.h.*52 km.h/);
assert.match((await responder("E a rajada?", { chatMemory: resposta.result.resolvedIntent })).answer, /04\/12\/2026 às 15h.*14h–15h/);
for (const pergunta of ["Quanto ventou há 3 dias?", "Vento três dias atrás?", "Qual foi a maior rajada no dia 3?", "Vento em 03/12?", "Vento no dia 3 de dezembro de 2026?"]) {
    assert.equal((await responder(pergunta)).result.periodo.data, "2026-12-03", pergunta);
}
for (const pergunta of ["Vento em 06/12/2025?", "Vento em 2025-12-06?", "Vento na data selecionada?"]) {
    resposta = await responder(pergunta, { selectedDate: "06-12-2025" });
    assert.equal(resposta.result.periodo.data, "2025-12-06");
    assert.equal(estado.consultas.at(-1).pathname, "/arquivo");
    assert.equal(resposta.result.vento.maximaDiaria, 34);
}
resposta = await responder("Vento nas últimas 48h?");
assert.equal(resposta.result.vento.velocidades, 48);
assert.equal(resposta.result.vento.horarios.at(-1), "2026-12-06 10:00");
assert.equal(resposta.result.vento.horarios[0], "2026-12-04 11:00");
assert.match((await responder("Vento nos últimos 93 dias?")).answer, /92 dias/);
assert.match((await responder("Vento em 31/02/2026?")).answer, /data válida/);
assert.match((await responder("Vento em 01/01/1939?")).answer, /1940/);
estado.semHistorico = true;
assert.match((await responder("Vento ontem?")).answer, /não retornou dados/);
estado.semHistorico = false;
estado.erroHistorico = true;
assert.match((await responder("Vento ontem?")).answer, /Não consegui consultar o histórico/);
estado.erroHistorico = false;
assert.equal(estado.instrucoes.at(-1).includes("-23.12345"), false);
estado.falharIa = false;
estado.probabilidade = 70;
estado.umidade = null;
resposta = await responder("Chuva amanhã às 14h?");
assert.ok(resposta.result.camposAusentes.includes("umidade"));
assert.equal(resposta.result.previsaoHorariaDia.umidade[0], null);
estado.umidade = 85;
estado.falharIa = true;
resposta = await responder("Chuva amanhã às 14h?");
assert.match(resposta.answer, /70%/);
assert.match(resposta.answer, /entre 14h e 15h/);
assert.match(resposta.answer, /1,2 mm/);
assert.match(resposta.answer, /umidade de 85%/);
assert.match(resposta.answer, /pressão de [\d.,]+ hPa/);
assert.doesNotMatch(resposta.answer, /Fonte:|Open-Meteo/i);
resposta = await responder("Amanhã vai chover?");
assert.match(resposta.answer, /70% de chance horária máxima/);
assert.match(resposta.answer, /das 14:00 às 15:00/);
assert.match(resposta.answer, /28,8 mm/);
estado.umidade = null;
resposta = await responder("Amanhã vai chover?");
assert.match(resposta.answer, /dados incompletos/);
assert.doesNotMatch(resposta.answer, /umidade de 0%/);
estado.umidade = 85;
estado.falharIa = false;
estado.falharApi = true;
assert.match((await responder("Chuva amanhã?")).answer, /não tenho uma previsão atualizada/);
estado.falharApi = false;
estado.desatualizado = true;
assert.match((await responder("Chuva amanhã?")).answer, /desatualizadas/);
estado.desatualizado = false;

// Origem já autorizada na Estação evita nova permissão e a janela pública não muda.
contexto.ClimateAssistant.weather.encerrarSessao();
const origem = { latitude: -10, longitude: -50, rotulo: "Local da Estação" };
resposta = await responder("Vai chover hoje?", { dadosClimaExterno: { origem } });
assert.equal(estado.localizacoes, localizacoes);
assert.equal(resposta.result.local, "Local da Estação");
await contexto.ExternalWeatherService.buscarPorCoordenadas(origem);
assert.equal(estado.consultas.at(-1).searchParams.get("forecast_hours"), "13");
estado.fuso = "America/Rio_Branco";
resposta = await responder("Chuva amanhã às 12h?", { dadosClimaExterno: { origem } });
assert.equal(resposta.result.maiorProbabilidadeHoraria, 70);
estado.fuso = "America/Sao_Paulo";

// Uma consulta dos sensores não herda horário ou data da previsão externa anterior.
resposta = await responder("E a temperatura do quarto?", {
    selectedDate: "06-12-2026", chatMemory: memoriaClima,
    latestData: { room: { "06-12-2026": { "10-00": { a: { Temperatura: 24 } } } } },
});
assert.equal(resposta.result.resolvedIntent.hour, null);
assert.equal(resposta.result.resolvedIntent.period.dates[0], "06-12-2026");
assert.equal(resposta.result.resolvedIntent.environments[0].dataKey, "room");

// O dia local pode estar à frente do relógio usado pelos sensores.
estado.fuso = "Pacific/Kiritimati";
resposta = await responder("Vai chover amanhã?", { dadosClimaExterno: { origem } });
assert.equal(resposta.result.periodo.data, "2026-12-08");
estado.fuso = "America/Sao_Paulo";

// Reproduz a pergunta do celular. A classificação, a consulta e o texto final devem usar o dia 24.
const instanteAnterior = instante;
instante = Date.parse("2026-12-27T16:33:00Z");
const perguntaCelular = "Qual a velocidade máxima do vento no dia a24/12/2026?";
const localAutorizado = { dadosClimaExterno: { origem } };
estado.textoIa = "A previsão contempla apenas o dia 27/12/2026, com máxima de 11,3 km/h.";
resposta = await responder(perguntaCelular, localAutorizado);
assert.equal(resposta.result.periodo.data, "2026-12-24");
assert.equal(estado.consultas.at(-1).searchParams.get("start_date"), "2026-12-24");
assert.equal(estado.consultas.at(-1).searchParams.get("end_date"), "2026-12-24");
assert.ok(estado.instrucoes.at(-1).includes('"periodo":{"data":"2026-12-24"'));
assert.match(resposta.answer, /24\/12\/2026.*máxima 34 km\/h.*15h/);
assert.doesNotMatch(resposta.answer, /27\/12\/2026|11,3/);
estado.textoIa = null;
estado.falharIa = true;
for (const data of ["a24/12/2026", "24/12/2026", "dia24/12/2026", "a24/12", "24 / 12 / 2026"]) {
    const consulta = await responder("Qual a máxima do vento em " + data + "?", localAutorizado);
    assert.equal(consulta.result.periodo.data, "2026-12-24", data);
    assert.match(consulta.answer, /24\/12\/2026.*34 km\/h/);
}
for (const data of ["a024/12/2026", "24/12/26", "24/12/202", "24/13/2026", "24/12/2026 e 25/12/2026"]) {
    const consulta = await responder("Qual a máxima do vento no dia " + data + "?", localAutorizado);
    assert.equal(consulta.result.needsClarification, true, data);
    assert.doesNotMatch(consulta.answer, /km\/h/);
}
instante = instanteAnterior;
estado.falharIa = false;

// Logout invalida inclusive consultas de localização em andamento e apaga as coordenadas.
contexto.ClimateAssistant.weather.encerrarSessao();
let concluirLocalizacao;
const obterLocalizacao = contexto.BrowserLocationService.obterLocalizacaoAtual;
contexto.BrowserLocationService.obterLocalizacaoAtual = async () => {
    throw Object.assign(new Error("Margem alta"), { codigo: "localizacao_imprecisa" });
};
const consultasAntesDaRecusa = estado.consultas.length;
assert.match((await responder("Vai chover?", { autorizarLocalizacao: true })).answer, /Informar coordenadas na aba Estação/);
assert.equal(estado.consultas.length, consultasAntesDaRecusa);
contexto.BrowserLocationService.obterLocalizacaoAtual = () => new Promise(resolve => { concluirLocalizacao = resolve; });
const pendente = responder("Vai chover?", { autorizarLocalizacao: true });
contexto.ClimateAssistant.weather.encerrarSessao();
concluirLocalizacao(origem);
await assert.rejects(pendente, /encerrada com a sessão/);
contexto.BrowserLocationService.obterLocalizacaoAtual = obterLocalizacao;
assert.equal((await responder("Vai chover?")).result.needsLocation, true);
assert.equal(contexto.ClimateAssistant.weather.isWeatherQuestion("E a umidade da sala?", { source: "clima_externo" }), false);
console.log("Clima: API completa, consentimento, períodos, fuso, ausências, falhas, memória e encerramento de sessão aprovados.");

// UI real em navegador: consentimento explícito, retomada da pergunta e botão acessível no mobile.
const executavel = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(fs.existsSync);
const navegador = await chromium.launch({ executablePath: executavel, headless: true });
try {
    const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });
    const html = fs.readFileSync("index.html", "utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "").replace(/<link\b[^>]*>/g, "");
    await pagina.setContent(html);
    for (const css of ["tokens", "base", "chat"]) await pagina.addStyleTag({ path: path.resolve(`styles/${css}.css`) });
    await pagina.exposeFunction("buscarApiSimulada", async url => (await contexto.fetch(url)).json());
    await pagina.evaluate(agora => {
        const DataNativa = Date;
        window.Date = class extends DataNativa {
            constructor(...args) { super(...(args.length ? args : [agora])); }
            static now() { return agora; }
        };
        window.solicitacoesLocalizacao = 0;
        Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition(sucesso) {
            window.solicitacoesLocalizacao++;
            sucesso({ coords: { latitude: -23.12345, longitude: -46.54321, accuracy: 20 } });
        } } });
        window.fetch = async url => ({ ok: true, json: () => window.buscarApiSimulada(String(url)) });
        window.AppConfig = { externalApis: { openMeteoForecastUrl: "https://teste/clima", openMeteoAirQualityUrl: "https://teste/aqi" } };
        window.ClimateAIService = { async generateText(instrucao) {
            if (instrucao.includes("Schema obrigatório")) return "{}";
            window.ultimoContextoIa = JSON.parse(instrucao.split("\nDados: ")[1]);
            if (window.ultimoContextoIa.tipo_resultado === "historico_vento") return "Só há dados para 06/12/2026.";
            return `Previsão interpretada: ${window.ultimoContextoIa.maiorProbabilidadeHoraria}% no intervalo consultado.`;
        } };
        document.getElementById("aiChat").hidden = false;
    }, instante);
    for (const arquivo of [...modulos, "scripts/external/browser-location-service.js"]) await pagina.addScriptTag({ path: path.resolve(arquivo) });
    await pagina.addScriptTag({ path: path.resolve("scripts/assistant/assistant-ui.js") });
    await pagina.evaluate(() => { window.ClimateAssistant.ui.setup({ getContext: () => ({}) }); });
    await pagina.locator("#aiChatToggle").click();
    await pagina.locator("#aiChatInput").fill("Vai chover amanhã às 14h?");
    await pagina.locator("#aiChatSubmit").click();
    const botao = pagina.getByRole("button", { name: "Usar minha localização", exact: true });
    await botao.waitFor();
    assert.equal(await pagina.evaluate(() => window.solicitacoesLocalizacao), 0);
    const caixa = await botao.boundingBox();
    assert.ok(caixa.height >= 44 && caixa.x >= 0 && caixa.x + caixa.width <= 390);
    await botao.focus();
    await pagina.keyboard.press("Enter");
    await pagina.getByText("Previsão interpretada: 70% no intervalo consultado.", { exact: true }).waitFor();
    assert.equal(await pagina.evaluate(() => window.solicitacoesLocalizacao), 1);
    assert.equal(await pagina.evaluate(() => window.ultimoContextoIa.previsaoHorariaDia.umidade.length), 24);
    assert.equal(await pagina.locator(".ai-chat__message--user").count(), 1);
    await pagina.locator("#aiChatInput").fill("E às 18h?");
    await pagina.locator("#aiChatSubmit").click();
    await pagina.getByText("Previsão interpretada: 20% no intervalo consultado.", { exact: true }).waitFor();
    assert.equal(await pagina.evaluate(() => window.ultimoContextoIa.periodo.data), "2026-12-07");
    assert.equal(await pagina.evaluate(() => window.solicitacoesLocalizacao), 1);
    await pagina.locator("#aiChatInput").fill("Qual a velocidade máxima do vento no dia a03/12/2026?");
    await pagina.locator("#aiChatSubmit").click();
    await pagina.getByText(/03\/12\/2026.*máxima 34 km\/h.*15h/).waitFor();
    assert.equal(await pagina.evaluate(() => window.ultimoContextoIa.periodo.data), "2026-12-03");
    assert.equal(await pagina.evaluate(() => window.solicitacoesLocalizacao), 1);
    await pagina.evaluate(() => window.ClimateAssistant.ui.encerrarSessao());
    assert.equal(await pagina.locator(".ai-chat__location").count(), 0);
    console.log("UI: consentimento por botão, teclado, retomada sem duplicação e limpeza aprovados em 390px.");
} finally {
    await navegador.close();
}
