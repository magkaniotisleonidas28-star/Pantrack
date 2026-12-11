# Clover P6a: the pilot café's own token — pilot session record

Recorded: 2026-12-11. This is step P6a of the
[Clover pilot roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md), following
[decision 0014](decisions/0014-clover-pilot-merchant-token.md). It follows the
[local evidence](CLOVER_P6A_PILOT_TOKEN_LOCAL_EVIDENCE_20261206.md), whose
"Not proved here" list this session checks.

This is **pilot evidence**:

- the site was the pilot site, `pilot.pantrack.app` (Worker `pantrack-pilot`);
- the Clover account was the pilot café's live Clover account;
- the café, its Pantrack company ID and its Clover merchant ID are not recorded
  here: the IDs are pilot secrets.

It is not production evidence. No order details, customer, card, employee or
payment data are recorded.

## Authorization and setup

Each step had the owner's go-ahead:

1. **Read-only check of the pilot.** It ran `dbfe93e` (version `89dc8c76`),
   which includes P6a, with no unapplied migrations and none of the Clover
   secrets. Clover sync was `disabled` and the pilot has no schedule.
2. **Secrets, typed by the owner into Cloudflare.** The owner entered
   `VENDOR_ENCRYPTION_KEY` (generated straight into Cloudflare),
   `CLOVER_PILOT_COMPANY_ID`, `CLOVER_PILOT_MERCHANT_ID` and
   `CLOVER_PILOT_MERCHANT_TOKEN`. Claude checked the names only; the pilot's
   settings were unchanged afterwards.
3. **Finding the company ID.** With the owner's go-ahead, one read-only query of
   the pilot database's `companies` table, by café name (0 rows written).

## Results

| Check                    | Result                                                                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connect / Verify again   | **Passed.** "Café token verified for Clover merchant … Nothing was imported." The merchant check and the read checks for orders, items and payments passed with the café's real token. |
| Check recent paid orders | **Failed.** "Clover could not complete this request. Try again." (HTTP 400 from Pantrack.) Nothing was recorded.                                                                       |

### Finding the cause

The owner ran a read-only script on their own computer with the café's token.
It made GET requests only and printed only status codes, order counts and
Clover's error messages:

| Request to `/v3/merchants/{id}/orders`                                     | Clover's answer                               |
| -------------------------------------------------------------------------- | --------------------------------------------- |
| `limit=1`                                                                  | 200                                           |
| `filter=paymentState=PAID&limit=5`                                         | **400** "Cannot filter on field paymentState" |
| `orderBy=createdTime DESC&limit=5`                                         | 200, 5 orders                                 |
| `filter=paymentState=PAID&orderBy=createdTime DESC&limit=5` (Pantrack's)   | **400**, same message                         |
| one order with `expand=lineItems,lineItems.modifications,payments,refunds` | 200                                           |

Clover's message lists the fields its live system can filter orders on:
`cardTransaction.last4`, `clientCreatedTime`, `createdTime`, `deletedTime`,
`device.id`, `employee.id`, `employee.name`, `externalReferenceId`, `id`,
`manualTransaction`, `modifiedTime`, `note`, `orderType`, `payType`, `state`,
`testMode`, `title`, `total` and `touched`. `paymentState` is not one of them.

**Cause.** The check filtered the order list by `paymentState=PAID`. The local
tests used a pretend Clover that accepted the filter, and the local evidence
listed this filter as not yet proved.

**Fix.** The check now lists the 50 newest orders (newest first, no filter),
keeps those Clover lists as paid, and reads the details of up to 5. That is at
most 6 requests, as before. The test's pretend Clover now refuses a
`paymentState` filter as the live system does; the old code fails that test
with the same message the owner saw.

Sales sync doesn't use this filter: it filters on `modifiedTime`, which is
supported.

## Still to do

1. Release the fix to the pilot, with the owner's go-ahead.
2. **Check recent paid orders** again, and compare the 5 orders with the Clover
   dashboard by order ID: time, total, items, modifiers, payment and refunds.
   Record the matches here.

Sales import stays off (step P7).
