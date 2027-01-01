-- =============================================================================
-- MealMitra – Migration 002: Menu Management & Attendance / Orders
-- =============================================================================
-- Do NOT edit supabase/schema.sql. Run this file as a new query in Supabase:
--   1. Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

-- Daily menus per organisation, date, and meal slot.
CREATE TABLE IF NOT EXISTS public.menus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  menu_date date NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  items text NOT NULL CHECK (char_length(trim(items)) >= 2),
  expected_servings integer CHECK (expected_servings IS NULL OR expected_servings >= 0),
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menus_org_date_meal_unique UNIQUE (organization_id, menu_date, meal_type)
);

CREATE INDEX IF NOT EXISTS idx_menus_org_date ON public.menus(organization_id, menu_date DESC);

-- Attendance, meals served, and events/holidays for Hostels & College Canteens.
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  record_date date NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  expected_attendance integer NOT NULL DEFAULT 0 CHECK (expected_attendance >= 0),
  meals_served integer NOT NULL DEFAULT 0 CHECK (meals_served >= 0),
  is_holiday boolean NOT NULL DEFAULT false,
  event_note text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_org_date_meal_unique UNIQUE (organization_id, record_date, meal_type)
);

CREATE INDEX IF NOT EXISTS idx_attendance_org_date
  ON public.attendance_records(organization_id, record_date DESC);

-- Orders and sales for Restaurants.
CREATE TABLE IF NOT EXISTS public.restaurant_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  record_date date NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner', 'all_day')),
  order_count integer NOT NULL DEFAULT 0 CHECK (order_count >= 0),
  sales_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (sales_amount >= 0),
  covers_count integer CHECK (covers_count IS NULL OR covers_count >= 0),
  event_note text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT restaurant_orders_org_date_meal_unique UNIQUE (organization_id, record_date, meal_type)
);

CREATE INDEX IF NOT EXISTS idx_restaurant_orders_org_date
  ON public.restaurant_orders(organization_id, record_date DESC);

-- -----------------------------------------------------------------------------
-- 2. AUDIT & IMMUTABILITY TRIGGERS
-- -----------------------------------------------------------------------------

-- Keeps created_by/updated_by accurate and stops moving rows across organisations.
CREATE OR REPLACE FUNCTION public.enforce_org_record_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.created_by := auth.uid();
      NEW.updated_by := auth.uid();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'Cannot change the organisation of an existing record.';
  END IF;

  -- Only lock created_by for logged-in API calls so ON DELETE SET NULL
  -- works properly when a user account is deleted in Supabase.
  IF auth.uid() IS NOT NULL THEN
    NEW.created_by := OLD.created_by;
    NEW.updated_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_org_record_audit() FROM PUBLIC, anon, authenticated;

-- Updated-at triggers (reusing public.set_updated_at() from schema.sql)
DROP TRIGGER IF EXISTS trg_menus_updated_at ON public.menus;
CREATE TRIGGER trg_menus_updated_at
  BEFORE UPDATE ON public.menus
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_menus_audit ON public.menus;
CREATE TRIGGER trg_menus_audit
  BEFORE INSERT OR UPDATE ON public.menus
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

DROP TRIGGER IF EXISTS trg_attendance_records_updated_at ON public.attendance_records;
CREATE TRIGGER trg_attendance_records_updated_at
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_attendance_records_audit ON public.attendance_records;
CREATE TRIGGER trg_attendance_records_audit
  BEFORE INSERT OR UPDATE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

DROP TRIGGER IF EXISTS trg_restaurant_orders_updated_at ON public.restaurant_orders;
CREATE TRIGGER trg_restaurant_orders_updated_at
  BEFORE UPDATE ON public.restaurant_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_restaurant_orders_audit ON public.restaurant_orders;
CREATE TRIGGER trg_restaurant_orders_audit
  BEFORE INSERT OR UPDATE ON public.restaurant_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

-- -----------------------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_orders ENABLE ROW LEVEL SECURITY;

-- Menus policies
DROP POLICY IF EXISTS "menus_select_org_or_platform" ON public.menus;
CREATE POLICY "menus_select_org_or_platform"
  ON public.menus
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "menus_insert_org_members" ON public.menus;
CREATE POLICY "menus_insert_org_members"
  ON public.menus
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "menus_update_org_members" ON public.menus;
CREATE POLICY "menus_update_org_members"
  ON public.menus
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  )
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "menus_delete_org_members" ON public.menus;
CREATE POLICY "menus_delete_org_members"
  ON public.menus
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

-- Attendance records policies (hostels & college canteens)
DROP POLICY IF EXISTS "attendance_select_org_or_platform" ON public.attendance_records;
CREATE POLICY "attendance_select_org_or_platform"
  ON public.attendance_records
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "attendance_insert_org_members" ON public.attendance_records;
CREATE POLICY "attendance_insert_org_members"
  ON public.attendance_records
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "attendance_update_org_members" ON public.attendance_records;
CREATE POLICY "attendance_update_org_members"
  ON public.attendance_records
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  )
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "attendance_delete_org_members" ON public.attendance_records;
CREATE POLICY "attendance_delete_org_members"
  ON public.attendance_records
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

-- Restaurant orders policies
DROP POLICY IF EXISTS "restaurant_orders_select_org_or_platform" ON public.restaurant_orders;
CREATE POLICY "restaurant_orders_select_org_or_platform"
  ON public.restaurant_orders
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "restaurant_orders_insert_org_members" ON public.restaurant_orders;
CREATE POLICY "restaurant_orders_insert_org_members"
  ON public.restaurant_orders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "restaurant_orders_update_org_members" ON public.restaurant_orders;
CREATE POLICY "restaurant_orders_update_org_members"
  ON public.restaurant_orders
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  )
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "restaurant_orders_delete_org_members" ON public.restaurant_orders;
CREATE POLICY "restaurant_orders_delete_org_members"
  ON public.restaurant_orders
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

-- -----------------------------------------------------------------------------
-- 4. EXPLICIT API GRANTS (REQUIRED WHEN AUTO-GRANT IS OFF)
-- -----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON TABLE public.menus FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menus TO authenticated;
GRANT ALL ON TABLE public.menus TO service_role;

REVOKE ALL ON TABLE public.attendance_records FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.attendance_records TO authenticated;
GRANT ALL ON TABLE public.attendance_records TO service_role;

REVOKE ALL ON TABLE public.restaurant_orders FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.restaurant_orders TO authenticated;
GRANT ALL ON TABLE public.restaurant_orders TO service_role;
