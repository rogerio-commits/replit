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

export type { Dia } from "./dias-uteis-calc";
export { somaDiasUteis, contaDiasUteis, prazoEntrega } from "./dias-uteis-calc";

import { soData, type Dia, somaDias } from "./dias-uteis-calc";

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

