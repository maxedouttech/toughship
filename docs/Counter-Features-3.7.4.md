# ToughShip v1.0.4 · Windows build 3.7.4

## Shipping dimensional weight

- Updated USPS dimensional weight estimates in **Smart Box Fitter** and on the **Ship → Boxes** / packing bench work slip to match USPS DMM 283: round each box side up to the next whole inch before checking whether volume exceeds 1 cubic foot (`1,728 in³`), then divide by **139** instead of the retired **166** divisor (for example, a `16 × 12 × 10` inch box estimates **14 lb** instead of **12 lb**).
- Live carrier quotes from EasyPost or carrier websites were unaffected; this aligns ToughShip's counter estimates and AI assistant reference docs with current USPS rules.

## Documentation and AI assistant kit

- Added the **ToughShip & EasyPost AI Expert Agent Kit** (`docs/ai-agent/`) with a system prompt, seven focused Markdown knowledge files, desktop agent instructions (`AGENTS.md` / `SKILL.md`), and verification prompts.
- Refreshed the repository README to lead with the core Register POS and shipping workflow before the optional walk-in kiosk.

## Updating a register

Use the same Windows account and follow the [update guide](https://github.com/maxedouttech/toughship/blob/v1.0.4/docs/App-Updates.md). After updating, open a saved record and verify your printers and payment setup before serving customers.
