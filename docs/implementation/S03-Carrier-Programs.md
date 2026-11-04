# S03 — location-specific carrier program records

Status: implemented for owner records and pre-purchase shortcuts; explicit partial scope below. Baseline `1b8abe03ee036f01423fac5a9448b1c32dbb8ed8`, isolated branch `work/carrier-profiles-s03`. No version, live store, installer or production changes.

## Counter behavior

Store settings → Shipping → **Carrier programs & approvals** opens one owner screen. FedEx, UPS, USPS and DHL each have separate entries for selling shipping, shipping software/website, drop-off scanning, QR returns and hold for pickup. Every entry starts **Unknown**. An approved entry is always called **Owner-recorded approval**; it needs an approved program/system and a reference, without passwords. The server records the current employee, register and time.

The record belongs to the physical address saved in store settings. Changing that address marks the latest record **Needs review** and removes its optional approved shortcut. Earlier locations, names, references, request IDs and review dates remain immutable. Branding/contact changes do not silently change the physical-location fingerprint. Reaffirming a moved location requires an explicit owner review.

This screen records the owner's evidence. It neither verifies a carrier approval nor grants program, API, shipping, return-network or automation permissions. Existing shipping connections and active-carrier choices are unchanged. Unknown programs continue through existing guidance.

## Vetted source and portal boundary

The [official FASC automation guide](https://fascnet.com/application/about_fasc/shipping_automations.php) describes approved automation, RetailShip access supplied by approval email, and separate approval for hold-at-location service. A FASC login alone is not sufficient evidence of every program. The [official FedEx FASC page](https://www.fedex.com/en-us/shipping/fedex-authorized-ship-center.html) describes that location program.

Only exact listed official HTTPS origins are eligible for a shortcut. The parser rejects embedded credentials, explicit ports, paths, queries, fragments, look-alike hosts and guessed RetailShip subdomains. Links use literal carrier/FASCnet names, `noopener noreferrer`, and open only on the operator's click. They do not log in, fill fields, redeem a QR code, purchase, or print.

**RetailShip's exact launch origin remains unverified and unavailable.** The screen says to use the link in the approval email. An owner may record RetailShip or another approved desktop program as evidence without creating a launch button. The existing FASCnet login shortcut remains available as that literal public destination.

Only new shipment website links and FedEx QR-return guidance consume the reviewed shortcuts. Saved website guides, paid/uncertain shipments, recovery, voids and reprints keep their original destination logic. Saved website-guide portal snapshots and corresponding validator changes are deferred; this checkpoint must not be described as that broader capability.

## Protected source

`carrier-capabilities/state.protected.json`, format `shipsimple-carrier-capabilities-v1`, contains a strict versioned append-only revision list. Its independent budgets are **1 MiB clear data and 500 original revisions**. No deletion, rollover or limit increase is implemented. Capacity/advice distinguishes an absent family from populated data and keeps the standard owner capacity-review action.

Every save requires global revision CAS and a request UUID. Replaying the same request and source fingerprint returns the original record; changed content under that request is rejected. Another register's newer review produces Show latest record. Unconfirmed save replies offer Check original saved result; there is no automatic resubmission. Validation/conflict errors keep the operator's unsaved form values until they explicitly load the latest record.

At main API entry, before the first lazy service/body/gate await, the request captures employee/PIN generation, owner lease/credential epoch, logical and physical station, and authoritative store-location fingerprint. These checks run again through protected encryption and after the actual continuity native lock, immediately before rename. A committed original is retained if authority ends after rename; late disclosure is rejected separately, and a fresh authorized receipt lookup recovers the original UUID.

The family uses the same strict portable backup and continuity scanner/envelope validator. Portable graph validation requires every historical owner staff ID to exist in the original staff family, including inactive employees. Normal backup, independent-key staged restore and continuity preserve all original approval rows. Normal restore owner/notification/key/printer review policies remain in force.

## UI and test boundaries

The owner dialog uses existing theme variables/icons, explicit Save button activation, labels, keyboard focus and fixed visible Close. Scanner Enter cannot submit approvals. Five rows collapse to one column on narrow screens. Geometry/hit tests cover the first editable control, full status wording, no horizontal clipping and Close after scrolling.

Busy views mask immediately on employee, owner or station change. Old success/error/finally handlers are generation-owned; a late response cannot refill or unlock a new view. Public shipping shortcuts refresh separately and fail back to existing guided destinations. FedEx QR guidance reads the current shared record when opened, so another register’s newly unapproved program does not depend on a cached banner. Automatic shortcut GETs are passive: they do not touch employee idle time or trigger continuity capture; explicit review saves announce their own shared change domain. They do not expose approval references or employee names to ordinary counter users.

Tests use synthetic accounts, independent random-key encrypted temporary files, three genuine loopback TLS registers and station-local fake queues. The shared fixture preloads three explicit fake setup labels; S03 performs no extra queue job, postage purchase, postage print, drawer action, carrier-account call or customer message. This is software evidence, not approval or real-store hardware acceptance.

See `S03-Carrier-Programs-Verification.json` for exact checks, hashes, runner and independently checked temporary-root removal. No claim that the whole remaining audit is complete is made.
