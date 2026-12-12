'use client';
// What was in a sale and what it took off stock (clearer Sales history, 2026-12-12).
import type { SaleDetail, SaleLineStatus } from '@/lib/d1-sales-history';
import {
  DEFAULT_MEASUREMENT_SYSTEM,
  formatEveryday,
  type MeasurementSystem,
} from '@/lib/unit-preferences';

export type { SaleDetail };

const STATUS: Record<SaleLineStatus, string> = {
  taken: 'Taken off stock',
  linked: 'Linked · not taken yet',
  not_tracked: 'Not tracked',
  waiting: 'Waiting for a link',
};

const count = (quantity: string) => (quantity === '1' ? '' : `${quantity} × `);

/** A sale named by its items: "Latte, Croissant +2 more", or null if it has none. */
export function saleTitle(detail: SaleDetail | undefined): string | null {
  if (!detail?.items.length) return null;
  const names = detail.items.slice(0, 3).map((item) => count(item.quantity) + item.name);
  const more = detail.items.length - names.length;
  return names.join(', ') + (more > 0 ? ` +${more} more` : '');
}

/** Each item and option with its result, then the amounts taken off stock. */
export function SaleDetails({
  detail,
  system = DEFAULT_MEASUREMENT_SYSTEM,
}: {
  detail: SaleDetail | undefined;
  system?: MeasurementSystem;
}) {
  if (!detail) return null;
  return (
    <details className="sale-details">
      <summary>Details</summary>
      {detail.unreadable ? (
        <p>Pantrack couldn’t read this order’s items.</p>
      ) : (
        <ul>
          {detail.items.map((item, i) => (
            <li key={i}>
              <span>
                {count(item.quantity)}
                {item.name}
              </span>
              <small>{STATUS[item.status]}</small>
              {item.options.map((option, j) => (
                <div key={j} className="sale-details-option">
                  <span>{option.name}</span>
                  <small>{STATUS[option.status]}</small>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
      {detail.used.length > 0 && (
        <p>
          <strong>Took off stock: </strong>
          {detail.used
            .map((u) => {
              try {
                return `${u.name} ${formatEveryday({ dimension: u.dimension, minor: u.minor }, system)}`;
              } catch {
                return u.name;
              }
            })
            .join(' · ')}
        </p>
      )}
    </details>
  );
}
