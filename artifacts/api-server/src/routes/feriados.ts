import { Router } from "express";
import { db, feriadosTable } from "@workspace/db";
import { asc } from "drizzle-orm";

const router = Router();

/**
 * O calendário de dias parados, como o navegador precisa dele.
 *
 * Existe para acabar com duas fontes de verdade. A tela de Calendário tinha a
 * própria lista de feriados escrita no código do navegador, e ela divergia do
 * calendário que calcula o prazo: pintava Corpus Christi, que o banco não
 * tinha, e não pintava o recesso coletivo, o 9/7 nem o 8/3, que o banco tem e
 * que o prazo desconta. Duas listas para "dia em que a fábrica não trabalha"
 * divergem de novo a cada mudança — e aí a tela diz uma coisa e o prazo outra.
 *
 * Devolve as LINHAS, não os dias expandidos: o recesso é um período só, e o
 * navegador precisa do nome ("Recesso coletivo") para cada dia dele. Expandir
 * aqui mandaria dezenas de entradas repetidas pelo fio.
 *
 * Qualquer pessoa autenticada pode ler. Não é dado sensível — é o calendário
 * da fábrica — e todo mundo que olha uma data precisa dele.
 */
router.get("/feriados", async (_req, res) => {
  try {
    const linhas = await db
      .select({
        inicio: feriadosTable.inicio,
        fim: feriadosTable.fim,
        descricao: feriadosTable.descricao,
        tipo: feriadosTable.tipo,
      })
      .from(feriadosTable)
      .orderBy(asc(feriadosTable.inicio));

    return res.json(
      linhas.map((l) => ({
        inicio: String(l.inicio),
        fim: String(l.fim),
        descricao: l.descricao,
        tipo: l.tipo,
      })),
    );
  } catch {
    // Tabela ausente ou banco fora: devolve vazio em vez de quebrar a tela do
    // Calendário inteira. Mesma escolha do servidor ao calcular prazo — sem
    // calendário o sistema segue funcionando, só não pinta feriado.
    return res.json([]);
  }
});

export default router;
