# ShipSimple 2.26.2 validation

The UI release checks passed **1973/1973 Node tests** and **148/148 browser assertions**, with no failed or skipped Node tests. Browser evidence separates **107 actual workflow checks** from **41 checks with controlled hardware inputs**. No physical device acceptance is claimed.

Forty-five checks use production bootstrap, real Windows DPAPI stores and default employee identity requirements. They cover first employee save, automatic PIN handoff, wrong PIN and Back, Prices & tax after real sign-in, two previously saved employees with sign-in disabled, Finish later, owner settings, visible store-check navigation, closing and resuming setup. Register setup from the store-check window returns to the employee prerequisite when needed. Actual concurrent settings updates and owner expiry test recovery without duplicate employees or retained PINs. Joining a store creates no replacement store.

Sixty-two existing sign-in checks cover identity, owner restrictions, wrong PINs, lock, switching employees and unfinished work. Unrelated synthetic business and financial records remain unchanged.

Fifteen actual-app checks use controlled Windows printer inventory. They verify owner discovery before employee setup, locked denial, automatic loading, supported and unsupported queues, resolution and driver explanations, refresh and help. A read-only run on the development PC returned six actual Windows queues, with no Zebra attached and no print job submitted.

Twenty-six actual-app checks use the real USB client/parser and controlled WebHID input. They cover the chooser, altered report IDs/bit positions, separate box readings, consumed readings, motion, zero, overload, stale data, unplug/reconnect, employee lock/switch, removed boxes and narrow layout. Forty-six Node checks exercise descriptors, units, status and client races. The store's Mettler scale and Zebra were not physically tested here.

Evidence: output/setup262-actual-checks.json, output/signin262-actual-checks.json, output/setup262-printer-actual-checks.json, output/usb-scale262-controlled-checks.json and output/setup262-full-node.log. Only final passing cohorts contribute to counts; repeated package acceptance is not counted again. Owned browsers, servers, ports and temporary protected stores are cleaned up. No live carrier, card terminal, real sale, email or physical print is used.

The Windows ZIP is independently checked for complete source parity, safe paths, private-data exclusion, signed bundled runtime and exact hashes. First-run checks repeat against an independent ZIP extraction. Guarded installation preserves encrypted records, saved sales and drawer state. Final package, installation and private-deployment evidence is recorded separately.
