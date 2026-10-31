# ShipSimple 2.26.1 validation

The UI release checks passed **1921/1921 Node tests** and **135/135 browser assertions**. There were no failed, cancelled or skipped Node tests. All browser assertions use actual app screens and production authentication; none are simulated client boundaries.

The regression uses the bundled signed Windows runtime, production app bootstrap and an isolated, initially nonexistent protected store. It does not reuse the staff-disabled in-memory fixtures that missed the first-start defect.

## New Windows PC

Forty-three browser checks verify the default required employee policy, automatic welcome, first-register and join choices, small-screen layout, empty/mismatched PIN protection, actual Windows DPAPI saves, employee creation and enablement, personal PIN sign-in, and the first register tax settings form. Owner unlock never impersonates an employee or authorizes a sale without that employee's identity.

The protected store is closed and reopened to test interrupted setup. Private store details stay hidden until owner unlock. Finish later and Escape have a clear recovery action before store creation. The guided employee PIN screen clears secrets on Back and Escape; the ordinary locked screen remains protected. Chromium accessibility and keyboard focus checks cover the employee setup window alongside normal actionability-checked clicks. Choosing Join existing store creates no replacement store or owner PIN.

## Existing store

Sixty-two sign-in checks cover owner and employee PINs, incorrect credentials, keypad controls, lock and employee switching, and preservation of unfinished register work. Thirty settings checks cover existing categories and search, unsaved form preservation, owner restrictions, navigation and responsive layouts. Unrelated synthetic store records remain unchanged.

Evidence is retained in output/playwright/startup261-summary.json, output/startup261-actual-checks.json, output/signin225-actual-checks.json and output/ui226-settings-actual-checks.json. The full Node result is output/startup261-full-node.log. Owned QA browsers, servers, ports and temporary protected stores are cleaned up. Distribution validation repeats the new-PC cohort against the extracted Windows package; archive, installed-store preservation and private deployment results are recorded separately.

No live carrier account, payment terminal, email, real customer transaction or physical print is used in this hotfix test.
