import {
  lazy,
  Suspense,
  Component,
  useEffect,
  useRef,
  type ComponentType,
  type ReactNode,
} from "react";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { ClerkProvider, SignIn, SignUp, Show, useClerk, useAuth } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { setAuthTokenGetter } from "@workspace/api-client-react";
import { shadcn } from "@clerk/themes";
import { Switch, Route, useLocation, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { AvisoNovaVersao } from "@/components/aviso-nova-versao";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

import { Layout } from "@/components/layout";
import { useAppUser } from "@/hooks/useAppUser";
import { useEffectiveRole } from "@/hooks/useViewAs";
import { canAccessRoute, homeForRole } from "@/lib/access";

// Páginas de entrada (públicas e leves) ficam no bundle inicial.
import Landing from "@/pages/landing";
import NotFound from "@/pages/not-found";

/**
 * Baixar o código de uma página pode falhar: rede instável na obra, ou um
 * deploy que acabou de trocar os nomes dos arquivos enquanto a aba estava
 * aberta. Sem tratamento, o React derruba a árvore inteira e sobra tela branca
 * — e a saída do usuário vira recarregar na mão.
 *
 * Aqui a recarga é automática. O limite de 10 segundos existe para o caso de a
 * falha ser permanente: em vez de entrar em laço de recarga, deixa o erro subir
 * para o ErroDePagina, que mostra o que houve e oferece o botão.
 */
const CHAVE_RECARGA = "ulimax:recarga-chunk";

function marcaDeRecarga(): number {
  try {
    return Number(sessionStorage.getItem(CHAVE_RECARGA) ?? 0);
  } catch {
    return 0; // modo privado
  }
}

function lazyPagina<T extends ComponentType<Record<string, never>>>(
  carregar: () => Promise<{ default: T }>,
) {
  return lazy(() =>
    carregar().catch((err: unknown) => {
      const agora = Date.now();
      if (agora - marcaDeRecarga() > 10_000) {
        try {
          sessionStorage.setItem(CHAVE_RECARGA, String(agora));
        } catch {
          // sem sessionStorage ainda vale recarregar uma vez
        }
        window.location.reload();
        // Segura o render até a página recarregar, para não piscar erro.
        return new Promise<never>(() => {});
      }
      throw err;
    }),
  );
}

// As páginas autenticadas viram chunks sob demanda: cada rota só baixa o seu
// código quando é visitada. Isso tira do carregamento inicial bibliotecas
// pesadas e específicas de página (jspdf/html2canvas no relatório, @uppy nos
// anexos, @dnd-kit no kanban, react-markdown no assistente).
const Fila = lazyPagina(() => import("@/pages/fila"));
const Dashboard = lazyPagina(() => import("@/pages/dashboard"));
const Projects = lazyPagina(() => import("@/pages/projects"));
const ProjectDetail = lazyPagina(() => import("@/pages/project-detail"));
const Members = lazyPagina(() => import("@/pages/members"));
const Trabalho = lazyPagina(() => import("@/pages/kanban"));
const Calendario = lazyPagina(() => import("@/pages/calendario"));
const Checklist = lazyPagina(() => import("@/pages/checklist"));
const Ajuda = lazyPagina(() => import("@/pages/ajuda"));
const Audit = lazyPagina(() => import("@/pages/audit"));
const Acessos = lazyPagina(() => import("@/pages/acessos"));
const Templates = lazyPagina(() => import("@/pages/templates"));
const Automacao = lazyPagina(() => import("@/pages/automacao"));
const Obra = lazyPagina(() => import("@/pages/obra"));
const CamposPersonalizados = lazyPagina(() => import("@/pages/campos-personalizados"));
const Reuniao = lazyPagina(() => import("@/pages/reuniao"));
const Desempenho = lazyPagina(() => import("@/pages/desempenho"));
const Assistente = lazyPagina(() => import("@/pages/assistente"));
const RelatorioProjeto = lazyPagina(() => import("@/pages/relatorio-projeto"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      refetchInterval: 60_000,
      refetchIntervalInBackground: false,
    },
  },
});

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY");
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "hsl(24, 100%, 50%)",
    colorForeground: "hsl(240, 10%, 10%)",
    colorMutedForeground: "hsl(240, 5%, 45%)",
    colorDanger: "hsl(0, 84%, 60%)",
    colorBackground: "hsl(0, 0%, 98%)",
    colorInput: "hsl(240, 6%, 90%)",
    colorInputForeground: "hsl(240, 10%, 10%)",
    colorNeutral: "hsl(240, 6%, 90%)",
    fontFamily: "Inter, sans-serif",
    borderRadius: "0.375rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-white rounded-xl w-[440px] max-w-full overflow-hidden shadow-lg border border-gray-100",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-foreground font-bold",
    headerSubtitle: "text-muted-foreground",
    socialButtonsBlockButtonText: "text-foreground font-medium",
    formFieldLabel: "text-foreground font-medium text-sm",
    footerActionLink: "text-primary font-semibold hover:text-primary/80",
    footerActionText: "text-muted-foreground",
    dividerText: "text-muted-foreground text-sm",
    identityPreviewEditButton: "text-primary",
    formFieldSuccessText: "text-emerald-600",
    alertText: "text-foreground text-sm",
    logoBox: "flex justify-center mb-1",
    logoImage: "h-10 w-auto",
    socialButtonsBlockButton: "border border-gray-200 bg-white hover:bg-gray-50 text-foreground",
    formButtonPrimary: "bg-primary hover:bg-primary/90 text-white font-semibold shadow-sm",
    formFieldInput: "border-gray-200 bg-white text-foreground focus:border-primary focus:ring-primary/20",
    footerAction: "bg-gray-50 border-t border-gray-100",
    dividerLine: "bg-gray-200",
    alert: "bg-red-50 border-red-200",
    otpCodeFieldInput: "border-gray-200 bg-white text-foreground",
    formFieldRow: "",
    main: "",
  },
};

function ClerkAuthTokenBridge() {
  const { getToken, isSignedIn } = useAuth();

  useEffect(() => {
    if (isSignedIn) {
      setAuthTokenGetter(() => getToken());
    } else {
      setAuthTokenGetter(null);
    }
    return () => {
      setAuthTokenGetter(null);
    };
  }, [isSignedIn, getToken]);

  return null;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);

  return null;
}

function SignInPage() {
  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-gradient-to-br from-background via-muted/20 to-orange-50/50 px-4 py-8">
      <SignIn
        routing="path"
        path={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up`}
      />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-gradient-to-br from-background via-muted/20 to-orange-50/50 px-4 py-8">
      <SignUp
        routing="path"
        path={`${basePath}/sign-up`}
        signInUrl={`${basePath}/sign-in`}
      />
    </div>
  );
}

function RoleLoading() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

/**
 * Rede de segurança da área de páginas: qualquer erro na página aberta parava
 * o app inteiro e deixava a tela branca, sem dizer o que houve. O erro fica
 * contido na área de conteúdo — o menu continua de pé.
 *
 * Duas correções de 11/12/2026, as duas vindas de relato de campo ("tenho que
 * dar enter para a página carregar", e bug já corrigido que continuava
 * aparecendo):
 *
 * 1. **O estado do erro agora é limpo ao trocar de rota.** Antes nada o
 *    limpava. Como esta classe embrulha o `<Switch>` inteiro, depois do
 *    primeiro erro a pessoa clicava no menu e a área de conteúdo seguia
 *    mostrando a mesma tela de erro — o sistema parecia travado e a única
 *    saída era recarregar na mão. Daí o "preciso dar enter". Trocar de página
 *    é o sinal certo para tentar de novo: é a pessoa dizendo que quer outra
 *    coisa, não a mesma de novo.
 *
 * 2. **O erro é registrado e mostrado.** Sem `componentDidCatch` o erro não
 *    ia para lugar nenhum, e a tela afirmava "geralmente é a conexão" — um
 *    palpite no lugar do fato. Num sistema sem monitoramento, quem está na
 *    tela é a única testemunha: ela precisa poder copiar o que houve e
 *    mandar, senão o relato chega como "está dando erro" e não há o que
 *    investigar.
 */
class ErroDePagina extends Component<
  { children: ReactNode; rota: string },
  { erro: Error | null; copiado: boolean }
> {
  state: { erro: Error | null; copiado: boolean } = { erro: null, copiado: false };

  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }

  componentDidCatch(erro: Error, info: { componentStack?: string | null }) {
    // Console é o único destino que existe hoje. Fica explícito e com rótulo
    // para quem abrir o inspetor achar de primeira.
    console.error("[ulimax] erro na página:", erro, info.componentStack);
  }

  componentDidUpdate(anterior: { rota: string }) {
    if (anterior.rota !== this.props.rota && this.state.erro !== null) {
      this.setState({ erro: null, copiado: false });
    }
  }

  private detalhes(): string {
    const e = this.state.erro;
    return [
      `Versão: ${__APP_VERSION__}`,
      `Página: ${this.props.rota}`,
      `Quando: ${new Date().toLocaleString("pt-BR")}`,
      `Erro: ${e?.name ?? "Error"}: ${e?.message ?? "sem mensagem"}`,
    ].join("\n");
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center px-6 gap-3">
        <p className="text-foreground font-medium">Não foi possível abrir esta página.</p>
        <p className="text-sm text-muted-foreground max-w-md">
          Pode ser a conexão caindo no meio do carregamento, ou uma falha no sistema.
          Clicar em outra página no menu já tenta de novo.
        </p>
        {/* A mensagem técnica fica à vista, não escondida: é ela que
            transforma "está dando erro" em algo investigável. */}
        <pre className="text-[11px] text-left text-muted-foreground bg-muted rounded-md px-3 py-2 max-w-md overflow-x-auto whitespace-pre-wrap">
          {this.detalhes()}
        </pre>
        <div className="flex items-center gap-2">
          <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
          <Button
            variant="outline"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(this.detalhes())
                .then(() => this.setState({ copiado: true }))
                .catch(() => {
                  // Sem permissão de área de transferência o texto continua
                  // na tela acima, de onde dá para copiar à mão.
                });
            }}
          >
            {this.state.copiado ? "Copiado" : "Copiar detalhes"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Mande os detalhes para o gestor — é o que permite corrigir de verdade.
        </p>
      </div>
    );
  }
}

function RoleHome() {
  const { isLoading } = useAppUser();
  const role = useEffectiveRole();
  if (isLoading) return <RoleLoading />;
  // Se o perfil não carregar (erro), cai no dashboard — os dados continuam protegidos pelo servidor
  return <Redirect to={homeForRole(role ?? "gestor")} replace />;
}

function RoleGate({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const { data: me, isLoading } = useAppUser();
  const role = useEffectiveRole();
  if (isLoading) return <RoleLoading />;
  if (me && !canAccessRoute(role, location)) {
    return <Redirect to={homeForRole(role)} replace />;
  }
  return <>{children}</>;
}

function HomeRedirect() {
  return (
    <>
      <Show when="signed-in">
        <RoleHome />
      </Show>
      <Show when="signed-out">
        <Landing />
      </Show>
    </>
  );
}

function ProtectedRoutes() {
  const [location, navigate] = useLocation();
  useKeyboardShortcuts(navigate);
  return (
    <>
      <Show when="signed-in">
        {/* Dentro do "signed-in": não faz sentido oferecer atualização para
            quem está na tela de entrada, que já vai carregar o código novo. */}
        <AvisoNovaVersao />
        <Layout>
          <RoleGate>
          {/* `rota` existe só para o boundary saber que a pessoa pediu outra
              página e poder tentar de novo. Sem isso ele travava a área de
              conteúdo até alguém recarregar na mão. */}
          <ErroDePagina rota={location}>
          <Suspense fallback={<RoleLoading />}>
          <Switch>
            <Route path="/fila" component={Fila} />
            <Route path="/dashboard" component={Dashboard} />
            <Route path="/projects" component={Projects} />
            <Route path="/projects/:id/relatorio" component={RelatorioProjeto} />
            <Route path="/projects/:id" component={ProjectDetail} />
            <Route path="/tasks" component={Trabalho} />
            <Route path="/kanban"><Redirect to="/tasks?tab=quadro" replace /></Route>
            <Route path="/members" component={Members} />
            <Route path="/calendario" component={Calendario} />
            <Route path="/alertas"><Redirect to="/dashboard" replace /></Route>
            <Route path="/checklist" component={Checklist} />
            <Route path="/assistencia-tecnica"><Redirect to="/obra" replace /></Route>
            <Route path="/controle-amostras"><Redirect to="/obra" replace /></Route>
            <Route path="/produtividade"><Redirect to="/projects" replace /></Route>
            <Route path="/gantt"><Redirect to="/tasks?tab=linha" replace /></Route>
            <Route path="/auditoria" component={Audit} />
            <Route path="/acessos" component={Acessos} />
            <Route path="/meu-dia"><Redirect to="/fila" replace /></Route>
            <Route path="/prancheta"><Redirect to="/fila" replace /></Route>
            <Route path="/templates" component={Templates} />
            <Route path="/ajuda" component={Ajuda} />
            <Route path="/automacao" component={Automacao} />
            <Route path="/portfolio"><Redirect to="/projects" replace /></Route>
            <Route path="/obra" component={Obra} />
            <Route path="/cobrancas"><Redirect to="/obra?tab=pendencias" replace /></Route>
            <Route path="/agenda"><Redirect to="/obra?tab=visitas" replace /></Route>
            <Route path="/painel-obra"><Redirect to="/obra" replace /></Route>
            <Route path="/reuniao" component={Reuniao} />
            <Route path="/desempenho" component={Desempenho} />
            <Route path="/assistente" component={Assistente} />
            <Route path="/campos-personalizados" component={CamposPersonalizados} />
            <Route path="/access"><Redirect to="/members" /></Route>
            <Route component={NotFound} />
          </Switch>
          </Suspense>
          </ErroDePagina>
          </RoleGate>
        </Layout>
      </Show>
      <Show when="signed-out">
        <Redirect to="/" />
      </Show>
    </>
  );
}

function AppRoutes() {
  return (
    <Switch>
      <Route path="/" component={HomeRedirect} />
      <Route path="/sign-in/*?" component={SignInPage} />
      <Route path="/sign-up/*?" component={SignUpPage} />
      <Route component={ProtectedRoutes} />
    </Switch>
  );
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: "Bem-vindo de volta",
            subtitle: "Entre na sua conta para continuar",
          },
        },
        signUp: {
          start: {
            title: "Criar conta",
            subtitle: "Comece a gerenciar seus projetos hoje",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={150} skipDelayDuration={300}>
          <ClerkAuthTokenBridge />
          <ClerkQueryClientCacheInvalidator />
          <AppRoutes />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
