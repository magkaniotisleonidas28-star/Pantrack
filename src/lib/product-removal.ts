// Removing a product hides it; it is never erased. Stock history, waste,
// orders, supplier drafts and sales corrections keep pointing at the same
// product row (the database refuses to delete a referenced product anyway).
// A product a current recipe or option set still uses cannot be removed.

/** True for a product row's `data` column when the product was removed. */
export const PRODUCT_REMOVED_SQL = "json_extract(data,'$.removedAt') IS NOT NULL";

/** Same test as {@link PRODUCT_REMOVED_SQL} for a table aliased `p`. */
export const PRODUCT_P_ACTIVE_SQL = "json_extract(p.data,'$.removedAt') IS NULL";

// Every current use of product ?2 in company ?1, one row per recipe or set.
// Archived recipe and modifier versions are history and do not block.
const USES = `
  SELECT v.name || CASE WHEN v.status='draft' THEN ' (unsaved draft)' ELSE '' END AS name
    FROM recipe_version_ingredients i JOIN recipe_versions v
      ON v.company_id=i.company_id AND v.recipe_id=i.recipe_id AND v.id=i.version_id
    WHERE i.company_id=?1 AND i.product_id=?2 AND v.status IN ('active','draft')
  UNION
  SELECT COALESCE(
      (SELECT r.name FROM recipe_versions r WHERE r.company_id=d.company_id AND r.recipe_id=d.recipe_id
        ORDER BY r.status='active' DESC, r.version DESC LIMIT 1),
      d.recipe_id) AS name
    FROM recipe_modifier_deltas d JOIN recipe_modifier_versions m
      ON m.company_id=d.company_id AND m.recipe_id=d.recipe_id AND m.modifier_id=d.modifier_id AND m.id=d.version_id
    WHERE d.company_id=?1 AND d.product_id=?2 AND m.status IN ('active','draft')
      -- Archiving a recipe leaves its modifier versions as they were.
      AND EXISTS(SELECT 1 FROM recipe_versions r WHERE r.company_id=d.company_id
        AND r.recipe_id=d.recipe_id AND r.status IN ('active','draft'))
  UNION
  SELECT s.name || ' (option set)' AS name
    FROM recipe_option_sets s, json_each(s.choices_json) c, json_each(c.value,'$.changes') ch
    WHERE s.company_id=?1 AND s.archived_at IS NULL AND json_extract(ch.value,'$.productId')=?2
  UNION
  SELECT json_extract(r.data,'$.name') AS name
    FROM recipes r, json_each(r.data,'$.ingredients') i
    WHERE r.company_id=?1 AND json_extract(i.value,'$.productId')=?2`;

export type RemovalResult =
  { status: 'removed' } | { status: 'not_found' } | { status: 'in_use'; usedBy: string[] };

/** Names of the recipes and option sets that still use the product. */
export async function productUses(db: D1Database, companyId: string, productId: string) {
  const rows = await db
    .prepare(`SELECT DISTINCT name FROM (${USES}) WHERE name IS NOT NULL ORDER BY name LIMIT 20`)
    .bind(companyId, productId)
    .all<{ name: string }>();
  return rows.results.map((row) => row.name);
}

/** Statement that hides one product unless something still uses it. */
function removeStatement(
  db: D1Database,
  companyId: string,
  productId: string,
  actor: string,
  now: string,
) {
  return db
    .prepare(
      `UPDATE products SET data=json_set(data,'$.removedAt',?3,'$.removedBy',?4)
        WHERE owner=?1 AND id=?2 AND NOT (${PRODUCT_REMOVED_SQL}) AND NOT EXISTS(${USES})`,
    )
    .bind(companyId, productId, now, actor);
}

export async function removeProduct(
  db: D1Database,
  input: { companyId: string; productId: string; actor: string; now?: string },
): Promise<RemovalResult> {
  const now = input.now ?? new Date().toISOString();
  const run = await removeStatement(db, input.companyId, input.productId, input.actor, now).run();
  const row = await db
    .prepare('SELECT data FROM products WHERE owner=? AND id=?')
    .bind(input.companyId, input.productId)
    .first<{ data: string }>();
  if (!row) return { status: 'not_found' };
  if (run.meta.changes || JSON.parse(row.data).removedAt) return { status: 'removed' };
  return {
    status: 'in_use',
    usedBy: await productUses(db, input.companyId, input.productId),
  };
}

export async function restoreProduct(
  db: D1Database,
  input: { companyId: string; productId: string },
): Promise<'restored' | 'not_found'> {
  await db
    .prepare(
      "UPDATE products SET data=json_remove(data,'$.removedAt','$.removedBy') WHERE owner=? AND id=?",
    )
    .bind(input.companyId, input.productId)
    .run();
  const row = await db
    .prepare('SELECT 1 AS found FROM products WHERE owner=? AND id=?')
    .bind(input.companyId, input.productId)
    .first();
  return row ? 'restored' : 'not_found';
}

/** Hides every sample product nothing uses; reports the ones a recipe keeps. */
export async function removeSampleProducts(
  db: D1Database,
  input: { companyId: string; actor: string; now?: string },
) {
  const now = input.now ?? new Date().toISOString();
  const rows = await db
    .prepare(
      `SELECT id,json_extract(data,'$.name') AS name FROM products
        WHERE owner=? AND json_extract(data,'$.sample')=1 AND NOT (${PRODUCT_REMOVED_SQL}) ORDER BY id`,
    )
    .bind(input.companyId)
    .all<{ id: string; name: string }>();
  if (!rows.results.length) return { removed: 0, kept: [] as { name: string; usedBy: string[] }[] };
  const results = await db.batch(
    rows.results.map((row) => removeStatement(db, input.companyId, row.id, input.actor, now)),
  );
  const kept: { name: string; usedBy: string[] }[] = [];
  let removed = 0;
  for (const [index, result] of results.entries()) {
    if (result.meta.changes) removed++;
    else {
      const row = rows.results[index];
      kept.push({ name: row.name, usedBy: await productUses(db, input.companyId, row.id) });
    }
  }
  return { removed, kept };
}

/** Throws a readable message when any listed product was removed. */
export async function removedProductNames(db: D1Database, companyId: string, productIds: string[]) {
  if (!productIds.length) return [];
  const rows = await db
    .prepare(
      `SELECT json_extract(p.data,'$.name') AS name FROM products p, json_each(?) e
        WHERE p.owner=? AND p.id=e.value AND NOT (${PRODUCT_P_ACTIVE_SQL})`,
    )
    .bind(JSON.stringify([...new Set(productIds)]), companyId)
    .all<{ name: string }>();
  return rows.results.map((row) => row.name);
}

/** Recipe write guard: none of the JSON array of product ids bound next was removed. */
export const NO_REMOVED_PRODUCTS_GUARD = `NOT EXISTS(SELECT 1 FROM products p, json_each(?) e
  WHERE p.owner=? AND p.id=e.value AND NOT (${PRODUCT_P_ACTIVE_SQL}))`;
