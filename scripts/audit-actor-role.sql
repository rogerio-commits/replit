-- Registra tambem o PAPEL de quem fez a acao no historico (audit_logs).
--
-- Motivo: o Gestor de Obras passou a poder excluir projetos. O historico ja
-- guardava quem (nome e e-mail) e quando, mas nao com que autoridade. Sem isso,
-- a pergunta "quem excluiu esse projeto, e ele podia?" so se responde olhando o
-- papel ATUAL da pessoa em `users` -- que pode ter mudado desde entao.
--
-- A coluna nasce aceitando nulo de proposito: as linhas antigas ficam como
-- estao, sem invencao de dado. Nulo aqui significa "gravado antes desta coluna
-- existir", e nao "sem papel".

alter table public.audit_logs
  add column if not exists actor_role text;

-- Conferencia: deve listar actor_role entre as colunas.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'audit_logs'
order by ordinal_position;

-- Conferencia: as exclusoes de projeto ja registradas ate agora.
-- Depois de rodar o SQL e subir o deploy, as novas devem vir com actor_role
-- preenchido; as de antes continuam nulas.
select created_at, entity_name, actor_name, actor_email, actor_role
from public.audit_logs
where entity_type = 'project' and action = 'deleted'
order by created_at desc
limit 20;
