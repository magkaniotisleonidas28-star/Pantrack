'use client';

import { useState } from 'react';
import { Plus, Search, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { money, type Product } from '@/lib/pantry';

type Confirming = { kind: 'product'; product: Product } | { kind: 'samples'; count: number };

export default function ProductCatalog({
  products,
  removedProducts = [],
  canRemove = false,
  onAdd,
  onEdit,
  onRemove,
  onRestore,
  onRemoveSamples,
  onWasteSetup,
}: {
  products: Product[];
  removedProducts?: Product[];
  canRemove?: boolean;
  onAdd: () => void;
  onEdit: (product: Product) => void;
  /** Rejects with a readable message, for example when a recipe still uses it. */
  onRemove?: (product: Product) => Promise<void>;
  onRestore?: (product: Product) => Promise<void>;
  onRemoveSamples?: () => Promise<void>;
  onWasteSetup?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);
  const shown = products.filter((product) =>
    [product.name, product.supplier, product.sku, product.category]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const samples = products.filter((product) => product.sample).length;
  const removable = canRemove && !!onRemove;
  const plural = confirming?.kind === 'samples';

  async function confirm() {
    if (!confirming || busy) return;
    setBusy('confirm');
    setError('');
    try {
      if (confirming.kind === 'product') await onRemove?.(confirming.product);
      else await onRemoveSamples?.();
      setConfirming(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function restore(product: Product) {
    if (busy) return;
    setBusy('restore:' + product.id);
    setError('');
    try {
      await onRestore?.(product);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="product-catalog">
      <div className="page-heading">
        <div>
          <h1>Product catalog</h1>
        </div>
        <div className="inventory-actions">
          {onWasteSetup && (
            <Button variant="outline" onClick={onWasteSetup}>
              Café-item waste setup
            </Button>
          )}
          <Button onClick={onAdd}>
            <Plus size={17} />
            Add product
          </Button>
        </div>
      </div>
      {removable && onRemoveSamples && samples > 0 && (
        <div className="catalog-samples-note">
          <div>
            <strong>
              {samples} sample product{samples === 1 ? '' : 's'}
            </strong>
            <span>Examples to try Pantrack with. Remove them once you’ve added your own.</span>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              setError('');
              setConfirming({ kind: 'samples', count: samples });
            }}
          >
            Remove sample products
          </Button>
        </div>
      )}
      <div className="catalog-list-tools">
        <label className="catalog-search">
          <Search size={18} aria-hidden="true" />
          <Input
            aria-label="Search catalog by product, supplier, SKU, or category"
            placeholder="Search products, suppliers, or SKUs…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <p>
          {shown.length} of {products.length} products
        </p>
      </div>
      {error && !confirming && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ul className="catalog-products">
        {shown.map((product) => (
          <li className="catalog-product-row" key={product.id}>
            <div className="catalog-product-name">
              <h2>{product.name}</h2>
              <small>
                SKU {product.sku || 'not entered'} · {product.category}
              </small>
            </div>
            <dl className="catalog-product-facts">
              <div>
                <dt>Supplier</dt>
                <dd>{product.supplier || 'Supplier not linked'}</dd>
              </div>
              <div>
                <dt>Packaging</dt>
                <dd>
                  {product.pack} / {product.unit}
                </dd>
              </div>
              <div>
                <dt>Estimated price</dt>
                <dd>
                  {product.priceKnown === false ? 'Price unknown' : money(product.price)}
                  <small>
                    per {product.unit} · {product.sample ? 'Sample' : 'Unverified price'}
                  </small>
                </dd>
              </div>
            </dl>
            <div className="catalog-product-actions">
              <Button
                variant="ghost"
                aria-label={'Edit ' + product.name}
                onClick={() => onEdit(product)}
              >
                Edit
              </Button>
              {removable && (
                <Button
                  variant="ghost"
                  aria-label={'Remove ' + product.name}
                  onClick={() => {
                    setError('');
                    setConfirming({ kind: 'product', product });
                  }}
                >
                  Remove
                </Button>
              )}
              {product.url && (
                <a
                  href={product.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={'Open supplier product for ' + product.name}
                >
                  Supplier page
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!shown.length && (
        <div className="catalog-list-empty">
          <h2>{search ? 'No matching products' : 'Your catalog starts here'}</h2>
          <p>
            {search
              ? 'Try another name, supplier, or SKU.'
              : 'Add a product with its supplier SKU and purchase packaging.'}
          </p>
          {search && (
            <Button variant="ghost" onClick={() => setSearch('')}>
              Clear search
            </Button>
          )}
        </div>
      )}
      {canRemove && removedProducts.length > 0 && (
        <section className="catalog-removed" aria-labelledby="catalog-removed-title">
          <div className="catalog-removed-heading">
            <h2 id="catalog-removed-title">Removed products ({removedProducts.length})</h2>
            <Button
              variant="ghost"
              aria-expanded={showRemoved}
              aria-controls="catalog-removed-list"
              onClick={() => setShowRemoved((value) => !value)}
            >
              {showRemoved ? 'Hide' : 'Show'}
            </Button>
          </div>
          <p>
            Hidden from ordering, stock, waste, and supplier lists. Past records still show them.
          </p>
          {showRemoved && (
            <ul id="catalog-removed-list">
              {removedProducts.map((product) => (
                <li key={product.id}>
                  <div>
                    <strong>{product.name}</strong>
                    <small>
                      {product.sample ? 'Sample · ' : ''}
                      {product.supplier || 'Supplier not linked'}
                      {product.removedAt
                        ? ' · removed ' + new Date(product.removedAt).toLocaleDateString()
                        : ''}
                    </small>
                  </div>
                  {onRestore && (
                    <Button
                      variant="outline"
                      aria-label={'Restore ' + product.name}
                      disabled={!!busy}
                      onClick={() => restore(product)}
                    >
                      {busy === 'restore:' + product.id ? 'Restoring…' : 'Restore'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <AlertDialog
        open={!!confirming}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setConfirming(null);
            setError('');
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>
            {confirming?.kind === 'samples'
              ? `Remove ${confirming.count} sample product${confirming.count === 1 ? '' : 's'}?`
              : `Remove ${confirming?.kind === 'product' ? confirming.product.name : ''}?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {plural ? 'They' : 'It'} will no longer appear when you order, count stock, record
            waste, or plan supplier orders. Past records keep {plural ? 'their names' : 'its name'},
            and you can restore {plural ? 'them' : 'it'} from Removed products.
            {plural && ' Any sample a recipe still uses stays until you take it out of the recipe.'}
          </AlertDialogDescription>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy}>Keep</AlertDialogCancel>
            <Button variant="destructive" disabled={!!busy} onClick={confirm}>
              {busy === 'confirm' ? 'Removing…' : 'Remove'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
