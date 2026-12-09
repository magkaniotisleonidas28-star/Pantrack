export const STOCK_SUMMARY_CRON = '*/15 * * * *';

export type StockSummaryOutcome =
  'pending' | 'no_alerts' | 'accepted' | 'failed' | 'held' | 'skipped';

export type StockSummaryStatus = {
  version: number;
  enabled: boolean;
  needsConfirmation: boolean;
  ownerEmail: string | null;
  timeZone: { name: string; version: number } | null;
  sendingAvailable: boolean;
  lastCheck: {
    reference: string;
    date: string;
    outcome: StockSummaryOutcome;
  } | null;
};
