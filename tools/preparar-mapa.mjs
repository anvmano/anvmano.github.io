// node tools/preparar-mapa.mjs <pasta com municipios.json e br.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const ler = (nome) => JSON.parse(readFileSync(join(process.argv[2], nome), "utf8").trim());
const malha = ler("br.json");
const siglas = {
    11: "RO",
    12: "AC",
    13: "AM",
    14: "RR",
    15: "PA",
    16: "AP",
    17: "TO",
    21: "MA",
    22: "PI",
    23: "CE",
    24: "RN",
    25: "PB",
    26: "PE",
    27: "AL",
    28: "SE",
    29: "BA",
    31: "MG",
    32: "ES",
    33: "RJ",
    35: "SP",
    41: "PR",
    42: "SC",
    43: "RS",
    50: "MS",
    51: "MT",
    52: "GO",
    53: "DF",
};
const municipios = ler("municipios.json").map((m) => {
    assert.ok(siglas[m.codigo_uf] && m.latitude >= -34 && m.latitude <= 6 && m.longitude >= -74 && m.longitude <= -32);
    return [m.codigo_ibge, m.nome, siglas[m.codigo_uf], m.latitude, m.longitude, m.capital];
});
assert.equal(new Set(municipios.map((m) => m[0])).size, municipios.length);
const capitais = municipios.filter((m) => m[5]);
assert.equal(capitais.length, 27);
assert.equal(new Set(capitais.map((m) => m[2])).size, 27);
assert.equal(malha.features.length, 27);
writeFileSync(
    new URL("../assets/mapa/brasil.js", import.meta.url),
    "window.GeografiaBrasil = " + JSON.stringify({ municipios, malha }) + ";\n"
);
