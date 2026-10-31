# Standard packaging catalog

Official US sources checked October 28, 2026. The installed catalog contains 100 package choices. It is a reference to published packaging, not a claim that every store stocks every item. No box purchase price, shipping price, packed weight, stock count or markup is taken from these sources.

The data and each row's source, date and dimension basis are in `dist/standard-packaging-catalog.mjs`. The list is available immediately on each package, without creating store presets. Existing measured store presets remain the quickest way to reuse stock whose outside dimensions the owner has checked.

## How measurements are used

Selecting a standard package fills its available published dimensions as editable starting values. Staff check the packed outside size and correct it when needed. The catalog retains whether its source explicitly identifies outside dimensions; an unspecified published size is not represented as a verified outside measurement. Published inside dimensions are not used to fill shipping measurements.

For envelopes and mailers with only two published dimensions, Length and Width fill automatically, Height clears, and the cursor moves to Height for the packed thickness. If no published size is available, all three measurements clear. Missing dimensions are never guessed or carried over from the previous package.

Actual packed weight and contents value are not supplied or changed by the catalog. Every selection invalidates previous prices. The actual carrier-package confirmation is reset when a different product is chosen. Choosing an ordinary store box resets any prior branded classification. A new same-size box copies dimensions only; it starts as an own box with blank weight and no carrier-package approval.

## Ordinary store stock

These are measured ordinary packages. Buying a box from a carrier's retail store does not make it that carrier's proprietary packaging or select a flat-rate product.

| Source | Included choices | Published measurement basis |
| --- | --- | --- |
| [The UPS Store: Moving Boxes & Supplies](https://www.theupsstore.com/pack-ship/moving-boxes-supplies) | All 21 sizes in the published standard-box list | Unspecified; reference only |
| [FedEx Office: Boxes for Packing, Shipping & Moving](https://www.fedex.com/en-us/shipping/packing/supplies/boxes.html) | All 17 listed standard sizes and eight fixed-size specialty cartons: golf, bike, guitar, TV and laptop | Unspecified; reference only |
| [USPS ReadyPost medium carton](https://store.usps.com/store/product/readypost-medium-mailing-cartons-P_843061) | Medium mailing carton | Approximate / unspecified; reference only |
| [USPS ReadyPost small bubble mailer](https://store.usps.com/store/product/shipping-supplies/readypost-small-bubble-mailers-P_843063), [large bubble mailer](https://store.usps.com/store/product/readypost-large-bubble-mailers-P_843068) | Two ordinary bubble mailers | Reference only; packed thickness required |

The ReadyPost mailer choices use the existing measured-envelope workflow, which requires staff review of its additional-handling request. They do not claim letter-postage eligibility.

## Carrier supplied packaging

The catalog uses the application's exact existing carrier-package codes, so a USPS Flat Rate box cannot become an ordinary own-box quote. A similar plain box does not qualify. Staff must check the actual matching carrier package. Enabled carrier connections, eligible services, destination, weight and physical requirements still apply.

| Official source | Included choices | Measurement handling |
| --- | --- | --- |
| [FedEx US packaging table](https://www.fedex.com/en-us/shipping/one-rate.html) | Envelope variants, extra-small through extra-large box variants, Pak variants, Tube | The US table does not identify outside measurements; reference only |
| [UPS WorldShip package types](https://www.ups.com/worldshiphelp/WSA/ENG/AppHelp/mergedProjects/CORE/Codes/Package_Type_Codes.htm) | Express small/medium/large, Letter, Pak, Tube, 10 kg and 25 kg boxes | Reference only; no outside basis is stated |
| [USPS Flat Rate quick reference](https://pe.usps.com/text/dmm100/flat-rate-reference.htm) | Ordinary Priority Mail and Priority Mail Express Flat Rate envelopes; small, both medium forms and large Flat Rate boxes | Available published sizes prefill; box measurements explicitly labelled outside retain that provenance |

The FedEx source supplies package sizes; its advertised shipping prices are not imported. The current provider request retains the existing exclusion of inferred FedEx One Rate eligibility. UPS express, tube and kilogram packaging retains carrier restrictions; the catalog does not make it available for Ground or automatically request UPS Simple Rate.

USPS-produced Flat Rate packages must close within their normal folds. No local flat fee is manufactured. The provider returns the store's eligible price.

## Measured USPS Priority Mail packaging

These are not Flat Rate packages. Each linked product's Specifications section explicitly identifies the outside measurements used by the catalog.

| Product source | Catalog family / provider policy |
| --- | --- |
| [Small Box](https://store.usps.com/store/product/priority-mail-small-box-P_O_1096L) | `PriorityMailBox`; measured Priority Mail |
| [Medium Cube-Shaped Box](https://store.usps.com/store/product/priority-mail-medium-cube-shaped-box-P_O_BOX4) | `PriorityMailBox`; measured Priority Mail |
| [Large Box](https://store.usps.com/store/product/priority-mail-large-box-P_O_BOX7) | `PriorityMailBox`; measured Priority Mail |
| [Side-Loading Medium Box](https://store.usps.com/store/product/priority-mail-box-1092-P_O_1092) | `PriorityMailBox`; measured Priority Mail |
| [Side-Loading Large Box](https://store.usps.com/store/product/priority-mail-side-loading-large-box-P_O_1095) | `PriorityMailBox`; measured Priority Mail |
| [Shoe Box](https://store.usps.com/store/product/priority-mail-shoe-box-P_0_SHOEBOX) | `PriorityMailBox`; measured Priority Mail |
| [Express Medium Box](https://store.usps.com/store/product/priority-mail-express-medium-box-P_EMBOX1) | `ExpressMailBox`; measured Priority Mail Express |
| [Express Side-Loading Medium Box](https://store.usps.com/store/product/priority-mail-express-side-loading-medium-box-P_O_1093) | `ExpressMailBox`; measured Priority Mail Express |
| [Dual-use Small Tube Box](https://store.usps.com/store/product/dual-use-priority-mailpriority-mail-express-small-tube-box-P_O_1098S) | Two explicit choices, one for each service family; check the prepared side |

[Priority Mail Poly Envelope](https://store.usps.com/store/product/priority-mail-tyvek-envelopes-P_EP_14) and the [USPS envelope catalog](https://store.usps.com/store/shipping-supplies/boxes/envelopes/_/N-yz4qdpZzlq46u) also provide references for the non-flat poly and Express window envelopes. Their published Length and Width prefill; staff check the filled outside measurements and enter the actual packed thickness.

`PriorityMailBox` and `ExpressMailBox` are application allowlist aliases, not EasyPost predefined-package names. Their requests send actual dimensions and weight, retain the reviewed carrier choice in the immutable quote proof, and filter both prices and purchase to exact supported domestic Priority or Express services. Ground Advantage is not offered for these packages. Native direct adapters still refuse unsupported branded classification rather than sending it as own packaging.

USPS automatic international and grouped multi-box purchases remain unsupported. This catalog does not enable a carrier account, change the USPS opt-in, or expand a mailing workflow. Staff use the existing individual-package or carrier-site workflow where required. Payment remains required before label purchase and every physical label still needs staff review.

## Scope and maintenance

This is the commonly published general-purpose US catalog, not every SKU ever manufactured. It excludes retired products, prepaid-postage inventory, destination-specific military promotions, cold-chain or cremated-remains kits, and art-box item-capacity / variable-length measurements that do not establish a fixed shipping container. Specialty or restricted contents require their own supported shipping workflow.

Availability varies by location. Actual cartons may differ by manufacturing generation, assembly, overfilling or modification. Staff check the actual package before shipping. To refresh a row, recheck its official US source, retain the inside/outside distinction, update the source date, and rerun the catalog, service-family, multi-box and checkout checks. Never add cached postage prices or empty-box weight as packed weight.
