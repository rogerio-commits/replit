// Há quanto tempo o projeto não anda — a ideia do "card aging" do Trello.
//
// O histórico de fases sempre existiu, mas só dizia QUANDO cada troca
// aconteceu. O número que importa é o outro: quanto tempo faz. Projeto parado
// 60 dias esperando o arquiteto aparecia na mesma posição de um parado há 2.

import { daysFromToday } from "./datas";

/**
 * Fases em que o tempo parado é SEMPRE ruim, porque ninguém está trabalhando:
 * só se espera. Nas outras (Projeto, Implantação, Produção, Instalação) o
 * tempo é trabalho acontecendo, e quem julga é o prazo, não o relógio.
 *
 * Essa separação é o que evita alarme falso: produção legitimamente leva 60
 * dias; a arquitetura parada 60 dias é dinheiro no chão.
 */
export const FASES_DE_ESPERA: Record<string, string> = {
  a_iniciar: "esperando a medição",
  em_aprovacao: "esperando a arquitetura",
  aguardando_instalacao: "esperando a instalação",
};

/**
 * Dias parados na fase atual. Null quando não há de onde calcular.
 * Nunca negativo: data futura no histórico (fuso ou correção manual) vira 0.
 */
export function diasNaFase(p: { faseDesdeDate?: string | null }): number | null {
  if (!p.faseDesdeDate) return null;
  const d = -daysFromToday(p.faseDesdeDate);
  return Number.isFinite(d) ? Math.max(0, d) : null;
}

export function ehFaseDeEspera(status: string): boolean {
  return status in FASES_DE_ESPERA;
}

/**
 * A partir de quantos dias uma fase de espera incomoda.
 *
 * Valor escolhido por mim, não por regra de negócio: 15 dias corridos. Ele só
 * decide quando o aviso APARECE — a ordenação por tempo parado é contínua, de
 * modo que 60 dias sempre vem antes de 20, com ou sem este número.
 */
export const DIAS_PARA_INCOMODAR = 15;

export function esperaDemais(p: { status: string; faseDesdeDate?: string | null }): boolean {
  if (!ehFaseDeEspera(p.status)) return false;
  const d = diasNaFase(p);
  return d !== null && d >= DIAS_PARA_INCOMODAR;
}

/** "há 23 dias" / "há 1 dia" / "hoje". Para selo e frase corrida. */
export function rotuloTempoNaFase(dias: number | null): string | null {
  if (dias === null) return null;
  if (dias === 0) return "hoje";
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

/**
 * Cor do selo. Só esquenta em fase de espera: em fase de trabalho o número é
 * informação, não acusação.
 */
export function tomTempoNaFase(status: string, dias: number | null): string {
  if (dias === null || !ehFaseDeEspera(status)) return "text-muted-foreground";
  if (dias >= DIAS_PARA_INCOMODAR * 2) return "text-red-600 dark:text-red-400";
  if (dias >= DIAS_PARA_INCOMODAR) return "text-amber-600 dark:text-amber-400";
  return "text-muted-foreground";
}
