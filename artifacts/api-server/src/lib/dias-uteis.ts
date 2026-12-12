import { db, feriadosTable } from "@workspace/db";

/**
 * O prazo contratual em dias úteis.
 *
 * A conta vive no servidor, não no navegador, por dois motivos: o calendário de
 * feriados está no banco, e o prazo tem que ser o MESMO número em toda tela,
 * relatório e e-mail. Duas implementações da mesma conta é como se cria dois
 * prazos para o mesmo contrato.
 *
 * O prazo conta do marco zero — o mais tarde entre a MEDIÇÃO e a ASSINATURA DO
 * PROJETO, que é quando a fábrica passa a poder trabalhar — até a ENTREGA EM
 * OBRA. Não existe prazo contratual de instalação: o relógio para na entrega.
 */

export type { Dia, SaudeCalendario } from "./dias-uteis-calc";
export { somaDiasUteis, contaDiasUteis, prazoEntrega, marcoZero, avisoDoPrazo } from "./dias-uteis-calc";

import { soData, type Dia, type SaudeCalendario, somaDias } from "./dias-uteis-calc";

/**
 * Além dos dias parados, o que se sabe sobre a qualidade do calendário: até
 * onde ele vai e quais períodos ainda são chute. Isso acompanha o Set porque
 * vem da mesma consulta e serve para a mesma pergunta — dá para confiar nesta
 * data? Ver `avisoDoPrazo`.
 */
export type Calendario = { dias: Set<Dia>; saude: SaudeCalendario };

/**
 * O calendário carregado uma vez por instância. Feriado é dado que muda uma
 * vez por ano; buscar a cada projeto de cada tela seria desperdício puro.
 * Em serverless a instância vive minutos, então o cache se renova sozinho.
 */
let cache: { cal: Calendario; em: number } | null = null;
const CACHE_MS = 10 * 60 * 1000;

export async function carregarCalendario(): Promise<Calendario> {
  if (cache && Date.now() - cache.em < CACHE_MS) return cache.cal;

  const dias = new Set<Dia>();
  const incertos: SaudeCalendario["incertos"] = [];
  let cobreAte: Dia | null = null;

  try {
    const linhas = await db
      .select({
        inicio: feriadosTable.inicio,
        fim: feriadosTable.fim,
        descricao: feriadosTable.descricao,
      })
      .from(feriadosTable);

    for (const l of linhas) {
      // Período (recesso) e dia único (inicio = fim) entram do mesmo jeito.
      const inicio = soData(String(l.inicio));
      const fim = soData(String(l.fim));
      let d = inicio;
      // Trava de segurança: uma linha com fim muito depois do início (erro de
      // digitação) não pode virar um laço infinito no meio de uma requisição.
      for (let i = 0; d <= fim && i < 400; i++) {
        dias.add(d);
        d = somaDias(d, 1);
      }
      if (cobreAte === null || fim > cobreAte) cobreAte = fim;
      // A marca "(CONFIRMAR)" na descrição é a convenção do scripts/feriados.sql
      // para data que ainda é chute. Ler daí em vez de manter uma lista no
      // código mantém uma fonte só: quem corrige a data tira a marca junto.
      if (l.descricao.toUpperCase().includes("CONFIRMAR")) {
        incertos.push({ inicio, fim, descricao: l.descricao });
      }
    }
  } catch {
    // Tabela ausente ou banco indisponível: segue com fins de semana apenas.
    // Prazo aproximado é melhor que tela quebrada — e agora o `vazio` abaixo
    // faz cada data afetada dizer, nela mesma, que não é confiável.
  }

  const cal: Calendario = {
    dias,
    saude: { vazio: dias.size === 0, cobreAte, incertos },
  };
  cache = { cal, em: Date.now() };
  return cal;
}

/** Atalho para quem só precisa dos dias parados. */
export async function carregarFeriados(): Promise<Set<Dia>> {
  return (await carregarCalendario()).dias;
}

