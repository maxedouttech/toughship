# Two Windows registers in one store

Status: the user confirmed two Windows PCs, with one kept on while the store is open. The recommended design is one shared store hub. Network/register pairing is not enabled in 2.8.0; this document records the implementation plan, not a completed network installation. Each register will have its own cash drawer and Zebra printer, as confirmed by the user.

## What staff would see

Each register opens ShipSimple from its usual desktop shortcut. It shows Register 1 or Register 2. Staff sign in with their own PIN. Inventory, customers, mailbox rentals, incoming packages and shipment history belong to the store, so a change made at either register appears at both. Each register keeps its own unfinished sale and cash drawer totals. Staff do not copy files or choose which database to use.

## Recommended arrangement

Register 1 can also be the store hub; a third computer is optional. Keep the existing protected records on that Windows PC. Both counter screens connect to that one running application. A small dedicated always-on Windows host could replace the hub later without changing the operator flow. Prefer a wired connection for the hub where practical; confirm the chosen Wi-Fi allows the two PCs to communicate.

The hub runs under the normal Windows account that owns the protected store data. The second PC is a client, not a second independent copy of the store. The current Windows data protection is account/machine dependent, so sharing encrypted files is not a replacement for a shared application service. See [Microsoft's CryptProtectData documentation](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata).

Use an authenticated HTTPS connection and explicit owner-approved device pairing. This also preserves browser features that require a secure context; plain HTTP to a LAN IP does not receive localhost's special treatment. See [MDN secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts). Keep the hub private to approved store devices and the local network. No public port forwarding is part of this design.

## Changes required before enabling two registers

1. Owner setup pairs and names each register, with a short-lived one-use pairing code, revocation and trusted HTTPS configuration. Staff PINs remain separate from device authorization. The existing loopback-only host/origin checks remain in place until this authenticated network path is implemented.
2. Every cart, paid sale, refund, cash movement and till shift carries a server-verified register identity. Cash drawers open, count and close independently, with store-wide and per-register reporting. Existing records retain their original meaning; historical register identity must not be guessed.
3. Unfinished sale lookup defaults to the current register. Authorized transfer is explicit. A single mailbox, invoice or shipment charge cannot be paid twice from different registers. Inventory changes, payments and stock reductions stay serialized at the hub.
4. Pending quotes, paid-label purchases, original labels and retry identities remain attached to their exact task. Separate shipments may progress without stealing each other's context. Global restore/maintenance holds still protect the whole store. The present store-wide purchase hold needs deliberate concurrency work before parallel register shipping can be claimed.
5. The printer destination is bound to the register/job and checked at the final print. A shared USB Zebra can be connected to the hub. Separate printers require a tested per-register printer arrangement or narrowly scoped local print connector; an ordinary remote browser cannot silently print through another PC's USB port. Receipt printer and drawer hardware must be confirmed before drawer control is implemented.
6. Refresh stock/mailbox changes without moving the typing cursor or selecting a service. During connection loss, show a clear reconnect status and block unconfirmed writes. Do not queue offline sales or buy labels twice after a lost reply. Original records and backups stay on the hub; use an encrypted off-PC backup as configured by the owner.

## Acceptance before store use

Test two real PCs simultaneously: separate users/carts/drawers, one remaining stock item sold concurrently, the same charge opened at both registers, separate shipments, lost payment and label replies, delayed refreshes, hub/client restart, restored backup, device revocation and every physical printer/drawer. Confirm one receipt/payment/stock reduction per committed sale and preserve original audit identities. Then train staff using the same simple counter screens.

Until those checks and network changes are complete, use the current installation as one local register. The presence of Wi-Fi or a second browser tab alone does not provide two-register support.
