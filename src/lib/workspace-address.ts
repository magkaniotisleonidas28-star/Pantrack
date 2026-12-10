/**
 * Each workspace page has its own address, so refreshing keeps your place, the back button works
 * and a page can be bookmarked. The first section of a page has the page's own address.
 */

export type WorkspacePlace = Readonly<{ page: string; section?: string }>;

type PageAddress = Readonly<{ path: string; sections?: Readonly<Record<string, string>> }>;

const PAGES: Readonly<Record<string, PageAddress>> = {
  home: { path: '/' },
  order: { path: '/orders/new' },
  inventory: {
    path: '/inventory',
    sections: {
      stock: '',
      recipes: 'recipes',
      plan: 'purchasing-plan',
      usage: 'usage',
      activity: 'activity',
    },
  },
  sales: { path: '/sales', sections: { record: '', history: 'history', insights: 'insights' } },
  waste: { path: '/waste', sections: { record: '', setup: 'item-setup', review: 'review' } },
  catalog: { path: '/products' },
  history: { path: '/orders' },
  invoices: { path: '/invoices' },
  purchasing: { path: '/purchase-orders' },
  'weekly-drafts': { path: '/weekly-drafts' },
  suppliers: {
    path: '/suppliers',
    sections: {
      vendors: '',
      rules: 'automation-rules',
      activity: 'suggested-orders',
      schedule: 'schedule',
    },
  },
  'spending-limits': { path: '/spending-limits' },
  payments: { path: '/payment-methods' },
  setup: { path: '/setup' },
  devices: { path: '/devices' },
  'staff-names': { path: '/staff-names' },
  'stock-summary': { path: '/stock-summary' },
};

export function workspacePath({ page, section }: WorkspacePlace): string {
  const address = PAGES[page];
  if (!address) return '/';
  const part = (section && address.sections?.[section]) || '';
  return part ? `${address.path}/${part}` : address.path;
}

const PLACES: ReadonlyMap<string, WorkspacePlace> = new Map(
  Object.entries(PAGES).flatMap(([page, { sections }]): Array<[string, WorkspacePlace]> =>
    sections
      ? Object.keys(sections).map((section) => [
          workspacePath({ page, section }),
          { page, section },
        ])
      : [[workspacePath({ page }), { page }]],
  ),
);

/** The page at an address, or null when there is none. */
export function workspacePlace(pathname: string): WorkspacePlace | null {
  const path = pathname.replace(/([^/])\/$/, '$1');
  return PLACES.get(path) ?? null;
}

/** Where to open: returning from Clover or Stripe opens the page that shows the result. */
export function openingPlace(pathname: string, search: string): WorkspacePlace {
  const params = new URLSearchParams(search);
  if (params.has('clover')) return { page: 'setup' };
  if (params.has('payment_setup')) return { page: 'payments' };
  return workspacePlace(pathname) ?? { page: 'home' };
}

/** The address of another page. Only the chosen café is carried along. */
export function workspaceHref(place: WorkspacePlace, search: string): string {
  const company = new URLSearchParams(search).get('company');
  const path = workspacePath(place);
  return company ? `${path}?${new URLSearchParams({ company })}` : path;
}

/** After signing in, go back to the workspace page that asked for it. */
export function signInReturn(pathname: string, search: string): string {
  const place = workspacePlace(pathname);
  return place ? workspacePath(place) + search : '/';
}

declare global {
  interface Window {
    /** Set while the workspace is open. Returns whether it has changed the page itself. */
    pantrackBack?: () => boolean;
  }
}

/**
 * Runs in the page head, before vinext starts. On back and forward vinext fetches the page again
 * and starts it over, which would lose unfinished entries. Listeners on the window run in the
 * order they were added, so this one has to be added first.
 */
export const EARLY_BACK_SCRIPT =
  "addEventListener('popstate',function(e){if(window.pantrackBack&&window.pantrackBack())e.stopImmediatePropagation()})";
