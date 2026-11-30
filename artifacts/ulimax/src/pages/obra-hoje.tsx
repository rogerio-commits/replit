import { useMemo } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListAllSiteVisits,
  useListProjects,
  useListTasks,
  useListAssistenciaTecnica,
  useListSampleControls,
  useUpdateProject,
  getListProjectsQueryKey,
} from "@workspace/api-client-react";
import type { Project, Task } from "@workspace/api-client-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  MapPin, FileText, CalendarClock, Users, ClipboardList, MessageCircle,
  Wrench, FlaskConical, CalendarPlus, HardHat, PartyPopper, CheckSquare,
  ChevronRight,
} from "lucide-react";
import { VisitRdoActions } from "@/components/visit-rdo-actions";
import { NewVisitDialog } from "@/components/new-visit-dialog";
import { useCanEdit } from "@/hooks/useAppUser";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { daysFromToday } from "@/lib/project-health";
import { overdueObraDates } from "@/lib/obra-dates";

// ── Obras · aba Hoje ─────────────────────────────────────────────────────────
// A pergunta do gestor de obras ao entrar é "o que eu tenho que fazer?". As
// outras abas respondem "como está cada assunto" — úteis depois, não na hora.
// Aqui tudo vira UMA fila numerada: cada linha começa com o VERBO da ação
// ("Ir à obra", "Anexar o RDO", "Cobrar o fornecedor"), diz em qual obra e
// por quê, e traz o botão que resolve sem sair da fila.
// Três blocos, na ordem em que o dia acontece:
//   Programado para hoje — tem hora marcada, não dá para empurrar
//   Atrasado             — já venceu, resolve hoje
//   Programar            — ainda dá tempo de se antecipar
const PROX_DIAS = 7; // janela do bloco "Programar"
const VISIT_INTERVAL = 15; // obra em instalação pede visita a cada 15 dias
const PRE_INSTALL_WINDOW = 10; // fim da produção a ≤10d já pede visita
const INSTALL_STATUSES = ["aguardando_instalacao", "em_instalacao"];

type Bloco = "hoje" | "atrasado" | "programar";

type Acao = {
  key: string;
  bloco: Bloco;
  /** Ordena dentro do bloco: menor primeiro (mais atrasado / mais próximo). */
  ordem: number;
  icon: React.ElementType;
  iconCls: string;
  /** O que fazer — sempre um verbo no infinitivo. */
  verbo: string;
  /** Onde: nome da obra ou do cliente. */
  onde: string;
  /** Por que esta linha existe. */
  porque: string;
  badge: string;
  tone: "red" | "amber" | "muted";
  onOpen?: () => void;
  action?: React.ReactNode;
};

const BLOCOS: { id: Bloco; label: string; hint: string; bar: string; fundo: string }[] = [
  {
    id: "hoje", label: "Programado para hoje", hint: "tem hora marcada — não dá para empurrar",
    bar: "bg-violet-500", fundo: "bg-violet-50/60 dark:bg-violet-950/20",
  },
  {
    id: "atrasado", label: "Atrasado", hint: "já venceu — resolva hoje",
    bar: "bg-red-500", fundo: "bg-red-50/60 dark:bg-red-950/20",
  },
  {
    id: "programar", label: "Programar", hint: `vence nos próximos ${PROX_DIAS} dias — ainda dá tempo`,
    bar: "bg-teal-500", fundo: "bg-teal-50/60 dark:bg-teal-950/20",
  },
];

const TONE: Record<string, string> = {
  red: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800/40",
  amber: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800/40",
  muted: "bg-muted text-muted-foreground border-border",
};

function fmtBr(iso: string): string {
  const p = iso.slice(0, 10).split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}` : iso;
}

function atrasoLabel(d: number): string {
  if (d < -1) return `atrasado ${-d} dias`;
  if (d === -1) return "atrasado 1 dia";
  if (d === 0) return "para hoje";
  if (d === 1) return "amanhã";
  return `em ${d} dias`;
}

// Cobrança pronta para o WhatsApp — sem número salvo, o gestor escolhe o contato.
function whatsappUrl(t: Task): string {
  const nome = t.responsibleExternal ?? "";
  const prazo = t.dueDate ? ` Prazo: ${t.dueDate.split("-").reverse().join("/")}.` : "";
  const obra = t.projectName ? ` (obra: ${t.projectName})` : "";
  const msg = `Olá${nome ? `, ${nome}` : ""}! Passando para acompanhar: "${t.title}"${obra}.${prazo}`;
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export default function ObraHoje() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canEdit = useCanEdit();
  const updateProject = useUpdateProject();

  const { data: visits, isLoading: l1 } = useListAllSiteVisits();
  const { data: projects, isLoading: l2 } = useListProjects();
  const { data: tasks, isLoading: l3 } = useListTasks();
  const { data: assistencias } = useListAssistenciaTecnica();
  const { data: amostras } = useListSampleControls();

  /**
   * Registra a data final de hoje direto da fila — fechar a etapa é o que tira
   * a obra do radar, e obrigar a abrir a obra para isso era o motivo de o
   * painel ficar cheio de atraso que já tinha sido resolvido no campo.
   */
  function registrarDataHoje(projectId: number, field: "finalDate" | "producaoFinalDate", rotulo: string) {
    const hoje = new Date().toISOString().slice(0, 10);
    const anterior = queryClient.getQueryData<Project[]>(getListProjectsQueryKey());
    queryClient.setQueryData(getListProjectsQueryKey(), (old: Project[] | undefined) =>
      old?.map((p) => (p.id === projectId ? { ...p, [field]: hoje } : p)),
    );
    updateProject.mutate({ id: projectId, data: { [field]: hoje } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
        toast({ title: `${rotulo} registrado em hoje.` });
      },
      onError: () => {
        queryClient.setQueryData(getListProjectsQueryKey(), anterior);
        queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
        toast({ title: "Erro ao registrar a data.", variant: "destructive" });
      },
    });
  }

  const acoes = useMemo(() => {
    const hoje = new Date().toISOString().slice(0, 10);
    const allVisits = visits ?? [];
    const projs = ((projects ?? []) as Project[]).filter((p) => !p.archived);
    const allTasks = (tasks ?? []) as Task[];
    const out: Acao[] = [];

    // ── Visitas de hoje: o compromisso do dia ──
    for (const v of allVisits) {
      if (v.date !== hoje) continue;
      out.push({
        key: `visita-hoje-${v.id}`,
        bloco: "hoje", ordem: 0,
        icon: MapPin, iconCls: "text-violet-500",
        verbo: "Ir à obra",
        onde: v.projectName,
        porque: [v.objective, v.responsibleName && `com ${v.responsibleName}`].filter(Boolean).join(" · ") || "visita agendada para hoje",
        badge: "hoje", tone: "amber",
        onOpen: () => navigate(`/projects/${v.projectId}`),
        action: (
          <span onClick={(e) => e.stopPropagation()}>
            <VisitRdoActions visit={v} projectId={v.projectId} canEdit={canEdit} />
          </span>
        ),
      });
    }

    // ── Assistência técnica marcada para hoje ──
    for (const a of assistencias ?? []) {
      if (a.realizado || a.scheduledDate?.slice(0, 10) !== hoje) continue;
      out.push({
        key: `at-hoje-${a.id}`,
        bloco: "hoje", ordem: 1,
        icon: Wrench, iconCls: "text-orange-500",
        verbo: "Atender a assistência",
        onde: a.clientName,
        porque: a.description.slice(0, 90),
        badge: "hoje", tone: "amber",
        onOpen: () => navigate("/obra?tab=operacao"),
      });
    }

    // ── RDO da visita realizada: a visita só termina com o relatório ──
    for (const v of allVisits) {
      if (v.date > hoje || v.reportFileKey) continue;
      const d = daysFromToday(v.date);
      out.push({
        key: `rdo-${v.id}`,
        bloco: d < 0 ? "atrasado" : "hoje", ordem: d,
        icon: FileText, iconCls: "text-blue-500",
        verbo: "Anexar o RDO",
        onde: v.projectName,
        porque: `visita de ${fmtBr(v.date)}${v.objective ? ` · ${v.objective}` : ""} sem relatório`,
        badge: atrasoLabel(d), tone: d < 0 ? "red" : "amber",
        onOpen: () => navigate(`/projects/${v.projectId}`),
        action: (
          <span onClick={(e) => e.stopPropagation()}>
            <VisitRdoActions visit={v} projectId={v.projectId} canEdit={canEdit} />
          </span>
        ),
      });
    }

    // ── Data de etapa vencida: resolve com um clique, aqui mesmo ──
    for (const p of projs) {
      for (const od of overdueObraDates(p)) {
        out.push({
          key: `data-${p.id}-${od.field}`,
          bloco: "atrasado", ordem: od.days,
          icon: CalendarClock, iconCls: "text-teal-500",
          verbo: "Registrar a data real",
          onde: p.name,
          porque: `${od.label} estava previsto para ${fmtBr(od.date)} e a etapa não foi fechada`,
          badge: atrasoLabel(od.days), tone: "red",
          onOpen: () => navigate(`/projects/${p.id}`),
          action: canEdit ? (
            <span onClick={(e) => e.stopPropagation()}>
              <Button
                size="sm" variant="outline"
                className="h-7 gap-1 text-xs shrink-0"
                title={`Grava hoje como ${od.label.toLowerCase()} desta obra e tira a pendência da fila`}
                onClick={() => registrarDataHoje(p.id, od.field, od.label)}
              >
                <CheckSquare className="h-3.5 w-3.5" /> Concluí hoje
              </Button>
            </span>
          ) : undefined,
        });
      }
    }

    // ── Fornecedor/terceiro em atraso: a ação é cobrar ──
    for (const t of allTasks) {
      if (t.status === "done" || !t.responsibleExternal || !t.dueDate) continue;
      const d = daysFromToday(t.dueDate);
      if (d >= 0) continue;
      out.push({
        key: `ext-${t.id}`,
        bloco: "atrasado", ordem: d,
        icon: ClipboardList, iconCls: "text-emerald-600",
        verbo: "Cobrar o fornecedor",
        onde: t.projectName ?? "Obra",
        porque: `${t.responsibleExternal} não entregou "${t.title}" (prazo ${fmtBr(t.dueDate)})`,
        badge: atrasoLabel(d), tone: "red",
        onOpen: () => navigate(`/projects/${t.projectId}`),
        action: (
          <a
            href={whatsappUrl(t)}
            target="_blank" rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title="Abre o WhatsApp com a mensagem de cobrança pronta — você escolhe o contato e envia"
            className="shrink-0 flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800/40"
          >
            <MessageCircle className="h-3.5 w-3.5" /> Cobrar
          </a>
        ),
      });
    }

    // ── Equipe em atraso: uma linha por pessoa (cobra-se a pessoa) ──
    const porPessoa = new Map<string, { id: number | null; name: string; count: number; oldest: number }>();
    for (const t of allTasks) {
      if (t.status === "done" || !t.dueDate || t.responsibleExternal) continue;
      const atraso = -daysFromToday(t.dueDate);
      if (atraso <= 0) continue;
      const k = t.assignedTo != null ? String(t.assignedTo) : "none";
      const cur = porPessoa.get(k);
      if (cur) {
        cur.count += 1;
        cur.oldest = Math.max(cur.oldest, atraso);
      } else {
        porPessoa.set(k, { id: t.assignedTo ?? null, name: t.assigneeName ?? "Sem responsável", count: 1, oldest: atraso });
      }
    }
    for (const pe of porPessoa.values()) {
      out.push({
        key: `pessoa-${pe.id ?? "none"}`,
        bloco: "atrasado", ordem: -pe.oldest,
        icon: Users, iconCls: "text-violet-500",
        verbo: "Cobrar a equipe",
        onde: pe.name,
        porque: `${pe.count} tarefa${pe.count !== 1 ? "s" : ""} vencida${pe.count !== 1 ? "s" : ""} · a mais antiga há ${pe.oldest} dias`,
        badge: atrasoLabel(-pe.oldest), tone: "red",
        onOpen: () => navigate(pe.id != null ? `/tasks?responsavel=${pe.id}&vencidas=1` : "/tasks?vencidas=1"),
      });
    }

    // ── Amostras: atrasada entra como atraso, a vencer entra em Programar ──
    for (const s of amostras ?? []) {
      if (s.delivered) continue;
      const d = daysFromToday(s.deadline);
      if (d > PROX_DIAS) continue;
      out.push({
        key: `amostra-${s.id}`,
        bloco: d < 0 ? "atrasado" : "programar", ordem: d,
        icon: FlaskConical, iconCls: "text-violet-500",
        verbo: d < 0 ? "Entregar a amostra" : "Preparar a amostra",
        onde: s.projectName ?? s.requester,
        porque: `${s.samples} · prazo ${fmtBr(s.deadline)}${s.ready ? " · já está pronta" : ""}`,
        badge: atrasoLabel(d), tone: d < 0 ? "red" : "amber",
        onOpen: () => navigate("/obra?tab=operacao"),
      });
    }

    // ── Assistência aberta sem data: a ação é marcar com o cliente ──
    for (const a of assistencias ?? []) {
      if (a.realizado || a.scheduledDate || a.status === "cancelado") continue;
      const dias = -daysFromToday(a.createdAt.slice(0, 10));
      out.push({
        key: `at-sem-data-${a.id}`,
        bloco: dias >= 3 ? "atrasado" : "programar", ordem: -dias,
        icon: Wrench, iconCls: "text-orange-500",
        verbo: "Agendar a assistência",
        onde: a.clientName,
        porque: `chamado aberto há ${dias} dia${dias !== 1 ? "s" : ""} e ainda sem data · ${a.description.slice(0, 60)}`,
        badge: dias >= 3 ? `aberto há ${dias} dias` : "aberto agora",
        tone: dias >= 3 ? "red" : "amber",
        onOpen: () => navigate("/obra?tab=operacao"),
      });
    }

    // ── Obras que pedem visita e ainda não têm data marcada ──
    const ultimaVisita = new Map<number, number>();
    const proximaVisita = new Map<number, string>();
    for (const v of allVisits) {
      const d = daysFromToday(v.date);
      if (d <= 0) {
        const since = -d;
        const cur = ultimaVisita.get(v.projectId);
        if (cur === undefined || since < cur) ultimaVisita.set(v.projectId, since);
      } else {
        const cur = proximaVisita.get(v.projectId);
        if (!cur || v.date < cur) proximaVisita.set(v.projectId, v.date);
      }
    }
    for (const p of projs) {
      const emInstalacao = INSTALL_STATUSES.includes(p.status);
      const dFimProd = p.producaoEndDate ? daysFromToday(p.producaoEndDate) : null;
      const elegivel = emInstalacao || (dFimProd !== null && dFimProd <= PRE_INSTALL_WINDOW);
      if (!elegivel || proximaVisita.get(p.id)) continue;
      const since = ultimaVisita.get(p.id);
      if (since !== undefined && since < VISIT_INTERVAL) continue;
      const contexto = emInstalacao
        ? "obra em instalação"
        : dFimProd !== null && dFimProd >= 0
          ? `produção termina em ${dFimProd === 0 ? "hoje" : `${dFimProd} dias`}`
          : "produção já deveria ter terminado";
      out.push({
        key: `sugerida-${p.id}`,
        bloco: since === undefined || since >= VISIT_INTERVAL * 2 ? "atrasado" : "programar",
        ordem: -(since ?? 999),
        icon: CalendarPlus, iconCls: "text-amber-600",
        verbo: "Agendar a visita",
        onde: p.name,
        porque: `${contexto} · ${since === undefined ? "nunca visitada" : `última visita há ${since} dias`}`,
        badge: since === undefined ? "nunca visitada" : `há ${since} dias sem visita`,
        tone: since === undefined || since >= VISIT_INTERVAL * 2 ? "red" : "amber",
        onOpen: () => navigate(`/projects/${p.id}`),
        action: (
          <span onClick={(e) => e.stopPropagation()}>
            <NewVisitDialog
              projectId={p.id}
              projectName={p.name}
              trigger={
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs shrink-0">
                  <CalendarPlus className="h-3.5 w-3.5" /> Agendar
                </Button>
              }
            />
          </span>
        ),
      });
    }

    // ── Instalação começando: preparar equipe e material antes do dia ──
    for (const p of projs) {
      if (!p.instalacaoStartDate) continue;
      const d = daysFromToday(p.instalacaoStartDate);
      if (d < 0 || d > PROX_DIAS) continue;
      out.push({
        key: `inst-${p.id}`,
        bloco: d === 0 ? "hoje" : "programar", ordem: d,
        icon: HardHat, iconCls: "text-amber-600",
        verbo: d === 0 ? "Começar a instalação" : "Preparar a instalação",
        onde: p.name,
        porque: `início da instalação em ${fmtBr(p.instalacaoStartDate)} · confira equipe e material na obra`,
        badge: atrasoLabel(d), tone: d <= 2 ? "amber" : "muted",
        onOpen: () => navigate(`/projects/${p.id}`),
      });
    }

    out.sort((a, b) => a.ordem - b.ordem);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visits, projects, tasks, assistencias, amostras, canEdit, navigate]);

  if (l1 || l2 || l3) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  const nAtrasado = acoes.filter((a) => a.bloco === "atrasado").length;
  const nHoje = acoes.filter((a) => a.bloco === "hoje").length;

  // Numeração corrida na ordem em que os blocos aparecem — a fila tem ordem.
  let n = 0;

  return (
    <div className="space-y-4 animate-in fade-in duration-500 max-w-3xl">
      <p className="text-sm text-muted-foreground">
        {acoes.length === 0 ? (
          "Nenhuma ação em aberto na obra."
        ) : (
          <>
            <strong className="text-foreground">{acoes.length} ação{acoes.length !== 1 ? "ões" : ""} em aberto</strong>
            {nHoje > 0 && <> · {nHoje} com hora marcada hoje</>}
            {nAtrasado > 0 && <> · <span className="text-red-600 font-medium">{nAtrasado} atrasada{nAtrasado !== 1 ? "s" : ""}</span></>}
            . Faça de cima para baixo.
          </>
        )}
      </p>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        {acoes.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <PartyPopper className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-foreground">Obra em dia</p>
            <p className="text-xs text-muted-foreground mt-1">
              Visitas agendadas, RDOs anexados, datas registradas e nada vencendo nos próximos {PROX_DIAS} dias.
            </p>
          </div>
        ) : (
          BLOCOS.map(({ id, label, hint, bar, fundo }) => {
            const doBloco = acoes.filter((a) => a.bloco === id);
            if (doBloco.length === 0) return null;
            return (
              <div key={id}>
                <div className={cn("flex items-center gap-2 pr-4 py-2 border-y border-border", fundo)}>
                  <span className={cn("w-1 self-stretch rounded-r-full shrink-0", bar)} />
                  <span className="text-sm font-semibold text-foreground ml-3">{label}</span>
                  <span className="text-[11px] text-muted-foreground hidden sm:inline">· {hint}</span>
                  <span className="ml-auto text-xs font-bold text-muted-foreground tabular-nums">{doBloco.length}</span>
                </div>
                <div className="divide-y divide-border">
                  {doBloco.map((a) => {
                    const Icon = a.icon;
                    n += 1;
                    return (
                      <div
                        key={a.key}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors cursor-pointer"
                        onClick={a.onOpen}
                      >
                        <span className="shrink-0 w-5 text-xs font-bold text-muted-foreground/60 tabular-nums text-right">{n}</span>
                        <Icon className={cn("h-4 w-4 shrink-0", a.iconCls)} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-foreground truncate">
                            <strong className="font-semibold">{a.verbo}</strong>
                            <span className="text-muted-foreground"> — {a.onde}</span>
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{a.porque}</p>
                        </div>
                        <span className={cn("shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full border", TONE[a.tone])}>
                          {a.badge}
                        </span>
                        {a.action ?? <ChevronRight className="h-4 w-4 text-muted-foreground/50 shrink-0" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
