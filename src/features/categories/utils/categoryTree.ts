import type FontAwesome from '@expo/vector-icons/FontAwesome';
import type { ComponentProps } from 'react';

import type { CategoryNode, CategoryRow } from '../types';

export type FontAwesomeIconName = ComponentProps<typeof FontAwesome>['name'];

const ALLOWED_CATEGORY_ICONS = new Set<string>([
  'book',
  'leanpub',
  'file-text-o',
  'file-text',
  'pencil',
  'pencil-square-o',
  'calculator',
  'compass',
  'flask',
  'briefcase',
  'graduation-cap',
  'laptop',
  'paint-brush',
  'globe',
  'music',
  'folder-open-o',
  'bookmark',
  'th-large',
  'cube',
  'tags',
]);

/**
 * Resolves a database-provided icon_name into a safe FontAwesome Free icon name.
 * Unknown or newly introduced future icon names gracefully fall back to 'th-large'
 * so new categories added in Supabase render safely without app code changes.
 */
export function resolveCategoryIconName(
  iconName: string | null | undefined
): FontAwesomeIconName {
  const normalized = (iconName ?? '').trim().toLowerCase();
  if (normalized && ALLOWED_CATEGORY_ICONS.has(normalized)) {
    return normalized as FontAwesomeIconName;
  }
  return 'th-large';
}

function compareCategories(a: CategoryRow, b: CategoryRow): number {
  if (a.sort_order !== b.sort_order) {
    return a.sort_order - b.sort_order;
  }
  return a.name_ar.localeCompare(b.name_ar, 'ar');
}

/**
 * Builds a parent -> children category tree from flat database rows.
 * - Defensively ignores any inactive rows (is_active !== true).
 * - Excludes orphaned subcategories whose parent is inactive or missing.
 * - Dynamically supports any future categories or subcategories from Supabase.
 */
export function buildCategoryTree(rows: CategoryRow[]): CategoryNode[] {
  const activeRows = rows.filter((row) => row.is_active);
  const nodeMap = new Map<string, CategoryNode>();

  for (const row of activeRows) {
    nodeMap.set(row.id, { ...row, children: [] });
  }

  const roots: CategoryNode[] = [];

  for (const node of nodeMap.values()) {
    if (!node.parent_id) {
      roots.push(node);
    } else {
      const parent = nodeMap.get(node.parent_id);
      if (parent && parent.id !== node.id) {
        parent.children.push(node);
      }
      // If parent is inactive or absent, subcategory is intentionally excluded
    }
  }

  roots.sort(compareCategories);
  for (const node of nodeMap.values()) {
    if (node.children.length > 0) {
      node.children.sort(compareCategories);
    }
  }

  return roots;
}
