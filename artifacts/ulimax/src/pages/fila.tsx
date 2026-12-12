import { useMemo } from "react";
import { useLocation, Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListAllSiteVisits,
  useListProjects,
  useListTasks,
  useListMembers,
  useListAssistenciaTecnica,
  useListSampleControls,
  useUpdateProject,
  useUpdateTask,
  getListProjectsQueryKey,
  getListTasksQueryKey,
} from "@workspace/api-client-react";
import type { Project, Task } from "@workspace/api-client-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  esperaDemais, excedenteUteis, uteisNaFase, rotuloUteis, FASES_DE_RISCO,
} from "@/lib/fase-parada";
import { Button } from "@/components/ui/button";
import {
  MapPin, FileText, CalendarClock, Users, ClipboardList, MessageCircle,
  Wrench, FlaskConical, CalendarPlus, HardHat, PartyPopper, CheckSquare,
  ChevronRight, CheckCircle2, XCircle, Hourglass, Ruler, PencilRuler,
  ListChecks, Eye, Briefcase, PackageCheck, FileSignature, Truck,
} from "lucide-react";
import { VisitRdoActions } from "@/components/visit-rdo-actions";
import { NewVisitDialog } from "@/components/new-visit-dialog";
import { useAppUser, useCanEdit } from "@/hooks/useAppUser";
import { useEffectiveRole } from "@/hooks/useViewAs";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { daysFromToday } from "@/lib/project-health";
import { overdueObraDates } from "@/lib/obra-dates";

// ── O que fazer ──────────────────────────────────────────────────────────────
// A FILA ÚNICA do sistema. Antes a mesma pergunta — "o que eu preciso fazer?" —
// era respondida por quatro telas com regras diferentes: Meu dia na obra (aba
// do hub de obras), "Precisa de você" da Prancheta, "Onde focar agora" do
// Dashboard e o Meu Dia. Quatro implementações da mesma ideia é o que fazia
// ninguém saber onde olhar. Agora é UMA tela para todos os papéis: o que muda
// é a FONTE, não o formato.
//
//   minhas tarefas  → todo mundo que está cadastrado como membro
//   campo           → gestor e gestor de obras (visitas, RDO, AT, amostras…)
//   projeto/desenho → gestor, projetista e projetista gestor
//   cobrança        → gestor e gestor de obras (quem cobra terceiros e equipe)
//
// Cada linha começa pelo VERBO da ação, diz onde e por quê, e traz o botão que
// resolve sem sair da fila. Três blocos, na ordem em que o dia acontece.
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
  /** Onde: obra, cliente, pessoa ou o título da tarefa. */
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
    id: "hoje", label: "Para hoje", hint: "é hoje — não dá para empurrar",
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

// Subtítulo por papel: a fila é a mesma, a fonte é diferente — dizer isso
// evita a dúvida "por que eu não vejo o que o outro vê?".
const SUBTITULO: Record<string, string> = {
  gestor: "Tudo que pede ação na empresa — campo, projeto, equipe e as suas tarefas.",
  gestor_obras: "O que pede ação no campo — visitas, RDOs, instalações, assistências e cobranças.",
  projetista_gestor: "O que pede ação no projeto — desenhos, aprovações e as suas tarefas.",
  executor: "O que pede ação nos seus projetos e nas suas tarefas.",
  observador: "Você tem acesso de leitura — acompanhe as obras no painel.",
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

/** Em que bloco cai uma pendência a partir dos dias até o prazo. */
function blocoPorDias(d: number): Bloco {
  if (d < 0) return "atrasado";
  if (d === 0) return "hoje";
  return "programar";
}

// Cobrança pronta para o WhatsApp — sem número salvo, o gestor escolhe o contato.
function whatsappUrl(t: Task): string {
  const nome = t.responsibleExternal ?? "";
  const prazo = t.dueDate ? ` Prazo: ${t.dueDate.split("-").reverse().join("/")}.` : "";
  const obra = t.projectName ? ` (obra: ${t.projectName})` : "";
  const msg = `Olá${nome ? `, ${nome}` : ""}! Passando para acompanhar: "${t.title}"${obra}.${prazo}`;
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export default function Fila() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canEdit = useCanEdit();
  const { data: me } = useAppUser();
  const papel = useEffectiveRole() ?? me?.role ?? "executor";
  const updateProject = useUpdateProject();
  const updateTask = useUpdateTask();

  const { data: visits, isLoading: l1 } = useListAllSiteVisits();
  const { data: projects, isLoading: l2 } = useListProjects();
  const { data: tasks, isLoading: l3 } = useListTasks();
  const { data: members } = useListMembers();
  const { data: assistencias } = useListAssistenciaTecnica();
  const { data: amostras } = useListSampleControls();

  // Quem vê o quê. A fila é a mesma; a fonte muda com o papel.
  const verCampo = papel === "gestor" || papel === "gestor_obras";
  const verProjeto = papel === "gestor" || papel === "executor" || papel === "projetista_gestor";
  const verCobranca = papel === "gestor" || papel === "gestor_obras";
  const soMeusProjetos = papel === "executor";

  const meuMembroId = useMemo(() => {
    const email = (me?.email ?? "").toLowerCase();
    if (!email || !members) return null;
    return members.find((m) => m.email.toLowerCase() === email)?.id ?? null;
  }, [members, me]);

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

  /** Conclui a tarefa sem sair da fila — a ação que mais se repete no dia. */
  function concluirTarefa(taskId: number) {
    const anterior = queryClient.getQueryData<Task[]>(getListTasksQueryKey());
    queryClient.setQueryData(getListTasksQueryKey(), (old: Task[] | undefined) =>
      old?.map((t) => (t.id === taskId ? { ...t, status: "done" } : t)),
    );
    updateTask.mutate({ id: taskId, data: { status: "done" } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
        toast({ title: "Tarefa concluída." });
      },
      onError: () => {
        queryClient.setQueryData(getListTasksQueryKey(), anterior);
        queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
        toast({ title: "Erro ao concluir a tarefa.", variant: "destructive" });
      },
    });
  }

  const acoes = useMemo(() => {
    const hoje = new Date().toISOString().slice(0, 10);
    const allVisits = visits ?? [];
    const allTasks = (tasks ?? []) as Task[];
    const out: Acao[] = [];

    const ativos = ((projects ?? []) as Project[]).filter((p) => !p.archived);
    // Endereço por projeto: a visita sabe o projeto, o endereço mora no projeto.
    const enderecoPorProjeto = new Map<number, string>();
    for (const p of ativos) {
      const e = p.endereco?.trim();
      if (e) enderecoPorProjeto.set(p.id, e);
    }
    // O projetista só responde pelos projetos em que ele é participante.
    const meusProjetos = soMeusProjetos && meuMembroId != null
      ? ativos.filter((p) => p.participants?.some((part) => part.memberId === meuMembroId))
      : ativos;

    // ════ MINHAS TAREFAS — vale para qualquer papel com membro cadastrado ════
    if (meuMembroId != null) {
      for (const t of allTasks) {
        if (t.status === "done" || t.assignedTo !== meuMembroId) continue;
        const d = t.dueDate ? daysFromToday(t.dueDate) : null;
        if (d !== null && d > PROX_DIAS) continue;
        // Tarefa sem prazo não some da fila: fica no fim de "Programar".
        out.push({
          key: `minha-${t.id}`,
          bloco: d === null ? "programar" : blocoPorDias(d),
          ordem: d ?? 900,
          icon: ListChecks, iconCls: "text-violet-500",
          verbo: "Concluir a tarefa",
          onde: t.title,
          porque: [t.projectName, t.dueDate ? `prazo ${fmtBr(t.dueDate)}` : "sem prazo"].filter(Boolean).join(" · "),
          badge: d === null ? "sem prazo" : atrasoLabel(d),
          tone: d === null ? "muted" : d < 0 ? "red" : d <= 1 ? "amber" : "muted",
          onOpen: () => navigate(t.projectId ? `/projects/${t.projectId}` : "/tasks"),
          action: canEdit ? (
            <span onClick={(e) => e.stopPropagation()}>
              <Button
                size="sm" variant="outline"
                className="h-7 gap-1 text-xs shrink-0"
                title="Marca esta tarefa como concluída"
                onClick={() => concluirTarefa(t.id)}
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Concluir
              </Button>
            </span>
          ) : undefined,
        });
      }
    }

    // ════ PROJETO / DESENHO — projetista, projetista gestor e gestor ════
    if (verProjeto) {
      for (const p of meusProjetos) {
        if (p.approvalStatus === "rejected") {
          out.push({
            key: `reprovado-${p.id}`,
            bloco: "atrasado", ordem: -9999,
            icon: XCircle, iconCls: "text-red-600",
            verbo: "Revisar o projeto",
            onde: p.name,
            porque: p.approvalNote ? `arquitetura reprovou: "${p.approvalNote}"` : "arquitetura reprovou, sem nota",
            badge: "reprovado", tone: "red",
            onOpen: () => navigate(`/projects/${p.id}`),
          });
          continue;
        }
        if (p.status === "em_projeto" && p.endDate && !p.finalDate) {
          const d = daysFromToday(p.endDate);
          if (d <= 3) {
            out.push({
              key: `desenho-${p.id}`,
              bloco: blocoPorDias(d), ordem: d,
              icon: PencilRuler, iconCls: "text-blue-600",
              verbo: "Concluir o desenho",
              onde: p.name,
              porque: `fim do projeto em ${fmtBr(p.endDate)} · conclua e avance a fase, ou ajuste a data`,
              badge: atrasoLabel(d), tone: d < 0 ? "red" : "amber",
              onOpen: () => navigate(`/projects/${p.id}`),
            });
            continue;
          }
        }
        if (p.status === "em_aprovacao" && p.approvalStatus !== "approved") {
          // Esperar o arquiteto é o atraso mais comum em esquadria. A ordem
          // cresce com o tempo parado: 60 dias nunca mais empata com 2 dias.
          const u = uteisNaFase(p);
          const demais = esperaDemais(p);
          out.push({
            key: `aprovacao-${p.id}`,
            bloco: demais ? "atrasado" : "programar",
            ordem: u !== null ? -u : 50,
            icon: Hourglass, iconCls: demais ? "text-amber-600" : "text-blue-500",
            verbo: "Cobrar a aprovação",
            onde: p.name,
            porque: u !== null
              ? `na arquitetura há ${rotuloUteis(u)}, sem resposta`
              : "desenho enviado à arquitetura e ainda sem resposta",
            badge: u !== null && u > 0 ? `${u}d úteis` : "aguardando",
            tone: demais ? "amber" : "muted",
            onOpen: () => navigate(`/projects/${p.id}`),
          });
          continue;
        }
        if (p.status === "a_iniciar" && p.medicaoDate) {
          const d = daysFromToday(p.medicaoDate);
          if (d < 0) {
            out.push({
              key: `medicao-${p.id}`,
              bloco: "atrasado", ordem: d,
              icon: Ruler, iconCls: "text-violet-600",
              verbo: "Fechar a medição",
              onde: p.name,
              porque: `medição foi em ${fmtBr(p.medicaoDate)} · avance a obra para Projeto`,
              badge: atrasoLabel(d), tone: "red",
              onOpen: () => navigate(`/projects/${p.id}`),
            });
          }
        }
      }

      // ── Tempo parado em fase de espera ──────────────────────────────────
      // "A Iniciar" e "Aguardando Instalação" são fases onde ninguém está
      // trabalhando — só se espera. Tempo aí é sempre dinheiro no chão, e era
      // invisível: projeto vendido e nunca medido saía do radar por completo
      // (não tem prazo contratual rodando ainda, então nada o cobrava).
      // A arquitetura tem a regra própria acima, com a cobrança da aprovação.
      for (const p of meusProjetos) {
        // Arquitetura e Implantação têm regra própria, com verbo próprio.
        if (p.status === "em_aprovacao" || p.status === "em_implantacao") continue;
        if (!esperaDemais(p)) continue;
        const u = uteisNaFase(p) ?? 0;
        const cfg = FASES_DE_RISCO[p.status];
        const ehMedicao = p.status === "a_iniciar";
        out.push({
          key: `parado-${p.id}`,
          bloco: "atrasado", ordem: -excedenteUteis(p),
          icon: ehMedicao ? Ruler : Truck,
          iconCls: "text-amber-600",
          verbo: ehMedicao ? "Marcar a medição" : "Destravar a instalação",
          onde: p.name,
          porque: `${cfg.frase} há ${rotuloUteis(u)} — limite ${cfg.limiteUteis}`,
          badge: `${u}d úteis`, tone: "amber",
          onOpen: () => navigate(`/projects/${p.id}`),
        });
      }

      // ── Prazo contratual ────────────────────────────────────────────────
      // Quatro cobranças que só existem porque o contrato é em dias úteis
      // contados da implantação até a entrega em obra.
      for (const p of meusProjetos) {
        // 1. Entrega vencida ou chegando. O único atraso que o cliente cobra.
        if (p.prazoEntregaDate && !p.entregaFinalDate) {
          const d = daysFromToday(p.prazoEntregaDate);
          if (d <= 20) {
            out.push({
              key: `entrega-prazo-${p.id}`,
              bloco: d < 0 ? "atrasado" : blocoPorDias(d),
              ordem: d < 0 ? d - 1000 : d,
              icon: PackageCheck, iconCls: d < 0 ? "text-red-600" : "text-amber-600",
              verbo: d < 0 ? "Entregar em obra — prazo vencido" : "Entregar em obra",
              onde: p.name,
              porque: `prazo contratual: ${fmtBr(p.prazoEntregaDate)}${
                p.producaoFinalDate ? " · produção já concluída" : " · produção ainda não concluída"
              }`,
              badge: atrasoLabel(d), tone: d < 0 ? "red" : "amber",
              onOpen: () => navigate(`/projects/${p.id}`),
            });
            continue;
          }
        }

        // 2. Implantação aberta.
        if (p.status === "em_implantacao" && !p.implantacaoFinalDate) {
          // A fase que mais merece relógio: depende só de informação entrando
          // no sistema, não de fábrica nem de terceiro.
          //
          // Com medição e assinatura feitas, o prazo contratual JÁ ESTÁ
          // correndo — cada dia parado aqui é um dia a menos para produzir, e
          // não um dia antes de começar a contar. Isso é mais urgente do que o
          // texto anterior dizia, não menos.
          const u = uteisNaFase(p);
          const cfg = FASES_DE_RISCO.em_implantacao;
          const demais = esperaDemais(p);
          const relogioCorrendo = !!p.medicaoDate && !!p.projetoAssinadoDate;
          const motivo = relogioCorrendo
            ? "o prazo contratual já está correndo · cada dia aqui é um dia a menos para produzir"
            : !p.medicaoDate && !p.projetoAssinadoDate
              ? "faltam a medição e a assinatura do projeto · sem elas o prazo não começa"
              : !p.projetoAssinadoDate
                ? "falta a assinatura do projeto · sem ela o prazo não começa"
                : "falta a medição · sem ela o prazo não começa";
          out.push({
            key: `implantacao-${p.id}`,
            bloco: demais ? "atrasado" : "programar",
            ordem: demais ? -1000 - excedenteUteis(p) : 40,
            icon: FileSignature, iconCls: demais ? "text-red-600" : "text-cyan-600",
            verbo: "Fechar a implantação",
            onde: p.name,
            porque: u !== null && u > 0
              ? `${rotuloUteis(u)} na implantação (limite ${cfg.limiteUteis}) · ${motivo}`
              : motivo,
            badge: demais ? `${u}d úteis` : relogioCorrendo ? "prazo correndo" : "prazo não começou",
            tone: demais ? "red" : "muted",
            onOpen: () => navigate(`/projects/${p.id}`),
          });
          continue;
        }

        // 3. Produto pronto e não entregue: aqui mora o risco silencioso,
        //    porque a fábrica cumpriu e o prazo continua correndo.
        if (p.producaoFinalDate && !p.entregaFinalDate && p.status !== "em_instalacao") {
          const d = -daysFromToday(p.producaoFinalDate);
          if (d >= 7) {
            out.push({
              key: `parado-fabrica-${p.id}`,
              bloco: "programar", ordem: 45,
              icon: Truck, iconCls: "text-amber-600",
              verbo: "Programar a entrega",
              onde: p.name,
              porque: `produto pronto há ${d} dias e ainda não entregue em obra`,
              badge: `${d}d pronto`, tone: "amber",
              onOpen: () => navigate(`/projects/${p.id}`),
            });
            continue;
          }
        }

        // 4. Sem prazo contratado: o projeto está fora de qualquer cobrança
        //    de prazo. Silencioso e perigoso — por isso aparece aqui.
        if (!p.prazoDiasUteis && p.status !== "a_iniciar" && p.status !== "em_instalacao") {
          out.push({
            key: `sem-prazo-${p.id}`,
            bloco: "programar", ordem: 90,
            icon: Hourglass, iconCls: "text-muted-foreground",
            verbo: "Informar o prazo contratado",
            onde: p.name,
            porque: "sem dias úteis de contrato, o sistema não cobra a entrega deste projeto",
            badge: "sem prazo", tone: "muted",
            onOpen: () => navigate(`/projects/${p.id}`),
          });
        }
      }
    }

    // ════ CAMPO — gestor de obras e gestor ════
    if (verCampo) {
      // Visitas de hoje: o compromisso do dia.
      for (const v of allVisits) {
        if (v.date !== hoje) continue;
        out.push({
          key: `visita-hoje-${v.id}`,
          bloco: "hoje", ordem: 0,
          icon: MapPin, iconCls: "text-violet-500",
          verbo: "Ir à obra",
          onde: v.projectName,
          // O endereço entra aqui porque é o que falta para sair do lugar:
          // "Ir à obra" sem dizer para onde não é uma instrução completa.
          porque: [
            v.objective,
            v.responsibleName && `com ${v.responsibleName}`,
            enderecoPorProjeto.get(v.projectId),
          ].filter(Boolean).join(" · ") || "visita agendada para hoje",
          badge: "hoje", tone: "amber",
          onOpen: () => navigate(`/projects/${v.projectId}`),
          action: (
            <span onClick={(e) => e.stopPropagation()}>
              <VisitRdoActions visit={v} projectId={v.projectId} canEdit={canEdit} />
            </span>
          ),
        });
      }

      // Assistência técnica marcada para hoje.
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

      // RDO da visita realizada: a visita só termina com o relatório.
      for (const v of allVisits) {
        if (v.date > hoje || v.reportFileKey) continue;
        const d = daysFromToday(v.date);
        out.push({
          key: `rdo-${v.id}`,
          bloco: blocoPorDias(d), ordem: d,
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

      // Data de etapa vencida: resolve com um clique, aqui mesmo.
      for (const p of ativos) {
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

      // Amostras: atrasada entra como atraso, a vencer entra em Programar.
      for (const s of amostras ?? []) {
        if (s.delivered) continue;
        const d = daysFromToday(s.deadline);
        if (d > PROX_DIAS) continue;
        out.push({
          key: `amostra-${s.id}`,
          bloco: blocoPorDias(d), ordem: d,
          icon: FlaskConical, iconCls: "text-violet-500",
          verbo: d < 0 ? "Entregar a amostra" : "Preparar a amostra",
          onde: s.projectName ?? s.requester,
          porque: `${s.samples} · prazo ${fmtBr(s.deadline)}${s.ready ? " · já está pronta" : ""}`,
          badge: atrasoLabel(d), tone: d < 0 ? "red" : "amber",
          onOpen: () => navigate("/obra?tab=operacao"),
        });
      }

      // Assistência aberta sem data: a ação é marcar com o cliente.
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

      // Obras que pedem visita e ainda não têm data marcada.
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
      for (const p of ativos) {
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
        const critico = since === undefined || since >= VISIT_INTERVAL * 2;
        out.push({
          key: `sugerida-${p.id}`,
          bloco: critico ? "atrasado" : "programar",
          ordem: -(since ?? 999),
          icon: CalendarPlus, iconCls: "text-amber-600",
          verbo: "Agendar a visita",
          onde: p.name,
          porque: `${contexto} · ${since === undefined ? "nunca visitada" : `última visita há ${since} dias`}`,
          badge: since === undefined ? "nunca visitada" : `há ${since} dias sem visita`,
          tone: critico ? "red" : "amber",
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

      // Instalação começando: preparar equipe e material antes do dia.
      for (const p of ativos) {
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
    }

    // ════ COBRANÇA — quem cobra terceiros e equipe ════
    if (verCobranca) {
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

      // Uma linha por pessoa: cobra-se a pessoa, não a tarefa. A própria
      // tarefa do gestor já entrou em "Minhas tarefas", então fica de fora.
      const porPessoa = new Map<string, { id: number | null; name: string; count: number; oldest: number }>();
      for (const t of allTasks) {
        if (t.status === "done" || !t.dueDate || t.responsibleExternal) continue;
        if (meuMembroId != null && t.assignedTo === meuMembroId) continue;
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
          verbo: pe.id == null ? "Dar responsável às tarefas" : "Cobrar a equipe",
          onde: pe.name,
          porque: `${pe.count} tarefa${pe.count !== 1 ? "s" : ""} vencida${pe.count !== 1 ? "s" : ""} · a mais antiga há ${pe.oldest} dias`,
          badge: atrasoLabel(-pe.oldest), tone: "red",
          onOpen: () => navigate(pe.id != null ? `/tasks?responsavel=${pe.id}&vencidas=1` : "/tasks?vencidas=1"),
        });
      }
    }

    out.sort((a, b) => a.ordem - b.ordem);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    visits, projects, tasks, assistencias, amostras, canEdit, navigate,
    verCampo, verProjeto, verCobranca, soMeusProjetos, meuMembroId,
  ]);

  if (l1 || l2 || l3) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 rounded-xl" />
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
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <ListChecks className="h-7 w-7 text-primary" />
          O que fazer
        </h1>
        <p className="text-muted-foreground mt-1">{SUBTITULO[papel] ?? SUBTITULO.executor}</p>
      </div>

      {papel === "observador" ? (
        <div className="bg-card rounded-xl border border-border px-4 py-12 text-center">
          <Eye className="h-8 w-8 text-muted-foreground/60 mx-auto mb-2" />
          <p className="text-sm font-medium text-foreground">Seu acesso é de leitura</p>
          <p className="text-xs text-muted-foreground mt-1 mb-4">
            Nenhuma ação é atribuída a você. Para acompanhar as obras, use o painel.
          </p>
          <Link href="/projects">
            <Button size="sm" variant="outline" className="gap-1.5">
              <Briefcase className="h-4 w-4" /> Ver as obras
            </Button>
          </Link>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {acoes.length === 0 ? (
              "Nada em aberto para você."
            ) : (
              <>
                <strong className="text-foreground">{acoes.length} {acoes.length === 1 ? "ação" : "ações"} em aberto</strong>
                {nHoje > 0 && <> · {nHoje} {nHoje === 1 ? "é" : "são"} para hoje</>}
                {nAtrasado > 0 && <> · <span className="text-red-600 font-medium">{nAtrasado} atrasada{nAtrasado !== 1 ? "s" : ""}</span></>}
                . Faça de cima para baixo.
              </>
            )}
          </p>

          <div className="bg-card rounded-xl border border-border overflow-hidden">
            {acoes.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <PartyPopper className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-medium text-foreground">Fila vazia</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Nada atrasado, nada para hoje e nada vencendo nos próximos {PROX_DIAS} dias.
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

          {/* As listas completas, para quando ele quiser ver um assunto por
              inteiro em vez de só o que pede ação. */}
          <p className="text-xs text-muted-foreground">
            Listas completas:{" "}
            <Link href="/projects" className="text-primary hover:underline font-medium">todas as obras</Link>
            {meuMembroId != null && (
              <>
                {" · "}
                <Link href={`/projects?equipe=${meuMembroId}`} className="text-primary hover:underline font-medium">minhas obras</Link>
              </>
            )}
            {verCampo && (
              <>
                {" · "}
                <Link href="/obra?tab=visitas" className="text-primary hover:underline font-medium">visitas</Link>
                {" · "}
                <Link href="/obra?tab=pendencias" className="text-primary hover:underline font-medium">pendências</Link>
                {" · "}
                <Link href="/obra?tab=operacao" className="text-primary hover:underline font-medium">operação</Link>
              </>
            )}
            {" · "}
            <Link href="/tasks" className="text-primary hover:underline font-medium">tarefas</Link>
          </p>
        </>
      )}
    </div>
  );
}
