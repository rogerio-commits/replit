// Há quanto tempo o projeto não anda — a ideia do "card aging" do Trello.
//
// O histórico de fases sempre existiu, mas só dizia QUANDO cada troca
// aconteceu. O número que importa é o outro: quanto tempo faz. Projeto parado
// 60 dias esperando o arquiteto aparecia na mesma posição de um parado há 2.

import { daysFromToday } from "./datas";

/**
 * Fases em que ficar parado é problema, com o limite de cada uma.
 *
 * O limite é em DIAS ÚTEIS e vem contado do servidor (`diasUteisNaFase`),
 * porque dia útil depende do calendário de feriados e recesso, que mora no
 * banco. Contar no navegador daria um número e o servidor daria outro.
 *
 * Por que não vale para toda fase: em Projeto, Produção e Instalação o tempo é
 * trabalho acontecendo, e quem julga é o prazo, não o relógio — produção
 * legitimamente leva 60 dias. Ali o número aparece sem cor, como informação.
 *
 * Os limites de espera por terceiro (10 úteis) são escolha minha. O da
 * Implantação (5 úteis) é regra do negócio, dada pelo gestor: essa fase
 * depende apenas de informação entrando no sistema, não de fábrica nem de
 * terceiro. E com medição e assinatura já feitas o prazo contratual JÁ está
 * correndo durante ela: projeto parado nela é dia de produção sendo gasto em
 * espera.
 */
export const FASES_DE_RISCO: Record<string, { limiteUteis: number; frase: string; curto: string }> = {
  a_iniciar: {
    limiteUteis: 10,
    frase: "esperando a medição",
    curto: "medição",
  },
  em_aprovacao: {
    limiteUteis: 10,
    frase: "esperando a arquitetura",
    curto: "arquitetura",
  },
  em_implantacao: {
    limiteUteis: 5,
    frase: "com a implantação parada — depende só de informação no sistema",
    curto: "implantação",
  },
  aguardando_instalacao: {
    limiteUteis: 10,
    frase: "esperando a instalação",
    curto: "instalação",
  },
};

/** Compatibilidade: a frase de cada fase de risco, por status. */
export const FASES_DE_ESPERA: Record<string, string> = Object.fromEntries(
  Object.entries(FASES_DE_RISCO).map(([k, v]) => [k, v.frase]),
);

export function ehFaseDeRisco(status: string): boolean {
  return status in FASES_DE_RISCO;
}
/** @deprecated use ehFaseDeRisco */
export const ehFaseDeEspera = ehFaseDeRisco;

/**
 * Dias de CALENDÁRIO parados na fase. É o número que uma pessoa lê do
 * calendário, usado no selo das fases de trabalho.
 * Nunca negativo: data futura no histórico (fuso ou correção) vira 0.
 */
export function diasNaFase(p: { faseDesdeDate?: string | null }): number | null {
  if (!p.faseDesdeDate) return null;
  const d = -daysFromToday(p.faseDesdeDate);
  return Number.isFinite(d) ? Math.max(0, d) : null;
}

/** Dias ÚTEIS parados na fase — contados pelo servidor. */
export function uteisNaFase(p: { diasUteisNaFase?: number | null }): number | null {
  return typeof p.diasUteisNaFase === "number" ? Math.max(0, p.diasUteisNaFase) : null;
}

/** Passou do limite da fase? Mede em dias úteis. */
export function esperaDemais(p: {
  status: string;
  faseDesdeDate?: string | null;
  diasUteisNaFase?: number | null;
}): boolean {
  const cfg = FASES_DE_RISCO[p.status];
  if (!cfg) return false;
  const u = uteisNaFase(p);
  if (u !== null) return u > cfg.limiteUteis;
  // Sem o número do servidor, aproxima pelo calendário para não ficar cego.
  // 5 úteis ≈ 7 corridos; 10 úteis ≈ 14.
  const c = diasNaFase(p);
  return c !== null && c > Math.round(cfg.limiteUteis * 1.4);
}

/** Quantos úteis além do limite — mede a gravidade, não só o "sim/não". */
export function excedenteUteis(p: {
  status: string;
  diasUteisNaFase?: number | null;
}): number {
  const cfg = FASES_DE_RISCO[p.status];
  const u = uteisNaFase(p);
  if (!cfg || u === null) return 0;
  return Math.max(0, u - cfg.limiteUteis);
}

/** "há 23 dias" / "há 1 dia" / "hoje". */
export function rotuloTempoNaFase(dias: number | null): string | null {
  if (dias === null) return null;
  if (dias === 0) return "hoje";
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

/** "7 dias úteis" / "1 dia útil". */
export function rotuloUteis(uteis: number): string {
  return `${uteis} ${uteis === 1 ? "dia útil" : "dias úteis"}`;
}

/**
 * O texto do selo. Em fase de risco fala em dias úteis, porque é a unidade do
 * limite; em fase de trabalho fala em dias corridos, que é como se lê um
 * calendário. A unidade vai escrita para não haver dúvida de qual é qual.
 */
export function seloTempoNaFase(p: {
  status: string;
  faseDesdeDate?: string | null;
  diasUteisNaFase?: number | null;
}): string | null {
  if (ehFaseDeRisco(p.status)) {
    const u = uteisNaFase(p);
    if (u !== null) return u === 0 ? "hoje" : `${u}d úteis`;
  }
  const c = diasNaFase(p);
  if (c === null) return null;
  return c === 0 ? "hoje" : `${c}d`;
}

/**
 * Cor do selo. Só esquenta em fase de risco: em fase de trabalho o número é
 * informação, não acusação. Dobrar o limite é vermelho.
 */
export function tomTempoNaFase(
  status: string,
  _dias: number | null,
  p?: { diasUteisNaFase?: number | null },
): string {
  const cfg = FASES_DE_RISCO[status];
  if (!cfg) return "text-muted-foreground";
  const u = p ? uteisNaFase(p) : null;
  if (u === null) return "text-muted-foreground";
  if (u > cfg.limiteUteis * 2) return "text-red-600 dark:text-red-400";
  if (u > cfg.limiteUteis) return "text-amber-600 dark:text-amber-400";
  return "text-muted-foreground";
}
