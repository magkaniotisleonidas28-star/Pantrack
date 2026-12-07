'use client';
// The staff screen, made for a café tablet first (decision 0013, step S4c): big tiles for
// Record waste, We ran out, Count a delivery, Recipes and Stock, usable with one hand. When
// staff names are on, tasks start with "Who's this?" (or Skip); the name goes with that
// task's entries only. Staff are never sent prices (S4a), so none can show here.
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Moon,
  Package,
  PackageX,
  Search,
  Sun,
  Trash2,
  Truck,
  UserRound,
} from 'lucide-react';
import MenuWasteRecorder from './menu-waste-recorder';
import StaffDeliveries from './delivery-count';
import { RunOutButton } from './run-out';
import { useWorkspaceTheme } from './workspace-theme';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { endStaffTask, startStaffTask } from '@/lib/staff-task';
import './staff-home.css';

type Product = { id: string; name: string; pack: string };
type StockRecord = { productId: string; onHand: number; settings: { unit: string } };
type Recipe = {
  id: string;
  name: string;
  ingredients: { productId: string; quantity: number; unit: string }[];
};
type Data = { products: Product[]; records: StockRecord[]; recipes: Recipe[] };
type Names = { enabled: boolean; names: { id: string; name: string }[] };
type View = 'home' | 'recipes' | 'stock' | 'deliveries';
type Task = 'waste' | 'run-out' | 'deliveries';

/** "Who's this?": big name buttons and Skip. Nothing is remembered for the next person. */
function WhoIsThis({
  names,
  open,
  onPick,
  onCancel,
}: {
  names: Names['names'];
  open: boolean;
  onPick: (tapped: string) => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="who-dialog">
        <DialogTitle>Who’s this?</DialogTitle>
        <DialogDescription>Tap your name so your manager knows who recorded it.</DialogDescription>
        <div className="who-names">
          {names.map((n) => (
            <button type="button" key={n.id} onClick={() => onPick(n.id)}>
              {n.name}
            </button>
          ))}
        </div>
        <Button type="button" variant="ghost" className="who-skip" onClick={() => onPick('skip')}>
          Skip
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function Tile({
  icon,
  label,
  hint,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="staff-tile" disabled={disabled} onClick={onClick}>
      <span className="staff-tile-icon" aria-hidden="true">
        {icon}
      </span>
      <strong>{label}</strong>
      <span className="staff-tile-hint">{hint}</span>
    </button>
  );
}

export default function EmployeeWorkspace({
  companyId,
  companyName,
  email,
  onDirtyChange,
  deviceControl,
}: {
  companyId: string;
  companyName?: string;
  email: string;
  onDirtyChange: (dirty: boolean) => void;
  deviceControl?: ReactNode;
}) {
  const { theme, toggleTheme } = useWorkspaceTheme();
  const [view, setView] = useState<View>('home'),
    [refresh, setRefresh] = useState(0),
    [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(''),
    [names, setNames] = useState<Names>({ enabled: false, names: [] }),
    [wasteEnabled, setWasteEnabled] = useState(false),
    [deliveriesEnabled, setDeliveriesEnabled] = useState(false),
    [wasteLaunch, setWasteLaunch] = useState(0),
    [runOutLaunch, setRunOutLaunch] = useState(0),
    [runOutOpen, setRunOutOpen] = useState(false),
    [asking, setAsking] = useState<Task | null>(null),
    [search, setSearch] = useState('');
  // Stock, recipes and the name list; deliveries only while the cart preview serves them.
  useEffect(() => {
    let live = true;
    const get = async <T,>(path: string) => {
      const response = await fetch(path, { cache: 'no-store' });
      const body = (await response.json()) as T & { error?: string };
      if (!response.ok) throw new Error(body.error || 'Couldn’t load. Try again.');
      return body;
    };
    const id = encodeURIComponent(companyId);
    Promise.all([
      get<{ products: Product[] }>('/api/workspace?companyId=' + id),
      get<{ records: StockRecord[] }>('/api/inventory?companyId=' + id),
      get<{ recipes: Recipe[] }>('/api/sales?companyId=' + id),
      get<Names>('/api/staff-names?companyId=' + id),
    ])
      .then(([workspace, inventory, sales, staff]) => {
        if (!live) return;
        setData({
          products: workspace.products,
          records: inventory.records ?? [],
          recipes: sales.recipes ?? [],
        });
        setNames({ enabled: staff.enabled, names: staff.names });
        setError('');
      })
      .catch((e: Error) => {
        if (live) setError(e.message);
      });
    fetch('/api/po-cart-deliveries?' + new URLSearchParams({ companyId, view: 'staff' }), {
      cache: 'no-store',
    }).then(
      (response) => {
        if (live) setDeliveriesEnabled(response.ok);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [companyId, refresh]);

  const askNames = names.enabled && names.names.length > 0;
  function begin(task: Task, tapped: string | null) {
    startStaffTask(tapped);
    setAsking(null);
    if (task === 'waste') setWasteLaunch((n) => n + 1);
    else if (task === 'run-out') {
      setRunOutLaunch((n) => n + 1);
      setRunOutOpen(true);
    } else setView('deliveries');
  }
  function start(task: Task) {
    endStaffTask();
    if (askNames) setAsking(task);
    else begin(task, null);
  }
  function go(next: View) {
    // Leaving a task ends it, so the next person is asked again.
    endStaffTask();
    setSearch('');
    setView(next);
  }
  const product = (id: string) => data?.products.find((p) => p.id === id);
  const match = (text: string) => text.toLowerCase().includes(search.trim().toLowerCase());

  return (
    // "employee-workspace" carries Pantrack's light and dark colours (globals.css); without it
    // the screen took the device's own dark colours.
    <main className="employee-workspace staff-home" data-workspace-theme={theme}>
      <header className="staff-home-top">
        <div className="staff-home-cafe">
          <strong>{companyName ?? 'Your café'}</strong>
        </div>
        <div className="staff-home-actions">
          {deviceControl}
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </Button>
        </div>
      </header>

      {error && (
        <p className="error" role="alert">
          {error}{' '}
          <button type="button" className="staff-retry" onClick={() => setRefresh((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}

      {view === 'home' && (
        <section aria-labelledby="staff-home-title">
          <h1 id="staff-home-title">What do you need to do?</h1>
          <div className="staff-tiles">
            <Tile
              icon={<Trash2 size={28} />}
              label="Record waste"
              hint="Something thrown away, spoiled or dropped"
              disabled={!wasteEnabled}
              onClick={() => start('waste')}
            />
            <Tile
              icon={<PackageX size={28} />}
              label="We ran out"
              hint="Tell a manager something is gone"
              disabled={!data}
              onClick={() => start('run-out')}
            />
            {deliveriesEnabled && (
              <Tile
                icon={<Truck size={28} />}
                label="Count a delivery"
                hint="Check what arrived"
                onClick={() => start('deliveries')}
              />
            )}
            <Tile
              icon={<BookOpen size={28} />}
              label="Recipes"
              hint="How each drink and item is made"
              onClick={() => go('recipes')}
            />
            <Tile
              icon={<Package size={28} />}
              label="Stock"
              hint="What we have on the shelf"
              onClick={() => go('stock')}
            />
          </div>
          {askNames && (
            <p className="staff-names-note">
              <UserRound size={16} aria-hidden="true" /> You’ll be asked for your name as each task
              starts.
            </p>
          )}
        </section>
      )}

      {view !== 'home' && (
        <div className="staff-view-top">
          <Button type="button" variant="outline" className="staff-back" onClick={() => go('home')}>
            <ArrowLeft size={18} aria-hidden="true" />
            Home
          </Button>
          {(view === 'recipes' || view === 'stock') && (
            <label className="staff-search">
              <Search size={18} aria-hidden="true" />
              <Input
                aria-label={view === 'recipes' ? 'Search recipes' : 'Search stock'}
                placeholder={view === 'recipes' ? 'Search recipes…' : 'Search stock…'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )}
        </div>
      )}

      {view === 'recipes' && (
        <section aria-labelledby="staff-recipes-title">
          <h1 id="staff-recipes-title">Recipes</h1>
          {!data ? (
            <p role="status">Loading…</p>
          ) : (
            <div className="staff-cards">
              {data.recipes
                .filter((r) => match(r.name))
                .map((recipe) => (
                  <article className="staff-card" key={recipe.id}>
                    <h2>{recipe.name}</h2>
                    <ul>
                      {recipe.ingredients.map((i) => (
                        <li key={i.productId}>
                          <span>{product(i.productId)?.name ?? 'An ingredient'}</span>
                          <strong>
                            {i.quantity.toLocaleString()} {i.unit}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              {!data.recipes.some((r) => match(r.name)) && (
                <p className="staff-empty">
                  {data.recipes.length ? 'No recipe matches.' : 'No recipes yet.'}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {view === 'stock' && (
        <section aria-labelledby="staff-stock-title">
          <h1 id="staff-stock-title">Stock</h1>
          {!data ? (
            <p role="status">Loading…</p>
          ) : (
            <ul className="staff-stock">
              {data.products
                .filter((p) => match(p.name))
                .map((p) => {
                  const record = data.records.find((r) => r.productId === p.id);
                  return (
                    <li key={p.id}>
                      <div>
                        <strong>{p.name}</strong>
                        <span>{p.pack}</span>
                      </div>
                      <span className="staff-stock-amount">
                        {record
                          ? `${record.onHand.toLocaleString()} ${record.settings.unit}`
                          : 'Not counted yet'}
                      </span>
                    </li>
                  );
                })}
              {!data.products.some((p) => match(p.name)) && (
                <li className="staff-empty">No product matches.</li>
              )}
            </ul>
          )}
        </section>
      )}

      {view === 'deliveries' && (
        <section aria-label="Count a delivery">
          <StaffDeliveries companyId={companyId} />
        </section>
      )}

      <MenuWasteRecorder
        companyId={companyId}
        email={email}
        role="employee"
        page={false}
        launchCount={wasteLaunch}
        refreshKey={refresh}
        onEnabledChange={setWasteEnabled}
        onDirtyChange={onDirtyChange}
        onSaved={() => setRefresh((n) => n + 1)}
        onClosed={endStaffTask}
      />
      {runOutLaunch > 0 && (
        <RunOutButton
          key={runOutLaunch}
          companyId={companyId}
          products={data?.products ?? []}
          hideButton
          open={runOutOpen}
          onOpenChange={(open) => {
            setRunOutOpen(open);
            if (!open) endStaffTask();
          }}
        />
      )}
      <WhoIsThis
        names={names.names}
        open={asking !== null}
        onPick={(tapped) => asking && begin(asking, tapped)}
        onCancel={() => setAsking(null)}
      />

      <footer className="staff-home-footer">
        <span>{email.split('@')[0]}</span>
        <a href="/auth/signout">Sign out</a>
      </footer>
    </main>
  );
}
