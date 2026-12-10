// Aritmética de dias úteis — pura, sem banco, sem relógio global.
//
// Separada de `dias-uteis.ts` (que lê a tabela `feriados`) justamente para
// poder ser testada: um erro aqui vira um prazo errado na mão do cliente.
// Teste em `dias-uteis-calc.test.mjs`.

/** Datas aqui são sempre "YYYY-MM-DD" em horário local, nunca Date com fuso. */
export type Dia = string;

export function soData(v: string): Dia {
  return v.split("T")[0];
}

export function somaDias(dia: Dia, n: number): Dia {
  const [a, m, d] = dia.split("-").map(Number);
  const dt = new Date(a, m - 1, d);
  dt.setDate(dt.getDate() + n);
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

function ehFimDeSemana(dia: Dia): boolean {
  const [a, m, d] = dia.split("-").map(Number);
  const s = new Date(a, m - 1, d).getDay();
  return s === 0 || s === 6;
}

/**
 * Soma `n` dias úteis a partir de `inicio`, EXCLUSIVE: o primeiro dia útil
 * seguinte conta como dia 1. É assim que se lê "90 dias úteis a partir de X"
 * em contrato — o dia da largada não é o primeiro dia de trabalho.
 */
export function somaDiasUteis(inicio: Dia, n: number, feriados: Set<Dia>): Dia {
  let dia = soData(inicio);
  let restantes = Math.max(0, Math.trunc(n));
  while (restantes > 0) {
    dia = somaDias(dia, 1);
    if (!ehFimDeSemana(dia) && !feriados.has(dia)) restantes--;
  }
  return dia;
}

/** Quantos dias úteis existem entre duas datas (exclusive o início). */
export function contaDiasUteis(de: Dia, ate: Dia, feriados: Set<Dia>): number {
  let dia = soData(de);
  const fim = soData(ate);
  if (fim <= dia) return 0;
  let n = 0;
  while (dia < fim) {
    dia = somaDias(dia, 1);
    if (!ehFimDeSemana(dia) && !feriados.has(dia)) n++;
  }
  return n;
}

/**
 * O prazo de entrega derivado de um projeto. Null quando ainda não existe —
 * e "ainda não existe" é informação, não falha: significa que a implantação
 * não fechou e o relógio contratual não começou a contar.
 */
export function prazoEntrega(
  projeto: { implantacaoFinalDate?: string | null; prazoDiasUteis?: number | null },
  feriados: Set<Dia>,
): string | null {
  const zero = projeto.implantacaoFinalDate;
  const dias = projeto.prazoDiasUteis;
  if (!zero || !dias || dias <= 0) return null;
  return somaDiasUteis(soData(zero), dias, feriados);
}
