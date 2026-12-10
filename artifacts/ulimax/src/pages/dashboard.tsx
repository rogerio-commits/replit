import { useMemo } from "react";
import { Link } from "wouter";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  useGetDashboardSummary,
  useListProjects,
  useGetRecentActivity,
  useListTasks,
} from "@workspace/api-client-react";
import type {
  ListProjectsQueryResult,
  GetRecentActivityQueryResult,
} from "@workspace/api-client-react";
import { computeHealthMap, attentionScore } from "@/lib/project-health";
import { OnboardingBanner } from "@/components/onboarding-banner";
import { MaterialSplit } from "@/components/material-split";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertCircle,
  CheckSquare,
  CalendarDays,
  Layers,
} from "lucide-react";
import { cn } from "@/lib/utils";

type ActivityItem = GetRecentActivityQueryResult[number];

// ── Constants ────────────────────────────────────────────────────────────────

const ACTIVE_STATUSES = new Set([
  "em_projeto", "em_aprovacao", "em_implantacao", "em_producao", "aguardando_instalacao", "em_instalacao",
]);

// ── Helpers ──────────────────────────────────────────────────────────────────

// Cada tipo de evento tem seu ícone e sua frase — a data vem do próprio
// acontecimento (conclusão, início, aprovação), não da criação do registro.
const EVENTO_META: Record<string, { icone: string; texto: (t: string) => string }> = {
  task_done:         { icone: "✅", texto: (t) => `Tarefa concluída: ${t}` },
  task_started:      { icone: "⚙️", texto: (t) => `Tarefa iniciada: ${t}` },
  task_created:      { icone: "📝", texto: (t) => `Nova tarefa: ${t}` },
  project_created:   { icone: "🔵", texto: (t) => `Projeto criado: ${t}` },
  project_approved:  { icone: "🟢", texto: (t) => `Arquitetura aprovou: ${t}` },
  project_rejected:  { icone: "🔴", texto: (t) => `Arquitetura reprovou: ${t}` },
  visit_registered:  { icone: "📍", texto: (t) => `Visita registrada: ${t}` },
};

function eventoMeta(kind: string) {
  return EVENTO_META[kind] ?? { icone: "•", texto: (t: string) => t };
}

function timeAgo(dateStr: string): string {
  try {
    const d = parseISO(dateStr);
    const mins = Math.floor((Date.now() - d.getTime()) / 60_000);
    if (mins < 1) return "agora";
    if (mins < 60) return `${mins}min`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h`;
    return `${Math.floor(hrs / 24)}d`;
  } catch { return "—"; }
}

export default function Dashboard() {
  const { data: summary, isLoading: isSummaryLoading } = useGetDashboardSummary();
  const { data: projects, isLoading: isProjectsLoading } = useListProjects({});
  const { data: activity, isLoading: isActivityLoading } = useGetRecentActivity();
  const { data: allTasks, isLoading: isTasksLoading } = useListTasks();
  const loading = isSummaryLoading || isProjectsLoading;

  const total = projects?.length ?? 0;

  const ativos = useMemo(
    () => (projects ?? []).filter((p) => ACTIVE_STATUSES.has(p.status)).length,
    [projects],
  );

  // Projetos com entrega nos próximos 30 dias — o que aperta no mês.
  const entregas30 = useMemo(() => {
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    return (projects ?? []).filter((p) => {
      if (p.archived || !p.endDate) return false;
      try {
        const d = Math.floor((parseISO(p.endDate).getTime() - hoje.getTime()) / 86_400_000);
        return d >= 0 && d <= 30;
      } catch { return false; }
    }).length;
  }, [projects]);

  const farol = useMemo(() => {
    const map = computeHealthMap(projects ?? [], allTasks ?? []);
    // Projetos que pedem atenção, do mais urgente para o menos urgente
    const attention = (projects ?? [])
      .filter((p) => (map.get(p.id)?.level ?? "green") !== "green")
      .sort((a, b) => attentionScore(b, map.get(b.id)!) - attentionScore(a, map.get(a.id)!));
    const red = attention.filter((p) => map.get(p.id)!.level === "red").length;
    const yellow = attention.length - red;
    const green = (projects ?? []).length - attention.length;
    return { map, attention, red, yellow, green };
  }, [projects, allTasks]);

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      <OnboardingBanner />

      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Dashboard</h1>
        <p className="text-muted-foreground mt-1">Visão geral dos projetos, equipe e alertas.</p>
      </div>

      {/* ── Números do dia: 4 respostas rápidas, todas clicáveis ── */}
      {loading ? (
        <div className="grid gap-4 grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[88px] rounded-xl" />)}
        </div>
      ) : (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <Link href="/projects">
            <div className="bg-card rounded-xl border border-border p-4 flex flex-col gap-1.5 cursor-pointer hover:border-primary/40 hover:shadow-sm transition-all h-full">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-muted-foreground">Projetos ativos</span>
                <Layers className="h-4 w-4 text-blue-500" />
              </div>
              <div className="text-2xl font-bold text-blue-600">{ativos}</div>
              <p className="text-xs text-muted-foreground">de {total} no total</p>
            </div>
          </Link>

          <Link href="/fila">
            <div className="bg-card rounded-xl border border-border p-4 flex flex-col gap-1.5 cursor-pointer hover:border-primary/40 hover:shadow-sm transition-all h-full">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-muted-foreground">Precisam de atenção</span>
                <AlertCircle className={cn("h-4 w-4", farol.red > 0 ? "text-red-500" : "text-muted-foreground")} />
              </div>
              <div className={cn("text-2xl font-bold", farol.red > 0 ? "text-red-600" : "text-foreground")}>
                {farol.red + farol.yellow}
              </div>
              <p className="text-xs text-muted-foreground">🔴 {farol.red} críticos · 🟡 {farol.yellow} atenção</p>
            </div>
          </Link>

          <Link href="/tasks?vencidas=1">
            <div className="bg-card rounded-xl border border-border p-4 flex flex-col gap-1.5 cursor-pointer hover:border-primary/40 hover:shadow-sm transition-all h-full">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-muted-foreground">Tarefas atrasadas</span>
                <CheckSquare className={cn("h-4 w-4", (summary?.overdueTasks ?? 0) > 0 ? "text-red-500" : "text-emerald-500")} />
              </div>
              <div className={cn("text-2xl font-bold", (summary?.overdueTasks ?? 0) > 0 ? "text-red-600" : "text-emerald-600")}>
                {summary?.overdueTasks ?? 0}
              </div>
              <p className="text-xs text-muted-foreground">
                {summary ? `${summary.doneTasks}/${summary.totalTasks} tarefas concluídas` : "—"}
              </p>
            </div>
          </Link>

          <Link href="/projects">
            <div className="bg-card rounded-xl border border-border p-4 flex flex-col gap-1.5 cursor-pointer hover:border-primary/40 hover:shadow-sm transition-all h-full">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-muted-foreground">Entregas em 30 dias</span>
                <CalendarDays className="h-4 w-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold text-foreground">{entregas30}</div>
              <p className="text-xs text-muted-foreground">projetos com prazo de entrega chegando</p>
            </div>
          </Link>
        </div>
      )}

      {/* ── Comparativo por unidade (Madeira × Alumínio) ── */}
      {!loading && <MaterialSplit />}

      {/* ── Atividade Recente ── */}
      <div className="bg-card rounded-xl border border-border p-4">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-1.5 h-4 rounded-full bg-blue-500" />
          <h2 className="text-sm font-semibold text-foreground">O que andou</h2>
          <span className="text-[11px] text-muted-foreground">últimos acontecimentos</span>
        </div>
        {isActivityLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
          </div>
        ) : !activity || activity.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">Nenhuma atividade recente.</p>
          </div>
        ) : (
          <div className="space-y-0">
            {(activity as ActivityItem[]).slice(0, 8).map((item, i, arr) => (
              <div key={`${item.kind}-${item.id}`} className="flex gap-3 pb-3 relative">
                {i < arr.length - 1 && (
                  <div className="absolute left-[9px] top-5 bottom-0 w-px bg-border" />
                )}
                <div className="w-[18px] h-[18px] rounded-full bg-muted border border-border flex items-center justify-center text-[10px] shrink-0 z-10 mt-0.5">
                  {eventoMeta(item.kind).icone}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-foreground leading-snug">{eventoMeta(item.kind).texto(item.title)}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    {item.projectName && <span>{item.projectName} · </span>}
                    {item.actorName && <span>{item.actorName} · </span>}
                    há {timeAgo(item.at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
