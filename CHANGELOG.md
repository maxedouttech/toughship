# ToughShip changelog

GitHub downloads use the **public version**. The app and its validation reports also show the **build number**.

## v1.0.4 · build 3.7.4 · December 27, 2026

- Updated USPS dimensional weight estimates in Smart Box Fitter, live box metrics, and packing bench slips to match USPS DMM 283 (round each side up to the next whole inch first, then apply divisor 139 over 1,728 in³ instead of the retired 166 divisor).
- Added the ToughShip & EasyPost AI Expert Agent Kit (`docs/ai-agent/`) for ChatGPT Custom GPTs, Claude Projects, Gemini Gems, and desktop agents, and updated the README to lead with the Register POS and shipping counter workflow.

[Release and downloads](https://github.com/maxedouttech/toughship/releases/tag/v1.0.4) · [Counter changes](docs/Counter-Features-3.7.4.md) · [Validation report](docs/Validation-Report-3.7.4.md)

## v1.0.3 · build 3.7.3 · December 11, 2026

- The Windows ZIP opens to a ToughShip folder. Both launchers, the setup wizard and the quick-start guide use the same name.
- New reports, receipts and backup downloads use ToughShip branding. Existing store profiles and backups remain supported.
- The [interactive counter demo](https://toughship.io/demo) lets you practice a cash sale, shipping, drop-offs, mailbox pickup and drawer closing.

[Release and downloads](https://github.com/maxedouttech/toughship/releases/tag/v1.0.3) · [Counter changes](docs/Counter-Features-3.7.3.md) · [Validation report](docs/Validation-Report-3.7.3.md)

## v1.0.2 · build 3.7.2 · December 11, 2026

- Compare delivery addresses side by side, spot missing apartment numbers and apply a box recommendation while keeping the packed weight.
- Correct a single carrier pickup scan without clearing the checklist. Check the saved result after an interrupted customer pickup before handing over packages.
- Review case quantities before saving extra barcodes. At closing, compare the bill and coin totals with the typed drawer count.
- Check the recipient and hold age before preparing mailbox reminders. Changing ID report filters clears the old results and downloads.

[Release and downloads](https://github.com/maxedouttech/toughship/releases/tag/v1.0.2) · [Counter changes](docs/Counter-Features-3.7.2.md) · [Validation report](docs/Validation-Report-3.7.2.md)

## v1.0.1 · build 3.7.1 · December 9, 2026

- Move an unfinished sale between registers, finish it under the signed-in employee, and reprint the completed receipt without taking payment again. Cash and check have separate amount fields for split payments.
- Review changes to an existing item's price or quantity before importing inventory. Reopen older mailbox forwarding requests and check which packages are still held.
- Switching employees closes the outgoing employee's private views. Backup restoration and spare registers apply the same checks to protected records.

This build passed 4,202 automated tests and 50 browser checks. A separate two-register demo completed a two-box shipment and retail sale with one simulated payment, then reprinted the receipt. Hardware and live-account checks are part of the store trial. [Release and downloads](https://github.com/maxedouttech/toughship/releases/tag/v1.0.1) · [Validation report](docs/Validation-Report-3.7.1.md)

## v1.0.0 · build 3.7.0

The first public ToughShip release introduced the ToughShip branding, Windows installer and GitHub update checks. It retained the existing storage paths for existing installations and included Windows label, receipt and drawer routing. [Release and downloads](https://github.com/maxedouttech/toughship/releases/tag/v1.0.0) · [Build notes](docs/Counter-Features-3.7.0.md)

## Earlier builds

These numbers refer to development builds. Use the [current guides](docs/README.md) for operating instructions.

| Build | Changes and historical notes |
| --- | --- |
| 3.6.0–3.6.4 | [EasyPost service selection](docs/Counter-Features-3.6.0.md), [tools menu](docs/Counter-Features-3.6.1.md), [Quick Jump](docs/Counter-Features-3.6.2.md), [Back navigation](docs/Counter-Features-3.6.3.md), and [workspace layout](docs/Counter-Features-3.6.4.md). |
| 3.5.0–3.5.1 | [Closing checklist and saved shipments](docs/Counter-Features-3.5.0.md), followed by [register quick services](docs/Counter-Features-3.5.1.md). |
| 3.3.0–3.4.0 | [Guided counter tasks](docs/Counter-Features-3.3.0.md), [workspace refinements](docs/Counter-Features-3.3.1.md), and [retail catalog photos and icons](docs/Counter-Features-3.4.0.md). |
| 3.0.0–3.2.0 | [Counter navigation, scanning and walk-in queue](docs/Counter-Features-3.0.0.md), [split payments and receipt routing](docs/Counter-Features-3.1.0.md), and [customer display and mailbox renewals](docs/Counter-Features-3.2.0.md). |
| 2.x | Earlier builds introduced shared registers, mailbox rentals, shipping and retail workflows. Later additions included [multi-carrier drop-offs and accounting exports](docs/Counter-Features-2.46.0.md), [the Windows tray launcher](docs/Counter-Features-2.50.0.md), and [print layouts](docs/Counter-Features-2.54.0.md). |
