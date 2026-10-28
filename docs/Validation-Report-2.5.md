# ShipSimple 2.5.0 validation

The final combined suite passed **1214/1214 Node tests** with the signed bundled Node v24.22.1 runtime. The current release also passed **106/106 browser assertions** against the actual main app using isolated local test stores, synthetic carrier responses and synthetic printers. Of those assertions, 104 exercised the main interface and two deliberately injected a client staff-lock event to verify immediate removal of private entry or cash details. Lost HTTP replies were deliberately injected in the recovery checks. No real postage, payment, email or physical printing was performed.

## Current browser evidence

| Flow | Assertions | Evidence |
| --- | ---: | --- |
| One-screen counter, manual rates, desktop and narrow layouts | 37 | `output/fast-counter-screen-browser-result.json` |
| Separate sender/recipient paste, consented returning sender, privacy and Canadian entry | 23 | `output/phase25-address-entry-browser-result.json` |
| Compact cash checkout and explicit physical finish | 12 | `output/fast-checkout-browser-result.json` |
| Lost replies, exact paid receipt recovery, standard check payment, unequal boxes and screen layouts | 17 | `output/fast-checkout-browser-faults-result.json` |
| Canadian documents and isolated Practice | 17 | `output/fast-checkout-browser-international-practice-result.json` |

The source-proof summary separates the two injected client-lock assertions into their own cohort without counting them twice. The progressive automatic-rate flow was additionally observed in Chrome: incomplete details made no requests, completing measurements started a search without a button, focus stayed in the field, the first carrier appeared while another remained pending, changes removed old rates, and a synthetic $100 rate displayed $120 after the 20% markup. These nine recorded observations are separate from the automated assertion count (`output/progressive-rates-browser-result.json`).

## What changed and what was checked

- Both addresses, every box, prices and checkout remain on one counter page. Common address and box fields fit together on a 1600 by1000 desktop; readable controls stack on narrower screens.
- Optional local address paste previews exactly which party will change. Ambiguous blocks are refused. A named pasted person never inherits a previous person's omitted phone or email. Returning senders require explicit local consent; lookup exposes contact details alone. Staff expiry is checked again inside queued saves.
- Valid completed shipment details start carrier searches after a short typing pause. Carrier results arrive independently; cancelling or editing invalidates old results. Automatic quote lookup never selects a service, takes payment or buys postage.
- Explicit service selection opens one compact contents and cash review. Actual cash received, approved tax, exact source cart, current quote, packing and printer eligibility are checked before a canonical receipt is committed. Payment precedes the explicitly requested purchase and print. Existing shipping locks and duplicate-purchase protection remain in use.
- Lost payment replies recover the exact original paid receipt. Lost buy/print replies recover original shipment status without a second purchase or print. Mixed carts, stale same-price packing, refunded payments, quote expiry, staff expiry, tax changes and prepared printer/configuration drift refuse new cash or label purchase.
- The unequal two-box test retained40 oz and80 oz measurements, one canonical payment, one grouped fake purchase and two fake labels. International customs and separate Letter PDF documents retain both required physical checks. Practice uses its isolated main app, pretend money and sample labels.
- Protected store and actual API reopen tests recover an existing receipt. A new session without the original quote proof cannot buy more labels. This is a software reopen check, not an operating-system restart.
- Windows encryption remains DPAPI CurrentUser with the same format and entropy. A bounded, hidden process reuses the encryption service over private process pipes. Old and new cipher implementations interoperate; request identity, size, timeout, cleanup and secret-in-command-line guards were checked. Atomic store writes, journals and synchronization remain unchanged.

## Timing evidence and limits

The same warmed local critical-store benchmark, with real Windows DPAPI but zero-delay fake carrier and printer dependencies, improved from **9.147 seconds to0.204 seconds**. It retained the same28 encryption operations, one synthetic buy and one synthetic spool (`output/shipping-performance-before-worker.json`, `output/shipping-performance-audit.json`). Real carrier requests and Windows printer inventory or spool delays add time.

The ready-quote domestic cash browser path took five operator actions and **1.116 seconds in simulation**, with cash keys paced at120ms. That figure excludes entering addresses, weighing/measuring, counting real cash, physical inspection and live carrier/printer latency. It does not establish a15-second shipment from a blank screen. Two unfamiliar complete addresses alone may exceed that target. Saved consented contacts, pasted address blocks and preconfigured box choices reduce repeated entry, while all new measurements and omitted contact details still need accurate input.

## Release verification

`output/validation-2.5-software.json` records the exact passing suites, source hashes for the production package allowlist and a separate packaging-script hash. The independent Windows archive audit verifies safe unique paths, exact file manifest and source parity, production-only contents, bundled runtime signature/version, required modules/guides, unchanged browser-helper access and pinned vendor proofs. Installation uses a fresh idle-state check, preserves the previous release and protected-store snapshots, and verifies byte parity before updating the desktop shortcut.

Live acceptance remains necessary with the business's enabled carrier accounts, actual rates, funds, card terminal if added, and physical Zebra ZD421. Automatic connected shipping requires supported configured accounts; existing carrier-website fallback has its own manual steps and is not represented as the automatic path.
