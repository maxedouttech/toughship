# ToughShip & EasyPost AI Expert Agent Kit

Build a dedicated AI specialist that knows **ToughShip Counter (Windows v1.0.3 · build 3.7.3)** and its **EasyPost** integration inside out—from fast counter click-paths and EasyPost BYOCA/label rules to Zebra 300 DPI printing, Stripe/Square Terminals, multi-register LAN failover, backups, and Windows PowerShell diagnostics.

> **EasyPost vs. Easyship note:** ToughShip integrates with **EasyPost** (`api.easypost.com`), not Easyship (`easyship.com`). The kit trains your AI agent to recognize this immediately if a clerk or owner says "EasyShip" by mistake, clarify the difference gently, and still solve their shipping workflow.

---

## What's Inside This Folder

| File | What It Is | Who Uses It |
| --- | --- | --- |
| [`SYSTEM-PROMPT.md`](SYSTEM-PROMPT.md) | Ready-to-paste AI instructions (**< 7,500 characters** — fits ChatGPT Custom GPT's 8,000-character limit, Claude Projects, and Gemini Gems) | ChatGPT, Claude, Gemini, OpenAI Assistants, local LLMs |
| [`knowledge/`](knowledge/) (7 `.md` files) | Complete, verified ToughShip v1.0.3 + EasyPost knowledge base (fits under Gemini Gems' 10-file limit and ChatGPT's 20-file limit) | Upload **all 7 files** to every platform |
| [`AGENTS.md`](AGENTS.md) | Drop-in agent instructions for coding/desktop agents with safe diagnostic & confirmation guardrails | Claude Code, Cursor, OpenAI Codex, OpenClaw |
| [`SKILL.md`](SKILL.md) | Standard Agent Skill (`name: toughship-expert`) with YAML frontmatter | Antigravity, Claude Code skills, Cursor skills |
| [`TEST-PROMPTS.md`](TEST-PROMPTS.md) | 18 real-world "stump the expert" prompts & expected answers to verify your agent works | Store owners & maintainers |

### The 7 Knowledge Files (Upload All 7)

1. [`knowledge/01-counter-workflows-and-ui.md`](knowledge/01-counter-workflows-and-ui.md) — Daily counter operations, every workspace, keyboard shortcuts (`Ctrl+K`, `Alt+1`–`7`, `Alt+B`, `/`, `Alt+←`), Ship, Register, Drop-Offs, Mailboxes/CMRA, Walk-In Kiosk, Monitor 2, Quick Services, Practice Mode, Staff PINs/roles, End-of-Day closeout.
2. [`knowledge/02-easypost-and-shipping-mastery.md`](knowledge/02-easypost-and-shipping-mastery.md) — EasyPost Test (`EZTK`) vs. Production (`EZAK`), BYOCA vs. EasyPost Wallet rules, Add/Remove Services (v3.6.0+), markups & override rules, DIM weight & Box Fitter, declared value policy, international customs v2, multi-box Orders, refunds/cancellations, SCAN forms, carrier invoice audits, claims, tracking inbox & scheduler.
3. [`knowledge/03-carrier-websites-and-helper.md`](knowledge/03-carrier-websites-and-helper.md) — Direct carrier APIs (FedEx, UPS, USPS, DHL) vs. carrier websites, Enter-Once Quotes, Guided Buy & Print, **ToughShip Carrier Helper** Chrome/Edge extension, FASCnet & QR code rules, Standard Packaging Catalog.
4. [`knowledge/04-hardware-printers-scales-cards.md`](knowledge/04-hardware-printers-scales-cards.md) — Supported label & receipt printers (Zebra, Star, Epson, Rollo, DYMO, Brother, BIXOLON, MUNBYN, etc.), ZPL vs. GDI/raster, UPS 300 DPI conversion, cash drawer kick rules, Mettler Toledo WebHID USB scale, barcode scanners, Stripe Terminal & Square Terminal setup, $1.00 tests, and timeout recovery.
5. [`knowledge/05-multi-register-failover-backups.md`](knowledge/05-multi-register-failover-backups.md) — Windows install/portable/tray host, Two-Register LAN Hub (TLS 1.3 port `4174`), 3-PC Automatic Store Backup / Continuity (port `4175`), Encrypted Backups, Offsite WebDAV, Recovery Kit & Drills, Sealed Rescue, Owner PIN recovery, Unattended Windows Host, OTA & Cluster updates.
6. [`knowledge/06-troubleshooting-and-error-codes.md`](knowledge/06-troubleshooting-and-error-codes.md) — High-urgency counter emergency runbooks + complete EasyPost & ToughShip error code dictionary (`shippingHold`, `purchase_unknown`, `STALE_QUOTE`, `UNSUPPORTED_OPTION`, `UPS_LABEL_IMAGE_INVALID`, `VOID_CARRIER_MOVEMENT_RECORDED`, `PRINT_UNCONFIRMED`, etc.).
7. [`knowledge/07-power-user-api-and-diagnostics.md`](knowledge/07-power-user-api-and-diagnostics.md) — `%LOCALAPPDATA%\ShipSimple*` data architecture, ports, env vars, DPAPI & security invariants, curated local HTTP API reference (read-only diagnostics, accounting/GL exports, high-risk confirmation-gated mutations), and ready-to-run PowerShell 5.1 diagnostics.

---

## 3-Minute Setup Guides by Platform

### Option 1: ChatGPT (Custom GPT)

1. Open [ChatGPT](https://chatgpt.com/) → **Explore GPTs** → **+ Create** → switch to the **Configure** tab.
2. **Name:** `ToughShip & EasyPost Expert`
3. **Description:** `24/7 specialist for operating, setting up, and troubleshooting ToughShip Counter (v1.0.3) and EasyPost shipping.`
4. **Instructions:** Open [`SYSTEM-PROMPT.md`](SYSTEM-PROMPT.md), copy the entire file, and paste it into **Instructions** (it is sized safely below ChatGPT's 8,000-character limit).
5. **Conversation Starters:** Copy the 4 starter prompts from the section below.
6. **Knowledge:** Click **Upload files** and upload all **7 files** inside `knowledge/`.
7. **Capabilities:** Turn **Web Search** ON only if you want general carrier-policy lookup outside ToughShip; leave **Code Interpreter** OFF unless you want the GPT to inspect sanitized CSV exports (remind staff never to upload real customer PII).
8. Click **Create / Save** (choose **Only me** or **Anyone with the link** for your store staff).

---

### Option 2: Claude (Claude Project)

1. Open [Claude](https://claude.ai/) → **Projects** → **+ New Project**.
2. **Project Name:** `ToughShip & EasyPost Expert`
3. **Project Instructions:** Copy-paste the full contents of [`SYSTEM-PROMPT.md`](SYSTEM-PROMPT.md).
4. **Project Knowledge:** Click **Add content** → **Upload from device** and upload all **7 files** inside `knowledge/`.
5. Start any new chat inside this Project for instant expert help (and share the Project on Claude Team if multiple staff use it).

---

### Option 3: Google Gemini (Gem)

1. Open [Gemini](https://gemini.google.com/) → **Gem manager** → **+ New Gem**.
2. **Name:** `ToughShip & EasyPost Expert`
3. **Instructions:** Copy-paste the full contents of [`SYSTEM-PROMPT.md`](SYSTEM-PROMPT.md).
4. **Knowledge:** Upload all **7 files** inside `knowledge/` (well within Gemini's 10-file Gem limit).
5. Click **Save**.

---

### Option 4: Desktop & Agentic AI Tools (Claude Code, Cursor, Antigravity, Codex, OpenClaw)

Desktop agents can both answer questions **and** run safe read-only Windows diagnostics against a live ToughShip counter PC (checking `http://127.0.0.1:4173/api/health`, Windows print queues, USB HID scale detection, firewall rules, backup freshness, and disk space).

- **Antigravity / Claude Code Skills / Cursor Skills:** Copy this entire `ai-agent/` folder into your skills directory as `toughship-expert/` (so `SKILL.md` sits at `toughship-expert/SKILL.md` alongside `knowledge/`).
- **Claude Code / Codex / OpenClaw / Cursor workspace:** Point the agent at this folder so it reads [`AGENTS.md`](AGENTS.md) automatically, or copy `AGENTS.md` + `knowledge/` into the folder you open with your agent.
- **Safety built in:** Both `AGENTS.md` and `SKILL.md` allow read-only checks freely, warn against exposing PII/secrets, and require **explicit user confirmation** before any mutating API call, payment, label buy/void, drawer kick, restore, or restart.

---

### Option 5: Single-File Platform (Combine into One `.md` File)

If your AI platform only accepts **one** single Markdown file (e.g., certain local LLM UIs, Notion AI, or custom bots), run this one-liner in Windows PowerShell from inside `docs\ai-agent\`:

```powershell
(@('SYSTEM-PROMPT.md') + (Get-ChildItem knowledge\*.md | Sort-Object Name | ForEach-Object FullName) | ForEach-Object { Get-Content -LiteralPath $_ -Raw -Encoding UTF8 }) -join "`r`n`r`n---`r`n`r`n" | Set-Content -Encoding UTF8 ToughShip-Expert-AllInOne.md
```

Upload or paste the generated `ToughShip-Expert-AllInOne.md` file. (Keep the modular files as your source of truth so future updates stay clean.)

---

## Copy-Paste Conversation Starters

Paste these 4 starters into your Custom GPT / Gem / internal cheat sheet:

1. `A customer wants to ship 2 boxes and buy tape on one receipt — walk me through it step by step.`
2. `Help me connect EasyPost in ToughShip (test mode first, then live carrier accounts and service filters).`
3. `My label purchase timed out or misprinted — what should I check first without double-charging?`
4. `Troubleshoot my Zebra 300 DPI printer, Mettler USB scale, or Square/Stripe card reader on Register 2.`

---

## Store Privacy Checklist Before Sharing With Staff

Before handing your AI agent link to counter clerks, tell every employee:
- **Never paste** live EasyPost `EZAK` keys, Stripe `sk_live_` keys, Square tokens, Owner PINs, Recovery Keys (`SSRK-...`), backup passphrases, or `.shipbackup` files into any AI chat.
- **Never paste** customer names, phone numbers, street addresses, USPS Form 1583 ID photos, or card details—use synthetic examples (`123 Main St`, `Box 101`, `John Doe`).
- For technical diagnostics, use ToughShip's built-in redacted export: **Store settings → Store health / support summary** (`GET /api/owner-health/support`, which strips customer records, employee names, credentials, and raw station names).

---

## Verify Your Agent & Keep It Up to Date

- **Test your agent right after building it:** Run 5–10 prompts from [`TEST-PROMPTS.md`](TEST-PROMPTS.md) to verify your platform is retrieving the `knowledge/` files properly and following all safety rules.
- **Updating for future ToughShip releases:** Check `CHANGELOG.md` and the newest `docs/Counter-Features-*.md`, update the affected file(s) in `knowledge/` (plus the version header in `SYSTEM-PROMPT.md`), and re-upload only the modified knowledge file(s) to your GPT / Project / Gem.
