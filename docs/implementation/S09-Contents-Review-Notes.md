# S09: keep original contents-review notes

This change adds a small handoff for uncertain or restricted contents. It keeps the original shipment on screen, including every box, and gives experienced staff the facts and unanswered questions. A saved case is a private review record. It never records package custody, classifies dangerous goods, approves shipping or buys postage.

## Counter flow

1. When the existing contents screen needs review, choose **Needs experienced staff**.
2. Check the original shipment details, add each box's reported condition and unanswered questions, then choose **Save review notes**.
3. Return with **Back to shipment**, or open the same saved case from another signed-in register.
4. An owner may record what was checked: ordinary clarification, a supported customer referral, or refusal. Owner unlock returns to that same saved case.
5. **Print customer instructions** deliberately opens the local browser print dialog. The sheet always says **PACKAGE NOT ACCEPTED. NO POSTAGE BOUGHT.**

The owner decision is a note. It grants no carrier-program or dangerous-goods authority. Ordinary clarification asks staff to start and review a fresh shipment through the unchanged contents/customs checks. No case is copied back over the unfinished shipment. There is no hazard-label action, carrier submission, automatic quote, purchase, native print queue, email or other send action here.

Ordinary clarification is unavailable when the original screening explicitly marks restricted contents, a restricted category is selected, or a box is marked damaged/recalled or leaking/hot. The model and API reject that contradiction; the screen explains the restriction and offers referral or refusal. An unknown/not-checked case may retain a clarification note, labelled **fresh shipment needed**. It still grants no acceptance or shipping permission and keeps all original facts.

Original internal facts and later review notes are separate. Customer instructions omit the internal decision basis. The printed reference identifies a review case; it is not a financial receipt or proof of custody.

## Preserve originals and recover the right result

The append-only protected family is contents-reviews/state.protected.json, format shipsimple-contents-reviews-v1. Each original case retains the sender and recipient typing, route, every raw box measurement, customs entries, original uncertain contents answers, per-box condition, questions, actual employee and register, store-location fingerprint, and the original public S03 carrier-program snapshot. Owner approval references are not copied.

Later owner notes have their own immutable IDs and link to the exact preceding case revision and original-facts fingerprint. Global and per-case revisions prevent two registers from overwriting each other. An exact request-ID replay returns its original result; changed content cannot reuse that ID. No old record is rolled off or silently dropped.

If a save's reply is interrupted, the screen offers **Check original saved result**. That lookup is read-only. It does not retry a save. A native commit remains saved under its original IDs and employee if sign-in changes immediately after acceptance; its private reply is withheld and a newly authorized read can recover the exact result.

Saved case facts, lists, original request receipts and customer instructions remain available under fresh authorization if the current S03 source cannot be opened. Case/context reads then report **source unavailable**, with no substitute Unknown or Approved profile. New cases and decisions are blocked until the complete original carrier-program history is recovered. Exact accepted request replays remain recoverable. Backup/continuity graph validation still requires the original staff and carrier-program lineage.

Unsaved typing is kept only in this browser window, by original employee. Switching employees immediately hides private fields and print material, including while a request is busy. The original employee may explicitly continue their own in-window notes. An app/browser restart can lose this unsaved typing; accepted cases are durable protected records. No contacts or review text are stored in localStorage or sessionStorage.

## Authority and supported capacity

The main API captures the original employee/PIN generation, role, permission-policy revision, owner lease/credential epoch when needed, physical/logical register and location before its first body/service await. Reads recheck before private output. New writes recheck source, actor and owner through encryption and the final continuity-native rename. Checks after an accepted native commit restrict disclosure without undoing the known result.

Existing signed-in counter permission can create/read cases. Existing owner permission is required to append decision notes. No new job grants are introduced. S03 statuses stay **Unknown** or **Owner-recorded approval**; a website login or FASC membership does not establish dangerous-goods permission.

Supported bounds are enforced before publication:

- 4 MiB serialized UTF-8 JSON for the whole protected history.
- 200 original cases and 500 total immutable events.
- 32 KiB serialized UTF-8 JSON per original facts record, with up to 20 boxes.
- Existing strict R12 customs typing bounds; no quote, payment, approval, acceptance or label metadata.

The byte bound can be reached before the case/event counts. Explicit capacity errors keep every earlier original. Capacity reporting measures actual created cases separately from later notes and keeps an absent family unmeasured. Backups, continuity and replacement-PC staged restore retain this family and validate its source links; the ordinary recovery-review stop remains in force after restore.

## Official guidance, checked 2026-11-04

The UI links to these primary sources. Its short notes direct staff to check the exact item, condition and route. They do not implement a classification or mailability engine.

- [FedEx Authorized ShipCenter](https://www.fedex.com/en-us/shipping/fedex-authorized-ship-center.html): FedEx identifies dangerous-goods/hazardous-material restrictions at pack-and-ship FASC locations.
- [UPS hazardous-materials guide](https://www.ups.com/us/en/support/shipping-support/shipping-special-care-regulated-items/hazardous-materials-guide): exact commodity, route, applicable exceptions, agreements and approved preparation matter.
- [USPS Publication 52, Class 9](https://pe.usps.com/text/pub52/pub52c3_028.htm): conditions, preparation and route affect battery and other Class 9 mailability.
- [DHL Express: What can I ship?](https://www.dhl.com/us-en/home/express/help-and-support/frequently-asked-questions/getting-started/what-can-i-ship.html): restricted items may require prior review or approval for the exact shipment.

## Verification and remaining acceptance

See S09-Contents-Review-Notes-Verification.json for the final source-bound software evidence. The scoped fixture uses synthetic customer data, protected disposable storage, three real loopback-TLS register clients and fake native boundaries. It never uses the running store, real carrier accounts, external links, physical printers or cash drawers.

The browser checks the actual controls, multi-box original facts, cross-register conflicts, lost accepted replies, employee/PIN changes, deliberate local print preparation, owner handoff and narrow-screen geometry. It does not claim a physical receipt was printed, a carrier accepted the goods, a trained person classified an item, or a real failover/promotion was commissioned.

This isolated feature does not activate cold financial storage, change a financial format, alter shipping/payment/printing guards, increase limits, replace saved website workflows, or finish the remaining audit.
