'use strict';

(function () {
    let aplicacao = null;
    let bancoDados = null;
    let criarReferencia = null;
    let observarValor = null;
    let carregamentoApp = null;
    let carregamentoDatabase = null;
    let carregamentosPendentes = 0;
    let carregamentoAppCheck = null;
    let verificacaoAppCheck = null;

    function definirCarregamento(estaCarregando) {
        const elementoDom = document.getElementById("loadingBar");
        if (!elementoDom) return;
        elementoDom.classList.toggle("is-active", estaCarregando);
    }

    function registrarInicioCarregamento() {
        carregamentosPendentes++;
        definirCarregamento(true);
    }

    function registrarFimCarregamento() {
        carregamentosPendentes = Math.max(0, carregamentosPendentes - 1);
        definirCarregamento(carregamentosPendentes > 0);
    }

    function tratarErro(caminho, erro) {
        window.ClimateDiagnostics?.erro(`Erro ao carregar ${caminho}.`, erro);
    }

    async function inicializarServico() {
        if (aplicacao) return aplicacao;
        if (carregamentoApp) return carregamentoApp;

        carregamentoApp = (async () => {
            const configuracao = window.AppConfig.firebase;
            const { initializeApp } = await import(configuracao.appUrl);
            aplicacao = initializeApp(configuracao.options);
            return aplicacao;
        })();

        return carregamentoApp;
    }

    async function inicializarBancoDados() {
        if (bancoDados) return bancoDados;
        if (carregamentoDatabase) return carregamentoDatabase;

        carregamentoDatabase = (async () => {
            await inicializarServico();
            const { getDatabase, onValue, ref } = await import(window.AppConfig.firebase.databaseUrl);
            bancoDados = getDatabase(aplicacao);
            criarReferencia = ref;
            observarValor = onValue;
            return bancoDados;
        })();

        return carregamentoDatabase;
    }

    async function garantirAppCheckInicializado() {
        await inicializarServico();
        if (!verificacaoAppCheck) {
            verificacaoAppCheck = verificarAppCheck().finally(() => { verificacaoAppCheck = null; });
        }
        return verificacaoAppCheck;
    }

    async function verificarAppCheck() {
        if (!carregamentoAppCheck) {
            carregamentoAppCheck = inicializarAppCheckSeConfigurado().catch(erro => {
                carregamentoAppCheck = null;
                throw erro;
            });
        }
        const { instancia, obterToken } = await carregamentoAppCheck;
        // O método público rejeita falhas; o SDK da IA pode enviar um token substituto inválido.
        const resultado = await obterToken(instancia);
        if (typeof resultado?.token !== "string" || !resultado.token.trim()) {
            throw Object.assign(new Error("App Check não retornou um token válido."), { code: "appCheck/token-error" });
        }
    }

    async function inicializarAppCheckSeConfigurado() {
        const configuracao = window.AppConfig.firebase;
        if (!configuracao.recaptchaEnterpriseSiteKey || !configuracao.appCheckUrl) {
            throw Object.assign(new Error("App Check não está configurado para a IA."), { code: "appCheck/configuration-error" });
        }
        if (ehHostLocal() && !window.FIREBASE_APPCHECK_DEBUG_TOKEN) {
            throw Object.assign(new Error("Configure um token de depuração do App Check para testar a IA localmente."), { code: "appCheck/debug-required" });
        }
        // Continua sob demanda: a navegação pública não solicita verificação nem carrega reCAPTCHA.
        const { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } = await import(configuracao.appCheckUrl);
        const instancia = initializeAppCheck(aplicacao, {
            provider: new ReCaptchaEnterpriseProvider(configuracao.recaptchaEnterpriseSiteKey),
            isTokenAutoRefreshEnabled: true,
        });
        return { instancia, obterToken: getToken };
    }

    function ehHostLocal() {
        const nomeHost = window.location.hostname;
        return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(nomeHost);
    }

    function escutarCaminho(caminho, aoReceberDados, aoOcorrerErro) {
        if (!bancoDados || !criarReferencia || !observarValor) {
            throw new Error("Firebase Database ainda não foi inicializado.");
        }
        let primeiroCarregamento = true;
        registrarInicioCarregamento();

        function finalizarPrimeiroCarregamento() {
            if (primeiroCarregamento) {
                primeiroCarregamento = false;
                registrarFimCarregamento();
            }
        }

        const cancelar = observarValor(criarReferencia(bancoDados, caminho), retratoDados => {
            finalizarPrimeiroCarregamento();
            const dados = retratoDados.val();
            if (!window.ClimateContracts?.validarColecaoFirebase?.(dados)) {
                const erro = new TypeError(`Estrutura Firebase inválida em ${caminho}.`);
                tratarErro(caminho, erro);
                if (aoOcorrerErro) aoOcorrerErro(erro);
                return;
            }
            aoReceberDados(dados);
        }, erro => {
            finalizarPrimeiroCarregamento();
            tratarErro(caminho, erro);
            if (aoOcorrerErro) aoOcorrerErro(erro);
        });

        return () => {
            finalizarPrimeiroCarregamento();
            cancelar();
        };
    }

    window.FirebaseService = {
        initialize: inicializarServico,
        initializeDatabase: inicializarBancoDados,
        ensureAppCheckInitialized: garantirAppCheckInicializado,
        listenToPath: escutarCaminho,
        getApp: () => aplicacao,
        setLoading: definirCarregamento,
        trackLoadStart: registrarInicioCarregamento,
        trackLoadEnd: registrarFimCarregamento,
        handleError: tratarErro,
    };
})();
