# Shared Windows registers in one store

This guide describes ordinary sharing with one main PC. For automatic takeover, also follow [Keep the store running](Automatic-Store-Backup.md). With automatic backup enabled, the two designated PCs use checked store copies and a separate third device; ordinary disconnect and connection-replacement instructions below do not apply to those designated PCs.

ShipSimple supports one main Windows PC and additional paired Windows PCs, up to 16 registers in one store. Each counter keeps its own Zebra ZD421 and counted cash drawer. Real PC installation, carrier accounts and physical hardware acceptance are still required before store use. Automated tests use isolated records and simulated printers; they do not prove a real label printed or a drawer opened.

## The everyday counter

Open ShipSimple from its desktop shortcut on each PC. Every browser uses `http://127.0.0.1:4173/`; staff do not type a network address. The counter shows its saved register name and signed-in employee. Inventory, customers, mailbox rentals, incoming packages, paid receipts and shipment history come from the main PC. Each unfinished sale has one current register; each cash drawer is counted separately.

Keep the main PC on while the store is open. If the second PC cannot reach it, reconnect before continuing. There is no offline sale or label-purchase queue. Reconnecting does not repeat a sale or buy another label. A saved payment or uncertain printer result must be checked before another attempt.

## First-time owner setup

1. Update both PCs to the same release. Keep the existing store records on the main PC. The second PC must have no meaningful local store records; joining is refused when it would hide a separate existing store.
2. On the main PC, open **Store settings → Staff & registers → Add or rename registers** and unlock owner access. Add employee names and PINs first if asked. Then choose the store's Wi-Fi or Ethernet connection and **Make this the main register**. Staff access is required for sharing. Count and close an earlier unassigned drawer before enabling the connection.
3. Approve the private Windows store connection when requested. This creates the narrowly scoped application rule; it does not require a public internet port or router port forwarding. Do not change router settings for this setup.
4. Choose **Create connection file**. This one action downloads **ShipSimple-connect-Register-2.txt**, normally into Downloads. Copy that small file to an owner-controlled USB drive. On the second PC choose **Register setup → Open connection file** and open the transferred file within five minutes. The empty second-PC setup also offers a direct connection option. No long code needs to be typed. Copy/paste is available inside **Copy-and-paste option** when the PCs have a configured shared clipboard. If the first reply is interrupted, use **Finish connection** for that pending pairing, or disconnect Register 2 on the main PC and create a fresh connection file.
5. At each register, choose **Set up this Zebra**. Select that PC's installed Zebra ZD421 ZPL queue and its matching 203 or 300 DPI resolution, use 4 × 6 inch stock, and print one test label. Check the full border, size and clarity, then confirm that physical test. Approval belongs to that PC's selected queue, driver, port and resolution. Changing that binding requires a fresh test; an older approval without a saved binding also needs one fresh physical test. The second printer does not inherit the main printer's approval. Existing carrier and format limits still apply; some shipping connections require 203 DPI.
6. At each register, open and count its own cash drawer before cash sales. Drawer totals and closeout records are separate. Physical drawer opening is manual: no compatible receipt-printer/drawer driver or drawer model has been confirmed.

Use the same private store Wi-Fi or Ethernet network on both PCs. Guest Wi-Fi can prevent the PCs from reaching each other. In Windows, the store connection must use the Private network profile for the scoped firewall rule.

Device pairing authorizes the PC, not a person. Staff still use their own PIN. To replace a PC, disconnect its pairing on the main PC and create a fresh code. A connection code does not copy the main store into a second database.

If Windows approval is unfinished, choose **Allow Windows connection**. If the shared listener cannot start, the main PC explains that Register 2 cannot connect yet. A failed connection check never claims the second PC is connected. Repair controls stay tucked away while the connection is healthy.

## Shared lists without lost typing

Inventory and idle mailbox/package lists refresh from the main store. Open editors keep unfinished text, signature strokes and the current field. **Show latest details** makes a peer change visible without silently replacing a draft. A changed Register price or tax requires an explicit total review before payment, while the typed cash remains. A mailbox charge paid at the other counter opens the original receipt instead of collecting payment twice.

Storewide reports remain shared. Choose a register to narrow totals and count each physical drawer separately. Turning off sharing later does not combine earlier Register 2 cash with the main drawer or rewrite old financial records.

## Where records and printing live

The main PC owns protected business records, carrier credentials, price quotes, payment proofs, stock changes and carrier purchases. Writes remain serialized there. The existing store-wide carrier purchase/uncertainty hold remains authoritative; this release does not claim parallel carrier purchases or bypass a hold for another register.

The second PC runs a local loopback connector. It forwards business requests over pinned HTTPS to the approved main PC. The private device credential stays inside the Windows process and is not exposed to browser requests. The hub assigns the register identity from its paired device; a browser field or header cannot choose another register. The hub listens only on the chosen private store interface, using the configured private HTTPS port. Device expiry and revocation are checked again before protected actions.

Each PC enumerates and uses only its own installed Zebra queue. A durable hub print task binds the original request, source label hash, register, paired device generation, printer binding revision, queue name, driver, port and resolution. The second PC's connector receives only its authorized tasks. Its local protected journal records the start before entering Windows. The final source/payment/operator check remains on the hub, and local printer identity is checked immediately before spooling.

A task is reported as queued only after Windows returns an actual print-job ID. Enqueueing at the hub is not a successful print. Windows acceptance still requires a staff check of the physical label. For multiple boxes, each original label has its own saved task and queue result. Carrier purchases remain linked to the original paid shipment and its register. Historical shipments without a register remain main-register work; old records are not assigned a guessed register.

Print and pairing state are protected outside the business backup tree under the Windows user's sibling `ShipSimple-Network` directory. Hub print state uses `print-hub`; a paired PC's journal is separated by hub certificate identity and device ID under `print-client`. Business records and backups remain on the main PC. Copying encrypted files or a Windows user profile is not the supported way to add another register.

## An interrupted print or connection

Nothing automatically prints a second copy after an uncertain Windows result. A connector restart converts an interrupted start/spool into a queue-check state. A hub restart cancels unstarted tasks and quarantines tasks already authorized to start. A lost acknowledgement retries only the same saved result, not the Windows print call. Changing the selected driver or port, losing fresh printer inventory, device revocation, store recovery or a global purchase hold prevents new unauthorized starts.

Check the correct register's physical printer and Windows queue. Open the saved shipment or label, verify the original result and use the explicit reviewed reprint action if another copy is needed. Repeated requests for that same reviewed copy retain their original identity. Untracked postage retains its stricter owner review and original-not-used requirements.

Disconnecting a PC, turning off sharing or resetting a restored store cancels unstarted tasks and flags work that may already have reached Windows. Printing already handed to Windows cannot be recalled by disconnecting a PC. Do not delete a journal or pairing directory to make an uncertain label retry.

A restored business backup requires the existing store/carrier recovery review and fresh register pairing. It does not restore old printer tasks as new automatic jobs. Maintain the owner's encrypted off-PC backup routine for the main store.

## Acceptance before the store uses two registers

Complete these checks on the actual two PCs, using the selected store network and physical devices:

- Separate staff sessions, unfinished sales, drawer opening counts, cash/check payments and drawer closeouts; correct register on receipts and reports.
- Concurrent attempts to sell the final stock item or pay the same mailbox/invoice/shipment charge; one committed payment and stock reduction, with a clear result at the other counter.
- Sender/recipient entry, saved addresses, box presets, two boxes, the configured shipping markup, paid shipment preparation and a permitted live carrier purchase at each register.
- One physical 4 × 6 test at each Zebra, then correct label-to-box mapping and the explicit physical-label confirmation. Test the actual USB or Bluetooth Windows queue used in the store.
- Lost payment replies, lost print acknowledgements, interrupted Windows spooling, hub/client restart, cable/Wi-Fi loss, device revocation, expired pairing and restored-backup review. Confirm that no sale, label purchase or uncertain print repeats automatically.
- Stock/mailbox refresh while another person types, with no cursor jump or silently changed service selection.

Cash drawer hardware integration and receipt-printer control remain unconfigured until the models and supported drivers are identified and tested. Automated tests, the presence of Wi-Fi and two browser tabs are not physical two-register acceptance.

## Connection recovery

If the main PC’s store-network address changes, use **Two registers → Connection help → Update main register connection**, then create a new connection file and open it at Register 2. Disconnect an expired or replaced Register 2 before pairing its replacement. Replacement pairing requires a fresh staff sign-in and that PC's own Zebra test.

If Windows cannot read the protected connection file, ShipSimple opens only a repair screen and refuses business actions. **Keep old file & repair connection** preserves the original protected file and requires the existing owner PIN when this PC has a store. Set up the main connection and pair again afterwards. This repair never merges separate stores or repeats a queued payment or print.
