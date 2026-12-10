import { pgTable, serial, text, date } from "drizzle-orm/pg-core";

/**
 * Calendário que faz "dias úteis" valer algo.
 *
 * Início e fim na mesma linha para que um feriado (datas iguais) e o recesso
 * coletivo da fábrica (um período) caibam na mesma tabela — sem isso, todo
 * projeto que atravessa dezembro teria o prazo errado por duas semanas.
 *
 * `tipo`: "nacional" | "local" | "recesso". É só rótulo para a tela; a conta
 * trata todos igual — dia que não se trabalha.
 */
export const feriadosTable = pgTable("feriados", {
  id: serial("id").primaryKey(),
  inicio: date("inicio").notNull(),
  fim: date("fim").notNull(),
  descricao: text("descricao").notNull(),
  tipo: text("tipo").notNull().default("nacional"),
});

export type Feriado = typeof feriadosTable.$inferSelect;
