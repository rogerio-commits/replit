-- Calendário de dias não trabalhados — 2026 (resto), 2027, 2028 e 2029.
--
-- Esta tabela é lida pelo cálculo do prazo contratual e do tempo parado em
-- cada fase. A regra é simples e literal: **toda linha aqui é um dia em que a
-- fábrica não trabalha.** O `tipo` é só rótulo para leitura humana; a conta
-- trata nacional, facultativo e recesso exatamente igual.
--
-- Por isso: se a Ulimax TRABALHA num dia listado abaixo, apague a linha. Deixar
-- um dia a mais aqui alonga todo prazo calculado em um dia.
--
-- Datas móveis (Carnaval, Sexta-feira Santa, Corpus Christi) foram calculadas
-- pelo algoritmo da Páscoa, não digitadas. Conferência rápida: Carnaval cai
-- sempre em segunda/terça, Sexta-feira Santa na sexta, Corpus Christi na quinta.
--
-- ATENÇÃO aos "facultativo": Carnaval e Corpus Christi NÃO são feriados
-- nacionais por lei — são ponto facultativo federal. Entraram porque a maioria
-- das fábricas para. Se a sua não para, apague.
--
-- Pode rodar mais de uma vez: a guarda no fim evita duplicar.

INSERT INTO feriados (inicio, fim, descricao, tipo)
SELECT v.inicio::date, v.fim::date, v.descricao, v.tipo
FROM (VALUES
  ('2026-12-25','2026-12-25','Natal','nacional'),
  ('2027-01-01','2027-01-01','Confraternização Universal','nacional'),
  ('2027-02-08','2027-02-09','Carnaval','facultativo'),
  ('2027-03-26','2027-03-26','Sexta-feira Santa','nacional'),
  ('2027-04-21','2027-04-21','Tiradentes','nacional'),
  ('2027-05-01','2027-05-01','Dia do Trabalho','nacional'),
  ('2027-05-27','2027-05-27','Corpus Christi','facultativo'),
  ('2027-09-07','2027-09-07','Independência','nacional'),
  ('2027-10-12','2027-10-12','Nossa Senhora Aparecida','nacional'),
  ('2027-11-02','2027-11-02','Finados','nacional'),
  ('2027-11-15','2027-11-15','Proclamação da República','nacional'),
  ('2027-11-20','2027-11-20','Consciência Negra','nacional'),
  ('2027-12-25','2027-12-25','Natal','nacional'),
  ('2028-01-01','2028-01-01','Confraternização Universal','nacional'),
  ('2028-02-28','2028-02-29','Carnaval','facultativo'),
  ('2028-04-14','2028-04-14','Sexta-feira Santa','nacional'),
  ('2028-04-21','2028-04-21','Tiradentes','nacional'),
  ('2028-05-01','2028-05-01','Dia do Trabalho','nacional'),
  ('2028-06-15','2028-06-15','Corpus Christi','facultativo'),
  ('2028-09-07','2028-09-07','Independência','nacional'),
  ('2028-10-12','2028-10-12','Nossa Senhora Aparecida','nacional'),
  ('2028-11-02','2028-11-02','Finados','nacional'),
  ('2028-11-15','2028-11-15','Proclamação da República','nacional'),
  ('2028-11-20','2028-11-20','Consciência Negra','nacional'),
  ('2028-12-25','2028-12-25','Natal','nacional'),
  ('2029-01-01','2029-01-01','Confraternização Universal','nacional'),
  ('2029-02-12','2029-02-13','Carnaval','facultativo'),
  ('2029-03-30','2029-03-30','Sexta-feira Santa','nacional'),
  ('2029-04-21','2029-04-21','Tiradentes','nacional'),
  ('2029-05-01','2029-05-01','Dia do Trabalho','nacional'),
  ('2029-05-31','2029-05-31','Corpus Christi','facultativo'),
  ('2029-09-07','2029-09-07','Independência','nacional'),
  ('2029-10-12','2029-10-12','Nossa Senhora Aparecida','nacional'),
  ('2029-11-02','2029-11-02','Finados','nacional'),
  ('2029-11-15','2029-11-15','Proclamação da República','nacional'),
  ('2029-11-20','2029-11-20','Consciência Negra','nacional'),
  ('2029-12-25','2029-12-25','Natal','nacional')
) AS v(inicio, fim, descricao, tipo)
WHERE NOT EXISTS (
  SELECT 1 FROM feriados f
  WHERE f.inicio = v.inicio::date AND f.descricao = v.descricao
);

-- ── Recesso coletivo da fábrica ─────────────────────────────────────────────
-- Este é o item de maior impacto do arquivo: as semanas paradas em dezembro
-- deslocam o prazo de todo projeto que atravessa a virada do ano.
--
-- `fim` é INCLUSIVO: 2027-01-10 é dia parado, e a volta é 2027-01-11.
--
-- 2026/27 CONFIRMADO pelo gestor em 12/12/2026: 21/12 (segunda) a 10/01
-- (domingo), três semanas. Meu chute anterior terminava em 04/01 — quatro dias
-- úteis a menos, o que empurrava para trás o prazo de todo projeto cujo prazo
-- caía de 05/01 em diante.
--
-- 2027/28 CONFIRMADO em 12/12/2026: 20/12 (segunda) a 09/01 (domingo), volta
-- 10/01. Mesma forma do ano anterior — segunda a domingo, 21 dias. Meu chute
-- terminava em 03/01, quatro dias úteis a menos.
--
-- 2028/29 em diante NÃO existe no arquivo. Não é esquecimento: inventar a data
-- é o erro que este bloco já causou uma vez. Quando a fábrica definir, entra
-- aqui — e até lá nenhum projeto atravessa aquela virada.

INSERT INTO feriados (inicio, fim, descricao, tipo)
SELECT v.inicio::date, v.fim::date, v.descricao, v.tipo
FROM (VALUES
  ('2026-12-21', '2027-01-10', 'Recesso coletivo', 'recesso'),
  ('2027-12-20', '2028-01-09', 'Recesso coletivo', 'recesso')
) AS v(inicio, fim, descricao, tipo)
-- Sem esta trava, rodar o arquivo duas vezes duplicava o recesso. Não mudava a
-- conta (os mesmos dias entram num Set), mas duplicava a linha na tela de
-- calendário — e um recesso aparecendo duas vezes faz qualquer um desconfiar
-- do número que está do lado.
WHERE NOT EXISTS (
  SELECT 1 FROM feriados f WHERE f.tipo = 'recesso' AND f.inicio = v.inicio::date
);

-- ── Feriados móveis, estaduais e municipais ─────────────────────────────────
-- A fábrica fica em TIETÊ/SP (informado pelo gestor em 12/12/2026).
--
-- Estes faltavam inteiros e param a produção igual aos nacionais fixos. Dez
-- dias úteis a menos no calendário de 2026–2029 — e feriado que falta sempre
-- ADIANTA a data prometida, nunca atrasa. Erro silencioso e a favor do erro.
--
-- Sexta-feira Santa é móvel: Páscoa menos 2. As datas abaixo vieram do
-- algoritmo gregoriano e foram conferidas contra as Páscoas conhecidas de
-- 2026–2029 (05/04, 28/03, 16/04, 01/04).
--
-- 09/07 é estadual (Revolução Constitucionalista). 08/03 é o aniversário de
-- Tietê, pela Lei Municipal 2.688/2002 — fonte: anexo de feriados municipais
-- do TRT-15 e calendário oficial da prefeitura, que citam a mesma lei.
--
-- AINDA FALTA: Tietê tem um segundo feriado religioso municipal pela mesma
-- lei, e as fontes divergem sobre a data (15/08, 15/04 e 16/06 aparecem em
-- listas diferentes). Não entra aqui enquanto não for confirmado no RH —
-- chutar data aqui é exatamente o erro que o recesso causou.

INSERT INTO feriados (inicio, fim, descricao, tipo)
SELECT v.inicio::date, v.inicio::date, v.descricao, v.tipo
FROM (VALUES
  -- Sexta-feira Santa (nacional, móvel)
  ('2026-04-03', 'Sexta-feira Santa', 'nacional'),
  ('2027-03-26', 'Sexta-feira Santa', 'nacional'),
  ('2028-04-14', 'Sexta-feira Santa', 'nacional'),
  ('2029-03-30', 'Sexta-feira Santa', 'nacional'),
  -- Estadual de São Paulo
  ('2026-07-09', 'Revolução Constitucionalista (SP)', 'local'),
  ('2027-07-09', 'Revolução Constitucionalista (SP)', 'local'),
  ('2028-07-09', 'Revolução Constitucionalista (SP)', 'local'),
  ('2029-07-09', 'Revolução Constitucionalista (SP)', 'local'),
  -- Municipal de Tietê (Lei 2.688/2002)
  ('2026-03-08', 'Aniversário de Tietê', 'local'),
  ('2027-03-08', 'Aniversário de Tietê', 'local'),
  ('2028-03-08', 'Aniversário de Tietê', 'local'),
  ('2029-03-08', 'Aniversário de Tietê', 'local')
) AS v(inicio, descricao, tipo)
WHERE NOT EXISTS (
  SELECT 1 FROM feriados f WHERE f.inicio = v.inicio::date AND f.descricao = v.descricao
);

-- ── Carnaval e Corpus Christi ───────────────────────────────────────────────
-- NÃO entram automaticamente: não são feriado nacional obrigatório, são ponto
-- facultativo. A maioria das fábricas de SP para, mas isso é decisão desta
-- fábrica, não minha — e são 12 dias úteis, mais que todos os de cima juntos.
-- Descomente o bloco se a fábrica para nessas datas.
--
-- INSERT INTO feriados (inicio, fim, descricao, tipo)
-- SELECT v.inicio::date, v.inicio::date, v.descricao, 'local'
-- FROM (VALUES
--   ('2026-02-16','Carnaval'),('2026-02-17','Carnaval'),('2026-06-04','Corpus Christi'),
--   ('2027-02-08','Carnaval'),('2027-02-09','Carnaval'),('2027-05-27','Corpus Christi'),
--   ('2028-02-28','Carnaval'),('2028-02-29','Carnaval'),('2028-06-15','Corpus Christi'),
--   ('2029-02-12','Carnaval'),('2029-02-13','Carnaval'),('2029-05-31','Corpus Christi')
-- ) AS v(inicio, descricao)
-- WHERE NOT EXISTS (
--   SELECT 1 FROM feriados f WHERE f.inicio = v.inicio::date AND f.descricao = v.descricao
-- );

-- ── Conferência ─────────────────────────────────────────────────────────────
-- Rode depois para ver o que entrou. O que cai em fim de semana não afeta
-- prazo nenhum (já não era dia útil) — a coluna avisa.

SELECT
  inicio, fim, descricao, tipo,
  (fim - inicio) + 1 AS dias,
  to_char(inicio, 'TMDy') AS cai_em,
  CASE WHEN inicio = fim AND extract(isodow FROM inicio) >= 6
       THEN 'fim de semana — não muda prazo' END AS observacao
FROM feriados
ORDER BY inicio;
