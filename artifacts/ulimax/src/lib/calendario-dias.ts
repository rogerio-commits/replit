/**
 * Transforma as linhas do calendário (períodos) no mapa de dias que a tela
 * pinta.
 *
 * Arquivo sem import nenhum de propósito: é a única parte com regra e assim
 * pode ser exercitada direto no node, sem navegador. O recesso coletivo é um
 * período de três semanas numa linha só, então errar a expansão aqui é deixar
 * de pintar dias em que a fábrica está fechada — e a tela voltaria a divergir
 * do prazo, que é justamente o que acabamos de corrigir.
 */

export type LinhaCalendario = {
  inicio: string;
  /** INCLUSIVO: num feriado de um dia só é igual ao início. */
  fim: string;
  descricao: string;
};

/**
 * Soma dias trabalhando só com "YYYY-MM-DD", sem passar por Date.
 *
 * Date local + setDate seria o caminho óbvio e é onde mora o bug clássico:
 * basta o navegador estar num fuso a leste de Greenwich, ou um horário de
 * verão no meio do período, para um dia escorregar. Aqui não há fuso, hora nem
 * ambiente envolvido — a mesma entrada dá a mesma saída em qualquer máquina.
 */
function somarUmDia(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number);
  // Date.UTC não sofre fuso: é aritmética de calendário pura.
  const t = Date.UTC(a, m - 1, d) + 86_400_000;
  const dt = new Date(t);
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

export function expandirFeriados(linhas: readonly LinhaCalendario[]): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const linha of linhas) {
    const fim = linha.fim.slice(0, 10);
    let dia = linha.inicio.slice(0, 10);
    // Mesmo teto do servidor: uma linha com fim muito depois do início (erro de
    // digitação) não pode virar laço infinito no meio de uma renderização.
    for (let i = 0; dia <= fim && i < 400; i++) {
      // A primeira linha a cobrir o dia é a que nomeia. Em sobreposição
      // (um feriado nacional dentro do recesso) vale a que veio antes na
      // lista, que é a mais antiga por início — e o dia está parado de todo
      // jeito, então o nome é detalhe de tela, não de conta.
      if (!mapa.has(dia)) mapa.set(dia, linha.descricao);
      dia = somarUmDia(dia);
    }
  }
  return mapa;
}
