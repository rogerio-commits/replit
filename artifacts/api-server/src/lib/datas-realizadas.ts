/**
 * Guarda contra o defeito de origem: data de PRAZO gravada num campo de
 * REALIZADO.
 *
 * O formulário rápido de projeto pedia "Prazo de Entrega" e gravava em
 * `final_date`, que significa "o projeto foi concluído em". O estrago não é
 * cosmético: o farol lê `end_date`, então o projeto nascia sem prazo visível,
 * e a regra "Concluir o desenho" da Fila exige `end_date` presente E
 * `final_date` ausente — ou seja, o projeto ficava invisível para a cobrança
 * nas duas pontas ao mesmo tempo.
 *
 * O formulário foi corrigido, mas sobraram portas: a importação de CSV aceita
 * uma coluna "Data Final" (numa planilha de planejamento isso é prazo), o
 * formulário completo tem um campo "Data Final", e a API aceita PATCH de
 * qualquer origem. Corrigir só a tela deixaria o banco sujar de novo.
 *
 * A regra é uma só e cabe no servidor, onde as três portas passam: **um campo
 * de realizado não aceita data futura**. Nada conclui amanhã. É o único teste
 * que separa prazo de realizado sem precisar adivinhar a intenção de quem
 * digitou — e é exatamente o sinal que usamos para achar as linhas erradas na
 * limpeza do banco.
 */

/**
 * Os campos que registram o que JÁ aconteceu, com o nome que o gestor vê na
 * tela. Datas de início e de previsão ficam de fora de propósito: instalação
 * e medição são legitimamente agendadas para o futuro.
 */
export const CAMPOS_REALIZADOS: Record<string, string> = {
  finalDate: "Projeto concluído",
  producaoFinalDate: "Produção concluída",
  implantacaoFinalDate: "Implantação concluída",
  entregaFinalDate: "Entrega em obra",
};

/** Aceita "2027-04-15" e "2027-04-15T00:00:00Z"; devolve só a data. */
function soData(v: unknown): string | null {
  if (typeof v !== "string" || v.length < 10) return null;
  const d = v.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

/**
 * Devolve a mensagem de erro, ou null quando está tudo certo.
 *
 * Compara como texto: datas ISO ordenam corretamente como string, e assim um
 * valor malformado nunca derruba a rota — ele simplesmente não casa com o
 * formato e é ignorado aqui (a validação de formato é do zod).
 *
 * `hoje` entra por parâmetro em vez de ser lido do relógio para a função ser
 * testável e para o fuso ser decidido por quem chama (a instância roda em UTC;
 * o que vale é a data em São Paulo).
 */
export function dataRealizadaNoFuturo(
  body: Record<string, unknown>,
  hoje: string,
): string | null {
  for (const [campo, rotulo] of Object.entries(CAMPOS_REALIZADOS)) {
    const d = soData(body[campo]);
    if (d !== null && d > hoje) {
      return `"${rotulo}" não pode ser uma data futura (${d}). Esse campo registra o que já aconteceu. Se a intenção era um prazo, use o prazo contratado em dias úteis ou a data de previsão da fase.`;
    }
  }
  return null;
}
