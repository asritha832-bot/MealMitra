-- =============================================================================
-- MealMitra – Migration 009: Recipient Management
-- =============================================================================
-- Do NOT edit .env or any old SQL files (schema.sql, 002–008).
-- Run this file as a new query in Supabase:
--   1. Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. RECIPIENT PROFILES TABLE (1:1 WITH NGO/RECIPIENT AUTH USER)
-- -----------------------------------------------------------------------------
-- Stores NGO pickup capacity, accepted food types, location, and collection
-- hours. Verification status stays strictly in public.profiles and can ONLY
-- be changed by a Platform Admin via platform_set_ngo_verification().

CREATE TABLE IF NOT EXISTS public.recipient_profiles (
  ngo_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  capacity_kg numeric(12, 2) NOT NULL DEFAULT 0 CHECK (capacity_kg >= 0),
  accepted_food_types text[] NOT NULL DEFAULT ARRAY[]::text[],
  location text NOT NULL DEFAULT '',
  collection_start_time time NOT NULL DEFAULT '08:00',
  collection_end_time time NOT NULL DEFAULT '20:00',
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_recipient_profiles_updated_at ON public.recipient_profiles;
CREATE TRIGGER trg_recipient_profiles_updated_at
  BEFORE UPDATE ON public.recipient_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.recipient_profiles ENABLE ROW LEVEL SECURITY;

-- NGO sees and edits ONLY their own profile. Platform Admin can view all.
DROP POLICY IF EXISTS "recipient_profiles_select_own_or_platform" ON public.recipient_profiles;
CREATE POLICY "recipient_profiles_select_own_or_platform"
  ON public.recipient_profiles
  FOR SELECT
  TO authenticated
  USING (
    ngo_id = auth.uid()
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "recipient_profiles_insert_own_ngo" ON public.recipient_profiles;
CREATE POLICY "recipient_profiles_insert_own_ngo"
  ON public.recipient_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    ngo_id = auth.uid()
    AND public.current_user_role() = 'ngo_recipient'
  );

DROP POLICY IF EXISTS "recipient_profiles_update_own_ngo" ON public.recipient_profiles;
CREATE POLICY "recipient_profiles_update_own_ngo"
  ON public.recipient_profiles
  FOR UPDATE
  TO authenticated
  USING (
    ngo_id = auth.uid()
    AND public.current_user_role() = 'ngo_recipient'
  )
  WITH CHECK (
    ngo_id = auth.uid()
    AND public.current_user_role() = 'ngo_recipient'
  );

-- -----------------------------------------------------------------------------
-- 3. SAFE RPCs FOR VERIFIED RECIPIENT DIRECTORY & PLATFORM OVERVIEW
-- -----------------------------------------------------------------------------

-- Returns ONLY VERIFIED NGOs and their pickup details so Organisation Admins
-- can match verified recipients to a listing without exposing unverified NGOs.
CREATE OR REPLACE FUNCTION public.list_verified_recipients()
RETURNS TABLE (
  ngo_id uuid,
  ngo_name text,
  contact_name text,
  phone text,
  verification_status text,
  capacity_kg numeric,
  accepted_food_types text[],
  location text,
  collection_start_time time,
  collection_end_time time,
  notes text,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF public.current_user_role() NOT IN ('org_admin', 'platform_admin') THEN
    RAISE EXCEPTION 'Only Organisation Admins or Platform Admins can view the verified recipient directory.';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    coalesce(nullif(trim(p.ngo_name), ''), p.full_name, p.email),
    p.full_name,
    p.phone,
    p.verification_status,
    coalesce(rp.capacity_kg, 0::numeric),
    coalesce(rp.accepted_food_types, ARRAY[]::text[]),
    coalesce(rp.location, ''),
    coalesce(rp.collection_start_time, '08:00'::time),
    coalesce(rp.collection_end_time, '20:00'::time),
    coalesce(rp.notes, ''),
    rp.updated_at
  FROM public.profiles p
  LEFT JOIN public.recipient_profiles rp ON rp.ngo_id = p.id
  WHERE p.role = 'ngo_recipient'
    AND p.verification_status = 'verified'
  ORDER BY coalesce(nullif(trim(p.ngo_name), ''), p.full_name, p.email) ASC;
END;
$$;

-- Returns ALL NGOs (with pickup profiles) for Platform Admin verification & review.
CREATE OR REPLACE FUNCTION public.platform_list_all_recipients()
RETURNS TABLE (
  ngo_id uuid,
  ngo_name text,
  contact_name text,
  email text,
  phone text,
  verification_status text,
  capacity_kg numeric,
  accepted_food_types text[],
  location text,
  collection_start_time time,
  collection_end_time time,
  notes text,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'platform_admin' THEN
    RAISE EXCEPTION 'Only a Platform Admin can view all recipient accounts.';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    coalesce(nullif(trim(p.ngo_name), ''), p.full_name, p.email),
    p.full_name,
    p.email,
    p.phone,
    p.verification_status,
    coalesce(rp.capacity_kg, 0::numeric),
    coalesce(rp.accepted_food_types, ARRAY[]::text[]),
    coalesce(rp.location, ''),
    coalesce(rp.collection_start_time, '08:00'::time),
    coalesce(rp.collection_end_time, '20:00'::time),
    coalesce(rp.notes, ''),
    rp.updated_at
  FROM public.profiles p
  LEFT JOIN public.recipient_profiles rp ON rp.ngo_id = p.id
  WHERE p.role = 'ngo_recipient'
  ORDER BY p.created_at DESC;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. EXPLICIT API GRANTS (REQUIRED WHEN AUTO-GRANT IS OFF)
-- -----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON TABLE public.recipient_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.recipient_profiles TO authenticated;
GRANT ALL ON TABLE public.recipient_profiles TO service_role;

REVOKE ALL ON FUNCTION public.list_verified_recipients() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_verified_recipients() TO authenticated;

REVOKE ALL ON FUNCTION public.platform_list_all_recipients() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_list_all_recipients() TO authenticated;
