'use client';
// The staff screen, made for a café tablet first (decision 0013, step S4c): big tiles for
// Record waste, We ran out, Count a delivery, Recipes and Stock, usable with one hand. A task
// opens in the space under the tiles; when staff names are on it starts there with "Who's
// this?" (or Skip), and the name goes with that task's entries only. Staff are never sent prices (S4a), so none can show here.
// Stock has a Count button on each product (S5a): "Who's this?" is asked once, for counting
// until leaving the Stock page. Above the tiles, "Use first / Throw out" lists dated deliveries
// that are due (R3d, decision 0016); Throw out opens like the other tasks. The Invoices tile opens
// the café's supplier invoices with a big Add invoice button (R4b, decision 0017).
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Moon,
  Package,
  PackageX,
  Search,
  Sun,
  Trash2,
  Truck,
  UserRound,
  X,
} from 'lucide-react';
import MenuWasteRecorder from './menu-waste-recorder';
import StaffDeliveries from './delivery-count';
import StaffStockCount from './staff-stock-count';
import { RunOutButton } from './run-out';
import { ExpiryWasteForm } from './expiry-waste-form';
import { StaffExpiryList, useExpiryReminders } from './staff-expiry';
import SupplierInvoices, { useInvoicesReady } from './supplier-invoices';
import { useWorkspaceTheme } from './workspace-theme';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ManagedInventoryRecord } from '@/lib/inventory-management-contract';
import { endStaffTask, startStaffTask } from '@/lib/staff-task';
import { reminderLine, type ExpiryReminder } from '@/lib/expiry-reminders';
import { staffRecipeAmount, staffStockAmount } from '@/lib/staff-amounts';
import { DEFAULT_MEASUREMENT_SYSTEM, type MeasurementSystem } from '@/lib/unit-preferences';
import './staff-home.css';

type Product = { id: string; name: string; pack: string };
type StockRecord = { productId: string; onHand: number; settings: { unit: string } };
type Recipe = {
  id: string;
  name: string;
  ingredients: { productId: string; quantity: number; unit: string }[];
};
type Data = {
  products: Product[];
  records: StockRecord[];
  exact: ManagedInventoryRecord[];
  recipes: Recipe[];
  /** The café's everyday units (US or metric). */
  system: MeasurementSystem;
};
type Names = { enabled: boolean; names: { id: string; name: string }[] };
type View = 'home' | 'recipes' | 'stock' | 'invoices';
type Task = 'waste' | 'run-out' | 'deliveries' | 'throw-out';
const TASK_TITLE: Record<Task, string> = {
  waste: 'Record waste',
  'run-out': 'What ran out?',
  deliveries: 'Count a delivery',
  'throw-out': 'Throw out',
};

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
    [task, setTask] = useState<Task | null>(null),
    [asking, setAsking] = useState(false),
    [search, setSearch] = useState(''),
    // Counting on the Stock page: the product being counted, and whether a name was given.
    [counting, setCounting] = useState<string | null>(null),
    [countNamed, setCountNamed] = useState(false),
    [countSaved, setCountSaved] = useState(''),
    // Throwing out an expired delivery: which one, and what was last recorded.
    [throwing, setThrowing] = useState<string | null>(null),
    [thrown, setThrown] = useState('');
  const taskArea = useRef<HTMLElement>(null);
  const expiry = useExpiryReminders(companyId, refresh);
  const invoicesReady = useInvoicesReady(companyId);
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
      get<{
        records: StockRecord[];
        exact: { records: ManagedInventoryRecord[]; measurementSystem?: MeasurementSystem } | null;
      }>('/api/inventory?companyId=' + id),
      get<{ recipes: Recipe[] }>('/api/sales?companyId=' + id),
      get<Names>('/api/staff-names?companyId=' + id),
    ])
      .then(([workspace, inventory, sales, staff]) => {
        if (!live) return;
        setData({
          products: workspace.products,
          records: inventory.records ?? [],
          exact: inventory.exact?.records ?? [],
          recipes: sales.recipes ?? [],
          system: inventory.exact?.measurementSystem ?? DEFAULT_MEASUREMENT_SYSTEM,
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
  function begin(tapped: string | null) {
    startStaffTask(tapped);
    setAsking(false);
    setRunOutLaunch((n) => n + 1);
    setWasteLaunch((n) => n + 1);
  }
  function start(next: Task) {
    endStaffTask();
    setThrown('');
    setTask(next);
    if (askNames) setAsking(true);
    else begin(null);
    // The task opens in the space under the tiles; bring it into view.
    requestAnimationFrame(() =>
      taskArea.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
    );
  }
  function closeTask() {
    // Ending a task forgets the name, so the next person is asked again.
    endStaffTask();
    setTask(null);
    setAsking(false);
    setThrowing(null);
  }
  function throwOut(reminder: ExpiryReminder) {
    start('throw-out');
    setThrowing(reminder.eventId);
  }
  function go(next: View) {
    closeTask();
    setSearch('');
    setCounting(null);
    setCountNamed(false);
    setCountSaved('');
    setView(next);
  }
  function startCount(productId: string) {
    setCountSaved('');
    setCounting(productId);
    if (!askNames && !countNamed) {
      startStaffTask(null);
      setCountNamed(true);
    }
  }
  function nameCount(tapped: string) {
    // Kept for every count until leaving the Stock page.
    startStaffTask(tapped);
    setCountNamed(true);
  }
  const product = (id: string) => data?.products.find((p) => p.id === id);
  const productName = (id: string) => product(id)?.name ?? 'A product';
  // The delivery being thrown out, as last loaded (its stock version moves on after a refresh).
  const throwingNow = expiry?.reminders.find((r) => r.eventId === throwing) ?? null;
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
          {thrown && (
            <p className="staff-expiry-saved" role="status">
              {thrown}
            </p>
          )}
          {expiry && expiry.reminders.length > 0 && (
            <StaffExpiryList view={expiry} productName={productName} onThrowOut={throwOut} />
          )}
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
            {invoicesReady && (
              <Tile
                icon={<FileText size={28} />}
                label="Invoices"
                hint="Add a delivery’s invoice, or look one up"
                onClick={() => go('invoices')}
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

      {view === 'invoices' && (
        <section aria-labelledby="staff-invoices-title">
          <h1 id="staff-invoices-title">Invoices</h1>
          <SupplierInvoices companyId={companyId} role="employee" tablet />
        </section>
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
                      {recipe.ingredients.map((i) => {
                        // Pumps first, when the product has a pump size (the owner's choice).
                        const amount = staffRecipeAmount(
                          i,
                          data.exact.find((r) => r.productId === i.productId),
                          data.system,
                        );
                        return (
                          <li key={i.productId}>
                            <span>{product(i.productId)?.name ?? 'An ingredient'}</span>
                            <span className="staff-recipe-amount">
                              <strong>{amount.main}</strong>
                              {amount.also && <small>{amount.also}</small>}
                            </span>
                          </li>
                        );
                      })}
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
          {countSaved && (
            <p className="staff-count-saved" role="status">
              {countSaved}
            </p>
          )}
          {!data ? (
            <p role="status">Loading…</p>
          ) : (
            <ul className="staff-stock">
              {data.products
                .filter((p) => match(p.name))
                .map((p) => {
                  const record = data.records.find((r) => r.productId === p.id),
                    exact = data.exact.find((r) => r.productId === p.id),
                    amount = exact ? staffStockAmount(exact, data.system) : null;
                  return (
                    <li key={p.id} className={counting === p.id ? 'staff-stock-open' : undefined}>
                      <div className="staff-stock-row">
                        <div>
                          <strong>{p.name}</strong>
                          <span>{p.pack}</span>
                        </div>
                        <span className="staff-stock-amount">
                          {amount ? (
                            <>
                              {amount.main}
                              {amount.also && <small>{amount.also}</small>}
                            </>
                          ) : record ? (
                            `${record.onHand.toLocaleString()} ${record.settings.unit}`
                          ) : (
                            'Not counted yet'
                          )}
                        </span>
                        {exact && counting !== p.id && (
                          <Button
                            type="button"
                            variant="outline"
                            className="staff-count-button"
                            aria-label={'Count ' + p.name}
                            onClick={() => startCount(p.id)}
                          >
                            Count
                          </Button>
                        )}
                      </div>
                      {exact && counting === p.id && !countNamed && (
                        <div className="staff-who staff-count">
                          <h3>Who’s this?</h3>
                          <p>Tap your name once. It goes with every count until you leave Stock.</p>
                          <div className="who-names">
                            {names.names.map((n) => (
                              <button type="button" key={n.id} onClick={() => nameCount(n.id)}>
                                {n.name}
                              </button>
                            ))}
                          </div>
                          <div className="staff-count-actions">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => setCounting(null)}
                            >
                              Cancel
                            </Button>
                            <Button type="button" variant="ghost" onClick={() => nameCount('skip')}>
                              Skip
                            </Button>
                          </div>
                        </div>
                      )}
                      {exact && counting === p.id && countNamed && (
                        <StaffStockCount
                          companyId={companyId}
                          name={p.name}
                          record={exact}
                          system={data.system}
                          onCancel={() => setCounting(null)}
                          onStale={() => setRefresh((n) => n + 1)}
                          onSaved={(message) => {
                            setCounting(null);
                            setCountSaved(message);
                            setRefresh((n) => n + 1);
                          }}
                        />
                      )}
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

      {/* The task in progress, in the space under the tiles. The waste recorder stays in place
          so it can say whether waste is on. */}
      <section
        ref={taskArea}
        className={task && view === 'home' ? 'staff-task' : 'staff-task-idle'}
        aria-label={task ? TASK_TITLE[task] : undefined}
      >
        {task && view === 'home' && (
          <header className="staff-task-head">
            <h2>{asking ? 'Who’s this?' : TASK_TITLE[task]}</h2>
            <Button
              type="button"
              variant="outline"
              className="staff-task-close"
              onClick={closeTask}
            >
              <X size={18} aria-hidden="true" />
              Close
            </Button>
          </header>
        )}
        {task && view === 'home' && asking && (
          <div className="staff-who">
            <p>Tap your name so your manager knows who recorded it.</p>
            <div className="who-names">
              {names.names.map((n) => (
                <button type="button" key={n.id} onClick={() => begin(n.id)}>
                  {n.name}
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="ghost"
              className="who-skip"
              onClick={() => begin('skip')}
            >
              Skip
            </Button>
          </div>
        )}
        {task === 'run-out' && view === 'home' && !asking && (
          <RunOutButton
            key={runOutLaunch}
            companyId={companyId}
            products={data?.products ?? []}
            hideButton
            embedded
            open
            onOpenChange={(open) => !open && closeTask()}
          />
        )}
        {task === 'deliveries' && view === 'home' && !asking && (
          <StaffDeliveries companyId={companyId} />
        )}
        {task === 'throw-out' &&
          view === 'home' &&
          !asking &&
          (throwingNow && expiry ? (
            <div className="staff-throw-out">
              <p>
                <strong>{productName(throwingNow.productId)}</strong> ·{' '}
                {reminderLine(throwingNow, expiry.today)}
              </p>
              <ExpiryWasteForm
                key={throwingNow.eventId}
                companyId={companyId}
                reminder={throwingNow}
                name={productName(throwingNow.productId)}
                calibration={expiry.calibration}
                large
                onSaved={() => {
                  setThrown(`${productName(throwingNow.productId)} recorded as waste.`);
                  closeTask();
                  setRefresh((n) => n + 1);
                }}
                onCancel={closeTask}
                onRefresh={() => setRefresh((n) => n + 1)}
              />
            </div>
          ) : (
            <p className="staff-empty">Already done. Nothing left to throw out.</p>
          ))}
        <MenuWasteRecorder
          key={'waste-' + wasteLaunch}
          companyId={companyId}
          email={email}
          role="employee"
          page={false}
          embedded={task === 'waste' && view === 'home' && !asking}
          refreshKey={refresh}
          onEnabledChange={setWasteEnabled}
          onDirtyChange={onDirtyChange}
          onSaved={() => setRefresh((n) => n + 1)}
        />
      </section>

      <footer className="staff-home-footer">
        <span>{email.split('@')[0]}</span>
        <a href="/auth/signout">Sign out</a>
      </footer>
    </main>
  );
}
