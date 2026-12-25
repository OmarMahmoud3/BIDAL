-- BIDAL Task 10 — Migration 10: Enable Supabase Realtime for Chat & Server-Side Message Rate Limiting
-- Note: Supabase Realtime postgres_changes enforces PostgreSQL RLS on public.messages and public.conversations.
-- Does NOT modify public.rls_auto_enable() or ensure_rls.

-- 1. Enable Realtime publication on messages and conversations (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'conversations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
  END IF;
END;
$$;

-- 2. Server-side message rate limiting (max 15 messages per 30 seconds per sender per conversation)
CREATE OR REPLACE FUNCTION public.enforce_message_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_recent_count integer;
BEGIN
  SELECT count(*) INTO v_recent_count
  FROM public.messages
  WHERE conversation_id = NEW.conversation_id
    AND sender_id = NEW.sender_id
    AND created_at >= (pg_catalog.now() - interval '30 seconds');

  IF v_recent_count >= 15 THEN
    RAISE EXCEPTION 'Message rate limit exceeded. Please wait before sending more messages.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_rate_limit ON public.messages;
CREATE TRIGGER trg_messages_rate_limit
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_message_rate_limit();
