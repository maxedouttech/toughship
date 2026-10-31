# ShipSimple 2.28.0 validation

This release changes screen presentation and navigation. It preserves the carrier pickup service, payment and label-purchase gates, saved records, employee permissions and register-specific printer/drawer settings.

The UI release checks passed: **2017/2017 Node tests** and **548/548 browser assertions** against the final application source. The browser total contains 547 ordinary application checks and one controlled catalog-change check; that controlled check is counted once. Earlier exploratory runs, repeated replays and the separate package-startup check are excluded from this total.

| Area | Browser assertions |
| --- | ---: |
| Carrier pickup workflow | 42 |
| Pickup layout, review and keyboard confirmation | 82 |
| Packing items, prices and quantities | 71 |
| Full-screen themes and readable controls | 66 |
| Older workspaces and daily tools | 79 |
| Navigation, cart and employee controls | 208 |

Tests covered light and dark mode, standard and larger text, wide and narrow windows, multiple boxes, employee changes during pickup review, and recovery after an interrupted response. Sampled enabled text controls met at least 4.5:1 contrast. Saved cart, inventory, mailbox, financial and unrelated store records were checked for preservation in the disposable test stores.

Software verification covers the full application in disposable local test stores, with synthetic packages, employees, packing items and sales. Browser checks cover theme saves, all five store themes in light and dark mode, navigation at wide and narrow widths, pickup review and recovery, multiple boxes, packing item management and quantities, and older daily tools. The tests check saved business records and block live provider and device activity.

The Windows archive includes the same production application source and a signed bundled Node runtime. Package and installed-file comparisons check that the delivered files match the reviewed source. Installation preserves the existing protected store and unfinished work.

These are software checks. This design release does not establish new live carrier, payment-terminal, scale, physical print, barcode-scan or carrier acceptance results. The installed store’s protected data is not used as test data.
