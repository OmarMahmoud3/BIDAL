-- BIDAL Task 2 — Migration 5: Refine public.profiles for Egyptian School Students (Extensible for University)
-- Preserves any existing profile data before dropping legacy university-specific columns.
-- Does NOT modify public.rls_auto_enable() or ensure_rls.

ALTER TABLE public.profiles
  ADD COLUMN education_stage text
    CHECK (education_stage IS NULL OR education_stage IN ('primary', 'preparatory', 'secondary', 'university', 'other')),
  ADD COLUMN grade_level text
    CHECK (grade_level IS NULL OR char_length(trim(grade_level)) BETWEEN 1 AND 60),
  ADD COLUMN school_name text
    CHECK (school_name IS NULL OR char_length(trim(school_name)) <= 120);

-- Preserve any existing data if present
UPDATE public.profiles
SET
  education_stage = CASE
    WHEN university IS NOT NULL AND trim(university) <> '' THEN 'university'
    ELSE education_stage
  END,
  school_name = COALESCE(school_name, NULLIF(trim(university), '')),
  grade_level = COALESCE(grade_level, academic_year::text)
WHERE university IS NOT NULL OR academic_year IS NOT NULL;

-- Drop legacy university-first columns
ALTER TABLE public.profiles
  DROP COLUMN university,
  DROP COLUMN faculty,
  DROP COLUMN academic_year;
