-- BIDAL Task 2 — Migration 1: Core Database Schema, Constraints, Indexes, and Triggers
-- NOTE: Does NOT modify public.rls_auto_enable() or ensure_rls.

-- 1. Trigger helper functions (SECURITY INVOKER with fixed search_path)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.bump_conversation_last_message_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  UPDATE public.conversations
  SET last_message_at = NEW.created_at
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

-- 2. Profiles (1:1 with auth.users, non-PII public student profile)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 100),
  university text CHECK (university IS NULL OR char_length(trim(university)) <= 120),
  faculty text CHECK (faculty IS NULL OR char_length(trim(faculty)) <= 120),
  academic_year smallint CHECK (academic_year IS NULL OR academic_year BETWEEN 1 AND 7),
  governorate text CHECK (governorate IS NULL OR char_length(trim(governorate)) <= 80),
  city text CHECK (city IS NULL OR char_length(trim(city)) <= 80),
  avatar_url text CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 500),
  bio text CHECK (bio IS NULL OR char_length(bio) <= 400),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Categories (Lookup table for books & study tools)
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name_ar text NOT NULL CHECK (char_length(trim(name_ar)) BETWEEN 2 AND 80),
  name_en text NOT NULL CHECK (char_length(trim(name_en)) BETWEEN 2 AND 80),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed initial student categories (idempotent)
INSERT INTO public.categories (slug, name_ar, name_en, sort_order)
VALUES
  ('university-textbooks', 'كتب جامعية', 'University Textbooks', 1),
  ('scientific-references', 'مراجع علمية', 'Scientific References', 2),
  ('lecture-notes', 'مذكرات وملخصات', 'Lecture Notes & Summaries', 3),
  ('engineering-tools', 'أدوات هندسية ورسم', 'Engineering & Drawing Tools', 4),
  ('calculators-devices', 'آلات حاسبة وأجهزة دراسية', 'Calculators & Study Devices', 5),
  ('medical-lab-tools', 'أدوات طبية ومعملية', 'Medical & Lab Tools', 6),
  ('high-school-books', 'كتب ثانوية عامة', 'High School Books', 7),
  ('other-study-items', 'أدوات دراسية أخرى', 'Other Study Items', 8)
ON CONFLICT (slug) DO NOTHING;

-- 4. Listings (Exchange, Sale, Gift)
CREATE TABLE public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 120),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 10 AND 2000),
  listing_mode text NOT NULL CHECK (listing_mode IN ('exchange', 'sale', 'gift')),
  price_egp numeric(10, 2) CHECK (price_egp IS NULL OR price_egp >= 0),
  currency text NOT NULL DEFAULT 'EGP' CHECK (currency = 'EGP'),
  exchange_preferences text CHECK (exchange_preferences IS NULL OR char_length(exchange_preferences) <= 500),
  item_condition text NOT NULL CHECK (item_condition IN ('new', 'like_new', 'good', 'fair')),
  university text CHECK (university IS NULL OR char_length(trim(university)) <= 120),
  faculty text CHECK (faculty IS NULL OR char_length(trim(faculty)) <= 120),
  course_name text CHECK (course_name IS NULL OR char_length(trim(course_name)) <= 120),
  governorate text NOT NULL CHECK (char_length(trim(governorate)) BETWEEN 2 AND 80),
  city text CHECK (city IS NULL OR char_length(trim(city)) <= 80),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'reserved', 'completed', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT listings_price_mode_check CHECK (
    (listing_mode = 'sale' AND price_egp IS NOT NULL AND price_egp > 0)
    OR (listing_mode = 'gift' AND (price_egp IS NULL OR price_egp = 0))
    OR (listing_mode = 'exchange' AND (price_egp IS NULL OR price_egp >= 0))
  )
);

CREATE TRIGGER trg_listings_set_updated_at
  BEFORE UPDATE ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_listings_owner_id ON public.listings (owner_id);
CREATE INDEX idx_listings_category_id ON public.listings (category_id);
CREATE INDEX idx_listings_active_feed ON public.listings (created_at DESC) WHERE status = 'active';
CREATE INDEX idx_listings_mode_gov_active ON public.listings (listing_mode, governorate, created_at DESC) WHERE status = 'active';
CREATE INDEX idx_listings_category_active ON public.listings (category_id, created_at DESC) WHERE status = 'active';

-- 5. Listing Images
CREATE TABLE public.listing_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  storage_path text NOT NULL CHECK (char_length(trim(storage_path)) BETWEEN 3 AND 500),
  position smallint NOT NULL DEFAULT 0 CHECK (position >= 0 AND position < 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT listing_images_listing_position_unique UNIQUE (listing_id, position)
);

CREATE INDEX idx_listing_images_listing_id ON public.listing_images (listing_id);
CREATE INDEX idx_listing_images_owner_id ON public.listing_images (owner_id);

-- 6. Favorites
CREATE TABLE public.favorites (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE INDEX idx_favorites_listing_id ON public.favorites (listing_id);

-- 7. Conversations
CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversations_distinct_participants_check CHECK (buyer_id <> seller_id),
  CONSTRAINT conversations_listing_buyer_unique UNIQUE (listing_id, buyer_id)
);

CREATE TRIGGER trg_conversations_set_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_conversations_listing_id ON public.conversations (listing_id);
CREATE INDEX idx_conversations_buyer_id ON public.conversations (buyer_id);
CREATE INDEX idx_conversations_seller_id ON public.conversations (seller_id);
CREATE INDEX idx_conversations_last_message_at ON public.conversations (last_message_at DESC);

-- 8. Messages
CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_messages_bump_conversation
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.bump_conversation_last_message_at();

CREATE INDEX idx_messages_conversation_created ON public.messages (conversation_id, created_at DESC);
CREATE INDEX idx_messages_sender_id ON public.messages (sender_id);

-- 9. Reports (Safety & Moderation)
CREATE TABLE public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_listing_id uuid REFERENCES public.listings(id) ON DELETE SET NULL,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (reason IN ('spam', 'inappropriate', 'scam', 'wrong_category', 'already_sold', 'other')),
  details text CHECK (details IS NULL OR char_length(details) <= 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reports_target_required_check CHECK (
    target_listing_id IS NOT NULL OR target_user_id IS NOT NULL
  )
);

CREATE INDEX idx_reports_reporter_id ON public.reports (reporter_id);
CREATE INDEX idx_reports_target_listing_id ON public.reports (target_listing_id);
CREATE INDEX idx_reports_target_user_id ON public.reports (target_user_id);
