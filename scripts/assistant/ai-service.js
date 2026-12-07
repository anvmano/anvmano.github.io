'use strict';

(function () {
    let modelo = null;

    async function inicializar() {
        const configuracaoFirebase = window.AppConfig?.firebase;
        if (!configuracaoFirebase?.aiUrl || !configuracaoFirebase.aiModel) {
            throw new Error("Firebase AI Logic não está configurado.");
        }

        await window.FirebaseService.ensureAppCheckInitialized();
        if (modelo) return modelo;
        await window.FirebaseService.initialize();
        const aplicacao = window.FirebaseService.getApp();
        if (!aplicacao) {
            throw new Error("Firebase App não inicializado.");
        }

        const { getAI, getGenerativeModel, GoogleAIBackend } = await import(configuracaoFirebase.aiUrl);
        const ia = getAI(aplicacao, { backend: new GoogleAIBackend() });
        modelo = getGenerativeModel(ia, {
            model: configuracaoFirebase.aiModel,
        });

        return modelo;
    }

    async function gerarTexto(instrucaoModelo) {
        const modeloAtivo = await inicializar();
        const resultado = await modeloAtivo.generateContent(instrucaoModelo);
        const texto = resultado.response.text();
        if (typeof texto !== "string" || !texto.trim()) {
            throw new Error("A IA não retornou uma resposta em texto.");
        }
        return texto;
    }

    function obterMensagemErro(erro) {
        const codigo = String(erro?.code || "");
        if (codigo === "appCheck/debug-required") return "A IA precisa da verificação de segurança configurada para este ambiente de teste.";
        if (codigo.startsWith("appCheck/")) return "A verificação de segurança da IA falhou. Recarregue a página e tente novamente; se persistir, é necessário revisar o App Check do site.";
        const mensagem = String(erro?.message || "");
        if (/\b403\b|PERMISSION_DENIED|Permission denied/i.test(mensagem)) {
            return "O serviço de IA recusou o acesso. É necessário revisar sua configuração de acesso no Firebase.";
        }
        if (/\b429\b|RESOURCE_EXHAUSTED/i.test(mensagem)) {
            return "A IA atingiu um limite de uso ou está com muitas solicitações. Tente mais tarde.";
        }
        return "Não foi possível obter a interpretação da IA nesta consulta. Tente novamente.";
    }

    window.ClimateAIService = {
        initialize: inicializar,
        generateText: gerarTexto,
        getErrorMessage: obterMensagemErro,
    };
})();
