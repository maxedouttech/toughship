# ToughShip v1.0.1 · Build 3.7.1 validation

## Windows release identity

The two packaged launcher names, `ToughShip.exe` and `windows/ShipSimple.exe`, passed their native self-check. Their files had the same SHA-256, Windows file version 3.7.1.0 and product version 1.0.1.

## Automated verification

The bundled Windows runtime passed 4202/4202 Node tests with zero failures, cancellations or skips. The release runner verified the application, tests and QA tooling stayed identical throughout the run.

The UI release checks passed. The retail-comparison workflow completed 50/50 browser assertions across test registers. These included 27 ordinary workflow checks and 23 controlled conditions covering access changes and reporting. The tests checked that unrelated records and device settings remained intact.

Preflight checked release identity, package contents, the runtime signature and syntax in 712 production files. Twelve focused Windows, launcher and update-lifecycle tests also passed.

## Store trial

Use test mode on the store PCs to check each register’s physical drawer, scale, receipt printer, label printer and payment reader. Local software tests exercise simulated equipment and providers. A store trial also needs a backup restored on a separate PC and a handoff during a main-PC restart.
