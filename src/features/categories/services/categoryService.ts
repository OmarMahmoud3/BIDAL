import { supabase } from '@/services';

import type { CategoryRow, CategoryServiceResult } from '../types';

/**
 * Fetches all active categories (top-level and subcategories) live from Supabase.
 * - RLS (`categories_select_active`) guarantees only `is_active = true` rows are returned.
 * - Never substitutes hardcoded category data for database records.
 */
export async function fetchActiveCategories(): Promise<
  CategoryServiceResult<CategoryRow[]>
> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name_ar', { ascending: true });

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل التصنيفات حاليًا. تحقق من الاتصال وحاول مجددًا.',
    };
  }

  return {
    ok: true,
    data: data ?? [],
  };
}
