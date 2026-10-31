# ShipSimple 2.25.3 validation

The targeted patch checks passed **51/51 Node tests** and **35/35 browser assertions**, with no failed or skipped Node tests. All browser assertions exercise the actual application with required employee PINs and a disposable memory store. The signed bundled Windows Node v24.22.1 runtime was used.

The final complete frozen-source browser run verifies five distinct full-tile colors in both light and dark themes, written statuses and accessible renewal dates, the legend above the map, the seven-day explanation and renewal-soon filter, 1/7/8-day boundaries, overdue and payment priority, and inactive mailbox behavior. Filtering preserves physical positions and dims nonmatching boxes, including inactive ones. Hover keeps the status clear and keyboard focus remains visible. Available mailboxes open the correct new-rental form; occupied ones open their existing rental. The legend and map fit inside a narrow large-text dialog.

Measured status-label contrast was at least 6.44:1 in light mode and 7.45:1 in dark mode. Mailbox-number contrast was at least 8.75:1 in light mode and 7.45:1 in dark mode. The shared button theme consumes mailbox-local color tokens, so it retains the full status colors without changing other screens. Early visual attempts identified a theme override and a filtered inactive-opacity conflict; these were fixed before the final passing run.

Rentals, subscriptions, payments, saved work, inventory, drawers and shipment records stayed unchanged. Tested source hashes stayed stable, and the owned QA browser/server closed. No carrier, external service, email, physical printer or saved wall-layout write was used. Evidence: output/playwright/mailbox253-summary.json, mailbox253-light.png and mailbox253-dark.png.

Existing Node regressions cover mailbox-wall statuses and local calendar dates, payment-proof safety, shared mailbox operations, mailbox setup/changes, employee identity, HTTP security and Windows runtime/launcher behavior. Evidence: output/mailbox253-focused-node.log. Rental, subscription, payment and date policies were not changed.

This small patch does not repeat the full historical 2.25.0 workflow suite. Independent archive/source/runtime checks and installed-store preservation are recorded separately in output/release-2.25.3-final.json after completion.
