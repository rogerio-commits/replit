import { Component, type ReactNode } from "react";

/**
 * Rede de segurança contra erro de render, usada em dois níveis.
 *
 * `escopo="pagina"` embrulha a área de conteúdo: o menu continua de pé e a
 * pessoa sai clicando em outra página. `escopo="aplicacao"` embrulha tudo,
 * inclusive o `Layout` e o provedor de autenticação — ali não há menu nem
 * rota para onde ir, então a única saída honesta é recarregar.
 *
 * Este arquivo **não importa nada além do React de propósito**. É a última
 * tela antes do branco: se ela dependesse dos nossos componentes de UI, de
 * contexto de tema, de roteador ou de autenticação, um erro vindo justamente
 * de um deles derrubaria também a tela que existe para avisar do erro. As
 * classes do Tailwind podem ficar porque o CSS é um arquivo separado — ele
 * continua carregado mesmo quando o JavaScript quebra.
 *
 * Não há recarga automática. Um erro determinístico na raiz entraria em laço
 * de recarga, e laço de recarga é pior que tela de erro: a pessoa não
 * consegue nem ler o que houve para contar.
 */

type Props = {
  children: ReactNode;
  escopo: "pagina" | "aplicacao";
  /**
   * Rota atual. Só no escopo de página: trocar de rota é a pessoa dizendo que
   * quer outra coisa, e é o sinal para limpar o erro e tentar de novo. Sem
   * isso o boundary trava a área de conteúdo até alguém recarregar na mão —
   * que foi exatamente o defeito relatado como "preciso dar enter para a
   * página carregar".
   */
  rota?: string;
};

type State = { erro: Error | null; copia: "ok" | "falha" | null };

export class ErroBoundary extends Component<Props, State> {
  state: State = { erro: null, copia: null };

  static getDerivedStateFromError(erro: Error): Partial<State> {
    return { erro };
  }

  componentDidCatch(erro: Error, info: { componentStack?: string | null }) {
    // Console, para quem abrir o inspetor achar de primeira.
    console.error(`[ulimax] erro (${this.props.escopo}):`, erro, info.componentStack);
    // E o servidor, porque o console da pessoa é o mesmo que lugar nenhum.
    // Um instalador em obra não copia, não cola e não manda: ele recarrega e
    // segue o dia, e o relato chega dias depois como "o sistema trava".
    this.avisarServidor(erro, info.componentStack ?? null);
  }

  /**
   * `fetch` cru de propósito, não o cliente gerado da API.
   *
   * Esta é a última tela antes do branco: ela não importa nada além do React
   * justamente para não cair junto com o que a fez aparecer. Usar aqui a mesma
   * camada de dados que pode ter sido a causa do erro seria pedir para o aviso
   * morrer exatamente nos casos em que ele mais importa.
   *
   * Falha em silêncio: avisar que falhou o aviso não ajuda ninguém, e a pessoa
   * já está olhando uma tela quebrada.
   */
  private avisarServidor(erro: Error, pilha: string | null) {
    const corpo = JSON.stringify({
      escopo: this.props.escopo,
      rota: this.props.rota ?? null,
      mensagem: `${erro.name}: ${erro.message}`,
      pilha,
    });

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
        body: corpo,
      }).catch(() => {});
    };

    try {
      const getToken = window.__ulimaxToken;
      if (getToken) {
        // Se pegar o token falhar, manda assim mesmo: melhor um aviso sem
        // dono do que nenhum.
        getToken().then(enviar, () => enviar(null));
      } else {
        enviar(null);
      }
    } catch {
      /* nada a fazer: o aviso é melhor-esforço */
    }
  }

  componentDidUpdate(anterior: Props) {
    if (
      this.props.rota !== undefined &&
      anterior.rota !== this.props.rota &&
      this.state.erro !== null
    ) {
      this.setState({ erro: null, copia: null });
    }
  }

  private detalhes(): string {
    const e = this.state.erro;
    return [
      `Versão: ${__APP_VERSION__}`,
      `Onde: ${this.props.rota ?? (this.props.escopo === "aplicacao" ? "aplicação" : "página")}`,
      `Quando: ${new Date().toLocaleString("pt-BR")}`,
      `Erro: ${e?.name ?? "Error"}: ${e?.message ?? "sem mensagem"}`,
    ].join("\n");
  }

  /**
   * A área de transferência pode ser negada: navegador sem permissão, página
   * sem foco, WebView embutida. O caminho de falha precisa **dizer** que
   * falhou — botão que não faz nada ao ser clicado é a mesma armadilha que o
   * botão cinza sem explicação, e aqui ela cairia justo em cima de alguém que
   * já está travado por um erro.
   */
  private copiar = () => {
    const texto = this.detalhes();
    if (!navigator.clipboard) {
      this.setState({ copia: "falha" });
      return;
    }
    void navigator.clipboard.writeText(texto).then(
      () => this.setState({ copia: "ok" }),
      () => this.setState({ copia: "falha" }),
    );
  };

  render() {
    if (!this.state.erro) return this.props.children;

    const daAplicacao = this.props.escopo === "aplicacao";

    return (
      <div
        className={
          daAplicacao
            ? "min-h-[100dvh] bg-background text-foreground flex flex-col items-center justify-center text-center px-6 gap-3"
            : "flex flex-col items-center justify-center min-h-[50vh] text-center px-6 gap-3"
        }
      >
        <p className="text-foreground font-medium">
          {daAplicacao
            ? "O sistema não conseguiu carregar."
            : "Não foi possível abrir esta página."}
        </p>
        <p className="text-sm text-muted-foreground max-w-md">
          {daAplicacao
            ? "Pode ser a conexão caindo no meio do carregamento, ou uma falha no sistema. Recarregar costuma resolver."
            : "Pode ser a conexão caindo no meio do carregamento, ou uma falha no sistema. Clicar em outra página no menu já tenta de novo."}
        </p>
        {/* A mensagem técnica fica à vista, não escondida: é ela que
            transforma "está dando erro" em algo investigável. */}
        <pre className="text-[11px] text-left text-muted-foreground bg-muted rounded-md px-3 py-2 max-w-md overflow-x-auto whitespace-pre-wrap">
          {this.detalhes()}
        </pre>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Tentar de novo
          </button>
          <button
            type="button"
            onClick={this.copiar}
            className="inline-flex items-center justify-center rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            {this.state.copia === "ok" ? "Copiado" : "Copiar detalhes"}
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          {this.state.copia === "falha"
            ? "Este navegador não deixou copiar sozinho — selecione o texto acima e copie à mão."
            : "Mande os detalhes para o gestor — é o que permite corrigir de verdade."}
        </p>
      </div>
    );
  }
}
