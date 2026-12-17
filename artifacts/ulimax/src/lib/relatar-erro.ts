/**
 * O único caminho por onde erro de navegador vira registro no servidor.
 *
 * Arquivo sem import nenhum de propósito, por dois motivos. Um: ele é chamado
 * pelo `ErroBoundary`, que é a última tela antes do branco e não pode depender
 * de nada que possa ter sido a causa do erro. Dois: a parte com regra — o
 * filtro — pode ser exercitada direto no node, sem navegador.
 *
 * Por que existe filtro: erro de navegador vem em rajada. Um laço de render,
 * um `ResizeObserver` em loop ou um handler que quebra a cada movimento do
 * mouse disparam centenas de vezes por minuto. Sem teto, o primeiro erro de
 * verdade enche a tabela e o custo do banco com a mesma linha repetida — e aí
 * o registro que existe para explicar o problema vira um segundo problema.
 */

export type DadosDoErro = {
  escopo: "pagina" | "aplicacao" | "global" | "promessa";
  rota: string | null;
  mensagem: string;
  pilha: string | null;
};

/**
 * Transforma em texto o que foi lançado.
 *
 * `throw` aceita qualquer coisa: string, objeto, `undefined`. Ler `.name` e
 * `.message` direto produziria a mensagem "undefined: undefined", que é pior
 * que nenhuma — ela ocupa a linha, parece registro e não diz nada.
 */
export function textoDoErro(valor: unknown): string {
  if (valor instanceof Error) {
    const nome = valor.name || "Error";
    const msg = valor.message || "(sem mensagem)";
    return `${nome}: ${msg}`;
  }
  if (typeof valor === "string") return valor || "(string vazia)";
  if (valor === null) return "null lançado";
  if (valor === undefined) return "undefined lançado";
  try {
    return `${typeof valor} lançado: ${JSON.stringify(valor)}`;
  } catch {
    return `${typeof valor} lançado (não serializável)`;
  }
}

/**
 * Ruído conhecido de navegador, que não é erro do sistema:
 *
 * - `ResizeObserver loop` — o navegador avisando que uma medição gerou outra.
 *   Chrome dispara aos montes e não quebra nada.
 * - `Script error.` — erro de script de outra origem (extensão do usuário,
 *   geralmente). O navegador esconde a mensagem por segurança, então não há
 *   nada para investigar: registrar só gasta linha.
 */
const RUIDO = [/resizeobserver loop/i, /^script error\.?$/i];

export function ehRuido(mensagem: string): boolean {
  return RUIDO.some((r) => r.test(mensagem.trim()));
}

export type Filtro = {
  /** `true` quando este erro deve virar registro agora. */
  permite: (mensagem: string, rota: string | null, agora: number) => boolean;
  /** Quantos foram permitidos até agora, para teste e diagnóstico. */
  enviados: () => number;
};

/**
 * Dois tetos, porque eles respondem a perguntas diferentes.
 *
 * `janelaMs` corta a REPETIÇÃO: o mesmo erro, na mesma rota, dentro da janela,
 * é o mesmo fato — a segunda linha não acrescenta nada à investigação.
 *
 * `teto` corta a VARIEDADE: uma tela que quebra em cascata produz erros
 * diferentes a cada render, e aí a chave muda toda vez e a janela não segura.
 * O teto é por carga de página, então recarregar zera: um novo dia de trabalho
 * volta a ser observável.
 */
export function criarFiltro(opcoes?: { janelaMs?: number; teto?: number }): Filtro {
  const janelaMs = opcoes?.janelaMs ?? 5 * 60 * 1000;
  const teto = opcoes?.teto ?? 10;
  const vistos = new Map<string, number>();
  let n = 0;

  return {
    permite(mensagem, rota, agora) {
      if (ehRuido(mensagem)) return false;
      if (n >= teto) return false;

      const chave = `${rota ?? ""}|${mensagem}`;
      const anterior = vistos.get(chave);
      if (anterior !== undefined && agora - anterior < janelaMs) return false;

      // O mapa só cresce com erros DISTINTOS, e o teto já limita isso — então
      // não há como virar vazamento. Mesmo assim, limpa o que expirou.
      if (vistos.size > 50) {
        for (const [k, quando] of vistos) {
          if (agora - quando >= janelaMs) vistos.delete(k);
        }
      }
      vistos.set(chave, agora);
      n++;
      return true;
    },
    enviados: () => n,
  };
}

const filtro = criarFiltro();

/**
 * Manda o erro para o servidor. Melhor-esforço, falha em silêncio: quem chama
 * isto já está com um problema, e avisar que o aviso falhou não ajuda ninguém.
 */
export function relatarErro(dados: DadosDoErro): void {
  try {
    if (!filtro.permite(dados.mensagem, dados.rota, Date.now())) return;

    const enviar = (token: string | null) => {
      const headers: Record<string, string> = {
        "content-type": "application/json",
        "x-app-version": __APP_VERSION__,
      };
      // O app autentica por Bearer. O cookie de sessão sozinho pode bastar,
      // mas "pode" não serve: aviso perdido em silêncio é pior que aviso
      // nenhum, porque passa a impressão de que existe monitoramento.
      if (token) headers.authorization = `Bearer ${token}`;
      void fetch("/api/client-errors", {
        method: "POST",
        headers,
        credentials: "include",
        // Sobrevive à navegação: se a pessoa sair da tela no susto, o pedido
        // não é cancelado no meio.
        keepalive: true,
        body: JSON.stringify(dados),
      }).catch(() => {});
    };

    const getToken = window.__ulimaxToken;
    if (getToken) {
      // Se pegar o token falhar, manda assim mesmo: melhor um aviso sem dono
      // do que nenhum.
      getToken().then(enviar, () => enviar(null));
    } else {
      enviar(null);
    }
  } catch {
    /* nada a fazer */
  }
}

/**
 * Captura o que o React NÃO entrega ao boundary.
 *
 * `componentDidCatch` só pega erro da fase de renderização. Erro dentro de um
 * `onClick`, promessa rejeitada sem `catch` e falha de `import()` fora do
 * render passam direto — e o sintoma deles é o pior de investigar, porque a
 * tela não quebra: ela simplesmente não faz nada. "Clico e não acontece" é
 * exatamente isso, e sem estes dois ouvintes não há registro nenhum.
 *
 * Chamado uma vez, no `main.tsx`.
 */
export function instalarCapturaGlobal(): void {
  window.addEventListener("error", (ev) => {
    // `ev.error` é o objeto quando existe; em erro de outra origem vem nulo e
    // só resta a mensagem, que o filtro trata como ruído.
    const mensagem = ev.error ? textoDoErro(ev.error) : (ev.message ?? "erro sem mensagem");
    const onde = ev.filename ? `${ev.filename}:${ev.lineno}:${ev.colno}` : null;
    relatarErro({
      escopo: "global",
      rota: window.location.pathname,
      mensagem,
      pilha: ev.error instanceof Error ? (ev.error.stack ?? onde) : onde,
    });
  });

  window.addEventListener("unhandledrejection", (ev) => {
    const motivo = (ev as PromiseRejectionEvent).reason;
    relatarErro({
      escopo: "promessa",
      rota: window.location.pathname,
      mensagem: textoDoErro(motivo),
      pilha: motivo instanceof Error ? (motivo.stack ?? null) : null,
    });
  });
}
