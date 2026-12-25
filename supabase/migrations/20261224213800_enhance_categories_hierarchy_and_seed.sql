-- BIDAL Task 5 — Migration 7: Categories Hierarchy (parent_id), Media/Icons, and Egyptian School Categories
-- Preserves existing rows (marks superseded generic slugs inactive instead of deleting).
-- Does NOT modify public.rls_auto_enable() or ensure_rls.

ALTER TABLE public.categories
  ADD COLUMN parent_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN icon_name text CHECK (icon_name IS NULL OR char_length(trim(icon_name)) <= 60),
  ADD COLUMN image_url text CHECK (image_url IS NULL OR char_length(image_url) <= 500),
  ADD COLUMN description_ar text CHECK (description_ar IS NULL OR char_length(description_ar) <= 200),
  ADD CONSTRAINT categories_no_self_parent_check CHECK (parent_id IS NULL OR parent_id <> id);

CREATE INDEX idx_categories_parent_id ON public.categories (parent_id);
CREATE INDEX idx_categories_active_sort ON public.categories (is_active, parent_id, sort_order);

-- Deactivate earlier generic university-oriented seed slugs (preserved safely for FK integrity)
UPDATE public.categories
SET is_active = false
WHERE slug IN (
  'university-textbooks',
  'scientific-references',
  'lecture-notes',
  'engineering-tools',
  'calculators-devices',
  'medical-lab-tools',
  'high-school-books',
  'other-study-items'
);

-- Seed the 9 initial Egyptian school-student top-level categories (idempotent)
INSERT INTO public.categories (slug, name_ar, name_en, icon_name, description_ar, sort_order, is_active)
VALUES
  ('school-textbooks', 'الكتب المدرسية', 'School Textbooks', 'book', 'كتب الوزارة والمدارس لمختلف المراحل', 1, true),
  ('external-books', 'الكتب الخارجية', 'External Study Books', 'leanpub', 'الامتحان، المعاصر، الأضواء، وسلاح التلميذ وغيرها', 2, true),
  ('study-notes', 'الملازم', 'Study Notes & Handouts', 'file-text-o', 'ملازم ومذكرات وملخصات المراجعة النهائية', 3, true),
  ('stationery', 'الأدوات المكتبية', 'Stationery & Supplies', 'pencil', 'كشاكيل، أقلام، ملفات، وأدوات تنظيم الدراسة', 4, true),
  ('calculators', 'الآلات الحاسبة', 'Calculators', 'calculator', 'آلات حاسبة علمية للثانوي والإعدادي', 5, true),
  ('drawing-engineering-tools', 'أدوات الرسم والهندسة', 'Drawing & Geometry Tools', 'compass', 'برجل، مساطر، منقلة، وأدوات الرسم الهندسي والفني', 6, true),
  ('science-tools', 'الأدوات العلمية', 'Science & Lab Tools', 'flask', 'أدوات التجارب والمعمل والنماذج التعليمية', 7, true),
  ('school-bags', 'الحقائب', 'School Bags & Backpacks', 'briefcase', 'حقائب مدرسية وشنط ظهر ومقالم', 8, true),
  ('other-educational-tools', 'الأدوات التعليمية الأخرى', 'Other Educational Tools', 'graduation-cap', 'أي أدوات أو وسائل تعليمية مساعدة أخرى', 9, true)
ON CONFLICT (slug) DO UPDATE SET
  name_ar = EXCLUDED.name_ar,
  name_en = EXCLUDED.name_en,
  icon_name = EXCLUDED.icon_name,
  description_ar = EXCLUDED.description_ar,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active;

-- Seed initial subcategories using parent_id (demonstrates live hierarchy support)
INSERT INTO public.categories (slug, name_ar, name_en, parent_id, icon_name, sort_order, is_active)
SELECT v.slug, v.name_ar, v.name_en, p.id, v.icon_name, v.sort_order, true
FROM (
  VALUES
    ('external-books-secondary', 'كتب خارجية - ثانوي', 'External Books - Secondary', 'external-books', 'book', 1),
    ('external-books-preparatory', 'كتب خارجية - إعدادي', 'External Books - Preparatory', 'external-books', 'book', 2),
    ('external-books-primary', 'كتب خارجية - ابتدائي', 'External Books - Primary', 'external-books', 'book', 3),
    ('study-notes-final-revision', 'ملازم المراجعة النهائية', 'Final Revision Notes', 'study-notes', 'file-text-o', 1),
    ('study-notes-exercises', 'ملازم أسئلة وتدريبات', 'Practice & Exercise Sheets', 'study-notes', 'file-text-o', 2)
) AS v(slug, name_ar, name_en, parent_slug, icon_name, sort_order)
JOIN public.categories p ON p.slug = v.parent_slug
ON CONFLICT (slug) DO UPDATE SET
  name_ar = EXCLUDED.name_ar,
  name_en = EXCLUDED.name_en,
  parent_id = EXCLUDED.parent_id,
  icon_name = EXCLUDED.icon_name,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active;
