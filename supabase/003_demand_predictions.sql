-- =============================================================================
-- MealMitra – Migration 003: Demand Prediction & Sample Data Tagging
-- =============================================================================
-- Do NOT edit supabase/schema.sql or supabase/002_menus_attendance_orders.sql.
-- Run this file as a new query in Supabase:
--   1. Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ADD is_sample FLAG TO EXISTING MODULE TABLES (FOR SAFE SAMPLE REMOVAL)
-- -----------------------------------------------------------------------------
-- Existing real rows automatically get is_sample = false.
-- Sample rows loaded for testing get is_sample = true so removing sample data
-- deletes ONLY sample rows and never touches real records.

ALTER TABLE public.menus
  ADD COLUMN IF NOT EXISTS is_sample boolean NOT NULL DEFAULT false;

ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS is_sample boolean NOT NULL DEFAULT false;

ALTER TABLE public.restaurant_orders
  ADD COLUMN IF NOT EXISTS is_sample boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_menus_org_sample
  ON public.menus(organization_id, is_sample);

CREATE INDEX IF NOT EXISTS idx_attendance_org_sample
  ON public.attendance_records(organization_id, is_sample);

CREATE INDEX IF NOT EXISTS idx_restaurant_orders_org_sample
  ON public.restaurant_orders(organization_id, is_sample);

-- -----------------------------------------------------------------------------
-- 2. DEMAND PREDICTIONS TABLE
-- -----------------------------------------------------------------------------
-- Stores both the system suggestion (nullable when data is too small) and the
-- final number confirmed or changed by the Organisation Admin.

CREATE TABLE IF NOT EXISTS public.demand_predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  target_date date NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner', 'all_day')),
  org_type text NOT NULL CHECK (org_type IN ('hostel', 'college_canteen', 'restaurant')),
  unit_label text NOT NULL DEFAULT 'meals',
  suggested_meals integer CHECK (suggested_meals IS NULL OR suggested_meals >= 0),
  confirmed_meals integer NOT NULL CHECK (confirmed_meals >= 0),
  confidence_level text NOT NULL CHECK (confidence_level IN ('insufficient', 'low', 'medium', 'high')),
  reason text NOT NULL DEFAULT '',
  records_used integer NOT NULL DEFAULT 0 CHECK (records_used >= 0),
  same_weekday_used integer NOT NULL DEFAULT 0 CHECK (same_weekday_used >= 0),
  target_expected integer CHECK (target_expected IS NULL OR target_expected >= 0),
  is_holiday boolean NOT NULL DEFAULT false,
  event_note text NOT NULL DEFAULT '',
  menu_summary text NOT NULL DEFAULT '',
  sample_data_used boolean NOT NULL DEFAULT false,
  admin_notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT demand_predictions_org_date_meal_unique UNIQUE (organization_id, target_date, meal_type)
);

CREATE INDEX IF NOT EXISTS idx_demand_predictions_org_date
  ON public.demand_predictions(organization_id, target_date DESC);

-- -----------------------------------------------------------------------------
-- 3. TRIGGERS (REUSING EXISTING HELPERS)
-- -----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_demand_predictions_updated_at ON public.demand_predictions;
CREATE TRIGGER trg_demand_predictions_updated_at
  BEFORE UPDATE ON public.demand_predictions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_demand_predictions_audit ON public.demand_predictions;
CREATE TRIGGER trg_demand_predictions_audit
  BEFORE INSERT OR UPDATE ON public.demand_predictions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

-- -----------------------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.demand_predictions ENABLE ROW LEVEL SECURITY;

-- Org Admin and Kitchen Staff of the same org (plus Platform Admin) can view.
DROP POLICY IF EXISTS "demand_predictions_select_org_or_platform" ON public.demand_predictions;
CREATE POLICY "demand_predictions_select_org_or_platform"
  ON public.demand_predictions
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

-- Only Organisation Admin of that org can create, update, or delete predictions.
DROP POLICY IF EXISTS "demand_predictions_insert_admin_only" ON public.demand_predictions;
CREATE POLICY "demand_predictions_insert_admin_only"
  ON public.demand_predictions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'org_admin'
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "demand_predictions_update_admin_only" ON public.demand_predictions;
CREATE POLICY "demand_predictions_update_admin_only"
  ON public.demand_predictions
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'org_admin'
    AND organization_id = public.current_user_org_id()
  )
  WITH CHECK (
    public.current_user_role() = 'org_admin'
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "demand_predictions_delete_admin_only" ON public.demand_predictions;
CREATE POLICY "demand_predictions_delete_admin_only"
  ON public.demand_predictions
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'org_admin'
    AND organization_id = public.current_user_org_id()
  );

-- -----------------------------------------------------------------------------
-- 5. EXPLICIT API GRANTS (REQUIRED WHEN AUTO-GRANT IS OFF)
-- -----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON TABLE public.demand_predictions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.demand_predictions TO authenticated;
GRANT ALL ON TABLE public.demand_predictions TO service_role;
