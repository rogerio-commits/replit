import { useSearch, useLocation } from "wouter";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { HardHat, CalendarPlus } from "lucide-react";
import { NewVisitDialog } from "@/components/new-visit-dialog";
import { useObraTabCounts, type TabCount } from "@/hooks/useObraTabCounts";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/dica";
import ObraHoje from "./obra-hoje";
import ObraVisitas from "./obra-visitas";
import ObraPendencias from "./obra-pendencias";
import CentralObra from "./central-obra";

// ── Obra ─────────────────────────────────────────────────────────────────────
// Hub único da obra para o gestor de obras. A primeira aba responde "o que eu
// faço?"; as outras três respondem "como está cada assunto":
//   Hoje       = FILA ÚNICA de ações, cada linha começando pelo verbo
//   Visitas    = programação do mês confirmada + sugeridas aguardando confirmação
//   Pendências = tudo em que ele precisa atuar, dividido por assunto
//   Operação   = instalações, assistência técnica e amostras
// Cada aba mostra quantos itens pedem ação (vermelho = tem atraso) — sem isso
// o gestor ficava só em Visitas e não descobria o que esperava nas outras.
// A aba ativa vem da URL (?tab=) para os atalhos caírem no lugar.

const VALID = ["hoje", "visitas", "pendencias", "operacao"];
// Aba antiga (agenda) redireciona para a nova casa do conteúdo.
const LEGACY: Record<string, string> = { agenda: "visitas" };

function TabBadge({ c }: { c: TabCount }) {
  if (c.count === 0) return null;
  return (
    <span
      className={cn(
        "ml-1.5 min-w-[18px] rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums",
        c.urgent ? "bg-red-500 text-white" : "bg-amber-400 text-amber-950",
      )}
    >
      {c.count > 99 ? "99+" : c.count}
    </span>
  );
}

export default function Obra() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const raw = new URLSearchParams(search).get("tab") ?? "hoje";
  const mapped = LEGACY[raw] ?? raw;
  const tab = VALID.includes(mapped) ? mapped : "hoje";
  const counts = useObraTabCounts();

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <HardHat className="h-7 w-7 text-primary" />
            Meu dia na obra
          </h1>
          <p className="text-muted-foreground mt-1">A fila do que você tem para fazer — de cima para baixo.</p>
        </div>
        <NewVisitDialog
          trigger={
            <Dica texto="Agenda ou registra uma visita: escolha a obra, a data e o objetivo. Depois de realizada, anexe o RDO na linha da visita.">
              <Button className="shrink-0 gap-1.5">
                <CalendarPlus className="h-4 w-4" /> Nova visita
              </Button>
            </Dica>
          }
        />
      </div>

      <Tabs value={tab} onValueChange={(v) => navigate(`/obra?tab=${v}`)}>
        <TabsList className="grid w-full grid-cols-4 sm:max-w-xl">
          <TabsTrigger value="hoje">O que fazer</TabsTrigger>
          <TabsTrigger value="visitas">Visitas <TabBadge c={counts.visitas} /></TabsTrigger>
          <TabsTrigger value="pendencias">Pendências <TabBadge c={counts.pendencias} /></TabsTrigger>
          <TabsTrigger value="operacao">Operação <TabBadge c={counts.operacao} /></TabsTrigger>
        </TabsList>

        {/* Para que serve cada aba — a primeira é a fila, as outras são as listas completas. */}
        <p className="mt-2 text-xs text-muted-foreground">
          {tab === "hoje" && "Tudo que pede ação, numa fila só. As outras abas mostram cada assunto por inteiro."}
          {tab === "visitas" && "Programação do mês e obras que estão pedindo visita."}
          {tab === "pendencias" && "Cobranças, RDOs e datas de todas as obras — inclusive o que ainda não virou fila."}
          {tab === "operacao" && "Instalações, assistência técnica e amostras — o pós-visita da obra."}
        </p>

        <TabsContent value="hoje" className="mt-4"><ObraHoje /></TabsContent>
        <TabsContent value="visitas" className="mt-4"><ObraVisitas /></TabsContent>
        <TabsContent value="pendencias" className="mt-4"><ObraPendencias /></TabsContent>
        <TabsContent value="operacao" className="mt-4"><CentralObra embedded /></TabsContent>
      </Tabs>
    </div>
  );
}
