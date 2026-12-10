import test from "node:test";
import assert from "node:assert/strict";
import { dataRealizadaNoFuturo, CAMPOS_REALIZADOS } from "./datas-realizadas.ts";

const HOJE = "2026-12-10";

test("corpo vazio passa", () => {
  assert.equal(dataRealizadaNoFuturo({}, HOJE), null);
});

test("data no passado passa", () => {
  assert.equal(dataRealizadaNoFuturo({ finalDate: "2026-11-30" }, HOJE), null);
});

test("hoje passa — concluir hoje é o caso normal", () => {
  assert.equal(dataRealizadaNoFuturo({ finalDate: HOJE }, HOJE), null);
});

test("amanhã é barrado", () => {
  const erro = dataRealizadaNoFuturo({ finalDate: "2026-12-11" }, HOJE);
  assert.ok(erro);
  assert.match(erro, /Projeto concluído/);
  assert.match(erro, /2026-12-11/);
});

test("o defeito de origem: prazo de 90 dias gravado como realizado", () => {
  const erro = dataRealizadaNoFuturo({ finalDate: "2027-04-15" }, HOJE);
  assert.ok(erro, "um prazo futuro em final_date tem que ser recusado");
});

test("os quatro campos de realizado são cobertos", () => {
  for (const campo of Object.keys(CAMPOS_REALIZADOS)) {
    const erro = dataRealizadaNoFuturo({ [campo]: "2027-01-01" }, HOJE);
    assert.ok(erro, `${campo} deveria ser barrado`);
  }
});

test("datas de início e previsão NÃO são barradas — instalação se agenda", () => {
  const futuro = {
    instalacaoStartDate: "2027-03-01",
    medicaoDate: "2027-02-01",
    endDate: "2027-04-15",
    producaoEndDate: "2027-03-20",
    implantacaoEndDate: "2027-01-15",
    entregaPrevistaDate: "2027-04-10",
    startDate: "2027-01-02",
  };
  assert.equal(dataRealizadaNoFuturo(futuro, HOJE), null);
});

test("aceita ISO com hora", () => {
  assert.ok(dataRealizadaNoFuturo({ finalDate: "2027-04-15T00:00:00.000Z" }, HOJE));
  assert.equal(dataRealizadaNoFuturo({ finalDate: "2026-11-01T23:59:59Z" }, HOJE), null);
});

test("null, vazio e lixo não derrubam a rota", () => {
  for (const v of [null, undefined, "", "amanhã", "15/04/2027", 42, {}, []]) {
    assert.equal(dataRealizadaNoFuturo({ finalDate: v }, HOJE), null, `valor: ${JSON.stringify(v)}`);
  }
});

test("vira o ano corretamente", () => {
  assert.equal(dataRealizadaNoFuturo({ finalDate: "2026-12-31" }, "2026-12-31"), null);
  assert.ok(dataRealizadaNoFuturo({ finalDate: "2027-01-01" }, "2026-12-31"));
});

test("aponta o primeiro campo errado quando há vários", () => {
  const erro = dataRealizadaNoFuturo(
    { finalDate: "2027-01-01", entregaFinalDate: "2027-02-01" },
    HOJE,
  );
  assert.ok(erro);
  assert.match(erro, /Projeto concluído/);
});
