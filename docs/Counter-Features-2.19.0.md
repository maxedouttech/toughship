# ShipSimple 2.19.0 — everyday ease of use

The existing design and familiar daily screens remain. This release removes extra steps and corrects wording and navigation found during a browser walkthrough.

## Faster daily work

- Choose the top **Current sale** cart to open that exact sale in Register directly. The on-screen cart still shows the saved items and total.
- **Help & practice** keeps four clear daily-task cards and working buttons for shipping, returns, Register and mailboxes. Changing shipping modes no longer replaces them with older shipping-only instructions.
- Saved sender and recipient searches are clearly optional, with shorter placeholders. A blank shipment asks staff to choose a shipping price instead of suggesting label-printer setup when the printer is already ready.
- **Prepaid drop-offs** is available in More tools. This restores access to the existing outgoing-package receiving screen. It puts box count, shipping company and label scans first, with optional customer/reference details in their own section. The signed-in employee is used without retyping initials. A new drop-off starts with one box rather than copying a previous outgoing shipment's box count.
- Return receipt and next-customer actions appear before optional printing and packing fees. Staff can preview an existing return label without searching below the scan form.
- The retail-item editor keeps **Save** and **Cancel** reachable while scrolling, with room for validation and unfinished-change messages. Barcode sticker wording is consistent between the list and editor.
- An inventory access check no longer blocks barcode creation or item/category/import saves when an employee is signed in and the owner has unlocked settings. These actions still require current owner access; a locked or expired owner session cannot save inventory changes.
- Mailbox rental-price Save and Back return to mailbox setup when opened there, instead of unexpectedly jumping to the mailbox wall. Rental-period descriptions reflect the store's manual renewal workflow.
- Item reports accept an exact full barcode, including leading zeros, or a complete unique item name. Partial or ambiguous names still require staff to choose the intended item.
- **Time clock** has one consistent name; employee changes use **Switch employee**. Sign-in and clocking in or out remain separate.

## What stays protected

Opening a cart or guide does not pay a sale. Existing price, tax, stock, employee, ownership and paid-label checks remain. Unfinished-sale transfer and employee-switch protections from 2.18 remain; each register keeps its own drawer and approved Zebra. Report lookup and navigation do not change sales, stock or drawer balances.

The walkthrough uses disposable data and simulated devices. Real carrier accounts, physical printers, cash drawers and store Wi-Fi still need acceptance on the store PCs. See [validation](Validation-Report-2.19.0.md) for the verified scope.
