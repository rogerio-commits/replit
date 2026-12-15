-- RLS nas tabelas que o linter do Supabase apontou (2026-12-15)
--
-- Por que isso importa, mesmo o app nao usando a API publica do Supabase:
-- todo projeto Supabase expoe PostgREST em /rest/v1/, e PostgREST aceita a
-- ANON KEY. A anon key NAO e um segredo por desenho -- ela existe para ir no
-- navegador, aparece no painel e nas configuracoes do projeto. Quem tiver essa
-- chave le e ESCREVE em qualquer tabela de `public` sem RLS.
--
-- Nesta aplicacao a anon key nunca foi publicada: nao ha supabase-js no
-- frontend e nenhuma anon key no repositorio (so a SERVICE_ROLE, no servidor,
-- usada apenas para o Storage). O banco e acessado por DATABASE_URL via
-- Drizzle. Entao a exposicao exige que alguem obtenha a chave -- mas ela e uma
-- chave feita para ser publica, e tratar isso como segredo e o modelo errado.
--
-- O risco concreto nao e leitura: o calendario da fabrica nao e sigiloso.
-- E ESCRITA em `feriados`. Apagar linhas dessa tabela muda, em silencio, o
-- prazo contratual de TODOS os projetos -- e sempre para mais cedo, que e
-- exatamente o modo de falha que passamos a semana fechando. Nao ha tela que
-- denuncie: o aviso de "calendario vazio" so dispara se a tabela ficar vazia,
-- nao se faltarem linhas.
--
-- ORDEM DE EXECUCAO: rode o BLOCO 1 primeiro e leia o resultado. So rode o
-- BLOCO 2 se o bloco 1 confirmar que o papel do app ignora RLS.

-- ─────────────────────────────────────────────────────────────────────────────
-- BLOCO 1 -- DIAGNOSTICO (so leitura, nao muda nada)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1a. Qual papel o APP usa, e ele ignora RLS?
--
-- Atencao: current_user aqui e o papel do EDITOR SQL, nao o do app. Por isso
-- a pergunta e feita pelas conexoes abertas: quem esta de fato conectado.
-- Esperado: um papel com ignora_rls = true ou superusuario = true. Se o papel
-- do app aparecer com os dois FALSE, NAO rode o bloco 2 -- ligar RLS sem
-- politica tiraria o app do ar inteiro.
select a.usename                as papel,
       count(*)                 as conexoes,
       r.rolsuper               as superusuario,
       r.rolbypassrls           as ignora_rls
from pg_stat_activity a
join pg_roles r on r.rolname = a.usename
where a.datname = current_database()
group by a.usename, r.rolsuper, r.rolbypassrls
order by 2 desc;

-- 1b. Situacao de RLS em TODAS as tabelas de public.
--
-- Serve para confirmar que o relatorio do linter estava completo. Se so
-- `feriados` e `backup_final_date_20261210` vierem com rls_ligada = false, o
-- bloco 2 resolve tudo. Se aparecerem outras, use a varredura do bloco 3.
-- `forcada` importa: com FORCE, nem o dono escapa da RLS.
select c.relname                                          as tabela,
       c.relrowsecurity                                   as rls_ligada,
       c.relforcerowsecurity                              as forcada,
       pg_get_userbyid(c.relowner)                        as dono,
       (select count(*) from pg_policies p
         where p.schemaname = 'public'
           and p.tablename = c.relname)                   as politicas
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
order by c.relrowsecurity, c.relname;

-- ─────────────────────────────────────────────────────────────────────────────
-- BLOCO 2 -- A CORRECAO (so depois de ler o bloco 1)
-- ─────────────────────────────────────────────────────────────────────────────

-- RLS ligada SEM nenhuma politica = PostgREST nega tudo (anon e authenticated),
-- enquanto o dono da tabela e papeis com BYPASSRLS continuam passando. E por
-- isso que as outras 31 tabelas ja estao assim e o app nunca percebeu.
-- Nao se cria politica nenhuma de proposito: quem autoriza nesta aplicacao e o
-- Clerk no servidor, nao o banco. Politica aqui seria uma segunda regra de
-- permissao para manter em dia -- o mesmo erro das duas listas de feriado.
alter table public.feriados enable row level security;
alter table public.backup_final_date_20261210 enable row level security;

-- Confere: as duas devem voltar com rls_ligada = true e politicas = 0.
select c.relname       as tabela,
       c.relrowsecurity as rls_ligada,
       (select count(*) from pg_policies p
         where p.schemaname = 'public'
           and p.tablename = c.relname) as politicas
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('feriados', 'backup_final_date_20261210');

-- Prova de que o app nao foi afetado: tem que devolver as linhas normalmente.
select count(*) as linhas_feriados, min(inicio) as primeiro, max(fim) as ultimo
from public.feriados;

-- ─────────────────────────────────────────────────────────────────────────────
-- BLOCO 3 -- VARREDURA (so se o bloco 1b mostrar outras tabelas sem RLS)
-- ─────────────────────────────────────────────────────────────────────────────

-- Liga RLS em toda tabela de public que ainda nao tem, sem criar politica.
-- Imprime o que fez. Rodar duas vezes nao faz nada na segunda.
do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relrowsecurity = false
  loop
    execute format('alter table public.%I enable row level security', t.relname);
    raise notice 'RLS ligada em %', t.relname;
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- BLOCO 4 -- OPCIONAL: aposentar a tabela de backup
-- ─────────────────────────────────────────────────────────────────────────────

-- `backup_final_date_20261210` guarda as datas antigas de antes da correcao do
-- marco zero (10/12/2026). A correcao ja foi validada em producao -- a query de
-- conferencia deu `viraram_atrasados = 0`. Dropar some com um dos dois achados
-- do linter de vez, em vez de proteger dado que nao serve mais.
--
-- NAO rode junto com o bloco 2. Deixe o backup existir ate voce ter certeza de
-- que nenhum projeto precisou da data antiga. Quando tiver:
--
--   drop table public.backup_final_date_20261210;
