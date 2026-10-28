# PostalPoint feature coverage

This inventory describes **ShipSimple 2.2.0**, based on local source and isolated tests. The original public-product review was on 2026-10-27. This is not a claim of complete PostalPoint parity. ShipSimple retains its own branding and independently implemented code.

**Implemented** means working source exists. **Bounded** identifies a useful path with the stated restriction. **Unavailable** means no usable equivalent. None establishes live carrier/card-account, legal or physical hardware acceptance. Saved-box barcode and mail forwarding/renewal integrations passed isolated verification, including two-box paid website forwarding and independent refund/void race checks. Combined package validation is recorded separately.

The daily flow stays **Addresses → Boxes → Shipping options → Payment & labels**. ShipSimple's cash/check Register replaces Silver for new sales. An outside ticket number is only a reference. Postage requires the exact saved, paid, unrefunded shipment source; an unpaid invoice, typed number, checkbox or unrelated sale cannot authorize it.

## Shipping

| Capability | Status | Working behavior and boundary |
| --- | --- | --- |
| Four-step counter and unequal boxes | Implemented | Large sender/recipient sections, separate return address and physical store origin, per-box measurements and packing charges. Owner setup is outside the main flow. |
| FedEx/UPS own-account rates and labels | Bounded | Eligible EasyPost/carrier connection, resale authorization and live acceptance required. FASCnet access alone is not an established rate/label integration. No real account was created or accepted here. |
| Existing website logins | Bounded | Guided manual quote/label recording remains available. Browser-helper automation depends on supported page layouts and sessions; it is not a universal API replacement. |
| DHL/USPS | Bounded/dormant | Earlier adapters and website support remain; not claimed as accepted automatic carriers in the active FedEx/UPS profile. |
| Genuine multi-box fulfillment | Implemented | Each physical box retains its own measurements and original label/tracking association. No multiplying one box's rate. Live multi-piece eligibility is carrier/account/service dependent. |
| Markup, handling and packing | Implemented | Default 20% shipping markup unless changed; integer cents and canonical packing applied once. |
| Per-package packing class | Bounded | Own box/envelope/pouch/irregular measured parcels and 20 documented FedEx/UPS predefined types. Explicit physical-stock/handling review, carrier restriction before requests and exact returned proof through purchase. No guessed size, handling fee, One Rate or flat-rate promise. Manual records retain the choice; unsupported helper fill is refused. |
| Carrier/service pricing rules | Implemented | Owner carrier or exact normalized service rules replace global markup/flat fee and may set a minimum shipping price. These are store retail rules, not carrier charges. |
| Saved sizes/box barcodes | Implemented/bounded | Owner-maintained unique codes fill outside dimensions on the selected box only. Weight stays manual; no stock sale, packing charge or carrier-packaging eligibility is inferred. Keyboard entry works without a new scanner. Isolated browser verification is complete. |
| Suggestions and delivery-address verification | Bounded | Suggestions help typing. Optional connected EasyPost verification shows results/corrections for review; no silent replacement or delivery guarantee. No complete offline street database. |
| Tracking | Bounded | On-demand tracking for supported saved EasyPost shipments using the original account, plus carrier links. No customer notification or background webhook service. |
| International customs | Bounded | Checked per-box contents, HS code, manufacture country, quantity, unit value/net weight, signer and actual export statement are entered before rates and frozen into quote/label details. Changes invalidate prices. Recipient-paid duties/taxes only. |
| Customs documents and options | Bounded | Returned documents remain with the shipment and require physical review. No HS classification, export filing, duty calculation or customs acceptance guarantee. Only confirmed supported extra services; current automatic insurance/declared-value purchase remains blocked. |
| Recovery and reprint | Implemented | Original purchased labels can be recovered/reprinted without repurchase. Unknown purchases and queue uncertainty require review first. |

Complete paths still unavailable: freight; third-party billing; military/territory mailing; HAZMAT; certified/electronic return receipt; USPS SCAN/carrier closeout; Label Broker redemption; stamps/bulk-mail printing; maintained USPS retail-rate tables; automatic HS lookup; full carrier-packaging catalogs beyond the bounded FedEx/UPS choices. Local custody/handoff reports are not carrier acceptance or closeout documents.

## Register, customers and services

| Capability | Status | Working behavior and boundary |
| --- | --- | --- |
| Standalone Register/catalog | Implemented/local | Protected carts, barcode/name lookup, products/packing/services, inactive history, optional owner costs and canonical shipping charges. Local supplier orders and counted receiving are available; no supplier feed or external ordering. |
| Cash/check and split payment | Implemented/local | Cash and owner-enabled checks, mixed cash/check tender, cash-only change and rejected check overpayment. Recorded checks are not verified bank clearance. |
| Cards/saved cards | Unavailable connection | No processor/terminal, saved-card token vault or live card charge/refund. Card selection cannot fabricate a paid record. Never enter card numbers. |
| Discounts | Bounded | Authorized per-unit discounts with a reason on independent product/service lines. Canonical shipping, packing and linked account groups cannot be discounted. No coupon/loyalty/promotion engine. |
| Tax and refunds | Implemented/bounded | Owner-approved rate/exemption for each category; exact saved tax and original-receipt remaining-quantity refunds. Product restock is explicit. No jurisdiction lookup, broad currency/cash-rounding engine or carrier/card refund. |
| Counted till | Implemented/local | Optional required open till, opening/count, immutable cash in/out and closing differences. Cash-out/refunds cannot exceed recorded cash. No electronic drawer or bank settlement. |
| Customer receipts/display | Implemented/bounded | Saved business/time/items/tender/change/refunds, browser-print paper or 4×6 layouts and existing-second-monitor display. Physical output unaccepted; no payment/signature kiosk. |
| Consented customer profiles | Implemented/local | Contact/billing details, permission, search and stopping new saved work while retaining history. Separate from shipping parties; no cloud customer portal. |
| Invoices/statements/installments | Implemented/local | Approved catalog/service lines freeze prices, tax, customer and business. Exact Register proofs reduce balances; lost callbacks recover. Full installment-source refunds restore exact balance/dates. Pending carts and invoices are not payments; postage stays in New shipment. |
| Invoice stock | Implemented/local | Stock deducted once at issue, never again at installment collection. Durable issuing/voiding recovery and cancellation markers handle lost/late responses. Stock release requires all payments refunded. Unissued work creates no balance due. |
| Suppliers/orders/receiving | Implemented/local | Draft and approved local orders, partial deliveries, accepted/damaged counts, immutable stock posting and recovery. Owner costs/CSV are hidden from supervisors. No supplier communication, external purchase, bank payment or automatic retail-price changes. |
| Customer import/export | Implemented/local | Separate billing-customer and recipient CSV templates, before/after preview, per-row consent review, explicit stop permission and durable retry receipts. Contact migration cannot import balances or payment history. Portable backup preserves both profiles and import receipts. |
| Print/copy/scan calculator | Implemented/local | Explicit owner prices, pages×copies, approved tax, linked payment and staff completion. Explicit free jobs retain no-charge status. Does not operate copier/scanner, receive files or send faxes. |

Still unavailable: online customer/card payments, credit underwriting/limits, interest/late-fee automation, accounting/payroll posting, gift cards, loyalty, cryptocurrency and unattended kiosks. CSV exports are not live accounting integration.

## Receiving and mailboxes

| Capability | Status | Working behavior and boundary |
| --- | --- | --- |
| Intake, locations and custody | Implemented/local | Incoming receiving and outbound/prepaid drop-off records, duplicates and release checks. No carrier acceptance proof. |
| Storage charges/pickup | Implemented/local | Explicit free-day/initial/daily prices and receipt-time snapshot, exact paid source before charged release, staff identity/authorization checks and one handover. Optional consented signature is not automated identity verification. |
| Inventory/rentals/renewals | Implemented/local | Sizes, occupants/authorized people, day/month plans, proration, exclusive end dates and paid-source assignment/renewal. Positive renewal extends only after payment. |
| Renumber/resize rented box | Implemented/local | Reviewed owner change retains mailbox/rental/customer identity, current paid period and old charge snapshots. A resized box uses a selected matching plan only for future renewals. Pending charges, stale physical/rental details and repeated conflicting requests fail closed. |
| Agreement/Form 1583/ID references | Bounded | Owner references, review/expiry checks; no raw ID images by default, official form generation/submission or CMRA certification. |
| Forwarding | Implemented/bounded | Current paid rental/authorization, written instruction reference and approved recipient/destination prepare the ordinary shipment. Exact paid completed matching shipment/all box label checks precede a separate physical handoff that closes custody. Unequal two-box website forwarding, automatic linkage, lost-response recovery and refund/void races passed isolated verification. No inferred authorization or carrier acceptance. |
| Renewal follow-up/export | Implemented/bounded | Local upcoming/due/overdue list, manual-contact notes and owner CSV; ordinary paid renewal flow. No sent reminder, automatic card renewal or assumed payment. |
| Notifications/claims | Unconnected/bounded | Local pending lists, follow-up and claim/billing notes do not send email/text, file claims or obtain carrier refunds. |

Automatic card renewals, delivered notifications, complete official Form 1583 processing, electronic lockers/locks, carrier claim submission and manifests remain unavailable.

## People, hardware and administration

| Capability | Status | Working behavior and boundary |
| --- | --- | --- |
| Staff/permissions | Implemented/local | Optional individual PINs, Counter/Supervisor roles, owner controls, lockout, idle/absolute expiry and trusted audit actors. Free-text initials are not authentication. |
| Display/touch/shortcuts | Implemented/local | Default light display, optional dark and larger controls, restricted numeric keypad and opt-in navigation shortcuts in Quick guide. Preferences stay on this browser and do not change printed receipts or the customer display. No keyboard payment/purchase shortcut. |
| Time clock | Implemented/local | Clock in/out, breaks, owner corrections retaining originals/reasons and CSV. Recorded duration is not payroll or attendance certification. |
| Existing scale/Zebra | Bounded | Keep manual packed-weight entry and existing ZD421/4×6 Windows queue. RAW ZPL/test gate exists; automatic EasyPost uses accepted 203 DPI path. No new device required. Store USB/Bluetooth/output/scanning acceptance remains. |
| Handling labels | Bounded | FRAGILE/custom text and optional Code 128 templates; not postage. Physical output/scanning unaccepted. |
| Existing label import | Bounded | Original portrait 4 × 6 PDF/PNG/JPEG, up to 2 MiB; PDF 1–8 pages, exact DPI bitmap preview, controlled Zebra raster queueing, protected originals/hash/attempt history and explicit queue check after prior attempts. Local parser, no CDN. No postage purchase, raw ZPL, Letter-page crop, barcode decoding or paid-postage validity guarantee. |
| Product CSV | Implemented/local | Owner template/export, strict add/update preview, ID/barcode matching and concurrency checks. 128 KiB / 500 CSV rows, 500 saved catalog items. No guessed tax changes. |
| Reports | Implemented/local | Sales/tender/tax/refund/stock/paid-unfinished-shipping records, cash counts and CSV; owner-sensitive data stays protected. No accounting/payroll posting. |
| Backups/restore | Implemented/local | Encrypted archives and staged validation include register, staff, customers/invoices, mail and label records, with cross-file invoice receipt/stock checks. Separate verified copy needed. Automatic backups run only while service runs. |
| Store readiness | Bounded | Owner saved-state checklist/direct actions for storage, taxes, till, staff, carrier setup, prior printer test, backup freshness and unresolved work. Does not contact hardware/carriers, verify tax rules or certify business readiness. |
| Local history | Bounded | Original immutable events retained, encrypted multipart checkpoints and validated tail replay. Finite capacity and store-PC startup acceptance remain. |

Unavailable: native ESC/POS/drawer commands, automatic scale/tare/dimensioner drivers, non-Zebra printer protocols, camera/serial scanner routing, unattended kiosks, simultaneous networked registers, multi-store/cloud sync, general plugins and automatic Windows updates. Keyboard entry and the current Zebra/manual scale do not require new hardware.

## Measured growth and acceptance

`output/register-history-performance-sharded.json` records actual Windows CurrentUser-DPAPI reopening of 500 synthetic sales in **2.553 s**, and 5,000 sales / 15,242 original events in **14.558 s**, with 127 validated tail events. At 5,000 sales, ordinary payment measured **473 ms**, while a checkpoint-boundary payment measured **3,436 ms**. About 8.99 MiB derived state spanned 3 protected parts; originals were retained.

These are development-PC measurements, not store-PC speed promises. Register capacity is bounded at 100,000 journal events and 64 MiB derived state; backup and customer-state bounds also apply. No unlimited-history or enterprise-accounting claim is made.

Local evidence includes `output/customer-accounts-final-report.md` (42 Node cases and 55 browser assertions), `output/box-barcodes-browser-result.json` (18 browser checks), `output/imported-labels-browser-result.json`, `output/readiness-browser-result.json`, customs regression results and the history benchmark. Mail extras passed 43 Node cases and 23 isolated main-app browser checks, recorded in `output/mail-services-extras-browser-result.json`. The independent five-scenario refund/void race recheck is in `output/forwarding-race-recheck.json`. Combined release/package validation is recorded separately.

Original public inventory references: [features](https://postalpoint.app/features), [FAQ](https://postalpoint.app/faq), [shipping manual](https://docs.postalpoint.app/screens/ship/), [settings](https://docs.postalpoint.app/setup/settings/), [hardware](https://docs.postalpoint.app/setup/supported_hardware/) and [developer documentation](https://dev.postalpoint.app/next/). This does not certify PostalPoint's implementation or copy private code/assets.

No real EasyPost/card account, carrier purchase or physical printer acceptance was performed here. Live own-account/resale eligibility, purchase/recovery/refund behavior, complete customs output and readable/scannable physical labels require store acceptance. No customer message was sent. See [staff routine](Counter-Staff-Guide.txt), [2.2 feature guide](Counter-Features-2.2.md) and [provider setup](EasyPost-Setup.md).
