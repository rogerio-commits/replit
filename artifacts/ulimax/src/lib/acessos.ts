// Como falar de "último acesso" na interface. Mora aqui porque a tela de
// Acessos e o cartão do membro na Equipe precisam dizer a mesma coisa do mesmo
// jeito — duas formatações diferentes para o mesmo dado confundem mais do que
// ajudam.

import { format, differenceInCalendarDays, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";

/** Dias inteiros desde o último acesso; null quando a pessoa nunca entrou. */
export function diasDesdeAcesso(iso: string | null): number | null {
  if (!iso) return null;
  return differenceInCalendarDays(new Date(), new Date(iso));
}

/**
 * "hoje às 14:32" diz mais do que "08/12/2026 14:32" para quem está checando se
 * a pessoa está usando o sistema. Datas antigas ganham a data cheia, porque aí
 * o que importa é quando foi, não quão recente é.
 */
export function quandoAcesso(iso: string | null): string {
  if (!iso) return "nunca entrou";
  const d = new Date(iso);
  if (isToday(d)) return `hoje às ${format(d, "HH:mm")}`;
  if (isYesterday(d)) return `ontem às ${format(d, "HH:mm")}`;
  const dias = differenceInCalendarDays(new Date(), d);
  if (dias <= 6) return `há ${dias} dias · ${format(d, "EEEE, HH:mm", { locale: ptBR })}`;
  return format(d, "d 'de' MMM 'de' yyyy, HH:mm", { locale: ptBR });
}

/**
 * Semáforo do último acesso — o único julgamento que a interface faz sobre o
 * dado: verde entrou hoje/ontem, neutro esta semana, âmbar até um mês, vermelho
 * passou de um mês ou nunca entrou.
 */
export function tomDoAcesso(dias: number | null): string {
  if (dias === null) return "text-red-600 dark:text-red-400";
  if (dias <= 1) return "text-emerald-600 dark:text-emerald-400";
  if (dias <= 7) return "text-foreground";
  if (dias <= 30) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}
