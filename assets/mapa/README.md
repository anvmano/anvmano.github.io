# Dados locais da aba Mapa

Arquivos de origem consultados em 27/12/2026.

- [IBGE, malha estadual de 2022](https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=UF&formato=application/vnd.geo+json&qualidade=intermediaria&periodo=2022). Salvar como `br.json`. O desenho simplificado serve para visualização.
- [Catálogo de municípios de Kelvin S. do Prado](https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/json/municipios.json). Salvar como `municipios.json`. A [licença MIT](LICENCA-municipios.txt) acompanha os dados.
- [Leaflet 1.9.4](https://leafletjs.com/), distribuição em `assets/leaflet`, com [licença BSD](../leaflet/LICENSE). O mapa usa marcadores HTML e vetores locais.

Para atualizar o catálogo, executar na raiz `node tools/preparar-mapa.mjs <pasta-das-fontes>` e revisar a licença e as versões de cache. O gerador mantém a malha do IBGE e compacta cada município na ordem código IBGE, nome, UF, latitude, longitude e indicador de capital. Não editar manualmente `brasil.js`.

A aplicação usa [previsão](https://open-meteo.com/en/docs) e [qualidade do ar](https://open-meteo.com/en/docs/air-quality-api) da Open-Meteo. A qualidade do ar no Brasil usa estimativas do Copernicus Atmosphere Monitoring Service (CAMS). Verificar atribuições e termos de uso ao atualizar os provedores.
