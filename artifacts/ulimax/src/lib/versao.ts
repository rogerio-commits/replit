/**
 * Decide qual valor serve de referência para "esta aba está rodando código
 * velho?".
 *
 * Arquivo sem import nenhum de propósito: é a única parte da detecção que tem
 * regra de decisão, e assim ela pode ser exercitada direto no node, sem
 * navegador. O resto do gancho é efeito e rede.
 */

/**
 * Commit curto como a Vercel entrega: `VERCEL_GIT_COMMIT_SHA.slice(0, 7)`.
 * Tanto o `__APP_VERSION__` (vite.config.ts) quanto o `version.json`
 * (scripts/build-vercel.mjs) saem daí em produção, então lá os dois são
 * comparáveis entre si.
 */
const COMMIT_CURTO = /^[0-9a-f]{7}$/;

/**
 * Fora da Vercel os dois valores NÃO são comparáveis: o `version.json` cai
 * para `Date.now()` e o bundle cai para o HEAD curto. Comparar formatos
 * diferentes daria divergência permanente — e, como a troca de página
 * recarrega quando há versão nova pendente, viraria laço de recarga a cada
 * navegação. Por isso a exigência é que AMBOS tenham cara de commit; na
 * dúvida, cai para o comportamento antigo (a primeira leitura é a referência),
 * que no pior caso só detecta deploy que acontecer com a aba aberta.
 */
export function escolherReferencia(
  versaoAssada: string,
  versaoLida: string,
): { referencia: string; veioDoBundle: boolean } {
  if (COMMIT_CURTO.test(versaoAssada) && COMMIT_CURTO.test(versaoLida)) {
    // A versão assada no bundle é a identidade do código que ESTA aba
    // carregou. Usá-la como referência fecha o único jeito de a detecção
    // falhar calada e para sempre: se a referência vier da rede e a primeira
    // leitura pegar uma versão mais nova que o bundle (deploy acontecendo no
    // instante em que a aba subiu, ou primeira leitura só depois de um deploy
    // posterior), a aba adota como sua uma versão que ela não está rodando e
    // nunca mais acha que está velha. Também faz a detecção valer já na
    // primeira leitura, em vez de precisar de um deploy futuro: quem deixou a
    // aba aberta desde ontem é avisado ao abrir, que é o caso real.
    return { referencia: versaoAssada, veioDoBundle: true };
  }
  return { referencia: versaoLida, veioDoBundle: false };
}
