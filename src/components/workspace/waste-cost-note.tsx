'use client';
// The last 7 days' waste cost under the Waste page heading (costs step C2). Managers and the
// owner only; it reads the same totals as Home's Money box.
import { useEffect, useState } from 'react';
import type { UnitDimension } from '@/lib/inventory-consumption-contract';
import type { Product } from '@/lib/pantry';
import { dollars, wasteCost } from '@/lib/stock-money';
import './product-panel.css';

export default function WasteCostNote({
  companyId,
  products,
  refreshKey,
}: {
  companyId: string;
  products: Product[];
  refreshKey: number;
}) {
  const [wasted, setWasted] = useState<Array<{
    productId: string;
    dimension: UnitDimension;
    minor: string;
  }> | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/inventory/waste-totals?companyId=' + encodeURIComponent(companyId), {
      cache: 'no-store',
    })
      .then(async (response) =>
        response.ok
          ? ((await response.json()) as {
              products: Array<{ productId: string; dimension: UnitDimension; minor: string }>;
            })
          : null,
      )
      .then(
        (body) => {
          if (live && body) setWasted(body.products);
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [companyId, refreshKey]);
  if (!wasted) return null;
  const cost = wasteCost(products, wasted);
  return (
    <p className="waste-cost-note">
      Waste in the last 7 days: <strong>{dollars(cost.cents)}</strong>
      {cost.unpriced.length > 0 &&
        ` · ${cost.unpriced.length} product${cost.unpriced.length === 1 ? '' : 's'} without a cost not counted`}
    </p>
  );
}
