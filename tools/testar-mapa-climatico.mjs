import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { chromium } from "playwright-core";
import axe from "axe-core";

const executablePath = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(fs.existsSync);
const browser = await chromium.launch({ executablePath, headless: true });
const erros = [];
const chamadas = [];
const locais = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, hasTouch: true });
page.setDefaultTimeout(6000);
page.on("pageerror", (erro) => {
    erros.push(erro.message);
    console.error(erro);
});
const agora = Math.floor(Date.now() / 3600000) * 3600;
let falha = "";
let aguardarResposta;
function dados(i) {
    const base = {
        temperature_2m: 21 + i / 2,
        relative_humidity_2m: 65,
        apparent_temperature: 24,
        dew_point_2m: 18,
        pressure_msl: 1012,
        precipitation: 0,
        rain: 0,
        weather_code: 2,
        cloud_cover: 35,
        wind_speed_10m: 10,
        wind_gusts_10m: 18,
        wind_direction_10m: 90,
        uv_index: 4,
        us_aqi: 32,
        precipitation_probability: 22,
        showers: 0,
    };
    const serie = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, [v, v]]));
    return {
        location_id: i,
        timezone: "America/Sao_Paulo",
        current: { time: agora, ...base },
        hourly: { time: [agora, agora + 3600], ...serie },
        daily: {
            time: [agora],
            sunrise: [agora - 3600],
            sunset: [agora + 3600],
            temperature_2m_max: [31],
            temperature_2m_min: [16],
        },
    };
}

await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname.endsWith(".open-meteo.com")) {
        const n = url.searchParams.get("latitude").split(",").length;
        const ar = url.pathname.includes("air-quality");
        chamadas.push([ar ? "ar" : "clima", n]);
        const headers = {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Expose-Headers": "Retry-After",
            "Retry-After": "90",
        };
        if (aguardarResposta) await aguardarResposta;
        if (falha === "offline") return route.abort();
        if (falha === "limite" || (ar && falha === "ar"))
            return route.fulfill({ status: falha === "limite" ? 429 : 503, headers });
        return route.fulfill({ headers, json: n === 1 ? dados(0) : Array.from({ length: n }, (_, i) => dados(i)) });
    }
    if (url.hostname !== "estacao.test") return route.abort();
    const nome = url.pathname.slice(1) || "index.html";
    locais.push(nome);
    if (!fs.existsSync(nome)) return route.fulfill({ status: 404 });
    if (nome === "scripts/main.js") {
        const ambiente = `
            window.ClimateAuthService = {
                observarEstado: async fn => { window.autenticarMapa = fn; fn(true); },
                obterUsuarioAtual: () => null,
                ehUsuarioInterno: usuario => !!usuario
            };
            window.ClimateAssets.executarQuandoOcioso = () => {};
            if (location.search.includes("semMapa")) window.AppConfig.mapaAtivo = false;
        `;
        return route.fulfill({ contentType: "application/javascript", body: ambiente + fs.readFileSync(nome, "utf8") });
    }
    return route.fulfill({ path: nome });
});

const pronto = () =>
    page.waitForFunction(() => document.querySelector("#mapaEstado").textContent.includes("Consulta às"));
const buscar = async (nome) => {
    await page.fill("#mapaCidade", nome);
    await page.click("#mapaBusca button:first-of-type");
};
const foto = async (nome) => {
    if (process.env.FOTOS_MAPA)
        await page.screenshot({ path: path.join(os.tmpdir(), "mapa-" + nome + ".png"), fullPage: true });
};
try {
    await page.goto("https://estacao.test/");
    await page.waitForSelector("#tabMapa");
    assert.ok(!locais.includes("assets/mapa/brasil.js"));
    await page.focus("#tabEstacao");
    await page.keyboard.press("End");
    await pronto();
    assert.deepEqual(
        chamadas.map((c) => c[1]),
        [27, 27]
    );
    assert.equal(await page.locator(".mapa-lista button").count(), 27);
    assert.equal(await page.isVisible(".toolbar"), false);
    await page.addScriptTag({ content: axe.source });
    const problemas = await page.evaluate(async () =>
        (await window.axe.run("#Tab4")).violations.map((v) => [v.id, v.nodes[0].target])
    );
    assert.deepEqual(problemas, []);
    for (const width of [1440, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 950 });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(350);
        await foto(width);
        for (const camada of ["temperatura", "codigoTempo"]) {
            await page.selectOption("#mapaCamada", camada);
            assert.equal(await page.locator(".mapa-pino").count(), 27, "Capitais em " + width);
            assert.ok(
                await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                "Overflow em " + width
            );
            assert.deepEqual(
                await page
                    .locator(".mapa-pino span")
                    .evaluateAll((nomes) =>
                        nomes.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent)
                    ),
                [],
                "Siglas e nomes inteiros em " + width + " para " + camada
            );
        }
        await page.selectOption("#mapaCamada", "temperatura");
        if (width === 390) {
            await page.locator('.mapa-pino[aria-label^="Manaus - AM"]').tap();
            await page.waitForSelector('#mapaDetalhe h2:text("Manaus")');
            await page.tap("#mapaBrasil");
            await page.waitForSelector(".mapa-lista");
            assert.equal(chamadas.length, 2);
        }
    }
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.locator(".mapa-cabeca button").click();
    assert.equal(await page.locator(".mapa-lista button b").first().innerText(), "34 °C");
    await page.locator(".mapa-lista button").first().click();
    await page.keyboard.press("Escape");
    assert.equal(
        await page
            .locator(".mapa-lista button")
            .first()
            .evaluate((b) => b === document.activeElement),
        true
    );
    assert.equal(await page.inputValue("#mapaCidade"), "");
    await page.selectOption("#mapaPeriodo", "hora");
    const horario = await page.inputValue("#mapaInstante");
    await page.click("#mapaProximo");
    assert.notEqual(await page.inputValue("#mapaInstante"), horario);
    await page.click("#mapaAnterior");
    assert.equal(await page.inputValue("#mapaInstante"), horario);
    await page.selectOption("#mapaCamada", "probabilidadeChuva");
    await page.click(".leaflet-control-zoom-in");
    await page.click(".leaflet-control-zoom-out");
    await page.waitForSelector(".leaflet-control-zoom-out.leaflet-disabled");
    await page.selectOption("#mapaPeriodo", "dia");
    await page.selectOption("#mapaPeriodo", "agora");
    await buscar("Brasilia");
    await buscar("Goiânia");
    await page.waitForSelector('#mapaDetalhe h2:text("Goiânia")');
    await foto("goiania");
    await page.click("#aiChatToggle");
    await page.waitForSelector("#aiChatPanel");
    assert.match(await page.innerText(".ai-chat__subtitle"), /Goiânia - GO/);
    assert.match(await page.innerText("#aiChatShortcuts"), /Vento ontem/);
    await page.keyboard.press("Escape");
    assert.equal(chamadas.length, 2);
    await page.locator('.mapa-pino[aria-label^="Anápolis - GO"]').click();
    await pronto();
    assert.equal(await page.textContent("#mapaDetalhe h2"), "Anápolis - GO");
    assert.deepEqual(
        chamadas.slice(2).map((c) => c[1]),
        [1, 1]
    );
    await page.click("#mapaBrasil");
    await page.click(".leaflet-control-zoom-in");
    await page.locator('.mapa-pino[aria-label^="Brasília - DF"]').click();
    await page.click(".leaflet-control-zoom-out");
    await page.waitForSelector(".mapa-lista");
    assert.equal(await page.inputValue("#mapaCamada"), "temperatura");
    await buscar("Anapolis");
    await page.click("#tabAquario");
    assert.equal(await page.isVisible(".toolbar"), true);
    await page.click("#tabMapa");
    await pronto();
    await page.reload();
    await pronto();
    assert.equal(chamadas.length, 4);
    falha = "ar";
    await buscar("Campinas - SP");
    await page.waitForFunction(() => document.querySelector("#mapaEstado").textContent.includes("ausentes"));
    assert.ok((await page.innerText("#mapaDetalhe")).includes("21 °C"));
    falha = "";
    await page.click("#mapaAtualizar");
    await pronto();
    assert.deepEqual(chamadas.slice(4), [
        ["clima", 1],
        ["ar", 1],
        ["ar", 1],
    ]);
    let liberar;
    aguardarResposta = new Promise((resolve) => {
        liberar = resolve;
    });
    await buscar("Sorocaba");
    await buscar("Sorocaba");
    await buscar("Manaus");
    liberar();
    await page.waitForFunction(() => window.MapaCache.obter({ id: 3552205 }).ar);
    assert.equal(chamadas.length, 9);
    aguardarResposta = null;
    await pronto();
    assert.equal(await page.textContent("#mapaDetalhe h2"), "Manaus - AM");
    assert.equal(await page.evaluate(() => window.MapaClimatico.origemSelecionada().rotulo), "Manaus - AM");
    falha = "offline";
    await page.evaluate(() => {
        const t = Date.now() + 3700000;
        Date.now = () => t;
    });
    await page.click("#tabAquario");
    await page.click("#tabMapa");
    await page.waitForFunction(() => document.querySelector("#mapaEstado").textContent.includes("ausentes"));
    assert.match(await page.innerText("#mapaDetalhe"), /desatualizado/);
    falha = "limite";
    await page.click("#mapaAtualizar");
    await page.waitForFunction(() => document.querySelector("#mapaEstado").textContent.includes("Limite"));
    const total = chamadas.length;
    await buscar("Manaus");
    assert.equal(chamadas.length, total);
    await page.evaluate(() => window.autenticarMapa(false));
    assert.equal(await page.isVisible("#mapaBase"), false);
    await page.goto("https://estacao.test/?semMapa");
    assert.equal(await page.isVisible("#tabMapa"), false);
    assert.equal(await page.isVisible("#Tab0"), true);
    falha = "";
    await page.addInitScript(() =>
        Object.defineProperty(window, "indexedDB", {
            get: () => {
                throw new Error("indisponível");
            },
        })
    );
    await page.goto("https://estacao.test/");
    await page.click("#tabMapa");
    await pronto();
    assert.match(await page.innerText("#mapaEstado"), /apenas nesta página/);
    const antes = chamadas.length;
    await page.click("#tabAquario");
    await page.click("#tabMapa");
    await pronto();
    assert.equal(chamadas.length, antes);
    assert.deepEqual(erros, []);
    console.log("Mapa aprovado: lotes, navegação, cache, falha parcial, expiração, 429 e desligamento.");
} finally {
    await browser.close();
}
