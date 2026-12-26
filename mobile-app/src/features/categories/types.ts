import type { Tables } from '@/types';

export type CategoryRow = Tables<'categories'>;

export interface CategoryNode extends CategoryRow {
  children: CategoryNode[];
}

export interface CategoryServiceResult<T = undefined> {
  ok: boolean;
  data?: T;
  errorMessage?: string;
}
