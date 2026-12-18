<p align="center"><a href="https://toughship.io/"><img src="https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/toughship-counter-banner.png" alt="ToughShip — shipping, sales and mailboxes. The register cart beside a packing bench." width="100%"></a></p>

# ToughShip Counter

**An open-source Windows register for independent pack-and-ship stores.**

A customer brings in two boxes and buys a roll of tape. With ToughShip, your clerk can compare shipping prices, add packing and retail items, take one payment, and give the customer one receipt. The same Windows 11 app keeps track of mailbox renters, prepaid returns, and packages waiting behind the counter.

**[See the counter in action](https://toughship.io/demo)**  ·  **[Download for Windows 11](https://github.com/maxedouttech/toughship/releases/latest)**  ·  **[Check your hardware](https://toughship.io/hardware)**

## From the lobby to a shipping label

1. **The customer checks in.** On a lobby tablet, they enter the delivery address and get a ticket number. The clerk opens that ticket with the address already filled in.
2. **The clerk weighs the boxes.** Add the weight and size of each box, then compare prices with your store’s markup. A connected EasyPost account can return eligible rates and issue labels. Staff can also enter prices from their carrier websites.
3. **The customer pays once.** Add packing, tape, or other merchandise to the shipping sale. After payment, buy the postage and print a label for each box. If a receipt jams, reopen the sale and print the original receipt again.

<p align="center">
  <a href="https://toughship.io/demo#kiosk-ticket"><img src="https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/24-kiosk-ticket.png" width="245" alt="Customer kiosk showing ticket K-2204"></a>
  <a href="https://toughship.io/demo#kiosk-handoff"><img src="https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/25-kiosk-loaded.png" width="465" alt="Clerk’s shipping form with the delivery information from K-2204"></a>
</p>

**[Watch a customer check in and follow their ticket to the clerk’s screen →](https://toughship.io/demo#kiosk)**

## What else happens at your counter?

| When someone needs to… | What your staff can do |
| --- | --- |
| Drop off a prepaid return | Scan each box, print a drop-off receipt, and add any printing or packing fees to the customer’s sale. |
| Renew a mailbox or collect a package | Find the renter on the mailbox wall, take a renewal payment, or record who collected a held package. |
| Finish a sale at another register | Open the unpaid sale on another connected PC and pick up where the first clerk stopped. Each register keeps its own drawer and printer. |
| Close the store | Count each drawer, review the day’s sales, and check the store backup. Store records stay on your PCs. |

[Explore the register, mailbox wall, and other workspaces](https://toughship.io/demo#workspaces) · [Read the illustrated staff guide](https://github.com/maxedouttech/toughship/blob/main/docs/USER-GUIDE.md)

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
