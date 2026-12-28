import verificar from "node:assert/strict";
import arquivos from "node:fs";
import servidorHttp from "node:http";
import caminho from "node:path";
import { chromium } from "playwright-core";

const raiz = process.cwd();
const executavel = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(arquivos.existsSync);

verificar.ok(executavel, "Chrome ou Edge não encontrado para o teste axe.");

const servidor = servidorHttp.createServer((requisicao, resposta) => {
    const url = new URL(requisicao.url, "http://localhost");
    const relativo = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const arquivo = caminho.resolve(raiz, relativo);
    if (!arquivo.startsWith(raiz) || !arquivos.existsSync(arquivo) || arquivos.statSync(arquivo).isDirectory()) {
        resposta.writeHead(404).end();
        return;
    }
    const tipos = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png" };
    resposta.setHeader("Content-Type", tipos[caminho.extname(arquivo)] || "application/octet-stream");
    arquivos.createReadStream(arquivo).pipe(resposta);
});

await new Promise(resolver => servidor.listen(0, "127.0.0.1", resolver));
const porta = servidor.address().port;
const navegador = await chromium.launch({ executablePath: executavel, headless: true });

try {
    const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });
    await pagina.goto(`http://127.0.0.1:${porta}/`, { waitUntil: "domcontentloaded" });
    await pagina.addScriptTag({ path: caminho.join(raiz, "node_modules/axe-core/axe.min.js") });

    async function validarEstado(nome, preparar) {
        if (preparar) await pagina.evaluate(preparar);
        const resultado = await pagina.evaluate(async () => axe.run(document, {
            resultTypes: ["violations"],
            rules: { "color-contrast": { enabled: true } },
        }));
        const graves = resultado.violations.filter(item => ["critical", "serious"].includes(item.impact));
        verificar.deepEqual(graves.map(item => `${item.id}: ${item.help}`), [], `Falhas axe em ${nome}`);
    }

    await validarEstado("modo público inicial", () => {
        document.getElementById("publicApp")?.removeAttribute("hidden");
        document.getElementById("privateApp")?.setAttribute("hidden", "");
    });
    await validarEstado("popover AQI", () => document.getElementById("aqiPopover")?.removeAttribute("hidden"));
    await validarEstado("chat aberto", () => {
        document.getElementById("aqiPopover")?.setAttribute("hidden", "");
        const chat = document.getElementById("aiChat");
        const painel = document.getElementById("aiChatPanel");
        chat?.removeAttribute("hidden");
        chat?.classList.add("is-open");
        painel?.removeAttribute("hidden");
        document.documentElement.classList.add("ai-chat-scroll-locked");
        document.body.classList.add("ai-chat-scroll-locked");
        document.body.style.top = "-900px";
    });

    await pagina.waitForFunction(() => {
        const folhaChat = Array.from(document.styleSheets).find(folha => folha.href?.includes("styles/chat.css"));
        return !!folhaChat && getComputedStyle(document.getElementById("aiChatPanel")).position === "fixed";
    });
    const limitesChatMovel = await pagina.evaluate(() => {
        const caixa = document.getElementById("aiChatPanel").getBoundingClientRect();
        return {
            esquerda: caixa.left,
            direita: caixa.right,
            topo: caixa.top,
            base: caixa.bottom,
            larguraViewport: window.innerWidth,
            alturaViewport: window.innerHeight,
        };
    });
    verificar.ok(limitesChatMovel.esquerda >= 0, "Chat móvel não pode ultrapassar a borda esquerda.");
    verificar.ok(limitesChatMovel.direita <= limitesChatMovel.larguraViewport, "Chat móvel não pode ultrapassar a borda direita.");
    verificar.ok(limitesChatMovel.topo >= 0, "Chat móvel não pode ultrapassar o topo.");
    verificar.ok(limitesChatMovel.base <= limitesChatMovel.alturaViewport, "Chat móvel não pode ultrapassar a base.");

    const canvasesSemNome = await pagina.locator("canvas:not([aria-label])").count();
    verificar.equal(canvasesSemNome, 0, "Todos os canvases devem possuir nome acessível.");

    const estruturaPublica = await pagina.evaluate(() => ({
        mainVisivel: !!document.querySelector("main#publicApp:not([hidden])"),
        h1Visivel: !!document.querySelector("main#publicApp h1")?.checkVisibility(),
        controlesPequenos: Array.from(document.querySelectorAll("#publicApp button:not([hidden])"))
            .filter(botao => botao.getBoundingClientRect().height < 44)
            .map(botao => botao.textContent.trim()),
    }));
    verificar.equal(estruturaPublica.mainVisivel, true, "Modo público deve usar landmark main.");
    verificar.equal(estruturaPublica.h1Visivel, true, "Modo público deve possuir h1.");
    verificar.deepEqual(estruturaPublica.controlesPequenos, [], "Controles públicos móveis devem ter ao menos 44px.");

    const legibilidadeAqi = await pagina.evaluate(() => {
        const indicador = document.getElementById("aqiIndicator");
        const prefixo = indicador.querySelector(".aqi-indicator__prefix");
        const valor = indicador.querySelector(".aqi-indicator__value");
        indicador.className = "aqi-indicator aqi-indicator--moderate";
        valor.textContent = "72";
        const caixaIndicador = indicador.getBoundingClientRect();
        const caixaValor = valor.getBoundingClientRect();
        return {
            prefixoVisivel: getComputedStyle(prefixo).display !== "none",
            valorVisivel: getComputedStyle(valor).display !== "none",
            valorDentroDoChip: caixaValor.left >= caixaIndicador.left && caixaValor.right <= caixaIndicador.right,
            valorAbaixoDoPrefixo: caixaValor.top >= prefixo.getBoundingClientRect().bottom,
        };
    });
    verificar.equal(legibilidadeAqi.prefixoVisivel, true, "Chip móvel deve identificar o valor como AQI.");
    verificar.equal(legibilidadeAqi.valorVisivel, true, "Valor móvel do AQI deve permanecer visível.");
    verificar.equal(legibilidadeAqi.valorDentroDoChip, true, "Valor do AQI deve caber dentro do chip.");
    verificar.equal(legibilidadeAqi.valorAbaixoDoPrefixo, true, "O valor deve aparecer abaixo do prefixo AQI.");

    for (const largura of [320, 390]) {
        const paginaChip = await navegador.newPage({ viewport: { width: largura, height: 844 } });
        await paginaChip.route("**/scripts/main.js?*", rota => rota.fulfill({ contentType: "text/javascript", body: "" }));
        await paginaChip.goto(`http://127.0.0.1:${porta}/`, { waitUntil: "domcontentloaded" });
        const medidas = await paginaChip.evaluate(() => {
            const chip = document.getElementById("aqiIndicator");
            const prefixo = chip.querySelector(".aqi-indicator__prefix");
            const valor = chip.querySelector(".aqi-indicator__value");
            valor.textContent = "500";
            const c = chip.getBoundingClientRect(), p = prefixo.getBoundingClientRect(), v = valor.getBoundingClientRect();
            return { cabe: v.right <= c.right && v.bottom <= c.bottom && v.top >= p.bottom && v.left >= c.left && p.left >= c.left && p.right <= c.right, fonte: parseFloat(getComputedStyle(valor).fontSize), prefixo: parseFloat(getComputedStyle(prefixo).fontSize) };
        });
        verificar.equal(medidas.cabe, true, "AQI de tres digitos nao deve sobrepor o prefixo.");
        verificar.ok(medidas.fonte >= 13 && medidas.prefixo >= 10);
        const pasta = caminho.join(raiz, "ui-ux-evidence/2026-09-23-etapa-7");
        arquivos.mkdirSync(pasta, { recursive: true });
        await paginaChip.locator(".app-header").screenshot({ path: caminho.join(pasta, `cabecalho-${largura}.png`) });
        await paginaChip.close();
    }

    async function verificarAbasComESemMapa(pagina) {
        for (const total of [5, 4]) {
            const medidas = await pagina.evaluate(quantidade => {
                document.getElementById("publicApp").hidden = true;
                document.getElementById("privateApp").hidden = false;
                const nav = document.querySelector(".tab-nav");
                document.getElementById("tabMapa").hidden = quantidade === 4;
                const botoes = Array.from(nav.querySelectorAll(".tablink:not([hidden])"));
                const larguras = botoes.map(botao => botao.getBoundingClientRect().width);
                return {
                    total: botoes.length,
                    colunas: getComputedStyle(nav).gridTemplateColumns.split(" ").length,
                    uniformes: Math.min(...larguras) > 0 && Math.max(...larguras) - Math.min(...larguras) < 1,
                    semCorte: nav.scrollWidth === nav.clientWidth && botoes.every(b => b.scrollWidth <= b.clientWidth),
                };
            }, total);
            verificar.deepEqual(medidas, { total, colunas: total, uniformes: true, semCorte: true });
        }
    }

    const paginaTablet = await navegador.newPage({ viewport: { width: 768, height: 1024 } });
    await paginaTablet.goto(`http://127.0.0.1:${porta}/`, { waitUntil: "domcontentloaded" });
    const layoutTablet = await paginaTablet.evaluate(() => {
        document.getElementById("publicApp")?.setAttribute("hidden", "");
        document.getElementById("privateApp")?.removeAttribute("hidden");
        const abas = document.querySelector(".tab-nav");
        const caixaAbas = abas?.getBoundingClientRect();
        const caixaToolbar = document.querySelector(".toolbar")?.getBoundingClientRect();
        return {
            semCorte: abas?.scrollWidth === abas?.clientWidth,
            abasAntesDoToolbar: (caixaAbas?.bottom ?? 0) <= (caixaToolbar?.top ?? 0),
        };
    });
    await verificarAbasComESemMapa(paginaTablet);
    verificar.equal(layoutTablet.semCorte, true, "Abas não podem ser cortadas no tablet.");
    verificar.equal(layoutTablet.abasAntesDoToolbar, true, "Tablet deve posicionar toolbar abaixo das abas.");
    await paginaTablet.close();

    const paginaPaisagem = await navegador.newPage({ viewport: { width: 720, height: 360 } });
    await paginaPaisagem.goto(`http://127.0.0.1:${porta}/`, { waitUntil: "domcontentloaded" });
    const layoutPaisagem = await paginaPaisagem.evaluate(() => {
        document.getElementById("privateApp")?.removeAttribute("hidden");
        const abas = document.querySelector(".tab-nav")?.getBoundingClientRect();
        const toolbar = document.querySelector(".toolbar")?.getBoundingClientRect();
        const grupoToolbar = document.querySelector(".toolbar-group");
        return {
            larguraAbas: abas?.width ?? 0,
            larguraToolbar: toolbar?.width ?? 0,
            abasAntesDoToolbar: (abas?.bottom ?? 0) <= (toolbar?.top ?? 0),
            toolbarSemEstouro: grupoToolbar?.scrollWidth === grupoToolbar?.clientWidth,
        };
    });
    await verificarAbasComESemMapa(paginaPaisagem);
    verificar.ok(layoutPaisagem.abasAntesDoToolbar, "Em paisagem, abas e toolbar devem ocupar linhas separadas.");
    verificar.ok(Math.abs(layoutPaisagem.larguraAbas - layoutPaisagem.larguraToolbar) < 1, "Abas e toolbar devem usar toda a largura útil.");
    verificar.ok(layoutPaisagem.toolbarSemEstouro, "A toolbar em paisagem não deve criar rolagem horizontal.");
    await paginaPaisagem.close();

    const paginaCabecalho = await navegador.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await paginaCabecalho.route("**/scripts/main.js?*", rota => rota.fulfill({ contentType: "text/javascript", body: "" }));
    await paginaCabecalho.goto(`http://127.0.0.1:${porta}/`, { waitUntil: "domcontentloaded" });
    await paginaCabecalho.evaluate(() => {
        document.body.style.minHeight = "3000px";
        document.getElementById("publicApp")?.removeAttribute("hidden");
        window.ClimateUI.setupMobileHeader();
    });
    for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 932, height: 430 }, { width: 390, height: 844 }]) {
        await paginaCabecalho.setViewportSize(viewport);
        await paginaCabecalho.evaluate(() => window.scrollTo(0, 0));
        await paginaCabecalho.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await paginaCabecalho.waitForFunction(() => !document.querySelector(".app-header").classList.contains("is-hidden-on-scroll"));
        await paginaCabecalho.evaluate(() => window.scrollTo(0, 500));
        try {
            await paginaCabecalho.waitForFunction(() => document.querySelector(".app-header").getBoundingClientRect().bottom <= 1, null, { timeout: 2000 });
        } catch (erro) {
            const estado = await paginaCabecalho.locator(".app-header").evaluate(el => ({
                largura: innerWidth, altura: innerHeight, rolagem: scrollY, classe: el.className,
                impreciso: matchMedia("(pointer: coarse)").matches,
                alturaCabecalho: el.offsetHeight, base: el.getBoundingClientRect().bottom,
                transformacao: getComputedStyle(el).transform,
            }));
            throw new Error(`Cabeçalho não recolheu: ${JSON.stringify(estado)}`, { cause: erro });
        }
        verificar.equal(await paginaCabecalho.locator(".app-header").evaluate(el => el.classList.contains("is-hidden-on-scroll")), true,
            `Cabeçalho deve recolher ao descer em ${viewport.width}x${viewport.height}.`);
        await paginaCabecalho.evaluate(() => window.scrollTo(0, 320));
        await paginaCabecalho.waitForFunction(() => document.querySelector(".app-header").getBoundingClientRect().top >= -1);
        verificar.equal(await paginaCabecalho.locator(".app-header").evaluate(el => el.classList.contains("is-hidden-on-scroll")), false,
            "Cabeçalho deve reaparecer ao subir.");
        await paginaCabecalho.locator("#windIndicator").tap();
        await paginaCabecalho.locator("#windPopover .wind-title").tap();
        verificar.equal(await paginaCabecalho.locator("#windPopover").isVisible(), false);
        verificar.equal(await paginaCabecalho.locator("#windIndicator").getAttribute("aria-expanded"), "false");
        await paginaCabecalho.locator("#windIndicator").tap();
        await paginaCabecalho.locator("#windPopover").waitFor();
        await paginaCabecalho.touchscreen.tap(4, 250);
        verificar.equal(await paginaCabecalho.locator("#windPopover").isVisible(), false);
        await paginaCabecalho.locator("#seasonIndicator").tap();
        await paginaCabecalho.locator("#seasonPopover").waitFor();
        await paginaCabecalho.evaluate(() => window.scrollTo(0, 700));
        await paginaCabecalho.waitForTimeout(100);
        verificar.equal(await paginaCabecalho.locator(".app-header").evaluate(el => el.classList.contains("is-hidden-on-scroll")), false,
            "Cabeçalho deve permanecer visível com popover aberto nas duas orientações.");
        await paginaCabecalho.keyboard.press("Escape");
    }
    await paginaCabecalho.setViewportSize({ width: 932, height: 430 });
    await paginaCabecalho.emulateMedia({ reducedMotion: "reduce" });
    verificar.equal(await paginaCabecalho.locator(".app-header").evaluate(el => getComputedStyle(el).transitionDuration), "0s");
    await paginaCabecalho.close();

    for (const opcoes of [
        { viewport: { width: 844, height: 390 }, hasTouch: false },
        { viewport: { width: 1440, height: 900 }, hasTouch: false },
        { viewport: { width: 1024, height: 768 }, hasTouch: true },
    ]) {
        const paginaFixa = await navegador.newPage(opcoes);
        await paginaFixa.route("**/scripts/main.js?*", rota => rota.fulfill({ contentType: "text/javascript", body: "" }));
        await paginaFixa.goto(`http://127.0.0.1:${porta}/`, { waitUntil: "domcontentloaded" });
        await paginaFixa.evaluate(() => { document.body.style.minHeight = "3000px"; window.ClimateUI.setupMobileHeader(); window.scrollTo(0, 500); });
        await paginaFixa.waitForTimeout(100);
        verificar.equal(await paginaFixa.locator(".app-header").evaluate(el => !el.classList.contains("is-hidden-on-scroll") && el.getBoundingClientRect().top >= -1), true,
            "Desktop com mouse e tablet alto devem manter o cabeçalho fixo.");
        await paginaFixa.close();
    }

    console.log("Testes axe, contraste e nomes acessíveis concluídos com sucesso.");
} finally {
    await navegador.close();
    await new Promise(resolver => servidor.close(resolver));
}
