// Selling prices for cost and profit per menu item (costs step C3). A recipe linked to a Clover
// item sells at that item's set price, as last seen when the menu was loaded; otherwise at a
// price a manager typed. Clover prices asked at the till ("variable") don't count as set.

export type MenuPrice = {
  recipeId: string;
  cents: number;
  source: 'clover' | 'typed';
  /** When Clover's price was last seen, or when the typed price was saved. */
  at: string;
};

export class MenuPriceError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export async function readMenuPrices(db: D1Database, companyId: string): Promise<MenuPrice[]> {
  const [clover, typed] = await Promise.all([
    db
      .prepare(
        `SELECT m.recipe_id,p.price_cents,p.seen_at FROM clover_item_mappings m
        JOIN clover_connections c ON c.company_id=m.company_id AND c.environment=m.environment AND c.merchant_id=m.merchant_id
        JOIN clover_item_prices p ON p.company_id=m.company_id AND p.environment=m.environment AND p.merchant_id=m.merchant_id AND p.item_id=m.item_id
        WHERE m.company_id=? AND p.price_type='FIXED' AND p.price_cents>0
        ORDER BY m.recipe_id,m.item_id`,
      )
      .bind(companyId)
      .all<{ recipe_id: string; price_cents: number; seen_at: string }>(),
    db
      .prepare(
        'SELECT recipe_id,price_cents,updated_at FROM menu_item_prices WHERE company_id=? ORDER BY recipe_id',
      )
      .bind(companyId)
      .all<{ recipe_id: string; price_cents: number; updated_at: string }>(),
  ]);
  const prices = new Map<string, MenuPrice>();
  for (const row of typed.results)
    prices.set(row.recipe_id, {
      recipeId: row.recipe_id,
      cents: row.price_cents,
      source: 'typed',
      at: row.updated_at,
    });
  // Clover is the price the café charges, so it wins; the first linked item counts once.
  const seen = new Set<string>();
  for (const row of clover.results) {
    if (seen.has(row.recipe_id)) continue;
    seen.add(row.recipe_id);
    prices.set(row.recipe_id, {
      recipeId: row.recipe_id,
      cents: row.price_cents,
      source: 'clover',
      at: row.seen_at,
    });
  }
  return [...prices.values()];
}

/** Saves a typed price for a recipe; null clears it. The recipe must exist in this café. */
export async function setTypedPrice(
  db: D1Database,
  input: { companyId: string; recipeId: string; cents: number | null; actor: string },
) {
  const recipe = await db
    .prepare('SELECT 1 AS found FROM recipe_versions WHERE company_id=? AND recipe_id=? LIMIT 1')
    .bind(input.companyId, input.recipeId)
    .first();
  if (!recipe) throw new MenuPriceError('That menu item wasn’t found.');
  if (input.cents === null) {
    await db
      .prepare('DELETE FROM menu_item_prices WHERE company_id=? AND recipe_id=?')
      .bind(input.companyId, input.recipeId)
      .run();
    return { cleared: true };
  }
  if (!Number.isSafeInteger(input.cents) || input.cents <= 0 || input.cents > 100000000)
    throw new MenuPriceError('Enter a price above $0.');
  await db
    .prepare(
      `INSERT INTO menu_item_prices(company_id,recipe_id,price_cents,updated_at,updated_by) VALUES (?,?,?,?,?)
      ON CONFLICT(company_id,recipe_id) DO UPDATE SET price_cents=excluded.price_cents,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
    )
    .bind(input.companyId, input.recipeId, input.cents, new Date().toISOString(), input.actor)
    .run();
  return { cents: input.cents };
}
