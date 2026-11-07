# ShipSimple 2.43.0 preview verification

The UI release checks passed. The release verifier accepted 3972/3972 Node tests and 42/42 browser assertions. The Node suite had zero failed, skipped or cancelled tests. The browser checks included 39 workflow checks and 3 controlled cases.

The executable source was `8599f1bcdae61bbdc6384c9f3c32717dbd633b42`. The controlled Square tests cover pairing and Sandbox separation, lost checkout responses, ambiguous cancellation, a changed payment amount, a pending checkout across protected-journal reopen, cash and stock protection, and one receipt after Square verifies payment. A two-box shipping fixture confirms that payment is required and that a Square refund blocks automatic postage. Bookkeeping exports reconcile the card amount independently of cash.

The fixture results use simulated Square responses. A real Square Sandbox account, a physical Square Terminal and a live payment still need store acceptance. Try this preview with a separate test Windows profile or spare register. See [Square Terminal setup](Square-Terminal.md).
