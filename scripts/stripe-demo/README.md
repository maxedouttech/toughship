# ShipSimple Stripe test demo

Use an audited ShipSimple 2.44.3 Windows archive. Extract its `ShipSimple` folder into a new folder named `Test Profile 2.44.3` and put these launcher files beside `ShipSimple`. Open **Start ShipSimple Stripe Demo.cmd**. The demo runs on this PC at **http://127.0.0.1:4186/** and uses a separate browser profile and protected store folder.

For a seeded demo, first run `ShipSimple\runtime\node.exe launch-test.mjs --server-only` and then `ShipSimple\runtime\node.exe seed-demo-profile.mjs` from the demo folder. Sign in as Jamie Demo with PIN 246810. The demo owner PIN is 482691.

For the full register practice, sign in as Jamie Demo, open **Register → Unfinished sales** and continue the sample Packing tape sale. Choose **Simulate card payment**, then open the receipt and **Return or refund items** to practice an original-card refund. These register exercises need no key or hardware. The demo reader keeps its synthetic history across a demo restart.

To practice a lost payment reply, start a new sale and add a one-time service charge of **$7.77**. The simulated payment completes while the first reply is interrupted. Choose **Check payment** to retrieve the original result. A one-time charge of **$7.78** leaves the simulated reader waiting so you can use **Cancel card request**.

To use your own Stripe test key, go to **Store settings → Items & payments → Stripe Terminal → Try a test payment**. Choose a US Terminal location in the same sandbox to simulate a separate $1.00 payment. The public USPS price guide is also available. Use **Start ShipSimple Stripe Demo.cmd** for practice and the regular Windows launcher for the separate store profile.
