import { fakeInvoiceReader, type InvoiceReader } from './invoice-reader';
import { createOpenAIInvoiceReader } from './openai-invoice-reader';

// R4e (decision 0017, 5): which reader this server uses. "fake" is the offline test reader for
// local work; "openai" reads with the owner's key, stored as the OPENAI_INVOICE_API_KEY secret
// (never in the code or in Git). Anything else means no reader, and invoices are typed in.

export type InvoiceReaderSettings = {
  PANTRACK_INVOICE_READER?: string;
  OPENAI_INVOICE_API_KEY?: string;
};

export function configuredInvoiceReader(settings: InvoiceReaderSettings): InvoiceReader | null {
  if (settings.PANTRACK_INVOICE_READER === 'fake') return fakeInvoiceReader;
  const key = settings.OPENAI_INVOICE_API_KEY?.trim();
  if (settings.PANTRACK_INVOICE_READER === 'openai' && key)
    return createOpenAIInvoiceReader({ apiKey: key });
  return null;
}
