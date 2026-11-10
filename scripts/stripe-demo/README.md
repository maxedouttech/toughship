# ShipSimple Stripe test demo

Use an audited ShipSimple 2.44.2 Windows archive. Extract its `ShipSimple` folder into a new folder named `Test Profile 2.44.2` and put these launcher files beside `ShipSimple`. Open **Start ShipSimple Stripe Demo.cmd**. The demo serves only on loopback port 4185 and starts a separate browser profile. It keeps its store files in a new protected folder inside the demo.

For a seeded demo, first run `ShipSimple\runtime\node.exe launch-test.mjs --server-only` and then `ShipSimple\runtime\node.exe seed-demo-profile.mjs` from the demo folder. Sign in as Jamie Demo with PIN 246810. The demo owner PIN is 482691.

In **Store settings → Items & payments → Stripe Terminal**, choose **Try a test payment**. Use a Stripe test key and a US Terminal location in the same sandbox. The demo can simulate a $1.00 Stripe payment and read the official public USPS price guide. The normal Windows launcher uses the regular store profile, so use the demo launcher when testing.
