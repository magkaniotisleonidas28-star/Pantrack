import { cloverPosAdapter } from '@/lib/clover-pos-adapter';
import { requireSupported, type PosCatalogPage } from '@/lib/pos-adapter';
import { UserFacingError } from '@/lib/user-facing-error';

/** Clover menu pages read for "Mark all others Not tracked": 10 pages of 100. */
export const MENU_PAGE_LIMIT = 10;

/**
 * Every item on the café's Clover menu, read by the server itself. Hidden and
 * deleted items are left out, as in the menu read. Any failed page, or a menu
 * longer than 1,000 items, throws, so nothing is marked from a partial menu.
 */
export async function readCloverMenuItems(companyId: string) {
  const items: { id: string; name: string }[] = [];
  let offset: number | null = 0;
  for (let page = 0; offset !== null; page++) {
    if (page === MENU_PAGE_LIMIT)
      throw new UserFacingError('Your Clover menu has more than 1,000 items.');
    const result: PosCatalogPage = requireSupported(
      await cloverPosAdapter.catalog(companyId, 'items', offset),
    );
    for (const item of result.items) items.push({ id: item.id, name: item.name });
    offset = result.nextOffset;
  }
  return items;
}
