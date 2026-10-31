# ShipSimple 2.25.0 — clearer discounts and employee sign-in

## Give an item a discount

In Register, choose **Discount** beside This sale, then choose the item. Each eligible item also has its own direct Discount button. Choose **$ off each item** or **% off**, enter the amount or use a percentage shortcut, and choose a simple reason. Review the new price, quantity-aware savings and customer total before Apply. **Remove discount** restores the original item price without typing zero.

Discounts apply to each unit of the selected retail item or one-time service, before tax. A line with three items includes the same approved discount on each of the three items. A percentage is calculated once from the original unit price and saved as fixed cents; changing a percentage replaces the previous discount instead of stacking it. Currency uses integer cents with exact half-up rounding. The preview and server use the same arithmetic, while the server independently verifies the current original price, catalog, tax and cart revision.

The existing supervisor/owner catalog permissions still apply. Ordinary staff can see where discounts are found and request the existing owner approval. An employee switch or expired approval requires fresh review; an old editor never silently applies under another person. Shipping, its associated packing, postage and linked mailbox/invoice charges keep their exact required payment. These controls discount a selected item, not an arbitrary total across protected services. Entirely free register transactions remain outside the current payment flow.

The sale summary and customer receipt show savings clearly while charging the reduced total only once. Paid receipts, returns and item reports retain the original approved amounts. Internal reasons and approval identities remain in store audit records rather than on the customer receipt. Exact retries do not add another discount, receipt or stock movement. Unpaid sale handoff preserves the approved discount while payment is attributed to the employee and physical register that complete it.

## A friendlier entrance

The PIN screen now separates the saved company branding and a simple counter illustration from the sign-in form. Choose your name and enter your PIN using the keyboard or the large on-screen number pad, then choose Sign in. Clear and Delete affect only the PIN. Choosing another employee clears the previous PIN; opening owner setup also clears it. PINs remain masked and are not stored in browser storage. Signing in remains separate from clocking in or out.

**Manage employees** is a quiet owner link beneath sign-in, with an Owner PIN required note. It opens the existing protected employee setup. The time-clock screen uses a matching **Manage employees & hours** link. New stores retain the guided employee-PIN setup path. Existing employee access, lock/switch behavior, saved company art, register identity and unfinished sales are retained.

The layout adapts to smaller windows and dark mode while keeping the same labels and controls. No external images, sign-in provider, new account or card connection is added. Each register keeps its own drawer and Zebra, and the separately downloaded offline address reference remains outside app releases and store backups.
