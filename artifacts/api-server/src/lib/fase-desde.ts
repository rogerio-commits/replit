import { db, projectPhaseHistoryTable } from "@workspace/db";
import { inArray, sql } from "drizzle-orm";

/**
 * Desde quando cada projeto está na fase em que está.
 *
 * O histórico de fases (`project_phase_history`) existe desde o começo e só
 * era usado para listar "mudou de X para Y em tal dia". O número que importa
 * nunca era calculado: **há quanto tempo isto não anda**.
 *
 * É a ideia do "card aging" do Trello, e aqui ela ataca a dor real — projeto
 * parado 60 dias esperando o arquiteto aparecia na mesma posição de um parado
 * há 2 dias.
 *
 * A última transição registrada é, por definição, o início da fase atual. Se o
 * projeto nunca mudou de fase (criado e parado ali), vale a data de criação —
 * que é exatamente o caso do projeto vendido que nunca saiu de "A Iniciar".
 */
export async function carregarFaseDesde(
  projetos: { id: number; createdAt: Date }[],
): Promise<Map<number, string>> {
  const mapa = new Map<number, string>();
  if (projetos.length === 0) return mapa;

  // Nasce com a data de criação para todos; o histórico sobrescreve quem tem.
  for (const p of projetos) mapa.set(p.id, p.createdAt.toISOString());

  try {
    const linhas = await db
      .select({
        projectId: projectPhaseHistoryTable.projectId,
        ultima: sql<string>`max(${projectPhaseHistoryTable.changedAt})`,
      })
      .from(projectPhaseHistoryTable)
      .where(inArray(projectPhaseHistoryTable.projectId, projetos.map((p) => p.id)))
      .groupBy(projectPhaseHistoryTable.projectId);

    for (const l of linhas) {
      if (!l.ultima) continue;
      const d = new Date(l.ultima);
      if (!Number.isNaN(d.getTime())) mapa.set(l.projectId, d.toISOString());
    }
  } catch {
    // Sem histórico legível, a data de criação já está no mapa. Número
    // aproximado é melhor que tela quebrada.
  }

  return mapa;
}

/** Versão de um projeto só, para as rotas de detalhe. */
export async function faseDesdeDe(p: { id: number; createdAt: Date }): Promise<string> {
  const mapa = await carregarFaseDesde([p]);
  return mapa.get(p.id) ?? p.createdAt.toISOString();
}
