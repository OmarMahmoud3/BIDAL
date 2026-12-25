export { CategoryCard } from './components/CategoryCard';
export type { CategoryCardProps } from './components/CategoryCard';
export { CategoryListSection } from './components/CategoryListSection';
export type { CategoryListSectionProps } from './components/CategoryListSection';
export { useCategories } from './hooks/useCategories';
export { fetchActiveCategories } from './services/categoryService';
export type {
  CategoryNode,
  CategoryRow,
  CategoryServiceResult,
} from './types';
export {
  buildCategoryTree,
  resolveCategoryIconName,
} from './utils/categoryTree';
export type { FontAwesomeIconName } from './utils/categoryTree';
