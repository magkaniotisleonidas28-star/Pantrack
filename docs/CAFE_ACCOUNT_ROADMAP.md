# Café account and PINs — roadmap

The choices are in
[decision 0013](decisions/0013-cafe-account-and-pins.md), accepted by the
owner on 2026-11-29. The small fixes below are done.

Progress: S1 built ([evidence](CAFE_LEVELS_S1_LOCAL_EVIDENCE_20261203.md), local).
S2 is split in two: S2a devices built
([evidence](CAFE_DEVICES_S2A_LOCAL_EVIDENCE_20261203.md), local, migration 0057);
S2b PINs, wrong-PIN pauses and the idle lock built
([evidence](CAFE_PINS_S2B_LOCAL_EVIDENCE_20261204.md), local, migration 0058).
S3 is split in two: S3a sign-in screens built and approved by the owner
([evidence](CAFE_SCREENS_S3A_LOCAL_EVIDENCE_20261206.md), on the development
site since 2026-12-05); S3b, resetting the Owner PIN by email, built
([evidence](CAFE_PIN_RESET_S3B_LOCAL_EVIDENCE_20261206.md), local, migration 0059;
the owner sets one Supabase email template).
S4 is in three parts, chosen by the owner on 2026-12-06: S4a no prices for Staff
built ([evidence](STAFF_NO_PRICES_S4A_LOCAL_EVIDENCE_20261206.md), local); S4b the
name list built ([evidence](STAFF_NAMES_S4B_LOCAL_EVIDENCE_20261207.md), local,
migration 0060); S4c the tablet screens built
([evidence](STAFF_TABLET_S4C_EVIDENCE_20261207.md), approved by the owner on the
development site). S5 is in two parts: S5a, Staff counting from the Stock
button with "Are you sure?" for far-off counts, built
([evidence](STAFF_COUNTS_S5A_LOCAL_EVIDENCE_20261207.md), local); S5b, the flag
on the manager's Home and undo, built
([evidence](COUNT_REVIEW_S5B_LOCAL_EVIDENCE_20261207.md), local, migration 0061).
S6, switching over, built
([evidence](CAFE_SWITCH_OVER_S6_LOCAL_EVIDENCE_20261207.md), local, no migration):
one setting turns café accounts on, and turning it off switches back.

Each step is one reviewable outcome, with tests and an evidence record. All
of it is local until the owner approves a release. Supplier submission and
automatic purchasing stay off.

| Step | Outcome                                                                                                                           | Schema?                 | Done when                                                                                                                                                                                                    |
| ---- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1   | **Levels on the server.** A session has a level (Staff, Manager or Owner) that limits the role everywhere one is read             | No                      | Every route is listed and tested at each level, anonymous and wrong company included; code that reads memberships directly is found and limited too; current accounts work as before                         |
| S2   | **PINs and devices.** Set, change and check PINs; wrong-PIN pauses; device sessions that can be disconnected; idle lock           | Yes                     | Wrong-PIN limits hold when tries run at once and across devices; a disconnected or long-unused device is refused; a password change ends every session; no PIN or token is stored or logged in readable form |
| S3   | **Sign-in screens.** Choose café tablet or own device; first-time PIN setup; the PIN pad; a Lock button; owner PIN reset by email | Checked during the step | Browser checks on tablet, phone and laptop; someone who knows only the password can't change the owner PIN or the account                                                                                    |
| S4   | **Staff screens,** for a tablet first: Waste, Ran out, Count, Deliveries, Recipes; tap your name                                  | Yes (names)             | Each task works with one hand on a tablet; no prices are sent to Staff, not only hidden; names can be turned off                                                                                             |
| S5   | **Counting without approval.** Staff counts, "Are you sure?", flags on Home, and undo                                             | Checked during the step | Counts stay exact and recorded once; undo adds a correction and keeps the history; a sale at the same moment is counted once                                                                                 |
| S6   | **Switch over.** New cafés get one account; invitations are hidden; existing cafés set PINs at next sign-in                       | No                      | Existing test cafés move with no data lost; it can be switched back                                                                                                                                          |

S4 and S5 can overlap once S3 is done. The other fixes from the 2026-11-28
review are separate small changes and come first:

- [x] everyday use ([evidence](EVERYDAY_USE_MINIMUM_LOCAL_EVIDENCE_20261129.md), local);
- [x] security headers ([evidence](SECURITY_HEADERS_LOCAL_EVIDENCE_20261130.md), local);
- [x] page addresses ([evidence](PAGE_ADDRESSES_LOCAL_EVIDENCE_20261130.md), local);
- [x] removing products ([evidence](PRODUCT_REMOVAL_LOCAL_EVIDENCE_20261202.md), local).
