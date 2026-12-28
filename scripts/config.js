'use strict';

(function () {
    const versaoSdkFirebase = "12.13.0";
    const parametrosDepuracao = new URLSearchParams(window.location.search);

    function deveRegistrarDiagnostico() {
        try {
            return parametrosDepuracao.has("debug") || window.localStorage.getItem("climateDebug") === "1";
        } catch {
            return parametrosDepuracao.has("debug");
        }
    }

    function registrarDiagnostico(nivel, mensagem, detalhe) {
        if (!deveRegistrarDiagnostico()) return;
        const metodo = console[nivel] || console.log;
        if (detalhe !== undefined) {
            metodo.call(console, `[Estação Climática] ${mensagem}`, detalhe);
            return;
        }
        metodo.call(console, `[Estação Climática] ${mensagem}`);
    }

    window.ClimateDiagnostics = {
        depurar: (mensagem, detalhe) => registrarDiagnostico("debug", mensagem, detalhe),
        informar: (mensagem, detalhe) => registrarDiagnostico("info", mensagem, detalhe),
        avisar: (mensagem, detalhe) => registrarDiagnostico("warn", mensagem, detalhe),
        erro: (mensagem, detalhe) => {
            if (detalhe !== undefined) {
                console.error(`[Estação Climática] ${mensagem}`, detalhe);
                return;
            }
            console.error(`[Estação Climática] ${mensagem}`);
        },
    };

    window.AppConfig = {
        mapaAtivo: true,
        firebase: {
            sdkVersion: versaoSdkFirebase,
            appUrl: `https://www.gstatic.com/firebasejs/${versaoSdkFirebase}/firebase-app.js`,
            databaseUrl: `https://www.gstatic.com/firebasejs/${versaoSdkFirebase}/firebase-database.js`,
            authUrl: `https://www.gstatic.com/firebasejs/${versaoSdkFirebase}/firebase-auth.js`,
            appCheckUrl: `https://www.gstatic.com/firebasejs/${versaoSdkFirebase}/firebase-app-check.js`,
            aiUrl: `https://www.gstatic.com/firebasejs/${versaoSdkFirebase}/firebase-ai.js`,
            html2canvasUrl: "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js",
            jsPdfUrl: "https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js",
            recaptchaEnterpriseSiteKey: "6Le5eg0tAAAAAEtn_VdxK0V82oq1sNr2tJlFiULj",
            aiModel: "gemini-3.5-flash-lite",
            options: {
                apiKey: "AIzaSyD5gYEvLzvZItMrXGRlNbhfOPgNMj756_I",
                authDomain: "estacaometereologicaesp32.firebaseapp.com",
                databaseURL: "https://estacaometereologicaesp32-default-rtdb.firebaseio.com",
                projectId: "estacaometereologicaesp32",
                storageBucket: "estacaometereologicaesp32.appspot.com",
                messagingSenderId: "589754957740",
                appId: "1:589754957740:web:6299b8ce6763127b600409",
                measurementId: "G-8GE5G3X1Y9"
            }
        },
        auth: {
            usuariosInternosAutorizados: [
                "anvmano@gmail.com",
                "clarissamikado@gmail.com",
            ],
        },
        externalApis: {
            brasilApiCepUrl: "https://brasilapi.com.br/api/cep/v2",
            viaCepUrl: "https://viacep.com.br/ws",
            openMeteoGeocodingUrl: "https://geocoding-api.open-meteo.com/v1/search",
            openMeteoArchiveUrl: "https://archive-api.open-meteo.com/v1/archive",
            openMeteoForecastUrl: "https://api.open-meteo.com/v1/forecast",
            openMeteoAirQualityUrl: "https://air-quality-api.open-meteo.com/v1/air-quality",
        },
        colors: {
            blue: '#38bdf8',
            green: '#34d399',
            purple: '#a78bfa',
            amber: '#fbbf24',
            teal: '#2dd4bf',
            rose: '#fb7185',
            grid: 'rgba(99,132,200,0.1)',
            text: '#94a3b8',
        },
        comfortBand: {
            min: 20,
            max: 26,
            label: "Faixa de conforto",
        },
        humidityComfortBand: {
            min: 40,
            max: 60,
            label: "Faixa de conforto da umidade",
        },
        aquariumComfortBand: {
            min: 25,
            max: 27,
            label: "Faixa de conforto do aquário",
        },
        dataQuality: {
            expectedReadingsPerDay: 24,
            minimumCoveragePercent: 90,
            staleAfterMinutes: 150,
            metrics: {
                PH: {
                    criticalMin: 4,
                    criticalMax: 11,
                    maxJump: 2,
                    repeatedCount: 4,
                    repeatTolerance: 0.001,
                },
                Turbidez: {
                    repeatedCount: 6,
                    repeatTolerance: 0.001,
                    flagConstantZero: true,
                    zeroIsValidUntilConfirmed: true,
                },
            },
        },
        sensorSchemas: {
            Temperatura: { unit: "°C", plausibleMin: -20, plausibleMax: 60, resolution: 0.01, expectedMinutes: 60, sentinels: [-127, 85] },
            "Sensacao termica": { unit: "°C", plausibleMin: -30, plausibleMax: 70, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            Umidade: { unit: "%", plausibleMin: 0, plausibleMax: 100, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            temperatura: { unit: "°C", plausibleMin: -20, plausibleMax: 60, resolution: 0.01, expectedMinutes: 60, sentinels: [-127, 85] },
            sensacaoTermica: { unit: "°C", plausibleMin: -30, plausibleMax: 70, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            umidade: { unit: "%", plausibleMin: 0, plausibleMax: 100, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            pressao: { unit: "hPa", plausibleMin: 850, plausibleMax: 1100, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            temperaturaDS18B20: { unit: "°C", plausibleMin: 0, plausibleMax: 45, resolution: 0.01, expectedMinutes: 60, sentinels: [-127, 85] },
            PH: { unit: "", plausibleMin: 0, plausibleMax: 14, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            TDS: { unit: "ppm", plausibleMin: 0, plausibleMax: 5000, resolution: 0.1, expectedMinutes: 60, divisor: 10, sentinels: [] },
            Turbidez: { unit: "NTU", plausibleMin: 0, plausibleMax: 4000, resolution: 0.001, expectedMinutes: 60, divisor: 1000, sentinels: [] },
            CO: { unit: "ppm", plausibleMin: 0, plausibleMax: 1000, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            CO2: { unit: "ppm", plausibleMin: 0, plausibleMax: 10000, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            Aceton: { unit: "ppm", plausibleMin: 0, plausibleMax: 1000, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            Alcohol: { unit: "ppm", plausibleMin: 0, plausibleMax: 1000, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            NH4: { unit: "ppm", plausibleMin: 0, plausibleMax: 1000, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
            Toluen: { unit: "ppm", plausibleMin: 0, plausibleMax: 1000, resolution: 0.01, expectedMinutes: 60, sentinels: [] },
        },
        exports: {
            timeoutMs: 45000,
        },
        publicData: {
            sessionKey: "climatePublicLastQueryV1",
            staleAfterMinutes: 20,
            maxAgeMinutes: 60,
        },
        measurementUnits: {
            Temperatura: "°C",
            "Sensacao termica": "°C",
            temperatura: "°C",
            sensacaoTermica: "°C",
            temperaturaDS18B20: "°C",
            Umidade: "%",
            umidade: "%",
            pressao: "hPa",
            CO: "ppm",
            CO2: "ppm",
            Aceton: "ppm",
            Alcohol: "ppm",
            NH4: "ppm",
            Toluen: "ppm",
            TDS: "ppm",
            Turbidez: "NTU",
        },
        firebasePaths: {
            room: "historico/Temperatura",
            solar: "historico/NascePorDoSol",
            aquarium: "historico/Aquario",
            livingRoom: "historico/AirQuality",
        },
        ids: {
            tables: {
                room: "data",
                aquarium: "dataAquario",
                livingRoom: "dataSala",
            },
            chartContainers: {
                roomTemperature: "chart-container-temp",
                roomFeelsLike: "chart-container-st",
                roomHumidity: "chart-container-umidade",
                sunHistory: "chart-container-sun",
                solarToday: "chart-container-sun-today",
                aquariumTemperature: "chart-container-temp-aquario",
                aquariumPh: "chart-container-ph",
                aquariumTds: "chart-container-tds",
                aquariumTurbidity: "chart-container-turbidez",
                livingRoomTemperature: "chart-container-temp-sala",
                livingRoomFeelsLike: "chart-container-st-sala",
                livingRoomHumidity: "chart-container-umidade-sala",
                livingRoomPressure: "chart-container-pressao-sala",
                globalTemperature: "chart-container-global-temp",
                globalHumidity: "chart-container-global-umidade",
                rain: "chart-container-rain",
            },
            charts: {
                roomTemperature: "plotsTemp",
                roomFeelsLike: "plotsST",
                roomHumidity: "plotsUmidade",
                sunHistory: "plotSunriseSunset",
                solarToday: "plotSolarToday",
                aquariumTemperature: "plotsTempAquario",
                aquariumPh: "plotsPH",
                aquariumTds: "plotsTDS",
                aquariumTurbidity: "plotsTurbidez",
                livingRoomTemperature: "plotsTempSala",
                livingRoomFeelsLike: "plotsSTSala",
                livingRoomHumidity: "plotsUmidadeSala",
                livingRoomPressure: "plotsPressaoSala",
                globalTemperature: "plotGlobalTemperature",
                globalHumidity: "plotGlobalHumidity",
                rain: "plotRain",
            },
            advancedViews: {
                room: {
                    monthlyCalendar: "monthlyClimateCalendar",
                    mapaAnual: "mapaAnualQuarto",
                    hourlyHeatmap: "hourlyHeatmap",
                    weeklyHeatmap: "weeklyHeatmap",
                },
                livingRoom: {
                    monthlyCalendar: "monthlyClimateCalendarSala",
                    mapaAnual: "mapaAnualSala",
                    hourlyHeatmap: "hourlyHeatmapSala",
                    weeklyHeatmap: "weeklyHeatmapSala",
                },
            }
        },
        fields: {
            room: {
                date: "Data",
                time: "Hora",
                temperature: "Temperatura",
                feelsLike: "Sensacao termica",
                humidity: "Umidade",
            },
            aquarium: {
                date: "Data",
                time: "Hora",
                temperature: "temperaturaDS18B20",
                ph: "PH",
                tds: "TDS",
                turbidity: "Turbidez",
            },
            livingRoom: {
                date: "Data",
                time: "Hora",
                co: "CO",
                co2: "CO2",
                acetone: "Aceton",
                alcohol: "Alcohol",
                nh4: "NH4",
                toluene: "Toluen",
                temperature: "temperatura",
                feelsLike: "sensacaoTermica",
                humidity: "umidade",
                pressure: "pressao",
            }
        }
    };
})();
