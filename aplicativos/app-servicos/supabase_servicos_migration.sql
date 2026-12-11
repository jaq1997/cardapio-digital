-- ==========================================================================
-- MIGRAÇÃO — EVOLUX CATÁLOGO SERVIÇOS (AGENDAMENTO)
-- Supabase (PostgreSQL) — Multi-Tenant com Isolamento por store_id
--
-- Execute este script no SQL Editor do seu Supabase Dashboard.
-- É idempotente: pode ser executado mais de uma vez com segurança.
--
-- Fluxo:
--   1. Lojista cadastra serviços (store_products) com duração
--   2. Lojista define a grade semanal (store_availability) e folgas (store_blocks)
--   3. Vitrine chama horarios_ocupados() e monta os horários livres
--   4. Cliente agenda via agendar() → depois abre o WhatsApp com o resumo
--   5. Lojista confirma/cancela no admin (cancelar libera o horário)
-- ==========================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. SERVIÇOS = PRODUTOS COM DURAÇÃO E MODO DE ATENDIMENTO
--    modo_atendimento:
--      'agenda'   → cliente escolhe dia/horário no site (ex.: tiragens)
--      'whatsapp' → sem horário: botão leva direto pro WhatsApp (ex.: trabalhos, "sob consulta")
ALTER TABLE public.store_products
  ADD COLUMN IF NOT EXISTS duracao_min INTEGER DEFAULT 60,
  ADD COLUMN IF NOT EXISTS modo_atendimento TEXT DEFAULT 'agenda';

-- Fuso da loja (todas as horas da grade são no horário local da loja)
ALTER TABLE public.store_branding
  ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'America/Sao_Paulo';


-- 2. GRADE SEMANAL DE ATENDIMENTO
--    dia_semana: 0=domingo ... 6=sábado. Vários intervalos por dia são permitidos
--    (ex.: 09:00–12:00 e 14:00–18:00).
CREATE TABLE IF NOT EXISTS public.store_availability (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id    TEXT NOT NULL,
  dia_semana  SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  inicio      TIME NOT NULL,
  fim         TIME NOT NULL CHECK (fim > inicio),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_availability_store
  ON public.store_availability (store_id, dia_semana);

ALTER TABLE public.store_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "availability_leitura_publica" ON public.store_availability;
CREATE POLICY "availability_leitura_publica" ON public.store_availability
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "availability_escrita_owner" ON public.store_availability;
CREATE POLICY "availability_escrita_owner" ON public.store_availability
  FOR ALL USING (auth.uid()::text = store_id)
  WITH CHECK (auth.uid()::text = store_id);


-- 3. BLOQUEIOS / FOLGAS PONTUAIS (ex.: "não atendo sexta à tarde")
--    Privado: a vitrine só enxerga o intervalo via horarios_ocupados().
CREATE TABLE IF NOT EXISTS public.store_blocks (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id    TEXT NOT NULL,
  inicio      TIMESTAMPTZ NOT NULL,
  fim         TIMESTAMPTZ NOT NULL CHECK (fim > inicio),
  motivo      TEXT DEFAULT '',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_blocks_store
  ON public.store_blocks (store_id, inicio);

ALTER TABLE public.store_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blocks_owner" ON public.store_blocks;
CREATE POLICY "blocks_owner" ON public.store_blocks
  FOR ALL USING (auth.uid()::text = store_id)
  WITH CHECK (auth.uid()::text = store_id);


-- 4. AGENDAMENTOS
CREATE TABLE IF NOT EXISTS public.appointments (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id        TEXT NOT NULL,
  product_id      TEXT,
  product_name    TEXT,
  preco           NUMERIC DEFAULT 0,
  inicio          TIMESTAMPTZ NOT NULL,
  fim             TIMESTAMPTZ NOT NULL CHECK (fim > inicio),
  customer_name   TEXT NOT NULL,
  customer_phone  TEXT NOT NULL,
  observacao      TEXT DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'pendente'
                  CHECK (status IN ('pendente', 'confirmado', 'cancelado', 'concluido')),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_store_inicio
  ON public.appointments (store_id, inicio);

-- Impede dois agendamentos sobrepostos na mesma loja (inclusive com durações
-- diferentes). Cancelados não contam, então cancelar libera o horário.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_sem_sobreposicao') THEN
    ALTER TABLE public.appointments
      ADD CONSTRAINT appointments_sem_sobreposicao
      EXCLUDE USING gist (store_id WITH =, tstzrange(inicio, fim, '[)') WITH &&)
      WHERE (status <> 'cancelado');
  END IF;
END $$;

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

-- Sem política de INSERT pública: o cliente agenda SOMENTE pela função agendar(),
-- que calcula o fim pela duração do serviço e valida a grade (evita alguém
-- inserir um "agendamento" de 30 dias e travar a agenda inteira).
DROP POLICY IF EXISTS "appointments_select_owner" ON public.appointments;
CREATE POLICY "appointments_select_owner" ON public.appointments
  FOR SELECT USING (auth.uid()::text = store_id);

DROP POLICY IF EXISTS "appointments_update_owner" ON public.appointments;
CREATE POLICY "appointments_update_owner" ON public.appointments
  FOR UPDATE USING (auth.uid()::text = store_id)
  WITH CHECK (auth.uid()::text = store_id);

DROP POLICY IF EXISTS "appointments_delete_owner" ON public.appointments;
CREATE POLICY "appointments_delete_owner" ON public.appointments
  FOR DELETE USING (auth.uid()::text = store_id);


-- 5. VITRINE: HORÁRIOS OCUPADOS (sem expor nome/telefone de ninguém)
CREATE OR REPLACE FUNCTION public.horarios_ocupados(
  p_store_id TEXT,
  p_de       TIMESTAMPTZ,
  p_ate      TIMESTAMPTZ
)
RETURNS TABLE (inicio TIMESTAMPTZ, fim TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.inicio, a.fim
    FROM appointments a
   WHERE a.store_id = p_store_id
     AND a.status <> 'cancelado'
     AND a.inicio < p_ate AND a.fim > p_de
  UNION ALL
  SELECT b.inicio, b.fim
    FROM store_blocks b
   WHERE b.store_id = p_store_id
     AND b.inicio < p_ate AND b.fim > p_de
  ORDER BY 1;
$$;

REVOKE ALL ON FUNCTION public.horarios_ocupados(TEXT, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.horarios_ocupados(TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated;


-- 6. VITRINE: AGENDAR
--    Retorna o agendamento criado (id, inicio, fim) para montar a mensagem do WhatsApp.
--    Erros que a vitrine deve tratar (campo "message" do erro do Supabase):
--      SERVICO_INVALIDO    → serviço não existe / inativo / não é agendável (modo 'whatsapp')
--      DADOS_INVALIDOS     → nome ou WhatsApp vazios
--      HORARIO_PASSADO     → horário já passou
--      FORA_DO_EXPEDIENTE  → fora da grade de atendimento
--      HORARIO_BLOQUEADO   → caiu numa folga/bloqueio
--      HORARIO_OCUPADO     → alguém agendou antes (mostrar "esse horário acabou de ser reservado")
CREATE OR REPLACE FUNCTION public.agendar(
  p_store_id   TEXT,
  p_product_id TEXT,
  p_inicio     TIMESTAMPTZ,
  p_nome       TEXT,
  p_whatsapp   TEXT,
  p_observacao TEXT DEFAULT ''
)
RETURNS TABLE (id UUID, inicio TIMESTAMPTZ, fim TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prod   store_products%ROWTYPE;
  v_tz     TEXT;
  v_fim    TIMESTAMPTZ;
  v_local_ini TIMESTAMP;
  v_local_fim TIMESTAMP;
  v_id     UUID;
BEGIN
  SELECT * INTO v_prod
    FROM store_products sp
   WHERE sp.id = p_product_id AND sp.store_id = p_store_id
     AND COALESCE(sp.status, 'ativo') = 'ativo'
     AND COALESCE(sp.modo_atendimento, 'agenda') = 'agenda';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SERVICO_INVALIDO';
  END IF;

  IF COALESCE(trim(p_nome), '') = '' OR length(regexp_replace(COALESCE(p_whatsapp, ''), '\D', '', 'g')) < 10 THEN
    RAISE EXCEPTION 'DADOS_INVALIDOS';
  END IF;

  IF p_inicio <= now() THEN
    RAISE EXCEPTION 'HORARIO_PASSADO';
  END IF;

  v_fim := p_inicio + make_interval(mins => COALESCE(NULLIF(v_prod.duracao_min, 0), 60));

  SELECT COALESCE(NULLIF(sb.timezone, ''), 'America/Sao_Paulo') INTO v_tz
    FROM store_branding sb WHERE sb.store_id = p_store_id LIMIT 1;
  v_tz := COALESCE(v_tz, 'America/Sao_Paulo');

  v_local_ini := p_inicio AT TIME ZONE v_tz;
  v_local_fim := v_fim    AT TIME ZONE v_tz;

  -- precisa caber inteiro dentro de um intervalo da grade, no mesmo dia
  IF v_local_ini::date <> v_local_fim::date AND v_local_fim::time <> '00:00' THEN
    RAISE EXCEPTION 'FORA_DO_EXPEDIENTE';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM store_availability av
     WHERE av.store_id = p_store_id
       AND av.dia_semana = EXTRACT(DOW FROM v_local_ini)::int
       AND v_local_ini::time >= av.inicio
       AND v_local_fim::time <= av.fim
  ) THEN
    RAISE EXCEPTION 'FORA_DO_EXPEDIENTE';
  END IF;

  IF EXISTS (
    SELECT 1 FROM store_blocks b
     WHERE b.store_id = p_store_id AND b.inicio < v_fim AND b.fim > p_inicio
  ) THEN
    RAISE EXCEPTION 'HORARIO_BLOQUEADO';
  END IF;

  BEGIN
    INSERT INTO appointments (store_id, product_id, product_name, preco, inicio, fim,
                              customer_name, customer_phone, observacao)
    VALUES (p_store_id, v_prod.id, v_prod.nome, COALESCE(v_prod.preco_grande, 0), p_inicio, v_fim,
            left(trim(p_nome), 120), left(trim(p_whatsapp), 30), left(COALESCE(p_observacao, ''), 500))
    RETURNING appointments.id INTO v_id;
  EXCEPTION WHEN exclusion_violation THEN
    RAISE EXCEPTION 'HORARIO_OCUPADO';
  END;

  RETURN QUERY SELECT v_id, p_inicio, v_fim;
END;
$$;

REVOKE ALL ON FUNCTION public.agendar(TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agendar(TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT) TO anon, authenticated;


-- 7. (OPCIONAL) LIBERAR PENDENTES QUE NÃO PAGARAM
--    Cancela agendamentos "pendente" criados há mais de N horas.
CREATE OR REPLACE FUNCTION public.liberar_pendentes_expirados(p_horas INTEGER DEFAULT 12)
RETURNS INTEGER
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH c AS (
    UPDATE appointments
       SET status = 'cancelado'
     WHERE status = 'pendente'
       AND created_at < now() - make_interval(hours => p_horas)
    RETURNING 1
  )
  SELECT count(*)::int FROM c;
$$;

REVOKE ALL ON FUNCTION public.liberar_pendentes_expirados(INTEGER) FROM PUBLIC, anon, authenticated;

-- Para rodar automático de hora em hora, ative a extensão pg_cron
-- (Dashboard → Database → Extensions) e descomente:
-- SELECT cron.schedule('liberar-pendentes', '0 * * * *',
--   $$SELECT public.liberar_pendentes_expirados(12)$$);


-- 8. RECARREGA O CACHE DO POSTGREST API
NOTIFY pgrst, 'reload schema';
