import { Router } from "express";
import { db, accessLogTable, usersTable, membersTable } from "@workspace/db";
import { eq, desc, sql } from "drizzle-orm";
import { requireGestor } from "../middlewares/requireAuth";

const router = Router();

/**
 * O user-agent cru não diz nada para o gestor. O que ele quer saber é "entrou
 * do celular ou do computador" — então reduzimos a isso e paramos aí.
 */
function rotularDispositivo(ua: string | null): string | null {
  if (!ua) return null;
  const s = ua.toLowerCase();
  if (s.includes("ipad") || s.includes("tablet")) return "Tablet";
  if (s.includes("iphone") || s.includes("android") || s.includes("mobile")) return "Celular";
  return "Computador";
}

/** O driver devolve Date para timestamptz, mas agregados podem vir como texto. */
function iso(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Uma linha por conta do sistema — inclusive quem NUNCA entrou, que é
 * justamente o caso que o gestor precisa ver. Por isso o LEFT JOIN com o log:
 * a lista parte das contas, não dos acessos.
 */
router.get("/access-log/summary", requireGestor, async (_req, res) => {
  const rows = await db
    .select({
      userId: usersTable.id,
      email: usersTable.email,
      role: usersTable.role,
      contaCriadaEm: usersTable.createdAt,
      nome: membersTable.name,
      entradas: sql<number>`count(${accessLogTable.id})::int`,
      ultimoAcesso: sql<unknown>`max(${accessLogTable.lastSeenAt})`,
      primeiroAcesso: sql<unknown>`min(${accessLogTable.startedAt})`,
      // O dispositivo da sessão mais recente, sem precisar de uma segunda ida
      // ao banco: ordena dentro do próprio agregado e pega o primeiro.
      ultimoDispositivo: sql<string | null>`(array_agg(${accessLogTable.userAgent} order by ${accessLogTable.lastSeenAt} desc))[1]`,
      // Mesma técnica do dispositivo: a versão da sessão mais recente. É a
      // resposta para "essa pessoa já está rodando a correção?".
      ultimaVersao: sql<string | null>`(array_agg(${accessLogTable.appVersion} order by ${accessLogTable.lastSeenAt} desc))[1]`,
    })
    .from(usersTable)
    .leftJoin(membersTable, sql`lower(${membersTable.email}) = lower(${usersTable.email})`)
    .leftJoin(accessLogTable, eq(accessLogTable.userId, usersTable.id))
    .groupBy(usersTable.id, membersTable.name)
    .orderBy(sql`max(${accessLogTable.lastSeenAt}) desc nulls last`);

  return res.json(
    rows.map((r) => ({
      userId: r.userId,
      email: r.email,
      nome: r.nome ?? null,
      role: r.role,
      contaCriadaEm: r.contaCriadaEm.toISOString(),
      entradas: Number(r.entradas ?? 0),
      ultimoAcesso: iso(r.ultimoAcesso),
      primeiroAcesso: iso(r.primeiroAcesso),
      ultimoDispositivo: rotularDispositivo(r.ultimoDispositivo ?? null),
      ultimaVersao: r.ultimaVersao ?? null,
    })),
  );
});

/** O log em si: cada entrada no sistema, da mais recente para a mais antiga. */
router.get("/access-log", requireGestor, async (req, res) => {
  const userId = req.query.userId ? Number(req.query.userId) : undefined;
  const limit = Math.min(Math.max(Number(req.query.limit ?? 100) || 100, 1), 300);

  const where =
    userId !== undefined && !isNaN(userId) ? eq(accessLogTable.userId, userId) : undefined;

  const rows = await db
    .select({
      id: accessLogTable.id,
      userId: accessLogTable.userId,
      email: accessLogTable.email,
      entrou: accessLogTable.startedAt,
      ultimaAtividade: accessLogTable.lastSeenAt,
      userAgent: accessLogTable.userAgent,
      versao: accessLogTable.appVersion,
      role: usersTable.role,
      nome: membersTable.name,
    })
    .from(accessLogTable)
    .innerJoin(usersTable, eq(usersTable.id, accessLogTable.userId))
    .leftJoin(membersTable, sql`lower(${membersTable.email}) = lower(${usersTable.email})`)
    .where(where)
    .orderBy(desc(accessLogTable.startedAt))
    .limit(limit);

  return res.json(
    rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      email: r.email,
      nome: r.nome ?? null,
      role: r.role,
      entrou: r.entrou.toISOString(),
      ultimaAtividade: r.ultimaAtividade.toISOString(),
      dispositivo: rotularDispositivo(r.userAgent),
      versao: r.versao ?? null,
    })),
  );
});

export default router;
