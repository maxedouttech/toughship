<p align="center"><a href="https://toughship.io/"><img src="https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/toughship-counter-banner.png" alt="ToughShip — shipping, sales and mailboxes. The register cart beside a packing bench." width="100%"></a></p>

# ToughShip Counter

**An open-source Windows register for independent pack-and-ship stores.**

A customer brings in two boxes and buys a roll of tape. With ToughShip, your clerk can compare shipping prices, add packing and retail items, take one payment, and give the customer one receipt. The same Windows 11 app keeps track of mailbox renters, prepaid returns, and packages waiting behind the counter.

**[See the counter in action](https://toughship.io/demo)**  ·  **[Download for Windows 11](https://github.com/maxedouttech/toughship/releases/latest)**  ·  **[Check your hardware](https://toughship.io/hardware)**

## At the register: ring up shipping and retail in one sale

1. **Ring up supplies, services, and shipments together.** In **Register**, scan product barcodes, tap item tiles, or add quick counter services like notary, copies, passport photos, and shredding. For packages, open **Ship**, weigh and measure each box, and compare rates with your store’s markup using a connected EasyPost account or carrier website quotes.
2. **Take one payment on one receipt.** Review the cart, tax, and any authorized discount, then collect cash, check, split cash + check, or card on a connected Stripe or Square Terminal. If a receipt jams, reopen **Saved sales** and reprint the original receipt without charging again.
3. **Issue and print each shipping label.** After payment, continue from the paid receipt to buy postage and print a 4×6 label for each box (or finish on the carrier’s website and record tracking). Match one label to each physical box before handing it over.

<p align="center">
  <a href="https://toughship.io/demo#try-register"><img src="https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/07-register-pos.png" width="380" alt="ToughShip Register POS with barcode scanning, product tiles, cart, and cash or card checkout"></a>
  <a href="https://toughship.io/demo#try-ship"><img src="https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/02-ship-counter.png" width="380" alt="ToughShip Ship counter with quick-start actions, addresses, boxes, and register cart"></a>
</p>

**[Try the interactive register and shipping counter demo →](https://toughship.io/demo#try-register)**

## What else happens at your counter?

| When someone needs to… | What your staff can do |
| --- | --- |
| Drop off a prepaid return | Scan each box, print a drop-off receipt, and add any printing or packing fees to the customer’s sale. |
| Renew a mailbox or collect a package | Find the renter on the mailbox wall, take a renewal payment, or record who collected a held package. |
| Finish a sale at another register | Open the unpaid sale on another connected PC and pick up where the first clerk stopped. Each register keeps its own drawer and printer. |
| Close the store | Count each drawer, review the day’s sales, and check the store backup. Store records stay on your PCs. |

[Explore the register, mailbox wall, and other workspaces](https://toughship.io/demo#workspaces) · [Read the illustrated staff guide](https://github.com/maxedouttech/toughship/blob/main/docs/USER-GUIDE.md)

## Optional: Walk-in lobby kiosk

During busy rushes, customers can enter their delivery address on a lobby tablet or their own phone (via isolated store Wi-Fi QR) and receive a `K-` ticket number while they wait. When they reach the counter, the clerk opens **Walk-In Line** and loads their ticket directly into **Ship** with the address already filled in.

<p align="center">
  <a href="https://toughship.io/demo#kiosk-ticket"><img src="https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/24-kiosk-ticket.png" width="245" alt="Customer kiosk showing ticket K-2204"></a>
  <a href="https://toughship.io/demo#kiosk-handoff"><img src="https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/25-kiosk-loaded.png" width="465" alt="Clerk’s shipping form with the delivery information from K-2204"></a>
</p>

**[Watch a customer check in and follow their ticket to the clerk’s screen →](https://toughship.io/demo#kiosk)**

## Try it on your PC

1. Get **ToughShip-Setup-v1.0.3.exe** from the [latest Windows release](https://github.com/maxedouttech/toughship/releases/latest). It includes the runtime. The app shows **build 3.7.3**.
2. Open **ToughShip Counter**. Choose **Set up our first register** for a new store, or **This PC joins an existing store** if another register already runs ToughShip.
3. To try a sale, press **Ctrl+K**, type **practice**, and open **Practice / Training Mode**. When you’re ready to connect your own equipment, follow the [store and equipment setup guide](https://github.com/maxedouttech/toughship/blob/main/docs/SETUP-AND-API-KEYS.md).

ToughShip is open source under the [MIT License](LICENSE). Postage, payment processing, and hardware are separate costs.

<details>
<summary><strong>Portable ZIP, checksums, and offline instructions</strong></summary>

The release also includes **ToughShip-Windows-v1.0.3.zip**. Extract the entire ZIP to a permanent folder, then double-click **ToughShip.exe** inside the extracted folder. The [release page](https://github.com/maxedouttech/toughship/releases/tag/v1.0.3) lists the signing status and a SHA-256 checksum for each download. The [Windows quick start](docs/Windows-Quick-Start.txt) is included at `docs/Windows-Quick-Start.txt` for offline use.

</details>

## Build an AI counter assistant

Want a dedicated AI assistant for store onboarding, counter questions, EasyPost rules, hardware setup, or Windows troubleshooting? The **[ToughShip & EasyPost AI Expert Agent Kit](https://github.com/maxedouttech/toughship/tree/main/docs/ai-agent)** (`docs/ai-agent/`) ships a ready-to-paste system prompt, seven focused Markdown knowledge files grounded in v1.0.3 (build 3.7.3), a verification test suite, and drop-in `AGENTS.md` / `SKILL.md` files for ChatGPT Custom GPTs, Claude Projects, Gemini Gems, and desktop coding agents. Keep live API keys, PINs, backups, and customer PII out of AI chats.

## Documentation and development

[All guides](https://github.com/maxedouttech/toughship/blob/main/docs/README.md) · [AI Expert Agent Kit](https://github.com/maxedouttech/toughship/blob/main/docs/ai-agent/README.md) · [Release notes](https://github.com/maxedouttech/toughship/releases) · [Changelog](https://github.com/maxedouttech/toughship/blob/main/CHANGELOG.md) · [What was tested in v1.0.3](https://github.com/maxedouttech/toughship/blob/v1.0.3/docs/Validation-Report-3.7.3.md)

[Contributing](https://github.com/maxedouttech/toughship/blob/main/CONTRIBUTING.md) · [Windows packaging](https://github.com/maxedouttech/toughship/blob/main/scripts/release/README.md) · [Third-party notices](THIRD-PARTY-NOTICES.md) · [Security policy](https://github.com/maxedouttech/toughship/blob/main/SECURITY.md)
