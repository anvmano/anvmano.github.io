import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { chromium } from "playwright-core";

const executavel = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);
const navegador = await chromium.launch({ executablePath: executavel });
test.after(() => navegador.close());

const modulo = fonte => `data:text/javascript;base64,${Buffer.from(fonte).toString("base64")}`;
const sdk = {
    options: { projectId: "projeto-sintetico" },
    appUrl: modulo(`
        export function initializeApp(opcoes) {
            window.sdk.apps++;
            return { opcoes };
        }
    `),
    authUrl: modulo(`
        export function getAuth(app) {
            window.sdk.auths++;
            if (window.sdk.falhaAuth) throw new Error("Auth temporariamente indisponível");
            return { app };
        }
        export function onAuthStateChanged(auth, receber) { window.sdk.emitirUsuario = receber; }
        export class GoogleAuthProvider {
            setCustomParameters(parametros) { this.parametros = parametros; }
        }
        export function signInWithPopup(auth, provedor) {
            window.sdk.prompt = provedor.parametros.prompt;
            if (window.sdk.erroPopup) throw Object.assign(new Error("Pop-up fechado"), { code: "auth/popup-closed-by-user" });
            return { usuarioTeste: true };
        }
        export function signOut() { window.sdk.emitirUsuario(null); }
    `),
    databaseUrl: modulo(`
        export function getDatabase() { window.sdk.bancos++; return {}; }
        export function ref(banco, caminho) { return caminho; }
        export function onValue(caminho, receber, falhar) {
            window.sdk.escutas.set(caminho, { receber, falhar });
            return () => window.sdk.escutas.delete(caminho);
        }
    `),
    appCheckUrl: modulo(`
        export class ReCaptchaEnterpriseProvider {}
        export function initializeAppCheck() { window.sdk.appChecks++; return {}; }
        export function getToken() {
            window.sdk.tokens++;
            return new Promise(resolver => { window.sdk.resolverToken = resolver; });
        }
    `),
    recaptchaEnterpriseSiteKey: "chave-sintetica",
};

async function preparar(contextoTeste, origem = "https://estacao.test/") {
    const pagina = await navegador.newPage();
    contextoTeste.after(() => pagina.close());
    await pagina.route(origem, rota => rota.fulfill({ contentType: "text/html", body: '<div id="loadingBar"></div>' }));
    await pagina.goto(origem);
    await pagina.evaluate(firebase => {
        window.AppConfig = { firebase, auth: { usuariosInternosAutorizados: [" Operador@Estacao.Test "] } };
        window.sdk = { apps: 0, auths: 0, bancos: 0, appChecks: 0, tokens: 0, escutas: new Map() };
    }, sdk);
    for (const path of ["scripts/schemas/contracts.js", "scripts/firebase-service.js", "scripts/auth/auth-service.js"]) {
        await pagina.addScriptTag({ path });
    }
    return pagina;
}

test("Auth compartilha inicialização, normaliza e-mails e propaga login e logout", async t => {
    const pagina = await preparar(t);
    const estados = await pagina.evaluate(async () => {
        const auth = window.ClimateAuthService;
        const observados = [];
        const cancelar = await auth.observarEstado(usuario => observados.push(usuario?.email ?? null));
        await Promise.all([auth.inicializar(), auth.inicializar()]);
        window.sdk.emitirUsuario({ email: "visitante@estacao.test" });
        const visitante = auth.ehUsuarioInterno();
        window.sdk.emitirUsuario({ email: " OPERADOR@estacao.test " });
        const interno = auth.ehUsuarioInterno();
        const login = await auth.entrarComGoogle();
        await auth.sair();
        cancelar();
        window.sdk.emitirUsuario({ email: "outro@estacao.test" });
        return { observados, visitante, interno, login, prompt: window.sdk.prompt,
            carregamentos: [window.sdk.apps, window.sdk.auths, window.sdk.bancos, window.sdk.appChecks] };
    });
    assert.deepEqual(estados, {
        observados: [null, "visitante@estacao.test", " OPERADOR@estacao.test ", null],
        visitante: false, interno: true, login: { usuarioTeste: true },
        prompt: "select_account", carregamentos: [1, 1, 0, 0],
    });
});

test("fechar o pop-up do Google preserva o estado sem usuário", async t => {
    const pagina = await preparar(t);
    const resultado = await pagina.evaluate(async () => {
        window.sdk.erroPopup = true;
        const auth = window.ClimateAuthService;
        try {
            await auth.entrarComGoogle();
        } catch (erro) {
            return { codigo: erro.code, usuario: auth.obterUsuarioAtual(), interno: auth.ehUsuarioInterno() };
        }
    });
    assert.deepEqual(resultado, { codigo: "auth/popup-closed-by-user", usuario: null, interno: false });
});

test("Realtime Database propaga snapshots válidos e erros, com carregamento por primeira resposta", async t => {
    const pagina = await preparar(t);
    const resultado = await pagina.evaluate(async () => {
        const firebase = window.FirebaseService;
        const carregando = () => document.querySelector("#loadingBar").classList.contains("is-active");
        const chegadas = [];
        const erros = [];
        const salvarErro = erro => erros.push(erro.message);
        await Promise.all([firebase.initializeDatabase(), firebase.initializeDatabase()]);
        const cancelarSala = firebase.listenToPath("sala", dados => chegadas.push(dados), salvarErro);
        const cancelarQuarto = firebase.listenToPath("quarto", dados => chegadas.push(dados), salvarErro);
        const sala = window.sdk.escutas.get("sala");
        const quarto = window.sdk.escutas.get("quarto");
        const fases = [carregando()];
        sala.receber({ val: () => [] });
        sala.receber({ val: () => 24 });
        sala.receber({ val: () => ({ dia: { temperatura: 24 } }) });
        fases.push(carregando());
        quarto.falhar(new Error("Conexão interrompida"));
        fases.push(carregando());
        quarto.receber({ val: () => null });
        cancelarSala();
        cancelarQuarto();
        return { fases, chegadas, erros, escutas: window.sdk.escutas.size, bancos: window.sdk.bancos };
    });
    assert.deepEqual(resultado, {
        fases: [true, true, false], chegadas: [{ dia: { temperatura: 24 } }, null],
        erros: ["Estrutura Firebase inválida em sala.", "Estrutura Firebase inválida em sala.", "Conexão interrompida"],
        escutas: 0, bancos: 1,
    });
});

test("App Check compartilha verificação pendente e tenta obter novo token depois de resposta vazia", async t => {
    const pagina = await preparar(t);
    await pagina.evaluate(() => {
        const verificar = window.FirebaseService.ensureAppCheckInitialized;
        window.respostasVerificacao = Promise.allSettled([verificar(), verificar()]);
    });
    await pagina.waitForFunction(() => Boolean(window.sdk.resolverToken));
    const codigos = await pagina.evaluate(async () => {
        window.sdk.resolverToken({ token: " " });
        delete window.sdk.resolverToken;
        return (await window.respostasVerificacao).map(item => item.reason?.code);
    });
    await pagina.evaluate(() => {
        window.novaVerificacao = window.FirebaseService.ensureAppCheckInitialized();
    });
    await pagina.waitForFunction(() => Boolean(window.sdk.resolverToken));
    const resultado = await pagina.evaluate(async () => {
        window.sdk.resolverToken({ token: "token-sintetico" });
        await window.novaVerificacao;
        return { inicializacoes: window.sdk.appChecks, tokens: window.sdk.tokens };
    });
    assert.deepEqual(codigos, ["appCheck/token-error", "appCheck/token-error"]);
    assert.deepEqual(resultado, { inicializacoes: 1, tokens: 2 });
});

test("App Check local sem depuração é rejeitado antes de inicializar o SDK", async t => {
    const pagina = await preparar(t, "http://127.0.0.1/");
    const resultado = await pagina.evaluate(async () => {
        const verificar = window.FirebaseService.ensureAppCheckInitialized;
        try {
            await verificar();
        } catch (erro) {
            return { codigo: erro.code, inicializacoes: window.sdk.appChecks };
        }
    });
    assert.deepEqual(resultado, { codigo: "appCheck/debug-required", inicializacoes: 0 });
});

test("regressão: cancelar antes do snapshot libera o indicador de carregamento", async t => {
    const pagina = await preparar(t);
    const carregando = await pagina.evaluate(async () => {
        const firebase = window.FirebaseService;
        await firebase.initializeDatabase();
        firebase.listenToPath("sessao-anterior", () => {})();
        firebase.listenToPath("sessao-atual", () => {});
        window.sdk.escutas.get("sessao-atual").receber({ val: () => null });
        return document.querySelector("#loadingBar").classList.contains("is-active");
    });
    assert.equal(carregando, false, "O contador deve refletir apenas escutas ainda pendentes.");
});

test("regressão: uma tentativa de login recupera a inicialização do Auth após falha temporária", async t => {
    const pagina = await preparar(t);
    const resultado = await pagina.evaluate(async () => {
        const auth = window.ClimateAuthService;
        window.sdk.falhaAuth = true;
        const primeiroErro = await auth.inicializar().catch(erro => erro.message);
        window.sdk.falhaAuth = false;
        const segundaTentativa = await auth.entrarComGoogle().catch(erro => erro.message);
        return { primeiroErro, segundaTentativa };
    });
    assert.equal(resultado.primeiroErro, "Auth temporariamente indisponível");
    assert.deepEqual(resultado.segundaTentativa, { usuarioTeste: true });
});
