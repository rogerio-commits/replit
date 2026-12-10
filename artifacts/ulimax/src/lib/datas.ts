// Aritmética de datas — a camada mais baixa, sem depender de nada do domínio.
//
// Vive separada porque o farol (`project-health`) e o envelhecimento de fase
// (`fase-parada`) precisam das duas funções, e o farol passou a depender do
// envelhecimento. Com as datas aqui, não há importação circular entre eles.

/** Interpreta "YYYY-MM-DD" ou ISO como data local à meia-noite. */
export function parseLocalDate(s: string): Date {
  return new Date(s.split("T")[0] + "T00:00:00");
}

/** Dias entre a data e hoje (positivo = futuro), ambos à meia-noite local. */
export function daysFromToday(s: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseLocalDate(s).getTime() - today.getTime()) / 86_400_000);
}
