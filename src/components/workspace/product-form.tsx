'use client';
// Adding or editing a product's buying details (the owner's request, 2026-12-10). Grey examples
// instead of filled-in words; how it comes is a tap guessed from the name plus what one holds;
// the category is picked from a list. The supplier code and link wait under "More details".
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Product } from '@/lib/pantry';
import SupplierField from './supplier-field';
import {
  ORDER_UNITS,
  categoryChoices,
  guessOrderUnit,
  packHint,
  readyProduct,
} from './product-form-model';
import './home-stock.css';
import './product-panel.css';

const NEW = '__new__';

export default function ProductForm({
  initial,
  adding,
  submitLabel,
  supplierNames,
  categories,
  busy,
  error,
  onSubmit,
}: {
  initial: Product;
  adding: boolean;
  submitLabel: string;
  supplierNames: string[];
  /** Categories the café's products already use. */
  categories: string[];
  busy: boolean;
  error: string;
  onSubmit: (product: Product) => void;
}) {
  const [product, setProduct] = useState(initial);
  // A new product's unit follows its name until someone taps one; an existing one keeps its own.
  const [unitChosen, setUnitChosen] = useState(!adding);
  const [typingUnit, setTypingUnit] = useState(
    !!initial.unit && !ORDER_UNITS.includes(initial.unit),
  );
  const choices = categoryChoices(categories);
  const [typingCategory, setTypingCategory] = useState(
    !!initial.category && !choices.includes(initial.category),
  );
  const [price, setPrice] = useState(
    initial.priceKnown === false || (adding && !initial.price) ? '' : String(initial.price / 100),
  );
  const [problem, setProblem] = useState('');
  // A change clears the last "Enter…" message; the next save checks again.
  const set = (change: Partial<Product>) => {
    setProblem('');
    setProduct((p) => ({ ...p, ...change }));
  };

  function rename(name: string) {
    const guess = unitChosen ? null : guessOrderUnit(name);
    set(guess ? { name, unit: guess } : { name });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const ready = readyProduct(product, price);
    if ('missing' in ready) {
      setProblem(ready.missing);
      return;
    }
    setProblem('');
    onSubmit(ready.product);
  }

  const unit = product.unit.trim();
  return (
    <form onSubmit={submit} className="product-form" noValidate>
      <label>
        Product name
        <Input
          required
          maxLength={150}
          value={product.name}
          placeholder="e.g. Vanilla syrup"
          onChange={(e) => rename(e.target.value)}
          autoFocus={adding}
        />
      </label>
      <SupplierField
        value={product.supplier}
        names={supplierNames}
        onChange={(supplier) => set({ supplier })}
      />
      <fieldset className="product-form-comes">
        <legend>How does it come?</legend>
        <div className="filter-chips" role="group" aria-label="Order unit">
          {ORDER_UNITS.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={!typingUnit && unit === choice}
              onClick={() => {
                setUnitChosen(true);
                setTypingUnit(false);
                set({ unit: choice });
              }}
            >
              {choice}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={typingUnit}
            onClick={() => {
              setUnitChosen(true);
              setTypingUnit(true);
              set({ unit: '' });
            }}
          >
            Other
          </button>
        </div>
        {typingUnit && (
          <label>
            What do you call it?
            <Input
              maxLength={30}
              value={product.unit}
              placeholder="e.g. tub"
              onChange={(e) => set({ unit: e.target.value })}
              autoFocus
            />
          </label>
        )}
        <label>
          {unit ? `One ${unit} holds` : 'One holds'}
          <Input
            maxLength={100}
            value={product.pack}
            placeholder={packHint(unit)}
            onChange={(e) => set({ pack: e.target.value })}
          />
        </label>
      </fieldset>
      <div className="supplier-field">
        <label>
          Category
          <select
            value={
              typingCategory ? NEW : choices.includes(product.category) ? product.category : ''
            }
            onChange={(e) => {
              const value = e.target.value;
              setTypingCategory(value === NEW);
              set({ category: value === NEW ? '' : value });
            }}
          >
            <option value="">Choose a category</option>
            {choices.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value={NEW}>A new category…</option>
          </select>
        </label>
        {typingCategory && (
          <label>
            New category’s name
            <Input
              maxLength={60}
              value={product.category}
              onChange={(e) => set({ category: e.target.value })}
              autoFocus
            />
          </label>
        )}
      </div>
      <label>
        {unit ? `Price per ${unit} (optional)` : 'Price (optional)'}
        <Input
          inputMode="decimal"
          autoComplete="off"
          value={price}
          placeholder="e.g. 12.50"
          onChange={(e) => {
            setProblem('');
            setPrice(e.target.value);
          }}
        />
      </label>
      <details className="product-form-more" open={!adding && !!(initial.sku || initial.url)}>
        <summary>More details (optional)</summary>
        <label>
          Supplier’s product code
          <Input
            maxLength={100}
            value={product.sku}
            placeholder="e.g. SKU 10432"
            onChange={(e) => set({ sku: e.target.value })}
          />
        </label>
        <label>
          Product link
          <Input
            type="url"
            maxLength={1000}
            value={product.url}
            placeholder="https://"
            onChange={(e) => set({ url: e.target.value })}
          />
        </label>
      </details>
      {(problem || error) && (
        <p role="alert" className="error">
          {problem || error}
        </p>
      )}
      <Button disabled={busy} type="submit">
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </form>
  );
}
