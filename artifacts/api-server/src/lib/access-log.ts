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
 * Desliga o registro nesta instância quando o esquema não está lá: tabela
 * ausente (`42P01`, migração 0022 não rodou) ou coluna ausente (`42703`,
 * `app_version` não rodou). Sem isso, toda chamada da API pagaria uma consulta
 * que já se sabe que vai falhar — latência somada em cima de cada tela.
 *
 * As duas condições existem porque o código sobe antes do SQL ser rodado à
 * mão no Supabase: a ordem não pode decidir se o sistema fica lento.
 */
const ERROS_DE_ESQUEMA = new Set(["42P01", "42703"]);
let desligado = false;

/**
 * A versão vem de um cabeçalho, ou seja: de fora. O valor legítimo é um commit
 * curto ou `"dev"`, então aceitamos só esse formato e descartamos o resto em
 * vez de guardar o que o cliente mandar. Isso é gravado e depois exibido ao
 * gestor — dado de fora que vira texto na tela se aceita com limite, não na
 * confiança de que vai vir bem formado.
 */
function versaoLimpa(v: string | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  return /^[A-Za-z0-9._-]{1,40}$/.test(s) ? s : null;
}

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
  appVersion?: string;
}): Promise<void> {
  const { userId, email, sessionId, userAgent, appVersion } = params;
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
        appVersion: versaoLimpa(appVersion),
      })
      .onConflictDoUpdate({
        target: accessLogTable.clerkSessionId,
        // A versão entra no mesmo UPDATE do lastSeenAt: é a mesma informação
        // ("esta sessão apareceu agora, rodando este código") e herda a trava
        // dos 5 minutos de graça. A pessoa pode recarregar e passar a rodar
        // código novo sem trocar de sessão do Clerk, então o valor precisa
        // acompanhar — não basta gravar na inserção.
        set: { lastSeenAt: sql`now()`, appVersion: versaoLimpa(appVersion) },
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
    const code = (err as { code?: string })?.code;
    if (code !== undefined && ERROS_DE_ESQUEMA.has(code)) desligado = true;
  }
}
