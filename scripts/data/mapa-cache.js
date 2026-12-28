"use strict";

(function () {
    const validade = 60 * 60 * 1000;
    const registros = new Map();
    const pendentes = new Map();
    const fontes = ["clima", "ar"];
    const chave = (cidade, fonte) => cidade.id + ":" + fonte;
    let banco;
    let retomarEm = 0;

    // Subir a versão ao mudar a janela horária, o catálogo ou os campos da consulta.
    const pronto = new Promise((resolve) => {
        const pedido = indexedDB.open("clima-brasil", 1);
        pedido.onupgradeneeded = () => {
            const db = pedido.result;
            if (db.objectStoreNames.contains("locais")) db.deleteObjectStore("locais");
            db.createObjectStore("locais", { keyPath: "id" });
        };
        pedido.onerror = () => resolve();
        pedido.onblocked = () => {
            pedido.onsuccess = () => pedido.result.close();
            resolve();
        };
        pedido.onsuccess = () => {
            banco = pedido.result;
            banco.onversionchange = () => {
                pedido.result.close();
                banco = null;
            };
            const leitura = banco.transaction("locais").objectStore("locais").getAll();
            leitura.onerror = () => {
                banco = null;
                resolve();
            };
            leitura.onsuccess = () => {
                for (const item of leitura.result) registros.set(item.id, item);
                resolve();
            };
        };
    }).catch(() => {}); // Navegação restrita continua com o cache em memória.

    function salvar(cidade, fonte, dados) {
        const item = registros.get(cidade.id) || { id: cidade.id, capital: cidade.capital };
        item[fonte] = { dados, coleta: Date.now() };
        item.uso = Date.now();
        registros.set(item.id, item);
        const antigos = [...registros.values()]
            .filter((r) => !r.capital)
            .sort((a, b) => b.uso - a.uso)
            .slice(100);
        for (const r of antigos) registros.delete(r.id);
        if (!banco) return;
        try {
            const transacao = banco.transaction("locais", "readwrite");
            transacao.onabort = () => {
                banco = null;
            };
            const loja = transacao.objectStore("locais");
            loja.put(item);
            for (const r of antigos) loja.delete(r.id);
        } catch {
            banco = null;
        }
    }

    function obter(cidade) {
        return registros.get(cidade.id) || {};
    }

    function vencido(cidade, fonte) {
        return !(obter(cidade)[fonte]?.coleta > Date.now() - validade);
    }

    const fila = [];
    const ativos = new Set();
    function processar() {
        while (fila.length && ativos.size < 2 && Date.now() >= retomarEm) {
            const tarefa = fila.shift();
            ativos.add(tarefa);
            executar(tarefa);
        }
    }

    async function executar(tarefa) {
        const { cidades, fonte, controle, concluir } = tarefa;
        const limite = setTimeout(() => controle.abort(), 20000);
        try {
            const lista = await window.ExternalWeatherService.buscarLoteMapa(cidades, fonte, controle.signal);
            if (!controle.signal.aborted) {
                lista.forEach((dados, i) => {
                    if (dados) salvar(cidades[i], fonte, dados);
                });
            }
        } catch (erro) {
            if (erro.retomarEm) {
                retomarEm = Math.max(retomarEm, erro.retomarEm);
                fila.splice(0).forEach((t) => t.concluir());
            }
            if (!controle.signal.aborted) window.ClimateDiagnostics?.depurar("Consulta do mapa incompleta.", erro);
        } finally {
            clearTimeout(limite);
            ativos.delete(tarefa);
            concluir();
            processar();
        }
    }

    function atualizar(cidades, mudou) {
        if (Date.now() < retomarEm) return;
        for (const fonte of fontes) {
            const faltam = cidades.filter((c) => vencido(c, fonte) && !pendentes.has(chave(c, fonte)));
            if (!faltam.length) continue;
            const tarefa = {
                cidades: faltam,
                fonte,
                controle: new AbortController(),
                concluir() {
                    for (const c of faltam) {
                        if (pendentes.get(chave(c, fonte)) === tarefa) pendentes.delete(chave(c, fonte));
                    }
                    mudou();
                },
            };
            for (const c of faltam) pendentes.set(chave(c, fonte), tarefa);
            fila.push(tarefa);
        }
        processar();
    }

    function pausar() {
        fila.length = 0;
        pendentes.clear();
        for (const tarefa of ativos) tarefa.controle.abort();
    }

    window.MapaCache = {
        pronto,
        obter,
        vencido,
        atualizar,
        pausar,
        carregando: (cidade) => fontes.some((f) => pendentes.has(chave(cidade, f))),
        get retomarEm() {
            return retomarEm;
        },
        get persistente() {
            return !!banco;
        },
    };
})();
