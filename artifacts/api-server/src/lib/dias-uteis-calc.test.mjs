// Teste da aritmética do prazo contratual.
//
// Rodar: node --test artifacts/api-server/src/lib/dias-uteis-calc.test.mjs
// (precisa do build: pnpm --filter @workspace/api-server run build)
//
// Isto existe porque um erro de um dia aqui vira um prazo errado prometido a
// cliente — o tipo de erro que ninguém descobre até a cobrança chegar.

import { test } from "node:test";
import assert from "node:assert/strict";
import { somaDiasUteis, contaDiasUteis, prazoEntrega } from "./dias-uteis-calc.ts";

const SEM_FERIADO = new Set();

test("soma exclusive: o dia da largada não conta como dia 1", () => {
  // 2026-12-10 é uma quinta. 1 dia útil depois = sexta 11.
  assert.equal(somaDiasUteis("2026-12-10", 1, SEM_FERIADO), "2026-12-11");
});

test("pula o fim de semana", () => {
  // Quinta 10 + 2 úteis = sexta 11, segunda 14 (sábado e domingo não contam).
  assert.equal(somaDiasUteis("2026-12-10", 2, SEM_FERIADO), "2026-12-14");
  // Sexta 11 + 1 útil = segunda 14.
  assert.equal(somaDiasUteis("2026-12-11", 1, SEM_FERIADO), "2026-12-14");
});

test("uma semana útil é exatamente 7 dias de calendário", () => {
  assert.equal(somaDiasUteis("2026-12-10", 5, SEM_FERIADO), "2026-12-17");
});

test("desconta feriado isolado", () => {
  // Natal 2026 cai numa sexta. Quinta 24 + 1 útil pula a sexta 25 e o fim de
  // semana, caindo na segunda 28.
  const natal = new Set(["2026-12-25"]);
  assert.equal(somaDiasUteis("2026-12-24", 1, natal), "2026-12-28");
});

test("desconta período de recesso inteiro", () => {
  // Recesso 21/12 a 04/01: o primeiro dia útil depois de 18/12 (sexta) é 05/01.
  const recesso = new Set();
  for (let d = 21; d <= 31; d++) recesso.add(`2026-12-${d}`);
  for (let d = 1; d <= 4; d++) recesso.add(`2027-01-0${d}`);
  assert.equal(somaDiasUteis("2026-12-18", 1, recesso), "2027-01-05");
});

test("atravessa a virada do ano e do mês", () => {
  assert.equal(somaDiasUteis("2026-12-30", 3, SEM_FERIADO), "2027-01-04");
  assert.equal(somaDiasUteis("2027-01-29", 1, SEM_FERIADO), "2027-02-01");
});

test("ano bissexto: 29 de fevereiro existe em 2028", () => {
  // Sexta 25/02/2028 + 2 úteis = segunda 28, terça 29.
  assert.equal(somaDiasUteis("2028-02-25", 2, SEM_FERIADO), "2028-02-29");
});

test("90 dias úteis é o prazo típico da Ulimax", () => {
  // 90 úteis = 18 semanas cheias = 126 dias de calendário, sem feriados.
  const r = somaDiasUteis("2026-12-10", 90, SEM_FERIADO);
  const dias = (new Date(r) - new Date("2026-12-10")) / 86_400_000;
  assert.equal(dias, 126);
  assert.equal(r, "2027-04-15");
});

test("cada feriado no caminho empurra o prazo em um dia", () => {
  const umFeriado = new Set(["2027-01-01"]); // sexta
  const base = somaDiasUteis("2026-12-10", 90, SEM_FERIADO);
  const com = somaDiasUteis("2026-12-10", 90, umFeriado);
  assert.notEqual(base, com);
  // Feriado numa sexta: o prazo anda 3 dias de calendário (sex + fim de semana).
  assert.equal(com, "2027-04-16");
});

test("feriado em fim de semana não muda nada", () => {
  // 2027-01-02 é um sábado: já não era dia útil.
  const sabado = new Set(["2027-01-02"]);
  assert.equal(
    somaDiasUteis("2026-12-10", 90, sabado),
    somaDiasUteis("2026-12-10", 90, SEM_FERIADO),
  );
});

test("aceita data com hora (ISO) sem se perder", () => {
  assert.equal(somaDiasUteis("2026-12-10T18:30:00.000Z", 1, SEM_FERIADO), "2026-12-11");
});

test("prazo zero ou negativo devolve o próprio dia", () => {
  assert.equal(somaDiasUteis("2026-12-10", 0, SEM_FERIADO), "2026-12-10");
  assert.equal(somaDiasUteis("2026-12-10", -5, SEM_FERIADO), "2026-12-10");
});

test("contaDiasUteis é o inverso de somaDiasUteis", () => {
  const fim = somaDiasUteis("2026-12-10", 37, SEM_FERIADO);
  assert.equal(contaDiasUteis("2026-12-10", fim, SEM_FERIADO), 37);
});

test("contaDiasUteis não devolve negativo quando o fim é antes do início", () => {
  assert.equal(contaDiasUteis("2026-12-10", "2026-12-01", SEM_FERIADO), 0);
  assert.equal(contaDiasUteis("2026-12-10", "2026-12-10", SEM_FERIADO), 0);
});

test("prazoEntrega: sem marco zero não existe prazo — o relógio não começou", () => {
  assert.equal(prazoEntrega({ prazoDiasUteis: 90 }, SEM_FERIADO), null);
  assert.equal(prazoEntrega({ implantacaoFinalDate: null, prazoDiasUteis: 90 }, SEM_FERIADO), null);
});

test("prazoEntrega: sem prazo contratado não existe prazo", () => {
  assert.equal(prazoEntrega({ implantacaoFinalDate: "2026-12-10" }, SEM_FERIADO), null);
  assert.equal(
    prazoEntrega({ implantacaoFinalDate: "2026-12-10", prazoDiasUteis: 0 }, SEM_FERIADO),
    null,
  );
});

test("prazoEntrega: com os dois, conta do marco zero", () => {
  assert.equal(
    prazoEntrega({ implantacaoFinalDate: "2026-12-10", prazoDiasUteis: 90 }, SEM_FERIADO),
    "2027-04-15",
  );
});
