# Connecting invoice reading to your OpenAI account

For the café owner. This connects invoice reading
([decision 0017](decisions/0017-supplier-invoices.md)) to the OpenAI account you
already use for photo waste. Never paste the key into a chat, an email or a
document; Pantrack never needs to see it.

## 1. Create a key just for invoices

1. Sign in at platform.openai.com with the account used for photo waste.
2. Open **API keys** and choose **Create new secret key**.
3. Name it **Pantrack invoices**. If you can, put it in its own project and
   give that project a monthly budget of $10, a second safety net next to
   Pantrack's own $10 a month limit.
4. Copy the key. OpenAI shows it only once.

A separate key can be turned off, or given its own limit, without affecting
photo waste or cart preparation.

## 2. Local test on your computer (first)

1. Open the local settings file in TextEdit, from Terminal:
   `open -e ~/Desktop/Pantrack/Pantrack-invoices-r4e-20261210/.dev.vars`
2. On a new line at the end, type `OPENAI_INVOICE_API_KEY=`, paste the key
   straight after the `=` with no spaces, and save. Leave the other lines as
   they are.
3. Tell Claude "the key is saved" and say how many test invoices you
   authorize, for example "I authorize a paid test with up to 4 invoices".
   Each reading costs about a cent for a one-page photo and at most 10 cents
   for the largest invoice.

Claude then switches the local reader from the pretend one to OpenAI and reads
only the invoices you authorized: made-up example invoices, or real ones you
add yourself. Claude reports what was read, what it got wrong and what each
reading cost, then switches back to the pretend reader. The key stays only in
that file on your computer, and the file is never saved to Git.

## What gets read

- **Photos:** up to 8 pages, each read as a picture.
- **PDFs:** read when Pantrack can count the pages and the reading is sure to
  cost under 10 cents (about 8 pages or fewer). Otherwise the invoice asks for
  the lines to be typed, and nothing is charged.
- Only your products' names and units are sent with the pages, never prices
  or anything else from Pantrack. OpenAI is asked not to keep the request.
- Pantrack doesn't show what reading costs (your choice); its developers track
  it. The $10 a month limit still applies, and at the limit an invoice says
  reading is paused until next month.

## 3. The live site (later, step R4g)

Adding the key to the live site happens only when you authorize the café
trial. You will be given the exact steps then.

## Stopping it

- **At OpenAI:** delete or disable the "Pantrack invoices" key. Readings then
  fail, and the lines are typed in.
- **In Pantrack:** reading has no switch (your choice). Ask Claude to remove
  the reader setting from the site, and reading stops; typing still works.
