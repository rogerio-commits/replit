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

/**
 * Desliga o registro nesta instância quando a tabela não existe (a migração
 * 0022 não rodou). Sem isso, toda chamada da API pagaria uma consulta que já
 * se sabe que vai falhar — latência somada em cima de cada tela que abre.
 */
let desligado = false;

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
  if (!sessionId || desligado) return;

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
  } catch (err: unknown) {
    // Banco indisponível, corrida entre instâncias, tabela ausente: nada disso
    // justifica negar acesso a quem está autenticado.
    //
    // A marca do cache FICA de propósito. Tirá-la faria a próxima requisição
    // tentar de novo, e num erro que se repete isso vira uma consulta perdida
    // em cada chamada da API — o sistema inteiro fica lento. Perder um toque
    // do log custa menos do que atrasar todas as telas.
    if ((err as { code?: string })?.code === "42P01") desligado = true;
  }
}
