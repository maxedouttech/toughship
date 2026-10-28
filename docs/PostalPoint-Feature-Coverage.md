# PostalPoint feature coverage

Reviewed against public PostalPoint documentation on 2026-10-27 and updated for the ShipSimple 2.0 source build. This is a bounded implementation inventory, not a claim of complete parity or independent acceptance of PostalPoint's advertised features. ShipSimple retains its own branding and independently implemented code.

## Current scope and status

- The operator's daily shipping flow remains four steps: Addresses, Boxes, Shipping options, Payment & labels.
- ShipSimple's standalone cash/check register replaces Silver for new sales. Existing Silver ticket references remain historical. An exact saved paid register source line is required before purchasing postage; a typed number or client checkbox is not payment proof.
- Local register, incoming-package/mailbox, handling-label, product CSV and customer-display modules are implemented with the boundaries below. Source code and isolated tests are not proof that a store has completed setup or that physical hardware has passed acceptance.
- Real card payments remain unavailable until the business selects and connects a processor and terminal. No accounts, terminals, real charges or emails were created by implementing these screens.
- No paid-status claim may come from a client checkbox, typed transaction number or a mock. A charge must match a durable, completed, unrefunded register source line.

Status definitions: **Existing** means implemented source, **Partial** means bounded functionality or acceptance still outstanding, **Missing** means no equivalent implementation. “Local” means no mandatory external service for that feature; it does not mean development/support requires no work. See [staff routine](Counter-Staff-Guide.txt), [provider setup](EasyPost-Setup.md) and [counter utilities](Counter-Utilities.md).

## Shipping and postal services

| Capability | Current status | Remaining dependency or boundary |
| --- | --- | --- |
| Clear shipping wizard and sender/recipient distinction | Existing | Keep the customer return address separate from the physical store origin. |
| FedEx/UPS own-account comparison | Partial | EasyPost connection, carrier eligibility and live account acceptance required. |
| Genuine multi-box quoting/labels | Existing source | Per-box mapping and original labels must pass live acceptance. No multiplying one box's price. |
| DHL/USPS and broader carriers | Partial/dormant | Existing direct adapters are not all active/accepted in the daily profile. |
| Price ordering | Existing | Speed/carrier filters and richer comparisons remain. |
| Global markup, handling and packing | Existing | Integer cents, once per appropriate total. |
| Per-carrier/per-service pricing rules | Missing | Local pricing-rule engine and controlled overrides. |
| Saved store box sizes | Existing | Presets never fabricate measured weight. |
| Envelope/pouch/irregular package classification | Missing | Carrier-compatible request and classification rules. |
| Carrier/store packaging barcode lookup | Missing | Maintained catalogs, supported scanner capture and compatible-service enforcement. |
| Signature options | Partial | Only requested options confirmed by the provider may be offered. |
| Declared-value/insurance purchase | Missing in current automatic path | Explicitly blocked; needs insurer/carrier support. |
| International shipping | Partial | Website fallback and earlier direct foundations exist. Automatic EasyPost international orders are blocked until full per-box customs data participates in quoting. |
| Itemized customs and duties | Partial | Complete immutable quote-to-label contract, goods totals, export statements and duty payer handling remain. |
| HS-code lookup and suggested codes | Missing | Local authoritative search possible; optional AI suggestions cannot substitute for confirmation. |
| Military/territory mailing | Missing as a complete path | Postal classifications, customs/address rules and supported provider services. |
| Freight | Missing | Freight account and complete rating/fulfillment path. |
| Third-party billing | Missing | Authorization and provider/carrier support; own-account restrictions remain. |
| Address book | Existing/partial | Consented local records exist; no global customer cloud or customer portal. |
| Address suggestions/locality help | Partial | Suggestions are not confirmed deliverability; complete offline street data is not bundled. |
| Online address verification | Missing | Requires a verification-capable provider and visible correction review. |
| Live tracking events and delivery alerts | Missing | Current receipts link to tracking websites; no polling/webhooks or notification delivery. |
| Restricted-content screening | Partial | Ordinary-parcel declaration exists. Complete HAZMAT shipping is not supported. |
| Stamp/First-Class bulk printing | Missing | Mailing rules, appropriate label stock, provider and printer acceptance. |
| Certified Mail and electronic return receipt | Missing | Complete service/label/receipt workflow required. |
| USPS Label Broker QR redemption | Missing | Authorized prepaid-label retrieval; barcode capture optional. |
| Postage-difference calculator/USPS retail tables | Missing | Versioned official rates and mail-category rules; never guess current postage. |
| Store branding on USPS labels | Missing | Use only provider-permitted branding space; preserve original barcodes/geometry. |

## Register and sales

| Capability | Current status | Remaining dependency or boundary |
| --- | --- | --- |
| Standalone cart and general merchandise/service sale | Existing/local | Protected drafts, paid receipts, products/services and canonical shipping/packing charges replace Silver for new sales. |
| Cash/check and change | Existing/local | Cash or manager-enabled checks in the counter UI; check entry does not verify bank clearance. Split tender is backend-only, not exposed in the current counter UI. |
| Paid sale linked to postage purchase | Existing/local | Server validates the exact saved paid, unrefunded shipment source and price; unrelated sales, typed IDs and checkboxes cannot establish payment. |
| Card terminal | Missing connection | Selected processor/terminal, credentials and live acceptance required. |
| Saved payment methods | Missing | Processor tokens/consent; no raw card details in ShipSimple. |
| Returns/refunds | Existing/partial | Manager cash refund on original sale, exact remaining quantities/tax and optional tracked-item restock. Does not cancel postage or issue a carrier/processor refund. |
| Discounts/promotions | Missing | No complete discount rule, coupon or promotion workflow. |
| Tax/cash rounding | Existing/partial | Manager must explicitly configure an approved rate or exempt treatment for every category; integer-cent calculations. No general currency/cash-rounding rules engine. |
| Merchandise catalog/barcodes | Existing/local | Products/services, prices, optional manager costs, barcode lookup, inactive history and saved sale price snapshots. No broad supplier/catalog feed. |
| Automatic stock deduction/reversal | Existing/local | Tracked catalog stock deducts on saved sale; manager refunds explicitly choose restock. This is separate from older manual packing-stock counts. |
| Till opening/closing | Partial/local | Date-range sales/refund totals plus saved opening cash/count/difference comparison. No shift lock, paid-in/out cash movements or bank settlement workflow. |
| Customer receipts | Existing/local | Saved retail items, tender, tax, change and refund history; ordinary browser printing on standard paper or 4 × 6. Physical receipt output still needs acceptance. |
| Print/fax/scan pricing | Missing | Local pricing tool possible; sending a fax requires another service. |
| Customer charge accounts/invoices | Missing | Local receivables possible; online portal/payment needs another service. |
| Accounting integration | Missing | CSV reporting exists; no InvoiceNinja/other live accounting posting. |
| Cryptocurrency | Missing | Separate optional wallet/provider module. |

## Incoming packages and mailboxes

| Capability | Current status | Remaining dependency or boundary |
| --- | --- | --- |
| Outbound intake/prepaid drop-off records | Existing/partial | Staff custody records and keyboard tracking entry; no carrier acceptance proof. |
| Incoming receiving, shelf/bin location and duplicate protection | Existing/local | Protected customer receiving records, tracking/location, request idempotency and custody event history; separate from outbound handoff. |
| Time-based receiving/storage charges | Existing/local | Explicit manager free days/initial/daily prices, calendar days and receipt-time price snapshot. Positive charges require an exact paid register source; refunds are rechecked before release. |
| Authorized customer pickup and signature | Existing/local | Staff authorization/identity check, optional consented signature points and one custody release. Signature capture is not automated identity verification. |
| Shelf/custody receipt labels | Existing/partial | Browser-print shelf cards and custody receipts; physical output unverified. These are not postage or carrier acceptance documents. |
| Package notification queue | Partial scaffold | Entries explicitly remain not connected. No email is sent or marked sent. |
| Mailbox inventory, sizes, occupants and authorized people | Existing/local | Protected inventory/customer/occupant records, lease status and charge-linked assignments. No raw identity-document images by default. |
| Rental rate plans/manual renewals/proration | Existing/local | Explicit day/month plans, integer-cent proration and exclusive end dates. Positive renewals do not extend a lease until verified payment; due/delinquent indicators are local. |
| Automatic card renewal | Missing/disabled | Requires a connected processor, saved tokens, consent and reliable scheduling. |
| Rental agreement references | Existing/partial | Manager references/dates/checklists, not generated or legally completed agreements. No automatic document submission. |
| Form 1583/ID dates and expiry references | Existing/partial | Protected manager references, expiry/no-expiry checklist and official-form link. No raw ID images by default; USPS registration and agency procedures remain external. |
| Full official Form 1583 generation/submission | Missing | Do not modify the official form or claim automatic CMRA compliance. |
| Mail forwarding/shipping shortcut | Missing | Must preserve proper sender, recipient, charges and current authorization. |
| Mailbox renewal reminders/customer export | Missing | Local reports possible; outbound messages need a connected service. |
| Carrier manifest/USPS SCAN/closeout | Missing | Local handoff count/report does not create a carrier closeout document. |
| Claims and follow-up notes/photos | Existing/partial | No automatic carrier claim submission or messaging. |
| Invoice/refund reconciliation notes | Existing/partial | Manual recorded amounts are distinct from actual carrier billing/refunds. |

## Hardware and customer-facing tools

| Capability | Current status | Remaining dependency or boundary |
| --- | --- | --- |
| Zebra ZD421 shipping labels | Partial | Windows RAW ZPL source and test gate exist. Physical store acceptance remains required. |
| Original label recovery/reprints | Existing source | No repeat purchase; check print queue and physical output before reprinting. |
| Broader ZPL/EPL/TSPL/Brother/Dymo printers | Missing | Each protocol/resolution/stock needs implementation and physical tests. |
| Native ESC/POS receipts/cash drawer | Missing | Browser receipt printing is not a native hardware integration. |
| Automatic USB/serial scale and tare | Missing | Current manual/keyboard reading is not a driver. |
| Dedicated scanner/global barcode routing | Partial | Keyboard entry exists; HID/serial/camera and full carrier decoding remain. |
| Parcel dimensioner | Missing | Device, protocol and measurement acceptance. |
| Fragile/custom text/barcode label maker | Existing/partial | Independent 4 × 6 handling text templates and optional firmware Code 128 ZPL for a verified ZD421. Browser preview is approximate; browser printing is text-only. Physical output/scanning unverified; process-memory attempt tracking is not durable print audit. |
| Existing PDF/image/ZPL label import | Missing | Preview/print path must not buy postage or damage barcode geometry. |
| Customer-facing display/idle branding | Existing/partial | Register opens a same-origin browser display for retail items, totals and paid receipt. Move it to a second monitor; no payment, signature or kiosk control and no full idle-media system. |
| Electronic form signing | Partial | Optional pickup signature is bound to local custody; general agreement/forms signing, official submissions and legal acceptance remain outside this module. |
| Self-service kiosk | Missing | Restricted UI, customer payments, device health, safe recovery and unattended custody. |
| Parcel lockers/electronic locks | Missing | Tested hardware access controls and audit trail. |

## Administration and platform

| Capability | Current status | Remaining dependency or boundary |
| --- | --- | --- |
| Manager lock/protected settings | Existing | Staff initials are not authenticated identities. |
| Individual staff users/permissions | Missing | Authentication, roles, session locking and audit attribution. |
| Employee time clock | Missing | Local shift/break/edit/payroll report module. |
| Local shipping reports/CSV | Existing/partial | Estimated, staff-reported and carrier-confirmed costs remain distinguished. |
| Full sales/tender/tax reporting | Existing/partial | Date-range saved sales, cash/check, tax, refunds, source provenance, low stock and unfulfilled paid shipping with CSV export. No full accounting/payroll/shift reconciliation suite. |
| Encrypted portable backup/staged restore | Existing | Optional daily backup only runs while the service runs; an off-PC destination is still needed. |
| Backup coverage for new register/mail-services files | Existing/local | Protected register journals and mail-service state participate in archive validation/staged restore. Restore acceptance and an off-PC copy remain store responsibilities. |
| Multiple networked registers | Missing | Current loopback-only design needs deliberate authentication/concurrency/storage changes. |
| Cloud/multi-store sync | Missing by design | Optional infrastructure and explicit data-sharing rules required. |
| General plugin framework | Missing | Browser helper is not a plugin host. |
| Configurable branding/dark mode/keypads/shortcuts | Partial | Main counter is readable; wider settings/tooling remain. |
| Languages/units/country locales | Partial | Primarily US-origin English/imperial. |
| Setup readiness checklist/diagnostics | Partial | Connection status and physical printer test exist; complete readiness checks remain. |
| Product CSV import/export | Existing/local | Manager template/export, strict validation and add/update preview before save; matches ID/barcode, preserves omitted items and checks catalog/stock concurrency. 128 KiB/500 CSV rows, 500 saved items. No guessed tax changes. |
| Other data import/migration | Partial | Reporting exports exist; bulk customer/mailbox/prior-system history import remains. |
| Automatic Windows software/data updates | Missing | Provider rate calls are not a full updater or maintained postal/news catalog. |
| Customer mobile address QR handoff | Missing | Must be independently designed; no dependency on PostalPoint's private app/protocol. |

## Local deployment and growth limits

The hosted preview demonstrates layout/manual calculation and does not access local protected APIs or keys. The Windows app is loopback-only and per Windows user. Real account, card, notification and physical hardware acceptance are distinct from isolated software tests.

A measured Windows startup with 500 saved sales and 1,501 protected register events took 10.4 seconds. Register history is replayed at startup, so growing history increases cost; compaction and large-store load acceptance remain work. This is a measured snapshot, not a production throughput or startup guarantee.

## Source evidence and meaningful differences

Public primary sources reviewed:

- https://postalpoint.app/features
- https://postalpoint.app/faq
- https://postalpoint.app/plugins
- https://postalpoint.app/posts/mailbox-management-software
- https://docs.postalpoint.app/screens/ship/
- https://docs.postalpoint.app/screens/dropoff/
- https://docs.postalpoint.app/screens/home/
- https://docs.postalpoint.app/screens/systemmenu/
- https://docs.postalpoint.app/setup/settings/
- https://docs.postalpoint.app/setup/supported_hardware/
- https://dev.postalpoint.app/next/
- https://dev.postalpoint.app/next/Plugin%20API/pos/
- https://about.usps.com/forms/ps1583.pdf
- https://pe.usps.com/text/dmm300/508.htm

PostalPoint's published shipping instructions describe purchasing a label before proceeding to Checkout. ShipSimple deliberately preserves this user's payment-before-postage requirement. PostalPoint's FAQ also places recurring carrier pickup scheduling outside the application; it should not become a parity claim.

PostalPoint's marketing and manual differ about some stamp-printer arrangements. Actual provider and printer documentation plus physical acceptance determine what ShipSimple may claim.

An official Form 1583 reference, expiry reminder or scanned signature does not establish full CMRA compliance. Current USPS requirements include the agency's own procedures and registration-database obligations. No USPS form submission, identity-document upload or automatic compliance certification is implemented by the local checklist.

## Acceptance before store use

Each module needs its own real-world acceptance: live own-account rates, a store-reviewed paid-sale-to-postage workflow, purchased/recovered original labels and complete Zebra output. Card payment/refund, scale hardware and delivered notifications remain unavailable until separately implemented, connected and accepted. Test fixtures must remain clearly identified. Unsupported or unconnected features must stay unavailable or state exactly what remains manual. See [2.0 verification](Validation-Report-2.0.md); no production account purchase or physical printer acceptance was performed during implementation.
