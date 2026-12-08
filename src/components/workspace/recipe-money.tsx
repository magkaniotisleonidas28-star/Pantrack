'use client';
// Cost and profit per menu item on the Recipes page (costs step C3), for managers and the
// owner: a short line under each item's name, and a block inside it with each ingredient's cost
// and the selling price, from Clover when the item is linked, otherwise typed.
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { MenuPrice } from '@/lib/d1-menu-prices';
import type { Product } from '@/lib/pantry';
import { centsText, marginPercent, type RecipeCost } from '@/lib/recipe-cost';
import './recipe-money.css';

/** The café's selling prices, reloaded after one is typed. */
export function useMenuPrices(companyId: string, enabled: boolean) {
  const [prices, setPrices] = useState<MenuPrice[]>([]),
    [reload, setReload] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch('/api/inventory/menu-prices?companyId=' + encodeURIComponent(companyId), {
      cache: 'no-store',
    })
      .then(async (response) =>
        response.ok ? ((await response.json()) as { prices: MenuPrice[] }) : null,
      )
      .then(
        (body) => {
          if (live && body) setPrices(body.prices);
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [companyId, enabled, reload]);
  return { prices, reload: () => setReload((n) => n + 1) };
}

/** "Costs $0.62 · sells $4.50 · 86% margin", under the item's name. */
export function RecipeMoneyLine({ cost, price }: { cost: RecipeCost; price?: MenuPrice }) {
  const margin = price ? marginPercent(cost.cents, price.cents) : null;
  return (
    <small className="recipe-money-line">
      Costs {centsText(cost.cents)}
      {cost.missing > 0 ? '+' : ''}
      {price ? ` · sells ${centsText(price.cents)}` : ' · no selling price yet'}
      {margin !== null && cost.missing === 0 ? ` · ${margin}% margin` : ''}
    </small>
  );
}

export function RecipeMoneyBlock({
  companyId,
  recipeId,
  cost,
  price,
  ingredientName,
  onSaved,
}: {
  companyId: string;
  recipeId: string;
  cost: RecipeCost;
  price?: MenuPrice;
  ingredientName: (productId: string) => string;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false),
    [value, setValue] = useState(
      price && price.source === 'typed' ? String(price.cents / 100) : '',
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function save(cents: number | null) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/inventory/menu-prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', companyId, recipeId, cents }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || 'Couldn’t save. Try again.');
      setEditing(false);
      onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const dollars = Number(value.trim().replace(/^\$/, ''));
    if (!/^\$?\d+(\.\d{1,2})?$/.test(value.trim()) || !(dollars > 0)) {
      setError('Enter a price such as 4.50.');
      return;
    }
    void save(Math.round(dollars * 100));
  }
  const margin = price ? marginPercent(cost.cents, price.cents) : null;
  return (
    <section className="recipe-money" aria-label="Cost and price">
      <h3>Cost and price</h3>
      <dl className="task-review-lines">
        {cost.lines.map((line) => (
          <div key={line.productId}>
            <dt>{ingredientName(line.productId)}</dt>
            <dd>{line.cents === null ? 'No cost yet' : centsText(line.cents)}</dd>
          </div>
        ))}
        <div className="recipe-money-total">
          <dt>Ingredients for one</dt>
          <dd>
            {centsText(cost.cents)}
            {cost.missing > 0 && ` + ${cost.missing} without a cost`}
          </dd>
        </div>
        <div>
          <dt>Sells for</dt>
          <dd>
            {price ? (
              <>
                {centsText(price.cents)}{' '}
                <small>{price.source === 'clover' ? 'from Clover' : 'typed'}</small>
              </>
            ) : (
              'Not set'
            )}
          </dd>
        </div>
        {margin !== null && (
          <div className="recipe-money-total">
            <dt>Margin</dt>
            <dd>
              {centsText(price!.cents - cost.cents)} · {margin}%
              {cost.missing > 0 && <small> (before ingredients without a cost)</small>}
            </dd>
          </div>
        )}
      </dl>
      {price?.source !== 'clover' &&
        (editing ? (
          <form className="recipe-money-form" onSubmit={submit}>
            <label>
              Selling price
              <Input
                inputMode="decimal"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="4.50"
                autoFocus
              />
            </label>
            <Button size="sm" type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save price'}
            </Button>
            {price && (
              <Button
                size="sm"
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => void save(null)}
              >
                Remove price
              </Button>
            )}
            <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            {price ? 'Change price' : 'Add a selling price'}
          </Button>
        ))}
      {price?.source === 'clover' && (
        <p className="recipe-money-note">
          Updated each time the Clover menu is loaded in Setup &amp; register.
        </p>
      )}
      <p className="recipe-money-note">Options such as other milks aren’t counted here.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
