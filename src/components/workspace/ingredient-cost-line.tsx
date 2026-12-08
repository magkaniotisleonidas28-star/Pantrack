'use client';
// A product's cost per unit in its panel (costs step C1). When the pack can't be read, one
// question fixes it: how much does one case (or bag) hold? Managers and the owner only.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { UnitDimension } from '@/lib/inventory-consumption-contract';
import { CURATED_UNIT_IDS, curatedUnit, type CuratedUnitId } from '@/lib/inventory-quantities';
import { costText, everydayCost, ingredientCost, orderUnitContents } from '@/lib/ingredient-cost';
import type { Product } from '@/lib/pantry';

const NAMES: Partial<Record<CuratedUnitId, string>> = {
  each: 'items',
  g: 'g',
  kg: 'kg',
  oz_mass: 'oz',
  lb: 'lb',
  mL: 'mL',
  L: 'L',
  fl_oz_us: 'fl oz',
  quart_us: 'quarts',
  gallon_us: 'gallons',
};

export default function IngredientCostLine({
  product,
  dimension,
  system = 'us',
  canManage,
  onSave,
}: {
  product: Product;
  system?: 'us' | 'metric';
  /** How the product is stocked, once set up. */
  dimension?: UnitDimension;
  canManage: boolean;
  onSave?: (product: Product) => Promise<void>;
}) {
  const [asking, setAsking] = useState(false),
    [amount, setAmount] = useState(''),
    [unitId, setUnitId] = useState<CuratedUnitId>(
      dimension === 'mass' ? 'lb' : dimension === 'volume' ? 'gallon_us' : 'each',
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const cost = ingredientCost(product, dimension);
  const units = CURATED_UNIT_IDS.filter(
    (id) => NAMES[id] && (!dimension || curatedUnit(id).dimension === dimension),
  );
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!onSave) return;
    if (!/^\d+(\.\d{1,6})?$/.test(amount.trim()) || !(Number(amount) > 0)) {
      setError('Enter a number, such as 4 or 2.5.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave({ ...product, contents: { amount: amount.trim(), unitId } });
      setAsking(false);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const unit = product.unit || 'order unit';
  if (product.priceKnown === false || !(product.price > 0))
    return <span className="cost-missing">Add a price to see its cost</span>;
  if (asking)
    return (
      <form className="cost-ask" onSubmit={save}>
        <label>
          How much is in one {unit}?
          <span>
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-label={`Amount in one ${unit}`}
              autoFocus
            />
            <select
              value={unitId}
              onChange={(e) => setUnitId(e.target.value as CuratedUnitId)}
              aria-label="Unit"
            >
              {units.map((id) => (
                <option key={id} value={id}>
                  {NAMES[id]}
                </option>
              ))}
            </select>
          </span>
        </label>
        <div className="product-panel-actions">
          <Button size="sm" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </div>
        {error && (
          <small className="error" role="alert">
            {error}
          </small>
        )}
      </form>
    );
  if (cost)
    return (
      <span className="cost-value">
        {costText(everydayCost(cost, system))}
        {canManage && onSave && product.contents && (
          <button type="button" className="cost-change" onClick={() => setAsking(true)}>
            Change
          </button>
        )}
      </span>
    );
  // A price, but the pack doesn't say what one order unit holds (or not in the way it's stocked).
  return (
    <span className="cost-missing">
      {orderUnitContents(product) && dimension
        ? 'The pack and the stock unit don’t match'
        : 'Pantrack can’t tell from the pack'}
      {canManage && onSave && (
        <button type="button" className="cost-change" onClick={() => setAsking(true)}>
          How much is in one {unit}?
        </button>
      )}
    </span>
  );
}
