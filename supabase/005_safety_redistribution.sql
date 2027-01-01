-- =============================================================================
-- MealMitra – Migration 005: Safety Verification & Surplus Redistribution
-- =============================================================================
-- Do NOT edit .env or any old SQL files (schema.sql, 002, 003, 004).
-- Run this file as a new query in Supabase:
--   1. Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. HELPER FUNCTION FOR VERIFICATION STATUS (AVOIDS RECURSIVE RLS)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_verification_status()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT verification_status FROM public.profiles WHERE id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.current_user_verification_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_verification_status() TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. SAFETY VERIFICATIONS TABLE
-- -----------------------------------------------------------------------------
-- Records an Organisation Admin's manual safety review of UNSERVED SURPLUS only.
-- Never allows plate waste or kitchen waste. Passing requires all checklist items.
-- NOTE: This records a manual checklist; the app does NOT prove food is safe.

CREATE TABLE IF NOT EXISTS public.safety_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  waste_log_id uuid NOT NULL REFERENCES public.waste_logs(id) ON DELETE CASCADE,
  item_name text NOT NULL CHECK (char_length(trim(item_name)) >= 2),
  quantity_kg numeric(12, 3) NOT NULL CHECK (quantity_kg > 0),
  prepared_time timestamptz NOT NULL,
  storage_details text NOT NULL CHECK (char_length(trim(storage_details)) >= 3),
  checklist jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('passed', 'failed')),
  reviewer_name text NOT NULL CHECK (char_length(trim(reviewer_name)) >= 2),
  collect_by_time timestamptz NOT NULL,
  notes text NOT NULL DEFAULT '',
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT safety_verifications_unique_waste_log UNIQUE (waste_log_id)
);

CREATE INDEX IF NOT EXISTS idx_safety_verifications_org_status
  ON public.safety_verifications(organization_id, status, reviewed_at DESC);

-- -----------------------------------------------------------------------------
-- 3. SURPLUS LISTINGS TABLE
-- -----------------------------------------------------------------------------
-- Only safety-passed unserved surplus can be listed, at most ONCE per surplus
-- record and safety review, and quantity cannot exceed available surplus.

CREATE TABLE IF NOT EXISTS public.surplus_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  waste_log_id uuid NOT NULL REFERENCES public.waste_logs(id) ON DELETE CASCADE,
  safety_check_id uuid NOT NULL REFERENCES public.safety_verifications(id) ON DELETE CASCADE,
  organization_name text NOT NULL DEFAULT '',
  pickup_address text NOT NULL DEFAULT '',
  item_name text NOT NULL CHECK (char_length(trim(item_name)) >= 2),
  quantity_kg numeric(12, 3) NOT NULL CHECK (quantity_kg > 0),
  prepared_time timestamptz NOT NULL,
  storage_details text NOT NULL DEFAULT '',
  reviewer_name text NOT NULL DEFAULT '',
  collect_by_time timestamptz NOT NULL,
  pickup_instructions text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'accepted', 'expired')),
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_by_ngo_name text NOT NULL DEFAULT '',
  accepted_by_contact_name text NOT NULL DEFAULT '',
  accepted_by_email text NOT NULL DEFAULT '',
  accepted_by_phone text NOT NULL DEFAULT '',
  accepted_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT surplus_listings_unique_safety_check UNIQUE (safety_check_id),
  CONSTRAINT surplus_listings_unique_waste_log UNIQUE (waste_log_id)
);

CREATE INDEX IF NOT EXISTS idx_surplus_listings_status_collect
  ON public.surplus_listings(status, collect_by_time);

CREATE INDEX IF NOT EXISTS idx_surplus_listings_org_created
  ON public.surplus_listings(organization_id, created_at DESC);

-- Tracks per-NGO rejections so one NGO rejecting a listing does not hide it
-- from other verified NGOs.
CREATE TABLE IF NOT EXISTS public.surplus_listing_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.surplus_listings(id) ON DELETE CASCADE,
  ngo_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  response text NOT NULL CHECK (response IN ('accepted', 'rejected')),
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT surplus_responses_unique_listing_ngo UNIQUE (listing_id, ngo_id)
);

CREATE INDEX IF NOT EXISTS idx_surplus_responses_listing
  ON public.surplus_listing_responses(listing_id);

CREATE INDEX IF NOT EXISTS idx_surplus_responses_ngo
  ON public.surplus_listing_responses(ngo_id);

-- -----------------------------------------------------------------------------
-- 4. VALIDATION TRIGGERS (SERVER-SIDE RULES)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_safety_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_waste public.waste_logs%ROWTYPE;
  v_all_passed boolean;
  v_already_listed boolean;
BEGIN
  SELECT * INTO v_waste FROM public.waste_logs WHERE id = NEW.waste_log_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Linked waste record not found.';
  END IF;

  IF v_waste.organization_id IS DISTINCT FROM NEW.organization_id THEN
    RAISE EXCEPTION 'Waste record must belong to the same organisation.';
  END IF;

  -- Strictly block plate waste and kitchen waste from safety verification.
  IF v_waste.waste_type <> 'unserved_surplus' THEN
    RAISE EXCEPTION 'Only unserved surplus can be reviewed for safety verification. Plate waste and kitchen waste are not allowed.';
  END IF;

  IF NEW.quantity_kg > v_waste.weight_kg THEN
    RAISE EXCEPTION 'Quantity (% kg) cannot exceed available unserved surplus (% kg).', NEW.quantity_kg, v_waste.weight_kg;
  END IF;

  -- Prevent downgrading or altering a safety review once listed.
  IF TG_OP = 'UPDATE' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.surplus_listings WHERE safety_check_id = OLD.id
    ) INTO v_already_listed;

    IF v_already_listed AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.quantity_kg IS DISTINCT FROM OLD.quantity_kg OR NEW.collect_by_time IS DISTINCT FROM OLD.collect_by_time) THEN
      RAISE EXCEPTION 'This safety review is already listed for redistribution and cannot be changed.';
    END IF;
  END IF;

  -- All 6 checklist items must be true to mark status = 'passed'.
  v_all_passed :=
    coalesce((NEW.checklist ->> 'covered_and_clean')::boolean, false)
    AND coalesce((NEW.checklist ->> 'not_previously_served')::boolean, false)
    AND coalesce((NEW.checklist ->> 'safe_temperature')::boolean, false)
    AND coalesce((NEW.checklist ->> 'within_time_limit')::boolean, false)
    AND coalesce((NEW.checklist ->> 'no_spoilage_signs')::boolean, false)
    AND coalesce((NEW.checklist ->> 'allergen_info_noted')::boolean, false);

  IF NEW.status = 'passed' AND NOT v_all_passed THEN
    RAISE EXCEPTION 'All safety checklist items must be checked before marking food as Passed.';
  END IF;

  IF NEW.status = 'passed' AND NEW.collect_by_time <= now() THEN
    RAISE EXCEPTION 'Collect-by time must be in the future when marking food as Passed.';
  END IF;

  NEW.reviewed_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_safety_verification() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_surplus_listing_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_safety public.safety_verifications%ROWTYPE;
  v_waste public.waste_logs%ROWTYPE;
  v_org public.organizations%ROWTYPE;
BEGIN
  -- Auto-fill safety & waste linkage checks
  SELECT * INTO v_safety FROM public.safety_verifications WHERE id = NEW.safety_check_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Safety verification record not found.';
  END IF;

  IF v_safety.organization_id IS DISTINCT FROM NEW.organization_id THEN
    RAISE EXCEPTION 'Safety verification must belong to the same organisation.';
  END IF;

  IF v_safety.status <> 'passed' THEN
    RAISE EXCEPTION 'Only food that passed safety verification can be listed.';
  END IF;

  -- Always tie listing to the exact waste log reviewed by safety verification.
  NEW.waste_log_id := v_safety.waste_log_id;

  SELECT * INTO v_waste FROM public.waste_logs WHERE id = NEW.waste_log_id;
  IF NOT FOUND OR v_waste.waste_type <> 'unserved_surplus' THEN
    RAISE EXCEPTION 'Only unserved surplus can be listed for redistribution.';
  END IF;

  IF NEW.quantity_kg <= 0 THEN
    RAISE EXCEPTION 'Listing quantity must be greater than 0.';
  END IF;

  IF NEW.quantity_kg > v_safety.quantity_kg OR NEW.quantity_kg > v_waste.weight_kg THEN
    RAISE EXCEPTION 'Listing quantity cannot exceed available verified surplus (% kg).', least(v_safety.quantity_kg, v_waste.weight_kg);
  END IF;

  IF NEW.collect_by_time <= now() THEN
    RAISE EXCEPTION 'Collect-by time must be in the future.';
  END IF;

  IF NEW.collect_by_time > v_safety.collect_by_time THEN
    RAISE EXCEPTION 'Listing collect-by time cannot be later than the safety review collect-by time.';
  END IF;

  -- Copy safe display fields from org & safety review so verified NGOs
  -- can view pickup info without broad RLS access to private tables.
  SELECT * INTO v_org FROM public.organizations WHERE id = NEW.organization_id;
  NEW.organization_name := coalesce(v_org.name, '');
  IF trim(coalesce(NEW.pickup_address, '')) = '' THEN
    NEW.pickup_address := coalesce(v_org.address, '');
  END IF;
  NEW.prepared_time := v_safety.prepared_time;
  NEW.storage_details := v_safety.storage_details;
  NEW.reviewer_name := v_safety.reviewer_name;
  NEW.status := 'available';
  NEW.accepted_by := NULL;
  NEW.accepted_by_ngo_name := '';
  NEW.accepted_by_contact_name := '';
  NEW.accepted_by_email := '';
  NEW.accepted_by_phone := '';
  NEW.accepted_at := NULL;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_surplus_listing_insert() FROM PUBLIC, anon, authenticated;

-- Attach triggers
DROP TRIGGER IF EXISTS trg_safety_verifications_updated_at ON public.safety_verifications;
CREATE TRIGGER trg_safety_verifications_updated_at
  BEFORE UPDATE ON public.safety_verifications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_safety_verifications_audit ON public.safety_verifications;
CREATE TRIGGER trg_safety_verifications_audit
  BEFORE INSERT OR UPDATE ON public.safety_verifications
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

DROP TRIGGER IF EXISTS trg_safety_verifications_validate ON public.safety_verifications;
CREATE TRIGGER trg_safety_verifications_validate
  BEFORE INSERT OR UPDATE ON public.safety_verifications
  FOR EACH ROW EXECUTE FUNCTION public.validate_safety_verification();

DROP TRIGGER IF EXISTS trg_surplus_listings_updated_at ON public.surplus_listings;
CREATE TRIGGER trg_surplus_listings_updated_at
  BEFORE UPDATE ON public.surplus_listings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_surplus_listings_audit ON public.surplus_listings;
CREATE TRIGGER trg_surplus_listings_audit
  BEFORE INSERT OR UPDATE ON public.surplus_listings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

DROP TRIGGER IF EXISTS trg_surplus_listings_validate_insert ON public.surplus_listings;
CREATE TRIGGER trg_surplus_listings_validate_insert
  BEFORE INSERT ON public.surplus_listings
  FOR EACH ROW EXECUTE FUNCTION public.validate_surplus_listing_insert();

-- -----------------------------------------------------------------------------
-- 5. ATOMIC SERVER-SIDE RPCs (EXPIRY, ACCEPT, REJECT)
-- -----------------------------------------------------------------------------

-- Marks any overdue unaccepted listings as 'expired' on the server clock.
CREATE OR REPLACE FUNCTION public.expire_due_surplus_listings()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  UPDATE public.surplus_listings
  SET status = 'expired'
  WHERE status = 'available'
    AND collect_by_time <= now();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- Atomically accepts a surplus listing for a verified NGO.
-- Row-level lock (FOR UPDATE) guarantees two NGOs can never accept the same food.
-- Server clock check guarantees expired food can never be accepted.
CREATE OR REPLACE FUNCTION public.accept_surplus_listing(p_listing_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_listing public.surplus_listings%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;

  IF v_profile.role <> 'ngo_recipient' OR v_profile.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'Only verified NGO/Recipient accounts can accept surplus food.';
  END IF;

  -- Lock the listing row so two NGOs cannot accept it at the same time.
  SELECT * INTO v_listing
  FROM public.surplus_listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Surplus listing not found.';
  END IF;

  IF v_listing.status = 'available' AND v_listing.collect_by_time <= now() THEN
    UPDATE public.surplus_listings
    SET status = 'expired'
    WHERE id = p_listing_id;

    RAISE EXCEPTION 'This listing has expired (past collect-by time) and cannot be accepted.';
  END IF;

  IF v_listing.status = 'expired' THEN
    RAISE EXCEPTION 'This listing has expired and cannot be accepted.';
  END IF;

  IF v_listing.status = 'accepted' THEN
    RAISE EXCEPTION 'This food has already been accepted by another verified NGO.';
  END IF;

  UPDATE public.surplus_listings
  SET status = 'accepted',
      accepted_by = v_user_id,
      accepted_by_ngo_name = coalesce(nullif(trim(v_profile.ngo_name), ''), v_profile.full_name, v_profile.email),
      accepted_by_contact_name = coalesce(v_profile.full_name, ''),
      accepted_by_email = coalesce(v_profile.email, ''),
      accepted_by_phone = coalesce(v_profile.phone, ''),
      accepted_at = now()
  WHERE id = p_listing_id
  RETURNING * INTO v_listing;

  INSERT INTO public.surplus_listing_responses (listing_id, ngo_id, response, reason)
  VALUES (p_listing_id, v_user_id, 'accepted', '')
  ON CONFLICT (listing_id, ngo_id)
  DO UPDATE SET response = 'accepted', reason = '', created_at = now();

  RETURN to_jsonb(v_listing);
END;
$$;

-- Allows a verified NGO to reject a listing (does NOT hide it from other NGOs).
CREATE OR REPLACE FUNCTION public.reject_surplus_listing(
  p_listing_id uuid,
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_listing public.surplus_listings%ROWTYPE;
  v_resp public.surplus_listing_responses%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;

  IF v_profile.role <> 'ngo_recipient' OR v_profile.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'Only verified NGO/Recipient accounts can respond to surplus listings.';
  END IF;

  SELECT * INTO v_listing
  FROM public.surplus_listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Surplus listing not found.';
  END IF;

  IF v_listing.status = 'available' AND v_listing.collect_by_time <= now() THEN
    UPDATE public.surplus_listings SET status = 'expired' WHERE id = p_listing_id;
    RAISE EXCEPTION 'This listing has already expired.';
  END IF;

  IF v_listing.status <> 'available' THEN
    RAISE EXCEPTION 'You can only reject an available listing.';
  END IF;

  INSERT INTO public.surplus_listing_responses (listing_id, ngo_id, response, reason)
  VALUES (p_listing_id, v_user_id, 'rejected', trim(coalesce(p_reason, '')))
  ON CONFLICT (listing_id, ngo_id)
  DO UPDATE SET response = 'rejected', reason = trim(coalesce(p_reason, '')), created_at = now()
  RETURNING * INTO v_resp;

  RETURN to_jsonb(v_resp);
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.safety_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.surplus_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.surplus_listing_responses ENABLE ROW LEVEL SECURITY;

-- Safety Verifications policies
DROP POLICY IF EXISTS "safety_select_org_or_platform" ON public.safety_verifications;
CREATE POLICY "safety_select_org_or_platform"
  ON public.safety_verifications
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "safety_insert_admin_only" ON public.safety_verifications;
CREATE POLICY "safety_insert_admin_only"
  ON public.safety_verifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'org_admin'
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "safety_update_admin_only" ON public.safety_verifications;
CREATE POLICY "safety_update_admin_only"
  ON public.safety_verifications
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

DROP POLICY IF EXISTS "safety_delete_admin_only" ON public.safety_verifications;
CREATE POLICY "safety_delete_admin_only"
  ON public.safety_verifications
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'org_admin'
    AND organization_id = public.current_user_org_id()
  );

-- Surplus Listings policies
-- Only org members (same org), Platform Admin, and VERIFIED NGOs can read.
-- Pending / Rejected NGOs CANNOT see any listings.
DROP POLICY IF EXISTS "surplus_select_authorized" ON public.surplus_listings;
CREATE POLICY "surplus_select_authorized"
  ON public.surplus_listings
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
    OR (
      public.current_user_role() = 'ngo_recipient'
      AND public.current_user_verification_status() = 'verified'
      AND (status = 'available' OR accepted_by = auth.uid() OR status = 'expired')
    )
  );

DROP POLICY IF EXISTS "surplus_insert_admin_only" ON public.surplus_listings;
CREATE POLICY "surplus_insert_admin_only"
  ON public.surplus_listings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'org_admin'
    AND organization_id = public.current_user_org_id()
  );

-- Admin can delete an unaccepted listing (e.g. mistake before any NGO accepts).
DROP POLICY IF EXISTS "surplus_delete_admin_unaccepted" ON public.surplus_listings;
CREATE POLICY "surplus_delete_admin_unaccepted"
  ON public.surplus_listings
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'org_admin'
    AND organization_id = public.current_user_org_id()
    AND status <> 'accepted'
  );

-- Surplus Listing Responses policies
DROP POLICY IF EXISTS "surplus_responses_select_own_or_org_or_platform" ON public.surplus_listing_responses;
CREATE POLICY "surplus_responses_select_own_or_org_or_platform"
  ON public.surplus_listing_responses
  FOR SELECT
  TO authenticated
  USING (
    ngo_id = auth.uid()
    OR public.current_user_role() = 'platform_admin'
    OR (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND EXISTS (
        SELECT 1 FROM public.surplus_listings l
        WHERE l.id = listing_id
          AND l.organization_id = public.current_user_org_id()
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 7. EXPLICIT API GRANTS (REQUIRED WHEN AUTO-GRANT IS OFF)
-- -----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON TABLE public.safety_verifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_verifications TO authenticated;
GRANT ALL ON TABLE public.safety_verifications TO service_role;

-- Note: Direct client UPDATE on surplus_listings is NOT granted; acceptance and
-- expiry happen strictly via atomic SECURITY DEFINER RPC functions.
REVOKE ALL ON TABLE public.surplus_listings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.surplus_listings TO authenticated;
GRANT ALL ON TABLE public.surplus_listings TO service_role;

-- Responses are inserted/updated only via RPC functions.
REVOKE ALL ON TABLE public.surplus_listing_responses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.surplus_listing_responses TO authenticated;
GRANT ALL ON TABLE public.surplus_listing_responses TO service_role;

-- RPC Execute grants (no anon access)
REVOKE ALL ON FUNCTION public.expire_due_surplus_listings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_due_surplus_listings() TO authenticated;

REVOKE ALL ON FUNCTION public.accept_surplus_listing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_surplus_listing(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.reject_surplus_listing(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_surplus_listing(uuid, text) TO authenticated;
