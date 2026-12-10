import { documentByteDigest } from './document-byte-digest';
import { INVOICE_PDF_MAX_BYTES, type InvoiceMediaType } from './supplier-invoice-contract';

// R4b (decision 0017): invoice pages in private storage. There is no public link and no listing;
// the server reads a page only for someone the café route lets in. Keys name the café by a hash
// of its id, the invoice, the page and the page's SHA-256, so a retried upload lands on the
// same key and never overwrites a different file.

export class InvoiceStorageError extends Error {
  constructor() {
    super('Invoice storage is unavailable.');
    this.name = 'InvoiceStorageError';
  }
}

export interface InvoiceObjects {
  putIfAbsent(
    key: string,
    bytes: Uint8Array,
    mediaType: InvoiceMediaType,
    sha256: string,
  ): Promise<'created' | 'exists'>;
  /** The stored bytes, or null when the file is missing or larger than maxBytes. */
  read(key: string, maxBytes: number): Promise<Uint8Array | null>;
  remove(keys: string[]): Promise<void>;
}

const KEY = /^pantrack-invoices\/v1\/[a-f0-9]{64}\/[0-9a-f-]{36}\/[1-8]-([a-f0-9]{64})\.(jpg|pdf)$/;

export async function invoiceObjectKey(
  companyId: string,
  invoiceId: string,
  page: number,
  sha256: string,
  mediaType: InvoiceMediaType,
) {
  const company = await documentByteDigest(new TextEncoder().encode(companyId));
  return `pantrack-invoices/v1/${company}/${invoiceId}/${page}-${sha256}.${mediaType === 'application/pdf' ? 'pdf' : 'jpg'}`;
}

export class R2InvoiceObjects implements InvoiceObjects {
  constructor(private readonly bucket: Pick<R2Bucket, 'put' | 'get' | 'head' | 'delete'>) {}
  private async guard<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch {
      throw new InvoiceStorageError();
    }
  }
  putIfAbsent(key: string, value: Uint8Array, mediaType: InvoiceMediaType, sha256: string) {
    return this.guard(async () => {
      const match = KEY.exec(key);
      if (!match || match[1] !== sha256 || !value.byteLength) throw new InvoiceStorageError();
      // Own the bytes before the first await, then check they are the ones named in the key.
      const bytes = new Uint8Array(value);
      if ((await documentByteDigest(bytes)) !== sha256) throw new InvoiceStorageError();
      const result = await this.bucket.put(key, bytes, {
        onlyIf: { etagDoesNotMatch: '*' },
        sha256: Uint8Array.from(sha256.match(/../g)!, (part) => parseInt(part, 16)),
        httpMetadata: { contentType: mediaType, cacheControl: 'private, no-store' },
        customMetadata: { contract: 'pantrack.supplier-invoice.v1', sha256 },
      });
      if (result === null) {
        // Already there from an earlier try: the same key holds the same bytes, so only the size
        // is checked.
        const head = await this.bucket.head(key);
        if (!head || head.size !== bytes.byteLength) throw new InvoiceStorageError();
        return 'exists' as const;
      }
      if (!result || result.key !== key || result.size !== bytes.byteLength)
        throw new InvoiceStorageError();
      return 'created' as const;
    });
  }
  read(key: string, maxBytes: number) {
    return this.guard(async () => {
      if (!KEY.test(key) || maxBytes > INVOICE_PDF_MAX_BYTES) throw new InvoiceStorageError();
      const object = await this.bucket.get(key);
      if (!object) return null;
      if (object.size > maxBytes) {
        await object.body.cancel();
        return null;
      }
      const bytes = new Uint8Array(await object.arrayBuffer());
      return bytes.byteLength === object.size ? bytes : null;
    });
  }
  remove(keys: string[]) {
    return this.guard(async () => {
      if (!keys.every((key) => KEY.test(key))) throw new InvoiceStorageError();
      if (keys.length) await this.bucket.delete(keys);
    });
  }
}
