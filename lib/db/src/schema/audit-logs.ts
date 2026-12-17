import { pgTable, serial, text, integer, timestamp, jsonb } from "drizzle-orm/pg-core";

export const auditLogsTable = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  entityType: text("entity_type").notNull(),
  entityId: integer("entity_id").notNull(),
  entityName: text("entity_name").notNull(),
  action: text("action").notNull(),
  actorName: text("actor_name").notNull(),
  actorEmail: text("actor_email").notNull(),
  // O papel que a pessoa tinha NO MOMENTO da acao. Guardado aqui de proposito,
  // em vez de ser consultado depois em `users`: papel muda, e um registro que
  // responde "com que autoridade isso foi feito" precisa valer para sempre.
  // Nulo nas linhas gravadas antes desta coluna existir.
  actorRole: text("actor_role"),
  changes: jsonb("changes").$type<{ field: string; from: unknown; to: unknown }[]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AuditLog = typeof auditLogsTable.$inferSelect;
