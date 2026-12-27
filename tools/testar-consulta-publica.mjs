import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { chromium } from "playwright-core";

const executavel = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);
const navegador = await chromium.launch({ executablePath: executavel });
test.after(() => navegador.close());

const origem = "https://estacao.test/";
const agora = new Date("2026-12-09T15:00:00Z");
const dados = {
    atualizadoEm: "2026-12-09T14:35:00Z",
    fusoHorario: "America/Sao_Paulo",
    dataLocal: "2026-12-09",
    origem: { tipo: "coordenadas", rotulo: "Ponto informado por coordenadas",
        latitude: -21.123456, longitude: -45.654321, precisao: 15, cep: "01234567" },
    climaAtual: { velocidadeVento: 9, rajadaVento: 20, direcaoVento: 0, temperatura: 24.5, umidade: 55, extra: { latitude: -21.123456 } },
    aqi: { valor: null },
    previsaoDiaria: {},
    previsaoCurtoPrazo: [],
    seriesHorarias: { horarios: [] },
};
const html = readFileSync("index.html", "utf8")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "")
    .replace(/<link\b[^>]*>/g, "");

async function preparar(t) {
    const pagina = await navegador.newPage({ timezoneId: "America/Sao_Paulo" });
    t.after(() => pagina.close());
    await pagina.route("**/*", rota => rota.request().url() === origem
        ? rota.fulfill({ contentType: "text/html", body: html })
        : rota.abort());
    await pagina.clock.setFixedTime(agora);
    await pagina.goto(origem);
    return pagina;
}

async function iniciarModoPublico(pagina, resposta) {
    for (const path of [
        "scripts/config.js", "scripts/data/data-utils.js", "scripts/data/environmental-insights.js",
        "scripts/charts/chart-utils.js", "scripts/charts/rain.js", "scripts/charts/solar.js",
        "scripts/charts/season.js", "scripts/charts/moon.js", "scripts/charts/aqi.js", "scripts/ui/ui.js",
        "scripts/external/browser-location-service.js", "scripts/data/vento.js", "scripts/views/vento-view.js", "scripts/views/public-weather-view.js",
    ]) await pagina.addScriptTag({ path });
    await pagina.evaluate(dadosSimulados => {
        window.chamadasClima = [];
        window.ClimateAssets = { carregarChart: async () => {} };
        window.ExternalWeatherService = { async buscarPorCoordenadas(ponto) {
            window.chamadasClima.push(ponto);
            if (!dadosSimulados) throw new Error("A restauração não deve consultar o clima.");
            return { ...dadosSimulados, atualizadoEm: new Date(dadosSimulados.atualizadoEm) };
        } };
        window.ClimateAqi.setup();
        window.PublicWeatherView.setup();
        window.PublicWeatherView.mostrar();
    }, resposta);
}

test("modo público persiste só o resultado permitido e o restaura após recarregar", async t => {
    const pagina = await preparar(t);
    await iniciarModoPublico(pagina, dados);
    await pagina.getByRole("button", { name: "Coordenada", exact: true }).click();
    await pagina.locator("#publicSearchInput").fill("-21.123456, -45.654321");
    await pagina.locator("#publicSearchButton").click();
    await pagina.waitForFunction(() => document.querySelector("#publicSearchStatus").textContent.includes("Dados climáticos carregados"));
    assert.match(await pagina.locator(".public-location").innerText(), /desatualizado/);

    const primeiraConsulta = await pagina.evaluate(() => ({
        chamadas: window.chamadasClima,
        salvo: sessionStorage.getItem(window.AppConfig.publicData.sessionKey),
        persistente: localStorage.getItem(window.AppConfig.publicData.sessionKey),
    }));
    assert.deepEqual(primeiraConsulta.chamadas, [{
        latitude: -21.123456, longitude: -45.654321,
        origem: { tipo: "coordenadas", rotulo: "Ponto informado por coordenadas", precisao: undefined },
    }]);
    assert.doesNotMatch(primeiraConsulta.salvo, /latitude|longitude|precisao|cep|-21\.123456|-45\.654321|01234567/);
    assert.equal(JSON.parse(primeiraConsulta.salvo).dados.climaAtual.temperatura, 24.5);
    assert.equal(primeiraConsulta.persistente, null);

    await pagina.reload();
    await iniciarModoPublico(pagina, null);
    await pagina.locator(".public-location").waitFor();
    assert.match(await pagina.locator("#publicResults").innerText(), /24[.,]5/);
    assert.match(await pagina.locator("#publicWind summary").first().innerText(), /Vindo do norte/);
    assert.match(await pagina.locator("#publicSearchStatus").textContent(), /sessão restaurada/);
    assert.deepEqual(await pagina.evaluate(() => window.chamadasClima), []);
});

test("vento classifica a velocidade sem confundir rajadas, calmaria e dados ausentes", async t => {
    const pagina = await preparar(t);
    await iniciarModoPublico(pagina, dados);
    const resultados = await pagina.evaluate(base => {
        const raiz = document.createElement("div");
        return [0, 1, 19.9, 20, 38.9, 39, 61.9, 62, null].map(velocidadeVento => {
            const climaAtual = { velocidadeVento, rajadaVento: 80, direcaoVento: velocidadeVento === null ? null : 0 };
            window.VentoView.renderizar(raiz, { ...base, climaAtual }, {}, "publico", { horarios: [] });
            const resumo = raiz.querySelector("summary");
            return { nivel: resumo.querySelector(".wind-level")?.textContent ?? null,
                texto: resumo.textContent, seta: Boolean(resumo.querySelector("svg")) };
        });
    }, dados);
    assert.deepEqual(resultados.map(r => r.nivel), ["Calmaria", "Fraco", "Fraco", "Moderado", "Moderado", "Forte", "Forte", "Muito forte", null]);
    assert.equal(resultados[0].seta, false);
    assert.doesNotMatch(resultados[0].texto, /Vindo|Direção/);
    assert.equal(resultados[1].seta, true);
    assert.equal(resultados.at(-1).seta, false);
    assert.match(resultados.at(-1).texto, /Indisponível.*Direção indisponível.*Rajadas de até 80 km\/h/s);
});

test("regressão: AQI externo ausente aparece indisponível também no cabeçalho", async t => {
    const pagina = await preparar(t);
    await iniciarModoPublico(pagina, dados);
    await pagina.getByRole("button", { name: "Coordenada", exact: true }).click();
    await pagina.locator("#publicSearchInput").fill("-21.123456, -45.654321");
    await pagina.locator("#publicSearchButton").click();
    await pagina.waitForFunction(() => document.querySelector("#publicSearchStatus").textContent.includes("Dados climáticos carregados"));
    assert.equal(await pagina.locator("#aqiIndicator .aqi-indicator__value").textContent(), "--");
});

for (const [nome, cidades] of [
    ["resultado único consulta diretamente", [{ rotulo: "São Carlos - SP" }]],
    ["resultados ambíguos exigem escolha", [{ rotulo: "São Carlos - SC" }, { rotulo: "São Carlos - SP" }]],
]) {
    test(`busca por cidade: ${nome}`, async t => {
        const pagina = await preparar(t);
        await iniciarModoPublico(pagina, null);
        await pagina.evaluate(({ opcoes, resposta }) => {
            window.ExternalWeatherService.pesquisarCidades = async termo => {
                if (termo !== "São Carlos") throw new Error("Termo de busca inesperado.");
                return opcoes;
            };
            window.ExternalWeatherService.buscarPorCidade = async cidade => {
                window.chamadasClima.push(cidade.rotulo);
                return { ...resposta, atualizadoEm: new Date(resposta.atualizadoEm),
                    origem: { tipo: "cidade", rotulo: cidade.rotulo } };
            };
        }, { opcoes: cidades, resposta: dados });
        await pagina.getByRole("button", { name: "Cidade", exact: true }).click();
        await pagina.locator("#publicSearchInput").fill("São Carlos");
        await pagina.locator("#publicSearchButton").click();

        const lista = pagina.locator("#publicCityResults");
        if (cidades.length > 1) {
            await lista.waitFor();
            assert.equal(await lista.getByRole("listitem").count(), 2);
            assert.deepEqual(await pagina.evaluate(() => window.chamadasClima), []);
            const primeiraCidade = lista.getByRole("button", { name: "Consultar clima de São Carlos - SC" });
            await pagina.waitForFunction(() => document.activeElement?.textContent === "São Carlos - SC");
            assert.equal(await primeiraCidade.count(), 1);
            await lista.getByRole("button", { name: "Consultar clima de São Carlos - SP" }).press("Enter");
        }
        await pagina.locator(".public-location").waitFor();
        assert.match(await pagina.locator(".public-location").innerText(), /São Carlos - SP/);
        assert.match(await pagina.locator("#publicWind summary").first().innerText(), /Vindo do norte/);
        assert.equal(await lista.isVisible(), false);
        assert.deepEqual(await pagina.evaluate(() => window.chamadasClima), ["São Carlos - SP"]);
    });
}

for (const [nome, conteudo, removido] of [
    ["expirado", JSON.stringify({ salvoEm: "2026-12-09T13:59:59Z", dados }), true],
    ["corrompido", "{JSON interrompido", false],
]) {
    test(`cache público ${nome} mantém o formulário disponível`, async t => {
        const pagina = await preparar(t);
        await pagina.addScriptTag({ path: "scripts/config.js" });
        await pagina.evaluate(valor => sessionStorage.setItem(window.AppConfig.publicData.sessionKey, valor), conteudo);
        await iniciarModoPublico(pagina, null);
        assert.equal(await pagina.locator(".public-location").count(), 0);
        assert.equal(await pagina.locator("#publicSearchInput").isEnabled(), true);
        const cache = await pagina.evaluate(() => sessionStorage.getItem(window.AppConfig.publicData.sessionKey));
        if (removido) assert.equal(cache, null);
    });
}
