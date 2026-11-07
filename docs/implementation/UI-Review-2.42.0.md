# Counter UI review — 2.42.0

This review focuses on a person learning computers while serving customers. A successful screen makes the next action obvious, keeps unfinished work, and offers a clear way back. Visual polish alone is insufficient.

## Shared rules

- Use the saved store theme, clear text labels and recognizable task icons together.
- Keep controls comfortably spaced, with visible keyboard focus and readable large text.
- Give one scroll area responsibility for each long list. Keep its heading and relevant actions visible.
- Keep money, totals and the action that records payment distinct from search, scanning and navigation.
- Keep the current employee and register visible. Changing employee must not discard a sale or typed payment details.
- Preserve live form nodes when changing Settings topics. Navigating away cancels a tool that is still loading.
- Every setup task explains what it changes and returns to the guide. Optional tasks and unfinished details must be labeled honestly.

## Findings and implementation

| Area | Finding | Change |
| --- | --- | --- |
| Header | Employee information stacked above both access buttons, using unnecessary height. Narrow layouts stranded Find anything on its own row. | Align desktop identity and employee controls; arrange narrow search and cart shortcuts together without overlapping click targets. |
| Shipping counter | Address cards competed with an empty register sale. Shipping price and payment occupied separate cards with repeated headings. | Give addresses the full first row; group original shipping price and payment controls in one card. Hide the empty register card and distinguish a real register sale from the shipping amount before tax. |
| Settings | Unrelated destinations shared category icons; order followed insertion; changing topic required repeated Back steps. | Distinct task icons, deliberate topic order and a direct topic selector with All settings. Original form nodes and search remain intact. |
| Older tools | Icon margins, button gaps and tab borders varied between menus. | Shared screen-only geometry for named legacy actions and tab groups; quantity controls, keypad and product tiles retain their own layouts. |
| Legacy menus | Wrapped tabs/actions had unequal heights; history actions touched; older exits and report shortcuts used inconsistent shapes. | Balance tabs and action rows, give history actions a real gap, and use consistent outlined exits and date shortcuts. Keep the workspace footer opaque and flush with its dialog. |
| Settings dead ends | One advanced rate page hid its real select; retired counter shortcuts produced an empty page. | Expose the original rate control inside Settings and retire the duplicate shortcut page while retaining its live navigation nodes. |
| Empty helper page | A relocated carrier note left an empty old disclosure in Settings. | Retire only genuinely empty disclosures; retain populated help and the original working Browser helper action under Carrier website tools. |
| Narrow workspaces | Customer tabs and search used uneven space; stacked package actions touched. | Match tab heights, give customer search the available width and separate package actions. |
| Employee identity | Returns offered employee switching without clearly naming the current employee. | Show the current employee in Returns and update it when employees switch, using the existing identity state. |
| Address captions | A state/province caption wrapped and staggered the town fields. | Use State, Province or Region for the selected country while retaining the full accessible field description and original input. |
| Package measurements | A wide monitor still gave each box a narrow column; weight and size competed in one row. | Put packed weight above dimensions inside each box so complete numeric values and unit labels fit. |
| Store setup | Store address, contacts and PIN fields read as one long form. Step status was ambiguous. Finish later implied it saved unfinished fields. | Group related fields; label current/saved/optional steps; name the next destination; retain the explicit unfinished-field choice. |
| Joining a store | Joining another register looked like another general setup button. | Give joining a store a distinct explanation of shared records and this register's own equipment. |
| Register | A viewport-based cap could reduce the cart list to 110 pixels. Scanning confirmation could retain an old total. | Redesign the sale workspace around the item list, reachable scrolling and current totals; remove the historical total from scan feedback. |
| Small register sales | A tall sale-list grid stretched one or two item rows and separated their name, price and quantity controls. | Pack item rows at the start of the list while keeping the full list height available for longer sales. |
| Switching employee | Hidden register updates could clamp a saved scroll position to zero. | Restore a visible row and its offset only when the register is open; keep typed payment fields and the existing sale binding. |

## Verification boundary

Run the actual application in disposable fixtures, including long sales, employee changes, setup, Settings navigation, light/dark themes and large text. Record results separately from this design intent. Existing live carrier, physical scale/printer, card-payment and real-store acceptance are not established by a UI review. Do not replace or reset an installed store to demonstrate these changes.
