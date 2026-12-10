import { db, feriadosTable } from "@workspace/db";

/**
 * O prazo contratual em dias úteis.
 *
 * A conta vive no servidor, não no navegador, por dois motivos: o calendário de
 * feriados está no banco, e o prazo tem que ser o MESMO número em toda tela,
 * relatório e e-mail. Duas implementações da mesma conta é como se cria dois
 * prazos para o mesmo contrato.
 *
 * O prazo conta da conclusão da implantação até a ENTREGA EM OBRA. Não existe
 * prazo contratual de instalação — o relógio para na entrega.
 */

/** Datas aqui são sempre "YYYY-MM-DD" em horário local, nunca Date com fuso. */
type Dia = string;

function soData(v: string): Dia {
  return v.split("T")[0];
}

function somaDias(dia: Dia, n: number): Dia {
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
 * O calendário carregado uma vez por instância. Feriado é dado que muda uma
 * vez por ano; buscar a cada projeto de cada tela seria desperdício puro.
 * Em serverless a instância vive minutos, então o cache se renova sozinho.
 */
let cache: { dias: Set<Dia>; em: number } | null = null;
const CACHE_MS = 10 * 60 * 1000;

export async function carregarFeriados(): Promise<Set<Dia>> {
  if (cache && Date.now() - cache.em < CACHE_MS) return cache.dias;

  const dias = new Set<Dia>();
  try {
    const linhas = await db
      .select({ inicio: feriadosTable.inicio, fim: feriadosTable.fim })
      .from(feriadosTable);

    for (const l of linhas) {
      // Período (recesso) e dia único (inicio = fim) entram do mesmo jeito.
      let d = soData(String(l.inicio));
      const fim = soData(String(l.fim));
      // Trava de segurança: uma linha com fim muito depois do início (erro de
      // digitação) não pode virar um laço infinito no meio de uma requisição.
      for (let i = 0; d <= fim && i < 400; i++) {
        dias.add(d);
        d = somaDias(d, 1);
      }
    }
  } catch {
    // Tabela ausente ou banco indisponível: segue com fins de semana apenas.
    // Prazo aproximado é melhor que tela quebrada — e o aviso de que o
    // calendário está vazio aparece na tela de prazos.
  }

  cache = { dias, em: Date.now() };
  return dias;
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
