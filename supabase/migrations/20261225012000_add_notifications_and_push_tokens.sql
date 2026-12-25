-- BIDAL Task 14: Notifications, Push Tokens, Preferences & Server-Side Triggers
-- Ensures clients cannot forge notification recipients or payloads, and never
-- leaks private chat message content into lock-screen notifications.

-- 1. Push Tokens (strictly owner-scoped)
CREATE TABLE IF NOT EXISTS public.push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  expo_push_token text NOT NULL
    CHECK (expo_push_token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$'),
  platform text NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  device_name text CHECK (device_name IS NULL OR char_length(device_name) <= 120),
  is_active boolean NOT NULL DEFAULT true,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_tokens_user_token_unique UNIQUE (user_id, expo_push_token)
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_user_active
  ON public.push_tokens (user_id)
  WHERE is_active = true;

-- 2. Notification Preferences (owner-managed opt-out / per-type toggles)
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  push_enabled boolean NOT NULL DEFAULT true,
  new_message_enabled boolean NOT NULL DEFAULT true,
  listing_updates_enabled boolean NOT NULL DEFAULT true,
  listing_status_enabled boolean NOT NULL DEFAULT true,
  admin_notices_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Notifications Log (server/trigger-created ONLY; recipient-read ONLY)
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (
    type IN ('new_message', 'listing_update', 'listing_status_change', 'admin_notice')
  ),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 240),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_entity_id uuid,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  push_status text NOT NULL DEFAULT 'pending'
    CHECK (push_status IN ('pending', 'sent', 'skipped', 'failed')),
  push_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
  ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_pending_source
  ON public.notifications (source_entity_id, push_status)
  WHERE push_status = 'pending';

-- 4. Client UPDATE guard on public.notifications (only is_read/read_at allowed)
CREATE OR REPLACE FUNCTION public.enforce_notification_update_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.body IS DISTINCT FROM OLD.body
       OR NEW.data IS DISTINCT FROM OLD.data
       OR NEW.source_entity_id IS DISTINCT FROM OLD.source_entity_id
       OR NEW.push_status IS DISTINCT FROM OLD.push_status
       OR NEW.push_error IS DISTINCT FROM OLD.push_error
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Only notification read status can be updated by clients'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.is_read = true AND OLD.read_at IS NULL THEN
      NEW.read_at := now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifications_enforce_update ON public.notifications;
CREATE TRIGGER trg_notifications_enforce_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_notification_update_rules();

-- 5. Server-side Notification Generators in private schema (ZERO client spoofing)

-- 5a. New Chat Message -> Privacy-safe lock-screen notification (NO private message body)
CREATE OR REPLACE FUNCTION private.notify_on_new_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_conv record;
  v_recipient uuid;
BEGIN
  SELECT id, listing_id, buyer_id, seller_id
  INTO v_conv
  FROM public.conversations
  WHERE id = NEW.conversation_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NEW.sender_id = v_conv.buyer_id THEN
    v_recipient := v_conv.seller_id;
  ELSIF NEW.sender_id = v_conv.seller_id THEN
    v_recipient := v_conv.buyer_id;
  ELSE
    RETURN NEW;
  END IF;

  IF v_recipient = NEW.sender_id OR private.is_blocked_between(NEW.sender_id, v_recipient) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (
    recipient_id,
    type,
    title,
    body,
    data,
    source_entity_id,
    push_status
  )
  VALUES (
    v_recipient,
    'new_message',
    'رسالة جديدة في بِدَال',
    'لديك رسالة جديدة في المحادثة. افتح التطبيق لقراءتها.',
    jsonb_build_object(
      'type', 'new_message',
      'conversationId', v_conv.id,
      'listingId', v_conv.listing_id
    ),
    NEW.id,
    'pending'
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.notify_on_new_message() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_messages_create_notification ON public.messages;
CREATE TRIGGER trg_messages_create_notification
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_on_new_message();

-- 5b. Important Listing / Transaction Update
CREATE OR REPLACE FUNCTION private.notify_on_transaction_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'pending_buyer_confirmation' THEN
    INSERT INTO public.notifications (
      recipient_id,
      type,
      title,
      body,
      data,
      source_entity_id,
      push_status
    )
    VALUES (
      NEW.buyer_id,
      'listing_update',
      'طلب تأكيد إتمام عملية',
      'بادر البائع بتأكيد إتمام العملية. افتح المحادثة للمراجعة.',
      jsonb_build_object(
        'type', 'listing_update',
        'conversationId', NEW.conversation_id,
        'listingId', NEW.listing_id
      ),
      NEW.id,
      'pending'
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'pending_buyer_confirmation' AND NEW.status = 'completed' THEN
    INSERT INTO public.notifications (
      recipient_id,
      type,
      title,
      body,
      data,
      source_entity_id,
      push_status
    )
    VALUES (
      NEW.seller_id,
      'listing_update',
      'تم تأكيد إتمام العملية',
      'أكد المشتري استلام المنتج وإتمام العملية بنجاح.',
      jsonb_build_object(
        'type', 'listing_update',
        'conversationId', NEW.conversation_id,
        'listingId', NEW.listing_id
      ),
      NEW.id,
      'pending'
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.notify_on_transaction_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_transactions_create_notification ON public.transactions;
CREATE TRIGGER trg_transactions_create_notification
  AFTER INSERT OR UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_on_transaction_event();

-- 5c. Listing Status Change
CREATE OR REPLACE FUNCTION private.notify_on_listing_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status_label text;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  v_status_label := CASE NEW.status
    WHEN 'active' THEN 'نشط ومتاح'
    WHEN 'paused' THEN 'متوقف مؤقتًا'
    WHEN 'reserved' THEN 'محجوز بانتظار التأكيد'
    WHEN 'sold' THEN 'تم البيع'
    WHEN 'completed' THEN 'مكتمل'
    WHEN 'rejected' THEN 'مرفوض من المراجعة'
    ELSE NULL
  END;

  IF v_status_label IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (
    recipient_id,
    type,
    title,
    body,
    data,
    source_entity_id,
    push_status
  )
  VALUES (
    NEW.owner_id,
    'listing_status_change',
    'تحديث حالة إعلانك',
    'تغيّرت حالة أحد إعلاناتك إلى: ' || v_status_label || '.',
    jsonb_build_object(
      'type', 'listing_status_change',
      'listingId', NEW.id,
      'status', NEW.status
    ),
    NEW.id,
    'pending'
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.notify_on_listing_status_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_listings_status_create_notification ON public.listings;
CREATE TRIGGER trg_listings_status_create_notification
  AFTER UPDATE OF status ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION private.notify_on_listing_status_change();

-- 6. Enable RLS & Least-Privilege Grants
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.push_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_tokens TO authenticated;

REVOKE ALL ON TABLE public.notification_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_preferences TO authenticated;

REVOKE ALL ON TABLE public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.notifications TO authenticated;

-- RLS: push_tokens (owner only)
DROP POLICY IF EXISTS push_tokens_select_own ON public.push_tokens;
CREATE POLICY push_tokens_select_own
  ON public.push_tokens
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS push_tokens_insert_own ON public.push_tokens;
CREATE POLICY push_tokens_insert_own
  ON public.push_tokens
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS push_tokens_update_own ON public.push_tokens;
CREATE POLICY push_tokens_update_own
  ON public.push_tokens
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS push_tokens_delete_own ON public.push_tokens;
CREATE POLICY push_tokens_delete_own
  ON public.push_tokens
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- RLS: notification_preferences (owner only)
DROP POLICY IF EXISTS notification_preferences_select_own ON public.notification_preferences;
CREATE POLICY notification_preferences_select_own
  ON public.notification_preferences
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS notification_preferences_insert_own ON public.notification_preferences;
CREATE POLICY notification_preferences_insert_own
  ON public.notification_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS notification_preferences_update_own ON public.notification_preferences;
CREATE POLICY notification_preferences_update_own
  ON public.notification_preferences
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- RLS: notifications (recipient read & mark-read only; NO client insert/delete)
DROP POLICY IF EXISTS notifications_select_recipient ON public.notifications;
CREATE POLICY notifications_select_recipient
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = recipient_id);

DROP POLICY IF EXISTS notifications_update_recipient_read ON public.notifications;
CREATE POLICY notifications_update_recipient_read
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = recipient_id)
  WITH CHECK (auth.uid() = recipient_id);
