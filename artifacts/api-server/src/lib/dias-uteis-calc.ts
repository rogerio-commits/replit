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
/**
 * O marco zero da contagem: o dia em que a fábrica passa a poder trabalhar.
 *
 * São DOIS pré-requisitos, e vale o mais tarde entre eles — com só um deles o
 * relógio não corre. Medição sem projeto assinado não autoriza produzir;
 * projeto assinado sem medição não dá as dimensões reais da obra.
 *
 * Antes isto era `implantacaoFinalDate`, o FIM da implantação, e estava errado:
 * a implantação é uma fase em que a fábrica já está trabalhando, então contar
 * a partir do fim dela dava ao sistema um prazo maior que o contratado. Projeto
 * estourado aparecia dentro do prazo. O comentário de `prazoDiasUteis` no
 * schema sempre descreveu a regra certa ("depois da medição e da assinatura
 * do projeto") — era a conta que discordava dele.
 */
export function marcoZero(projeto: {
  medicaoDate?: string | null;
  projetoAssinadoDate?: string | null;
}): Dia | null {
  const medicao = projeto.medicaoDate ? soData(projeto.medicaoDate) : null;
  const assinatura = projeto.projetoAssinadoDate ? soData(projeto.projetoAssinadoDate) : null;
  if (!medicao || !assinatura) return null;
  // Datas em "YYYY-MM-DD" comparam direito como texto, sem fuso no meio.
  return medicao > assinatura ? medicao : assinatura;
}

export function prazoEntrega(
  projeto: {
    medicaoDate?: string | null;
    projetoAssinadoDate?: string | null;
    prazoDiasUteis?: number | null;
  },
  feriados: Set<Dia>,
): string | null {
  const zero = marcoZero(projeto);
  const dias = projeto.prazoDiasUteis;
  if (!zero || !dias || dias <= 0) return null;
  return somaDiasUteis(zero, dias, feriados);
}

/**
 * O que se sabe sobre o calendário usado numa conta de prazo.
 *
 * `cobreAte` é o último dia alcançado por alguma linha da tabela; `incertos`
 * são os períodos ainda marcados "(CONFIRMAR)", ou seja, datas chutadas.
 */
export type SaudeCalendario = {
  vazio: boolean;
  cobreAte: Dia | null;
  incertos: Array<{ inicio: Dia; fim: Dia; descricao: string }>;
};

function diaBR(d: Dia): string {
  const [a, m, dd] = d.split("-");
  return `${dd}/${m}/${a}`;
}

/**
 * Diz, em uma frase, por que NÃO confiar numa data de prazo — ou `null` quando
 * não há motivo.
 *
 * Existe por causa de um erro real: o recesso coletivo de 2026/27 ficou quatro
 * dias úteis mais curto do que a realidade durante dias, e o prazo de todo
 * projeto que atravessava a virada do ano apareceu adiantado nas telas sem que
 * nada indicasse isso. Uma data é um número sozinho: ela não tem como dizer que
 * foi calculada sobre chute. Agora tem.
 *
 * O aviso é POR PROJETO, e não uma faixa geral, de propósito. Faixa geral vira
 * paisagem e é ignorada — já aconteceu aqui com o aviso de versão nova. Preso
 * ao número, ele só aparece para quem está lendo justamente a data afetada.
 */
export function avisoDoPrazo(
  zero: string | null | undefined,
  prazo: Dia | null,
  saude: SaudeCalendario,
): string | null {
  if (!prazo) return null;

  if (saude.vazio) {
    return "Calendário de feriados vazio: esta data desconta só fins de semana, então cai antes do que a fábrica consegue.";
  }

  // Prazo além do fim do calendário: os feriados de lá não entraram na conta,
  // e feriado que falta sempre ADIANTA a data. Otimismo silencioso.
  if (saude.cobreAte !== null && prazo > saude.cobreAte) {
    return `O calendário vai até ${diaBR(saude.cobreAte)} e esta data é posterior: os feriados de depois disso não entraram na conta, então ela tende a ser otimista.`;
  }

  // Período chutado atravessado pela contagem. Só vale se o período terminar
  // depois do marco zero — recesso anterior à largada não mexe em nada.
  const largada = zero ? soData(zero) : null;
  const atravessado = saude.incertos.find(
    (p) => p.inicio <= prazo && (largada === null || p.fim >= largada),
  );
  if (atravessado) {
    return `Esta conta atravessa um período ainda não confirmado (${atravessado.descricao}, ${diaBR(atravessado.inicio)} a ${diaBR(atravessado.fim)}). Enquanto as datas forem chute, a entrega pode mudar.`;
  }

  return null;
}
