import { pgTable, text, serial, timestamp, integer, pgEnum, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// A ordem aqui é a ordem das fases. `em_implantacao` entra entre a aprovação da
// arquitetura e a produção: é onde o projeto aprovado casa com a medição da obra
// e vira projeto executivo. O fim dessa fase é o MARCO ZERO do prazo contratual.
export const projectStatusEnum = pgEnum("project_status", ["a_iniciar", "em_projeto", "em_aprovacao", "em_implantacao", "em_producao", "aguardando_instalacao", "em_instalacao"]);
export const projectPriorityEnum = pgEnum("project_priority", ["low", "medium", "high"]);
export const projectMaterialTypeEnum = pgEnum("project_material_type", ["madeira", "aluminio"]);

export const projectsTable = pgTable("projects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  status: projectStatusEnum("status").notNull().default("a_iniciar"),
  priority: projectPriorityEnum("priority").notNull().default("medium"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  finalDate: text("final_date"),
  producaoStartDate: text("producao_start_date"),
  producaoEndDate: text("producao_end_date"),
  producaoFinalDate: text("producao_final_date"),
  /**
   * Endereço da obra. O trabalho acontece em obra, e até aqui o sistema
   * mandava o gestor de obras "ir à obra" sem poder dizer para onde — o
   * endereço vivia na cabeça de alguém ou no WhatsApp.
   */
  endereco: text("endereco"),

  medicaoDate: text("medicao_date"),
  instalacaoStartDate: text("instalacao_start_date"),

  /**
   * O prazo contratual, como ele é escrito no contrato: um número de dias
   * úteis, não uma data. Na venda ninguém sabe QUANDO termina, porque a
   * contagem só começa depois da medição e da assinatura do projeto — então
   * guardar a data seria guardar um palpite.
   *
   * A data limite é derivada: marco zero + prazoDiasUteis, pulando fins de
   * semana, feriados e recesso (ver `lib/dias-uteis.ts` no servidor). O marco
   * zero é o MAIS TARDE entre `medicaoDate` e `projetoAssinadoDate` — com só
   * um dos dois o relógio não corre. O prazo conta até a ENTREGA EM OBRA; não
   * há prazo contratual de instalação.
   */
  prazoDiasUteis: integer("prazo_dias_uteis"),

  /** Assinatura do cliente no projeto — pré-requisito da implantação. */
  projetoAssinadoDate: text("projeto_assinado_date"),

  // Implantação: projeto aprovado + medição da obra → projeto executivo.
  // NÃO é o marco zero do prazo: quando a implantação começa a fábrica já está
  // trabalhando, então contar do fim dela dava ao sistema mais prazo que o
  // contratado. O marco zero está em `prazoDiasUteis`, acima.
  implantacaoStartDate: text("implantacao_start_date"),
  implantacaoEndDate: text("implantacao_end_date"),
  implantacaoFinalDate: text("implantacao_final_date"),

  // Entrega em obra: a linha de chegada do contrato.
  // `entregaFinalDate` é o que se compara com o prazo derivado. Separar da
  // produção é o que prova que o produto ficou pronto no prazo mesmo quando a
  // entrega esperou a obra ficar pronta para receber.
  entregaPrevistaDate: text("entrega_prevista_date"),
  entregaFinalDate: text("entrega_final_date"),
  materialType: projectMaterialTypeEnum("material_type"),
  approvalStatus: text("approval_status").$type<"pending" | "approved" | "rejected">(),
  approvalNote: text("approval_note"),
  approvalAt: timestamp("approval_at", { withTimezone: true }),
  approvalBy: integer("approval_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  archived: boolean("archived").notNull().default(false),
});

export const insertProjectSchema = createInsertSchema(projectsTable).omit({ id: true, createdAt: true });
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type Project = typeof projectsTable.$inferSelect;
