import { db, auditLogsTable, clientErrorsTable } from "@workspace/db";
import type { Logger } from "pino";

export interface AuditEntry {
  entityType: "task" | "project" | "member";
  entityId: number;
  entityName: string;
  action: "created" | "updated" | "deleted" | "status_changed" | "assigned" | "unassigned";
  actorName: string;
  actorEmail: string;
  /** Id de quem agiu. Serve para a denúncia de falha saber de quem falar. */
  actorUserId: number;
  // Obrigatorio de proposito: quem escrever uma acao nova no historico e
  // forcado a dizer com que papel ela foi feita, em vez de esquecer em
  // silencio. O papel sai de `req.appUser.role`, que toda rota ja tem em maos.
  actorRole: string;
  changes?: { field: string; from: unknown; to: unknown }[];
}

export async function logAudit(
  entry: AuditEntry,
  log: Pick<Logger, "warn">
): Promise<void> {
  try {
    await db.insert(auditLogsTable).values({
      entityType: entry.entityType,
      entityId: entry.entityId,
      entityName: entry.entityName,
      action: entry.action,
      actorName: entry.actorName,
      actorEmail: entry.actorEmail,
      actorRole: entry.actorRole,
      changes: entry.changes ?? null,
    });
  } catch (e) {
    log.warn({ err: e }, "Failed to write audit log");
    await denunciarFalhaDeHistorico(entry, e, log);
  }
}

/**
 * Histórico que para de gravar vira algo que o gestor VÊ.
 *
 * O `catch` acima continua engolindo o erro de propósito: uma tarefa editada
 * não pode deixar de ser editada porque a anotação falhou. Mas engolir em
 * silêncio é outra coisa — e custou caro em 17/12/2026. A coluna `actor_role`
 * não existia no banco de produção, então TODA gravação de histórico passou a
 * falhar. O único sintoma foi uma exclusão que não completava; o resto sumiu
 * sem deixar sinal, e só apareceu quando alguém foi procurar outra coisa.
 *
 * O `log.warn` acima escreve no log da Vercel, que ninguém abre. Aqui o mesmo
 * fato vira linha em `client_errors`, que o gestor já olha em /acessos.
 *
 * Esta gravação é a última tentativa: se ela também falhar, não há mais a quem
 * avisar, e insistir só trocaria um problema por dois.
 */
export async function denunciarFalhaDeHistorico(
  entry: AuditEntry,
  causa: unknown,
  log: Pick<Logger, "warn">,
): Promise<void> {
  try {
    const codigo = (causa as { code?: string } | null)?.code ?? "sem código";
    const detalhe = causa instanceof Error ? causa.message : String(causa);
    await db.insert(clientErrorsTable).values({
      userId: entry.actorUserId,
      email: entry.actorEmail,
      escopo: "servidor",
      // Não é rota de navegador: é o que se tentava anotar. Quem investiga
      // precisa saber QUAL registro se perdeu, não em que tela a pessoa estava.
      rota: `${entry.entityType} ${entry.entityId}`,
      mensagem:
        `Histórico não gravado (${entry.action} em "${entry.entityName}") — ${codigo}: ${detalhe}`.slice(0, 500),
      pilha: null,
      // Vazios de propósito: isto nasceu no servidor, não num navegador.
      // Inventar versão ou aparelho aqui seria pior que deixar em branco.
      appVersion: null,
      userAgent: null,
    });
  } catch (e) {
    log.warn({ err: e }, "Failed to report audit failure");
  }
}

export function diffObjects(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  fields: string[]
): { field: string; from: unknown; to: unknown }[] {
  return fields
    .filter((f) => prev[f] !== next[f] && next[f] !== undefined)
    .map((f) => ({ field: f, from: prev[f] ?? null, to: next[f] ?? null }));
}
