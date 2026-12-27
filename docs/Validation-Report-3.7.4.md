# ToughShip v1.0.4 · Windows build 3.7.4 validation

## Windows launchers

Both `ToughShip.exe` and `windows/ToughShip.exe` passed their native self-check. Their SHA-256 hashes match. Both report Windows file version 3.7.4.0 and product version 1.0.4.

## Automated checks

The bundled Windows runtime passed 4270/4270 Node tests with zero failures, cancellations or skips. The validation runner compared the application, tests and QA tooling before and after execution.

The UI release checks passed with 105/105 browser assertions. The total includes 18 controlled checks.

| Workflow | Standard | Controlled | Total |
| --- | ---: | ---: | ---: |
| Packaging and box fitting | 34 | 0 | 34 |
| Bill and coin worksheet across registers | 23 | 18 | 41 |
| Catalog barcodes and supplier imports | 30 | 0 | 30 |

An additional standalone Box Fitter browser review passed 12/12 checks with memory-only records.

The browser runs used isolated test data. The cash worksheet checks also confirmed that another drawer, device settings and print queues were preserved.

## Before using the update at a store

Save open work and keep a recent encrypted backup. Confirm a restore on a spare PC. Check the scale, printers, drawer, payment reader and carrier accounts on the intended registers. The automated runs did not perform live transactions or exercise physical hardware.

[Download and signing details](https://github.com/maxedouttech/toughship/releases/tag/v1.0.4) · [Counter changes](https://github.com/maxedouttech/toughship/blob/v1.0.4/docs/Counter-Features-3.7.4.md)
