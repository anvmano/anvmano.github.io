import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { chromium } from "playwright-core";

const ler = arquivo => fs.readFileSync(path.resolve(arquivo), "utf8");
const carregar = (arquivo, contexto) => vm.runInNewContext(ler(arquivo), contexto, { filename: arquivo });

// Uma estimativa antiga e imprecisa não deve vencer uma leitura nova.
const solicitacoesGPS = [];
let erroGPS;
let margemGPS = 15;
let observadorEncerrado;
const gps = { window: {}, setTimeout, clearTimeout, navigator: { geolocation: {
    getCurrentPosition(sucesso, falha, opcoes) {
        const { enableHighAccuracy, maximumAge } = opcoes;
        solicitacoesGPS.push([enableHighAccuracy, maximumAge]);
        if (erroGPS === 1 || (erroGPS === 3 && enableHighAccuracy)) {
            falha({ code: erroGPS, PERMISSION_DENIED: 1, TIMEOUT: 3 });
            return;
        }
        sucesso({ coords: { latitude: -23, longitude: -46, accuracy: enableHighAccuracy ? margemGPS : 4000 } });
    },
    watchPosition(sucesso, falha, opcoes) {
        solicitacoesGPS.push([opcoes.enableHighAccuracy, opcoes.maximumAge]);
        queueMicrotask(() => sucesso({ coords: { latitude: -24, longitude: -47, accuracy: 12 } }));
        return 87;
    },
    clearWatch(id) { observadorEncerrado = id; },
} } };
carregar("scripts/external/browser-location-service.js", gps);
const localizar = gps.window.BrowserLocationService.obterLocalizacaoAtual;
assert.equal((await localizar()).precisao, 15);
assert.deepEqual(solicitacoesGPS.splice(0), [[true, 0]]);
margemGPS = 4000;
assert.equal((await localizar()).latitude, -24);
assert.equal(observadorEncerrado, 87);
assert.deepEqual(solicitacoesGPS.splice(0), [[true, 0], [true, 0]]);
erroGPS = 3;
await assert.rejects(localizar, { codigo: "localizacao_imprecisa" });
assert.deepEqual(solicitacoesGPS.splice(0), [[true, 0], [false, 0]]);
erroGPS = 1;
await assert.rejects(localizar, /Permissão de localização negada/);
assert.deepEqual(solicitacoesGPS, [[true, 0]]);

// COR-04: a ausência de uma métrica não pode virar zero nem liberar ventilação.
const insights = { window: {}, Date };
carregar("scripts/data/environmental-insights.js", insights);
const { resumirChuva, recomendarVentilacaoExterna } = insights.window.ClimateInsightsAmbientais;
const agora = new Date("2026-11-24T12:00:00Z");
const janela = Array.from({ length: 7 }, (_, i) => ({ horario: new Date(+agora + i * 3600000).toISOString(), precipitacao: 0, probabilidadeChuva: 0 }));
assert.equal(resumirChuva([], agora).classe, "indisponivel");
const ausente = resumirChuva(janela.map(item => ({ ...item, precipitacao: null, probabilidadeChuva: null })), agora);
assert.equal(ausente.classe, "indisponivel");
assert.equal(ausente.acumulado, null);
assert.equal(resumirChuva(janela, agora).classe, "favoravel");
assert.equal(resumirChuva(janela, agora).acumulado, 0);
for (const metrica of ["precipitacao", "probabilidadeChuva"]) {
    const parcial = resumirChuva(janela.map(item => ({ ...item, [metrica]: null })), agora);
    assert.equal(parcial.coberturaParcial, true);
    assert.notEqual(parcial.classe, "favoravel");
    assert.equal(metrica === "precipitacao" ? parcial.acumulado : parcial.probabilidade, null);
}
assert.equal(resumirChuva(janela.slice(0, 2), agora).coberturaParcial, true);
assert.equal(resumirChuva(janela.filter((_, i) => i !== 3), agora).coberturaParcial, true);
assert.equal(recomendarVentilacaoExterna({ climaAtual: { temperatura: 23, umidade: 50 }, chuva: ausente }).classe, "atencao");

// COR-05/06: respostas reais do módulo, com CEP e APIs simulados.
let coordenadasDiretas = false;
let resultados = [];
let fuso = "America/Rio_Branco";
let deslocamento = -18000;
let geocodificacoes = 0;
const servico = {
    window: { AppConfig: { externalApis: { brasilApiCepUrl: "https://teste/cep", viaCepUrl: "https://teste/via", openMeteoGeocodingUrl: "https://teste/geo", openMeteoForecastUrl: "https://teste/clima", openMeteoAirQualityUrl: "https://teste/aqi" } } }, URL, Date,
    fetch: async valor => {
        const url = new URL(valor);
        let dados;
        if (url.pathname.startsWith("/cep")) dados = { city: "São Carlos", state: "SC", location: coordenadasDiretas ? { coordinates: { latitude: -27.07, longitude: -53 } } : null };
        if (url.pathname === "/geo") { geocodificacoes++; dados = { results: resultados }; }
        if (url.pathname === "/clima") {
            assert.equal(url.searchParams.get("timeformat"), "unixtime");
            const inicio = Date.parse("2026-11-24T09:30:00Z") / 1000;
            const meiaNoite = Date.parse(`2026-11-24T00:00:00${deslocamento === -18000 ? "-05:00" : "-03:00"}`) / 1000;
            dados = { timezone: fuso, utc_offset_seconds: deslocamento, current: { time: inicio },
                hourly: { time: [inicio, inicio + 3600] }, daily: { time: [meiaNoite, meiaNoite + 86400], sunrise: [meiaNoite + 21600, meiaNoite + 108000], sunset: [meiaNoite + 64800, meiaNoite + 151200] } };
        }
        return { ok: true, json: async () => dados || {} };
    },
};
carregar("scripts/external/external-weather-service.js", servico);
const externo = servico.window.ExternalWeatherService;
resultados = [{ name: "São Carlos", admin1: "São Paulo", country_code: "BR", latitude: -22, longitude: -47 }];
await assert.rejects(externo.buscarPorCep("89885000"), /confirmar cidade e UF/);
resultados.push({ name: "São Carlos", admin1: "Santa Catarina", country_code: "BR", latitude: -27.07, longitude: -53 });
const acre = await externo.buscarPorCep("89885000");
assert.equal(acre.origem.latitude, -27.07);
assert.equal(acre.fusoHorario, "America/Rio_Branco");
assert.equal(acre.atualizadoEm.toISOString(), "2026-11-24T09:30:00.000Z");
assert.equal(acre.cicloSolar.sunrise, 6);
assert.equal(acre.dataLocal, "2026-11-24");
assert.equal(acre.previsaoCurtoPrazo[0].horario, "2026-11-24T09:30:00.000Z");
assert.ok(acre.ciclosSolares["2026-11-25"]);
const chamadasAntes = geocodificacoes;
coordenadasDiretas = true;
fuso = "America/Sao_Paulo"; deslocamento = -10800;
const sp = await externo.buscarPorCep("89885000");
assert.equal(geocodificacoes, chamadasAntes, "Coordenadas da origem dispensam geocodificação");
assert.equal(sp.cicloSolar.sunrise, 6);

// COR-07: scripts e CSS compartilham tentativas; somente a falha sai do cache.
const recursos = [];
const documento = {
    querySelector: seletor => recursos.find(item => seletor.includes(`"${item.src || item.href}"`)) || null,
    createElement: tipo => ({ tipo, dataset: {}, remove() { recursos.splice(recursos.indexOf(this), 1); } }),
    head: { appendChild: item => recursos.push(item) },
};
const runtime = { window: {}, document: documento };
carregar("scripts/runtime-loader.js", runtime);
for (const tipo of ["carregarChart", "carregarCssZoom"]) {
    const primeira = runtime.window.ClimateAssets[tipo]();
    const simultanea = runtime.window.ClimateAssets[tipo]();
    const resultado = Promise.allSettled([primeira, simultanea]);
    assert.equal(recursos.length, 1);
    recursos[0].onerror();
    assert.ok((await resultado).every(item => item.status === "rejected"));
    assert.equal(recursos.length, 0);
    const segunda = runtime.window.ClimateAssets[tipo]();
    const reutilizada = runtime.window.ClimateAssets[tipo]();
    assert.equal(recursos.length, 1);
    if (tipo === "carregarChart") runtime.window.Chart = {};
    recursos[0].onload();
    await Promise.all([segunda, reutilizada]);
    await runtime.window.ClimateAssets[tipo]();
    assert.equal(recursos.length, 1);
    recursos.length = 0;
}

// COR-01/02/03/06/07: integração no navegador, sem login ou dispositivos reais.
const raiz = process.cwd();
const executavel = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(fs.existsSync);
assert.ok(executavel);
const servidor = http.createServer((req, res) => {
    const arquivo = path.resolve(raiz, decodeURIComponent(new URL(req.url, "http://localhost").pathname).slice(1) || "index.html");
    if (!arquivo.startsWith(raiz + path.sep) || !fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile()) return res.writeHead(404).end();
    res.setHeader("Content-Type", ({ ".js": "text/javascript", ".css": "text/css", ".html": "text/html" })[path.extname(arquivo)] || "application/octet-stream");
    fs.createReadStream(arquivo).pipe(res);
});
await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ executablePath: executavel, headless: true });
try {
    const page = await browser.newPage({ timezoneId: "America/Sao_Paulo" });
    await page.clock.setFixedTime(new Date("2026-12-09T20:24:00Z"));
    const erros = [];
    page.on("pageerror", erro => erros.push(erro.message));
    await page.route("**/scripts/auth/auth-service.js?*", route => route.fulfill({ contentType: "text/javascript", body: `
        window.ClimateAuthService = {
            obterUsuarioAtual: () => ({}), ehUsuarioInterno: usuario => !!usuario,
            observarEstado: async callback => { window.alterarUsuarioTeste = callback; callback({ email: 'teste@local' }); },
            sair: async () => window.alterarUsuarioTeste(null),
        };` }));
    await page.route("**/scripts/firebase-service.js?*", route => route.fulfill({ contentType: "text/javascript", body: `
        window.escutasTeste = new Map(); window.totalEscutasTeste = 0;
        window.FirebaseService = { initializeDatabase: async () => {}, trackLoadStart() {}, trackLoadEnd() {},
            listenToPath: (path, callback, onError) => { totalEscutasTeste++; window.escutasTeste.set(path, { callback, onError }); return () => window.escutasTeste.delete(path); }
        };` }));
    await page.goto(`http://127.0.0.1:${servidor.address().port}/`);
    await page.waitForFunction(() => window.escutasTeste.size === 4);
    await page.evaluate(() => {
        window.dadosTeste = {};
        for (const ambiente of ["room", "livingRoom", "aquarium"]) {
            const campos = AppConfig.fields[ambiente];
            const valores = Object.fromEntries(Object.values(campos).map(campo => [campo, 24.17]));
            window.dadosTeste[ambiente] = { [ClimateData.dataAtual()]: { "12-00": { leitura: valores } } };
            window.escutasTeste.get(AppConfig.firebasePaths[ambiente]).callback(window.dadosTeste[ambiente]);
        }
    });
    await page.waitForFunction(() => !!window.Chart);
    for (const [ambiente, tab, stats] of [["livingRoom", "Tab1", "statsSala"], ["room", "Tab2", "statsQuarto"], ["aquarium", "Tab3", "statsAquario"]]) {
        await page.locator(`[data-tab-target="${tab}"]`).click();
        if (ambiente !== "aquarium") await page.locator(`#${tab} .advanced-section:not(.table-section) .collapsible-trigger`).click();
        assert.match(await page.locator(`#${stats}`).innerText(), /24[.,]17/);
        await page.evaluate(ambiente => window.escutasTeste.get(AppConfig.firebasePaths[ambiente]).onError(), ambiente);
        assert.match(await page.locator(`#${stats}`).innerText(), /24[.,]17/, "Erro temporário preserva leituras");
        await page.evaluate(ambiente => window.escutasTeste.get(AppConfig.firebasePaths[ambiente]).callback(null), ambiente);
        assert.doesNotMatch(await page.locator(`#${stats}`).innerText(), /24[.,]17/);
        assert.equal(await page.locator(`#${tab} .heatmap-cell.has-value`).count(), 0);
        assert.equal(await page.evaluate(ambiente => Object.keys(AppConfig.ids.charts).filter(chave => chave.startsWith(ambiente)).some(chave => window.Chart.getChart(AppConfig.ids.charts[chave])), ambiente), false);
        await page.evaluate(() => window.renderizarPainelDaDataSelecionada());
        assert.doesNotMatch(await page.locator(`#${stats}`).innerText(), /24[.,]17/);
        await page.evaluate(ambiente => window.escutasTeste.get(AppConfig.firebasePaths[ambiente]).callback(window.dadosTeste[ambiente]), ambiente);
        assert.match(await page.locator(`#${stats}`).innerText(), /24[.,]17/);
    }
    await page.locator('[data-tab-target="Tab0"]').click();
    await page.evaluate(() => {
        for (const ambiente of ["room", "livingRoom", "aquarium"]) window.escutasTeste.get(AppConfig.firebasePaths[ambiente]).callback(null);
    });
    await page.waitForFunction(() => !/24[.,]17/.test(document.getElementById("statsEstacao").innerText));
    assert.doesNotMatch(await page.locator("#statsEstacao").innerText(), /24[.,]17/);
    await page.evaluate(() => {
        for (const ambiente of ["room", "livingRoom", "aquarium"]) window.escutasTeste.get(AppConfig.firebasePaths[ambiente]).callback(window.dadosTeste[ambiente]);
    });
    await page.locator('[data-tab-target="Tab1"]').click();
    await page.locator("#Tab1 .chart-zoom-button").first().click();
    await page.locator(".plot-zoom-overlay").waitFor();
    await page.evaluate(() => window.alterarUsuarioTeste(null));
    assert.equal(await page.locator(".plot-zoom-overlay").count(), 0);
    assert.equal(await page.evaluate(() => window.escutasTeste.size), 0);
    assert.equal(await page.evaluate("Object.values(dadosMaisRecentes).every(valor => valor === null)"), true);
    await page.locator("#publicSearchInput").fill("89885-000");
    await page.evaluate(() => window.alterarUsuarioTeste({ email: "teste@local" }));
    await page.waitForFunction(() => window.escutasTeste.size === 4);

    await page.locator('[data-tab-target="Tab0"]').click();
    await page.evaluate(() => {
        window.BrowserLocationService.obterLocalizacaoAtual = async () => { throw new Error("Permissão negada"); };
        window.escutasTeste.get(AppConfig.firebasePaths.solar).callback({
            [ClimateData.dataAtual()]: { "12-00": {
                HoraAmanhecer: 5, HourNascerDoSol: 6, HoraZenite: 12, HourPorDoSol: 18, HoraAnoitecer: 19,
            } },
        });
    });
    const viewportOriginal = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    const faixaPrivada = page.locator("#chart-container-sun-today .solar-day-strip__now");
    await faixaPrivada.waitFor();
    assert.equal(await faixaPrivada.innerText(), "Agora · 17:24");
    assert.equal(await page.evaluate(() => !!window.SunCalc), false, "Antes de compartilhar, o gráfico lê os dados da estação");
    const estadoSolarPrivado = () => page.locator("#plotSolarToday").evaluate(canvas => ({
        horarios: window.Chart.getChart(canvas).$solarDayTimes,
        duracao: document.getElementById("solarTodayDuration").textContent,
        faixa: canvas.closest(".chart-card").querySelector(".solar-day-strip").style.getPropertyValue("--faixas-sol"),
    }));
    const cicloAntesDaLocalizacao = await estadoSolarPrivado();
    const alturaSolarPrivado = await page.locator("#plotSolarToday").evaluate(canvas => canvas.clientHeight);
    await page.locator("#environmentLocationButton").click();
    await page.getByText("Permissão negada", { exact: false }).first().waitFor();
    assert.equal(await page.locator("#stationSolarMap summary").count(), 0);
    await page.evaluate(() => {
        window.BrowserLocationService.obterLocalizacaoAtual = async () => {
            throw Object.assign(new Error("Localização imprecisa"), { codigo: "localizacao_imprecisa" });
        };
    });
    await page.locator("#environmentLocationButton").click();
    await page.locator("#stationLocationFeedback").getByText("Localização imprecisa").waitFor();
    const botaoCoordenadas = page.locator("#stationCoordinatesToggle");
    const coordenadasPrivadas = page.locator("#stationCoordinates");
    await coordenadasPrivadas.locator("input").waitFor();
    assert.equal(await botaoCoordenadas.getAttribute("aria-expanded"), "true");
    assert.equal(await coordenadasPrivadas.locator("input").evaluate(el => el === document.activeElement), true);
    await page.evaluate(() => {
        window.ExternalWeatherService.buscarPorCoordenadas = requisicao => new Promise(resolve => {
            window.pontoClimaTeste = requisicao;
            window.resolverClimaTeste = resolve;
        });
    });
    assert.equal(await page.locator("#stationSolarMap summary").count(), 0);
    await botaoCoordenadas.click();
    assert.equal(await coordenadasPrivadas.isVisible(), false);
    await botaoCoordenadas.press("Enter");
    await coordenadasPrivadas.locator("input").fill('23°30\'00.0"S 46°30\'00.0"W');
    await coordenadasPrivadas.locator("button").click();
    await page.waitForFunction(() => !!window.resolverClimaTeste);
    const pontoPrivado = await page.evaluate(() => window.pontoClimaTeste);
    assert.equal(pontoPrivado.latitude, -23.5);
    assert.equal(pontoPrivado.longitude, -46.5);
    await page.locator("#stationSolarMap summary").waitFor();
    assert.equal(await page.locator("#stationSolarMap canvas").isVisible(), false);
    const mapaBase = "https://tiles.maps.eox.at/map?*";
    await page.route(mapaBase, route => route.abort());
    await page.locator("#stationSolarMap summary").click();
    await page.locator("#stationSolarMap canvas").waitFor();
    assert.equal(await page.locator("#plotSolarToday").evaluate(canvas => canvas.clientHeight), alturaSolarPrivado);
    assert.match(await page.locator("#stationSolarMap .solar-map__reading").innerText(), /^17:24/);
    const dataMapaPrivado = page.locator("#stationSolarMap .solar-map__date");
    assert.equal(await dataMapaPrivado.innerText(), "09/12/2026");
    const horariosHoje = await page.locator("#stationSolarMap dd").allTextContents();
    const horariosDoGrafico = id => page.evaluate(idGrafico => {
        const { sunrise, zenith, sunset } = window.Chart.getChart(idGrafico).$solarDayTimes;
        return [sunrise, zenith, sunset].map(window.ClimateData.formatTime);
    }, id);
    assert.notEqual(horariosHoje[0], "06:00");
    assert.deepEqual(await estadoSolarPrivado(), cicloAntesDaLocalizacao, "A localização não deve alterar o ciclo da estação no celular");
    await page.evaluate(snapshot => {
        snapshot.atualizadoEm = new Date(snapshot.atualizadoEm);
        window.resolverClimaTeste(snapshot);
    }, sp);
    await page.getByText(/Clima externo atualizado/).waitFor();
    assert.deepEqual(await estadoSolarPrivado(), cicloAntesDaLocalizacao);
    await page.setViewportSize(viewportOriginal);
    await page.evaluate(() => {
        window.BrowserLocationService.obterLocalizacaoAtual = async () => ({
            latitude: -15.8, longitude: -47.9, precisao: 12,
        });
    });
    await page.locator("#environmentLocationButton").click();
    await page.waitForFunction(() => window.pontoClimaTeste.latitude === -15.8);
    await page.locator("#stationSolarMap canvas").waitFor();
    assert.deepEqual(await estadoSolarPrivado(), cicloAntesDaLocalizacao, "A localização não deve alterar o ciclo da estação no desktop");
    const horariosPontoAtual = await page.locator("#stationSolarMap dd").allTextContents();
    assert.notDeepEqual(horariosPontoAtual, horariosHoje);
    await page.locator("#selectedDate").fill("2026-06-21");
    assert.equal(await dataMapaPrivado.innerText(), "21/06/2026");
    await page.locator("#stationSolarMap canvas").waitFor();
    assert.notDeepEqual(await page.locator("#stationSolarMap dd").allTextContents(), horariosPontoAtual);
    await page.locator("#btnToday").click();
    assert.equal(await dataMapaPrivado.innerText(), "09/12/2026");
    await page.locator("#stationSolarMap canvas").waitFor();
    assert.deepEqual(await page.locator("#stationSolarMap dd").allTextContents(), horariosPontoAtual);
    assert.deepEqual(await estadoSolarPrivado(), cicloAntesDaLocalizacao);
    await page.locator("#stationSolarMap .solar-map__basemap-status").waitFor();
    assert.match(await page.locator("#stationSolarMap .solar-map__accuracy").innerText(), /Localização do navegador.*12 m/);
    assert.equal(await page.locator("#stationSolarMap dt").count(), 3);
    await page.unroute(mapaBase);
    await page.evaluate(() => { window.alterarUsuarioTeste(null); window.resolverClimaTeste({ origem: { rotulo: "Origem privada tardia" } }); });
    assert.equal(await page.evaluate(() => window.EstacaoView.obterDadosExternosAtuais()), null);
    assert.doesNotMatch(await page.locator("#environmentInsights").innerText(), /Origem privada tardia/);
    assert.equal(await page.locator("#stationSolarMap summary").count(), 0);
    assert.equal(await coordenadasPrivadas.locator("input").inputValue(), "");

    await page.evaluate(snapshot => {
        snapshot.atualizadoEm = new Date(snapshot.atualizadoEm);
        snapshot.dataLocal = "2026-12-09";
        window.BrowserLocationService.obterLocalizacaoAtual = async () => ({ latitude: -27.07, longitude: -53, precisao: 18 });
        window.ExternalWeatherService.buscarPorCoordenadas = async ({ latitude, longitude, origem }) => {
            window.pontoClimaTeste = { latitude, longitude, origem };
            return { ...snapshot, origem: { ...origem, latitude, longitude } };
        };
    }, acre);
    await page.locator("#publicLocationButton").click();
    const mapaPublico = page.locator("#publicSolarMap");
    const faixaPublica = page.locator("#public-solar-container .solar-day-strip");
    const linhaAgora = faixaPublica.locator(".solar-day-strip__now");
    await linhaAgora.waitFor();
    assert.equal(await linhaAgora.innerText(), "Agora · 15:24");
    assert.ok(await page.evaluate(() => {
        const grafico = window.Chart.getChart("publicChartSolar");
        grafico.update("none");
        const meta = grafico.getDatasetMeta(0);
        const curva = meta.dataset.interpolate({ x: grafico.scales.x.getPixelForValue(grafico.$horaSolarAtual) }, "x");
        return curva.y < grafico.chartArea.bottom - 20;
    }), "O horário atual deve cair sobre a curva solar");
    const medirGraficoSolar = () => page.locator("#publicChartSolar").evaluate(canvas => {
        const grafico = window.Chart.getChart(canvas);
        return [canvas.getBoundingClientRect().height, grafico.height, grafico.chartArea.top, grafico.chartArea.bottom];
    });
    const alturaOriginal = await medirGraficoSolar();
    assert.ok(alturaOriginal[3] - alturaOriginal[2] > 150);
    await mapaPublico.locator("summary").click();
    assert.match(await mapaPublico.locator(".solar-map__accuracy").innerText(), /18 m/);
    const seletorHora = mapaPublico.locator('input[type="range"]');
    await mapaPublico.locator("canvas").waitFor();
    const horariosPublicos = await mapaPublico.locator("dd").allTextContents();
    assert.notEqual(horariosPublicos[0], "06:00", "O gráfico deixa de usar o nascer do Sol simulado pelo serviço de clima");
    assert.deepEqual(await horariosDoGrafico("publicChartSolar"), horariosPublicos);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await medirGraficoSolar(), alturaOriginal, "Abrir o mapa mantém o tamanho e a área de desenho");
    await page.evaluate(() => window.ClimateSolar.atualizarRelogiosSolares(new Date("2026-12-09T20:25:00Z")));
    assert.equal(await linhaAgora.innerText(), "Agora · 15:25");
    assert.equal(await page.evaluate(() => window.Chart.getChart("publicChartSolar").$horaSolarAtual), 15 + 25 / 60);
    assert.match(await seletorHora.getAttribute("aria-valuetext"), /^15:24/);
    assert.equal(await seletorHora.inputValue(), "924");
    assert.match(await mapaPublico.locator(".solar-map__legend").innerText(), /Cada número representa uma hora do dia/);
    assert.equal(await mapaPublico.locator(".solar-map__date, input[type='date']").count(), 0);
    assert.equal(await mapaPublico.evaluate(el => getComputedStyle(el).cursor), "default");
    assert.equal(await mapaPublico.locator("summary").evaluate(el => getComputedStyle(el).cursor), "pointer");
    await seletorHora.press("ArrowRight");
    assert.match(await seletorHora.getAttribute("aria-valuetext"), /^15:25/);
    await seletorHora.press("Home");
    assert.equal(await seletorHora.getAttribute("aria-valuetext"), "00:00 · Sol abaixo do horizonte");
    await mapaPublico.locator("canvas").dblclick();
    assert.equal(await page.locator(".plot-zoom-overlay").count(), 0);
    await page.locator("#public-solar-container .chart-zoom-button").click();
    await page.locator(".plot-zoom-overlay").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".plot-zoom-overlay").waitFor({ state: "hidden" });
    await mapaPublico.locator("summary").click();
    assert.equal(await mapaPublico.locator("canvas").isVisible(), false);

    const alterarLocal = page.locator(".public-change-location");
    if (await alterarLocal.isVisible()) await alterarLocal.click();
    const modoCoordenada = page.getByRole("button", { name: "Coordenada", exact: true });
    const entradaPublica = page.locator("#publicSearchInput");
    await modoCoordenada.click();
    assert.equal(await modoCoordenada.getAttribute("aria-pressed"), "true");
    assert.equal(await entradaPublica.getAttribute("aria-label"), "Latitude e longitude");
    await entradaPublica.fill("91, -53");
    await entradaPublica.press("Enter");
    assert.equal(await entradaPublica.getAttribute("aria-invalid"), "true");
    await entradaPublica.fill("-27.1, -53.1");
    await page.getByRole("button", { name: "Cidade", exact: true }).click();
    assert.equal(await modoCoordenada.getAttribute("aria-pressed"), "false");
    await modoCoordenada.click();
    assert.equal(await entradaPublica.inputValue(), "-27.1, -53.1");
    await entradaPublica.press("Enter");
    await page.waitForFunction(() => window.pontoClimaTeste.origem.tipo === "coordenadas");
    const pontoPublico = await page.evaluate(() => window.pontoClimaTeste);
    assert.equal(pontoPublico.latitude, -27.1);
    assert.equal(pontoPublico.longitude, -53.1);
    const pedidoMapa = page.waitForRequest(pedido => pedido.url().startsWith("https://tiles.maps.eox.at/map?"));
    await mapaPublico.locator("summary").click();
    const bbox = new URL((await pedidoMapa).url()).searchParams.get("bbox").split(",").map(Number);
    const x = (bbox[0] + bbox[2]) / 2;
    const y = (bbox[1] + bbox[3]) / 2;
    assert.ok(Math.abs(x / 6378137 * 180 / Math.PI - pontoPublico.longitude) < 0.00001);
    assert.ok(Math.abs(Math.atan(Math.sinh(y / 6378137)) * 180 / Math.PI - pontoPublico.latitude) < 0.00001);
    assert.match(await mapaPublico.locator(".solar-map__accuracy").innerText(), /Ponto informado por coordenadas/);

    await page.evaluate(() => window.alterarUsuarioTeste({ email: "teste@local" }));
    await page.waitForFunction(() => window.escutasTeste.size === 4);

    // A primeira abertura falha; o mesmo botão deve recuperar sem recarregar.
    await page.evaluate(() => {
        const carregar = window.ClimateAssets.carregarAssistente;
        let falhou = false;
        window.ClimateAssets.carregarAssistente = () => {
            if (!falhou) { falhou = true; return Promise.reject(new Error('Falha simulada')); }
            return carregar().then(() => new Promise(resolve => { window.resolverCarregamentoTeste = resolve; }));
        };
    });
    page.on("dialog", dialog => dialog.dismiss());
    await page.locator("#aiChatToggle").click();
    await page.waitForFunction(() => !document.getElementById("aiChatToggle").disabled);
    await page.locator("#aiChatToggle").click();
    await page.waitForFunction(() => !!window.resolverCarregamentoTeste);
    await page.evaluate(() => { window.alterarUsuarioTeste(null); window.resolverCarregamentoTeste(); });
    await page.waitForFunction(() => !document.getElementById("aiChatToggle").disabled);
    assert.equal(await page.locator(".ai-chat.is-open").count(), 0, "Carregamento antigo não pode abrir a assistente");
    await page.evaluate(() => window.alterarUsuarioTeste({ email: "teste@local" }));
    await page.locator("#aiChatToggle").click();
    await page.locator(".ai-chat.is-open").waitFor();
    await page.evaluate(() => {
        const preservado = document.createElement("button"); preservado.id = "inertTeste"; preservado.inert = true; document.body.append(preservado);
        window.ClimateAssistant.query.answerQuestionDetailed = () => new Promise(resolve => { window.resolverRespostaTeste = () => resolve({ answer: 'Dado privado tardio', result: {} }); });
    });
    await page.locator("#aiChatInput").fill("Resumo privado");
    await page.locator("#aiChatSubmit").click();
    await page.evaluate(() => { window.alterarUsuarioTeste(null); window.resolverRespostaTeste(); });
    assert.equal(await page.locator("#aiChatMessages").innerText(), "");
    assert.equal(await page.locator("#aiChatPanel").isVisible(), false);
    assert.equal(await page.locator("body").evaluate(el => el.classList.contains("ai-chat-scroll-locked")), false);
    assert.equal(await page.locator("#inertTeste").evaluate(el => el.inert), true);
    await page.locator("#publicSearchInput").fill("89885-000");
    await page.locator("#publicSearchInput").focus();
    assert.equal(await page.locator("#publicSearchInput").evaluate(el => el === document.activeElement), true);

    // Dia/noite usa o relógio do local e escolhe os eventos da data local.
    for (const [snapshot, instante, modo] of [[acre, "2026-11-24T09:30:00Z", "night"], [sp, "2026-11-24T09:30:00Z", "day"], [acre, "2026-11-25T04:30:00Z", "night"], [acre, "2026-11-25T05:30:00Z", "night"], [acre, "2026-11-24T10:30:00Z", "twilight"], [acre, "2026-11-24T11:00:00Z", "day"], [acre, "2026-11-24T23:30:00Z", "twilight"]]) {
        assert.equal(await page.evaluate(({ snapshot, instante }) => {
            window.dispatchEvent(new CustomEvent("public-solar-events-updated", { detail: { events: snapshot.cicloSolar, fusoHorario: snapshot.fusoHorario, ciclosSolares: snapshot.ciclosSolares } }));
            return window.obterEstadoAstronomico(new Date(instante)).mode;
        }, { snapshot, instante }), modo);
    }

    // Exportador real: inspeciona o Blob serializado para todas as abas.
    await page.evaluate(() => window.ClimateAssets.carregarRelatorio());
    const jsons = await page.evaluate(async () => {
        const blobs = [];
        URL.createObjectURL = blob => { blobs.push(blob); return 'blob:teste'; };
        URL.revokeObjectURL = () => {};
        HTMLAnchorElement.prototype.click = () => {};
        for (const tab of ['Estação', 'Sala', 'Quarto', 'Aquário']) {
            ClimatePdfReportModules.exporter.exportJsonReport({
                tabLabel: tab, selectedDate: '24-11-2026', generatedAt: new Date(), summaryCards: [], tableRows: [], tableMetrics: [], rows: [], selectedData: {}, fileNameJson: 'teste.json',
                dadosClimaExterno: { origem: { tipo: 'localizacao', rotulo: 'Local permitido', latitude: -23.12345, longitude: -46.54321, precisao: 4 },
                    climaAtual: { temperatura: 23, latitude: 999 }, previsaoCurtoPrazo: [{ precipitacao: 2, probabilidadeChuva: 80, extra: { longitude: 999, precisao: 1 } }] },
            });
        }
        return Promise.all(blobs.map(blob => blob.text()));
    });
    for (const json of jsons) {
        assert.doesNotMatch(json, /latitude|longitude|precisao/);
        const dados = JSON.parse(json).climaExterno;
        assert.equal(dados.origem.rotulo, "Local permitido");
        assert.equal(dados.climaAtual.temperatura, 23);
        assert.equal(dados.previsaoCurtoPrazo[0].precipitacao, 2);
    }

    // Exportação suspensa não pode baixar nem remontar a tela depois da saída.
    await page.evaluate(() => {
        window.alterarUsuarioTeste({ email: "teste@local" });
        ClimatePdfReportModules.exporter.buildReport = () => new Promise(resolve => { window.resolverExportacaoTeste = resolve; });
        window.downloadsTeste = 0;
        ClimatePdfReportModules.exporter.exportJsonReport = () => window.downloadsTeste++;
    });
    await page.locator('label[for="exportFormatJson"]').click();
    await page.locator("#btnExportData").click();
    await page.waitForFunction(() => !!window.resolverExportacaoTeste);
    await page.evaluate(() => { window.alterarUsuarioTeste(null); window.resolverExportacaoTeste({}); });
    assert.equal(await page.evaluate(() => window.downloadsTeste), 0);
    assert.equal(await page.locator(".pdf-render-root").count(), 0);
    assert.equal(await page.locator("#exportFeedback").isVisible(), false);
    assert.deepEqual(erros, []);
    console.log("Auditoria: privacidade, sessão, snapshots nulos, chuva ausente, UF, fusos e recuperação de recursos aprovados.");
} finally {
    await browser.close();
    await new Promise(resolve => servidor.close(resolve));
}
