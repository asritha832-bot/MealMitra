-- =============================================================================
-- MealMitra – Migration 008: Food Monitoring & Private Photo Policies
-- =============================================================================
-- Do NOT edit .env or any old SQL files (schema.sql, 002–007).
-- Run this file as a new query in Supabase:
--   1. Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. FOOD MONITORING LOGS TABLE
-- -----------------------------------------------------------------------------
-- Records staff observations during meal service: holding time, storage
-- temperature, notes, and an optional private photo path.
-- NOTE: Photos and logs do NOT test food or prove food is safe to eat.

CREATE TABLE IF NOT EXISTS public.food_monitoring_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  monitor_date date NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner')),
  preparation_id uuid REFERENCES public.food_preparations(id) ON DELETE SET NULL,
  item_name text NOT NULL DEFAULT '',
  holding_minutes integer NOT NULL CHECK (holding_minutes >= 0),
  temperature_c numeric(5, 1) CHECK (temperature_c IS NULL OR (temperature_c >= -30 AND temperature_c <= 150)),
  storage_method text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  photo_path text,
  checked_at timestamptz NOT NULL DEFAULT now(),
  recorded_by_name text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_food_monitoring_org_date
  ON public.food_monitoring_logs(organization_id, monitor_date DESC, checked_at DESC);

-- -----------------------------------------------------------------------------
-- 2. TRIGGERS
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_monitoring_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prep_org uuid;
  v_actor_name text;
BEGIN
  IF NEW.preparation_id IS NOT NULL THEN
    SELECT organization_id INTO v_prep_org
    FROM public.food_preparations
    WHERE id = NEW.preparation_id;

    IF v_prep_org IS NULL THEN
      RAISE EXCEPTION 'Linked food preparation record not found.';
    END IF;
    IF v_prep_org IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'Linked preparation record must belong to the same organisation.';
    END IF;
  END IF;

  IF NEW.photo_path IS NOT NULL AND trim(NEW.photo_path) <> '' THEN
    IF NEW.photo_path NOT LIKE ('org/' || NEW.organization_id::text || '/monitoring/%') THEN
      RAISE EXCEPTION 'Monitoring photo path must stay inside your organisation folder.';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    SELECT coalesce(nullif(trim(full_name), ''), email)
    INTO v_actor_name
    FROM public.profiles
    WHERE id = auth.uid();
    NEW.recorded_by_name := coalesce(v_actor_name, 'Staff');
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_monitoring_record() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_food_monitoring_updated_at ON public.food_monitoring_logs;
CREATE TRIGGER trg_food_monitoring_updated_at
  BEFORE UPDATE ON public.food_monitoring_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_food_monitoring_audit ON public.food_monitoring_logs;
CREATE TRIGGER trg_food_monitoring_audit
  BEFORE INSERT OR UPDATE ON public.food_monitoring_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

DROP TRIGGER IF EXISTS trg_food_monitoring_validate ON public.food_monitoring_logs;
CREATE TRIGGER trg_food_monitoring_validate
  BEFORE INSERT OR UPDATE ON public.food_monitoring_logs
  FOR EACH ROW EXECUTE FUNCTION public.validate_monitoring_record();

-- -----------------------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.food_monitoring_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "food_monitoring_select_org_or_platform" ON public.food_monitoring_logs;
CREATE POLICY "food_monitoring_select_org_or_platform"
  ON public.food_monitoring_logs
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "food_monitoring_insert_org_members" ON public.food_monitoring_logs;
CREATE POLICY "food_monitoring_insert_org_members"
  ON public.food_monitoring_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "food_monitoring_update_org_members" ON public.food_monitoring_logs;
CREATE POLICY "food_monitoring_update_org_members"
  ON public.food_monitoring_logs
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

DROP POLICY IF EXISTS "food_monitoring_delete_org_members" ON public.food_monitoring_logs;
CREATE POLICY "food_monitoring_delete_org_members"
  ON public.food_monitoring_logs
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

REVOKE ALL ON TABLE public.food_monitoring_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.food_monitoring_logs TO authenticated;
GRANT ALL ON TABLE public.food_monitoring_logs TO service_role;

-- -----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE POLICIES FOR ORGANISATION MONITORING PHOTOS
-- -----------------------------------------------------------------------------
-- Folder path: org/<organization_id>/monitoring/<filename>
-- Keeps photos private and readable only by the same org's admin/staff and
-- Platform Admin. Existing schema.sql policies are NOT modified.

INSERT INTO storage.buckets (id, name, public)
VALUES ('mealmitra-files', 'mealmitra-files', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "mealmitra_org_monitoring_select" ON storage.objects;
CREATE POLICY "mealmitra_org_monitoring_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'mealmitra-files'
    AND (storage.foldername(name))[1] = 'org'
    AND (storage.foldername(name))[3] = 'monitoring'
    AND (
      (
        public.current_user_role() IN ('org_admin', 'kitchen_staff')
        AND (storage.foldername(name))[2] = public.current_user_org_id()::text
      )
      OR public.current_user_role() = 'platform_admin'
    )
  );

DROP POLICY IF EXISTS "mealmitra_org_monitoring_insert" ON storage.objects;
CREATE POLICY "mealmitra_org_monitoring_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'mealmitra-files'
    AND (storage.foldername(name))[1] = 'org'
    AND (storage.foldername(name))[3] = 'monitoring'
    AND public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND (storage.foldername(name))[2] = public.current_user_org_id()::text
  );

DROP POLICY IF EXISTS "mealmitra_org_monitoring_delete" ON storage.objects;
CREATE POLICY "mealmitra_org_monitoring_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'mealmitra-files'
    AND (storage.foldername(name))[1] = 'org'
    AND (storage.foldername(name))[3] = 'monitoring'
    AND public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND (storage.foldername(name))[2] = public.current_user_org_id()::text
  );
