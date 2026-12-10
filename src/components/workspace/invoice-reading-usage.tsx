'use client';
// R4e (decision 0017, 5): what reading invoices cost this month, against the $10 cap. Shown to the
// owner only, and only when a reader is set up on the server. Reading has no switch.
import { useEffect, useState } from 'react';
import type { InvoiceReadingUsage } from '@/lib/supplier-invoice-contract';

const dollars = (microUsd: number) => `$${(Math.ceil(microUsd / 10_000) / 100).toFixed(2)}`;

export default function InvoiceReadingUsageNote({ companyId }: { companyId: string }) {
  const [usage, setUsage] = useState<InvoiceReadingUsage | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/invoices/reading?companyId=${encodeURIComponent(companyId)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? (r.json() as Promise<InvoiceReadingUsage>) : null))
      .then((next) => live && setUsage(next))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [companyId]);
  if (!usage?.connected) return null;
  return (
    <p className="invoice-reading-usage">
      {usage.limitReached ? (
        <>
          <strong>This month’s $10 for reading is used.</strong> Starts again next month.
        </>
      ) : (
        <>
          Reading: {dollars(usage.spentMicroUsd)} of {dollars(usage.capMicroUsd)} used this month.
        </>
      )}
    </p>
  );
}
