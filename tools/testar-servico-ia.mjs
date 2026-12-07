import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const executavel = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(fs.existsSync);
const navegador = await chromium.launch({ executablePath: executavel, headless: true });
try {
    const pagina = await navegador.newPage();
    const sdk = `
        export class GoogleAIBackend {}
        export const getAI = () => ({});
        export function getGenerativeModel() {
            window.inicializacoesModelo++;
            return { async generateContent() {
                window.chamadasModelo++;
                if (window.erroGeracao) throw Object.assign(new Error("Permission denied on the service"), { code: "fetch-error" });
                return { response: { text: () => window.textoGerado } };
            } };
        }
    `;
    const moduloSimulado = fonte => `data:text/javascript;base64,${Buffer.from(fonte).toString("base64")}`;
    const appCheckSdk = `
        export class ReCaptchaEnterpriseProvider {}
        export function initializeAppCheck() { window.inicializacoesAppCheck++; return {}; }
        export async function getToken() {
            window.verificacoesAppCheck++;
            if (window.erroAppCheck) throw Object.assign(new Error('Falha no reCAPTCHA'), { code: 'appCheck/recaptcha-error' });
            return { token: 'token-simulado' };
        }
    `;
    await pagina.route("https://estacao.test/", rota => rota.fulfill({ contentType: "text/html", body: "<!doctype html><title>Teste da IA</title>" }));
    await pagina.goto("https://estacao.test/");
    await pagina.evaluate(configuracao => {
        window.textoGerado = "A previsão indica possibilidade de chuva amanhã.";
        window.erroGeracao = false;
        window.erroAppCheck = true;
        window.chamadasModelo = 0;
        window.inicializacoesModelo = 0;
        window.inicializacoesAppCheck = 0;
        window.verificacoesAppCheck = 0;
        window.AppConfig = { firebase: configuracao };
    }, {
        aiUrl: moduloSimulado(sdk),
        appUrl: moduloSimulado("export const initializeApp = () => ({});"),
        appCheckUrl: moduloSimulado(appCheckSdk),
        recaptchaEnterpriseSiteKey: "chave-simulada",
        aiModel: "modelo-teste",
    });
    await pagina.addScriptTag({ path: path.resolve("scripts/firebase-service.js") });
    await pagina.addScriptTag({ path: path.resolve("scripts/assistant/ai-service.js") });

    const verificarFalhaAppCheck = () => pagina.evaluate(async () => {
        try { await window.ClimateAIService.generateText("Vai chover?"); return null; }
        catch (erro) { return { codigo: erro.code, aviso: window.ClimateAIService.getErrorMessage(erro) }; }
    });
    const primeiraFalha = await verificarFalhaAppCheck();
    assert.equal(primeiraFalha.codigo, "appCheck/recaptcha-error");
    assert.match(primeiraFalha.aviso, /verificação de segurança da IA falhou/);
    assert.equal(await pagina.evaluate(() => window.chamadasModelo), 0);
    await pagina.evaluate(() => { window.erroAppCheck = false; });

    assert.equal(await pagina.evaluate(() => window.ClimateAIService.generateText("Vai chover amanhã?")), "A previsão indica possibilidade de chuva amanhã.");
    await pagina.evaluate(() => { window.textoGerado = "Outra resposta válida."; });
    assert.equal(await pagina.evaluate(() => window.ClimateAIService.generateText("E hoje?")), "Outra resposta válida.");
    assert.equal(await pagina.evaluate(() => window.inicializacoesModelo), 1);
    assert.equal(await pagina.evaluate(() => window.inicializacoesAppCheck), 1);
    assert.equal(await pagina.evaluate(() => window.verificacoesAppCheck), 3);

    await pagina.evaluate(() => { window.erroAppCheck = true; });
    assert.equal((await verificarFalhaAppCheck()).codigo, "appCheck/recaptcha-error");
    assert.equal(await pagina.evaluate(() => window.chamadasModelo), 2, "Falha no App Check bloqueia a chamada mesmo com o modelo em memória.");
    await pagina.evaluate(() => { window.erroAppCheck = false; });

    await pagina.evaluate(() => { window.erroGeracao = true; });
    assert.deepEqual(await pagina.evaluate(async () => {
        try { await window.ClimateAIService.generateText("Vai chover?"); return null; }
        catch (erro) { return { codigo: erro.code, mensagem: erro.message }; }
    }), { codigo: "fetch-error", mensagem: "Permission denied on the service" });

    await pagina.evaluate(() => { window.erroGeracao = false; window.textoGerado = " "; });
    assert.equal(await pagina.evaluate(async () => {
        try { await window.ClimateAIService.generateText("Vai chover?"); return false; }
        catch { return true; }
    }), true, "Resposta vazia deve acionar o tratamento de falha, sem simular uma interpretação válida.");
    console.log("Serviço IA: App Check antes de cada chamada, recuperação após falha, resposta SDK, erro de permissão e texto vazio verificados.");
} finally {
    await navegador.close();
}
