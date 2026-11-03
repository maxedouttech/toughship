# ShipSimple 2.33.0 — keep shared counter work moving

## Favorites and unfinished sales

Favorites stay with their register. They use the shared product list, current prices and available items. Moving a sale keeps the receiving register's favorites, printer and cash drawer.

Back to sale checks the saved sale before showing payment controls. If another register moved or paid it, ShipSimple opens the appropriate saved state. Returning to an earlier local sale restores its typed cash, item search and other entry fields when its contents and ownership still match. Cash typed at one physical drawer never becomes the cash entry at another drawer.

A payment reply arriving after an employee changes sign-in cannot continue that earlier employee's automatic shipping task. The saved payment is recovered through its original receipt, without charging again. Each completed sale records the employee and physical register that completed it.

## Find anything

Find shows who is signed in and provides Switch employee and Lock register. Search results stay available while browsing. Protected searches and import previews no longer announce false shared-record changes. A genuine relevant record change leaves the result buttons in place and offers Find to refresh; opening a match loads its current saved details. An open recipient detail clears for a fresh search. Another register's time-clock or appearance change leaves the matches alone.

Delayed results and record-opening messages are tied to the original search and sign-in, including signing in again as the same employee. They cannot repopulate the previous employee's results after a switch.

## Import recovery

When inventory changes during a review, **Review latest inventory** keeps row corrections and removals and checks them against current saved items. Review the current stock and prices again before saving. An uncertain save checks the original result instead of creating another import.

Locking hides private import details. The original employee can return, unlock Store setup and choose **Resume your import**. Corrections and the selected contacts file remain in that window's memory; another employee does not see them. Fresh review is required. These unfinished import files are not transferred between registers or saved through closing the browser or restarting the PC. Saved inventory and contacts remain shared.

If employee sign-in ends while an import is above Store settings, the employee PIN screen appears directly. First-time setup still uses its normal guide.

The validation report records the completed software checks. Real Windows equipment, business accounts and store-network acceptance remain supervised store-trial steps.
