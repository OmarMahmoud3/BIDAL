-- BIDAL Task 13: Mutual Transaction Confirmation & Seller Ratings
-- Implements two-sided transaction completion (seller initiates -> buyer confirms)
-- and verified seller ratings (1-5 stars, optional comment, owner-editable only).

-- 1. Transactions table (verified deal context)
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE RESTRICT,
  buyer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  transaction_type text NOT NULL CHECK (transaction_type IN ('sale', 'exchange', 'free')),
  status text NOT NULL DEFAULT 'pending_buyer_confirmation'
    CHECK (status IN ('pending_buyer_confirmation', 'completed', 'cancelled')),
  seller_confirmed_at timestamptz NOT NULL DEFAULT now(),
  buyer_confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transactions_distinct_parties CHECK (seller_id <> buyer_id),
  CONSTRAINT transactions_completed_timestamps CHECK (
    (status = 'completed' AND buyer_confirmed_at IS NOT NULL AND completed_at IS NOT NULL)
    OR (status <> 'completed' AND buyer_confirmed_at IS NULL AND completed_at IS NULL)
  ),
  CONSTRAINT transactions_cancelled_timestamps CHECK (
    (status = 'cancelled' AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL)
    OR (status <> 'cancelled' AND cancelled_by IS NULL AND cancelled_at IS NULL)
  )
);

-- At most one active/completed transaction per listing (prevents farming ratings on one listing)
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_one_open_or_completed_per_listing
  ON public.transactions (listing_id)
  WHERE status IN ('pending_buyer_confirmation', 'completed');

CREATE INDEX IF NOT EXISTS idx_transactions_conversation_created
  ON public.transactions (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_seller_status
  ON public.transactions (seller_id, status);

CREATE INDEX IF NOT EXISTS idx_transactions_buyer_status
  ON public.transactions (buyer_id, status);

-- 2. Seller Ratings table
CREATE TABLE IF NOT EXISTS public.seller_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL UNIQUE REFERENCES public.transactions(id) ON DELETE RESTRICT,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  rater_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR (char_length(btrim(comment)) BETWEEN 1 AND 500)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seller_ratings_no_self_rating CHECK (rater_id <> seller_id)
);

CREATE INDEX IF NOT EXISTS idx_seller_ratings_seller_created
  ON public.seller_ratings (seller_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_seller_ratings_rater_created
  ON public.seller_ratings (rater_id, created_at DESC);

-- 3. Public rating summary view (security_invoker = true, no forged profile stats)
CREATE OR REPLACE VIEW public.seller_rating_summaries
WITH (security_invoker = true) AS
SELECT
  seller_id,
  COUNT(*)::integer AS ratings_count,
  ROUND(AVG(rating)::numeric, 1)::double precision AS average_rating
FROM public.seller_ratings
GROUP BY seller_id;

-- 4. Triggers for public.transactions (strict two-sided state machine)
CREATE OR REPLACE FUNCTION public.enforce_transaction_insert_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv record;
  v_listing record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to initiate a transaction'
      USING ERRCODE = '42501';
  END IF;

  -- Seller must initiate in pending_buyer_confirmation state only (cannot forge completed)
  IF NEW.status <> 'pending_buyer_confirmation'
     OR NEW.buyer_confirmed_at IS NOT NULL
     OR NEW.completed_at IS NOT NULL
     OR NEW.cancelled_by IS NOT NULL
     OR NEW.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'Transactions must start in pending_buyer_confirmation state'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, listing_id, seller_id, buyer_id
  INTO v_conv
  FROM public.conversations
  WHERE id = NEW.conversation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found or not accessible'
      USING ERRCODE = '42501';
  END IF;

  IF v_conv.seller_id <> v_uid THEN
    RAISE EXCEPTION 'Only the listing seller can initiate transaction confirmation'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.seller_id <> v_conv.seller_id
     OR NEW.buyer_id <> v_conv.buyer_id
     OR NEW.listing_id <> v_conv.listing_id THEN
    RAISE EXCEPTION 'Transaction parties and listing must match the conversation'
      USING ERRCODE = '42501';
  END IF;

  IF private.is_blocked_between(v_conv.seller_id, v_conv.buyer_id) THEN
    RAISE EXCEPTION 'Cannot create a transaction between blocked users'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, owner_id, status, listing_mode
  INTO v_listing
  FROM public.listings
  WHERE id = v_conv.listing_id;

  IF NOT FOUND OR v_listing.owner_id <> v_uid THEN
    RAISE EXCEPTION 'Listing not found or not owned by seller'
      USING ERRCODE = '42501';
  END IF;

  IF v_listing.status NOT IN ('active', 'reserved') THEN
    RAISE EXCEPTION 'Listing is not available for a new transaction'
      USING ERRCODE = '42501';
  END IF;

  -- Enforce server-derived values
  NEW.seller_id := v_conv.seller_id;
  NEW.buyer_id := v_conv.buyer_id;
  NEW.listing_id := v_conv.listing_id;
  NEW.transaction_type := v_listing.listing_mode;
  NEW.seller_confirmed_at := now();
  NEW.created_at := now();
  NEW.updated_at := now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_enforce_insert ON public.transactions;
CREATE TRIGGER trg_transactions_enforce_insert
  BEFORE INSERT ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_transaction_insert_rules();

CREATE OR REPLACE FUNCTION public.enforce_transaction_update_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update a transaction'
      USING ERRCODE = '42501';
  END IF;

  -- Core identity & context fields are strictly immutable
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.listing_id IS DISTINCT FROM OLD.listing_id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.seller_id IS DISTINCT FROM OLD.seller_id
     OR NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
     OR NEW.transaction_type IS DISTINCT FROM OLD.transaction_type
     OR NEW.seller_confirmed_at IS DISTINCT FROM OLD.seller_confirmed_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Transaction participants and context cannot be modified'
      USING ERRCODE = '42501';
  END IF;

  -- Completed or cancelled transactions are immutable
  IF OLD.status <> 'pending_buyer_confirmation' THEN
    RAISE EXCEPTION 'Finalized transactions cannot be modified'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'completed' THEN
    -- ONLY the buyer can confirm completion
    IF v_uid <> OLD.buyer_id THEN
      RAISE EXCEPTION 'Only the buyer can confirm transaction completion'
        USING ERRCODE = '42501';
    END IF;

    IF private.is_blocked_between(OLD.seller_id, OLD.buyer_id) THEN
      RAISE EXCEPTION 'Cannot complete a transaction between blocked users'
        USING ERRCODE = '42501';
    END IF;

    NEW.buyer_confirmed_at := now();
    NEW.completed_at := now();
    NEW.cancelled_by := NULL;
    NEW.cancelled_at := NULL;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancelled' THEN
    IF v_uid <> OLD.seller_id AND v_uid <> OLD.buyer_id THEN
      RAISE EXCEPTION 'Only transaction participants can cancel'
        USING ERRCODE = '42501';
    END IF;

    NEW.cancelled_by := v_uid;
    NEW.cancelled_at := now();
    NEW.buyer_confirmed_at := NULL;
    NEW.completed_at := NULL;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid transaction status transition'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_enforce_update ON public.transactions;
CREATE TRIGGER trg_transactions_enforce_update
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_transaction_update_rules();

-- Private internal trigger to sync listing availability when transaction state changes
CREATE OR REPLACE FUNCTION private.sync_listing_status_from_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'pending_buyer_confirmation' THEN
    UPDATE public.listings
    SET status = 'reserved', updated_at = now()
    WHERE id = NEW.listing_id
      AND status = 'active';
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'pending_buyer_confirmation' THEN
    IF NEW.status = 'completed' THEN
      UPDATE public.listings
      SET status = CASE WHEN NEW.transaction_type = 'sale' THEN 'sold' ELSE 'completed' END,
          updated_at = now()
      WHERE id = NEW.listing_id
        AND status IN ('active', 'reserved');
    ELSIF NEW.status = 'cancelled' THEN
      UPDATE public.listings
      SET status = 'active', updated_at = now()
      WHERE id = NEW.listing_id
        AND status = 'reserved';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_listing_status_from_transaction() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_transactions_sync_listing_status ON public.transactions;
CREATE TRIGGER trg_transactions_sync_listing_status
  AFTER INSERT OR UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION private.sync_listing_status_from_transaction();

-- 5. Triggers for public.seller_ratings
CREATE OR REPLACE FUNCTION public.enforce_seller_rating_insert_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tx record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a rating'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.rater_id <> v_uid THEN
    RAISE EXCEPTION 'Cannot submit a rating on behalf of another user'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, listing_id, seller_id, buyer_id, status
  INTO v_tx
  FROM public.transactions
  WHERE id = NEW.transaction_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verified transaction not found'
      USING ERRCODE = '42501';
  END IF;

  IF v_tx.status <> 'completed' THEN
    RAISE EXCEPTION 'Ratings are only allowed for completed transactions'
      USING ERRCODE = '42501';
  END IF;

  IF v_tx.buyer_id <> v_uid THEN
    RAISE EXCEPTION 'Only the verified buyer of this transaction can rate the seller'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.seller_id <> v_tx.seller_id OR NEW.listing_id <> v_tx.listing_id THEN
    RAISE EXCEPTION 'Rating seller and listing must match the verified transaction'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.comment IS NOT NULL THEN
    NEW.comment := NULLIF(btrim(NEW.comment), '');
  END IF;

  NEW.created_at := now();
  NEW.updated_at := now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_seller_ratings_enforce_insert ON public.seller_ratings;
CREATE TRIGGER trg_seller_ratings_enforce_insert
  BEFORE INSERT ON public.seller_ratings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_seller_rating_insert_rules();

CREATE OR REPLACE FUNCTION public.enforce_seller_rating_update_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR v_uid <> OLD.rater_id THEN
    RAISE EXCEPTION 'Only the author can edit their rating'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.transaction_id IS DISTINCT FROM OLD.transaction_id
     OR NEW.listing_id IS DISTINCT FROM OLD.listing_id
     OR NEW.seller_id IS DISTINCT FROM OLD.seller_id
     OR NEW.rater_id IS DISTINCT FROM OLD.rater_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Rating context and ownership cannot be modified'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.comment IS NOT NULL THEN
    NEW.comment := NULLIF(btrim(NEW.comment), '');
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_seller_ratings_enforce_update ON public.seller_ratings;
CREATE TRIGGER trg_seller_ratings_enforce_update
  BEFORE UPDATE ON public.seller_ratings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_seller_rating_update_rules();

-- 6. Enable RLS & Least-Privilege Grants
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_ratings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.transactions TO authenticated;

REVOKE ALL ON TABLE public.seller_ratings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.seller_ratings TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.seller_ratings TO authenticated;

GRANT SELECT ON public.seller_rating_summaries TO anon, authenticated;

-- RLS Policies: public.transactions
DROP POLICY IF EXISTS transactions_select_participants ON public.transactions;
CREATE POLICY transactions_select_participants
  ON public.transactions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = seller_id OR auth.uid() = buyer_id);

DROP POLICY IF EXISTS transactions_insert_seller ON public.transactions;
CREATE POLICY transactions_insert_seller
  ON public.transactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = seller_id
    AND status = 'pending_buyer_confirmation'
  );

DROP POLICY IF EXISTS transactions_update_participants ON public.transactions;
CREATE POLICY transactions_update_participants
  ON public.transactions
  FOR UPDATE
  TO authenticated
  USING (
    (auth.uid() = seller_id OR auth.uid() = buyer_id)
    AND status = 'pending_buyer_confirmation'
  )
  WITH CHECK (
    (auth.uid() = seller_id OR auth.uid() = buyer_id)
    AND status IN ('completed', 'cancelled')
  );

-- RLS Policies: public.seller_ratings
DROP POLICY IF EXISTS seller_ratings_select_public ON public.seller_ratings;
CREATE POLICY seller_ratings_select_public
  ON public.seller_ratings
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS seller_ratings_insert_buyer ON public.seller_ratings;
CREATE POLICY seller_ratings_insert_buyer
  ON public.seller_ratings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = rater_id
    AND rater_id <> seller_id
    AND EXISTS (
      SELECT 1
      FROM public.transactions t
      WHERE t.id = transaction_id
        AND t.status = 'completed'
        AND t.buyer_id = auth.uid()
        AND t.seller_id = seller_id
        AND t.listing_id = listing_id
    )
  );

DROP POLICY IF EXISTS seller_ratings_update_own ON public.seller_ratings;
CREATE POLICY seller_ratings_update_own
  ON public.seller_ratings
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = rater_id)
  WITH CHECK (auth.uid() = rater_id AND rater_id <> seller_id);
