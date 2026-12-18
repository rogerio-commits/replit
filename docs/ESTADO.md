# Ulimax Projetos — Estado do Produto

> Documento de continuidade: o que o app é hoje, decisões tomadas e pendências.
> Atualizar junto com entregas grandes. Última atualização: 2026-12-08 (fila única `/fila` + menu enxuto).

## A fila única (`/fila`) — a tela inicial de todos

A mesma pergunta — *"o que eu preciso fazer?"* — era respondida por **quatro telas** com
regras diferentes: `meu-dia.tsx`, `prancheta.tsx` ("Precisa de você"), o radar "Onde focar
agora" do `dashboard.tsx` e a aba "O que fazer" do hub de obras. Quatro implementações da
mesma ideia é o que fazia ninguém saber onde olhar. Agora é **uma** tela (`pages/fila.tsx`):
o que muda por papel é a **FONTE**, não o formato.

EXTINTOS: `meu-dia.tsx`, `prancheta.tsx`, `obra-hoje.tsx`, `components/minhas-atividades.tsx`
(`/meu-dia` e `/prancheta` redirecionam para `/fila`).

Cada linha: **VERBO** da ação — onde (obra/cliente/pessoa/tarefa) · por quê · selo de prazo ·
botão que resolve sem sair da fila. Numeração corrida: a fila tem ordem.

| Bloco | O que entra |
|---|---|
| **Para hoje** | visita de hoje, AT agendada hoje, instalação que começa hoje, tarefa minha com prazo hoje |
| **Atrasado** | RDO faltando, data de etapa vencida sem a final, fornecedor em atraso, pessoa com tarefas vencidas, amostra/AT estourada, obra sem visita há 30d+, projeto reprovado, medição a fechar |
| **Programar** (7d) | amostra a preparar, instalação a montar, aprovação a cobrar, tarefa minha vencendo |

| Fonte | Quem vê |
|---|---|
| minhas tarefas | qualquer papel com membro cadastrado (match por e-mail) |
| campo (visita/RDO/AT/amostra/data/instalação) | gestor, gestor_obras |
| projeto/desenho (reprovado/desenho/aprovação/medição) | gestor, executor (só onde é participante), projetista_gestor |
| cobrança (fornecedor, equipe) | gestor, gestor_obras |

Ações na linha: **Concluir** (tarefa, otimista), **Concluí hoje** (grava `finalDate`/
`producaoFinalDate`, otimista), **Anexar RDO**, **Cobrar** (WhatsApp com mensagem pronta),
**Agendar** (visita). No pé: atalhos para as listas completas, incl. `/projects?equipe=<id>`
("minhas obras", herdou o lugar do "Meus projetos" da Prancheta).

Observador não tem ação atribuída: a fila mostra aviso de leitura e manda ao painel; a home
dele é `/projects`.

## Menu (2026-12-08)

O gestor via **10 itens no mesmo nível** — trabalho do dia disputando espaço com configuração
que se mexe uma vez por ano. Agora: o que se usa todo dia na superfície, o resto num grupo
**"Mais"** recolhido (lembra a escolha em `localStorage["ulimax:menu-mais"]`). **Nada foi
removido** — só saiu do caminho. Ajuda e Tour saíram do menu para o pé da lateral.

| Papel | Menu |
|---|---|
| **gestor** | O que fazer · Obras · Trabalho · Calendário · Equipe + *Mais* (Visitas e operação, Instalações, Dashboard, Pauta da reunião, Desempenho, Assistente, Templates, Campos personalizados, Automações, Acessos, Auditoria) |
| **gestor_obras** | O que fazer · Obras · Calendário + *Mais* (Visitas e operação, Instalações) |
| **projetista_gestor** | O que fazer · Obras · Trabalho · Calendário + *Mais* (Dashboard) |
| **executor (projetista)** | O que fazer · Obras · Calendário |
| **observador** | Obras · Calendário |

## Acessos (`/acessos`) — 2026-12-08

Log de quem entra no sistema, para o gestor saber se a pessoa está mesmo usando.
Fica no grupo **Mais** do menu do gestor (e no ⌘K); só gestor lê (`requireGestor`).

- **Tabela `access_log`** (schema `lib/db/src/schema/access-log.ts`): **uma linha por
  SESSÃO do Clerk**, não por requisição. `started_at` = a entrada; `last_seen_at` = a
  última vez que aquela sessão apareceu numa chamada. A sessão do Clerk dura dias, então
  uso diário contínuo gera UMA linha com `last_seen_at` avançando — é por isso que o número
  principal da tela é "último acesso", não "último login".
  **Migração manual (0022):** `CREATE TABLE access_log (...)` + índices
  `(user_id, last_seen_at DESC)` e `(started_at DESC)`, `clerk_session_id` UNIQUE,
  `user_id` FK → `users(id) ON DELETE CASCADE`.
- **Quem grava:** `artifacts/api-server/src/lib/access-log.ts`, chamado pelo `requireAuth`
  depois de resolver o usuário. Duas travas para não virar banco de requisições nem custar
  latência: cache de 5 min por sessão **na instância** (corta a maioria das idas ao banco em
  serverless) e `setWhere` no próprio UPSERT (`last_seen_at < now() - 5 min`, protege contra
  várias instâncias). Falha ali **nunca** derruba a requisição — é observação, não regra.
  É `await` de propósito: disparar solto não funciona em serverless, a instância congela
  quando a resposta sai.
- **Endpoints:** `GET /access-log/summary` (uma linha por conta, **inclusive quem nunca
  entrou** — LEFT JOIN partindo de `users`, que é justamente o caso que o gestor precisa
  ver; nome vem de `members` por e-mail) e `GET /access-log?userId=&limit=` (o log corrido).
- **Tela:** três números que geram ação (entraram hoje / sem entrar há 15+ dias / contas
  nunca usadas) + lista por pessoa com semáforo no último acesso, clique abre o histórico
  de entradas daquela conta + "Entradas recentes" de todos (carrega só ao abrir).
  O user-agent é reduzido a Celular/Tablet/Computador e guardado só nos primeiros 200
  caracteres — o gestor quer saber "entrou do celular?", não impressão digital do aparelho.
- **Equipe (`/members`):** cada cartão de membro com conta ganhou a linha "Último acesso".
  Mesmo formatador da tela de Acessos (`lib/acessos.ts`), para não falar do mesmo dado de
  dois jeitos.

## Visão por papel

| Papel | Home | Ferramentas-chave |
|---|---|---|
| **gestor** | `/fila` | Dashboard enxugado (números do dia + comparativo por unidade + atividade recente; o radar "Onde focar agora" e o bloco Minhas Atividades foram para a fila), Desempenho (ciclo real + por unidade + Modo reunião), Ver como |
| **gestor_obras** | `/fila` | Hub `/obra` = as **listas completas** por assunto, com contadores na aba (`hooks/useObraTabCounts.ts`): **Visitas** = programação do mês dia a dia + sugeridas (critério 10d/15d, botão Agendar) · **Pendências** = chips Atrasadas/7 dias/Todas, blocos Equipe/RDO/Datas, cada linha com a ação que resolve · **Operação** = instalações/AT/amostras. Quem responde "o que faço agora" é `/fila`; aqui é para ver um assunto por inteiro. `painel-obra.tsx`, `agenda.tsx` e `cobrancas.tsx` órfãos de propósito |
| **executor (projetista)** | `/fila` | Fila restrita aos projetos em que é participante + suas tarefas; Trilho de Fases com edição inline |
| **projetista_gestor** | `/fila` | Fila de projeto/desenho de TODAS as obras + Trabalho; SEM áreas administrativas. Servidor: `requireExecutorOrGestor` (edita qualquer projeto/tarefa); `requireGestor` só p/ gestor. **Migração manual: `ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'projetista_gestor';`** |
| **observador** | `/projects` | leitura |

## Telas principais
- **Projetos** (`/projects`): tabela enxuta (Farol, Projeto+selo de plano, Tarefas, Fase, Prior., Material, Entrega, Instalação) | visão **Kanban** (fases, drag). Filtros: busca, fase, prioridade, **material**, farol (+legenda "?"). Exporta **CSV** (todas as datas) e **PDF** (lista filtrada p/ impressão). Datas detalhadas vivem no Trilho/Agenda/CSV/PDF.
- **Projeto** (`/projects/:id`): **Trilho de Fases** (progressive disclosure; fase ativa expandida; datas com edição inline + autosave; mini-timeline arrastável; botão **Histórico** = auditoria quem/quando/de→para das 8 datas; "Concluir fase→" avança status — SEM gate de anexo, desenho vai por e-mail) → Plano de Ação (accordions fechados, badge de vencidos) → **Visitas na Obra** (RDO anexado por visita: botão anexar/baixar arquivo na linha) → **Tarefas da Equipe** (form com Responsável interno Ulimax) → Observações → Controle de Materiais → Participantes → Históricos. Removidos da tela: Marcos/Burndown, Fotos/Arquivos, checklist, acervo RDO/Documentos e drop-zone (RDO agora vive na visita).
- **Trabalho** (`/tasks`): abas Lista | Tarefas (colunas drag, cartão clicável abre detalhe) | Fases dos Projetos | Linha do Tempo. Filtro Madeira/Alumínio. Deep-links `?vencidas=1&responsavel=` caem na Lista.
- **Obras** (`/obra?tab=`): ver tabela acima. `/cobrancas`, `/agenda`, `/painel-obra`, `/portfolio`, `/kanban`, `/gantt` redirecionam.

## Simplificação de 2026-09 (adesão)
Motivo: "muito complexo para a aderência das pessoas". Três fases:
1. **Menu do gestor 14→10** e **uma home só**: Meu Dia saiu do menu (Dashboard virou home e ganhou o bloco `MinhasAtividades`); Templates, Campos Personalizados e Automações saíram do menu (rotas preservadas).
2. **"Plano de ação" deixou de existir — tudo é Tarefa.** `tasks.responsible_external` (SQL rodado) guarda fornecedor/terceiro; os itens de `project_action_items` foram migrados para `tasks` por INSERT. Saíram: seção Plano de Ação do projeto, ActionPlanBadge, itens de plano em Pendências, alertas de cobrança. `fetchOpenChaseItems` agora lê tarefas (mantém o e-mail diário). Tabelas antigas preservadas, sem uso.
3. **Página do projeto e Ajuda enxutas**: saíram os 4 cartões de status (contador foi para o título de Tarefas) e o Histórico de Atividades (o Trilho tem Histórico de datas; gestor tem Auditoria). Ajuda de **51 → 24 tópicos**; 10 seções de recursos avançados de tarefa viraram uma só.
Conceitos eliminados: plano de ação, item de plano, cobrança, Meu Dia.

## Backend/domínio
- Fases do projeto: a_iniciar → em_projeto → em_aprovacao ("Na Arquitetura") → em_producao → aguardando_instalacao → em_instalacao.
- Farol (`lib/project-health.ts`): 🔴 tarefa vencida OU endDate passado · 🟡 vence ≤3d / parada 7d+ / entrega ≤7d com <70% · 🟢 resto. FarolLegend espelha esses números.
- Datas de obra "vencidas" = estimada passou E a final correspondente vazia (`lib/obra-dates.ts`).
- Critério de visita (fila de Obras/Hoje): obra pede visita quando fim da produção ≤10d OU em instalação; cadência de 15 dias; silencia se há visita futura agendada.
- Cobranças (`/chase-items` + `fetchOpenChaseItems`): SÓ itens de plano de ação (decisão 2026-08-05: visita não gera pendência item a item — a pendência da visita é o RDO não anexado; follow-ups de visita continuam existindo dentro do diálogo da visita, mas fora das cobranças/e-mail/alertas). Entram no e-mail diário e no `useAlerts`. `VisitRdoActions` compartilhado em components/.
- Planos por projeto: `/action-plans/by-project`; selo `ActionPlanBadge` + criar via `NewActionPlanDialog`.
- Snapshots de métricas: `metrics_snapshots` gravada pelo cron; `/dashboard/trends` existe (TrendsStrip fora do Dashboard por decisão).
- Aprovação da arquitetura: fase `em_aprovacao` = **"Na Arquitetura"** (rótulo em toda a UI; a etapa 'enviado para a arquitetura' já era essa — não criar 7ª fase). Campos `projects.approval_*` (sem migração). No project-detail: nada antes da fase; **cartão com ação** durante a fase; **faixa compacta somente-leitura** depois (com 'Corrigir'/'Registrar' p/ backfill). Data real via `approvedOn` no POST /projects/:id/approve; registram gestor e projetista_gestor.
- Entrada na equipe: **o gestor cadastra a pessoa E define a senha** (`POST /members/with-access`, requireGestor). Cria o usuário no Clerk (`clerkClient.users.createUser`), grava `members` + `users` já com o papel — sem depender do casamento por e-mail do convite — e apaga convite pendente do mesmo e-mail. A senha vai direto ao Clerk: nunca é gravada no nosso banco nem em log; aparece uma única vez no diálogo de credenciais (com botão Copiar). Se o banco falhar depois do Clerk, o usuário criado é removido. O convite por e-mail continua existindo como 2ª opção no mesmo diálogo. **Exige Email+Password habilitado no painel do Clerk.**
- Auditoria: PATCH de projeto grava diff de status/prioridade/nome + 8 datas; `/audit-logs` escopado por entidade liberado a autenticados.
- `tasks.started_at` = tempo de ciclo real (marcado na 1ª saída de "todo").
- Atribuição de tarefa notifica o responsável: notificação in-app (sino, p/ quem tem conta) + e-mail via Resend (aguardado — serverless congela após a resposta; sai mesmo sem conta no app). Vale p/ criar, editar e bulk-update; auto-atribuição não notifica. `assignedTo` aceita `null` no contrato (limpar responsável). Depende de `RESEND_API_KEY`/`EMAIL_FROM`/`APP_URL` na Vercel.
- Calendário de equipes: evento (`installation_events`) agora liga a **obra** (`project_id`, o form nunca preenchia) ou a **assistência** (`assistencia_id`, coluna NOVA — obra antiga fora do sistema). Painéis 'Aguardando agendamento' (obras) e 'Assistências aguardando equipe' com botão que abre o diálogo preenchido; equipe é select das existentes + nova; duração em botões 1/2/3/5 dias; aviso (não bloqueia) de conflito de equipe no form e ao arrastar. Agendar assistência grava `scheduledDate` e status `em_andamento` no chamado.
- Anexos: `attachments.category` (planta/aprovacao/rdo/diario/visita/outro).
- Checklist de esquadrias (`/checklist`): FORA dos menus desde 2026-08-05 — zero peças cadastradas em produção, ninguém controla peça a peça; o acompanhamento da instalação vive no Calendário (equipe/data), na fase do projeto e nas visitas com RDO. Página e rota preservadas; para reativar, devolver o item aos menus em `layout.tsx`.
- Detecção de versão nova: `useNovaVersao` + `AvisoNovaVersao` (ver seção própria). O antigo `UpdateNotifier` foi **removido em 2026-12-11** — eram dois detectores no mesmo canto da tela.

## Prazo contratual em dias úteis — 2026-12-10

O contrato da Ulimax diz **"X dias úteis"**, não uma data. A contagem **começa**
quando a implantação é concluída e **termina na entrega do produto em obra**.
**Não existe prazo contratual de instalação** — instalação é agenda operacional,
nunca "contrato em risco".

| Dado | O que é | Como entra |
|---|---|---|
| `prazoDiasUteis` | prazo contratado (ex.: 90) | digitado na criação ou na faixa do Trilho |
| `implantacaoFinalDate` | **marco zero** da contagem | estampado ao fechar a implantação |
| `prazoEntregaDate` | data limite de entrega | **derivado no servidor**, nunca gravado |
| `producaoFinalDate` | produto pronto (já existia) | Trilho |
| `entregaFinalDate` | **entregue em obra** — linha de chegada | Trilho |

### Por que a conta mora no servidor
`artifacts/api-server/src/lib/dias-uteis.ts` soma os dias úteis lendo a tabela
`feriados` (cache de 10 min por instância). O resultado sai pronto em
`prazoEntregaDate` dentro de `projectRow`. Duas implementações da mesma conta
seriam dois prazos para o mesmo contrato — por isso o cliente **não** calcula
nada: só compara e pinta.

`feriados` guarda `inicio`/`fim` na mesma linha: um feriado tem as duas datas
iguais, o recesso de dezembro é um período. Sem isso, todo projeto que atravessa
dezembro teria o prazo errado por duas semanas. A conta trata feriado e recesso
igual — dia em que não se trabalha. **A tabela precisa estar populada**, senão o
prazo sai só com fins de semana descontados (aproximado, nunca quebrado).

### Separar "produto pronto" de "entregue" é proteção comercial
Entregar depende de a obra estar pronta para receber. Com as duas datas
separadas, produto pronto no prazo + entrega depois mostra sozinho que o atraso
foi da obra, não da fábrica. Por isso `producaoFinalDate` **não** foi reusado
como data de entrega.

### O que passou a ser julgado pelo prazo contratual
`prazoQueConta()` em `artifacts/ulimax/src/lib/project-health.ts`: havendo
contrato, o farol julga por `prazoEntregaDate` e não por `endDate` (que volta a
ser só planejamento interno do desenho). Depois de `entregaFinalDate` **não há
mais prazo a vencer** — o compromisso foi cumprido. Atraso contratual pesa o
dobro no `attentionScore`.

### Correção de origem
A criação rápida pedia uma data e gravava em **`finalDate`** (campo de
*realizado*) com o rótulo "Prazo de Entrega". Consequências provadas: o farol lê
`endDate`, então esses projetos nasciam sem prazo visível; e a Fila exige
`!finalDate` para cobrar o desenho, então nasciam já fora da cobrança. Agora o
campo pede **dias úteis contratados**.

### Trocar de fase estampa as datas (servidor) — 2026-12-10
Avançar a fase gravava **só o `status`**: o "quando" se perdia. Sem ele não há
ciclo real, nem marco zero do prazo contratual (a Implantação fechava e o
relógio nunca começava), nem histórico que valha algo.

A regra mora no **PATCH de `/projects`**, não no Trilho, porque a fase muda por
quatro caminhos: Trilho, arrastar no Kanban, seletor da tabela de Projetos e
dialog Editar. `FECHA_COM` (data de realizado da fase que sai) e `ABRE_COM`
(início da fase que entra) em `artifacts/api-server/src/routes/projects.ts`.

Três limites deliberados: **só para frente** (voltar fase é correção, estampar
ali inventaria um fato); **nunca sobrescreve** data já preenchida nem o que veio
no corpo do pedido; e **não preenche fases puladas** — arrastar de Projeto para
Produção no Kanban não inventa a implantação que não houve. As datas estampadas
entram no histórico porque `diffObjects` roda depois, sobre o mesmo `updateData`.

`hojeSP()` existe porque a instância roda em UTC: às 21h de São Paulo já é o dia
seguinte lá, e a data do servidor gravaria "concluído amanhã" em toda troca de
fase do fim da tarde.

### Bug corrigido na mesma passagem: reset da aprovação nunca gravava
`updateData.approvalStatus = "pending"` (ao voltar para `em_aprovacao`) estava
**depois** do `db.update()` — escrevia num objeto morto. O projeto voltava para
a arquitetura ainda marcado como aprovado. Pré-existente, não relacionado às
datas; achado ao ler o mesmo bloco.

### A conta de dias úteis tem teste
`artifacts/api-server/src/lib/dias-uteis-calc.ts` é pura (sem banco, sem relógio
global) justamente para ser testável; `dias-uteis.ts` fica só com o calendário.
`pnpm --filter @workspace/api-server run test` — 17 casos, incluindo virada de
ano, ano bissexto, recesso como período e os 90 úteis típicos. Um erro de um dia
aqui vira prazo errado prometido a cliente.

## Tempo parado na fase (card aging) e endereço da obra — 2026-12-10

Duas ideias trazidas do Trello depois de auditar o que já existia aqui. O
resultado da auditoria: **o Trello tem menos que este sistema** item por item
(etiquetas, dependências, campos personalizados, marcos, horas, comentários,
subtarefas, modelos, automações, Kanban, calendário, Gantt — tudo já ligado).
Só estas duas faltavam.

### Tempo parado na fase
`project_phase_history` existia desde o começo e só respondia *quando* cada
troca aconteceu. O número que importa é o outro: **há quanto tempo não anda**.

`faseDesdeDate` sai derivado no `projectRow` (última transição registrada, ou a
criação se nunca mudou de fase — que é o caso do projeto vendido e nunca
medido). `artifacts/api-server/src/lib/fase-desde.ts`, uma consulta só para a
listagem inteira; `faseDesdeDe()` para as rotas de detalhe.

**Limite por fase, em dias úteis** (`artifacts/ulimax/src/lib/fase-parada.ts`,
`FASES_DE_RISCO`). Quatro fases têm relógio; as de trabalho (Projeto, Produção,
Instalação) não, porque ali o tempo é trabalho acontecendo e quem julga é o
prazo — produção legitimamente leva 60 dias. Nelas o número aparece sem cor.

| Fase | Limite | Por quê |
|---|---|---|
| A Iniciar | 10 úteis | esperando agendar/fazer a medição |
| Na Arquitetura | 10 úteis | esperando terceiro responder |
| **Implantação** | **5 úteis** | **depende só de informação no sistema** |
| Ag. Instalação | 10 úteis | esperando destravar a instalação |

O limite da Implantação é **regra do negócio dada pelo gestor**, não escolha
minha: a fase não depende de fábrica nem de terceiro, só de alimentar o
sistema — e é ela que destrava o marco zero do prazo contratual. Projeto parado
nela é venda feita que ainda não começou a contar. Os 10 úteis das outras três
são escolha minha e estão marcados como tal no código.

A contagem é em **dias úteis vindos do servidor** (`diasUteisNaFase`), não do
navegador: dia útil depende do calendário de feriados, que mora no banco —
contar nos dois lugares daria dois números. Sem o número do servidor há um
fallback aproximado (limite × 1,4 em dias corridos) para não ficar cego.

O `attentionScore` pesa o **excedente do limite da fase**, não o tempo
absoluto: 7 úteis na Implantação (limite 5) pesa igual a 12 na arquitetura
(limite 10). Dobrar o limite pinta vermelho.

O selo escreve a unidade: "7d úteis" em fase de risco, "23d" em fase de
trabalho. Mistura de unidade sem rótulo é como se lê um número errado.

Defeito que isso corrige: a linha "Cobrar a aprovação" na Fila tinha `ordem: 50`
fixa — **projeto travado 60 dias na arquitetura empatava com um de 2 dias**. E o
farol dava verde para projeto parado sem tarefa atrasada; verde é exatamente a
cor que faz não olhar.

`lib/datas.ts` nasceu aqui: o farol passou a depender do envelhecimento, e o
envelhecimento usava `daysFromToday` do farol — ciclo de importação.
`parseLocalDate`/`daysFromToday` desceram para a camada de baixo e
`project-health` as reexporta, para não mexer em quem já importava de lá.

### Endereço da obra
Não existia campo de endereço em nenhuma tabela. A Fila dizia ao gestor de obras
**"Ir à obra"** sem poder dizer para onde. `projects.endereco` (texto livre,
sem CEP nem geocodificação), editável inline na ficha, com link para o mapa —
link comum, que só abre quando alguém clica. Aparece também na linha de visita
da Fila e no relatório impresso, que vai para a obra.

Mapa com pinos foi descartado de propósito: bonito em demonstração e sem valor
para o volume de obras simultâneas da empresa.

### Calendário de feriados: `scripts/feriados.sql`
Nacionais de 2026 (resto) a 2029, com Carnaval, Sexta-feira Santa e Corpus
Christi **calculados pelo algoritmo da Páscoa**, não digitados. Re-executável
(guarda `WHERE NOT EXISTS` por `inicio` + `descricao`).

**A regra da tabela é literal: toda linha é um dia em que a fábrica não
trabalha.** `tipo` é rótulo humano — a conta trata nacional, facultativo e
recesso igual. Carnaval e Corpus Christi entraram como `facultativo` porque não
são feriados nacionais por lei (ponto facultativo federal): se a fábrica
trabalha, a linha tem de ser apagada, senão todo prazo alonga um dia.

O recesso é o item de maior peso: a virada 2026/27 move o prazo de 90 úteis em
**21 dias** (de 15/04 para 06/05 para um marco zero em 10/12/2026). As datas no
**Marco zero do prazo corrigido (2026-12-12).** O relógio contratual começava
no **fim da implantação** e isso estava errado: a implantação é fase em que a
fábrica já está trabalhando. Marco zero correto = **o mais tarde entre
`medicaoDate` e `projetoAssinadoDate`**; com só um dos dois, não corre.

O erro estava **contra a própria documentação do código**: o comentário de
`prazoDiasUteis` no schema sempre disse "a contagem só começa depois da medição
e da assinatura do projeto", e a linha seguinte implementava
`implantacaoFinalDate + prazo`. Regra documentada e implementada discordavam no
mesmo bloco — ninguém percebeu porque as duas estavam no mesmo lugar e ninguém
leu as duas juntas.

Direção do erro: marco zero tarde demais → **prazo mostrado mais tarde que o
contratual** → projeto estourado aparecendo dentro do prazo. É o oposto do erro
dos feriados, e o pior dos dois: feriado faltando adianta a data (conservador
para o cliente); marco zero tardio atrasa a data (esconde atraso real).

Efeito colateral bom na Fila: "Fechar a implantação" era justificado como
"venda feita que ainda não começou a contar". Agora, com medição e assinatura
feitas, **o prazo já está correndo durante a implantação** — projeto parado ali
é dia de produção sendo gasto. Texto e selo refeitos ("prazo correndo" /
"prazo não começou"). 4 testes novos (42 na suíte), incluindo blindagem contra
reintroduzir `implantacaoFinalDate` como marco zero.

**Fábrica em Tietê/SP (informado 12/12/2026).** O calendário não tinha
**nenhum feriado móvel** — faltavam Sexta-feira Santa, Carnaval e Corpus
Christi nos quatro anos. Somados aos estaduais e municipais que também
faltavam, eram **22 dias úteis** fora do calendário. Feriado que falta sempre
ADIANTA a data prometida, nunca atrasa: erro silencioso e sempre a favor do
erro. Entraram no `feriados.sql` os que não têm o que decidir (10 dias úteis):
Sexta-feira Santa, 09/07 (Revolução Constitucionalista, SP) e 08/03
(aniversário de Tietê, Lei Municipal 2.688/2002 — fonte: anexo do TRT-15 e
calendário da prefeitura). Datas móveis pelo algoritmo gregoriano, conferidas
contra as Páscoas de 2026–2029.

Fora, por decisão pendente: **Carnaval e Corpus Christi** (12 dias úteis) são
ponto facultativo, não feriado obrigatório — depende de a fábrica parar, e
ficam comentados no arquivo. E o **segundo feriado religioso municipal** de
Tietê, cuja data diverge entre fontes (15/08, 15/04, 16/06): não entra até o
RH confirmar.

**Prazo avisa quando não é confiável (2026-12-12).** O erro do recesso ficou
dias em pé porque **uma data é um número sozinho**: ela não tem como dizer que
foi calculada sobre chute. Agora `prazoEntregaAviso` vem junto do
`prazoEntregaDate` com a frase do motivo, ou `null`. Três motivos:
calendário vazio (desconta só fim de semana → data adiantada), prazo além do
fim do calendário (feriados de lá não entraram → otimista), e contagem
atravessando período ainda marcado `(CONFIRMAR)`.

Decisões: a marca `(CONFIRMAR)` na descrição é lida do banco em vez de
manter lista no código — quem corrige a data tira a marca e o aviso some
sozinho, fonte única. O aviso é **por projeto, colado no número**, não faixa
geral: faixa geral vira paisagem e é ignorada, como aconteceu aqui com o aviso
de versão nova. Regra pura em `dias-uteis-calc.ts` com 10 testes (38 na suíte,
eram 28), incluindo os casos que NÃO devem avisar: período chutado inteiro
antes da largada, inteiro depois do prazo, e prazo exatamente no último dia
coberto.

Corrigido junto: o comentário em `dias-uteis.ts` afirmava que "o aviso de que o
calendário está vazio aparece na tela de prazos". Não aparecia — não existia
aviso nenhum, nem endpoint de feriados. Agora a afirmação é verdadeira.

**Hoje esse aviso não dispara em projeto nenhum** (calendário cheio, cobre até
25/12/2029, e o único `(CONFIRMAR)` é o recesso 2027/28, que nenhum prazo
atual atravessa). É guarda, não ruído.

**Recesso 2026/27 confirmado em 12/12/2026: 21/12 a 10/01 (inclusivo), volta
11/01.** Meu chute terminava em 04/01 — quatro dias úteis a menos (05 a 08/01),
o que adiantava em ~6 dias de calendário o prazo de todo projeto cujo prazo caía
de 05/01 em diante. **2027/28 também confirmado: 20/12 a 09/01, volta 10/01** —
mesma forma (segunda a domingo, 21 dias); meu chute terminava em 03/01, de novo
quatro dias úteis a menos. Com isso **não resta nenhum `(CONFIRMAR)` na tabela**.
2028/29 em diante não existe no arquivo de propósito. As datas do restante do
arquivo são chute, e a descrição diz "(CONFIRMAR)" de propósito — rodar sem
ajustar deixa o erro visível na tabela em vez de escondido dentro de um prazo.

Os municipais/estaduais entraram (ver Tietê/SP acima). A partir de
2030 o calendário fica vazio de novo — e calendário vazio não quebra nada, só
devolve prazo otimista em silêncio. Guarda de "calendário termina em X" está no
backlog.

### Calendário lê os feriados do banco — 2026-12-12

A tela de Calendário tinha a **própria lista de feriados escrita no código do
navegador** (`getBrazilianHolidays`), e ela divergia do calendário que calcula
o prazo: pintava Corpus Christi, que o banco não tem, e **não** pintava o
recesso coletivo, o 09/07 nem o 08/03, que o banco tem e que o prazo desconta.
Era o mesmo erro contra o qual o comentário em `dias-uteis.ts` já advertia —
duas implementações da mesma conta é como se cria dois prazos para o mesmo
contrato.

Agora existe `GET /api/feriados`, que devolve as linhas da mesma tabela que o
servidor usa para o prazo. Devolve **linhas, não dias expandidos**: o recesso é
um período numa linha só e o navegador precisa do nome em cada dia dele.
Qualquer autenticado lê — é o calendário da fábrica, não dado sensível. Banco
fora devolve lista vazia em vez de quebrar a tela, a mesma escolha que o
cálculo de prazo já fazia.

A regra ficou em `artifacts/ulimax/src/lib/calendario-dias.ts`, **sem import
nenhum**, para poder ser exercitada no node sem navegador: 15 casos, incluindo
virada de ano, 29/02 em bissexto, feriado sobreposto ao recesso, linha
invertida e o teto de 400 voltas. A soma de dias **não passa por `Date`
local** de propósito — `Date` + `setDate` é onde mora o bug clássico: basta um
fuso a leste de Greenwich ou um horário de verão no meio do período para um dia
escorregar, e aí o recesso teria 20 ou 22 dias conforme a máquina de quem
abriu. É aritmética em `Date.UTC`.

Agora vale a regra simples: **dia roxo na tela = dia que não conta no prazo**,
nos dois sentidos. A legenda virou "Feriado ou recesso" e a Ajuda deixou de
advertir sobre a divergência — não existem mais duas fontes. Verificado na tela
renderizada em 13/12/2026.

### RLS nas duas tabelas que faltavam — 2026-12-15

O linter do Supabase apontou `feriados` e `backup_final_date_20261210` como as
únicas duas tabelas de `public` sem RLS — de 33. As outras 31 já estavam
ligadas; essas duas nasceram depois (10/12) e passaram batido.

**Por que procede, mesmo o app não usando a API pública do Supabase.** Não há
`supabase-js` no frontend nem anon key no repositório (só a `SERVICE_ROLE`, no
servidor, para o Storage), e o banco é falado por `DATABASE_URL` via Drizzle.
Mas todo projeto Supabase expõe PostgREST em `/rest/v1/`, e ele aceita a anon
key — que **não é segredo por desenho**: existe para ir no navegador e aparece
no painel. O diagnóstico mostrou o papel `authenticator` (o do PostgREST) com
**1 conexão aberta**: a porta está de pé, não é hipótese.

**O risco era escrita, não leitura.** O calendário da fábrica não é sigiloso.
Apagar linhas de `feriados` muda em silêncio o prazo contratual de todos os
projetos, e sempre para mais cedo — o mesmo modo de falha fechado nos dias
anteriores. Nenhuma tela denunciaria: o aviso de "calendário vazio" só dispara
com a tabela vazia, não com linhas faltando.

**Confirmado antes de mexer** (`scripts/rls.sql`, bloco 1): o papel do app é
`postgres`, com `rolbypassrls = true` (não é superusuário — `BYPASSRLS` sozinho
basta), e `enable row level security` não liga `FORCE`, então o bypass vale.
`authenticator` tem os dois `false`, que é justamente quem passa a ser barrado.
A pergunta foi feita por `pg_stat_activity` de propósito: `current_user` no
editor SQL é o papel do editor, não o do app.

**RLS ligada sem nenhuma política**, igual às outras 31. Política não se cria de
propósito: quem autoriza aqui é o Clerk no servidor, não o banco — política
seria uma segunda regra de permissão para manter em dia, o mesmo erro das duas
listas de feriado recém-eliminado. Verificado depois: `feriados` devolve as 48
linhas (08/03/2026 a 25/12/2029) normalmente.

Pendente: **dropar `backup_final_date_20261210`** quando não restar dúvida de
que ninguém precisou da data antiga do marco zero (comando no fim de
`scripts/rls.sql`, separado para não rodar por engano). Dropar some com o
achado de vez, em vez de proteger dado que não serve mais.

**Tabela nova nasce com RLS ligada** — senão o linter cobra depois, e nesse
intervalo a tabela fica aberta a quem tiver a anon key.

### Cartão do Kanban carrega a cor do farol — 2026-12-10
Antes a situação do cartão de projeto era um ponto de 2,5 px, e o único sinal
forte era uma borda vermelha fina no atraso de data. Agora o **cartão inteiro**
fica amarelo ou vermelho (`FAROL_META[...].card`, borda 2px + fundo tênue).

Os três níveis têm cor, com **peso diferente**: vermelho e amarelo levam borda
de 2 px, o "em dia" leva 1 px. Assim o cartão tranquilo tem cor sem competir
com quem pede ação.

O "em dia" é **azul, não verde** — decisão do gestor, e verde é justamente a
cor que o olho aprende a ignorar. Azul também sobrevive ao daltonismo mais
comum. O risco era o cartão azul sumir na coluna "Em Produção", que já tem
fundo azul; conferido renderizado, a borda `sky-400` segura o contraste.

Cartão sem farol calculado fica **neutro**, não azul: afirmar "em dia" sem ter
a conta seria mentir. Tarefa concluída idem — não há prazo a cumprir.

Projeto: o nível é o **pior entre o farol e o atraso da data da fase** — o
farol olha tarefas e prazo contratual, não a data de cada etapa, então os dois
podem discordar, e cartão que pede ação não pode parecer tranquilo.
Tarefa: vermelho se venceu, amarelo se vence em até 3 dias — a mesma régua de
"vence em breve" do farol de projeto, para não existirem duas no sistema.

Além da cor, um ícone de alerta entra ao lado do título dos que pedem ação:
cor sozinha exclui quem não distingue vermelho de verde. O ponto do farol só
sobrevive no cartão neutro, onde é o único sinal restante.

Conferido renderizado (claro e escuro, com o CSS do build) antes de subir — o
risco era texto apagado ficar ilegível sobre o fundo tingido no tema escuro.

### Guarda contra prazo gravado como realizado — 2026-12-10
A limpeza do banco corrigiu os projetos existentes, mas o defeito tinha portas
abertas para voltar: a importação de CSV aceita uma coluna `data_final` /
`final` (numa planilha de planejamento isso é prazo), o formulário completo
tinha um campo rotulado só "Data Final", e a API aceita PATCH de qualquer
origem. Corrigir só a tela deixaria o banco sujar de novo.

Regra única no servidor, onde as três portas passam
(`lib/datas-realizadas.ts`): **campo de realizado não aceita data futura**.
Nada conclui amanhã. É o mesmo sinal que usamos para achar as linhas erradas
na limpeza, agora aplicado na entrada.

Cobre `finalDate`, `producaoFinalDate`, `implantacaoFinalDate` e
`entregaFinalDate`. Datas de início e previsão ficam **de fora de propósito**:
instalação e medição são legitimamente agendadas para o futuro.

Na importação a recusa é **por linha** — uma célula errada não derruba a
planilha inteira; a linha entra no relatório de erros com a explicação.

11 testes novos em `datas-realizadas.test.mjs` (28 no total). O rótulo "Data
Final" do formulário completo virou "Projeto concluído em", com a explicação
embaixo: era a ambiguidade que originou tudo isso.

### Tema claro mais forte — 2026-12-10
O gestor relatou a tela "apagada" no tema claro. Eram três causas somadas,
todas em `src/index.css`:

**1. `--muted-foreground` a 44%.** É o token que, nesta interface, mais
aparece em rótulo de 10-11px (cartão do Kanban, cabeçalho de tabela, célula
secundária). A 44% sobre branco, nesse tamanho, sumia. Foi para 32%.

**2. Arestas invisíveis.** `--border` a 87% sobre cartão branco praticamente
não existia, e sem aresta a página lê como uma mancha só. Bordas, `--input`
(76%) e os fundos `--muted`/`--secondary`/`--accent` subiram de contraste;
o fundo geral foi de 97% para 95%, dando presença ao cartão branco.

**3. A paleta de gráficos era cinco tons de cinza** — fiel à marca e ilegível
como dado: duas séries vizinhas ficavam indistinguíveis. Virou cinco matizes
(azul, âmbar, verde, violeta, rosa), com as versões claras no tema escuro.

Peso do corpo de 400 para 500: a interface é quase toda rótulo curto e célula
de tabela em 10-13px, onde o 400 da Red Hat Display fica fino. 600 e 700
seguem acima, então a hierarquia não achata.

E `antialiased` saiu do `body` para `.dark body`: o `-webkit-font-smoothing`
**afina** a letra no macOS e era parte grande da sensação de apagado no claro.
No fundo escuro ele continua necessário, senão a letra incha.

Conferido antes/depois lado a lado, com os dois CSS compilados e marcação real
da aplicação, nos dois temas.

### Aba aberta não via código novo — 2026-12-11
Relato: profissionais seguiam reportando bugs já corrigidos.

**O cache não era o problema.** Conferido em produção: o `index.html` vem com
`max-age=0, must-revalidate` e os arquivos de `/assets` com `immutable` e hash
no nome — exatamente o certo. Não há service worker. Forçar o cache mais
ainda não mudaria nada.

A causa é que **a aba não faz pedido nenhum**. Numa ferramenta de trabalho a
pessoa abre de manhã e não recarrega mais; a SPA roda o código de ontem até
alguém fechar o navegador. Nenhum cabeçalho alcança uma aba que não pergunta.

Solução: `version.json` escrito a cada build (fora de `/assets`, com
`no-store`), e `useNovaVersao` conferindo a cada 5 min e ao voltar o foco da
aba. A referência é o `__APP_VERSION__` assado no bundle (ver "Referência veio
do bundle", abaixo — originalmente era a primeira leitura da rede, e isso tinha
um furo calado).

Dois caminhos de atualização: faixa não-dispensável com botão (aviso que se
fecha é aviso que se ignora), e recarregamento automático **na troca de
página** — momento seguro, porque a pessoa já está saindo de onde estava. Esse
segundo caminho é o que pega quem nunca repara no aviso.

Defeito pego na revisão antes de subir: o efeito dependia de `temNovaVersao`,
então recarregava no instante da detecção e podia derrubar formulário pela
metade. Passou a depender só de `location`, lendo o pendente de uma ref.

Testado com o mecanismo rodando no navegador: linha de base sem falso
positivo, troca do `version.json` simulando deploy, detecção e faixa.

**Correção no mesmo dia:** já existia um detector no projeto —
`update-notifier.tsx`, montado em `layout.tsx`, comparando o script de
entrada em execução com o `index.html` servido. Subiram os dois, nas mesmas
coordenadas de tela (`fixed bottom-4 left-1/2`). O antigo foi **removido**: era
dispensável no X (aviso que se fecha é aviso que se ignora), só ouvia
`visibilitychange` e baixava o `index.html` inteiro para comparar. Ficou o
`useNovaVersao`. **Antes de criar mecanismo de plataforma, procurar se já
existe** — `grep` por "nova versão"/"update" teria achado.

**Versão visível no menu do usuário.** `__APP_VERSION__` é assada no bundle
pelo `define` do Vite (commit curto, via `VERCEL_GIT_COMMIT_SHA` → `git
rev-parse` → `"dev"`) e aparece sob o e-mail no menu da barra lateral. É a
identidade do código que aquela aba carregou, não o que o servidor serve agora.
Sem isso, todo relato de bug é indistinguível de aba velha: agora dá para pedir
o número e comparar com o commit no ar.

**Referência da detecção veio do bundle (2026-12-12).** Estava escrito aqui que
embutir a versão no bundle "seria errado" para *detectar* deploy. **Estava
errado**, e do jeito que mais importa: com a referência vinda da primeira
leitura da rede, se essa leitura pegasse uma versão mais nova que o bundle — a
aba subindo no instante de um deploy, ou primeira leitura bem-sucedida só depois
de um deploy posterior — a aba adotava como sua uma versão que **não estava
rodando** e nunca mais se achava velha. Falha calada e permanente, exatamente no
mecanismo que existe para evitar código velho. A referência passou a ser o
`__APP_VERSION__`, que é por definição o código daquela aba. Ganho extra: a
detecção vale já na primeira leitura, então quem deixou a aba aberta desde ontem
é avisado ao voltar, em vez de depender de um deploy futuro acontecer.

Cuidado que isso exigiu: fora da Vercel os dois valores **não têm o mesmo
formato** (o `version.json` cai para `Date.now()`, o bundle para o HEAD curto).
Comparar formatos diferentes daria divergência permanente e, como a troca de
página recarrega quando há versão pendente, **laço de recarga a cada
navegação**. Por isso `lib/versao.ts` (`escolherReferencia`) exige que os dois
tenham cara de commit curto (`/^[0-9a-f]{7}$/`) e, na dúvida, cai para o
comportamento antigo. Arquivo sem import nenhum de propósito, para a regra poder
ser exercitada no node: 12 casos, mais a verificação explícita de que valores
iguais nunca divergem.

Como isso apareceu: a tela de `/acessos` mostrou a aba do **próprio gestor**
rodando `eefd8a5` três deploys depois, com sessão aberta desde 09/12. O
mecanismo de aviso existia e não o alcançou.

**A faixa foi vista e ignorada (2026-12-12).** Confirmado pelo gestor: a faixa
*estava* na tela. Então o furo da referência (acima) **não era a causa aqui** —
a detecção funcionou, o aviso apareceu, e passou a manhã sendo ignorado. Três
mudanças, nessa ordem de importância:

1. **A recarga automática só olhava o caminho da URL.** `useLocation()` do
   wouter não inclui a query string, então trocar de aba dentro de `/tasks`
   (`?tab=quadro` → `?tab=linha`) ou mexer num filtro não contava como
   navegação. Quem passa a manhã numa tela só nunca disparava nada. Passou a
   depender de `[location, search]`.
2. **Recarrega também ao voltar o foco para a aba** — o momento que mais
   aparece no dia de quem sai para o WhatsApp e volta. Como ali a pessoa pode
   ter saído no meio de um preenchimento, há trava (`nadaAPerderNaTela`): não
   recarrega com diálogo aberto, `contenteditable`, ou campo de texto visível
   preenchido. Caixa marcada e campo escondido não bloqueiam (um campo
   escondido preenchido travaria a recarga para sempre, calado). Na troca de
   página não há trava: ali a própria pessoa está descartando a tela.
3. **Uma tentativa automática por versão**, registrada em `sessionStorage`.
   Isto veio de um defeito **visto no harness**: seis cargas em segundos. Se a
   recarga não resolve (navegador servindo do cache numa conexão ruim — o
   cenário "4G de obra" que o próprio código cita), o `pendente` continua
   marcado e cada foco recarrega de novo. Laço de recarga, justo para quem tem
   a pior conexão. Agora: uma tentativa, depois só a faixa. Bloquear **não
   gasta** a tentativa, e o botão nunca é limitado.

Texto da faixa reescrito: dizia só o estado ("Esta aba ainda roda a versão
anterior"), sem motivo para agir. Agora diz a consequência e que clicar não
custa nada — as duas perguntas de quem vê.

Verificado no navegador com o gancho e a faixa reais (esbuild + CSS de
produção): faixa já na primeira leitura; um foco recarrega; 16 eventos
seguintes não; diálogo aberto e texto digitado bloqueiam sem gastar a
tentativa; caixa e campo escondido não bloqueiam; botão funciona com a
tentativa já gasta.

**A versão de cada pessoa na tela de acessos** (`/acessos`), para não depender
de perguntar. `setAppVersion()` no `custom-fetch` manda `x-app-version` em toda
chamada da API; o `requireAuth` repassa e o `registrarAcesso` grava em
`access_log.app_version` (coluna NOVA — ver migrações). A coluna acompanha o
`lastSeenAt` no mesmo UPDATE: a pessoa pode recarregar e passar a rodar código
novo sem trocar de sessão do Clerk.

O cabeçalho vem de fora, então é filtrado (`versaoLimpa`: só `[A-Za-z0-9._-]`
até 40 chars) antes de ser gravado e exibido. **Nulo é o caso mais
informativo**: aba de antes de 11/12/2026 não manda o cabeçalho, e não saber já
é a resposta — código antigo. A tag compara com a versão da aba do gestor e diz
"igual à sua", não "a mais nova", porque é só isso que a tela sabe afirmar.

`registrarAcesso` agora também desliga em `42703` (coluna ausente), não só em
`42P01`: o código sobe antes do SQL rodar à mão, e a ordem não pode fazer toda
chamada da API pagar uma consulta que já se sabe que vai falhar. **A tela
`/acessos` em si precisa do SQL rodado** — ela seleciona a coluna.

### O erro de tela avisa o servidor — 2026-12-17

**O relato do Thiago voltou.** A correção de 11/12 fez a tela de erro se
**recuperar** na troca de rota — ela não fez o erro deixar de acontecer. Então
"continua o mesmo problema" tem duas leituras: bundle velho, ou erro real e
repetido. E não havia como saber qual, porque o `componentDidCatch` só escrevia
no console dele.

Descartado por medição antes de mexer: **não é cache**. Em produção o
`index.html` vem com `max-age=0, must-revalidate` e o `version.json` com
`no-store` — conferido com `curl -I` no domínio.

**"Quem está na tela é a única testemunha" era uma dependência ruim.** O botão
de copiar só funciona se a pessoa copiar, mandar, e a mensagem sobreviver ao
caminho. Quem está no meio do serviço recarrega e segue o
dia — o relato chega dias depois como "o sistema trava", sem página, sem versão
e sem mensagem, e a investigação vira adivinhação.

Agora o boundary faz `POST /api/client-errors` com escopo, rota, mensagem,
`componentStack` e versão do bundle. A leitura (só gestor) é a seção **"Telas
que quebraram"** em `/acessos`, junto dos acessos de propósito: é a mesma
pergunta, e a versão do bundle é o que liga as duas — erro vindo de versão que
não está mais no ar é aba que não recarregou, não bug.

Decisões:

- **`fetch` cru, não o cliente gerado.** O boundary é a última tela antes do
  branco e não importa nada além do React justamente para não cair junto com o
  que o fez aparecer. Usar ali a camada de dados que pode ter sido a causa seria
  pedir para o aviso morrer nos casos em que ele mais importa.
- **O token do Clerk chega por `window.__ulimaxToken`**, publicado pelo
  `ClerkAuthTokenBridge`. O app autentica por Bearer; o cookie de sessão sozinho
  *pode* bastar, mas "pode" não serve — **aviso perdido em silêncio é pior que
  aviso nenhum**, porque passa a impressão de que existe monitoramento. Sem o
  token, manda assim mesmo.
- **Responde 204 sempre** e engole `42P01`: o código sobe antes do SQL rodar à
  mão, e falha no aviso não pode virar um segundo problema por cima do primeiro.
- Texto de fora entra com teto (mensagem 500, pilha 4000, rota 200); a versão
  passa pelo mesmo filtro do `access_log`.
- **A seção some quando não há erro**: seção vazia permanente vira paisagem, e
  aí o dia em que tiver algo também passa batido.

Verificado em navegador com harness isolado, não só por tipo: o POST sai com
rota, mensagem e o `componentStack` nomeando o componente que quebrou; trocar de
rota recupera a tela e **não** manda um segundo aviso; sem token manda sem
`authorization`; e com o `fetch` rejeitando **e** o token quebrado a tela de erro
continua de pé, com botão de copiar e versão. Em produção: `GET` e `POST` sem
login devolvem 401.

Tabela em `scripts/client-errors.sql`, já com RLS ligada e zero políticas — ela
guarda mensagem de erro e pilha de componentes, que descrevem o interior do
sistema. **Enquanto o SQL não rodar nada é gravado**, embora o app não quebre.

**O que o `access_log` estabeleceu em 17/12.** Thiago rodava `8511e5f` às 12:13,
o build que estava no ar naquele instante (`989f1a3` só subiu às 12:29). **Não é
aba velha** — em 11/12 ele aparecia com `versao = null`, então houve progresso
real. Cache também está descartado por medição (`curl -I`: `must-revalidate` no
index, `no-store` no version.json). É erro real, em código atual.

Os quatro acessos dele vêm do **mesmo navegador: Windows 10, Chrome 158,
desktop** — não é celular em obra, e a premissa contrária, que eu tinha escrito
nos comentários, foi corrigida.

Descartado por leitura de código, com a versão fora do caminho: **laço de
redirecionamento** (`homeForRole("gestor_obras")` é `/fila`, que o papel dele
acessa — se a casa de um papel não fosse acessível por ele mesmo daria
"Maximum update depth exceeded" e queda no escopo de aplicação) e **item de menu
morto** (os cinco que ele vê — `/fila`, `/projects`, `/calendario`, `/obra`,
`/checklist` — estão todos em `GESTOR_OBRAS_PREFIXES`).

**Em aberto, e é a hipótese viva:** o boundary de **aplicação** não recebe
`rota` e nunca se reseta, por desenho. A correção de 11/12 ensinou só o de
**página**. Erro que estoure no `Layout`, no `RoleGate` ou no `AvisoNovaVersao`
— que ficam fora do boundary de página — mantém o sintoma "preciso dar enter
para carregar" idêntico ao de antes. Falta achar o que lança.

**Padrão de sessão, observação sem conclusão:** duas vezes uma sessão dele parou
e ~2 minutos depois nasceu outra, do mesmo navegador (11/12: 17:53:15 → 17:55:15;
17/12: 12:11:54 → 12:13:07). Sessão nova do Clerk significa entrar de novo, e
ninguém entra de novo estando dentro. Cuidado ao ler: `lastSeenAt` só avança
fora de uma janela de 5 minutos (`JANELA_MS`), então `started_at = last_seen_at`
quer dizer "ativa por menos de 5 minutos", não "uma chamada só". Não há
`signOut` automático em 401 no código — o `signOut` só existe nos botões "Sair"
do `layout.tsx`.

**"E se o erro não vier nenhuma informação?" (17/12, mesmo dia).** A pergunta
expôs dois buracos no registro que tinha subido de manhã.

**Sem sourcemap**, o `componentStack` vinha minificado (`at tn`): chegava
registro e ele não dizia onde quebrou, que é o mesmo que não chegar. Agora
`esbuild.keepNames` preserva o nome das funções na minificação. Publicar
sourcemap resolveria, mas entrega o código-fonte a quem abrir o navegador;
isto custa alguns KB e não expõe nada. Conferido no bundle **publicado**.

**Sem captura global**, só erro de RENDERIZAÇÃO era registrado. Erro dentro de
um `onClick`, promessa rejeitada sem `catch` e falha de `import()` fora do
render passavam direto — e o sintoma desses é o pior de investigar, porque a
tela **não quebra**: ela fica no lugar e deixa de responder. "Clico no menu e
nada muda" é exatamente isso, e não havia registro nenhum. Agora
`window.onerror` e `unhandledrejection` também relatam, com escopo próprio
(`global` e `promessa`).

O caminho ficou único, em `lib/relatar-erro.ts`, **sem import nenhum**: o
boundary depende dele e não pode arrastar nada junto na queda, e a parte com
regra fica exercitável no node.

Duas travas, porque erro de navegador vem em rajada: `janelaMs` corta a
**repetição** (mesmo erro, mesma rota, 5 min) e `teto` corta a **variedade**
(10 por carga), que é o que a janela não segura quando a tela quebra em cascata
e a mensagem muda a cada render. Recarregar zera. Sem isso, o primeiro erro de
verdade encheria a tabela com a mesma linha, e o registro que existe para
explicar o problema viraria outro problema. Ruído conhecido (`ResizeObserver
loop`, `Script error.` de extensão) é descartado e **não gasta o teto**.

`textoDoErro` normaliza o que foi lançado: `throw` aceita string, objeto e
`undefined`, e ler `.name`/`.message` direto produzia "undefined: undefined" —
pior que nada, porque ocupa a linha, parece registro e não diz nada.

A tela nomeia os escopos pelo que a pessoa **viu**, não pelo que o React chama
aquilo: "clique sem resposta", "carregamento sem resposta".

Verificado: 21 casos no node (objeto circular, rota nula, rajada de 200 erros
distintos, ruído não gastando o teto) e, em navegador, os quatro escopos
chegando com rota e pilha, o ruído não virando registro, o `componentStack`
nomeando o componente, e três cliques extras no mesmo handler quebrado sem
gerar registro novo.

Achado de passagem, não corrigido: corpo JSON malformado devolve **500** em vez
de 400 em qualquer endpoint (o `SyntaxError` do `express.json()` cai no tratador
genérico em `app.ts`). Erro de cliente lido como falha do servidor — e 500 falso
mascara problema real justamente agora que se vai olhar o que está quebrando.

### A causa: a página se declarava inglesa e o Chrome traduzia — 2026-12-17

**Resolvido.** O erro que o Thiago mandou, pela tela de erro nova:

```
Versão: 50061d2 | Onde: /projects/2 | 17/12/2026, 11:22:38
NotFoundError: Falha ao executar 'removeChild' em 'Node':
O nó a ser removido não é filho deste nó.
```

A interface inteira é em português, mas o `index.html` se declarava
**`lang="en"`**. Para quem usa o Chrome em pt-BR isso é "página em inglês,
usuário brasileiro" — e o Chrome **traduz sozinho**. O Google Tradutor
reescreve os nós de texto embrulhando cada um num `<font>`, ou seja, **troca o
pai** de nós que o React controla. No próximo render em que o React tenta
remover um desses nós de texto, o pai já não é o que ele registrou, e o
navegador recusa.

A própria mensagem dele provava o ambiente: veio **em português** ("Falha ao
executar"), e o Chrome localiza erro de DOM pelo idioma da interface.

**Isso não quebra um componente: mata a raiz.** A tela congela no estado em que
estava, clicar no menu não faz nada, e só recarregar resolve. É exatamente
"tenho que dar enter para a página carregar" — e explica por que **"todos os
bugs já corrigidos continuavam acontecendo"** com ele e com mais ninguém: a
tela dele parava de renderizar, então nenhuma correção aparecia. O boundary de
página não salvava porque quem morre é a raiz, acima dele.

Verificado antes de afirmar: harness reproduzindo o que o Tradutor faz (mover o
nó de texto para dentro de um `<font>`) e forçando o React a remover esse nó —
mensagem idêntica à do relato, com a raiz morta.

`lang="pt-BR"` tira o gatilho (ninguém traduz português para português).
`translate="no"` fica como segunda trava, para quem já tenha marcado "sempre
traduzir este site" antes da correção.

**`translate="no"` foi revertido no mesmo dia — era correção errada.** Dois
motivos. Um: dependia de avisar cada profissional para desabilitar a tradução
no próprio navegador, e quem já marcou "sempre traduzir este site" continuaria
quebrado. **Combinado não sobrevive a gente nova entrando.** Dois, o mais
sério: **tem gente que precisa da tradução automática** — alguém que não lê
português, um fornecedor, um instalador estrangeiro. Proibir resolveria nosso
bug tirando acessibilidade da pessoa, que é trocar um defeito nosso por uma
barreira dela.

**O app passou a sobreviver à tradução** (`lib/dom-tradutor.ts`, chamado no
`main.tsx` antes de montar): `removeChild` e `insertBefore` ficam tolerantes a
nó com pai trocado. Quando o pai real é um embrulho que está dentro do pai
esperado (o `<font>` do Tradutor), remove o **embrulho**, que é quem de fato
ocupa o lugar — assim não fica texto fantasma. Quando não dá para localizar,
não faz nada e devolve o nó: sobra no máximo um pedaço de texto velho, muito
melhor que a aplicação morta.

**E não engole em silêncio:** toda atuação da rede de segurança vira registro
no servidor, escopo `global`. O ponto não é esconder o problema, é não deixar
que ele derrube o sistema, seguindo visível para quem investiga — remendo que
apaga o próprio rastro é como se perde o controle. O teto e a janela do
`relatarErro` impedem enxurrada.

`lang="pt-BR"` fica, porque é verdade e tira o gatilho para quem usa o navegador
em português. Verificado A/B no mesmo harness: **sem** proteção, `NotFoundError`
e raiz morta; **com** proteção, erro nulo, app vivo, contador seguindo
respondendo e um aviso registrado. Ninguém precisa mexer em configuração de
navegador.

**Lição de método.** Três dias investigando sintoma, e a causa estava numa
linha do `index.html` que ninguém olhava porque "é SEO". Dois erros meus no
caminho: a hipótese do bundle velho (descartada pelo `access_log`) e a premissa
de que ele usava celular em obra (ele está em Chrome no Windows). O que
realmente resolveu foi a **mensagem de erro crua** — que só chegou porque a
tela de erro de 11/12 passou a mostrar versão, rota, hora e mensagem com botão
de copiar. O registro no servidor (17/12) existe para a próxima vez não
depender de alguém tirar print.

### "Tenho que dar enter para a página carregar" e "não consigo excluir" — 2026-12-11
Relato do Thiago (`gestor_obras`): **todos** os bugs já corrigidos continuavam
acontecendo com ele. Dez correções não desaparecem juntas — isso é um sintoma,
não dez. Investigação, na ordem:

**Endereço errado — descartado.** `gestao-de-projetos.replit.app` está morto
(404). `gestao-de-projetos.vercel.app` está vivo, mas é **outro sistema**
("Gestão de Projetos - HSA": Supabase Auth, dhtmlx/Konva/Leaflet, fala direto
com outro projeto Supabase). E as sessões dele no `access_log` são sessões do
**Clerk**, gravadas pelo nosso `requireAuth` — ele está no sistema certo.

**Aba velha — descartado.** Ele autenticou novo em 11/12 às 14:55, e sessão
nova exige carregar a página. O build no ar naquela hora era `9146757`, que já
tinha todas as correções funcionais.

**A causa real: o `ErroDePagina` nunca se resetava.** `getDerivedStateFromError`
gravava o erro e **nada limpava esse estado**. Como o boundary embrulha o
`<Switch>` inteiro, depois do primeiro erro em qualquer página a área de
conteúdo ficava presa na tela de erro — a pessoa clicava no menu e nada
mudava. A única saída era recarregar na mão: **é exatamente "preciso dar enter
para carregar"**. E qualquer bug corrigido depois continuava "acontecendo",
porque a tela nunca chegava a ser renderizada de novo. Agora o boundary recebe
`rota` e limpa o erro quando a rota muda.

Também não havia `componentDidCatch`: o erro não ia a lugar nenhum, e a tela
afirmava "geralmente é a conexão" — palpite no lugar do fato. Agora registra no
console e **mostra** versão, página, hora e a mensagem, com botão de copiar.
Num sistema sem monitoramento, quem está na tela é a única testemunha.

**Exclusão de projeto:** a confirmação comparava o nome digitado com
igualdade exata (`deleteConfirmName !== project.name`). Espaço sobrando no
banco, caixa diferente ou dois espaços entre palavras deixavam o botão cinza
para sempre — e do outro lado isso lê como "o sistema não deixa excluir".
Agora normaliza pontas, espaços repetidos e caixa (`normalizarNome`); acento
continua exigido, porque a exclusão é irreversível. E quando não bate, a tela
diz o que falta em vez de só desabilitar.

**Buraco fechado no mesmo dia.** A tela de erro saiu do `App.tsx` para
`components/erro-boundary.tsx`, como uma classe só usada em dois níveis:
`escopo="pagina"` (com `rota`, dentro do `Layout`) e `escopo="aplicacao"` (sem
`rota`, no `main.tsx`, por fora de tudo — pega erro no `Layout`, no roteador e
no provedor de autenticação). Sem `rota` na raiz de propósito: se a casca
quebrou não há para onde navegar, e recarregar é a única saída honesta.

Esse arquivo **não importa nada além do React**, nem o nosso `Button`: é a
última tela antes do branco, e não pode cair junto com o componente que a fez
aparecer. Classes do Tailwind podem ficar — o CSS é arquivo separado e
sobrevive ao JavaScript quebrado. Não há recarga automática: erro
determinístico na raiz viraria laço de recarga, e aí a pessoa não consegue nem
ler o que houve para contar.

Verificado no navegador, não só por tipo: harness isolado com o componente
real compilado por esbuild e o CSS de produção. Confirmados (a) página quebra
→ tela de erro em vez de branco, (b) trocar de rota → conteúdo volta, que é a
correção do "preciso dar enter", (c) escopo de aplicação com sua própria
mensagem, (d) tema escuro legível, (e) **o caminho de falha da cópia**: com a
permissão de área de transferência negada, o botão não ficava em silêncio —
agora a tela manda selecionar o texto à mão. Botão que não faz nada ao ser
clicado é a mesma armadilha do botão cinza sem explicação.

## Migrações já aplicadas no Supabase
`metrics_snapshots` (tabela) · `tasks.started_at` · `attachments.category` · `user_role` + valor `projetista_gestor` (ALTER TYPE) · `installation_events.assistencia_id` · `access_log` (0022, log de acesso) · **`access_log.app_version` (2026-12-11)** · **cascata nas chaves para `projects`/`tasks` (2026-12-10)** · **prazo contratual: `em_implantacao` no enum `project_status`, 7 colunas novas em `projects` e tabela `feriados` (2026-12-10)** · **`projects.endereco` (2026-12-10)**. Seed de demo: `scripts/seed-demo.sql` (dados [DEMO], datas relativas, bloco de limpeza no fim).

### Gestor de Obras passou a poder excluir projeto — 2026-12-17
Relato: "o Thiago não consegue excluir um projeto". Não era bug de tela: o
servidor barrava `gestor_obras` explicitamente no `DELETE /projects/:id`. Mas
**a tela oferecia a lixeira assim mesmo** — ela mora dentro do grupo liberado
por `canEdit`, que inclui `gestor_obras`, sem a checagem de papel que o botão
**Arquivar** ao lado tem. O caminho dele era: ver a lixeira → ler "ação
irreversível" → digitar o nome inteiro do projeto → levar 403. Pior que não ter
botão: a tela prometeu e cobrou trabalho antes de negar.

**Decisão: liberar, não esconder.** Quem toca a obra é quem descobre que o
projeto não vai mais acontecer. O bloqueio saiu do servidor; a tela não precisou
mudar.

A contrapartida é o rastro, e ele é a parte que importa:

- `audit_logs.actor_role` guarda o papel que a pessoa tinha **no momento da
  ação**, na própria linha. De propósito, em vez de consultar `users` depois:
  papel muda, e o registro precisa continuar valendo. Nulo = gravado antes da
  coluna existir, **não** "sem papel". SQL em `scripts/audit-actor-role.sql`.
- `logAudit` **exige** `actorRole`. Ação nova no histórico não consegue esquecer
  o papel em silêncio — o compilador cobra. Os 11 pontos de chamada já tinham
  `req.appUser` em mãos.
- **Registro e exclusão na mesma transação.** `logAudit` engole o próprio erro e
  segue, o que serve para "tarefa editada" (a tarefa continua lá para ser
  consultada) e **não** serve para exclusão: falha isolada da gravação deixaria
  o projeto sumido sem quem nem quando, sem a que recorrer. Agora os dois
  acontecem juntos ou nenhum acontece, e a tela diz que nada foi excluído.
  Exclusão sem rastro virou impossível, não apenas improvável.
- `/auditoria` mostra papel e e-mail junto do nome: nome se repete, e num
  registro de exclusão precisa apontar para uma pessoa só.

Quem pode excluir **não alcança o rastro**: `/auditoria` não está nas rotas do
`gestor_obras`, a listagem geral exige papel de gestor no servidor, e não existe
endpoint para apagar registro de auditoria.

**Ordem do deploy importou:** o SQL rodou ANTES do push. Sem a coluna, todo
insert no histórico falha — e `logAudit` engole esse erro. O histórico pararia
de gravar em silêncio, não só as exclusões.

### O que de fato aconteceu, e o que o silêncio custou — 2026-12-17/18
O `alter table` **não chegou ao banco de produção** (`tem_coluna_actor_role = 0`).
Entre o deploy e a correção, **toda** gravação de histórico falhou — não só as
exclusões. O único sintoma foi a exclusão do Thiago não completar, e só porque
aquela estava amarrada à transação. O resto sumiu sem deixar sinal.

Duas correções saíram disso, e as duas são sobre **culpar a parte certa e não
calar**:

**O `catch` culpava o histórico por qualquer falha da transação.** O `app.ts` já
traduz 23503 em 409 nomeando a tabela que segurou a exclusão — e esse 409 nunca
chegava, porque o `catch` engolia antes. Agora só a falha do insert vira
`HistoricoIndisponivel`; o resto sobe para o handler global. A mensagem do
histórico carrega o código do Postgres (42703 = coluna inexistente, 42501 =
permissão/RLS), então a tela diz o que investigar.

**`logAudit` denuncia quando não consegue gravar.** Continua engolindo o erro de
propósito — tarefa editada não pode deixar de ser editada porque a anotação
falhou —, mas agora a falha vira linha em `client_errors` com escopo `servidor`,
visível em /acessos → **Falhas registradas** (a seção deixou de se chamar "Telas
que quebraram", porque deixou de ser só telas). O `log.warn` da Vercel ninguém
abre; essa lista o gestor já olha. Se nem essa gravação funcionar, sobra o
`warn` e para por aí: insistir trocaria um problema por dois.

O escopo `servidor` não está na lista aceita pelo `POST /client-errors`, então
navegador nenhum consegue se passar por servidor.

### Exclusão de projeto/tarefa depende de ON DELETE CASCADE
Excluir é um `DELETE` direto na tabela — não há limpeza de filhos no código, de
propósito: quem garante é o banco. Chave estrangeira apontando para `projects` ou
`tasks` **sem** `ON DELETE CASCADE` faz o Postgres recusar a exclusão (erro 23503),
e o sintoma só aparece quando existe o primeiro registro filho — pode ficar meses
escondido. Foi exatamente o que aconteceu em 2026-12-10, depois da limpeza de dados.

**Toda tabela nova que referenciar `projects` ou `tasks` nasce com `ON DELETE CASCADE`.**
Para auditar e corrigir de uma vez, veja o par de SQLs no histórico desta data: um
lista `pg_constraint` com `confdeltype` por tabela, o outro recria as chaves fora do
padrão. Exceção proposital: `audit_logs` guarda `entity_id` como número solto, sem FK,
então o registro de "projeto X excluído" sobrevive ao projeto. Arquivos no Storage não
são apagados pela cascata — ficam órfãos no bucket.

O servidor traduz 23503 em **409** nomeando a tabela que segurou a exclusão
(`app.ts`), e o cliente mostra essa mensagem via `lib/erros.ts` →
`mensagemDoErro()`, que lê o corpo do erro nos dois formatos que convivem no código
(`.data` do `ApiError` gerado e `.response.data` herdado do axios). **Atenção:** a
maioria dos `onError` do app ainda lê só o formato do axios e por isso descarta a
mensagem do servidor — migrar os demais para `mensagemDoErro()` está no backlog.

## Convenções de desenvolvimento
- Contrato-first: `lib/api-spec/openapi.yaml` → `pnpm --filter @workspace/api-spec run codegen`; nunca editar `generated/`.
- pnpm **10** (packageManager fixado). Deploy: Vercel na `main` (todo push na main = produção).
- iCloud no Desktop gera duplicatas `" 2.ts"`: nunca `git add -A`; limpar com `find -E lib artifacts -type f -regex '.* [0-9]+\.(ts|tsx)' -delete` e conferir `git status` antes do push.
- Componente novo: verificar que está MONTADO (grep da string no chunk do build).
- **Dicas nos botões**: `components/dica.tsx` (Tooltip; TooltipProvider já está no App). Todo botão de ação novo ganha `<Dica texto="...">` dizendo o RESULTADO, não o rótulo — a maioria dos usuários não abre a tela de Ajuda.
- Erros de tipo em cascata: limpar `lib/**/dist` + `*.tsbuildinfo` e rebuildar.

## Pendências conhecidas (backlog)
- `onError` do app lendo `err.response.data.error` (formato axios) em vez de `mensagemDoErro()`: enquanto não migrar, toda explicação que o servidor manda é trocada pelo texto genérico "Tente novamente".
- Campo item 2: fluxo câmera-first (foto na pendência) + áudio no relato.
- Campo item 5: offline/PWA (maior gap vs Fieldwire). QR code na peça (fase 2 do wizard).
- Wizard "modo campo" T0→T5 do instalador (desenhado, não implementado).
- Ver como com somente-leitura real; frequência de visita configurável por fase.
- Ajuda: seções antigas podem divergir após os últimos refinos (revisar).
