-- Diagnostico: exclusao de projeto falhando ao gravar o historico (17/12/2026).
-- Rode os tres blocos e me mande o resultado dos tres.

-- 1) A coluna actor_role existe mesmo?
-- Esperado: UMA linha, actor_role / text / YES.
-- ZERO linhas = o alter table nao chegou neste banco (rodou em outro projeto,
-- ou deu erro). Seria o erro 42703 (undefined_column) no insert.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'audit_logs'
  and column_name = 'actor_role';

-- 2) O historico ainda esta gravando?
-- Como o logAudit engole o proprio erro, ele pode ter parado em silencio.
-- Esperado: linhas de hoje. Se a mais recente for antiga, o historico parou
-- de gravar em alguma data -- e essa data diz o que aconteceu.
select max(created_at) as ultimo_registro,
       count(*) filter (where created_at > now() - interval '1 day') as nas_ultimas_24h,
       count(*) as total
from public.audit_logs;

-- 3) RLS em audit_logs, e o papel da conexao ignora RLS?
-- Tabela com RLS ligada e zero politicas so aceita escrita de papel com
-- rolbypassrls. Se relrowsecurity = true E o papel abaixo tiver
-- ignora_rls = false, o insert e recusado em silencio (0 linhas afetadas)
-- ou com erro 42501.
select c.relname as tabela,
       c.relrowsecurity as rls_ligada,
       (select count(*) from pg_policies p
         where p.schemaname = 'public' and p.tablename = c.relname) as politicas
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('audit_logs', 'projects');

select current_user as papel_da_conexao,
       (select rolbypassrls from pg_roles where rolname = current_user) as ignora_rls;
