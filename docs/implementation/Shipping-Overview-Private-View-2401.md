# Shipping overview original private view

Maintenance-only child of `73e3764`. The only production edit is
`dist/shipping-overview-ui.mjs`. Report calculation, API authorization, source
storage, CSV content, permissions, version and release files are unchanged.
The separate R01 bounded-reader conversion is not included.

## Confirmed problem and behavior

An accepted report reply was held while another authorized employee signed in
under the same owner lease. The original UI kept the old busy report mounted.
That exact old UI file is byte-identical at the maintenance base and the
original reproduction's base (`11b0978`), SHA256
`e5f705f377f07ae374e8e9e30d5d0fd6db30e106c82393dea22adbd2153028e5`.
The baseline had 11 passing assertions, the reproduced masking failure, and a
completed identity-checked browser/store lifecycle; it is not a passing proof.

The workspace now binds each explicit opening to the shared private-view
identity: employee/PIN generation, role/policy/capabilities, owner lease and
credential epoch, register and practice scope. It requires both existing owner
access and `cost_view` when granular permissions are enabled. Moving deadlines
do not create a new identity; actual employee and owner expiry still hide it.

Identity/access changes clear amounts, report data, controls and temporary CSV
URLs immediately, even during an outstanding request. Original run/epoch checks
own every response, error and finally callback. An old callback cannot repaint,
reopen or enable another employee's newer pending view. Plain date filters alone
are retained in a bounded per-employee map in this window. Explicit reopening
does not reuse a report or download approval.

After receiving a CSV, the UI performs a raw read-only `/api/session` request and
checks that returned DTO against the original view and its current identity
before creating a Blob. It never applies this reply to global connected state.
Changed or unavailable access stops the download and leaves a clear reopen
instruction. Closing/access changes revoke the temporary URL promptly. A
current original employee can still make one deliberate unchanged CSV download.

## Verification and limits

* Full bundled-runtime Node validation: **2,877/2,877**, no skips; includes 11 new
  tests running the actual UI controller through a minimal event/DOM adapter.
  They isolate employee, fresh PIN, policy, owner lease and station changes;
  failed/silent final-session checks; cost denial; filter ownership; run/finally
  ownership; and immediate URL revocation.
* Protected full-app browser validation: **34/34** (16 ordinary, 18 controlled),
  with three real paired loopback-TLS registers and pinned managed Chromium.
  Real accepted report/CSV replies are held across employee/fresh PIN/owner
  lease/policy changes, plus a newer pending view. Raw current-session failure
  and silent employee change prevent a Blob. Every register's original report
  DTO, fingerprint and CSV matches the full validated v3 oracle exactly.
* Original protected financial files, inventory, unfinished cart, clock shifts
  and station-local printer/drawer bindings remain unchanged. Zero carrier,
  postage-print, drawer, scale, email or outside effects occur. The fixture's
  three explicitly synthetic setup spools are unchanged. Narrow geometry was
  inspected at 550 pixels; Close stays reachable.
* Static independent review by the imports agent found no concrete P0/P1 in the
  UI diff. That review did not independently rerun the cohorts.

Only existing identity-checked fixture lifecycles perform cleanup. One early
pre-metadata test setup failed after enabling employee permissions invalidated
the setup session. Its diagnostic root ending `PmgVoT` is intentionally
preserved, with its identity recorded in the verification packet. Later failed
harness attempts and the passing final run completed their original verified
lifecycles. No ad hoc/manual cleanup or rejected-action retry is part of this
maintenance work.

This is software verification with synthetic data and devices, not physical
printer, card-provider, carrier-account or real-store acceptance. No installed
counter, package, production credential or release version was changed.
