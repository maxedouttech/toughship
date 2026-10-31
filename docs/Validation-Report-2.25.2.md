# ShipSimple 2.25.2 validation

The targeted patch checks passed **79/79 Node tests** and **23/23 browser assertions**, with no failures or skipped Node tests. All browser assertions exercise the actual application with required employee PINs and a disposable memory store. This patch uses the signed bundled Windows Node v24.22.1 runtime.

The actual app checks cover UPS, FedEx and ordinary store boxes; exact USPS outside sizes; envelope length/width plus blank packed thickness and Height focus; packages without listed sizes; unchanged pounds and ounces; independent Box 2 dimensions and canonical shipment data; matching carrier classes without automatic confirmation; stale-quote invalidation; disabled optional USPS; narrow layout and a new-shipment reset. Disabled-carrier proof records both the actual disabled option and identical measurements before and after the owner setting refresh.

Sales, inventory, saved work, drawers, business settings and shipment records stayed unchanged. Tested source hashes stayed stable; the owned QA browser and fixture server closed. Evidence: output/playwright/packaging252-summary.json and packaging252-autofill.png. The synthetic EasyPost fixture supplied quotes without contacting a carrier. No live account, purchase, email or physical printer was used.

Node regressions cover the standard catalog, packaging classification and carrier restrictions, EasyPost requests, measured USPS packaging, manual-price guards, box barcodes/packing charges, HTTP security and the Windows runtime/launcher. Evidence: output/packaging252-focused-node.log. Earlier partial QA attempts identified fixture configuration and sequence gaps; the final complete run passed all 23 assertions with unchanged product source.

This small patch does not repeat the full historical 2.25.0 workflow suite. Independent archive/source/runtime checks and installed-store preservation are recorded separately in output/release-2.25.2-final.json after completion. Listed nominal sizes remain editable starting values; staff check the actual packed outside measurements and enter unknown thickness.
