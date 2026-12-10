import { useState, useMemo, useRef } from "react";
import { useLocation, useSearch } from "wouter";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListTasks,
  useListAllSiteVisits,
  useUpdateTask,
  useListProjects,
  useUpdateProject,
  useListMembers,
  useCreateTask,
  getListTasksQueryKey,
  getListProjectsQueryKey,
} from "@workspace/api-client-react";
import type { ListTasksQueryResult, ListProjectsQueryResult } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { DateWithDaysCalc } from "@/components/date-with-days-calc";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { computeHealthMap, FAROL_META, daysFromToday, type FarolLevel } from "@/lib/project-health";
import {
  diasNaFase, seloTempoNaFase, tomTempoNaFase, ehFaseDeRisco, FASES_DE_RISCO,
  rotuloUteis, uteisNaFase,
} from "@/lib/fase-parada";
import { overdueObraDates } from "@/lib/obra-dates";
import {
  CalendarDays, GripVertical, Plus, User, AlertCircle,
  Loader2, CheckSquare, Briefcase, GanttChartSquare, Columns3, Clock,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GanttView from "./gantt";
import Tasks from "./tasks";
import { TaskDetailPanel } from "@/components/task-detail-panel";

// ── Types & Constants ─────────────────────────────────────────────────────────

type TaskStatus = "todo" | "in_progress" | "review" | "done";

type TaskItem = ListTasksQueryResult[number];

const TASK_COLUMNS: { id: TaskStatus; label: string; color: string; bg: string }[] = [
  { id: "todo",        label: "A Fazer",      color: "text-slate-600",  bg: "bg-slate-100 dark:bg-slate-800/60" },
  { id: "in_progress", label: "Em Andamento", color: "text-blue-600",   bg: "bg-blue-50 dark:bg-blue-900/20" },
  { id: "review",      label: "Revisão",      color: "text-amber-600",  bg: "bg-amber-50 dark:bg-amber-900/20" },
  { id: "done",        label: "Concluído",    color: "text-green-600",  bg: "bg-green-50 dark:bg-green-900/20" },
];

type ProjectStatusId = "a_iniciar" | "em_projeto" | "em_aprovacao" | "em_implantacao" | "em_producao" | "aguardando_instalacao" | "em_instalacao";

type ProjectItem = ListProjectsQueryResult[number];

const PROJECT_COLUMNS: { id: ProjectStatusId; label: string; color: string; bg: string }[] = [
  { id: "a_iniciar",             label: "A Iniciar",             color: "text-slate-600",  bg: "bg-slate-100 dark:bg-slate-800/60" },
  { id: "em_projeto",            label: "Em Projeto",            color: "text-violet-600", bg: "bg-violet-50 dark:bg-violet-900/20" },
  { id: "em_aprovacao",          label: "Na Arquitetura",         color: "text-purple-600", bg: "bg-purple-50 dark:bg-purple-900/20" },
  { id: "em_implantacao",        label: "Implantação",            color: "text-cyan-600",   bg: "bg-cyan-50 dark:bg-cyan-900/20" },
  { id: "em_producao",           label: "Em Produção",           color: "text-blue-600",   bg: "bg-blue-50 dark:bg-blue-900/20" },
  { id: "aguardando_instalacao", label: "Aguardando Instalação", color: "text-amber-600",  bg: "bg-amber-50 dark:bg-amber-900/20" },
  { id: "em_instalacao",         label: "Em Instalação",         color: "text-green-600",  bg: "bg-green-50 dark:bg-green-900/20" },
];


const PRIORITY_COLORS: Record<string, string> = {
  high:   "bg-red-100 text-red-700 border-red-200",
  medium: "bg-amber-100 text-amber-700 border-amber-200",
  low:    "bg-slate-100 text-slate-600 border-slate-200",
};
const PRIORITY_LABELS: Record<string, string> = { high: "Alta", medium: "Normal", low: "Normal" };

function isOverdue(dueDate: string | null | undefined, status: string) {
  if (!dueDate || status === "done" || status === "em_instalacao" || status === "em_aprovacao") return false;
  return new Date(dueDate) < new Date();
}

function formatDate(dateStr: string | null | undefined) {
  if (!dateStr) return null;
  return new Date(dateStr).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

/**
 * A data que importa depende da fase: uma obra em produção não está esperando
 * o fim do projeto, e uma em instalação não está esperando a produção. O
 * cartão mostra UMA data — e diz qual é, porque data sem rótulo não informa.
 */
function dataDaFase(p: ProjectItem): { rotulo: string; data: string; concluida: boolean } | null {
  const opcoes: { rotulo: string; data?: string | null; final?: string | null }[] =
    p.status === "a_iniciar"
      ? [
          { rotulo: "Medição", data: p.medicaoDate },
          { rotulo: "Entrega prevista", data: p.endDate, final: p.finalDate },
        ]
      : p.status === "em_projeto" || p.status === "em_aprovacao"
        ? [{ rotulo: "Fim do projeto", data: p.endDate, final: p.finalDate }]
        : p.status === "em_producao"
          ? [
              { rotulo: "Fim da produção", data: p.producaoEndDate, final: p.producaoFinalDate },
              { rotulo: "Fim do projeto", data: p.endDate, final: p.finalDate },
            ]
          : [
              { rotulo: "Início da instalação", data: p.instalacaoStartDate },
              { rotulo: "Fim da produção", data: p.producaoEndDate, final: p.producaoFinalDate },
            ];

  for (const o of opcoes) {
    if (o.data) return { rotulo: o.rotulo, data: o.data, concluida: !!o.final };
  }
  return null;
}

// ── Shared Droppable Column Shell ─────────────────────────────────────────────

function KanbanColumn({
  colId, label, color, bg, count, onAdd, emptyLabel = "Solte aqui", hideEmpty = false, children,
}: {
  colId: string; label: string; color: string; bg: string;
  count: number; onAdd: () => void; emptyLabel?: string; hideEmpty?: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: colId });
  return (
    <div className="flex flex-col min-w-[260px] w-[260px] shrink-0">
      <div className={cn("flex items-center justify-between px-3 py-2.5 rounded-t-lg border border-b-0", bg)}>
        <div className="flex items-center gap-2">
          <span className={cn("text-sm font-semibold", color)}>{label}</span>
          <span className={cn("text-xs font-bold rounded-full px-2 py-0.5 tabular-nums border border-current/20", color)}>
            {count}
          </span>
        </div>
        <Button variant="ghost" size="icon" className={cn("h-6 w-6 hover:bg-black/5", color)} onClick={onAdd}
          data-testid={`kanban-add-${colId}`}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          "flex-1 min-h-[480px] flex flex-col gap-2 p-2 rounded-b-lg border transition-colors",
          isOver ? "bg-primary/5 border-primary/30 border-dashed" : "border-border/60 bg-muted/20"
        )}
      >
        {children}
        {count === 0 && !hideEmpty && (
          <div className={cn(
            "flex-1 flex items-center justify-center text-xs text-muted-foreground/60 rounded-md border border-dashed mt-1 min-h-[80px]",
            isOver && "border-primary/40 text-primary/60"
          )}>
            {emptyLabel}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Task Card ─────────────────────────────────────────────────────────────────

/**
 * Quantos dias faltam para o prazo da tarefa (negativo = venceu).
 * Tarefa concluída não tem prazo a vencer.
 */
function diasDoPrazo(task: TaskItem): number | null {
  if (!task.dueDate || task.status === "done") return null;
  return daysFromToday(task.dueDate);
}

function TaskCard({ task, isDragging = false }: { task: TaskItem; isDragging?: boolean }) {
  const overdue = isOverdue(task.dueDate, task.status);
  // Vermelho = venceu. Amarelo = vence em até 3 dias (o mesmo "vence em breve"
  // que o farol de projeto usa, para a régua ser uma só no sistema inteiro).
  const dias = diasDoPrazo(task);
  const nivel: FarolLevel | null =
    overdue ? "red" : dias !== null && dias >= 0 && dias <= 3 ? "yellow" : null;
  // Tarefa concluída fica neutra: não há prazo a cumprir, então nem "em dia"
  // nem alerta — azul ali só poluiria a coluna de concluídas.
  const meta = nivel ? FAROL_META[nivel] : task.status === "done" ? null : FAROL_META.green;
  return (
    <div
      data-testid={`kanban-card-task-${task.id}`}
      title={
        nivel === "red" ? `Prazo venceu em ${formatDate(task.dueDate)}`
        : nivel === "yellow" ? `Vence ${dias === 0 ? "hoje" : `em ${dias} dia(s)`}`
        : undefined
      }
      className={cn(
        "rounded-lg p-3 space-y-2 shadow-sm select-none",
        meta ? meta.card : "bg-card border",
        isDragging ? "shadow-xl rotate-1 opacity-90 ring-2 ring-primary/30" : "hover:shadow-md transition-shadow",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        {nivel && (
          <span
            className={cn("shrink-0 mt-0.5", nivel === "red" ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400")}
            aria-label={nivel === "red" ? "Prazo vencido" : "Vence em breve"}
          >
            <AlertCircle className="h-4 w-4" />
          </span>
        )}
        <p className="text-sm font-medium leading-snug flex-1">{task.title}</p>
        <span title="Arraste para mudar o andamento" className="shrink-0 mt-0.5">
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </span>
      </div>
      {task.description && <p className="text-xs text-muted-foreground line-clamp-2">{task.description}</p>}
      <div className="flex flex-wrap gap-1.5">
        <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0", PRIORITY_COLORS[task.priority])}
          title={`Prioridade: ${PRIORITY_LABELS[task.priority]}`}>
          {PRIORITY_LABELS[task.priority]}
        </Badge>
        {task.projectName && (
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-primary/5 text-primary border-primary/20 max-w-[100px] truncate"
            title={`Obra: ${task.projectName}`}>
            {task.projectName}
          </Badge>
        )}
      </div>
      {(task.assigneeName || task.responsibleExternal) && (
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[10px] text-muted-foreground">Responsável</span>
          <span className="flex items-center gap-1 text-[11px] text-foreground font-medium">
            <User className="h-3 w-3 text-muted-foreground" />
            <span className="truncate max-w-[110px]">{task.assigneeName ?? task.responsibleExternal}</span>
          </span>
        </div>
      )}
      {task.dueDate && (
        <div className="flex items-baseline justify-between gap-2 border-t pt-1.5">
          <span className="text-[10px] text-muted-foreground">Prazo</span>
          <span
            className={cn(
              "flex items-center gap-1 text-[11px] tabular-nums font-medium",
              nivel === "red" ? "text-red-600 dark:text-red-400"
              : nivel === "yellow" ? "text-amber-700 dark:text-amber-400"
              : "text-foreground",
            )}
            title={overdue ? `Prazo era ${formatDate(task.dueDate)} — já venceu` : `Prazo: ${formatDate(task.dueDate)}`}
          >
            {nivel ? <AlertCircle className="h-3 w-3" /> : <CalendarDays className="h-3 w-3 text-muted-foreground" />}
            {formatDate(task.dueDate)}
          </span>
        </div>
      )}
    </div>
  );
}

function DraggableTaskCard({ task, onOpen }: { task: TaskItem; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `task-${task.id}` });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} onClick={onOpen}
      style={{ opacity: isDragging ? 0 : 1 }} className="cursor-pointer">
      <TaskCard task={task} />
    </div>
  );
}

// ── Project Card ──────────────────────────────────────────────────────────────

/** Classe do problema — alimenta os filtros de cima do painel. */
type TipoAviso = "tarefa" | "rdo" | "data" | "arquitetura" | "visita";

/**
 * Um aviso no cartão. Além de dizer o que está errado, carrega a ação que
 * resolve: a pessoa não precisa abrir a obra para dar baixa numa etapa.
 */
type AvisoObra = {
  texto: string;
  tom: "red" | "amber";
  tipo: TipoAviso;
  acao?:
    | { kind: "concluir-data"; field: "finalDate" | "producaoFinalDate"; label: string; dias: number }
    | { kind: "ir"; href: string; rotulo: string };
};

/** O que a obra está pedindo agora — lido do cartão, sem abrir o projeto. */
type SinaisObra = {
  avisos: AvisoObra[];
  /** Todos os tipos presentes, inclusive os que não couberam nos 3 avisos. */
  tipos: Set<TipoAviso>;
  /** Pior tom encontrado — ordena a coluna com o problema na frente. */
  gravidade: 0 | 1 | 2; // 0 = sem problema, 1 = âmbar, 2 = vermelho
  iniciais: string[];
};

/**
 * Selo de aviso. Quando o aviso tem ação, ele é um botão: datas abrem o
 * "concluí hoje" ali mesmo, o resto leva para a tela que resolve.
 */
function SeloAviso({
  aviso, onConcluirData, onIr,
}: {
  aviso: AvisoObra;
  onConcluirData?: (field: "finalDate" | "producaoFinalDate") => void;
  onIr?: (href: string) => void;
}) {
  const cls = cn(
    "inline-flex items-center gap-1 text-[10px] font-semibold rounded-full px-1.5 py-0.5 border",
    aviso.tom === "red"
      ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800/40"
      : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800/40",
    aviso.acao && "hover:brightness-95 cursor-pointer",
  );

  // Impede que o clique no selo abra a obra ou inicie o arraste do cartão.
  const trava = (e: React.SyntheticEvent) => { e.stopPropagation(); };

  if (!aviso.acao) return <span className={cls}>{aviso.texto}</span>;

  if (aviso.acao.kind === "ir") {
    const { href } = aviso.acao;
    return (
      <button type="button" className={cls} onPointerDown={trava}
        onClick={(e) => { trava(e); onIr?.(href); }}>
        {aviso.texto}
      </button>
    );
  }

  const { field, label, dias } = aviso.acao;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cls} onPointerDown={trava} onClick={trava}>
          {aviso.texto}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3 space-y-2" onPointerDown={trava} onClick={trava}>
        <p className="text-xs text-muted-foreground">
          <strong className="text-foreground">{label}</strong> estava previsto para {dias === -1 ? "ontem" : `há ${-dias} dias`} e ainda não foi dado como concluído.
        </p>
        <Button size="sm" className="w-full h-8 text-xs gap-1.5"
          onClick={(e) => { trava(e); onConcluirData?.(field); }}>
          <CheckSquare className="h-3.5 w-3.5" />
          Concluí hoje
        </Button>
        <p className="text-[10px] text-muted-foreground">
          Se a data mudou, abra a obra e ajuste a previsão no Trilho de Fases.
        </p>
      </PopoverContent>
    </Popover>
  );
}

function ProjectCard({
  project, farol, sinais, isDragging = false, onConcluirData, onIr,
}: {
  project: ProjectItem;
  farol?: FarolLevel;
  sinais?: SinaisObra;
  isDragging?: boolean;
  onConcluirData?: (field: "finalDate" | "producaoFinalDate") => void;
  onIr?: (href: string) => void;
}) {
  const marco = dataDaFase(project);
  const diasMarco = marco ? daysFromToday(marco.data) : null;
  // Atrasada só enquanto a etapa não foi dada como concluída.
  const overdue = marco !== null && !marco.concluida && diasMarco !== null && diasMarco < 0;
  // A cor do cartão combina o farol com o atraso da data da fase: um projeto
  // pode estar com a data da fase vencida e o farol ainda verde (o farol olha
  // tarefas e prazo contratual, não a data de cada etapa). Vence o pior dos
  // dois — cartão que pede ação não pode parecer tranquilo.
  const nivel: FarolLevel = overdue ? "red" : (farol ?? "green");
  const meta = FAROL_META[nivel];
  const pedeAcao = nivel !== "green";
  // Sem farol calculado não há o que afirmar: o cartão fica neutro em vez de
  // mentir "em dia" em azul.
  const temCor = farol !== undefined || overdue;
  const pct = project.taskTotal > 0 ? Math.round((project.taskDone / project.taskTotal) * 100) : null;
  const nomesEquipe = (project.participants ?? [])
    .map((pt) => pt.memberName)
    .filter(Boolean)
    .join(", ");
  const diasParado = diasNaFase(project);
  const selo = seloTempoNaFase(project);
  return (
    <div
      data-testid={`kanban-card-project-${project.id}`}
      title={temCor ? `${meta.label}: ${sinais?.avisos.map((a) => a.texto).join(" · ") || "sem pendências"}` : undefined}
      className={cn(
        "rounded-lg p-3 space-y-2 shadow-sm select-none cursor-pointer",
        temCor ? meta.card : "bg-card border",
        isDragging ? "shadow-xl rotate-1 opacity-90 ring-2 ring-primary/30" : "hover:shadow-md transition-shadow",
      )}
    >
      {/* nome + farol */}
      <div className="flex items-start gap-2">
        {/* Com o cartão pintado, o ponto viraria redundante — fica só no
            cartão neutro, onde ainda é o único sinal da situação. */}
        {!temCor && farol && (
          <span
            className={cn("h-2.5 w-2.5 rounded-full shrink-0 mt-1.5", meta.dot)}
            title={`Situação da obra: ${meta.label}`}
            aria-label={`Situação da obra: ${meta.label}`}
          />
        )}
        {pedeAcao && (
          <span
            className={cn("shrink-0 mt-0.5", nivel === "red" ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400")}
            aria-label={`Situação da obra: ${meta.label}`}
          >
            <AlertCircle className="h-4 w-4" />
          </span>
        )}
        <p className="text-sm font-medium leading-snug flex-1">{project.name}</p>
        <span title="Arraste para mudar a fase da obra" className="shrink-0 mt-0.5">
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </span>
      </div>

      {/* o que esta obra está pedindo agora */}
      {sinais && sinais.avisos.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {sinais.avisos.map((a) => (
            <SeloAviso key={a.texto} aviso={a} onConcluirData={onConcluirData} onIr={onIr} />
          ))}
        </div>
      )}

      {/* data da fase — com o nome da data, não só o número */}
      {marco && (
        <div className="flex items-baseline justify-between gap-2 border-t pt-1.5">
          <span className="text-[10px] text-muted-foreground">{marco.rotulo}</span>
          <span
            className={cn(
              "flex items-center gap-1 text-[11px] tabular-nums font-medium",
              overdue ? "text-red-600" : marco.concluida ? "text-emerald-600" : "text-foreground",
            )}
            title={
              marco.concluida
                ? `${marco.rotulo}: etapa já concluída`
                : overdue
                  ? `${marco.rotulo}: previsto para ${formatDate(marco.data)}, ${-(diasMarco ?? 0)} dia(s) de atraso`
                  : `${marco.rotulo}: previsto para ${formatDate(marco.data)}`
            }
          >
            {overdue && <AlertCircle className="h-3 w-3" />}
            {marco.concluida && <CheckSquare className="h-3 w-3" />}
            {formatDate(marco.data)}
            {overdue && <span className="font-normal">({-(diasMarco ?? 0)}d)</span>}
          </span>
        </div>
      )}

      {/* progresso das tarefas */}
      {pct !== null && (
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10px] text-muted-foreground">Tarefas concluídas</span>
            <span className="text-[11px] text-muted-foreground tabular-nums font-medium">
              {project.taskDone} de {project.taskTotal}
            </span>
          </div>
          <div className="h-1 w-full rounded-full bg-muted overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {/* rodapé: material, tempo parado e quem está na obra */}
      <div className="flex items-center gap-2 pt-0.5">
        {/* Card aging: em fase de espera o número esquenta; em fase de
            trabalho é só informação. */}
        {selo !== null && (
          <span
            className={cn("inline-flex items-center gap-1 text-[10px] font-medium", tomTempoNaFase(project.status, diasParado, project))}
            title={
              ehFaseDeRisco(project.status)
                ? `${FASES_DE_RISCO[project.status].frase} — ${rotuloUteis(uteisNaFase(project) ?? 0)} corridos de um limite de ${rotuloUteis(FASES_DE_RISCO[project.status].limiteUteis)}`
                : `nesta fase há ${diasParado} dia(s)`
            }
          >
            <Clock className="h-3 w-3" />
            {selo}
          </span>
        )}
        {project.materialType && (
          <span
            className="inline-flex items-center gap-1 text-[10px] text-muted-foreground"
            title={`Material da obra: ${project.materialType === "madeira" ? "Madeira" : "Alumínio"}`}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", project.materialType === "madeira" ? "bg-amber-600" : "bg-sky-600")} />
            {project.materialType === "madeira" ? "Madeira" : "Alumínio"}
          </span>
        )}
        {sinais && sinais.iniciais.length > 0 && (
          <span className="ml-auto flex items-center gap-1" title={`Equipe na obra: ${nomesEquipe}`}>
            <span className="text-[10px] text-muted-foreground">Equipe</span>
            <span className="flex -space-x-1.5">
              {sinais.iniciais.slice(0, 3).map((ini, i) => (
                <span key={i} className="h-5 w-5 rounded-full bg-muted border border-background grid place-items-center text-[9px] font-semibold text-muted-foreground">
                  {ini}
                </span>
              ))}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

function DraggableProjectCard({
  project, farol, sinais, onOpen, onConcluirData, onIr,
}: {
  project: ProjectItem;
  farol?: FarolLevel;
  sinais?: SinaisObra;
  onOpen: () => void;
  onConcluirData: (field: "finalDate" | "producaoFinalDate") => void;
  onIr: (href: string) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `project-${project.id}` });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={{ opacity: isDragging ? 0 : 1 }}
      onClick={onOpen}
    >
      <ProjectCard project={project} farol={farol} sinais={sinais}
        onConcluirData={onConcluirData} onIr={onIr} />
    </div>
  );
}

// ── New Task Dialog ───────────────────────────────────────────────────────────

const newTaskSchema = z.object({
  title:       z.string().min(1, "Título obrigatório"),
  description: z.string().optional(),
  projectId:   z.string().min(1, "Projeto obrigatório"),
  assignedTo:  z.string().optional(),
  priority:    z.enum(["low", "medium", "high"]),
  dueDate:     z.string().optional(),
});

function NewTaskDialog({ open, defaultStatus, onOpenChange }: {
  open: boolean; defaultStatus: TaskStatus; onOpenChange: (v: boolean) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: projects } = useListProjects();
  const { data: members }  = useListMembers();
  const createTask = useCreateTask();
  const form = useForm<z.infer<typeof newTaskSchema>>({
    resolver: zodResolver(newTaskSchema),
    defaultValues: { title: "", description: "", projectId: "", assignedTo: "", priority: "medium", dueDate: "" },
  });

  function onSubmit(values: z.infer<typeof newTaskSchema>) {
    createTask.mutate({ data: {
      title: values.title, description: values.description || undefined,
      projectId: Number(values.projectId),
      assignedTo: values.assignedTo && values.assignedTo !== "none" ? Number(values.assignedTo) : undefined,
      priority: values.priority, status: defaultStatus,
      dueDate: values.dueDate || undefined,
    }}, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
        toast({ title: "Tarefa criada com sucesso." });
        form.reset(); onOpenChange(false);
      },
      onError: () => toast({ title: "Erro ao criar tarefa.", variant: "destructive" }),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nova Tarefa</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem><FormLabel>Título</FormLabel>
                <FormControl><Input data-testid="input-task-title" {...field} /></FormControl>
                <FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem><FormLabel>Descrição</FormLabel>
                <FormControl><Textarea rows={2} {...field} /></FormControl></FormItem>
            )} />
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="projectId" render={({ field }) => (
                <FormItem><FormLabel>Projeto</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger data-testid="select-project"><SelectValue placeholder="Selecione" /></SelectTrigger></FormControl>
                    <SelectContent>{projects?.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}</SelectContent>
                  </Select><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="priority" render={({ field }) => (
                <FormItem><FormLabel>Prioridade</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger data-testid="select-priority"><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="low">Baixa</SelectItem>
                      <SelectItem value="medium">Normal</SelectItem>
                      <SelectItem value="high">Alta</SelectItem>
                    </SelectContent>
                  </Select></FormItem>
              )} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="assignedTo" render={({ field }) => (
                <FormItem><FormLabel>Responsável</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger data-testid="select-assignee"><SelectValue placeholder="Nenhum" /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      {members?.map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>)}
                    </SelectContent>
                  </Select></FormItem>
              )} />
              <FormField control={form.control} name="dueDate" render={({ field }) => (
                <FormItem><FormLabel>Prazo</FormLabel>
                  <FormControl><Input type="date" data-testid="input-due-date" {...field} /></FormControl></FormItem>
              )} />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit" disabled={createTask.isPending} data-testid="button-create-task">
                {createTask.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Criar
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ── Inline Task Composer ──────────────────────────────────────────────────────

/**
 * Criar tarefa sem sair do quadro: título, Enter, e o campo continua aberto
 * para a próxima. O diálogo completo fica para quando houver prazo e
 * responsável a definir.
 */
function ComposerTarefa({
  status, projetoFixo, projetos, onFechar,
}: {
  status: TaskStatus;
  projetoFixo: number | null;
  projetos: ProjectItem[] | undefined;
  onFechar: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createTask = useCreateTask();
  const [titulo, setTitulo] = useState("");
  const [projetoId, setProjetoId] = useState<string>(
    projetoFixo ? String(projetoFixo) : localStorage.getItem("ulimax:ultimo-projeto") ?? "",
  );

  const alvo = projetoFixo ?? (projetoId ? Number(projetoId) : null);

  function criar() {
    const t = titulo.trim();
    if (!t || !alvo) return;
    setTitulo("");
    localStorage.setItem("ulimax:ultimo-projeto", String(alvo));
    createTask.mutate({ data: { title: t, projectId: alvo, status, priority: "medium" } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() }),
      onError: () => {
        setTitulo(t);
        toast({ title: "Erro ao criar tarefa.", variant: "destructive" });
      },
    });
  }

  return (
    <div className="bg-card border rounded-lg p-2 space-y-2 shadow-sm">
      <Textarea
        autoFocus
        rows={2}
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); criar(); }
          if (e.key === "Escape") onFechar();
        }}
        placeholder="O que precisa ser feito?"
        className="text-sm resize-none min-h-0 py-1.5"
        data-testid={`composer-tarefa-${status}`}
      />
      {!projetoFixo && (
        <Select value={projetoId} onValueChange={setProjetoId}>
          <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Em qual obra?" /></SelectTrigger>
          <SelectContent>
            {projetos?.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      <div className="flex items-center gap-1.5">
        <Button size="sm" className="h-7 text-xs flex-1" onClick={criar}
          disabled={!titulo.trim() || !alvo || createTask.isPending}>
          Adicionar
        </Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs px-2 text-muted-foreground" onClick={onFechar}>
          Fechar
        </Button>
      </div>
      {!alvo && <p className="text-[10px] text-muted-foreground">Escolha a obra para poder salvar.</p>}
    </div>
  );
}

// ── Tasks Board ───────────────────────────────────────────────────────────────

function TasksBoard() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [filterProject, setFilterProject] = useState<string>("all");
  const [filterMaterial, setFilterMaterial] = useState<string>("all");
  const [activeTask, setActiveTask] = useState<TaskItem | null>(null);
  const [detailTask, setDetailTask] = useState<TaskItem | null>(null);
  const [dialog, setDialog] = useState<{ open: boolean; status: TaskStatus }>({ open: false, status: "todo" });
  // Coluna com o campo de criação em linha aberto
  const [composer, setComposer] = useState<TaskStatus | null>(null);
  // Evita o "clique fantasma" que dispara logo após soltar um cartão arrastado
  const draggedRecentlyRef = useRef(false);

  function openTask(t: TaskItem) {
    if (draggedRecentlyRef.current) return;
    setDetailTask(t);
  }

  const params = filterProject !== "all" ? { projectId: Number(filterProject) } : undefined;
  const { data: tasks, isLoading } = useListTasks(params, { query: { queryKey: getListTasksQueryKey(params) } });
  const { data: projects } = useListProjects();
  const updateTask = useUpdateTask();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  // Madeira e Alumínio são unidades diferentes — o filtro por material usa o
  // material do projeto de cada tarefa.
  const materialByProject = useMemo(
    () => new Map((projects ?? []).map((p) => [p.id, p.materialType])),
    [projects],
  );

  const tasksByColumn = useMemo(() => {
    const map: Record<TaskStatus, TaskItem[]> = { todo: [], in_progress: [], review: [], done: [] };
    tasks?.forEach((t) => {
      if (filterMaterial !== "all" && materialByProject.get(t.projectId) !== filterMaterial) return;
      if (map[t.status as TaskStatus]) map[t.status as TaskStatus].push(t);
    });
    return map;
  }, [tasks, filterMaterial, materialByProject]);

  function handleDragStart(e: DragStartEvent) {
    draggedRecentlyRef.current = true;
    const id = Number(String(e.active.id).replace("task-", ""));
    setActiveTask(tasks?.find((t) => t.id === id) ?? null);
  }

  function handleDragEnd(e: DragEndEvent) {
    setActiveTask(null);
    setTimeout(() => { draggedRecentlyRef.current = false; }, 150);
    const { active, over } = e;
    if (!over) return;
    const taskId = Number(String(active.id).replace("task-", ""));
    const newStatus = over.id as TaskStatus;
    const task = tasks?.find((t) => t.id === taskId);
    if (!task || task.status === newStatus) return;

    queryClient.setQueryData(getListTasksQueryKey(params), (old: TaskItem[] | undefined) =>
      old?.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t))
    );
    updateTask.mutate({ id: taskId, data: { status: newStatus } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() }),
      onError: () => {
        queryClient.invalidateQueries({ queryKey: getListTasksQueryKey(params) });
        toast({ title: "Erro ao mover tarefa.", variant: "destructive" });
      },
    });
  }

  if (isLoading) return <BoardSkeleton />;

  return (
    <>
      <div className="flex items-center gap-3 shrink-0">
        <Select value={filterProject} onValueChange={setFilterProject}>
          <SelectTrigger className="w-48" data-testid="select-filter-project">
            <SelectValue placeholder="Todos os projetos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os projetos</SelectItem>
            {projects?.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterMaterial} onValueChange={setFilterMaterial}>
          <SelectTrigger className="w-44" data-testid="select-filter-material">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Madeira e Alumínio</SelectItem>
            <SelectItem value="madeira">Madeira</SelectItem>
            <SelectItem value="aluminio">Alumínio</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={() => setDialog({ open: true, status: "todo" })} data-testid="button-new-task">
          <Plus className="h-4 w-4 mr-2" />Nova Tarefa
        </Button>
      </div>

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="flex gap-4 overflow-x-auto pb-6 flex-1">
          {TASK_COLUMNS.map((col) => (
            <KanbanColumn key={col.id} colId={col.id} label={col.label} color={col.color} bg={col.bg}
              count={tasksByColumn[col.id].length}
              onAdd={() => setComposer(col.id)}
              hideEmpty={composer === col.id}>
              {composer === col.id && (
                <ComposerTarefa
                  status={col.id}
                  projetoFixo={filterProject !== "all" ? Number(filterProject) : null}
                  projetos={projects}
                  onFechar={() => setComposer(null)}
                />
              )}
              {tasksByColumn[col.id].map((t) => <DraggableTaskCard key={t.id} task={t} onOpen={() => openTask(t)} />)}
            </KanbanColumn>
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 180, easing: "ease" }}>
          {activeTask ? <TaskCard task={activeTask} isDragging /> : null}
        </DragOverlay>
      </DndContext>

      <NewTaskDialog open={dialog.open} defaultStatus={dialog.status}
        onOpenChange={(v) => setDialog((s) => ({ ...s, open: v }))} />
      <TaskDetailPanel task={detailTask} open={detailTask !== null} onClose={() => setDetailTask(null)} />
    </>
  );
}

// ── Projects Board ────────────────────────────────────────────────────────────

export function ProjectsBoard() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [activeProject, setActiveProject] = useState<ProjectItem | null>(null);
  const [filterMaterial, setFilterMaterial] = useState<string>("all");
  // "Me mostre só o que está travado" — o painel inteiro responde a isto.
  const [foco, setFoco] = useState<"todos" | "problema" | TipoAviso>("todos");
  // Evita o "clique fantasma" que dispara logo após soltar um cartão arrastado
  const draggedRecentlyRef = useRef(false);

  const { data: projects, isLoading } = useListProjects();
  const { data: allTasks } = useListTasks();
  const { data: allVisits } = useListAllSiteVisits();
  const updateProject = useUpdateProject();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const healthMap = useMemo(
    () => computeHealthMap(projects ?? [], allTasks ?? []),
    [projects, allTasks]
  );

  // Um mapa de "o que esta obra está pedindo" por projeto: o cartão precisa
  // responder isso sem que ninguém abra o projeto.
  const sinaisMap = useMemo(() => {
    const hoje = new Date().toISOString().slice(0, 10);
    const map = new Map<number, SinaisObra>();

    const atrasadasPorObra = new Map<number, number>();
    for (const t of allTasks ?? []) {
      if (t.status === "done" || !t.dueDate || daysFromToday(t.dueDate) >= 0) continue;
      atrasadasPorObra.set(t.projectId, (atrasadasPorObra.get(t.projectId) ?? 0) + 1);
    }

    const rdoPorObra = new Map<number, number>();
    const visitaProxima = new Map<number, number>();
    for (const v of allVisits ?? []) {
      if (v.date <= hoje && !v.reportFileKey) {
        rdoPorObra.set(v.projectId, (rdoPorObra.get(v.projectId) ?? 0) + 1);
      }
      const d = daysFromToday(v.date);
      if (d >= 0) {
        const atual = visitaProxima.get(v.projectId);
        if (atual === undefined || d < atual) visitaProxima.set(v.projectId, d);
      }
    }

    for (const p of projects ?? []) {
      const avisos: AvisoObra[] = [];
      const atrasadas = atrasadasPorObra.get(p.id) ?? 0;
      if (atrasadas > 0) {
        avisos.push({
          texto: `${atrasadas} tarefa${atrasadas > 1 ? "s" : ""} atrasada${atrasadas > 1 ? "s" : ""}`,
          tom: "red", tipo: "tarefa",
          acao: { kind: "ir", href: `/tasks?vencidas=1&projeto=${p.id}`, rotulo: "Ver tarefas" },
        });
      }

      const rdos = rdoPorObra.get(p.id) ?? 0;
      if (rdos > 0) {
        avisos.push({
          texto: rdos === 1 ? "RDO pendente" : `${rdos} RDOs pendentes`,
          tom: "red", tipo: "rdo",
          acao: { kind: "ir", href: `/projects/${p.id}`, rotulo: "Anexar RDO" },
        });
      }

      for (const od of overdueObraDates(p)) {
        avisos.push({
          texto: `${od.label} há ${-od.days}d`,
          tom: "red", tipo: "data",
          acao: { kind: "concluir-data", field: od.field, label: od.label, dias: od.days },
        });
      }

      if (p.status === "em_aprovacao") {
        if (p.approvalStatus === "rejected") {
          avisos.push({
            texto: "Arquitetura reprovou", tom: "red", tipo: "arquitetura",
            acao: { kind: "ir", href: `/projects/${p.id}`, rotulo: "Ver o que pediram" },
          });
        } else if (!p.approvalStatus) {
          avisos.push({
            texto: "Aguardando arquitetura", tom: "amber", tipo: "arquitetura",
            acao: { kind: "ir", href: `/projects/${p.id}`, rotulo: "Registrar decisão" },
          });
        }
      }

      const dVisita = visitaProxima.get(p.id);
      if (dVisita !== undefined && dVisita <= 2) {
        avisos.push({
          texto: dVisita === 0 ? "Visita hoje" : dVisita === 1 ? "Visita amanhã" : `Visita em ${dVisita}d`,
          tom: "amber", tipo: "visita",
          acao: { kind: "ir", href: "/obra?tab=visitas", rotulo: "Ver agenda" },
        });
      }

      const iniciais = (p.participants ?? [])
        .map((pt) => (pt.memberName ?? "").trim())
        .filter(Boolean)
        .map((nome) => nome.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase());

      const tipos = new Set(avisos.map((a) => a.tipo));
      const gravidade: SinaisObra["gravidade"] = avisos.some((a) => a.tom === "red")
        ? 2
        : avisos.length > 0
          ? 1
          : 0;

      // Vermelho primeiro: o cartão só mostra 3 selos e o que trava a obra
      // precisa estar entre eles.
      const ordenados = [...avisos].sort((a, b) => (a.tom === b.tom ? 0 : a.tom === "red" ? -1 : 1));

      map.set(p.id, { avisos: ordenados.slice(0, 3), tipos, gravidade, iniciais });
    }
    return map;
  }, [projects, allTasks, allVisits]);

  // Resumo do topo: quantas obras cada problema está travando. É a resposta
  // para "por onde eu começo?" sem ler os seis blocos de coluna.
  const resumo = useMemo(() => {
    const base = { comProblema: 0, tarefa: 0, rdo: 0, data: 0, arquitetura: 0 };
    for (const p of projects ?? []) {
      if (filterMaterial !== "all" && p.materialType !== filterMaterial) continue;
      const s = sinaisMap.get(p.id);
      if (!s || s.gravidade === 0) continue;
      base.comProblema += 1;
      if (s.tipos.has("tarefa")) base.tarefa += 1;
      if (s.tipos.has("rdo")) base.rdo += 1;
      if (s.tipos.has("data")) base.data += 1;
      if (s.tipos.has("arquitetura")) base.arquitetura += 1;
    }
    return base;
  }, [projects, sinaisMap, filterMaterial]);

  const projectsByColumn = useMemo(() => {
    const map: Record<ProjectStatusId, ProjectItem[]> = {
      a_iniciar: [], em_projeto: [], em_aprovacao: [], em_implantacao: [],
      em_producao: [], aguardando_instalacao: [], em_instalacao: [],
    };
    projects?.forEach((p) => {
      if (filterMaterial !== "all" && p.materialType !== filterMaterial) return;
      const s = sinaisMap.get(p.id);
      if (foco === "problema" && (!s || s.gravidade === 0)) return;
      if (foco !== "todos" && foco !== "problema" && !s?.tipos.has(foco)) return;
      if (map[p.status as ProjectStatusId]) map[p.status as ProjectStatusId].push(p);
    });
    // Dentro da coluna, quem está pegando fogo vem primeiro; depois o prazo
    // mais apertado.
    for (const col of Object.keys(map) as ProjectStatusId[]) {
      map[col].sort((a, b) => {
        const ga = sinaisMap.get(a.id)?.gravidade ?? 0;
        const gb = sinaisMap.get(b.id)?.gravidade ?? 0;
        if (ga !== gb) return gb - ga;
        return (a.endDate ?? "9999-12-31").localeCompare(b.endDate ?? "9999-12-31");
      });
    }
    return map;
  }, [projects, filterMaterial, sinaisMap, foco]);

  function openProject(id: number) {
    if (draggedRecentlyRef.current) return;
    navigate(`/projects/${id}`);
  }

  /**
   * Dá baixa numa etapa direto do cartão: grava a data final de hoje. É a
   * informação que mais fica para trás no sistema — fazer isso custar um
   * clique é o que mantém o painel confiável.
   */
  function concluirData(projectId: number, field: "finalDate" | "producaoFinalDate") {
    const hoje = new Date().toISOString().slice(0, 10);
    const rotulo = field === "finalDate" ? "Fim do projeto" : "Fim da produção";
    const anterior = queryClient.getQueryData<ProjectItem[]>(getListProjectsQueryKey());

    queryClient.setQueryData(getListProjectsQueryKey(), (old: ProjectItem[] | undefined) =>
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

  function endDragCleanup() {
    setActiveProject(null);
    setTimeout(() => { draggedRecentlyRef.current = false; }, 150);
  }

  function handleDragStart(e: DragStartEvent) {
    draggedRecentlyRef.current = true;
    const id = Number(String(e.active.id).replace("project-", ""));
    setActiveProject(projects?.find((p) => p.id === id) ?? null);
  }

  function handleDragCancel() {
    endDragCleanup();
  }

  function handleDragEnd(e: DragEndEvent) {
    endDragCleanup();
    const { active, over } = e;
    if (!over) return;
    const projectId = Number(String(active.id).replace("project-", ""));
    const newStatus = over.id as ProjectStatusId;
    const project = projects?.find((p) => p.id === projectId);
    if (!project || project.status === newStatus) return;

    const previous = queryClient.getQueryData<ProjectItem[]>(getListProjectsQueryKey());
    queryClient.setQueryData(getListProjectsQueryKey(), (old: ProjectItem[] | undefined) =>
      old?.map((p) => (p.id === projectId ? { ...p, status: newStatus } : p))
    );
    updateProject.mutate({ id: projectId, data: { status: newStatus } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
      onError: () => {
        queryClient.setQueryData(getListProjectsQueryKey(), previous);
        queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
        toast({ title: "Erro ao mover projeto.", variant: "destructive" });
      },
    });
  }

  if (isLoading) return <BoardSkeleton />;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex flex-wrap items-center gap-2 shrink-0 mb-3">
        {/* Por onde começar: cada chip filtra o painel para aquele problema. */}
        {([
          ["todos",       "Todas as obras", null],
          ["problema",    "Com problema",   resumo.comProblema],
          ["data",        "Datas vencidas", resumo.data],
          ["tarefa",      "Tarefas atrasadas", resumo.tarefa],
          ["rdo",         "RDO pendente",   resumo.rdo],
          ["arquitetura", "Arquitetura",    resumo.arquitetura],
        ] as const).map(([id, rotulo, n]) => {
          const ativo = foco === id;
          const vazio = n === 0;
          return (
            <button
              key={id}
              type="button"
              disabled={vazio}
              onClick={() => setFoco(id)}
              data-testid={`chip-foco-${id}`}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                ativo
                  ? "border-primary bg-primary text-primary-foreground"
                  : vazio
                    ? "border-border/60 text-muted-foreground/50 cursor-default"
                    : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {rotulo}
              {n !== null && (
                <span className={cn(
                  "tabular-nums rounded-full px-1.5 text-[10px] font-bold",
                  ativo ? "bg-primary-foreground/20" : vazio ? "" : "bg-muted",
                )}>
                  {n}
                </span>
              )}
            </button>
          );
        })}

        <Select value={filterMaterial} onValueChange={setFilterMaterial}>
          <SelectTrigger className="w-44 ml-auto" data-testid="select-filter-material-projetos">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Madeira e Alumínio</SelectItem>
            <SelectItem value="madeira">Madeira</SelectItem>
            <SelectItem value="aluminio">Alumínio</SelectItem>
          </SelectContent>
        </Select>
      </div>
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
      <div className="flex gap-4 overflow-x-auto pb-6 flex-1">
        {PROJECT_COLUMNS.map((col) => (
          <KanbanColumn key={col.id} colId={col.id} label={col.label} color={col.color} bg={col.bg}
            count={projectsByColumn[col.id].length} onAdd={() => navigate("/projects?create=1")}
            emptyLabel={foco === "todos" ? "Solte aqui" : "Nada aqui"}>
            {projectsByColumn[col.id].map((p) => (
              <DraggableProjectCard
                key={p.id}
                project={p}
                farol={healthMap.get(p.id)?.level}
                sinais={sinaisMap.get(p.id)}
                onOpen={() => openProject(p.id)}
                onConcluirData={(field) => concluirData(p.id, field)}
                onIr={(href) => navigate(href)}
              />
            ))}
          </KanbanColumn>
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: "ease" }}>
        {activeProject ? <ProjectCard project={activeProject} farol={healthMap.get(activeProject.id)?.level} isDragging /> : null}
      </DragOverlay>
    </DndContext>
    </div>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function BoardSkeleton() {
  return (
    <div className="flex gap-4 overflow-x-auto pb-4 flex-1">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="min-w-[260px] w-[260px] space-y-3">
          <Skeleton className="h-10 rounded-lg" />
          {[1, 2, 3].map((j) => <Skeleton key={j} className="h-28 rounded-lg" />)}
        </div>
      ))}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
// Hub "Trabalho": lista, quadro e linha do tempo numa tela só — antes eram duas
// páginas de menu (Tarefas e Kanban) para os mesmos dados. A aba ativa vem da
// URL (?tab=), então deep-links como /tasks?vencidas=1 caem na Lista filtrada.

const TRABALHO_TABS = ["lista", "quadro", "fases", "linha"];

export default function Trabalho() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const raw = params.get("tab") ?? "lista";
  const tab = TRABALHO_TABS.includes(raw) ? raw : "lista";

  function goTab(v: string) {
    params.set("tab", v);
    navigate(`/tasks?${params.toString()}`);
  }

  return (
    <div className="flex flex-col gap-3 h-full">
      <div className="shrink-0">
        <h1 className="text-2xl font-bold tracking-tight">Trabalho</h1>
        <p className="text-muted-foreground text-sm mt-0.5">Tarefas e projetos — em lista, quadro ou linha do tempo.</p>
      </div>
      <Tabs value={tab} onValueChange={goTab} className="flex flex-col flex-1 min-h-0">
        <TabsList className="grid w-full grid-cols-4 shrink-0">
          <TabsTrigger value="lista" className="gap-1.5" data-testid="button-trabalho-lista">
            <CheckSquare className="h-3.5 w-3.5" /> Lista
          </TabsTrigger>
          <TabsTrigger value="quadro" className="gap-1.5" data-testid="button-kanban-tarefas">
            <Columns3 className="h-3.5 w-3.5" /> Tarefas
          </TabsTrigger>
          <TabsTrigger value="fases" className="gap-1.5" data-testid="button-kanban-projetos">
            <Briefcase className="h-3.5 w-3.5" /> Fases dos Projetos
          </TabsTrigger>
          <TabsTrigger value="linha" className="gap-1.5">
            <GanttChartSquare className="h-3.5 w-3.5" /> Linha do Tempo
          </TabsTrigger>
        </TabsList>
        <TabsContent value="lista" className="flex-1 min-h-0 mt-3 overflow-y-auto">
          <Tasks embedded />
        </TabsContent>
        <TabsContent value="quadro" className="flex-1 min-h-0 mt-3 data-[state=active]:flex data-[state=active]:flex-col">
          <TasksBoard />
        </TabsContent>
        <TabsContent value="fases" className="flex-1 min-h-0 mt-3 data-[state=active]:flex data-[state=active]:flex-col">
          <ProjectsBoard />
        </TabsContent>
        <TabsContent value="linha" className="flex-1 min-h-0 mt-3 data-[state=active]:flex data-[state=active]:flex-col">
          <GanttView asTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
