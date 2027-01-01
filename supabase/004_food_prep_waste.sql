-- =============================================================================
-- MealMitra – Migration 004: Food Preparation & Waste Management
-- =============================================================================
-- Do NOT edit schema.sql, 002_menus_attendance_orders.sql, or
-- 003_demand_predictions.sql. Run this file as a new query in Supabase:
--   1. Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. FOOD PREPARATIONS TABLE
-- -----------------------------------------------------------------------------
-- Tracks each dish/item prepared by kitchen staff, linked to date, meal, and menu.
-- Enforces non-negative quantities and quantity_served <= quantity_prepared.

CREATE TABLE IF NOT EXISTS public.food_preparations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  menu_id uuid REFERENCES public.menus(id) ON DELETE SET NULL,
  prep_date date NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  item_name text NOT NULL CHECK (char_length(trim(item_name)) >= 2),
  quantity_prepared numeric(12, 3) NOT NULL CHECK (quantity_prepared >= 0),
  quantity_served numeric(12, 3) NOT NULL DEFAULT 0 CHECK (quantity_served >= 0),
  unit text NOT NULL CHECK (unit IN ('kg', 'g', 'litres', 'servings', 'portions', 'plates')),
  prep_time time NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT food_preparations_served_lte_prepared CHECK (quantity_served <= quantity_prepared)
);

CREATE INDEX IF NOT EXISTS idx_food_preparations_org_date
  ON public.food_preparations(organization_id, prep_date DESC);

CREATE INDEX IF NOT EXISTS idx_food_preparations_menu_id
  ON public.food_preparations(menu_id);

-- -----------------------------------------------------------------------------
-- 2. WASTE LOGS TABLE
-- -----------------------------------------------------------------------------
-- Three separate waste types tracked by weight in kg:
--   - unserved_surplus
--   - plate_waste
--   - kitchen_waste
-- When linked to a food preparation record, a partial unique index guarantees
-- unserved_surplus can only be logged ONCE per preparation batch (no double count).

CREATE TABLE IF NOT EXISTS public.waste_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  waste_date date NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  waste_type text NOT NULL CHECK (waste_type IN ('unserved_surplus', 'plate_waste', 'kitchen_waste')),
  preparation_id uuid REFERENCES public.food_preparations(id) ON DELETE SET NULL,
  item_name text NOT NULL DEFAULT '',
  weight_kg numeric(12, 3) NOT NULL CHECK (weight_kg >= 0),
  calculated_weight_kg numeric(12, 3) CHECK (calculated_weight_kg IS NULL OR calculated_weight_kg >= 0),
  is_corrected boolean NOT NULL DEFAULT false,
  reason text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_waste_logs_org_date
  ON public.waste_logs(organization_id, waste_date DESC);

CREATE INDEX IF NOT EXISTS idx_waste_logs_org_type
  ON public.waste_logs(organization_id, waste_type);

-- Prevent double-counting unserved surplus for the same food preparation batch.
CREATE UNIQUE INDEX IF NOT EXISTS idx_waste_logs_unique_surplus_per_prep
  ON public.waste_logs(preparation_id)
  WHERE waste_type = 'unserved_surplus' AND preparation_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 3. SAME-ORGANISATION INTEGRITY CHECK TRIGGERS
-- -----------------------------------------------------------------------------
-- Ensures a prep row can only link to a menu in the SAME organisation,
-- and a waste log can only link to a food preparation in the SAME organisation.

CREATE OR REPLACE FUNCTION public.validate_prep_menu_org()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_menu_org uuid;
BEGIN
  IF NEW.menu_id IS NOT NULL THEN
    SELECT organization_id INTO v_menu_org
    FROM public.menus
    WHERE id = NEW.menu_id;

    IF v_menu_org IS NULL THEN
      RAISE EXCEPTION 'Linked menu not found.';
    END IF;

    IF v_menu_org IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'Menu must belong to the same organisation.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_prep_menu_org() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_waste_prep_org()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prep_org uuid;
BEGIN
  IF NEW.preparation_id IS NOT NULL THEN
    SELECT organization_id INTO v_prep_org
    FROM public.food_preparations
    WHERE id = NEW.preparation_id;

    IF v_prep_org IS NULL THEN
      RAISE EXCEPTION 'Linked food preparation record not found.';
    END IF;

    IF v_prep_org IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'Preparation record must belong to the same organisation.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_waste_prep_org() FROM PUBLIC, anon, authenticated;

-- Attach triggers (reusing set_updated_at & enforce_org_record_audit)
DROP TRIGGER IF EXISTS trg_food_preparations_updated_at ON public.food_preparations;
CREATE TRIGGER trg_food_preparations_updated_at
  BEFORE UPDATE ON public.food_preparations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_food_preparations_audit ON public.food_preparations;
CREATE TRIGGER trg_food_preparations_audit
  BEFORE INSERT OR UPDATE ON public.food_preparations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

DROP TRIGGER IF EXISTS trg_food_preparations_menu_org ON public.food_preparations;
CREATE TRIGGER trg_food_preparations_menu_org
  BEFORE INSERT OR UPDATE ON public.food_preparations
  FOR EACH ROW EXECUTE FUNCTION public.validate_prep_menu_org();

DROP TRIGGER IF EXISTS trg_waste_logs_updated_at ON public.waste_logs;
CREATE TRIGGER trg_waste_logs_updated_at
  BEFORE UPDATE ON public.waste_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_waste_logs_audit ON public.waste_logs;
CREATE TRIGGER trg_waste_logs_audit
  BEFORE INSERT OR UPDATE ON public.waste_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

DROP TRIGGER IF EXISTS trg_waste_logs_prep_org ON public.waste_logs;
CREATE TRIGGER trg_waste_logs_prep_org
  BEFORE INSERT OR UPDATE ON public.waste_logs
  FOR EACH ROW EXECUTE FUNCTION public.validate_waste_prep_org();

-- -----------------------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.food_preparations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_logs ENABLE ROW LEVEL SECURITY;

-- Food Preparations policies
DROP POLICY IF EXISTS "food_preparations_select_org_or_platform" ON public.food_preparations;
CREATE POLICY "food_preparations_select_org_or_platform"
  ON public.food_preparations
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "food_preparations_insert_org_members" ON public.food_preparations;
CREATE POLICY "food_preparations_insert_org_members"
  ON public.food_preparations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "food_preparations_update_org_members" ON public.food_preparations;
CREATE POLICY "food_preparations_update_org_members"
  ON public.food_preparations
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

DROP POLICY IF EXISTS "food_preparations_delete_org_members" ON public.food_preparations;
CREATE POLICY "food_preparations_delete_org_members"
  ON public.food_preparations
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

-- Waste Logs policies
DROP POLICY IF EXISTS "waste_logs_select_org_or_platform" ON public.waste_logs;
CREATE POLICY "waste_logs_select_org_or_platform"
  ON public.waste_logs
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "waste_logs_insert_org_members" ON public.waste_logs;
CREATE POLICY "waste_logs_insert_org_members"
  ON public.waste_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "waste_logs_update_org_members" ON public.waste_logs;
CREATE POLICY "waste_logs_update_org_members"
  ON public.waste_logs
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

DROP POLICY IF EXISTS "waste_logs_delete_org_members" ON public.waste_logs;
CREATE POLICY "waste_logs_delete_org_members"
  ON public.waste_logs
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

-- -----------------------------------------------------------------------------
-- 5. EXPLICIT API GRANTS (REQUIRED WHEN AUTO-GRANT IS OFF)
-- -----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON TABLE public.food_preparations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.food_preparations TO authenticated;
GRANT ALL ON TABLE public.food_preparations TO service_role;

REVOKE ALL ON TABLE public.waste_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.waste_logs TO authenticated;
GRANT ALL ON TABLE public.waste_logs TO service_role;
