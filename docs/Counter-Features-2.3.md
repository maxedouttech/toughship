# ShipSimple 2.3 counter features

Use the same four steps: **Addresses → Boxes → Shipping options → Payment & labels**. The local Register saves payment before postage can be bought. The default shipping markup is 20%, applied once; packing is added once. Owner setup and occasional tools stay outside those steps.

## Friendly visual cues

Clear line illustrations identify each work area, sender/recipient, parcel, envelope, pouch, tube, weight, size, packing and common actions. Every icon keeps its existing plain-text label. Box numbering, keyboard focus, large controls and light/dark choices remain. Decorative icons do not become extra keyboard stops or appear on printed documents. Dark packing panels and secondary buttons use readable dark surfaces.

## Practice without accounts or equipment

Open **Quick guide → Open practice workspace**. It opens a separate local tab with sample contacts, two unequal boxes, sample FedEx/UPS prices, pretend cash/check payments and sample label previews. Follow the same payment checks as the real counter. Every sample label says **PRACTICE ONLY / NOT VALID POSTAGE**.

Practice uses temporary memory, a separate session and a separate local address. It does not copy real customers or account settings, connect to carriers, send email, purchase postage or contact a printer. Real connections, browser-helper workflows and protected restore are blocked. **Close practice** discards its temporary records. Stopping the local ShipSimple service also ends practice. Closing just the browser tab keeps it until the two-hour session limit; use Close practice to discard it immediately. The original counter tab stays available.

## Faster address entry

US ZIP codes and complete Canadian postal codes can fill city and state/province from the bundled GeoNames list without internet or an account. More than one city requires a choice. Manually entered city/state values stay for review. This list does not verify a street address, postal deliverability or eligibility. Optional online street suggestions and connected delivery-address checks remain separate owner choices.

## Store labels

Open **Labels & product import → Make a store label**. Staff select a saved design, preview it and deliberately print one copy. The owner can add, remove, reorder and resize text, a store logo, separators and Code 39 barcodes. Store labels always identify themselves as **not postage**. Saved layouts, revisions and print attempts are protected locally. An uncertain Windows queue result requires review before another copy; software tests do not establish physical scanning or output.

## Saved carrier-stock codes

The owner can map a barcode on actual carrier packaging to an approved exact carrier packaging name and the measured outside size. Scanning it for a selected box fills that size and packaging choice, preserves the entered weight and requires staff to check the actual stock before prices. It does not guess flat-rate eligibility, service, handling charges or packing charges. Dormant optional carriers cannot be applied. Existing ordinary saved box sizes still work.

## Already-stamped mail

Open **Labels & product import → Postage still needed**. Enter the full current **USPS retail** postage checked for this one piece, then the value/count of each kind of stamp already attached. The result shows the exact remaining amount and any overage. Forever/unpriced stamps require their current value checked today; no rate table is guessed. Do not enter an API account cost or marked-up customer charge. This temporary calculator does not buy postage, change a cart, give a refund or confirm postal acceptance. Closing it clears its entries.

## Customer messages

Open **Customers & invoices → Customer messages**. The owner connects an existing supported public SMTP server, verifies it and explicitly approves fixed receipt, invoice, package, rental-renewal and delivery templates. Sending is off by default. Both source-specific permission and the current saved source are checked. Saving a contact does not grant email permission.

Staff review the recipient and message, queue it and send it. Optional automatic templates require separate owner approval. The protected outbox records attempts and provider responses before another action is allowed. An uncertain SMTP result requires owner reconciliation; it is never automatically resent. Shipping updates require a checked supported carrier tracking status. No SMS, bulk marketing, attachments or payment-card collection is provided. A provider accepting an email does not prove delivery. Restoring a backup disables sending and automatic templates until reviewed again.

## Mailbox tools

**Store setup → Prepare a mailbox Form 1583 draft** fills reviewed details on the official USPS June 2024 two-page form. It keeps immutable protected drafts and the exact official source. The owner reviews legal names, addresses and ID choices; ambiguous names and addresses are not silently parsed. Signatures, signature dates and notary sections stay blank. No raw ID images are stored. Unsupported characters or overlong fields require correction instead of truncation.

This is a **working draft pending signatures and review**. It does not notarize, submit, certify CMRA compliance or complete the store's identification process. Use a normal Letter-size printer for the form; it is not a Zebra shipping label.

**Store setup → Check mailbox ID review dates** lists each saved primary/address ID date separately as expired, due soon, missing, explicitly no expiry or unchecked. Choose a review date and look-ahead period, and export a private owner CSV if needed. The report contains no ID numbers/images and is an administrative reminder, not a legal conclusion.

## Carrier paperwork

Open **Shipment history → Prepare carrier paperwork**. Eligible automatic FedEx/UPS shipments must have the original saved paid receipt, every original tracking/label association and completed physical-label/document checks. A group uses one carrier account, store origin and ship date. Creating paperwork and requesting a pickup quote require explicit review and owner-enabled access; both are off initially.

Returned carrier documents stay with their original records. Interrupted creation recovers the original remote object instead of repeating a request. Actual carrier/account support can differ. A pickup inquiry can return available charges; it does **not book or pay for pickup**. A local custody sheet is not carrier acceptance. Untracked postage and website-only shipments are excluded.

## Optional USPS and DHL

FedEx/UPS remain the everyday defaults. In owner EasyPost setup, explicitly select an eligible store-owned USPS or DHL Express account and enable that carrier. The app does not substitute provider discount/Wallet accounts or enroll the owner. Applicable account terms, resale eligibility and fees still need confirmation.

DHL uses true multi-piece requests for supported unequal boxes. USPS is limited to one supported domestic piece in this path; separate postage is not fabricated by cloning or multiplying a label. Approved packaging choices require the actual physical stock. Supported Certified Mail/electronic return-receipt options require explicit physical-preparation review and matching returned service/options; they do not provide a postal counter postmark or establish acceptance.

Plain eligible First-Class letters/large envelopes have a dedicated **No tracking included** path. This is separate from ordinary tracked parcels before payment. It retains the original individual postage image/reference and an exact monochrome 203-DPI 4 × 6 representation, without resizing, cropping or adding branding over postage. Other sizes, colors, antialiasing or unsupported responses retain a recovery hold; they are never silently altered or purchased again. The owner must physically accept this exact postage/printer path before enabling it. Reprinting requires owner access, checking the queue, confirming the original is spoiled or destroyed and has never been used and recording a reason. Do not use duplicate postage. No bulk/stamp-sheet cloning or Label Broker redemption is provided.

## Bookkeeper files

Open **Store setup → Download records for the bookkeeper**. Select dates, optionally include recorded employee time, review counts/control totals and download the bounded ZIP. It contains joined sales, original refunds, tenders, tax snapshots, invoice installments/balances, till/cash movement, shipping-cost references and stock-receiving details with a data dictionary.

Invoice payments already included in sales are marked with their original IDs. Carrier quotes, purchase responses and staff-entered costs stay separate. Received-stock cost is not a supplier payment. Current stock is a capture snapshot, not reconstructed period-end inventory. These are read-only raw records: no accounting journal, cash/accrual/tax method, bank reconciliation, payroll or live accounting posting is assumed. Email credentials, ID forms/images, customer street addresses and shipping-label files are excluded. Keep these owner files private.

## Existing work and remaining acceptance

The register, split cash/check, discounts, refunds, counted till, invoices, service pricing, supplier orders, receiving, mailbox rentals/renewals/forwarding, consented contact migration, handling/imported labels, time clock, second-screen customer display and encrypted backups remain available. The [coverage inventory](PostalPoint-Feature-Coverage.md) records precise boundaries.

Real card payments/saved cards/automatic card renewals need an identified processor and terminal. Carrier account access, resale pricing, actual purchases/recovery/refunds, SMTP delivery and physical USB/Bluetooth/Zebra output still require store acceptance. Freight, third-party billing, military/territory/HAZMAT workflows, full offline street data, bulk postage, direct carrier claim submission, networked/multi-store registers and general hardware drivers are not complete integrations. No software test establishes those capabilities.
