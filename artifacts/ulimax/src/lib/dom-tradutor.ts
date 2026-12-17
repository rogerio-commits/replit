import { relatarErro } from "./relatar-erro";

/**
 * Faz o app sobreviver a quem mexe no DOM por fora — tradutor do navegador,
 * extensão, leitor de tela que reescreve conteúdo.
 *
 * ## O problema
 *
 * O Google Tradutor (e qualquer coisa parecida) embrulha cada nó de texto num
 * `<font>`. Isso TROCA O PAI de nós que o React controla. No próximo render em
 * que o React tenta remover um desses nós, o pai já não é o que ele registrou,
 * e o navegador lança:
 *
 *   NotFoundError: Failed to execute 'removeChild' on 'Node':
 *   The node to be removed is not a child of this node.
 *
 * Isso não quebra um componente: **mata a raiz do React**. A tela congela no
 * estado em que estava, clicar no menu não faz nada, e só recarregar resolve.
 *
 * ## Por que não basta desligar a tradução
 *
 * `lang="pt-BR"` tira o gatilho para quem usa o navegador em português, e é
 * correto por si só — a interface É em português. Mas isso não cobre:
 *
 * - quem já marcou "sempre traduzir este site" antes da correção;
 * - quem **precisa** da tradução: alguém que não lê português, um fornecedor,
 *   um instalador estrangeiro. Proibir tradução (`translate="no"`) resolveria
 *   o nosso problema tirando acessibilidade da pessoa, o que é trocar um bug
 *   nosso por uma barreira dela;
 * - extensões que reescrevem a página por outros motivos.
 *
 * Avisar cada profissional para desabilitar uma configuração do navegador não
 * é correção: é combinado, e combinado não sobrevive a gente nova entrando.
 *
 * ## O que isto faz
 *
 * Torna `removeChild` e `insertBefore` tolerantes a nó com pai trocado, em vez
 * de deixarem o erro subir e matar a árvore. Dois caminhos:
 *
 * 1. Se o pai real do nó é um embrulho que está dentro de `this` (o caso do
 *    `<font>` do Tradutor), remove o EMBRULHO — que é quem de fato ocupa o
 *    lugar. Assim a tela não fica com texto fantasma.
 * 2. Se não dá para localizar, não faz nada e devolve o nó. O React segue
 *    achando que removeu; sobra no máximo um pedaço de texto velho na tela,
 *    o que é incomparavelmente melhor que a aplicação morta.
 *
 * ## E não engole em silêncio
 *
 * Toda vez que a rede de segurança atua, isso vira registro no servidor, com
 * escopo `global`. O ponto não é esconder o problema — é não deixar que ele
 * derrube o sistema, continuando visível para quem investiga. Remendo que
 * apaga o próprio rastro é como se perde o controle do que está acontecendo.
 * O teto e a janela do `relatarErro` já impedem que isso vire enxurrada.
 *
 * Chamado uma vez, no `main.tsx`, ANTES do React montar.
 */
export function protegerContraTradutor(): void {
  if (typeof Node !== "function" || !Node.prototype) return;

  const removeChildOriginal = Node.prototype.removeChild;
  const insertBeforeOriginal = Node.prototype.insertBefore;

  /** O nó foi embrulhado por algo que está dentro deste pai? */
  function embrulhoDentroDe(no: Node, pai: Node): Node | null {
    const paiReal = no.parentNode;
    if (paiReal && paiReal !== pai && paiReal.parentNode === pai) return paiReal;
    return null;
  }

  function avisar(operacao: string) {
    relatarErro({
      escopo: "global",
      rota: window.location.pathname,
      mensagem:
        `DOM alterado por fora (tradutor ou extensão): ${operacao} com pai trocado. ` +
        `A rede de segurança evitou a queda da aplicação.`,
      pilha: null,
    });
  }

  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) {
      const embrulho = embrulhoDentroDe(child, this);
      avisar("removeChild");
      if (embrulho) {
        removeChildOriginal.call(this, embrulho);
        return child;
      }
      return child;
    }
    return removeChildOriginal.call(this, child) as T;
  };

  Node.prototype.insertBefore = function <T extends Node>(
    this: Node,
    novo: T,
    referencia: Node | null,
  ): T {
    if (referencia && referencia.parentNode !== this) {
      const embrulho = embrulhoDentroDe(referencia, this);
      avisar("insertBefore");
      // Sem referência válida, anexa no fim: a ordem pode sair trocada, e
      // ordem trocada é um defeito visual; exceção aqui é a tela morta.
      if (embrulho) return insertBeforeOriginal.call(this, novo, embrulho) as T;
      return insertBeforeOriginal.call(this, novo, null) as T;
    }
    return insertBeforeOriginal.call(this, novo, referencia) as T;
  };
}
