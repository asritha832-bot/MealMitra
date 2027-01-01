-- =============================================================================
-- MealMitra – Migration 007: Inventory Management
-- =============================================================================
-- Do NOT edit .env or any old SQL files (schema.sql, 002–006).
-- Run this file as a new query in Supabase:
--   1. Supabase Dashboard -> SQL Editor -> New query
--   2. Paste this entire file and click Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  ingredient_name text NOT NULL CHECK (char_length(trim(ingredient_name)) >= 2),
  quantity numeric(12, 3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  unit text NOT NULL CHECK (unit IN ('kg', 'g', 'litres', 'ml', 'pieces', 'packets', 'bags', 'boxes')),
  expiry_date date,
  minimum_stock numeric(12, 3) NOT NULL DEFAULT 0 CHECK (minimum_stock >= 0),
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_org_name
  ON public.inventory_items(organization_id, ingredient_name);

CREATE INDEX IF NOT EXISTS idx_inventory_items_org_expiry
  ON public.inventory_items(organization_id, expiry_date);

-- Stock movement ledger (every stock in / stock out)
CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  movement_type text NOT NULL CHECK (movement_type IN ('stock_in', 'stock_out')),
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  previous_quantity numeric(12, 3) NOT NULL CHECK (previous_quantity >= 0),
  new_quantity numeric(12, 3) NOT NULL CHECK (new_quantity >= 0),
  reason text NOT NULL DEFAULT '',
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT '',
  moved_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_org_time
  ON public.inventory_movements(organization_id, moved_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_item_time
  ON public.inventory_movements(item_id, moved_at DESC);

-- -----------------------------------------------------------------------------
-- 2. TRIGGERS
-- -----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_inventory_items_updated_at ON public.inventory_items;
CREATE TRIGGER trg_inventory_items_updated_at
  BEFORE UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_inventory_items_audit ON public.inventory_items;
CREATE TRIGGER trg_inventory_items_audit
  BEFORE INSERT OR UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_record_audit();

-- Automatically record opening stock as a stock_in movement when an item is added.
CREATE OR REPLACE FUNCTION public.log_opening_inventory_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name text;
BEGIN
  IF NEW.quantity > 0 THEN
    SELECT coalesce(nullif(trim(full_name), ''), email)
    INTO v_actor_name
    FROM public.profiles
    WHERE id = coalesce(NEW.created_by, auth.uid());

    INSERT INTO public.inventory_movements (
      item_id,
      organization_id,
      movement_type,
      quantity,
      previous_quantity,
      new_quantity,
      reason,
      actor_id,
      actor_name,
      moved_at
    ) VALUES (
      NEW.id,
      NEW.organization_id,
      'stock_in',
      NEW.quantity,
      0,
      NEW.quantity,
      'Opening stock added',
      coalesce(NEW.created_by, auth.uid()),
      coalesce(v_actor_name, 'Staff'),
      NEW.created_at
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_opening_inventory_stock() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_inventory_opening_stock ON public.inventory_items;
CREATE TRIGGER trg_inventory_opening_stock
  AFTER INSERT ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.log_opening_inventory_stock();

-- Keep quantity changes strictly inside adjust_inventory_stock() RPC.
CREATE OR REPLACE FUNCTION public.protect_inventory_quantity_direct_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND current_setting('app.allow_inventory_adjust', true) IS DISTINCT FROM 'true'
     AND NEW.quantity IS DISTINCT FROM OLD.quantity THEN
    RAISE EXCEPTION 'Use Stock In or Stock Out to change quantity.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_inventory_quantity_direct_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_protect_inventory_qty ON public.inventory_items;
CREATE TRIGGER trg_protect_inventory_qty
  BEFORE UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.protect_inventory_quantity_direct_update();

-- -----------------------------------------------------------------------------
-- 3. ATOMIC STOCK IN / STOCK OUT RPC (NEVER ALLOWS NEGATIVE STOCK)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.adjust_inventory_stock(
  p_item_id uuid,
  p_movement_type text,
  p_quantity numeric,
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
  v_item public.inventory_items%ROWTYPE;
  v_new_qty numeric(12, 3);
  v_actor_name text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND OR v_profile.role NOT IN ('org_admin', 'kitchen_staff') THEN
    RAISE EXCEPTION 'Only Organisation Admin or Kitchen Staff can adjust stock.';
  END IF;

  IF p_movement_type NOT IN ('stock_in', 'stock_out') THEN
    RAISE EXCEPTION 'Invalid stock movement type.';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Stock quantity must be greater than 0.';
  END IF;

  -- Lock the row so two staff cannot take the same stock at once.
  SELECT * INTO v_item
  FROM public.inventory_items
  WHERE id = p_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory item not found.';
  END IF;

  IF v_item.organization_id IS DISTINCT FROM v_profile.organization_id THEN
    RAISE EXCEPTION 'You can only update inventory for your own organisation.';
  END IF;

  IF p_movement_type = 'stock_in' THEN
    v_new_qty := round(v_item.quantity + p_quantity, 3);
  ELSE
    IF v_item.quantity < p_quantity THEN
      RAISE EXCEPTION 'Not enough stock. Available: % %, requested Stock Out: % %. Negative stock is not allowed.',
        v_item.quantity, v_item.unit, p_quantity, v_item.unit;
    END IF;
    v_new_qty := round(v_item.quantity - p_quantity, 3);
  END IF;

  v_actor_name := coalesce(nullif(trim(v_profile.full_name), ''), v_profile.email);

  PERFORM set_config('app.allow_inventory_adjust', 'true', true);
  UPDATE public.inventory_items
  SET quantity = v_new_qty
  WHERE id = v_item.id
  RETURNING * INTO v_item;

  INSERT INTO public.inventory_movements (
    item_id,
    organization_id,
    movement_type,
    quantity,
    previous_quantity,
    new_quantity,
    reason,
    actor_id,
    actor_name,
    moved_at
  ) VALUES (
    v_item.id,
    v_item.organization_id,
    p_movement_type,
    round(p_quantity, 3),
    CASE WHEN p_movement_type = 'stock_in' THEN round(v_new_qty - p_quantity, 3) ELSE round(v_new_qty + p_quantity, 3) END,
    v_new_qty,
    trim(coalesce(p_reason, '')),
    v_user_id,
    v_actor_name,
    now()
  );

  RETURN to_jsonb(v_item);
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "inventory_items_select_org_or_platform" ON public.inventory_items;
CREATE POLICY "inventory_items_select_org_or_platform"
  ON public.inventory_items
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

DROP POLICY IF EXISTS "inventory_items_insert_org_members" ON public.inventory_items;
CREATE POLICY "inventory_items_insert_org_members"
  ON public.inventory_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "inventory_items_update_org_members" ON public.inventory_items;
CREATE POLICY "inventory_items_update_org_members"
  ON public.inventory_items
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

DROP POLICY IF EXISTS "inventory_items_delete_org_members" ON public.inventory_items;
CREATE POLICY "inventory_items_delete_org_members"
  ON public.inventory_items
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() IN ('org_admin', 'kitchen_staff')
    AND organization_id = public.current_user_org_id()
  );

DROP POLICY IF EXISTS "inventory_movements_select_org_or_platform" ON public.inventory_movements;
CREATE POLICY "inventory_movements_select_org_or_platform"
  ON public.inventory_movements
  FOR SELECT
  TO authenticated
  USING (
    (
      public.current_user_role() IN ('org_admin', 'kitchen_staff')
      AND organization_id = public.current_user_org_id()
    )
    OR public.current_user_role() = 'platform_admin'
  );

-- -----------------------------------------------------------------------------
-- 5. EXPLICIT API GRANTS (REQUIRED WHEN AUTO-GRANT IS OFF)
-- -----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON TABLE public.inventory_items FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_items TO authenticated;
GRANT ALL ON TABLE public.inventory_items TO service_role;

-- Movements ledger is read-only for clients; written strictly by trigger & RPC.
REVOKE ALL ON TABLE public.inventory_movements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.inventory_movements TO authenticated;
GRANT ALL ON TABLE public.inventory_movements TO service_role;

REVOKE ALL ON FUNCTION public.adjust_inventory_stock(uuid, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock(uuid, text, numeric, text) TO authenticated;
