-- Tabela de erros de tela (17/12/2026)
--
-- O `ErroDePagina` ja mostrava versao, pagina, hora e mensagem com botao de
-- copiar. So que isso depende da pessoa copiar, mandar e a mensagem sobreviver
-- ao caminho -- e com um instalador em obra, no celular, no meio do servico,
-- isso nao acontece: ele recarrega, segue o dia, e o relato chega dias depois
-- como "o sistema trava". Dez bugs "voltando" para a mesma pessoa e um
-- sintoma, nao dez.
--
-- Enquanto este SQL nao rodar, o app NAO quebra: a rota de gravacao engole o
-- 42P01 e a de leitura devolve lista vazia. So que tambem nao registra nada --
-- entao erro que acontecer antes disso se perde.
--
-- Rode tudo de uma vez: criar a tabela sem a RLS deixaria ela aberta a quem
-- tiver a anon key no intervalo entre um comando e outro.

create table if not exists public.client_errors (
  id          serial primary key,
  user_id     integer not null,
  email       text    not null default '',
  -- 'pagina' (a area de conteudo quebrou, o menu seguiu de pe) ou 'aplicacao'
  -- (a casca quebrou -- mais grave, nao ha para onde navegar).
  escopo      text    not null default 'pagina',
  rota        text,
  mensagem    text    not null,
  -- componentStack do React: diz QUAL componente quebrou.
  pilha       text,
  -- Commit do bundle que a aba rodava. E o que separa "bug real" de "aba
  -- velha" -- sem isso os dois sao indistinguiveis.
  app_version text,
  user_agent  text,
  criado_em   timestamptz not null default now()
);

-- A tela sempre lista do mais recente para o mais antigo.
create index if not exists client_errors_criado_em_idx
  on public.client_errors (criado_em desc);

-- RLS ligada, zero politicas: barra o PostgREST (papel `authenticator`, que nao
-- ignora RLS) e nao toca no app (papel `postgres`, com BYPASSRLS). Mesmo padrao
-- das outras 33 tabelas -- ver scripts/rls.sql.
--
-- Aqui isso pesa mais que no resto: a tabela guarda mensagem de erro e pilha de
-- componentes, que descrevem o interior do sistema.
alter table public.client_errors enable row level security;

-- Confere: deve voltar rls_ligada = true e politicas = 0.
select c.relrowsecurity as rls_ligada,
       (select count(*) from pg_policies p
         where p.schemaname = 'public' and p.tablename = 'client_errors') as politicas
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'client_errors';

-- ─────────────────────────────────────────────────────────────────────────────
-- DEPOIS: o que o Thiago esta rodando
-- ─────────────────────────────────────────────────────────────────────────────

-- Responde "bug real ou aba velha" antes de qualquer investigacao. Compare
-- `versao` com o build no ar em https://ulimax-projetos.vercel.app/version.json
-- NULL = aba anterior a 11/12/2026, que ja e a resposta: codigo antigo.
select u.email,
       u.role,
       a.app_version                                   as versao,
       a.started_at                                    as sessao_desde,
       a.last_seen_at                                  as visto_por_ultimo,
       date_trunc('minute', now() - a.last_seen_at)     as ha_quanto_tempo
from access_log a
join users u on u.id = a.user_id
order by a.last_seen_at desc
limit 20;

-- E, quando a tabela acima ja estiver gravando, os erros dele:
--
-- select criado_em, escopo, rota, app_version, mensagem
-- from client_errors
-- where email = 'obras@ulimax.com.br'
-- order by criado_em desc
-- limit 20;
