'use client';
// Choosing a product's supplier from the café's own list instead of typing it (2026-12-07), so
// one supplier isn't spelled three ways. "A new supplier…" still allows one not listed yet.
import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import './product-panel.css';

const NEW = '__new__';

/**
 * The café's supplier names: the Suppliers page's list (the supplier registry where it's on,
 * otherwise the owner's supplier list), plus every supplier a product already uses.
 */
export function useSupplierNames(
  companyId: string,
  role: string,
  registry: boolean,
  products: Array<{ supplier: string }>,
  open: boolean,
) {
  const [listed, setListed] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const url = registry
      ? '/api/purchasing-suppliers?companyId=' + encodeURIComponent(companyId)
      : role === 'owner'
        ? '/api/automation?companyId=' + encodeURIComponent(companyId)
        : null;
    if (!url) return;
    fetch(url, { cache: 'no-store' })
      .then(async (response) =>
        response.ok
          ? ((await response.json()) as {
              suppliers?: Array<{ name: string; status?: string }>;
              vendors?: Array<{ name: string }>;
            })
          : null,
      )
      .then(
        (body) => {
          if (!live || !body) return;
          setListed(
            [
              ...(body.suppliers ?? []).filter((s) => s.status !== 'archived'),
              ...(body.vendors ?? []),
            ].map((s) => s.name),
          );
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [companyId, role, registry, open]);
  const names = new Map<string, string>();
  for (const name of [...listed, ...products.map((p) => p.supplier)]) {
    const clean = name?.trim();
    if (clean && !names.has(clean.toLowerCase())) names.set(clean.toLowerCase(), clean);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

export default function SupplierField({
  value,
  names,
  onChange,
}: {
  value: string;
  names: string[];
  onChange: (value: string) => void;
}) {
  const listed = names.some((name) => name === value);
  const [typing, setTyping] = useState(!listed && !!value);
  const choosing = names.length > 0 && !typing;
  return (
    <div className="supplier-field">
      {names.length > 0 && (
        <label>
          Supplier
          <select
            required={choosing}
            value={choosing ? (listed ? value : '') : NEW}
            onChange={(e) => {
              if (e.target.value === NEW) {
                setTyping(true);
                onChange('');
              } else {
                setTyping(false);
                onChange(e.target.value);
              }
            }}
          >
            <option value="">Choose a supplier</option>
            {names.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value={NEW}>A new supplier…</option>
          </select>
        </label>
      )}
      {!choosing && (
        <label>
          {names.length ? 'New supplier’s name' : 'Supplier'}
          <Input
            required
            maxLength={100}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoFocus={names.length > 0}
          />
          {!names.length && (
            <small className="supplier-field-hint">
              Suppliers you add on the Suppliers page can be picked here.
            </small>
          )}
        </label>
      )}
    </div>
  );
}
