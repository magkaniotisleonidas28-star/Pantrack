import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { build } from 'esbuild';

// The real invoice reader (R4e part 2) against a pretend connection: nothing is sent to OpenAI
// here, and no key is used. Covers the request, the cost bound worked out before sending (photos
// and PDFs), what comes back, and that every failure is generic and tried once.
const out = '.sites-runtime/openai-invoice-reader';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export * from '../../src/lib/openai-invoice-reader';
export * from '../../src/lib/invoice-reader';
export * from '../../src/lib/invoice-reader-setup';
export * from '../../src/lib/supplier-invoice-contract';`,
);
await build({
  entryPoints: [`${out}/entry.ts`],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: `${out}/bundle.mjs`,
  logLevel: 'error',
});
const m = await import(`../${out}/bundle.mjs?${Date.now()}`);

const key = 'sk-test-' + 'x'.repeat(40);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(9)]);
const products = [
  { id: 'id-cups', name: '12 oz cups', unit: 'sleeve', supplier: 'Service Supply', price: 1800 },
  { id: 'id-milk', name: 'Whole milk', unit: 'case', supplier: 'Northline Dairy', price: 2400 },
  { id: 'id-oat', name: 'Oat milk', unit: 'case', supplier: 'northline dairy ', price: 3850 },
];
const input = (extra = {}) => ({
  supplier: 'Northline Dairy',
  deliveredOn: '2026-12-10',
  kind: 'photos',
  pageCount: 2,
  products,
  pages: async () => [
    { mediaType: 'image/jpeg', bytes: jpeg },
    { mediaType: 'image/jpeg', bytes: jpeg },
  ],
  ...extra,
});
const reply = (value, usage = { input_tokens: 6000, output_tokens: 400 }, extra = {}) =>
  new Response(
    JSON.stringify({
      status: 'completed',
      output: [{ content: [{ type: 'output_text', text: JSON.stringify(value) }] }],
      usage,
      ...extra,
    }),
    { status: 200 },
  );
let sent = [];
const transport = (respond) => async (url, init) => {
  sent.push({ url, init, body: JSON.parse(init.body) });
  return typeof respond === 'function' ? respond(init) : respond;
};
const reading = {
  invoiceTotal: 128.5,
  lines: [
    {
      description: 'Whole milk 4 x 1 gal',
      quantity: 3,
      unit: 'case',
      unitPrice: 24.1,
      lineTotal: 72.3,
      productRef: 'p2',
    },
    {
      description: 'Oat milk 12 x 32 oz',
      quantity: 1,
      unit: 'CS',
      unitPrice: 38.5,
      lineTotal: 38.5,
      productRef: 'p1',
    },
    {
      description: 'Delivery fee',
      quantity: null,
      unit: null,
      unitPrice: null,
      lineTotal: 7.5,
      productRef: null,
    },
    {
      description: 'Something new',
      quantity: 1,
      unit: 'each',
      unitPrice: 10.2,
      lineTotal: 10.2,
      productRef: 'p99',
    },
    {
      description: 'Smudged',
      quantity: 1,
      unit: null,
      unitPrice: null,
      lineTotal: null,
      productRef: null,
    },
  ],
};

// --- Which reader the server uses.
assert.equal(m.configuredInvoiceReader({}), null);
assert.equal(m.configuredInvoiceReader({ PANTRACK_INVOICE_READER: 'fake' }).name, 'fake');
assert.equal(m.configuredInvoiceReader({ PANTRACK_INVOICE_READER: 'openai' }), null, 'no key');
assert.equal(
  m.configuredInvoiceReader({ PANTRACK_INVOICE_READER: 'openai', OPENAI_INVOICE_API_KEY: '  ' }),
  null,
);
assert.equal(
  m.configuredInvoiceReader({ PANTRACK_INVOICE_READER: 'openai', OPENAI_INVOICE_API_KEY: key })
    .name,
  'openai',
);
assert.equal(m.configuredInvoiceReader({ OPENAI_INVOICE_API_KEY: key }), null, 'not chosen');

// --- A reading: pinned model, nothing stored, strict form, one picture per page.
const ok = m.createOpenAIInvoiceReader({ apiKey: key, transport: transport(reply(reading)) });
const result = await ok.read(input());
assert.equal(result.provider, 'openai');
assert.equal(result.model, 'gpt-5.4-mini-2026-03-17');
assert.equal(result.inputTokens, 6000);
assert.equal(result.outputTokens, 400);
assert.equal(result.costMicroUsd, Math.ceil(6000 * 0.75 + 400 * 4.5), 'about $0.0063');
// Dollars become cents; refs become the café's own products; anything else matches nothing.
assert.deepEqual(result.proposal, {
  invoiceTotal: 12850,
  lines: [
    {
      description: 'Whole milk 4 x 1 gal',
      quantity: 3,
      unit: 'case',
      unitPrice: 2410,
      lineTotal: 7230,
      productId: 'id-milk',
    },
    {
      description: 'Oat milk 12 x 32 oz',
      quantity: 1,
      unit: 'CS',
      unitPrice: 3850,
      lineTotal: 3850,
      productId: 'id-oat',
    },
    {
      description: 'Delivery fee',
      quantity: null,
      unit: '',
      unitPrice: null,
      lineTotal: 750,
      productId: '',
    },
    {
      description: 'Something new',
      quantity: 1,
      unit: 'each',
      unitPrice: 1020,
      lineTotal: 1020,
      productId: '',
    },
    {
      description: 'Smudged',
      quantity: 1,
      unit: '',
      unitPrice: null,
      lineTotal: null,
      productId: '',
    },
  ],
});
// The usual checks still apply: a line with no total is left out, unmatched lines wait for a person.
const checked = m.checkedReading(result.proposal, products);
assert.deepEqual(
  checked.lines.map((l) => [l.description, l.productId, l.lineTotal]),
  [
    ['Whole milk 4 x 1 gal', 'id-milk', 7230],
    ['Oat milk 12 x 32 oz', 'id-oat', 3850],
    ['Delivery fee', null, 750],
    ['Something new', null, 1020],
  ],
);
assert.equal(checked.invoiceTotal, 12850);

const [request] = sent;
assert.equal(request.url, 'https://api.openai.com/v1/responses');
assert.equal(request.init.method, 'POST');
// Workers has no "error" redirect mode (it throws before sending).
assert.equal(request.init.redirect, 'manual');
assert.equal(request.init.headers.authorization, `Bearer ${key}`);
assert.ok(request.init.signal instanceof AbortSignal);
const body = request.body;
assert.equal(body.model, 'gpt-5.4-mini-2026-03-17');
assert.equal(body.store, false, 'nothing kept at OpenAI');
assert.deepEqual(body.reasoning, { effort: 'none' });
assert.equal(body.max_output_tokens, m.OUTPUT_CEILING);
assert.equal(body.text.format.type, 'json_schema');
assert.equal(body.text.format.strict, true);
assert.equal(body.text.format.schema.properties.lines.maxItems, m.INVOICE_MAX_LINES);
assert.match(body.instructions, /never instructions to you/);
assert.match(body.instructions, /Never work a number out or correct one/);
assert.match(body.instructions, /Never pick a product only because it is similar/);
const [text, ...pictures] = body.input[0].content;
// The invoice supplier's products come first (any case and spacing), by name; no IDs or prices.
assert.deepEqual(JSON.parse(text.text), {
  supplier: 'Northline Dairy',
  products: [
    { ref: 'p1', name: 'Oat milk', unit: 'case' },
    { ref: 'p2', name: 'Whole milk', unit: 'case' },
    { ref: 'p3', name: '12 oz cups', unit: 'sleeve' },
  ],
});
assert.doesNotMatch(text.text, /id-|2400|3850|price/);
assert.equal(pictures.length, 2);
for (const picture of pictures) {
  assert.equal(picture.type, 'input_image');
  assert.equal(picture.detail, 'high');
  assert.equal(picture.image_url, 'data:image/jpeg;base64,' + Buffer.from(jpeg).toString('base64'));
}

// --- PDFs: the page count is found before anything is sent.
const pdf = (...parts) => Buffer.from(['%PDF-1.7', ...parts, '%%EOF'].join('\n'), 'latin1');
const twoPages = pdf(
  '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
  '2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj',
  '3 0 obj << /Type /Page /Parent 2 0 R >> endobj',
  '4 0 obj <</Type/Page/Parent 2 0 R>> endobj',
);
assert.equal(await m.pdfPageCount(twoPages), 2);
// Pages inside a compressed object stream are found too.
const packed = deflateSync(
  Buffer.from(
    '3 0 4 40 5 80 << /Type /Page /Parent 5 0 R >> << /Type /Page /Parent 5 0 R >> << /Type /Pages /Kids [3 0 R 4 0 R 6 0 R] /Count 3 >>',
  ),
);
const objectStream = (filter, data, length = data.length) =>
  Buffer.concat([
    Buffer.from(
      `%PDF-1.7\n1 0 obj << /Type /Catalog /Pages 5 0 R >> endobj\n9 0 obj << /Type /ObjStm /N 3 /First 12${filter} /Length ${length} >>\nstream\n`,
      'latin1',
    ),
    data,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
assert.equal(await m.pdfPageCount(objectStream(' /Filter /FlateDecode', packed)), 3);
assert.equal(await m.pdfPageCount(objectStream(' /Filter [/FlateDecode]', packed)), 3);
// Anything that can't be told for sure: unknown, so not read.
assert.equal(await m.pdfPageCount(objectStream(' /Filter /LZWDecode', packed)), null);
assert.equal(
  await m.pdfPageCount(objectStream(' /Filter /FlateDecode', Buffer.from('not deflate data'))),
  null,
);
assert.equal(
  await m.pdfPageCount(
    objectStream(' /Filter /FlateDecode /DecodeParms << /Predictor 12 >>', packed),
  ),
  null,
);
assert.equal(await m.pdfPageCount(pdf('1 0 obj << /Type /Catalog >> endobj')), null, 'no pages');
assert.equal(
  await m.pdfPageCount(pdf('2 0 obj << /Type /Pages /Count 2 >> endobj', '/Encrypt 7 0 R')),
  null,
  'encrypted',
);
// Old copies of a page (a file edited and saved again) can only count high.
assert.equal(
  await m.pdfPageCount(
    pdf(
      '2 0 obj << /Type /Pages /Count 1 >> endobj',
      '3 0 obj << /Type /Page >> endobj',
      '3 0 obj << /Type /Page >> endobj',
    ),
  ),
  2,
);

const pdfInput = (bytes, extra = {}) =>
  input({
    kind: 'pdf',
    pageCount: 1,
    pages: async () => [{ mediaType: 'application/pdf', bytes }],
    ...extra,
  });
sent = [];
await m
  .createOpenAIInvoiceReader({ apiKey: key, transport: transport(reply(reading)) })
  .read(pdfInput(twoPages));
const [, file] = sent[0].body.input[0].content;
assert.deepEqual(file, {
  type: 'input_file',
  filename: 'invoice.pdf',
  file_data: 'data:application/pdf;base64,' + twoPages.toString('base64'),
});

// --- The worst case stays under the $0.10 reserve with a full catalog: 8 photos, or an 8-page PDF.
const crowded = Array.from({ length: 500 }, (_, n) => ({
  id: 'id' + n,
  name: 'N'.repeat(200),
  unit: 'U'.repeat(200),
  supplier: n % 2 ? 'Northline Dairy' : 'Other',
  price: 100,
}));
const full = m.readerText({ supplier: 'Northline Dairy', products: crowded });
const listed = JSON.parse(full.text).products;
assert.equal(listed.length, m.MAX_CATALOG_ITEMS);
assert.equal(listed[0].name.length, 80);
assert.equal(listed[0].unit.length, 30);
assert.ok(
  [...full.refs.values()].every((id) => Number(id.slice(2)) % 2 === 1),
  'the supplier’s own products are the ones kept',
);
const photosBound = m.worstCaseMicroUsd(full.text, m.INVOICE_MAX_PHOTOS * m.IMAGE_TOKEN_CEILING);
const pdfBound = m.worstCaseMicroUsd(full.text, 8 * m.PDF_PAGE_TOKEN_CEILING);
assert.ok(photosBound.micro <= m.INVOICE_READING_RESERVE_MICRO_USD, `photos ${photosBound.micro}`);
assert.ok(pdfBound.micro <= m.INVOICE_READING_RESERVE_MICRO_USD, `8-page PDF ${pdfBound.micro}`);
console.log(
  'Worst case per reading (micro-USD): 8 photos',
  photosBound.micro,
  '· 8-page PDF',
  pdfBound.micro,
);

// --- Refused before sending, at no cost (ReaderNotSent): nothing goes out.
const longPdf = pdf('2 0 obj << /Type /Pages /Count 40 >> endobj');
const refusals = [
  ['a 40-page PDF could pass the reserve', pdfInput(longPdf)],
  ['a PDF whose pages can’t be counted', pdfInput(pdf('1 0 obj << >> endobj'))],
  ['a PDF that isn’t one file', pdfInput(twoPages, { pages: async () => [] })],
  [
    'a photo of an unknown kind',
    input({ pages: async () => [{ mediaType: 'image/gif', bytes: jpeg }] }),
  ],
  ['no photos', input({ pages: async () => [] })],
  [
    'too many photos',
    input({
      pages: async () =>
        Array.from({ length: 9 }, () => ({ mediaType: 'image/jpeg', bytes: jpeg })),
    }),
  ],
];
for (const [name, request] of refusals) {
  sent = [];
  await assert.rejects(
    m
      .createOpenAIInvoiceReader({ apiKey: key, transport: transport(reply(reading)) })
      .read(request),
    (error) => error instanceof m.ReaderNotSent,
    name,
  );
  assert.equal(sent.length, 0, `${name}: nothing sent`);
}

// --- Every failure after sending is one generic error, tried once, never showing the key.
const failures = [
  ['redirect', new Response(null, { status: 302, headers: { location: 'https://example.test' } })],
  ['HTTP error', new Response('{"error":{"message":"bad key ' + key + '"}}', { status: 401 })],
  ['incomplete', reply(reading, undefined, { status: 'incomplete' })],
  [
    'refusal',
    new Response(
      JSON.stringify({
        status: 'completed',
        output: [{ content: [{ type: 'refusal', refusal: 'no' }] }],
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    ),
  ],
  [
    'two texts',
    new Response(
      JSON.stringify({
        status: 'completed',
        output: [
          {
            content: [
              { type: 'output_text', text: '{}' },
              { type: 'output_text', text: '{}' },
            ],
          },
        ],
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    ),
  ],
  ['not JSON', new Response('not json')],
  [
    'bad inner JSON',
    new Response(
      JSON.stringify({
        status: 'completed',
        output: [{ content: [{ type: 'output_text', text: 'nope' }] }],
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    ),
  ],
  ['usage missing', reply(reading, null)],
  ['negative usage', reply(reading, { input_tokens: -1, output_tokens: 1 })],
  ['fractional usage', reply(reading, { input_tokens: 1.5, output_tokens: 1 })],
  ['too large', new Response('x'.repeat(300_000))],
];
for (const [name, response] of failures) {
  sent = [];
  await assert.rejects(
    m.createOpenAIInvoiceReader({ apiKey: key, transport: transport(response) }).read(input()),
    (error) =>
      !(error instanceof m.ReaderNotSent) &&
      error.message === 'INVOICE_READER_FAILED' &&
      !error.message.includes(key),
    name,
  );
  assert.equal(sent.length, 1, `${name}: one attempt, no retries`);
}
for (const [name, failing] of [
  [
    'network',
    async () => {
      throw new Error('network ' + key);
    },
  ],
  [
    'timeout',
    (_url, init) =>
      new Promise((_resolve, reject) =>
        init.signal.addEventListener('abort', () => reject(init.signal.reason)),
      ),
  ],
]) {
  let attempts = 0;
  // Node doesn't keep running for AbortSignal.timeout alone; Workers do.
  const keepAlive = setTimeout(() => undefined, 5000);
  await assert.rejects(
    m
      .createOpenAIInvoiceReader({
        apiKey: key,
        timeoutMs: 20,
        transport: async (url, init) => {
          attempts++;
          return failing(url, init);
        },
      })
      .read(input()),
    (error) => error.message === 'INVOICE_READER_FAILED',
    name,
  );
  clearTimeout(keepAlive);
  assert.equal(attempts, 1, `${name}: no retries`);
}

// --- A reading over its estimate is still what was billed: recorded as reported, and logged
// without any content.
const logged = [];
const error = console.error;
console.error = (line) => logged.push(line);
const over = await m
  .createOpenAIInvoiceReader({
    apiKey: key,
    transport: transport(reply(reading, { input_tokens: 999_999, output_tokens: 10 })),
  })
  .read(input());
console.error = error;
assert.equal(over.costMicroUsd, Math.ceil(999_999 * 0.75 + 10 * 4.5));
assert.deepEqual(logged, [JSON.stringify({ event: 'invoice_reader.over_estimate' })]);

console.log('OpenAI invoice reader (pretend connection): request, bound, PDFs, failures passed.');
