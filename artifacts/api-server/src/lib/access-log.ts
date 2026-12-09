import { db, accessLogTable } from "@workspace/db";
import { sql } from "drizzle-orm";

/**
 * Grava o acesso da pessoa ao sistema, uma linha por sessão do Clerk.
 *
 * Isso roda no caminho de TODA chamada autenticada, então tem duas travas para
 * não virar um banco de dados de requisições nem custar latência:
 *
 * 1. Cache na instância (`ultimoToque`): se esta mesma instância já gravou esta
 *    sessão nos últimos 5 minutos, não vai ao banco. Em serverless a instância
 *    é reaproveitada por um tempo, então isso corta a maioria das gravações.
 * 2. Trava no próprio UPDATE: mesmo chegando ao banco, só atualiza se o último
 *    registro tem mais de 5 minutos. Protege contra várias instâncias ativas.
 *
 * Falha aqui nunca derruba a requisição — o log é observação, não regra.
 */

const JANELA_MS = 5 * 60 * 1000;
const ultimoToque = new Map<string, number>();

/** Impede que a instância acumule sessões antigas indefinidamente. */
function limparCache(agora: number) {
  if (ultimoToque.size < 500) return;
  for (const [sessao, quando] of ultimoToque) {
    if (agora - quando > JANELA_MS) ultimoToque.delete(sessao);
  }
}

export async function registrarAcesso(params: {
  userId: number;
  email: string;
  sessionId: string;
  userAgent?: string;
}): Promise<void> {
  const { userId, email, sessionId, userAgent } = params;
  if (!sessionId) return;

  const agora = Date.now();
  const anterior = ultimoToque.get(sessionId);
  if (anterior !== undefined && agora - anterior < JANELA_MS) return;

  ultimoToque.set(sessionId, agora);
  limparCache(agora);

  try {
    await db
      .insert(accessLogTable)
      .values({
        userId,
        email,
        clerkSessionId: sessionId,
        // Guardamos só o começo: o suficiente para distinguir celular de
        // computador, sem virar um arquivo de impressão digital do aparelho.
        userAgent: userAgent ? userAgent.slice(0, 200) : null,
      })
      .onConflictDoUpdate({
        target: accessLogTable.clerkSessionId,
        set: { lastSeenAt: sql`now()` },
        setWhere: sql`${accessLogTable.lastSeenAt} < now() - interval '5 minutes'`,
      });
  } catch {
    // Banco indisponível, tabela ainda não criada, corrida entre instâncias:
    // nada disso justifica negar acesso a quem está autenticado. Soltamos a
    // marca do cache para a próxima requisição tentar de novo.
    ultimoToque.delete(sessionId);
  }
}
