# ShipSimple 2.36.0 source checkpoint

This is an unreleased development checkpoint. No 2.36 Windows installer was distributed or installed. The running installation and download remain 2.35.0 while the next recovery group is integrated.

The exact checkpoint passed **2,217/2,217 Node tests**. Nineteen source-bound browser suites passed **1,202 assertions**. The separate protected-draft browser workflow also passed **33/33 assertions**, including seven controlled cases, but the current release-evidence verifier accepts memory-only fixtures and cannot yet admit its disposable encrypted-disk fixture. Those 33 assertions are not included in the accepted aggregate. The verifier must gain an explicit, independently checked temporary-disk isolation contract before the combined release can pass.

The work adds encrypted private shipment/import drafts, acknowledged-save status, revision and editing-access conflicts, original import receipts, current-preview rebuild, employee privacy, deliberate owner handover, and exact saved-shipment references. Corrected rows, removed rows and partial editors survive acknowledged recovery. Prices remain reference text until reviewed, and no restored approval, payment or purchase executes automatically.

The broad run also verified that switching employees hides private addresses, the original employee can resume them with apartment approval still required, and full-history maintenance does not invent an unsaved-shipment warning. Old import tests now exercise protected recovery rather than relying on in-window DOM retention.

All validation used synthetic records, fake external adapters, owned temporary listeners and isolated protected test directories. No customer payment, carrier purchase, email or physical print occurred. The actual store was not used for test fixtures.

Windows DPAPI reopen and independent-key materialization are software evidence. A different Windows-PC/user cold recovery, real account eligibility, actual equipment, network failover and novice-operator acceptance remain separate checks. The application has no configured publisher signing identity.

Current evidence is retained under `output/release236-checkpoint/`; earlier preparation cohorts are superseded. The next combined source requires fresh complete verification before packaging, installation or publication.
