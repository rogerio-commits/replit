import { RefreshCw } from "lucide-react";
import { useNovaVersao } from "@/hooks/use-nova-versao";
import { Button } from "@/components/ui/button";

/**
 * A faixa que aparece quando subiu versão nova com a aba aberta.
 *
 * Não é dispensável de propósito. Um aviso que se fecha é um aviso que a
 * pessoa fecha sem ler e volta a usar o código velho — que é exatamente o
 * problema que estamos resolvendo. Ela some sozinha quando a página recarrega,
 * e some na primeira troca de página (o gancho recarrega ali).
 *
 * Fica no rodapé, não no topo: no topo empurraria o conteúdo da tela para
 * baixo e deslocaria o que a pessoa está lendo no momento em que ela menos
 * espera.
 */
export function AvisoNovaVersao() {
  const { temNovaVersao, atualizar } = useNovaVersao();
  if (!temNovaVersao) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 flex items-center gap-3 rounded-lg border-2 border-sky-400 bg-sky-50 px-4 py-2.5 shadow-lg dark:border-sky-700 dark:bg-sky-950"
    >
      <RefreshCw className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
      <div className="text-sm leading-tight">
        <p className="font-semibold">Versão nova do sistema no ar</p>
        {/* O texto anterior ("Esta aba ainda roda a versão anterior") descrevia
            o estado sem dar motivo para agir, e foi ignorado por uma manhã
            inteira num caso real. Agora diz a consequência de não clicar e que
            clicar não custa nada — que são as duas perguntas de quem vê. */}
        <p className="text-xs text-muted-foreground">
          Esta aba roda a anterior: bugs já corrigidos podem reaparecer.
          Atualizar não perde nada.
        </p>
      </div>
      <Button size="sm" onClick={atualizar} className="shrink-0">
        Atualizar
      </Button>
    </div>
  );
}
