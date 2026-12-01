-- ============================================================================
-- supabase_b2b_crm_sync.sql
-- Script đồng bộ Sequence ID & Chính sách RLS trên Supabase cho CRM B2B & Đơn hàng
-- Chạy trong: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Đảm bảo bảng `settings` lưu được dữ liệu cấu hình CRM B2B & Bảng giá 3 bậc
CREATE TABLE IF NOT EXISTS public.settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- 2. Đồng bộ lại bộ đếm tự tăng (Sequence) cho các bảng chính (tránh lỗi trùng ID khi Insert)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'profiles_id_seq') THEN
    PERFORM setval('profiles_id_seq', COALESCE((SELECT MAX(id) FROM public.profiles), 1), true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'product_id_seq') THEN
    PERFORM setval('product_id_seq', COALESCE((SELECT MAX(id) FROM public.product), 1), true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'order_id_seq') THEN
    PERFORM setval('order_id_seq', COALESCE((SELECT MAX(id) FROM public."order"), 1), true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'order_item_id_seq') THEN
    PERFORM setval('order_item_id_seq', COALESCE((SELECT MAX(id) FROM public.order_item), 1), true);
  END IF;
END $$;

-- 3. Cấp quyền RLS (Row Level Security) cho phép Admin thao tác đầy đủ trên order, order_item, profiles, product, settings
ALTER TABLE public."order" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow full access to order" ON public."order";
CREATE POLICY "Allow full access to order" ON public."order" FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.order_item ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow full access to order_item" ON public.order_item;
CREATE POLICY "Allow full access to order_item" ON public.order_item FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow full access to profiles" ON public.profiles;
CREATE POLICY "Allow full access to profiles" ON public.profiles FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.product ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow full access to product" ON public.product;
CREATE POLICY "Allow full access to product" ON public.product FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow full access to settings" ON public.settings;
CREATE POLICY "Allow full access to settings" ON public.settings FOR ALL USING (true) WITH CHECK (true);

