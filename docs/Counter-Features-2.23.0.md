# ShipSimple 2.23.0 — your store, postage and package care

## A familiar counter

ShipSimple uses the company name and receipt logo already saved in the store. They appear on the PIN screen and counter header. An owner can choose a shared accent and an optional short welcome in **Store settings → Company name, logo & store colors**. Company details and receipt art still have one saved source. Screen size and dark mode remain preferences on each PC. The main task buttons have equal sizing and form readable rows on narrower screens.

## Postage prices

**Postage prices** opens a searchable USPS retail reference: stamped and metered letters, postcards, large envelopes, domestic flat-rate packaging, selected extra services and international 1 oz letters. It shows the effective date and last successful check. Eligible postage rows also show the store shipping guide using the existing pricing rule, normally 20%, exactly once. Extra-service fees are shown separately. The guide does not alter catalog stamp prices, add a charge, create an actual carrier quote or buy postage.

The bundled reference is USPS **Notice 123, effective October 4, 2026**. The Windows app checks the fixed official page in the background when its saved guide is more than a day old, retains its old copy if the page cannot be verified, and holds a future edition until its effective store date. A visible warning identifies an old or failed check. A page-layout change requires review; prices are never inferred from an unrecognized table. FedEx, UPS and DHL prices still require the actual package/account quote.

Source: [USPS Notice 123](https://pe.usps.com/text/dmm300/Notice123.htm). PostalPoint's [published home-screen guide](https://docs.postalpoint.app/screens/home/) was used only to understand the requested retail-reference feature; ShipSimple implementation and art are original.

## Contents and customs

A clear contents check separates ordinary goods, items requiring review, and uncertainty. Restricted or unknown answers and obvious hazardous descriptions stop automatic rates and purchases. The ordinary-parcel confirmation reuses the explicit ordinary choice. This is a screening aid, not carrier approval for hazardous materials.

The customs worksheet keeps item quantities, values, weights and manufacturing countries for each original box, with exact dollar totals and useful copy controls. Specific-description hints avoid vague descriptions such as “gift.” Export details require shipper review; no tariff classification, exemption, filing or duties are guessed. Military and unsupported territory routes point to the carrier's own process because the current automatic worksheet cannot represent all route requirements.

Official reference links are built into the workflow: [DOT contents screening](https://www.transportation.gov/check-the-box), [USPS domestic restrictions](https://www.usps.com/ship/shipping-restrictions.htm), [USPS international restrictions](https://www.usps.com/international/shipping-restrictions.htm), [USPS customs forms](https://www.usps.com/international/customs-forms.htm), [DMM 608](https://pe.usps.com/text/dmm300/608.htm), [DMM 703](https://pe.usps.com/text/dmm300/703.htm), [Census Schedule B](https://www.census.gov/foreign-trade/schedules/b/index.html), [export regulations](https://www.census.gov/foreign-trade/regulations/index.html), [FedEx dangerous goods](https://www.fedex.com/en-us/service-guide/dangerous-goods/how-to-ship.html), [UPS hazardous materials](https://www.ups.com/us/en/support/shipping-support/shipping-special-care-regulated-items/hazardous-materials-guide), [DHL restrictions](https://express-resource.dhl.com/onboarding-prohibited-and-restricted-items.html), and [EasyPost customs](https://docs.easypost.com/docs/customs-infos).

## Merchandise price tags

In **Items and stock**, choose a saved product and **Print price tag**. Choose the sticker size, number of copies and whether to include its saved scannable barcode. The tag uses the actual saved product name and price with a dollar sign. Barcode number and bars appear together when enabled. A changed catalog revision or price needs fresh review. Plain price tags work without a barcode. Small stock labels remain separate from 4 × 6 shipping labels. Verify the actual stock, printer output and a sample scan before a batch.

## Reprint and cancel unused postage

Open the saved shipment to choose only the original boxes needing replacement labels. Review the Windows queue and confirm the copies belong to those same boxes. ShipSimple reuses saved original label data and tracking; it does not purchase again. The original register and its own tested Zebra remain required. Repeated requests with the same exact request identity do not spool more copies. Labels already recorded as handed over cannot be reprinted through this tool.

Unused-postage cancellation requires owner access, a reason, all original boxes unused and still in the store, old printed labels removed, and the original account checked. EasyPost additionally requires fresh verified pre-transit status for every tracked box, even if optional tracking updates are off. Unknown tracking is not eligibility. Website labels must be cancelled in the account that created them. Automatic refunds for untracked USPS letter/flat postage are not supported. No request automatically refunds a customer, restocks goods, or promises carrier credit. Pending and unknown outcomes stay pending and do not automatically resubmit.

Carrier policies govern eligibility and timing: [EasyPost refund guide](https://support.easypost.com/hc/en-us/articles/360044353831-Refunds), [USPS via EasyPost](https://support.easypost.com/hc/en-us/articles/17409498201869-USPS-Support-and-FAQs), [refund API](https://docs.easypost.com/docs/refunds). Check the original account for final approval and actual billing.

## Packages here and carrier pickup

**Packages here** combines original receiving, return and mailbox records into a searchable shared board. Each physical box keeps its tracking number, customer, shelf and stage. Customer holds are distinct from outgoing carrier packages. A purchased or printed label alone does not prove custody. **Check in saved labels** creates and links a receiving record only after a physical review and refuses tracking already in another active custody record.

**Carrier pickup** lists eligible outgoing boxes, supports a reviewed multi-record handover, and records the authenticated employee and physical register. Duplicate replies reuse the original immutable pickup record. Source records are updated together; an employee switch, stale source, voided label, revoked register or incomplete label group stops the save. Original return and mailbox records remain the source of truth, so a linked box is not counted twice.

“Staff handed to carrier” records the store's handover. It does not claim a carrier acceptance scan. Carrier scans remain available through the existing tracking tools where connected; carrier paperwork remains a separate task. No pickup is booked with a carrier merely by recording handover.

## Shared store and acceptance

Appearance, package records and pickup batches use the existing protected shared store and backup paths. Catalog tags use the saved shared item; each physical register retains its own drawer and Zebra. No new live account, real purchase, cancellation, customer email or physical print is required for isolated software tests. Real carrier accounts, physical Zebra samples, scanner samples and store-PC commissioning still need their normal acceptance checks. The existing automatic store-backup system remains opt-in and needs its independent third device; this release does not silently enable it.
