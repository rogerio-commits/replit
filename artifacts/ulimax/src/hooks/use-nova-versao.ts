import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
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

export function useNovaVersao(): { temNovaVersao: boolean; atualizar: () => void } {
  const [temNovaVersao, setTem] = useState(false);
  const minha = useRef<string | null>(null);
  // Espelho em ref para o efeito de navegação poder consultar o estado sem
  // depender dele: se ele dependesse, recarregaria no instante da detecção,
  // derrubando um formulário pela metade — e a faixa nunca seria vista.
  const pendente = useRef(false);
  const [location] = useLocation();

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
        pendente.current = true;
        setTem(true);
      }
    }

    conferir();
    const timer = setInterval(conferir, INTERVALO_MS);

    // Voltar para a aba é o melhor momento para conferir: é quando a pessoa
    // vai agir, e é quando ela já espera que a tela esteja atualizada.
    function aoVoltar() {
      if (document.visibilityState === "visible") conferir();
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
    if (pendente.current) window.location.reload();
  }, [location]);

  return { temNovaVersao, atualizar: () => window.location.reload() };
}
