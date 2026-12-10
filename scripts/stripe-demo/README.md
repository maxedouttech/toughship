# Stripe Terminal practice register

Use **Start ShipSimple Stripe Demo.cmd** in the separate demo folder. The launcher opens that profile’s local counter. The practice register uses a simulated reader and synthetic sales. It needs no card, reader or Stripe key.

## Prepare a demo

For a new demo, follow the [Windows release workflow](../release/README.md) and supply both `-InstallRoot` and `-IncludeDemo`. This creates a separate `Test Profile <version>` folder. Keep an existing demo at its original path so it can reopen its saved records.

To add sample data to a fresh demo, run these commands **from its Test Profile folder** in PowerShell. Then open **Start ShipSimple Stripe Demo.cmd**.

```powershell
.\ShipSimple\runtime\node.exe launch-test.mjs --server-only
.\ShipSimple\runtime\node.exe seed-demo-profile.mjs
```

For the provided sample store, sign in as **Jamie Demo** with employee PIN **246810**. Its demo owner PIN is **482691**.

## Practice a sale or refund

- Open **Register → Unfinished sales**, resume the sample sale containing Packing tape and choose **Simulate card payment**. On the saved receipt, choose **Return or refund items** to practice a refund. The demo retains the simulated payment history when it restarts.
- For an interrupted reply, make the **amount charged to the simulated reader exactly $7.77**. Choose **Check payment** to retrieve the original result. At **$7.78**, the simulated reader stays waiting so you can choose **Cancel card request**.

To try a separate $1.00 payment in Stripe’s sandbox, open **Store settings → Items & payments → Stripe Terminal → Try a test payment**. Use a Stripe test key and a US Terminal location from the same sandbox. The ordinary practice register continues to use its simulated reader.
