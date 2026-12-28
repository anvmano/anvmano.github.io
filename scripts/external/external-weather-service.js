'use strict';

(function () {
    const configuracao = () => window.AppConfig.externalApis;

    function limparCep(cep) {
        return String(cep || "").replace(/\D/g, "");
    }

    async function buscarPorCep(cepInformado) {
        const cep = limparCep(cepInformado);
        if (cep.length !== 8) throw criarErroEsperado("Informe um CEP com 8 dígitos.", "cep_invalido");

        const endereco = await buscarEnderecoPorCep(cep);
        const coordenadas = await buscarCoordenadasPorEndereco(endereco);
        return buscarPorCoordenadas({
            ...coordenadas,
            origem: {
                tipo: "cep",
                cep,
                rotulo: montarRotuloEndereco(endereco),
            },
        });
    }

    async function pesquisarCidades(nomeInformado) {
        const termo = normalizarTermoCidade(nomeInformado);
        if (termo.length < 2) {
            throw criarErroEsperado("Informe pelo menos 2 caracteres para pesquisar a cidade.", "cidade_invalida");
        }

        const resultados = await consultarGeocodificacao(termo, 10);
        const cidades = resultados
            .map(normalizarCidadeOpenMeteo)
            .filter(cidade => Number.isFinite(cidade.latitude) && Number.isFinite(cidade.longitude));

        const cidadesUnicas = Array.from(new Map(
            cidades.map(cidade => [`${cidade.id || ""}:${cidade.latitude}:${cidade.longitude}`, cidade])
        ).values());

        if (!cidadesUnicas.length) {
            throw criarErroEsperado("Cidade não encontrada. Confira o nome e tente novamente.", "cidade_nao_encontrada");
        }

        const nomePesquisado = normalizarComparacaoCidade(termo.split(",")[0]);
        return cidadesUnicas
            .sort((cidadeA, cidadeB) => {
                const exataA = normalizarComparacaoCidade(cidadeA.nome) === nomePesquisado;
                const exataB = normalizarComparacaoCidade(cidadeB.nome) === nomePesquisado;
                return Number(exataB) - Number(exataA);
            })
            .slice(0, 5);
    }

    async function buscarPorCidade(cidade) {
        const latitude = Number(cidade?.latitude);
        const longitude = Number(cidade?.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            throw criarErroEsperado("Selecione uma cidade válida.", "cidade_invalida");
        }

        return buscarPorCoordenadas({
            latitude,
            longitude,
            origem: {
                tipo: "cidade",
                rotulo: cidade.rotulo || montarRotuloCidade(cidade),
            },
        });
    }

    async function buscarPorCoordenadas({ latitude, longitude, origem = {}, horasPrevisao = 13 }) {
        if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) {
            throw new Error("Coordenadas inválidas.");
        }

        const [clima, qualidadeAr] = await Promise.all([
            buscarClima(latitude, longitude, horasPrevisao),
            buscarQualidadeAr(latitude, longitude).catch(() => null),
        ]);

        return normalizarRespostaPublica({
            clima,
            qualidadeAr,
            origem: {
                tipo: origem.tipo || "localizacao",
                rotulo: origem.rotulo || "Localização atual",
                latitude: Number(latitude),
                longitude: Number(longitude),
                precisao: origem.precisao,
            },
        });
    }

    async function buscarEnderecoPorCep(cep) {
        try {
            const resposta = await fetch(`${configuracao().brasilApiCepUrl}/${cep}`);
            if (resposta.ok) return normalizarEnderecoBrasilApi(await resposta.json());
        } catch (erro) {
            window.ClimateDiagnostics?.depurar("BrasilAPI indisponível, tentando ViaCEP.", erro);
        }

        const resposta = await fetch(`${configuracao().viaCepUrl}/${cep}/json/`);
        if (!resposta.ok) throw new Error("Não foi possível consultar o CEP.");
        const dados = await resposta.json();
        if (dados.erro) throw criarErroEsperado("CEP não encontrado.", "cep_nao_encontrado");
        return normalizarEnderecoViaCep(dados);
    }

    async function buscarCoordenadasPorEndereco(endereco) {
        if (Number.isFinite(endereco.latitude) && Number.isFinite(endereco.longitude)) {
            return {
                latitude: endereco.latitude,
                longitude: endereco.longitude,
            };
        }

        const tentativas = [
            endereco.cidade,
            [endereco.cidade, endereco.estado].filter(Boolean).join(" "),
            [endereco.cidade, endereco.estado, "Brasil"].filter(Boolean).join(" "),
        ].filter(Boolean);

        let resultado = null;
        for (const termo of tentativas) {
            resultado = await buscarCoordenadaOpenMeteo(termo, endereco);
            if (resultado) break;
        }

        if (!resultado) throw criarErroEsperado("Não foi possível confirmar cidade e UF deste CEP. Confira o endereço ou use a localização do navegador.", "localizacao_nao_confirmada");

        return {
            latitude: Number(resultado.latitude),
            longitude: Number(resultado.longitude),
        };
    }

    async function buscarCoordenadaOpenMeteo(termo, endereco) {
        const estados = {
            AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará",
            DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso",
            MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná",
            PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
            RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo",
            SE: "Sergipe", TO: "Tocantins",
        };
        const normalizarEstado = valor => normalizarComparacaoCidade(estados[String(valor).toUpperCase()] || valor);
        const resultados = await consultarGeocodificacao(termo, 10);
        return resultados.find(item => String(item.country_code).toUpperCase() === "BR"
            && normalizarComparacaoCidade(item.name) === normalizarComparacaoCidade(endereco.cidade)
            && normalizarEstado(item.admin1) === normalizarEstado(endereco.estado)
            && numeroOuNulo(item.latitude) !== null && numeroOuNulo(item.longitude) !== null) || null;
    }

    async function consultarGeocodificacao(termo, quantidade) {
        const url = new URL(configuracao().openMeteoGeocodingUrl);
        url.searchParams.set("name", termo);
        url.searchParams.set("count", String(quantidade));
        url.searchParams.set("language", "pt");
        url.searchParams.set("format", "json");
        url.searchParams.set("countryCode", "BR");

        const resposta = await fetch(url);
        if (!resposta.ok) throw new Error("Não foi possível pesquisar a localização.");
        const dados = await resposta.json();
        return dados.results || [];
    }

    async function buscarClima(latitude, longitude, horasPrevisao, signal) {
        const url = new URL(configuracao().openMeteoForecastUrl);
        url.searchParams.set("latitude", latitude);
        url.searchParams.set("longitude", longitude);
        url.searchParams.set("timezone", "auto");
        url.searchParams.set("timeformat", "unixtime");
        url.searchParams.set("past_hours", "24");
        url.searchParams.set("forecast_hours", String(horasPrevisao));
        url.searchParams.set("forecast_days", "15");
        url.searchParams.set("current", "temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,pressure_msl,precipitation,rain,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index");
        url.searchParams.set("hourly", "temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,pressure_msl,precipitation_probability,precipitation,rain,showers,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index");
        url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,sunrise,sunset,daylight_duration,uv_index_max,precipitation_probability_max,precipitation_sum,weather_code,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant");

        const resposta = await fetch(url, { signal });
        if (!resposta.ok) throw erroConsulta(resposta, "Não foi possível consultar o clima externo.");
        return resposta.json();
    }

    async function buscarVentoAtual({ latitude, longitude, signal }) {
        const clima = await buscarClima(latitude, longitude, 13, signal);
        return normalizarRespostaPublica({ clima });
    }

    async function buscarHistoricoVento({ latitude, longitude, fusoHorario, inicio, fim, arquivo, chuva, signal }) {
        if (arquivo === undefined) {
            const hoje = formatarDataLocal(new Date(), fusoHorario);
            arquivo = Date.parse(hoje) - Date.parse(inicio) > 92 * 86400000;
        }
        const url = new URL(arquivo ? configuracao().openMeteoArchiveUrl : configuracao().openMeteoForecastUrl);
        const campos = ["wind_speed_10m", "wind_gusts_10m", "wind_direction_10m"];
        // A reanálise não contém a probabilidade de chuva prevista na época.
        if (chuva && !arquivo) campos.push("precipitation_probability", "precipitation");
        const parametros = {
            latitude, longitude, timezone: fusoHorario || "auto", timeformat: "unixtime",
            start_date: inicio, end_date: fim, hourly: campos.join(","),
            daily: "wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant",
        };
        for (const [campo, valor] of Object.entries(parametros)) url.searchParams.set(campo, valor);
        const resposta = await fetch(url, { signal });
        if (!resposta.ok) throw new Error("Não foi possível consultar o histórico de vento.");
        const clima = normalizarTemposApi(await resposta.json());
        return {
            horas: montarPrevisaoCurtoPrazo(clima.hourly),
            dia: montarPrevisaoQuinzeDias(clima.daily, 0).find(item => item.data === inicio),
        };
    }

    function erroConsulta(resposta, mensagem) {
        const erro = new Error(mensagem);
        if (resposta.status === 429) {
            const espera = resposta.headers?.get("Retry-After");
            erro.retomarEm = (Number(espera) > 0 ? Date.now() + Number(espera) * 1000 : Date.parse(espera)) || Date.now() + 60000;
        }
        return erro;
    }

    // Mesmo conjunto de campos da consulta individual. Cada fonte pode ser revalidada separadamente.
    async function buscarLoteMapa(cidades, fonte, signal) {
        const lat = cidades.map(c => c.lat).join(",");
        const lon = cidades.map(c => c.lon).join(",");
        const resposta = fonte === "clima"
            ? await buscarClima(lat, lon, 13, signal)
            : await buscarQualidadeAr(lat, lon, signal);
        const lista = Array.isArray(resposta) ? resposta : [resposta];
        if (lista.length !== cidades.length) throw new Error("Quantidade inesperada de localidades.");
        return lista.map((item, i) => {
            if (!item?.current?.time || item.error || (item.location_id != null && item.location_id !== i)) return null;
            if (fonte === "clima") {
                return normalizarRespostaPublica({ clima: item, origem: { rotulo: cidades[i].rotulo } });
            }
            const ar = normalizarTemposApi(item);
            return {
                valor: numeroOuNulo(ar.current.us_aqi),
                horarios: ar.hourly?.time || [],
                serie: normalizarSerie(ar.hourly?.us_aqi),
                horario: ar.current.time
            };
        });
    }

    async function buscarQualidadeAr(latitude, longitude, signal) {
        const url = new URL(configuracao().openMeteoAirQualityUrl);
        url.searchParams.set("latitude", latitude);
        url.searchParams.set("longitude", longitude);
        url.searchParams.set("timezone", "auto");
        url.searchParams.set("timeformat", "unixtime");
        url.searchParams.set("past_days", "1");
        url.searchParams.set("forecast_days", "1");
        url.searchParams.set("current", "us_aqi");
        url.searchParams.set("hourly", "us_aqi");

        const resposta = await fetch(url, { signal });
        if (!resposta.ok) throw erroConsulta(resposta, "Não foi possível consultar AQI externo.");
        return resposta.json();
    }

    function normalizarEnderecoBrasilApi(dados) {
        return {
            cep: dados.cep,
            cidade: dados.city,
            estado: dados.state,
            bairro: dados.neighborhood,
            rua: dados.street,
            latitude: numeroOuNulo(dados.location?.coordinates?.latitude || dados.location?.coordinates?.lat),
            longitude: numeroOuNulo(dados.location?.coordinates?.longitude || dados.location?.coordinates?.lng),
        };
    }

    function normalizarEnderecoViaCep(dados) {
        return {
            cep: dados.cep,
            cidade: dados.localidade,
            estado: dados.uf,
            bairro: dados.bairro,
            rua: dados.logradouro,
        };
    }

    function normalizarCidadeOpenMeteo(dados) {
        const cidade = {
            id: dados?.id,
            nome: String(dados?.name || "").trim(),
            estado: String(dados?.admin1 || "").trim(),
            regiao: String(dados?.admin2 || "").trim(),
            pais: String(dados?.country || "Brasil").trim(),
            codigoPais: String(dados?.country_code || "BR").trim(),
            latitude: numeroOuNulo(dados?.latitude),
            longitude: numeroOuNulo(dados?.longitude),
            fusoHorario: String(dados?.timezone || "").trim(),
        };
        cidade.rotulo = montarRotuloCidade(cidade);
        return cidade;
    }

    function montarRotuloCidade(cidade) {
        const nome = String(cidade?.nome || "").trim();
        const estado = String(cidade?.estado || "").trim();
        const regiao = String(cidade?.regiao || "").trim();
        const regiaoDiferente = regiao
            && normalizarComparacaoCidade(regiao) !== normalizarComparacaoCidade(nome)
            && normalizarComparacaoCidade(regiao) !== normalizarComparacaoCidade(estado);
        const localidade = regiaoDiferente ? `${nome} (${regiao})` : nome;
        return [localidade, estado].filter(Boolean).join(" - ") || "Cidade selecionada";
    }

    function normalizarTermoCidade(valor) {
        return String(valor || "").trim().replace(/\s+/g, " ");
    }

    function normalizarComparacaoCidade(valor) {
        return String(valor || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim()
            .toLocaleLowerCase("pt-BR");
    }

    function criarErroEsperado(mensagem, codigo) {
        const erro = new Error(mensagem);
        erro.name = "ErroConsultaPublica";
        erro.codigo = codigo;
        erro.esperado = true;
        return erro;
    }

    function montarRotuloEndereco(endereco) {
        return [endereco.cidade, endereco.estado].filter(Boolean).join(" - ") || `CEP ${endereco.cep}`;
    }

    function normalizarRespostaPublica({ clima, qualidadeAr, origem }) {
        const fusoHorario = clima.timezone || undefined;
        clima = normalizarTemposApi(clima);
        qualidadeAr = qualidadeAr ? normalizarTemposApi(qualidadeAr) : null;
        const atual = clima.current || {};
        const horarioAtual = atual.time ? new Date(atual.time) : new Date();
        const dataLocal = formatarDataLocal(horarioAtual, fusoHorario);
        const previsaoCurtoPrazo = montarPrevisaoCurtoPrazo(clima.hourly);
        const eventosSolares = obterEventosSolares(clima.daily, dataLocal, fusoHorario);
        const indiceDiario = obterIndiceDiario(clima.daily, dataLocal);

        return {
            origem,
            fusoHorario,
            dataLocal,
            ciclosSolares: Object.fromEntries((clima.daily?.time || []).map(data =>
                [data, obterEventosSolares(clima.daily, data, fusoHorario)])),
            atualizadoEm: horarioAtual,
            climaAtual: {
                temperatura: numeroOuNulo(atual.temperature_2m),
                sensacaoTermica: numeroOuNulo(atual.apparent_temperature),
                umidade: numeroOuNulo(atual.relative_humidity_2m),
                pressao: numeroOuNulo(atual.pressure_msl),
                pontoOrvalho: numeroOuNulo(atual.dew_point_2m),
                precipitacao: numeroOuNulo(atual.precipitation),
                chuva: numeroOuNulo(atual.rain),
                codigoTempo: numeroOuNulo(atual.weather_code),
                nebulosidade: numeroOuNulo(atual.cloud_cover),
                velocidadeVento: numeroOuNulo(atual.wind_speed_10m),
                direcaoVento: numeroOuNulo(atual.wind_direction_10m),
                rajadaVento: numeroOuNulo(atual.wind_gusts_10m),
                indiceUv: numeroOuNulo(atual.uv_index),
            },
            seriesHorarias: {
                velocidadeVento: previsaoCurtoPrazo.map(item => item.velocidadeVento),
                rajadaVento: previsaoCurtoPrazo.map(item => item.rajadaVento),
                direcaoVento: previsaoCurtoPrazo.map(item => item.direcaoVento),
                horarios: clima.hourly?.time || [],
                temperatura: normalizarSerie(clima.hourly?.temperature_2m),
                sensacaoTermica: normalizarSerie(clima.hourly?.apparent_temperature),
                umidade: normalizarSerie(clima.hourly?.relative_humidity_2m),
                pressao: normalizarSerie(clima.hourly?.pressure_msl),
                pontoOrvalho: normalizarSerie(clima.hourly?.dew_point_2m),
                probabilidadeChuva: normalizarSerie(clima.hourly?.precipitation_probability),
                precipitacao: normalizarSerie(clima.hourly?.precipitation),
            },
            previsaoCurtoPrazo,
            previsaoDiaria: {
                indiceUvMaximo: numeroOuNulo(clima.daily?.uv_index_max?.[indiceDiario]),
                probabilidadeChuvaMaxima: numeroOuNulo(clima.daily?.precipitation_probability_max?.[indiceDiario]),
                precipitacaoTotal: numeroOuNulo(clima.daily?.precipitation_sum?.[indiceDiario]),
                codigoTempo: numeroOuNulo(clima.daily?.weather_code?.[indiceDiario]),
            },
            previsaoQuinzeDias: montarPrevisaoQuinzeDias(clima.daily, indiceDiario),
            aqi: {
                valor: numeroOuNulo(qualidadeAr?.current?.us_aqi),
                horarios: qualidadeAr?.hourly?.time || [],
                serie: normalizarSerie(qualidadeAr?.hourly?.us_aqi),
            },
            cicloSolar: eventosSolares,
        };
    }

    function obterEventosSolares(diario, horarioAtual, fusoHorario) {
        const indice = obterIndiceDiario(diario, horarioAtual);
        const nascer = diario?.sunrise?.[indice] ? new Date(diario.sunrise[indice]) : null;
        const por = diario?.sunset?.[indice] ? new Date(diario.sunset[indice]) : null;
        if (!nascer || !por || Number.isNaN(nascer.getTime()) || Number.isNaN(por.getTime())) return null;

        const nascerSolar = horaDecimal(nascer, fusoHorario);
        const porSolar = horaDecimal(por, fusoHorario);
        const amanhecerSolar = Math.max(0, nascerSolar - 1);
        const anoitecerSolar = Math.min(24, porSolar + 1);
        const zeniteSolar = nascerSolar + ((porSolar - nascerSolar) / 2);
        const duracaoLuzDiurna = Number(diario?.daylight_duration?.[indice]);

        return {
            dawn: amanhecerSolar,
            sunrise: nascerSolar,
            zenith: zeniteSolar,
            sunset: porSolar,
            dusk: anoitecerSolar,
            daylightDuration: Number.isFinite(duracaoLuzDiurna) ? duracaoLuzDiurna : (porSolar - nascerSolar) * 3600,
        };
    }

    function obterIndiceDiario(diario, horarioAtual) {
        const dataAlvo = String(horarioAtual || "").slice(0, 10);
        const indice = (diario?.time || []).findIndex(dados => String(dados).slice(0, 10) === dataAlvo);
        return indice >= 0 ? indice : 0;
    }

    function montarPrevisaoCurtoPrazo(porHora) {
        return (porHora?.time || []).map((horario, indice) => ({
            horario,
            temperatura: numeroOuNulo(porHora?.temperature_2m?.[indice]),
            sensacaoTermica: numeroOuNulo(porHora?.apparent_temperature?.[indice]),
            umidade: numeroOuNulo(porHora?.relative_humidity_2m?.[indice]),
            pressao: numeroOuNulo(porHora?.pressure_msl?.[indice]),
            pontoOrvalho: numeroOuNulo(porHora?.dew_point_2m?.[indice]),
            probabilidadeChuva: numeroOuNulo(porHora?.precipitation_probability?.[indice]),
            precipitacao: numeroOuNulo(porHora?.precipitation?.[indice]),
            chuva: numeroOuNulo(porHora?.rain?.[indice]),
            pancadas: numeroOuNulo(porHora?.showers?.[indice]),
            codigoTempo: numeroOuNulo(porHora?.weather_code?.[indice]),
            nebulosidade: numeroOuNulo(porHora?.cloud_cover?.[indice]),
            velocidadeVento: numeroOuNulo(porHora?.wind_speed_10m?.[indice]),
            direcaoVento: numeroOuNulo(porHora?.wind_direction_10m?.[indice]),
            rajadaVento: numeroOuNulo(porHora?.wind_gusts_10m?.[indice]),
            indiceUv: numeroOuNulo(porHora?.uv_index?.[indice]),
        }));
    }

    function montarPrevisaoQuinzeDias(diario, indiceInicial) {
        return (diario?.time || []).slice(indiceInicial, indiceInicial + 15).map((data, deslocamento) => {
            const indice = indiceInicial + deslocamento;
            return {
                data,
                velocidadeVentoMaxima: numeroOuNulo(diario?.wind_speed_10m_max?.[indice]),
                rajadaVentoMaxima: numeroOuNulo(diario?.wind_gusts_10m_max?.[indice]),
                direcaoVentoDominante: numeroOuNulo(diario?.wind_direction_10m_dominant?.[indice]),
                temperaturaMaxima: numeroOuNulo(diario?.temperature_2m_max?.[indice]),
                temperaturaMinima: numeroOuNulo(diario?.temperature_2m_min?.[indice]),
                probabilidadeChuva: numeroOuNulo(diario?.precipitation_probability_max?.[indice]),
                precipitacao: numeroOuNulo(diario?.precipitation_sum?.[indice]),
                indiceUv: numeroOuNulo(diario?.uv_index_max?.[indice]),
                codigoTempo: numeroOuNulo(diario?.weather_code?.[indice]),
            };
        });
    }

    function horaDecimal(dados, fusoHorario) {
        const partes = new Intl.DateTimeFormat("en-GB", { timeZone: fusoHorario, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(dados);
        const valor = tipo => Number(partes.find(parte => parte.type === tipo)?.value || 0);
        return valor("hour") + valor("minute") / 60 + valor("second") / 3600;
    }

    function formatarDataLocal(data, fusoHorario) {
        return new Intl.DateTimeFormat("en-CA", { timeZone: fusoHorario, year: "numeric", month: "2-digit", day: "2-digit" }).format(data);
    }

    function normalizarTemposApi(resposta) {
        const instante = valor => {
            if (typeof valor === "number") return new Date(valor * 1000).toISOString();
            if (!valor || /(?:Z|[+-]\d\d:\d\d)$/.test(valor) || resposta.utc_offset_seconds === undefined) return valor;
            return new Date(Date.parse(`${valor}Z`) - resposta.utc_offset_seconds * 1000).toISOString();
        };
        return {
            ...resposta,
            current: resposta.current ? { ...resposta.current, time: instante(resposta.current.time) } : undefined,
            hourly: resposta.hourly ? { ...resposta.hourly, time: (resposta.hourly.time || []).map(instante) } : undefined,
            daily: resposta.daily ? { ...resposta.daily,
                time: (resposta.daily.time || []).map(valor => typeof valor === "number"
                    ? formatarDataLocal(new Date(valor * 1000), resposta.timezone) : valor),
                sunrise: (resposta.daily.sunrise || []).map(instante),
                sunset: (resposta.daily.sunset || []).map(instante),
            } : undefined,
        };
    }

    function normalizarSerie(valores) {
        return (valores || []).map(numeroOuNulo);
    }

    function numeroOuNulo(valor) {
        if (valor === null || valor === undefined || valor === "") return null;
        const numero = Number(valor);
        return Number.isFinite(numero) ? numero : null;
    }

    window.ExternalWeatherService = {
        buscarPorCep,
        pesquisarCidades,
        buscarPorCidade,
        buscarPorCoordenadas,
        buscarVentoAtual,
        buscarHistoricoVento,
        buscarLoteMapa,
    };
})();
