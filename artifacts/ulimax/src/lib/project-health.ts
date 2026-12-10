// Farol de projetos: verde/amarelo/vermelho calculado a partir das tarefas e
// datas do projeto. Regras simples e explicáveis — cada cor vem com o motivo
// em linguagem corrente, para o gestor bater o olho e saber onde agir.

import { daysFromToday } from "./datas";
import { esperaDemais, excedenteUteis, uteisNaFase, FASES_DE_RISCO, rotuloUteis } from "./fase-parada";

export type FarolLevel = "red" | "yellow" | "green";

export interface HealthTask {
  projectId: number;
  status: string;
  dueDate?: string | null;
  createdAt: string;
}

export interface HealthProject {
  id: number;
  status: string;
  endDate?: string | null;
  /** Prazo CONTRATUAL de entrega em obra, derivado pelo servidor. */
  prazoEntregaDate?: string | null;
  /** Entrega em obra realizada — quando existe, o relógio do contrato parou. */
  entregaFinalDate?: string | null;
  /** Desde quando está nesta fase, do histórico de fases (card aging). */
  faseDesdeDate?: string | null;
  /** Dias úteis parados na fase, contados pelo servidor. */
  diasUteisNaFase?: number | null;
  taskTotal?: number;
  taskDone?: number;
}

/**
 * O prazo que o farol deve julgar.
 *
 * Existem dois prazos no sistema e eles não têm o mesmo peso: o prazo
 * contratual de entrega em obra (o que o cliente cobra) e o fim estimado do
 * desenho (`endDate`, planejamento interno). Quando há contrato, é ele que
 * manda — e depois da entrega feita não há mais prazo a vencer, porque o
 * compromisso contratual já foi cumprido (instalação não tem prazo contratual).
 */
export function prazoQueConta(p: HealthProject): string | null {
  if (p.entregaFinalDate) return null;
  return p.prazoEntregaDate ?? p.endDate ?? null;
}

export interface ProjectHealth {
  level: FarolLevel;
  reasons: string[];
  overdue: number;
  dueSoon: number;
  stale: number;
}

/**
 * `card`: a cor do CARTÃO inteiro (Kanban), não de um chip.
 *
 * Verde fica neutro de propósito. Se tudo tem cor, nada tem cor — o que faz o
 * amarelo e o vermelho saltarem é justamente a maioria dos cartões ser cinza.
 * Por isso aqui só o que pede ação se pinta.
 *
 * A borda é mais forte que o fundo (`border-2`) porque o fundo precisa ficar
 * claro o bastante para o texto do cartão continuar legível nos dois temas.
 */
export const FAROL_META: Record<FarolLevel, { label: string; dot: string; chip: string; card: string; emoji: string }> = {
  red: {
    label: "Crítico", dot: "bg-red-500",
    chip: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800/40",
    card: "border-2 border-red-400 bg-red-50/70 dark:border-red-800 dark:bg-red-950/25",
    emoji: "🔴",
  },
  yellow: {
    label: "Atenção", dot: "bg-amber-400",
    chip: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800/40",
    card: "border-2 border-amber-500 bg-amber-100/80 dark:border-amber-500/80 dark:bg-amber-950/45",
    emoji: "🟡",
  },
  green: {
    label: "Em dia", dot: "bg-emerald-500",
    chip: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800/40",
    // Azul, e não verde: verde é a cor que o olho ignora, e o gestor pediu
    // para o "em dia" ser visível também. Borda de 1px contra os 2px do
    // amarelo e do vermelho — tem cor, mas não compete com quem pede ação.
    card: "border border-sky-400 bg-sky-50/80 dark:border-sky-700 dark:bg-sky-950/40",
    emoji: "🟢",
  },
};

// Reexportadas de `lib/datas` para não quebrar quem já importa daqui.
// A implementação mora lá porque `fase-parada` também precisa delas e o farol
// agora depende de `fase-parada` — sem isso, importação circular.
export { parseLocalDate, daysFromToday } from "./datas";

const STALE_DAYS = 7;
const DUE_SOON_DAYS = 3;

export function computeProjectHealth(project: HealthProject, projectTasks: HealthTask[]): ProjectHealth {
  if (project.status === "concluido") {
    return { level: "green", reasons: ["projeto concluído"], overdue: 0, dueSoon: 0, stale: 0 };
  }

  const open = projectTasks.filter((t) => t.status !== "done");
  let overdue = 0;
  let dueSoon = 0;
  let stale = 0;
  for (const t of open) {
    if (t.dueDate) {
      const d = daysFromToday(t.dueDate);
      if (d < 0) overdue++;
      else if (d <= DUE_SOON_DAYS) dueSoon++;
    }
    if (t.status === "todo" && -daysFromToday(t.createdAt) >= STALE_DAYS) stale++;
  }

  const reasons: string[] = [];
  let level: FarolLevel = "green";

  const prazo = prazoQueConta(project);
  const endDays = prazo ? daysFromToday(prazo) : null;
  const contratual = !!project.prazoEntregaDate && !project.entregaFinalDate;
  const total = project.taskTotal ?? projectTasks.length;
  const done = project.taskDone ?? projectTasks.filter((t) => t.status === "done").length;
  const pct = total > 0 ? Math.round((done / total) * 100) : null;

  if (overdue > 0) {
    level = "red";
    reasons.push(`${overdue} tarefa${overdue > 1 ? "s" : ""} atrasada${overdue > 1 ? "s" : ""}`);
  }
  if (endDays !== null && endDays < 0) {
    level = "red";
    reasons.push(
      contratual
        ? `entrega em obra vencida há ${Math.abs(endDays)}d (prazo contratual)`
        : `prazo do projeto vencido há ${Math.abs(endDays)}d`,
    );
  }
  if (level !== "red") {
    if (dueSoon > 0) {
      level = "yellow";
      reasons.push(`${dueSoon} tarefa${dueSoon > 1 ? "s" : ""} vence${dueSoon > 1 ? "m" : ""} em até 3 dias`);
    }
    if (stale > 0) {
      level = "yellow";
      reasons.push(`${stale} tarefa${stale > 1 ? "s" : ""} parada${stale > 1 ? "s" : ""} há ${STALE_DAYS}+ dias`);
    }
    // Prazo contratual chegando: avisa mesmo sem olhar o andamento das
    // tarefas, e com antecedência maior — produzir e entregar esquadria não
    // se resolve em três dias.
    if (contratual && endDays !== null && endDays >= 0 && endDays <= 15) {
      level = "yellow";
      reasons.push(`entrega em obra em ${endDays}d (prazo contratual)`);
    } else if (endDays !== null && endDays >= 0 && endDays <= 7 && pct !== null && pct < 70) {
      level = "yellow";
      reasons.push(`fim do projeto em ${endDays}d com ${pct}% concluído`);
    }
  }
  // Parado demais numa fase de ESPERA. Sem isto, um projeto travado 60 dias
  // na arquitetura, sem tarefa atrasada, ficava verde — e verde é exatamente
  // a cor que faz você não olhar.
  if (level !== "red" && esperaDemais(project)) {
    const cfg = FASES_DE_RISCO[project.status];
    const u = uteisNaFase(project);
    if (level === "green") level = "yellow";
    // Dobrar o limite da fase é vermelho. O limite é por fase: a Implantação
    // depende só de informação no sistema, então 5 úteis já é muito.
    if (u !== null && u > cfg.limiteUteis * 2) level = "red";
    reasons.push(
      u !== null
        ? `${rotuloUteis(u)} ${cfg.frase} (limite ${cfg.limiteUteis})`
        : cfg.frase,
    );
  }

  if (level === "green") reasons.push("sem pendências críticas");

  return { level, reasons, overdue, dueSoon, stale };
}

/**
 * Pontuação de atenção: quanto maior, mais urgente. Ordena o "Onde focar
 * agora" (Dashboard e Painel de Projetos). Deriva apenas do farol, do prazo
 * e da prioridade — assim a ordem nunca contradiz a cor exibida.
 */
export function attentionScore(
  project: HealthProject & { priority?: string | null },
  health: ProjectHealth,
): number {
  const base = health.level === "red" ? 1000 : health.level === "yellow" ? 500 : 0;
  let extra = health.overdue * 30;
  const prazo = prazoQueConta(project);
  const endDays = prazo ? daysFromToday(prazo) : null;
  // Atraso contratual pesa o dobro: é o único que o cliente cobra.
  const peso = project.prazoEntregaDate && !project.entregaFinalDate ? 10 : 5;
  if (endDays !== null && endDays < 0) extra += Math.min(300, -endDays * peso);
  extra += health.dueSoon * 10;
  // Tempo parado em fase de espera empurra para cima, continuamente: 60 dias
  // sempre vem antes de 20, independente do limiar que acende o aviso.
  // Quanto passou DO LIMITE DA FASE, não o tempo absoluto: 7 úteis na
  // Implantação (limite 5) é tão grave quanto 12 na arquitetura (limite 10).
  if (esperaDemais(project)) extra += Math.min(200, excedenteUteis(project) * 8);
  extra += health.stale * 8;
  if (project.priority === "high") extra += 40;
  // A parte variável fica sempre menor que o degrau entre níveis (500):
  // garante que 🟡 nunca pontua acima de 🔴, nem 🟢 acima de 🟡.
  return base + Math.min(499, extra);
}

/** Calcula o farol de todos os projetos de uma vez (tarefas agrupadas por projeto). */
export function computeHealthMap(projects: HealthProject[], tasks: HealthTask[]): Map<number, ProjectHealth> {
  const byProject = new Map<number, HealthTask[]>();
  for (const t of tasks) {
    const arr = byProject.get(t.projectId);
    if (arr) arr.push(t);
    else byProject.set(t.projectId, [t]);
  }
  const map = new Map<number, ProjectHealth>();
  for (const p of projects) map.set(p.id, computeProjectHealth(p, byProject.get(p.id) ?? []));
  return map;
}
