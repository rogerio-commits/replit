import { Router } from "express";
import { db, clientErrorsTable, usersTable, membersTable } from "@workspace/db";
import { desc, eq, sql } from "drizzle-orm";
import { requireGestor } from "../middlewares/requireAuth";

const router = Router();

/**
 * Erro de tela: o navegador conta, o gestor vê.
 *
 * Antes disso o `componentDidCatch` só escrevia no console da pessoa, e o
 * console da pessoa é o mesmo que lugar nenhum. O relato chegava como "o
 * sistema trava", dias depois, sem página, sem versão e sem mensagem — e a
 * investigação virava adivinhação.
 */

/** Teto de tamanho: texto que veio de fora não define quanto ocupa no banco. */
function texto(v: unknown, limite: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  return s.slice(0, limite);
}

/**
 * Mesmo critério do `access-log`: commit curto ou `dev`. O resto é descartado
 * em vez de guardado — isto vira texto na tela do gestor.
 */
function versaoLimpa(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return /^[A-Za-z0-9._-]{1,40}$/.test(s) ? s : null;
}

/**
 * POST não exige papel: QUALQUER pessoa autenticada pode estar na tela que
 * quebrou — na verdade é justamente quem não é gestor que mais precisa ser
 * ouvido, porque é quem não tem como investigar sozinho.
 *
 * Nunca devolve erro útil ao cliente: quem está chamando isto já está numa tela
 * quebrada, e uma falha aqui não pode virar um segundo problema por cima do
 * primeiro. Responde 204 aconteça o que acontecer.
 */
router.post("/client-errors", async (req, res) => {
  try {
    const u = req.appUser;
    if (!u) return res.status(204).end();

    const corpo = (req.body ?? {}) as Record<string, unknown>;
    const mensagem = texto(corpo.mensagem, 500);
    if (!mensagem) return res.status(204).end();

    // Quatro origens, porque respondem a perguntas diferentes na hora de
    // investigar: `pagina` e `aplicacao` vêm do boundary (erro de render),
    // `global` de um handler que quebrou fora do render, `promessa` de um
    // await sem catch. As duas últimas são as que não quebram a tela -- ela só
    // deixa de responder, que é o sintoma mais difícil de relatar.
    const ESCOPOS = ["pagina", "aplicacao", "global", "promessa"];
    const escopo = ESCOPOS.includes(String(corpo.escopo)) ? String(corpo.escopo) : "pagina";

    await db.insert(clientErrorsTable).values({
      userId: u.id,
      email: u.email,
      escopo,
      rota: texto(corpo.rota, 200),
      mensagem,
      // A pilha de componentes é o que diz QUAL componente quebrou; 4000 dá
      // folga para a árvore inteira sem deixar o campo virar depósito.
      pilha: texto(corpo.pilha, 4000),
      appVersion: versaoLimpa(req.headers["x-app-version"]),
      userAgent: texto(req.headers["user-agent"], 400),
    });
    return res.status(204).end();
  } catch (e) {
    // Tabela ainda não criada (o código sobe antes do SQL rodar à mão) ou banco
    // fora: registra no log do servidor e segue. Perder o registro do erro é
    // ruim; transformar o registro do erro em outro erro é pior.
    const codigo = (e as { code?: string })?.code;
    if (codigo !== "42P01") {
      console.error("[ulimax] falha ao gravar erro de cliente:", e);
    }
    return res.status(204).end();
  }
});

/**
 * Leitura só do gestor: é a lista de quem está quebrando e onde, com e-mail
 * junto. GET devolve o nome da pessoa para a tela não ter que cruzar nada.
 */
router.get("/client-errors", requireGestor, async (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 50), 200);
  try {
    const rows = await db
      .select({
        id: clientErrorsTable.id,
        email: clientErrorsTable.email,
        nome: membersTable.name,
        role: usersTable.role,
        escopo: clientErrorsTable.escopo,
        rota: clientErrorsTable.rota,
        mensagem: clientErrorsTable.mensagem,
        pilha: clientErrorsTable.pilha,
        appVersion: clientErrorsTable.appVersion,
        criadoEm: clientErrorsTable.criadoEm,
      })
      .from(clientErrorsTable)
      .leftJoin(usersTable, eq(usersTable.id, clientErrorsTable.userId))
      // `members` casa por e-mail, nao por id -- mesmo join do access-log.
      .leftJoin(membersTable, sql`lower(${membersTable.email}) = lower(${usersTable.email})`)
      .orderBy(desc(clientErrorsTable.criadoEm))
      .limit(limit);

    return res.json(
      rows.map((r) => ({
        id: r.id,
        email: r.email,
        nome: r.nome ?? null,
        role: r.role ?? null,
        escopo: r.escopo,
        rota: r.rota,
        mensagem: r.mensagem,
        pilha: r.pilha,
        appVersion: r.appVersion,
        criadoEm: r.criadoEm.toISOString(),
      })),
    );
  } catch (e) {
    // Tabela ausente devolve lista vazia em vez de quebrar a tela de Acessos
    // inteira — mesma escolha das outras telas que dependem de SQL manual.
    if ((e as { code?: string })?.code === "42P01") return res.json([]);
    throw e;
  }
});

export default router;
