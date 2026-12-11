import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Log de acesso ao sistema: uma linha por SESSÃO do Clerk, não por requisição.
 *
 * `startedAt` é a entrada (o momento em que a sessão apareceu pela primeira vez
 * numa chamada da API) e `lastSeenAt` é a última vez que ela apareceu — juntos
 * respondem "quando a pessoa entrou" e "até quando ficou". Quem grava é
 * `lib/access-log.ts`, chamado pelo requireAuth.
 *
 * A sessão do Clerk dura dias, então um uso diário contínuo gera UMA linha com
 * `lastSeenAt` avançando, e não uma linha por dia. É por isso que a tela mostra
 * "último acesso" (lastSeenAt) como o número principal.
 */
export const accessLogTable = pgTable("access_log", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  email: text("email").notNull().default(""),
  clerkSessionId: text("clerk_session_id").notNull().unique(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  userAgent: text("user_agent"),
  /**
   * Commit curto do bundle que a aba estava rodando na última chamada desta
   * sessão (cabeçalho `x-app-version`). Nulo quando a aba é anterior a
   * 11/12/2026 e não informa versão — que é, em si, a resposta: código antigo.
   *
   * Existe para separar bug real de aba aberta há dias. Sem isso, "o sistema
   * ainda está com o bug" e "a aba ainda está com o bug" são indistinguíveis,
   * e o gestor fica refazendo correção que já está no ar.
   */
  appVersion: text("app_version"),
});

export type AccessLogEntry = typeof accessLogTable.$inferSelect;
