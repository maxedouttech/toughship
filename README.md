# ToughShip Counter

ToughShip is a Windows 11 counter app for pack-and-ship stores. Staff can price a shipment, take payment for shipping and retail items on one sale, issue a receipt, and manage mailbox rentals and packages awaiting pickup.

**[Download ToughShip for Windows](https://github.com/maxedouttech/toughship/releases/latest)** · [Set up your store](https://github.com/maxedouttech/toughship/blob/main/docs/SETUP-AND-API-KEYS.md) · [Use the counter](https://github.com/maxedouttech/toughship/blob/main/docs/USER-GUIDE.md)

## Install on Windows 11

1. Open the download link above. Under **Assets**, choose the **ToughShip-Setup** file ending in **.exe**. The current release is **v1.0.1**, shown inside the app as **build 3.7.1**.
2. Run the installer and open **ToughShip Counter**. The Windows release includes its own Node.js runtime. The v1.0.1 installer and app launcher are unsigned. The release includes a SHA-256 checksum for each download.
3. For a new store, choose **Set up our first register**. If this PC is joining a store that already uses ToughShip, choose **This PC joins an existing store** and use the connection file from the main PC. [Windows quick start](docs/Windows-Quick-Start.txt)

The illustrated guides above are online. For offline setup instructions, open **docs/Windows-Quick-Start.txt** in the installation folder.

For a portable copy, download the **ToughShip-Windows** ZIP from the same release. Extract the whole ZIP to a permanent folder, open the extracted **ShipSimple** folder, and double-click **ToughShip.exe**.

## At the counter

| To do this | Start here |
| --- | --- |
| Compare shipping prices and prepare labels | Enter the sender, recipient, and boxes in the shipping screen. Staff can enter prices from carrier websites. Automatic rates and labels through EasyPost require a configured account and eligible services. [EasyPost setup](https://github.com/maxedouttech/toughship/blob/main/docs/EasyPost-Setup.md) |
| Finish a sale or print another receipt | Use the register for shipping, products, and service charges. Reprint a saved receipt from the completed sale. [Counter guide](https://github.com/maxedouttech/toughship/blob/main/docs/USER-GUIDE.md) |
| Connect a payment reader, printer, or scale | Set up the equipment for the register that will use it. Test it on that PC before serving customers. [Equipment and account setup](https://github.com/maxedouttech/toughship/blob/main/docs/SETUP-AND-API-KEYS.md) |
| Find mailbox, backup, or multi-register instructions | [Browse the guides by task](https://github.com/maxedouttech/toughship/blob/main/docs/README.md) |

![Shipping workspace in the ToughShip Windows app](https://raw.githubusercontent.com/maxedouttech/toughship/main/docs/images/02-ship-counter.png)

## Releases and development

The [release notes](https://github.com/maxedouttech/toughship/releases), [changelog](https://github.com/maxedouttech/toughship/blob/main/CHANGELOG.md), and [build 3.7.1 validation report](https://github.com/maxedouttech/toughship/blob/v1.0.1/docs/Validation-Report-3.7.1.md) cover changes, software checks, and the equipment and live-account checks that remain for the store.

For source setup and tests, see [Contributing](https://github.com/maxedouttech/toughship/blob/main/CONTRIBUTING.md). For Windows packaging, see the [release workflow](https://github.com/maxedouttech/toughship/blob/main/scripts/release/README.md). ToughShip uses the [MIT License](LICENSE). Bundled components have their own [third-party notices](THIRD-PARTY-NOTICES.md). Report security concerns through the [security policy](https://github.com/maxedouttech/toughship/blob/main/SECURITY.md).
