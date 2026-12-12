import type {RecipeVersionView} from '@/lib/inventory-management-contract';

// One row per item: its active version, else its draft, else its newest
// version (the server lists versions newest first). An item whose row is
// archived is no longer in use, so it stays hidden until asked for.
export function recipeListItems(recipes: RecipeVersionView[], {search, showArchived}: {search: string; showArchived: boolean}) {
  const query = search.toLowerCase();
  const byName = (a: RecipeVersionView, b: RecipeVersionView) => a.name.localeCompare(b.name);
  const rows = [...new Set(recipes.map(r => r.recipeId))]
    .map(id => recipes.find(r => r.recipeId === id && r.status === 'active') ?? recipes.find(r => r.recipeId === id && r.status === 'draft') ?? recipes.find(r => r.recipeId === id)!)
    .filter(r => r.name.toLowerCase().includes(query));
  const inUse = rows.filter(r => r.status !== 'archived').sort(byName);
  const archived = rows.filter(r => r.status === 'archived').sort(byName);
  return {items: showArchived ? [...inUse, ...archived] : inUse, archivedCount: archived.length};
}
