# ShipSimple 2.42.1 verification

The UI release checks passed. The release verifier accepted 3944/3944 Node tests and 709/709 browser assertions. The browser total includes 669 workflow and layout checks and 40 controlled cases.

The execution source is `2e9415f5785e5c08bbb0e77d371d38d8e6520210`. The current Node and browser runs bind the executable source, tests, bundled runtime, and browser toolchain. The Node suite had zero failed, skipped, or cancelled tests. This release uses fresh results for version 2.42.1.

The version-specific checks cover the counter layout, postal-code-first address entry, shipping and payment, pickup recovery, package-list retry, staff reporting permissions, and register drawer and scale workflows. The browser tests run the actual app with disposable stores and controlled device or service inputs where needed.

Separate walkthroughs passed 111 setup checks, 37 returns checks, and 45 branding and postage checks. Their results are outside the formal 709 browser total. The branding and postage walkthrough waited for the Settings window to finish closing before the next owner unlock. This isolates a timing race in the earlier test sequence without changing the app.

The independent archive audit and the extracted first-launch walkthrough are separate package checks. Use the included [Windows Quick Start](Windows-Quick-Start.txt) before installing on a store PC. Store acceptance includes actual carrier accounts, payment arrangements, network connections, and physical equipment.
