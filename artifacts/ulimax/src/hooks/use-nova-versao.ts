import { useEffect, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { escolherReferencia } from "@/lib/versao";

/**
 * Detecta que subiu uma versão nova do sistema enquanto a aba estava aberta.
 *
 * O problema que isto resolve NÃO é cache mal configurado. Os cabeçalhos já
 * estão certos: o `index.html` é revalidado a cada abertura e os arquivos de
 * `/assets` têm o hash do conteúdo no nome. O problema é outro: numa
 * ferramenta de trabalho, o profissional abre a aba de manhã e não recarrega
 * mais. A aba não faz pedido nenhum, então nenhum cabeçalho a alcança — ela
 * roda o código de ontem até alguém fechar o navegador. Por isso bug já
 * corrigido continua sendo relatado.
 *
 * A referência é a versão assada no bundle (`__APP_VERSION__`), que é a
 * identidade do código que ESTA aba carregou; qualquer valor diferente no
 * `version.json` é código novo no ar. Antes a referência era a primeira
 * leitura da rede, e isso tinha um furo calado: se a primeira leitura pegasse
 * uma versão mais nova que o bundle, a aba adotava como sua uma versão que não
 * estava rodando e nunca mais se achava velha. Fora da Vercel os dois valores
 * não têm o mesmo formato, e aí o comportamento antigo continua valendo —
 * `lib/versao.ts` decide e explica.
 */

const INTERVALO_MS = 5 * 60 * 1000;

async function lerVersao(): Promise<string | null> {
  try {
    // `no-store` mais o parâmetro de tempo: um é instrução ao navegador, o
    // outro garante que nenhum intermediário no caminho responda do próprio
    // bolso. Numa pergunta cuja única função é detectar mudança, resposta
    // guardada é resposta errada.
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { build?: unknown };
    return typeof j.build === "string" ? j.build : null;
  } catch {
    // Rede caída, 4G de obra, deploy em andamento: nada disso é motivo para
    // incomodar o usuário. Tenta de novo no próximo ciclo.
    return null;
  }
}

/**
 * Recarregar perde o que estiver digitado e não salvo — é por isso que não
 * recarregamos no instante em que detectamos. Numa troca de página a própria
 * pessoa está descartando aquela tela, então ali recarregamos sem perguntar.
 * Ao voltar o foco para a aba é diferente: ela pode ter saído no meio de um
 * preenchimento. Então ali a recarga só acontece se não houver nada escrito
 * na tela nem diálogo aberto.
 *
 * Na dúvida, responde `false` (não recarrega). Perder digitação alheia é um
 * dano pior do que continuar uma hora a mais numa versão antiga — e a troca de
 * página continua pegando o caso de quem está só navegando.
 */
/**
 * Guarda para qual versão esta aba já tentou recarregar sozinha.
 *
 * Existe porque recarregar nem sempre resolve: numa conexão ruim o navegador
 * pode servir a página do cache sem revalidar, a aba continua velha, o
 * `pendente` continua marcado e o próximo foco recarrega de novo — laço de
 * recarga, justamente para quem está com a pior conexão. Visto acontecendo no
 * harness (seis cargas em segundos) antes de subir.
 *
 * `sessionStorage` é o escopo certo: sobrevive à recarga e morre com a aba.
 * Uma tentativa por versão detectada; se não resolveu, fica só a faixa com o
 * botão. O botão nunca é limitado — ali a pessoa pediu.
 */
const CHAVE_TENTATIVA = "ulimax:recarga-versao";

function jaTentouRecarregarPara(versao: string): boolean {
  try {
    return sessionStorage.getItem(CHAVE_TENTATIVA) === versao;
  } catch {
    // Sem sessionStorage não há como saber se já tentamos, e recarga automática
    // sem memória é exatamente o laço que queremos evitar. Então não recarrega:
    // fica a faixa com o botão.
    return true;
  }
}

function marcarTentativa(versao: string): void {
  try {
    sessionStorage.setItem(CHAVE_TENTATIVA, versao);
  } catch {
    // Sem onde marcar, `jaTentouRecarregarPara` já devolve `true` e a recarga
    // automática nem é tentada.
  }
}

function nadaAPerderNaTela(): boolean {
  // Diálogo aberto é decisão em andamento: confirmação de exclusão, formulário
  // em modal. Recarregar ali apaga o que a pessoa estava decidindo.
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return false;
  if (document.querySelector('[contenteditable="true"]')) return false;

  const TIPOS_SEM_TEXTO = ["checkbox", "radio", "hidden", "submit", "button", "reset"];
  const campos = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "input, textarea",
  );
  for (const campo of campos) {
    if (campo instanceof HTMLInputElement && TIPOS_SEM_TEXTO.includes(campo.type)) continue;
    if (campo.value.trim() === "") continue;
    // Campo fora da vista (aba fechada, bloco recolhido) não é trabalho em
    // andamento, e um campo escondido preenchido bloquearia a recarga para
    // sempre, calado. Sem suporte a `checkVisibility`, trata como visível.
    const visivel = typeof campo.checkVisibility === "function" ? campo.checkVisibility() : true;
    if (visivel) return false;
  }
  return true;
}

export function useNovaVersao(): { temNovaVersao: boolean; atualizar: () => void } {
  const [temNovaVersao, setTem] = useState(false);
  const minha = useRef<string | null>(null);
  // Espelho em ref para o efeito de navegação poder consultar o estado sem
  // depender dele: se ele dependesse, recarregaria no instante da detecção,
  // derrubando um formulário pela metade — e a faixa nunca seria vista.
  const pendente = useRef(false);
  // Última versão lida com sucesso: é o alvo da recarga, e é por ela que a
  // tentativa é registrada.
  const servida = useRef<string | null>(null);
  // A tentativa limitada vive no efeito de montagem (junto do `conferir`), e o
  // efeito de navegação precisa chamá-la sem depender dela.
  const tentar = useRef<() => void>(() => {});
  const [location] = useLocation();
  // `useLocation` devolve só o caminho. Sem a query string, trocar de aba
  // dentro de `/tasks` (`?tab=quadro` → `?tab=linha`) ou mexer num filtro não
  // contava como navegação, e quem passa a manhã na mesma tela nunca
  // disparava a recarga — ficava olhando a faixa.
  const search = useSearch();

  useEffect(() => {
    let vivo = true;

    async function conferir() {
      const v = await lerVersao();
      if (!vivo || v === null) return;
      if (minha.current === null) {
        // Em produção a referência é a versão assada no bundle — o código que
        // esta aba de fato carregou. Fora dela, a primeira leitura, como
        // antes. `escolherReferencia` explica por quê.
        const { referencia, veioDoBundle } = escolherReferencia(__APP_VERSION__, v);
        minha.current = referencia;
        // Referência tirada da própria leitura: não há o que comparar ainda.
        // Tirada do bundle: a comparação abaixo já vale nesta primeira volta.
        if (!veioDoBundle) return;
      }
      if (v !== minha.current) {
        servida.current = v;
        pendente.current = true;
        setTem(true);
      }
    }

    // Uma tentativa automática por versão detectada. Depois dela, só a faixa.
    function tentarRecarregar() {
      const alvo = servida.current;
      if (alvo === null || jaTentouRecarregarPara(alvo)) return;
      marcarTentativa(alvo);
      window.location.reload();
    }
    tentar.current = tentarRecarregar;

    conferir();
    const timer = setInterval(conferir, INTERVALO_MS);

    // Voltar para a aba é o melhor momento para conferir: é quando a pessoa
    // vai agir, e é quando ela já espera que a tela esteja atualizada. É
    // também o momento que mais aparece no dia de quem usa isto como
    // ferramenta de trabalho — sai para o WhatsApp, para o e-mail, para um PDF
    // e volta. A troca de página sozinha não alcança quem fica numa tela só.
    function aoVoltar() {
      if (document.visibilityState !== "visible") return;
      void conferir().then(() => {
        if (pendente.current && nadaAPerderNaTela()) tentarRecarregar();
      });
    }
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);

    return () => {
      vivo = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
    };
  }, []);

  // Trocar de página é a hora segura de recarregar: a pessoa está saindo de
  // onde estava, então não há formulário pela metade para perder. Isso pega
  // quem nunca repara no aviso — que é justamente quem segue relatando bug
  // antigo. Quem fica parado na mesma tela continua tendo o botão.
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    if (pendente.current) tentar.current();
  }, [location, search]);

  return { temNovaVersao, atualizar: () => window.location.reload() };
}
