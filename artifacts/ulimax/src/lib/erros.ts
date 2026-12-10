/**
 * A mensagem que o servidor mandou — quando mandou alguma.
 *
 * Dois formatos convivem no código: o `ApiError` do nosso cliente gerado, que
 * guarda o corpo da resposta em `.data`, e o formato do axios (`.response.data`)
 * que sobrou de chamadas escritas antes da migração. Ler os dois aqui evita o
 * pior dos mundos — a tela mostrar "tente novamente" justamente quando o
 * servidor explicou em detalhe o que aconteceu.
 */
export function mensagemDoErro(err: unknown, padrao: string): string {
  const e = err as {
    data?: { error?: unknown };
    response?: { data?: { error?: unknown } };
  };

  const bruta = e?.data?.error ?? e?.response?.data?.error;
  return typeof bruta === "string" && bruta.trim() !== "" ? bruta : padrao;
}
