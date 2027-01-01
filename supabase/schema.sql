-- =============================================================================
-- MealMitra – Smart Food Waste Prevention, Monitoring and Management System
-- Supabase PostgreSQL Schema, Row-Level Security (RLS), Triggers, RPCs, Storage
-- =============================================================================
-- How to run:
--   1. Open your Supabase Dashboard -> SQL Editor -> New Query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  org_type text NOT NULL CHECK (org_type IN ('hostel', 'college_canteen', 'restaurant')),
  address text DEFAULT '',
  contact_phone text DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Invite codes live in a separate table so Kitchen Staff cannot read or leak
-- the invite code even via a direct API query. Only the org's Admin and
-- Platform Admin can view or regenerate it.
CREATE TABLE IF NOT EXISTS public.organization_invites (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE CHECK (char_length(trim(code)) >= 6),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  phone text DEFAULT '',
  role text NOT NULL CHECK (role IN ('org_admin', 'kitchen_staff', 'ngo_recipient', 'platform_admin')),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  ngo_name text DEFAULT '',
  verification_status text NOT NULL DEFAULT 'not_applicable'
    CHECK (verification_status IN ('not_applicable', 'pending', 'verified', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Index for fast org-scoped filtering and Platform Admin NGO verification list
CREATE INDEX IF NOT EXISTS idx_profiles_organization_id ON public.profiles(organization_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role_verification ON public.profiles(role, verification_status);

-- -----------------------------------------------------------------------------
-- 2. UTILITY FUNCTIONS & TIMESTAMPS
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_organization_invites_updated_at ON public.organization_invites;
CREATE TRIGGER trg_organization_invites_updated_at
  BEFORE UPDATE ON public.organization_invites
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.generate_unique_invite_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_exists boolean;
BEGIN
  LOOP
    v_code := 'MM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    SELECT EXISTS (SELECT 1 FROM public.organization_invites WHERE code = v_code) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;
  RETURN v_code;
END;
$$;

-- Helper functions marked SECURITY DEFINER to prevent recursive RLS policies
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_org_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id FROM public.profiles WHERE id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- 3. SECURITY TRIGGERS (ROLE & PRIVILEGE PROTECTION)
-- -----------------------------------------------------------------------------

-- Automatically create a profile row on auth.users signup.
-- Blocks any attempt to sign up as 'platform_admin'.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_role text;
  v_full_name text;
  v_ngo_name text;
  v_phone text;
  v_verification text;
BEGIN
  v_requested_role := coalesce(NEW.raw_user_meta_data ->> 'role', 'kitchen_staff');
  v_full_name := coalesce(trim(NEW.raw_user_meta_data ->> 'full_name'), '');
  v_ngo_name := coalesce(trim(NEW.raw_user_meta_data ->> 'ngo_name'), '');
  v_phone := coalesce(trim(NEW.raw_user_meta_data ->> 'phone'), '');

  IF v_requested_role = 'platform_admin' THEN
    RAISE EXCEPTION 'Platform Admin role cannot be assigned at signup.';
  END IF;

  IF v_requested_role NOT IN ('org_admin', 'kitchen_staff', 'ngo_recipient') THEN
    RAISE EXCEPTION 'Invalid signup role: %', v_requested_role;
  END IF;

  IF v_requested_role = 'ngo_recipient' THEN
    v_verification := 'pending';
  ELSE
    v_verification := 'not_applicable';
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    phone,
    role,
    ngo_name,
    verification_status
  ) VALUES (
    NEW.id,
    NEW.email,
    v_full_name,
    v_phone,
    v_requested_role,
    v_ngo_name,
    v_verification
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Prevents normal users from escalating role, altering verification_status,
-- or changing organization_id directly via client UPDATE calls.
-- Platform Admins and direct SQL Editor commands (auth.uid() IS NULL) are permitted.
CREATE OR REPLACE FUNCTION public.protect_profile_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND public.current_user_role() IS DISTINCT FROM 'platform_admin'
     AND current_setting('app.allow_profile_link', true) IS DISTINCT FROM 'true' THEN

    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'You are not allowed to change your role.';
    END IF;

    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
      RAISE EXCEPTION 'You are not allowed to change verification status.';
    END IF;

    IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION 'Use organisation setup or an invite code to link an organisation.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_columns();

-- -----------------------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Profiles policies
DROP POLICY IF EXISTS "profiles_select_own_or_same_org_or_platform" ON public.profiles;
CREATE POLICY "profiles_select_own_or_same_org_or_platform"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR public.current_user_role() = 'platform_admin'
    OR (
      public.current_user_role() = 'org_admin'
      AND organization_id IS NOT NULL
      AND organization_id = public.current_user_org_id()
    )
  );

DROP POLICY IF EXISTS "profiles_update_own_or_platform" ON public.profiles;
CREATE POLICY "profiles_update_own_or_platform"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    id = auth.uid()
    OR public.current_user_role() = 'platform_admin'
  )
  WITH CHECK (
    id = auth.uid()
    OR public.current_user_role() = 'platform_admin'
  );

-- Organizations policies
DROP POLICY IF EXISTS "organizations_select_member_or_platform" ON public.organizations;
CREATE POLICY "organizations_select_member_or_platform"
  ON public.organizations
  FOR SELECT
  TO authenticated
  USING (
    id = public.current_user_org_id()
    OR created_by = auth.uid()
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "organizations_update_admin_or_platform" ON public.organizations;
CREATE POLICY "organizations_update_admin_or_platform"
  ON public.organizations
  FOR UPDATE
  TO authenticated
  USING (
    (public.current_user_role() = 'org_admin' AND id = public.current_user_org_id())
    OR public.current_user_role() = 'platform_admin'
  )
  WITH CHECK (
    (public.current_user_role() = 'org_admin' AND id = public.current_user_org_id())
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "organizations_delete_platform_only" ON public.organizations;
CREATE POLICY "organizations_delete_platform_only"
  ON public.organizations
  FOR DELETE
  TO authenticated
  USING (public.current_user_role() = 'platform_admin');

-- Organization invites policies (admin of that org + platform admin only)
DROP POLICY IF EXISTS "invites_select_org_admin_or_platform" ON public.organization_invites;
CREATE POLICY "invites_select_org_admin_or_platform"
  ON public.organization_invites
  FOR SELECT
  TO authenticated
  USING (
    (public.current_user_role() = 'org_admin' AND organization_id = public.current_user_org_id())
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "invites_update_org_admin_or_platform" ON public.organization_invites;
CREATE POLICY "invites_update_org_admin_or_platform"
  ON public.organization_invites
  FOR UPDATE
  TO authenticated
  USING (
    (public.current_user_role() = 'org_admin' AND organization_id = public.current_user_org_id())
    OR public.current_user_role() = 'platform_admin'
  )
  WITH CHECK (
    (public.current_user_role() = 'org_admin' AND organization_id = public.current_user_org_id())
    OR public.current_user_role() = 'platform_admin'
  );

-- -----------------------------------------------------------------------------
-- 5. ATOMIC RPC FUNCTIONS (EXPOSED TO FRONTEND SERVICE LAYER)
-- -----------------------------------------------------------------------------

-- Create an organisation and link the calling org_admin atomically.
CREATE OR REPLACE FUNCTION public.create_organization_for_admin(
  p_name text,
  p_org_type text,
  p_address text DEFAULT '',
  p_contact_phone text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_code text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;

  IF v_profile.role <> 'org_admin' THEN
    RAISE EXCEPTION 'Only an Organisation Admin can create an organisation.';
  END IF;

  IF v_profile.organization_id IS NOT NULL THEN
    RAISE EXCEPTION 'You already belong to an organisation.';
  END IF;

  IF p_org_type NOT IN ('hostel', 'college_canteen', 'restaurant') THEN
    RAISE EXCEPTION 'Invalid organisation type.';
  END IF;

  IF char_length(trim(coalesce(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Organisation name must be at least 2 characters.';
  END IF;

  INSERT INTO public.organizations (name, org_type, address, contact_phone, created_by)
  VALUES (trim(p_name), p_org_type, trim(coalesce(p_address, '')), trim(coalesce(p_contact_phone, '')), v_user_id)
  RETURNING * INTO v_org;

  v_code := public.generate_unique_invite_code();
  INSERT INTO public.organization_invites (organization_id, code)
  VALUES (v_org.id, v_code);

  PERFORM set_config('app.allow_profile_link', 'true', true);
  UPDATE public.profiles
  SET organization_id = v_org.id
  WHERE id = v_user_id;

  RETURN jsonb_build_object(
    'organization', to_jsonb(v_org),
    'invite_code', v_code
  );
END;
$$;

-- Join an organisation as Kitchen Staff using its invite code.
CREATE OR REPLACE FUNCTION public.join_organization_by_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_org_id uuid;
  v_org public.organizations%ROWTYPE;
  v_normalized text := upper(trim(coalesce(p_code, '')));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;

  IF v_profile.role <> 'kitchen_staff' THEN
    RAISE EXCEPTION 'Only Kitchen Staff can join using an invite code.';
  END IF;

  IF v_profile.organization_id IS NOT NULL THEN
    RAISE EXCEPTION 'You are already linked to an organisation.';
  END IF;

  IF v_normalized = '' THEN
    RAISE EXCEPTION 'Please enter an invite code.';
  END IF;

  SELECT organization_id INTO v_org_id
  FROM public.organization_invites
  WHERE upper(code) = v_normalized;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Invalid invite code. Please check with your Organisation Admin.';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = v_org_id;

  PERFORM set_config('app.allow_profile_link', 'true', true);
  UPDATE public.profiles
  SET organization_id = v_org_id
  WHERE id = v_user_id;

  RETURN to_jsonb(v_org);
END;
$$;

-- Regenerate an organisation's invite code (Org Admin of that org or Platform Admin).
CREATE OR REPLACE FUNCTION public.regenerate_invite_code(p_organization_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := public.current_user_role();
  v_org_id uuid := public.current_user_org_id();
  v_new_code text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT (v_role = 'platform_admin' OR (v_role = 'org_admin' AND v_org_id = p_organization_id)) THEN
    RAISE EXCEPTION 'Not authorized to regenerate this invite code.';
  END IF;

  v_new_code := public.generate_unique_invite_code();
  UPDATE public.organization_invites
  SET code = v_new_code
  WHERE organization_id = p_organization_id;

  IF NOT FOUND THEN
    INSERT INTO public.organization_invites (organization_id, code)
    VALUES (p_organization_id, v_new_code);
  END IF;

  RETURN v_new_code;
END;
$$;

-- Platform Admin approves, rejects, or resets an NGO/Recipient verification status.
CREATE OR REPLACE FUNCTION public.platform_set_ngo_verification(
  p_profile_id uuid,
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated public.profiles%ROWTYPE;
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'platform_admin' THEN
    RAISE EXCEPTION 'Only a Platform Admin can verify NGO/Recipient accounts.';
  END IF;

  IF p_status NOT IN ('pending', 'verified', 'rejected') THEN
    RAISE EXCEPTION 'Invalid verification status.';
  END IF;

  UPDATE public.profiles
  SET verification_status = p_status
  WHERE id = p_profile_id
    AND role = 'ngo_recipient'
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NGO/Recipient profile not found.';
  END IF;

  RETURN to_jsonb(v_updated);
END;
$$;

-- -----------------------------------------------------------------------------
-- 5b. EXPLICIT API GRANTS (REQUIRED WHEN AUTO-GRANT IS OFF)
-- -----------------------------------------------------------------------------

-- Allow PostgREST to access the public schema for logged-in users only.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;

-- Reset table grants for API roles, then grant least-privilege access matching RLS.
-- No table access is granted to "anon" (unauthenticated visitors).
REVOKE ALL ON TABLE public.organizations FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.organizations TO authenticated;
GRANT ALL ON TABLE public.organizations TO service_role;

REVOKE ALL ON TABLE public.organization_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.organization_invites TO authenticated;
GRANT ALL ON TABLE public.organization_invites TO service_role;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

-- Internal helper functions (only called by SECURITY DEFINER RPCs)
REVOKE ALL ON FUNCTION public.generate_unique_invite_code() FROM PUBLIC, anon, authenticated;

-- RLS helper functions (called inside RLS and Storage policies as authenticated)
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_org_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_org_id() TO authenticated, service_role;

-- Explicit execute grants for RPC functions called by the frontend service layer
REVOKE ALL ON FUNCTION public.create_organization_for_admin(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organization_for_admin(text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.join_organization_by_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_organization_by_code(text) TO authenticated;

REVOKE ALL ON FUNCTION public.regenerate_invite_code(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.regenerate_invite_code(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.platform_set_ngo_verification(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_ngo_verification(uuid, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. SUPABASE STORAGE BUCKET (PRIVATE, READY FOR FUTURE UPLOADS)
-- -----------------------------------------------------------------------------
-- Stores future profile images, NGO verification documents, and food safety photos.

INSERT INTO storage.buckets (id, name, public)
VALUES ('mealmitra-files', 'mealmitra-files', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "mealmitra_files_select_own_or_platform" ON storage.objects;
CREATE POLICY "mealmitra_files_select_own_or_platform"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'mealmitra-files'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.current_user_role() = 'platform_admin'
    )
  );

DROP POLICY IF EXISTS "mealmitra_files_insert_own" ON storage.objects;
CREATE POLICY "mealmitra_files_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'mealmitra-files'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "mealmitra_files_delete_own" ON storage.objects;
CREATE POLICY "mealmitra_files_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'mealmitra-files'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- =============================================================================
-- HOW TO ASSIGN A PLATFORM ADMIN (Run manually after creating the user account)
-- =============================================================================
-- UPDATE public.profiles
-- SET role = 'platform_admin',
--     organization_id = NULL,
--     verification_status = 'not_applicable'
-- WHERE email = 'your-admin-email@example.com';
-- =============================================================================
