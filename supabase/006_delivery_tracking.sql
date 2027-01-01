-- =============================================================================
-- MealMitra – Migration 006: Delivery Tracking
-- =============================================================================
-- Do NOT edit .env or any old SQL files (schema.sql, 002, 003, 004, 005).
-- Run this file as a new query in Supabase:
--   1. Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. DELIVERY TRACKS TABLE (1:1 WITH SURPLUS LISTINGS)
-- -----------------------------------------------------------------------------
-- Strict lifecycle:
--   listed -> accepted -> collected -> delivered
--   listed -> expired (server clock past collect_by_time)
--   listed | accepted -> cancelled (source org_admin only)
-- Rejections are logged in delivery_events without blocking other NGOs.

CREATE TABLE IF NOT EXISTS public.delivery_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL UNIQUE REFERENCES public.surplus_listings(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  current_status text NOT NULL DEFAULT 'listed'
    CHECK (current_status IN ('listed', 'accepted', 'collected', 'delivered', 'expired', 'cancelled')),
  listed_quantity_kg numeric(12, 3) NOT NULL CHECK (listed_quantity_kg > 0),
  collected_quantity_kg numeric(12, 3) CHECK (collected_quantity_kg IS NULL OR collected_quantity_kg > 0),
  delivered_quantity_kg numeric(12, 3) CHECK (delivered_quantity_kg IS NULL OR delivered_quantity_kg > 0),
  recipient_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_name text NOT NULL DEFAULT '',
  listed_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  collected_at timestamptz,
  collected_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  collected_confirmed_by_name text NOT NULL DEFAULT '',
  collected_note text NOT NULL DEFAULT '',
  delivered_at timestamptz,
  delivered_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  delivered_confirmed_by_name text NOT NULL DEFAULT '',
  delivered_note text NOT NULL DEFAULT '',
  expired_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_by_name text NOT NULL DEFAULT '',
  cancel_reason text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_delivery_tracks_org_status
  ON public.delivery_tracks(organization_id, current_status);

CREATE INDEX IF NOT EXISTS idx_delivery_tracks_recipient
  ON public.delivery_tracks(recipient_id);

-- -----------------------------------------------------------------------------
-- 2. DELIVERY EVENTS TABLE (IMMUTABLE AUDIT TIMELINE)
-- -----------------------------------------------------------------------------
-- Records every status step (Listed, Accepted, Collected, Delivered, Rejected,
-- Expired, Cancelled) with quantity, recipient, time, and confirmation note.

CREATE TABLE IF NOT EXISTS public.delivery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.surplus_listings(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_type text NOT NULL
    CHECK (event_type IN ('listed', 'accepted', 'collected', 'delivered', 'rejected', 'expired', 'cancelled')),
  quantity_kg numeric(12, 3) CHECK (quantity_kg IS NULL OR quantity_kg >= 0),
  recipient_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_name text NOT NULL DEFAULT '',
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT '',
  actor_role text NOT NULL DEFAULT '',
  confirmation_note text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_delivery_events_listing_time
  ON public.delivery_events(listing_id, occurred_at ASC);

CREATE INDEX IF NOT EXISTS idx_delivery_events_org_time
  ON public.delivery_events(organization_id, occurred_at DESC);

-- Prevent duplicate single-time lifecycle events (rejected can happen per NGO).
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_events_unique_step
  ON public.delivery_events(listing_id, event_type)
  WHERE event_type IN ('listed', 'accepted', 'collected', 'delivered', 'expired', 'cancelled');

DROP TRIGGER IF EXISTS trg_delivery_tracks_updated_at ON public.delivery_tracks;
CREATE TRIGGER trg_delivery_tracks_updated_at
  BEFORE UPDATE ON public.delivery_tracks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. AUTO-SYNC TRIGGERS FROM EXISTING SURPLUS TABLES
-- -----------------------------------------------------------------------------

-- Block accepting a listing if it has been cancelled in Delivery Tracking.
CREATE OR REPLACE FUNCTION public.block_accept_if_cancelled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
    IF EXISTS (
      SELECT 1 FROM public.delivery_tracks
      WHERE listing_id = OLD.id
        AND current_status = 'cancelled'
    ) THEN
      RAISE EXCEPTION 'This listing has been cancelled by the organisation admin and cannot be accepted.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.block_accept_if_cancelled() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_block_accept_if_cancelled ON public.surplus_listings;
CREATE TRIGGER trg_block_accept_if_cancelled
  BEFORE UPDATE ON public.surplus_listings
  FOR EACH ROW EXECUTE FUNCTION public.block_accept_if_cancelled();

-- Automatically create a delivery track + 'listed' event when a listing is published.
CREATE OR REPLACE FUNCTION public.handle_surplus_listing_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name text;
  v_actor_role text;
BEGIN
  SELECT coalesce(nullif(trim(full_name), ''), email), role
  INTO v_actor_name, v_actor_role
  FROM public.profiles
  WHERE id = coalesce(NEW.created_by, auth.uid());

  INSERT INTO public.delivery_tracks (
    listing_id,
    organization_id,
    current_status,
    listed_quantity_kg,
    listed_at
  ) VALUES (
    NEW.id,
    NEW.organization_id,
    'listed',
    NEW.quantity_kg,
    NEW.created_at
  )
  ON CONFLICT (listing_id) DO NOTHING;

  INSERT INTO public.delivery_events (
    listing_id,
    organization_id,
    event_type,
    quantity_kg,
    actor_id,
    actor_name,
    actor_role,
    confirmation_note,
    occurred_at
  ) VALUES (
    NEW.id,
    NEW.organization_id,
    'listed',
    NEW.quantity_kg,
    coalesce(NEW.created_by, auth.uid()),
    coalesce(v_actor_name, NEW.reviewer_name, 'Organisation Admin'),
    coalesce(v_actor_role, 'org_admin'),
    'Verified unserved surplus published for redistribution.',
    NEW.created_at
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_surplus_listing_created() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_delivery_on_listing_insert ON public.surplus_listings;
CREATE TRIGGER trg_delivery_on_listing_insert
  AFTER INSERT ON public.surplus_listings
  FOR EACH ROW EXECUTE FUNCTION public.handle_surplus_listing_created();

-- Automatically sync 'accepted' and 'expired' transitions from surplus_listings.
CREATE OR REPLACE FUNCTION public.handle_surplus_listing_updated()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
    UPDATE public.delivery_tracks
    SET current_status = 'accepted',
        recipient_id = NEW.accepted_by,
        recipient_name = NEW.accepted_by_ngo_name,
        accepted_at = coalesce(NEW.accepted_at, now())
    WHERE listing_id = NEW.id
      AND current_status = 'listed';

    INSERT INTO public.delivery_events (
      listing_id,
      organization_id,
      event_type,
      quantity_kg,
      recipient_id,
      recipient_name,
      actor_id,
      actor_name,
      actor_role,
      confirmation_note,
      occurred_at
    ) VALUES (
      NEW.id,
      NEW.organization_id,
      'accepted',
      NEW.quantity_kg,
      NEW.accepted_by,
      NEW.accepted_by_ngo_name,
      NEW.accepted_by,
      coalesce(nullif(trim(NEW.accepted_by_contact_name), ''), NEW.accepted_by_ngo_name),
      'ngo_recipient',
      'Accepted by verified NGO for collection.',
      coalesce(NEW.accepted_at, now())
    )
    ON CONFLICT DO NOTHING;
  END IF;

  IF NEW.status = 'expired' AND OLD.status IS DISTINCT FROM 'expired' THEN
    UPDATE public.delivery_tracks
    SET current_status = 'expired',
        expired_at = now()
    WHERE listing_id = NEW.id
      AND current_status = 'listed';

    INSERT INTO public.delivery_events (
      listing_id,
      organization_id,
      event_type,
      quantity_kg,
      actor_name,
      actor_role,
      confirmation_note,
      occurred_at
    ) VALUES (
      NEW.id,
      NEW.organization_id,
      'expired',
      NEW.quantity_kg,
      'System',
      'system',
      'Collect-by time passed before any NGO accepted.',
      now()
    )
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_surplus_listing_updated() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_delivery_on_listing_update ON public.surplus_listings;
CREATE TRIGGER trg_delivery_on_listing_update
  AFTER UPDATE ON public.surplus_listings
  FOR EACH ROW EXECUTE FUNCTION public.handle_surplus_listing_updated();

-- Automatically log 'rejected' responses into delivery_events.
CREATE OR REPLACE FUNCTION public.handle_surplus_rejection_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_listing public.surplus_listings%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_ngo_label text;
BEGIN
  IF NEW.response <> 'rejected' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_listing FROM public.surplus_listings WHERE id = NEW.listing_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = NEW.ngo_id;
  v_ngo_label := coalesce(nullif(trim(v_profile.ngo_name), ''), v_profile.full_name, v_profile.email, 'Verified NGO');

  INSERT INTO public.delivery_events (
    listing_id,
    organization_id,
    event_type,
    quantity_kg,
    recipient_id,
    recipient_name,
    actor_id,
    actor_name,
    actor_role,
    confirmation_note,
    occurred_at
  ) VALUES (
    NEW.listing_id,
    v_listing.organization_id,
    'rejected',
    v_listing.quantity_kg,
    NEW.ngo_id,
    v_ngo_label,
    NEW.ngo_id,
    coalesce(nullif(trim(v_profile.full_name), ''), v_ngo_label),
    'ngo_recipient',
    CASE
      WHEN trim(coalesce(NEW.reason, '')) = '' THEN 'Rejected by this NGO (listing remains open for other verified NGOs).'
      ELSE 'Rejected: ' || trim(NEW.reason)
    END,
    NEW.created_at
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_surplus_rejection_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_delivery_on_rejection_insert ON public.surplus_listing_responses;
CREATE TRIGGER trg_delivery_on_rejection_insert
  AFTER INSERT ON public.surplus_listing_responses
  FOR EACH ROW EXECUTE FUNCTION public.handle_surplus_rejection_event();

-- -----------------------------------------------------------------------------
-- 4. STRICT STEP-BY-STEP RPCs (CANNOT SKIP STEPS; ROLE-LOCKED)
-- -----------------------------------------------------------------------------

-- Syncs any overdue listed items to 'expired' on the server clock.
CREATE OR REPLACE FUNCTION public.sync_delivery_expiries()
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

  -- Updating surplus_listings fires trg_delivery_on_listing_update automatically.
  UPDATE public.surplus_listings l
  SET status = 'expired'
  WHERE l.status = 'available'
    AND l.collect_by_time <= now()
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_tracks dt
      WHERE dt.listing_id = l.id
        AND dt.current_status = 'cancelled'
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- STEP: Accepted -> Collected (ONLY source Organisation Admin)
CREATE OR REPLACE FUNCTION public.mark_delivery_collected(
  p_listing_id uuid,
  p_quantity_kg numeric,
  p_confirmation_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_track public.delivery_tracks%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND OR v_profile.role <> 'org_admin' THEN
    RAISE EXCEPTION 'Only the source Organisation Admin can confirm food was Collected.';
  END IF;

  SELECT * INTO v_track
  FROM public.delivery_tracks
  WHERE listing_id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery tracking record not found.';
  END IF;

  IF v_track.organization_id IS DISTINCT FROM v_profile.organization_id THEN
    RAISE EXCEPTION 'You can only update deliveries for your own organisation.';
  END IF;

  IF v_track.current_status <> 'accepted' THEN
    RAISE EXCEPTION 'Cannot mark as Collected from status "%". Food must be Accepted first.', v_track.current_status;
  END IF;

  IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 THEN
    RAISE EXCEPTION 'Collected quantity must be greater than 0.';
  END IF;

  IF p_quantity_kg > v_track.listed_quantity_kg THEN
    RAISE EXCEPTION 'Collected quantity (% kg) cannot exceed listed quantity (% kg).', p_quantity_kg, v_track.listed_quantity_kg;
  END IF;

  IF char_length(trim(coalesce(p_confirmation_note, ''))) < 3 THEN
    RAISE EXCEPTION 'Please enter a short confirmation note for pickup handover.';
  END IF;

  UPDATE public.delivery_tracks
  SET current_status = 'collected',
      collected_quantity_kg = round(p_quantity_kg, 3),
      collected_at = now(),
      collected_confirmed_by = v_user_id,
      collected_confirmed_by_name = coalesce(nullif(trim(v_profile.full_name), ''), v_profile.email),
      collected_note = trim(p_confirmation_note)
  WHERE id = v_track.id
  RETURNING * INTO v_track;

  INSERT INTO public.delivery_events (
    listing_id,
    organization_id,
    event_type,
    quantity_kg,
    recipient_id,
    recipient_name,
    actor_id,
    actor_name,
    actor_role,
    confirmation_note,
    occurred_at
  ) VALUES (
    v_track.listing_id,
    v_track.organization_id,
    'collected',
    v_track.collected_quantity_kg,
    v_track.recipient_id,
    v_track.recipient_name,
    v_user_id,
    v_track.collected_confirmed_by_name,
    'org_admin',
    v_track.collected_note,
    v_track.collected_at
  );

  RETURN to_jsonb(v_track);
END;
$$;

-- STEP: Collected -> Delivered (ONLY the accepting Verified NGO)
CREATE OR REPLACE FUNCTION public.mark_delivery_delivered(
  p_listing_id uuid,
  p_quantity_kg numeric,
  p_confirmation_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_track public.delivery_tracks%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND OR v_profile.role <> 'ngo_recipient' OR v_profile.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'Only the accepting verified NGO can confirm food was Delivered.';
  END IF;

  SELECT * INTO v_track
  FROM public.delivery_tracks
  WHERE listing_id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery tracking record not found.';
  END IF;

  IF v_track.recipient_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Only the NGO that accepted this food can confirm delivery.';
  END IF;

  IF v_track.current_status <> 'collected' THEN
    RAISE EXCEPTION 'Cannot mark as Delivered from status "%". Food must be marked Collected first (steps cannot be skipped).', v_track.current_status;
  END IF;

  IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 THEN
    RAISE EXCEPTION 'Delivered quantity must be greater than 0.';
  END IF;

  IF p_quantity_kg > v_track.collected_quantity_kg THEN
    RAISE EXCEPTION 'Delivered quantity (% kg) cannot exceed collected quantity (% kg).', p_quantity_kg, v_track.collected_quantity_kg;
  END IF;

  IF char_length(trim(coalesce(p_confirmation_note, ''))) < 3 THEN
    RAISE EXCEPTION 'Please enter a short delivery confirmation note.';
  END IF;

  UPDATE public.delivery_tracks
  SET current_status = 'delivered',
      delivered_quantity_kg = round(p_quantity_kg, 3),
      delivered_at = now(),
      delivered_confirmed_by = v_user_id,
      delivered_confirmed_by_name = coalesce(nullif(trim(v_profile.full_name), ''), v_profile.email),
      delivered_note = trim(p_confirmation_note)
  WHERE id = v_track.id
  RETURNING * INTO v_track;

  INSERT INTO public.delivery_events (
    listing_id,
    organization_id,
    event_type,
    quantity_kg,
    recipient_id,
    recipient_name,
    actor_id,
    actor_name,
    actor_role,
    confirmation_note,
    occurred_at
  ) VALUES (
    v_track.listing_id,
    v_track.organization_id,
    'delivered',
    v_track.delivered_quantity_kg,
    v_track.recipient_id,
    v_track.recipient_name,
    v_user_id,
    v_track.delivered_confirmed_by_name,
    'ngo_recipient',
    v_track.delivered_note,
    v_track.delivered_at
  );

  RETURN to_jsonb(v_track);
END;
$$;

-- STEP: Listed | Accepted -> Cancelled (ONLY source Organisation Admin)
CREATE OR REPLACE FUNCTION public.cancel_delivery_listing(
  p_listing_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_track public.delivery_tracks%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND OR v_profile.role <> 'org_admin' THEN
    RAISE EXCEPTION 'Only the source Organisation Admin can cancel a delivery.';
  END IF;

  SELECT * INTO v_track
  FROM public.delivery_tracks
  WHERE listing_id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery tracking record not found.';
  END IF;

  IF v_track.organization_id IS DISTINCT FROM v_profile.organization_id THEN
    RAISE EXCEPTION 'You can only cancel deliveries for your own organisation.';
  END IF;

  IF v_track.current_status NOT IN ('listed', 'accepted') THEN
    RAISE EXCEPTION 'Cannot cancel a delivery with status "%". Only Listed or Accepted deliveries can be cancelled.', v_track.current_status;
  END IF;

  IF char_length(trim(coalesce(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Please enter a short reason for cancelling.';
  END IF;

  UPDATE public.delivery_tracks
  SET current_status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = v_user_id,
      cancelled_by_name = coalesce(nullif(trim(v_profile.full_name), ''), v_profile.email),
      cancel_reason = trim(p_reason)
  WHERE id = v_track.id
  RETURNING * INTO v_track;

  INSERT INTO public.delivery_events (
    listing_id,
    organization_id,
    event_type,
    quantity_kg,
    recipient_id,
    recipient_name,
    actor_id,
    actor_name,
    actor_role,
    confirmation_note,
    occurred_at
  ) VALUES (
    v_track.listing_id,
    v_track.organization_id,
    'cancelled',
    v_track.listed_quantity_kg,
    v_track.recipient_id,
    v_track.recipient_name,
    v_user_id,
    v_track.cancelled_by_name,
    'org_admin',
    v_track.cancel_reason,
    v_track.cancelled_at
  );

  RETURN to_jsonb(v_track);
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.delivery_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "delivery_tracks_select_authorized" ON public.delivery_tracks;
CREATE POLICY "delivery_tracks_select_authorized"
  ON public.delivery_tracks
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
      AND (recipient_id = auth.uid() OR current_status = 'listed')
    )
  );

DROP POLICY IF EXISTS "delivery_events_select_authorized" ON public.delivery_events;
CREATE POLICY "delivery_events_select_authorized"
  ON public.delivery_events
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
      AND (
        recipient_id = auth.uid()
        OR (
          event_type = 'listed'
          AND EXISTS (
            SELECT 1 FROM public.delivery_tracks dt
            WHERE dt.listing_id = delivery_events.listing_id
              AND (dt.recipient_id = auth.uid() OR dt.current_status = 'listed')
          )
        )
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 6. EXPLICIT API GRANTS (REQUIRED WHEN AUTO-GRANT IS OFF)
-- -----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Read-only table grants for authenticated users; ALL writes happen via RPCs.
REVOKE ALL ON TABLE public.delivery_tracks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.delivery_tracks TO authenticated;
GRANT ALL ON TABLE public.delivery_tracks TO service_role;

REVOKE ALL ON TABLE public.delivery_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.delivery_events TO authenticated;
GRANT ALL ON TABLE public.delivery_events TO service_role;

-- RPC Execute grants (no anon access)
REVOKE ALL ON FUNCTION public.sync_delivery_expiries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_delivery_expiries() TO authenticated;

REVOKE ALL ON FUNCTION public.mark_delivery_collected(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_delivery_collected(uuid, numeric, text) TO authenticated;

REVOKE ALL ON FUNCTION public.mark_delivery_delivered(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_delivery_delivered(uuid, numeric, text) TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_delivery_listing(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_delivery_listing(uuid, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. BACKFILL ANY EXISTING SURPLUS LISTINGS & REJECTIONS (IDEMPOTENT)
-- -----------------------------------------------------------------------------

INSERT INTO public.delivery_tracks (
  listing_id,
  organization_id,
  current_status,
  listed_quantity_kg,
  recipient_id,
  recipient_name,
  listed_at,
  accepted_at,
  expired_at
)
SELECT
  l.id,
  l.organization_id,
  CASE
    WHEN l.status = 'available' AND l.collect_by_time <= now() THEN 'expired'
    WHEN l.status = 'available' THEN 'listed'
    ELSE l.status
  END,
  l.quantity_kg,
  l.accepted_by,
  l.accepted_by_ngo_name,
  l.created_at,
  l.accepted_at,
  CASE WHEN l.status = 'expired' OR (l.status = 'available' AND l.collect_by_time <= now()) THEN now() ELSE NULL END
FROM public.surplus_listings l
ON CONFLICT (listing_id) DO NOTHING;

INSERT INTO public.delivery_events (
  listing_id,
  organization_id,
  event_type,
  quantity_kg,
  actor_name,
  actor_role,
  confirmation_note,
  occurred_at
)
SELECT
  l.id,
  l.organization_id,
  'listed',
  l.quantity_kg,
  coalesce(nullif(trim(l.reviewer_name), ''), 'Organisation Admin'),
  'org_admin',
  'Verified unserved surplus published for redistribution.',
  l.created_at
FROM public.surplus_listings l
ON CONFLICT DO NOTHING;

INSERT INTO public.delivery_events (
  listing_id,
  organization_id,
  event_type,
  quantity_kg,
  recipient_id,
  recipient_name,
  actor_id,
  actor_name,
  actor_role,
  confirmation_note,
  occurred_at
)
SELECT
  l.id,
  l.organization_id,
  'accepted',
  l.quantity_kg,
  l.accepted_by,
  l.accepted_by_ngo_name,
  l.accepted_by,
  coalesce(nullif(trim(l.accepted_by_contact_name), ''), l.accepted_by_ngo_name),
  'ngo_recipient',
  'Accepted by verified NGO for collection.',
  coalesce(l.accepted_at, l.updated_at)
FROM public.surplus_listings l
WHERE l.status = 'accepted'
ON CONFLICT DO NOTHING;

INSERT INTO public.delivery_events (
  listing_id,
  organization_id,
  event_type,
  quantity_kg,
  actor_name,
  actor_role,
  confirmation_note,
  occurred_at
)
SELECT
  l.id,
  l.organization_id,
  'expired',
  l.quantity_kg,
  'System',
  'system',
  'Collect-by time passed before any NGO accepted.',
  l.collect_by_time
FROM public.surplus_listings l
WHERE l.status = 'expired' OR (l.status = 'available' AND l.collect_by_time <= now())
ON CONFLICT DO NOTHING;
