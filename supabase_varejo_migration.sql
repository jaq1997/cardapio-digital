-- ==========================================================================
-- MIGRAÇÃO DEFINITIVA — EVOLUX CATÁLOGO VAREJO, MODA & KIWIFY
-- Supabase (PostgreSQL) — Multi-Tenant com Isolamento por store_id
--
-- Execute este script no SQL Editor do seu Supabase Dashboard.
-- É 100% idempotente: pode ser executado mais de uma vez com total segurança.
-- NÃO apaga nenhuma loja nem nenhum produto existente.
-- ==========================================================================

-- 1. ADEQUAÇÃO DA TABELA DE PRODUTOS PARA MODA & VAREJO
ALTER TABLE public.store_products
  ADD COLUMN IF NOT EXISTS preco NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS preco_promocional NUMERIC(10,2) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS sku TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS estoque INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tamanhos TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS cores TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS variantes JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS imagens JSONB DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_store_products_sku
  ON public.store_products (sku);

CREATE INDEX IF NOT EXISTS idx_store_products_store_id
  ON public.store_products (store_id);

-- 2. ADEQUAÇÃO DO BRANDING PARA DESIGN TOKENS E CONTROLE DE STATUS (KIWIFY)
ALTER TABLE public.store_branding
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS store_type TEXT DEFAULT 'varejo',
  ADD COLUMN IF NOT EXISTS slug TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS btn_text_color TEXT DEFAULT '#FFFFFF',
  ADD COLUMN IF NOT EXISTS accent_color TEXT DEFAULT '#6344F5',
  ADD COLUMN IF NOT EXISTS badge_bg_color TEXT DEFAULT '#F1EEFE',
  ADD COLUMN IF NOT EXISTS search_bg_color TEXT DEFAULT '#F3F4F6',
  ADD COLUMN IF NOT EXISTS header_bg_color TEXT DEFAULT '#FFFFFF',
  ADD COLUMN IF NOT EXISTS use_dark_mode BOOLEAN DEFAULT false;

-- 3. CRIAÇÃO DA TABELA DE PEDIDOS (ORDERS) COM ISOLAMENTO MULTI-TENANT
CREATE TABLE IF NOT EXISTS public.orders (
  id             UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id       TEXT NOT NULL,
  customer_name  TEXT,
  customer_phone TEXT,
  product_name   TEXT,
  total          NUMERIC DEFAULT 0,
  status         TEXT DEFAULT 'novo_pedido',
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_store_id
  ON public.orders (store_id);

-- 4. CRIAÇÃO DA TABELA DE TRANSAÇÕES KIWIFY (IDEMPOTÊNCIA E REEMBOLSOS)
CREATE TABLE IF NOT EXISTS public.kiwify_transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         TEXT UNIQUE NOT NULL,       -- ID da transação Kiwify
  order_ref        TEXT,
  store_id         TEXT REFERENCES public.store_branding(store_id) ON DELETE SET NULL,
  customer_name    TEXT,
  customer_email   TEXT NOT NULL,
  customer_phone   TEXT,
  product_id       TEXT,
  order_status     TEXT NOT NULL,              -- approved, refunded, chargedback
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kiwify_order_id ON public.kiwify_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_kiwify_email    ON public.kiwify_transactions(customer_email);

-- 5. SEGURANÇA ROW LEVEL SECURITY (RLS) PARA PEDIDOS
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- Clientes na vitrine podem enviar novo pedido ao concluir no checkout
DROP POLICY IF EXISTS "orders_insert_public" ON public.orders;
CREATE POLICY "orders_insert_public" ON public.orders
  FOR INSERT WITH CHECK (true);

-- Apenas o lojista autenticado dono da loja pode ver seus pedidos
DROP POLICY IF EXISTS "orders_select_owner" ON public.orders;
CREATE POLICY "orders_select_owner" ON public.orders
  FOR SELECT USING (auth.uid()::text = store_id);

-- Apenas o lojista dono da loja pode alterar o status do pedido
DROP POLICY IF EXISTS "orders_update_owner" ON public.orders;
CREATE POLICY "orders_update_owner" ON public.orders
  FOR UPDATE USING (auth.uid()::text = store_id);

-- 6. SEGURANÇA: CUPONS NÃO DEVEM SER PÚBLICOS
-- Evita que qualquer visitante liste todos os cupons existentes via API
DROP POLICY IF EXISTS "cupons_leitura_publica" ON public.store_coupons;
DROP POLICY IF EXISTS "cupons_select_owner" ON public.store_coupons;
CREATE POLICY "cupons_select_owner" ON public.store_coupons
  FOR SELECT USING (auth.uid()::text = store_id);

-- 7. RECARREGA O CACHE DO POSTGREST API
NOTIFY pgrst, 'reload schema';
