# Set up a ToughShip store on Windows

**Windows v1.0.2 · build 3.7.2.** Use this guide on the register PC. The screenshots show the real setup screens in a separate training store. For offline setup instructions, open **docs/Windows-Quick-Start.txt** in the Windows installation folder.

[First register](#set-up-the-first-register) · [Additional registers](#connect-another-register) · [Shipping rates](#connect-shipping) · [Card payments](#connect-card-payments) · [Equipment](#choose-and-test-this-registers-equipment) · [Backups](#make-a-backup-and-test-recovery)

## Set up the first register

1. Run **ToughShip-Setup-v1.0.2.exe**, then open **ToughShip Counter**. On a new store's first PC, choose **Set up our first register**. Use **This PC joins an existing store** if another register already holds the store’s records. [Windows download](https://github.com/maxedouttech/toughship/releases/tag/v1.0.2)
2. Enter the store’s name, return address and contact details. Add a logo if you have one. Choose an owner PIN of at least six digits or a passphrase of at least ten characters, then **Save store & continue**.
3. Give each employee their own name and PIN. When the saved names appear, choose **Continue to sign in** and sign in with an employee PIN. This brings you to **Prices & tax**. The owner PIN is for protected changes. Each employee’s PIN identifies their work.
4. Select **Set up tax and payment choices**. Enter the store’s approved tax treatment and rates for the categories it sells, and choose its accepted payment methods. Check the saved shipping markup and any extra fee. At a 20% markup, a $10.00 carrier cost becomes $12.00 before any packing charges, extra fees and tax.
5. Choose how to get shipping prices and check the label printer. Add retail items and mailbox numbers if applicable. Save each form before returning to the guide. To come back later, open **Tools & setup → Store settings → Your store → Friendly setup guide**.

![Settings topics and search field](images/17-store-settings-hub.png)

**Settings you may want next**

| To change | Open in Store settings |
| --- | --- |
| Store name, address, default markup or extra fee | **Your store → Store name, address & shipping prices** |
| Logo and colors | **Your store → Company name, logo & color theme** |
| Tax, checks and receipt text | **Items & payments → Register tax & payments** |
| Retail inventory or packing fees | **Items & payments → Items & stock** or **Packing materials & labor prices** |
| Return fees | **Items & payments → Return label printing & packing fees** |
| Who can use a tool | **Staff & equipment → Staff PINs & permissions**. Choose a role and review that employee’s permissions. Account credentials and other owner-only tasks still require owner access. |

## Connect another register

1. Install the same release on each Windows PC. Keep the main PC on and connected to the store’s private network.
2. On the main PC, open **Store settings → Staff & equipment → Add or rename registers**. Choose the private network, select **Make this the main register**, and follow the Windows connection approval if prompted. Choose **Create connection file** for the additional register.
3. On the new PC, choose **This PC joins an existing store → Open connection file**. Transfer the private file to that PC and open it while valid. Check that the register shows the shared store and has its own name. A PC that already has separate store records needs review before joining.
4. Assign and test the printers, drawer and card reader at **this** register. Shared inventory, mailboxes and paid receipts come from the main store. Cash counts and equipment are specific to each counter.

Ordinary sharing needs the main PC. Automatic takeover requires a separately configured spare register and a third device. [Shared registers](Two-Register-Plan.md) · [Automatic recovery](Automatic-Store-Backup.md)

## Connect shipping

**Carrier websites.** Staff can use the store’s existing carrier logins, enter the carrier cost for the whole shipment and use the ToughShip price shown to the customer. Staff finish the label purchase on the carrier’s site. Website credentials stay on that site.

**EasyPost test.** Open **Store settings → Shipping → Test rates & print a label**. Enter an EasyPost test key (starts with `EZTK`) and choose **Get test rates**. Select a service, choose **Create test label**, and then **Print one test label**. Check the sample physically on this register’s 4 × 6 printer. This test uses a sample package and the store’s markup. It creates no live postage or register payment.

![EasyPost connection and carrier account fields](images/18-easypost-api-setup.png)

**EasyPost live.** Open **Shipping → Automatic shipping rates & labels**. Enter the store’s production key and the `ca_` IDs of the eligible carrier accounts it uses. FedEx and UPS have account fields. USPS and DHL require explicit selection under the optional carriers. Save the connection and check one of the store’s actual rates. The available services depend on the account, package, destination and printing setup. For USPS multi-box work, use the carrier website workflow. [EasyPost setup](EasyPost-Setup.md) · [Multi-box carrier behavior](multi-box-carriers.md)

## Connect card payments

Open **Store settings → Items & payments**, then choose the provider. You can also reach card setup through **Printers & equipment**. Enter credentials only in the provider’s setup fields. Staff take payments on the reader.

| Provider | Try it without a real charge | Connect a physical reader for this register |
| --- | --- | --- |
| **Stripe Terminal** | Choose **Try a test payment**. Enter a Stripe test key, choose **Find Stripe locations**, select a test location and choose **Run $1.00 test payment**. If pending, use **Check test payment**. | Register a supported internet-connected smart reader at the store’s location in Stripe. In ToughShip choose **Connect Stripe**, enter the live key, use **Find Stripe locations**, then **Save Stripe location**. Choose **Find Stripe readers**, select the reader beside this register and choose **Use this reader**. |
| **Square Terminal** | Choose **Try a test payment**. Enter a Square Sandbox token, choose **Find Square locations**, select a Sandbox location and choose **Run $1.00 test payment**. If pending, use **Check test payment**. | Choose **Connect Square**, enter the production access token, find the location and choose **Save Square location**. Choose **Get pairing code**. On the connected terminal, sign in with that device code. In ToughShip choose **Check pairing** and verify the terminal shown. |

A successful setup test uses a simulated reader. Before taking customer cards, verify the physical reader and the register that will use it. If a payment result is uncertain, check the original sale and payment before attempting another charge. [Stripe setup screen](images/19-stripe-terminal-setup.png) · [Square setup screen](images/20-square-terminal-setup.png) · [Square pairing and refunds](Square-Terminal.md)

## Choose and test this register’s equipment

1. In Windows, install the printer driver and verify that the printer appears under **Printers & scanners**. In ToughShip open **More → Printers & Cash Drawer**, choose the local label and receipt printers, set the receipt roll width if needed, then choose **Save Printer Choices**.
2. Load the correct paper. Use **Print Test 4×6 Label** and **Print Test Receipt**. Check for a full label, readable print, and a barcode that scans. If a cash drawer is connected to a receipt printer, test the drawer and confirm the correct drawer physically opens.
3. For automatic Zebra shipment labels, also open **Store settings → Shipping → Zebra label printer**, select its Windows queue and match the actual 203 or 300 DPI printhead. Print and inspect the sample before confirming. The UPS 300 DPI path prepares a print image from the carrier original.
4. Under **Tools & setup → Printers & equipment**, test the package scale with a known weight and scan a product barcode. For a USB scale, select the device in the browser’s permission prompt and wait for a stable reading. If the scale cannot provide a reading, enter the displayed weight manually.

![Printer choices for one register](images/21-printer-routing.png)

[Supported hardware and connection types](Supported-Hardware.md) · [Printer and drawer routing](zebra-printing.md) · [UPS on a 300 DPI Zebra](UPS-300-DPI.md) · [Mettler Toledo scale](Mettler-USB-Scale.md)

## Optional customer email

Open **Store settings → Mailboxes & customers → Customer email → Owner email setup**. Use the store mail provider’s SMTP hostname, secure port (465 or 587), credentials and sender address. Choose **Save email settings**, then **Check secure connection**. The connection check sends no email. Review **Ready-made templates** and the sending choices before enabling messages. A staff member can also open **Email a saved record**, preview the recipient and content, and send an individual message.

## Make a backup and test recovery

1. Open **Store settings → Reports & backups → Backups & restore**. Set a backup password of at least 12 characters, choose the backup folder and save the settings. Keep the password somewhere safe and separate from the PC.
2. Choose **Back up now**. Under **Keep an extra copy on another drive or cloud folder**, select the destination and choose **Save extra-copy folder**. Check the displayed status and last successful copy.
3. Use **Test recovery safely** to check the saved backup in a temporary workspace. Before relying on it for a failed PC, also verify recovery on a separate test PC. A backup file alone does not provide automatic register takeover.

![Backup setup form with the destination folder, password fields and daily backup option](images/22-backups-setup.png)

## Before opening for customers

Run a sample shipment and retail sale, switch employees, and reprint the paid receipt. Check that a second register sees the same sale and uses its own printer. Test each configured scale, scanner, printer, drawer and payment reader on its assigned PC. A live label or payment is a billable action. Use the test flows above for rehearsal.

For a software update, finish pending payments and label work, back up the store and use **Store settings → Staff & equipment → Software updates (OTA)** to check the public release. [Software updates](App-Updates.md) · [Daily counter guide](USER-GUIDE.md)
