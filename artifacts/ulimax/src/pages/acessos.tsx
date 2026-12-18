import { useMemo, useState } from "react";
import {
  useListAccessSummary,
  useListAccessEntries,
  useListClientErrors,
  getListAccessEntriesQueryKey,
  type AccessSummary,
} from "@workspace/api-client-react";
import { format, differenceInCalendarDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { diasDesdeAcesso, quandoAcesso, tomDoAcesso } from "@/lib/acessos";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  ShieldCheck, HardHat, PencilRuler, Wrench, Eye, Search,
  Smartphone, Monitor, Tablet, ChevronDown, LogIn, CircleSlash, Clock,
  Check, AlertTriangle, Bug,
} from "lucide-react";

type SystemRole = "gestor" | "gestor_obras" | "projetista_gestor" | "executor" | "observador";

const ROLE_META: Record<SystemRole, { label: string; icon: React.ElementType; cls: string }> = {
  gestor:            { label: "Gestor",            icon: ShieldCheck,  cls: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-700" },
  gestor_obras:      { label: "Gestor de Obras",   icon: HardHat,      cls: "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-700" },
  projetista_gestor: { label: "Projetista Gestor", icon: PencilRuler,  cls: "bg-violet-100 text-violet-700 border-violet-200 dark:bg-violet-900/30 dark:text-violet-400 dark:border-violet-700" },
  executor:          { label: "Executor",          icon: Wrench,       cls: "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-700" },
  observador:        { label: "Observador",        icon: Eye,          cls: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-600" },
};

const DEVICE_ICON: Record<string, React.ElementType> = {
  Celular: Smartphone,
  Tablet: Tablet,
  Computador: Monitor,
};

function RoleBadge({ role }: { role: string }) {
  const meta = ROLE_META[role as SystemRole];
  if (!meta) return null;
  const Icon = meta.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border", meta.cls)}>
      <Icon className="h-3 w-3" />
      {meta.label}
    </span>
  );
}

/**
 * Qual código a aba daquela pessoa estava rodando.
 *
 * A comparação é contra a versão DESTA aba, não contra "a versão mais nova do
 * sistema" — este painel não sabe qual é. Daí o texto dizer "igual à sua": é o
 * que a tela pode afirmar com honestidade. Se a aba do gestor estiver velha,
 * o detector de versão a recarrega, e aí a comparação volta a valer.
 *
 * `null` é o caso mais informativo: aba anterior a 11/12/2026 não manda a
 * versão. Não saber já é a resposta — é código antigo rodando.
 */
function VersaoTag({ versao }: { versao: string | null }) {
  const atual = versao !== null && versao === __APP_VERSION__;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[11px] font-mono",
        atual
          ? "text-muted-foreground"
          : "text-amber-700 dark:text-amber-400 font-semibold",
      )}
      title={
        versao === null
          ? "Esta aba não informa a versão: é código anterior a 11/12/2026. Um recarregamento resolve."
          : atual
            ? "Mesma versão que a sua aba está rodando."
            : `Rodando ${versao}; a sua aba está em ${__APP_VERSION__}. Um recarregamento resolve.`
      }
    >
      {atual ? <Check className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
      {versao ?? "versão anterior"}
    </span>
  );
}

function DeviceTag({ dispositivo }: { dispositivo: string | null }) {
  if (!dispositivo) return null;
  const Icon = DEVICE_ICON[dispositivo] ?? Monitor;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      <Icon className="h-3 w-3" />
      {dispositivo}
    </span>
  );
}

/** Histórico de entradas de uma pessoa — só carrega quando a linha é aberta. */
function HistoricoPessoa({ userId }: { userId: number }) {
  const { data, isLoading } = useListAccessEntries({ userId, limit: 30 });

  if (isLoading) {
    return (
      <div className="space-y-2 pt-1">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-5 w-64" />)}
      </div>
    );
  }

  if (!data || data.length === 0) {
    return <p className="text-xs text-muted-foreground pt-1">Nenhuma entrada registrada para esta conta.</p>;
  }

  return (
    <div className="pt-1 space-y-1.5">
      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
        Últimas entradas
      </p>
      {data.map((e) => (
        <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
          <span className="inline-flex items-center gap-1 text-foreground/80 tabular-nums">
            <LogIn className="h-3 w-3 text-muted-foreground" />
            {format(new Date(e.entrou), "d MMM yyyy, HH:mm", { locale: ptBR })}
          </span>
          <span className="text-muted-foreground tabular-nums">
            ativo até {format(new Date(e.ultimaAtividade), "HH:mm", { locale: ptBR })}
            {differenceInCalendarDays(new Date(e.ultimaAtividade), new Date(e.entrou)) > 0 &&
              ` de ${format(new Date(e.ultimaAtividade), "d MMM", { locale: ptBR })}`}
          </span>
          <DeviceTag dispositivo={e.dispositivo} />
          <VersaoTag versao={e.versao} />
        </div>
      ))}
    </div>
  );
}

function LinhaPessoa({ pessoa }: { pessoa: AccessSummary }) {
  const [aberto, setAberto] = useState(false);
  const dias = diasDesdeAcesso(pessoa.ultimoAcesso);
  const tom = tomDoAcesso(dias);
  const nome = pessoa.nome ?? pessoa.email;
  const iniciais = nome.replace(/[^\p{L}\p{N} ]/gu, " ").trim().substring(0, 2).toUpperCase();

  return (
    <div className="border-b last:border-b-0">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-muted/50 transition-colors"
      >
        <Avatar className="h-9 w-9 border bg-muted shrink-0">
          <AvatarFallback className="text-primary font-bold bg-primary/10 text-xs">
            {iniciais}
          </AvatarFallback>
        </Avatar>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-foreground truncate">{nome}</span>
            <RoleBadge role={pessoa.role} />
            {!pessoa.nome && (
              <span className="text-[11px] text-muted-foreground italic">sem membro cadastrado</span>
            )}
          </div>
          <div className="text-xs text-muted-foreground truncate mt-0.5">{pessoa.email}</div>
        </div>

        <div className="text-right shrink-0 hidden sm:block">
          <div className={cn("text-sm font-medium", tom)}>{quandoAcesso(pessoa.ultimoAcesso)}</div>
          <div className="flex items-center justify-end gap-2 mt-0.5">
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {pessoa.entradas} {pessoa.entradas === 1 ? "entrada" : "entradas"}
            </span>
            <DeviceTag dispositivo={pessoa.ultimoDispositivo} />
          </div>
          {pessoa.ultimoAcesso && (
            <div className="flex items-center justify-end mt-0.5">
              <VersaoTag versao={pessoa.ultimaVersao} />
            </div>
          )}
        </div>

        <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform", aberto && "rotate-180")} />
      </button>

      {/* No celular a data não cabe na mesma linha — vai embaixo. */}
      <div className="px-4 pb-3 sm:hidden -mt-1">
        <div className={cn("text-sm font-medium", tom)}>{quandoAcesso(pessoa.ultimoAcesso)}</div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {pessoa.entradas} {pessoa.entradas === 1 ? "entrada" : "entradas"}
          </span>
          <DeviceTag dispositivo={pessoa.ultimoDispositivo} />
          {pessoa.ultimoAcesso && <VersaoTag versao={pessoa.ultimaVersao} />}
        </div>
      </div>

      {aberto && (
        <div className="px-4 pb-4 pl-16 bg-muted/30 border-t">
          <div className="pt-2 text-xs text-muted-foreground space-y-0.5">
            <div>
              Conta criada em{" "}
              <span className="text-foreground/80">
                {format(new Date(pessoa.contaCriadaEm), "d 'de' MMM 'de' yyyy", { locale: ptBR })}
              </span>
            </div>
            {pessoa.primeiroAcesso && (
              <div>
                Primeira entrada registrada em{" "}
                <span className="text-foreground/80">
                  {format(new Date(pessoa.primeiroAcesso), "d 'de' MMM 'de' yyyy, HH:mm", { locale: ptBR })}
                </span>
              </div>
            )}
          </div>
          <HistoricoPessoa userId={pessoa.userId} />
        </div>
      )}
    </div>
  );
}

/**
 * Telas que quebraram no navegador de alguém.
 *
 * Antes disso o erro só existia no console da pessoa, que é o mesmo que lugar
 * nenhum: o relato chegava como "o sistema trava", dias depois, sem página,
 * sem versão e sem mensagem. Dez bugs "voltando" para a mesma pessoa é um
 * sintoma, não dez — e sem isto o gestor refaz correção que já está no ar.
 *
 * Fica junto dos acessos de propósito: é a mesma pergunta ("o que está
 * acontecendo com quem usa"), e a versão do bundle é o que liga as duas.
 */
/**
 * O que a pessoa viu, não o que o React chama aquilo.
 *
 * `global` e `promessa` são os que NÃO quebram a tela: ela fica no lugar e
 * simplesmente deixa de responder ao clique. É o sintoma mais difícil de
 * relatar, e por isso o mais importante de nomear aqui.
 */
const ESCOPO_LABEL: Record<string, string> = {
  aplicacao: "aplicação inteira",
  global: "clique sem resposta",
  promessa: "carregamento sem resposta",
  // Único que NÃO nasce num navegador: é o servidor dizendo que não conseguiu
  // gravar o histórico. Entra aqui porque o gestor já olha esta lista — um
  // aviso num lugar que ninguém abre não é aviso.
  servidor: "histórico não gravado",
};

function ErrosDeTela() {
  const { data, isLoading } = useListClientErrors({ limit: 50 });
  const [aberto, setAberto] = useState(false);
  const total = data?.length ?? 0;

  // Sem erro nenhum a seção não aparece: seção vazia permanente vira paisagem,
  // e aí o dia em que tiver algo também passa batido.
  if (!isLoading && total === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="flex items-center justify-between gap-3 w-full text-left"
        >
          <CardTitle className="text-base flex items-center gap-2">
            <Bug className="h-4 w-4 text-red-600 dark:text-red-400" />
            {/* Deixou de ser só "telas": o servidor também denuncia aqui quando
                não consegue gravar o histórico. O título passou a nomear o que
                a lista é de fato, em vez de só uma das origens. */}
            Falhas registradas
            {total > 0 && (
              <span className="text-sm font-normal text-muted-foreground">({total})</span>
            )}
          </CardTitle>
          <ChevronDown
            className={cn("h-4 w-4 text-muted-foreground transition-transform", aberto && "rotate-180")}
          />
        </button>
      </CardHeader>
      {aberto && (
        <CardContent className="pt-0">
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
            </div>
          ) : (
            <div className="divide-y">
              {(data ?? []).map((e) => (
                <div key={e.id} className="py-2.5 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="font-medium text-foreground truncate max-w-[200px]">
                      {e.nome ?? e.email}
                    </span>
                    {e.role && (
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                        {ROLE_META[e.role as SystemRole]?.label ?? e.role}
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {format(new Date(e.criadoEm), "d MMM yyyy, HH:mm", { locale: ptBR })}
                    </span>
                    {/* O escopo diz o que a pessoa VIU, que é o que ela vai
                        relatar: tela de erro, ou tela que não responde. */}
                    {e.escopo !== "pagina" && (
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] px-1.5 py-0",
                          e.escopo === "aplicacao"
                            ? "border-red-300 text-red-700 dark:text-red-400"
                            : "border-amber-300 text-amber-700 dark:text-amber-400",
                        )}
                      >
                        {ESCOPO_LABEL[e.escopo] ?? e.escopo}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{e.rota ?? "—"}</span>
                    {e.appVersion && <> · versão <span className="font-mono">{e.appVersion}</span></>}
                  </p>
                  <p className="text-xs text-red-700 dark:text-red-400 break-words font-mono leading-snug">
                    {e.mensagem}
                  </p>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-3">
            A <strong>versão</strong> aqui é o que separa bug real de aba velha: se o erro veio de
            uma versão que não está mais no ar, a correção já subiu e a aba daquela pessoa é que
            não recarregou.
          </p>
        </CardContent>
      )}
    </Card>
  );
}

export default function AcessosPage() {
  const [busca, setBusca] = useState("");
  const { data, isLoading, isError } = useListAccessSummary();

  const contagens = useMemo(() => {
    const lista = data ?? [];
    let hoje = 0, parados = 0, nunca = 0;
    for (const p of lista) {
      const d = diasDesdeAcesso(p.ultimoAcesso);
      if (d === null) nunca++;
      else if (d === 0) hoje++;
      else if (d > 15) parados++;
    }
    return { total: lista.length, hoje, parados, nunca };
  }, [data]);

  const filtrados = useMemo(() => {
    const lista = data ?? [];
    if (!busca.trim()) return lista;
    const t = busca.trim().toLowerCase();
    return lista.filter(
      (p) => (p.nome ?? "").toLowerCase().includes(t) || p.email.toLowerCase().includes(t),
    );
  }, [data, busca]);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Acessos</h1>
        <p className="text-muted-foreground mt-1">
          Quando cada pessoa entrou no sistema pela última vez.
        </p>
      </div>

      {/* Os três números que geram ação: quem está dentro, quem sumiu, quem nunca entrou. */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-5 pb-4">
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {contagens.hoje}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {contagens.hoje === 1 ? "pessoa entrou hoje" : "pessoas entraram hoje"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 pb-4">
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
              {contagens.parados}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">sem entrar há mais de 15 dias</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 pb-4">
            <div className="text-2xl font-bold text-red-600 dark:text-red-400 tabular-nums">
              {contagens.nunca}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {contagens.nunca === 1 ? "conta nunca usada" : "contas nunca usadas"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              Participantes
              {data && <span className="text-sm font-normal text-muted-foreground">({contagens.total})</span>}
            </CardTitle>
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por nome ou e-mail..."
                className="pl-8 h-9"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
            </div>
          ) : isError ? (
            // O caso real aqui é a tabela access_log ainda não existir no banco:
            // melhor dizer isso do que mostrar uma lista vazia como se ninguém
            // tivesse conta no sistema.
            <div className="flex flex-col items-center justify-center py-14 text-center px-6">
              <CircleSlash className="h-10 w-10 text-amber-500/60 mb-3" />
              <p className="text-sm text-foreground font-medium">Não foi possível ler o log de acesso.</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Se o registro acabou de ser criado, a tabela <code className="font-mono">access_log</code> ainda
                precisa ser criada no banco. Recarregue a página depois disso.
              </p>
            </div>
          ) : filtrados.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <CircleSlash className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm text-muted-foreground">
                {busca ? "Nenhuma pessoa com esse nome ou e-mail." : "Nenhuma conta cadastrada no sistema."}
              </p>
            </div>
          ) : (
            <div>
              {filtrados.map((p) => <LinhaPessoa key={p.userId} pessoa={p} />)}
            </div>
          )}
        </CardContent>
      </Card>

      <ErrosDeTela />

      <LogGeral />

      <p className="text-xs text-muted-foreground">
        O registro conta uma <strong>entrada</strong> por sessão, não por página aberta: quem
        entra e fica usando o sistema a semana toda aparece com uma entrada e o acesso avançando.
        O log começou a ser gravado quando esta tela foi criada — acessos anteriores não existem.
      </p>
    </div>
  );
}

/** O log corrido, de todas as pessoas, para quando a pergunta é "quem entrou essa semana?". */
function LogGeral() {
  const [aberto, setAberto] = useState(false);
  const { data, isLoading } = useListAccessEntries(
    { limit: 100 },
    { query: { enabled: aberto, queryKey: getListAccessEntriesQueryKey({ limit: 100 }) } },
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <Button
          variant="ghost"
          className="h-auto p-0 justify-start hover:bg-transparent"
          onClick={() => setAberto((v) => !v)}
        >
          <CardTitle className="text-base flex items-center gap-2">
            <LogIn className="h-4 w-4 text-primary" />
            Entradas recentes
            <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", aberto && "rotate-180")} />
          </CardTitle>
        </Button>
      </CardHeader>
      {aberto && (
        <CardContent className="pt-0">
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
            </div>
          ) : !data || data.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma entrada registrada ainda.</p>
          ) : (
            <div className="divide-y">
              {data.map((e) => (
                <div key={e.id} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="font-medium text-foreground truncate max-w-[200px]">
                    {e.nome ?? e.email}
                  </span>
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                    {ROLE_META[e.role as SystemRole]?.label ?? e.role}
                  </Badge>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {format(new Date(e.entrou), "d MMM yyyy, HH:mm", { locale: ptBR })}
                  </span>
                  <DeviceTag dispositivo={e.dispositivo} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
