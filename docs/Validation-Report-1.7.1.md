# ShipSimple 1.7.1 address fix — October 21, 2026

The previous street search sent a bare street query and country, then accepted any complete returned address. That could show a different house, street or ZIP. City and state were only filled after choosing a complete street suggestion; there was no ZIP lookup, and the new sender section had no address assistance.

This release adds shared address assistance to the sender and recipient sections. A complete US ZIP (or the first five digits of ZIP+4) looks up city/state. Blank or previously autofilled fields can be filled. Manual city/state entries are retained. Multiple places require an explicit choice. Street searches use the entered locality, require a house number and street, and independently reject mismatched provider results. A US search needs a ZIP or city plus state. Street selection applies the full address without replacing customer identity or the separate apartment/suite field.

Both lookup types respect the existing manager online-address preference, which remains off by default. ZIP lookup sends only the ZIP to Zippopotam.us. Street lookup sends the street and entered locality/country to Photon/OpenStreetMap. Contact identity, separate apartment/suite, carrier credentials, ticket numbers and the other person's address are not sent. A changed country, edited address, new customer or older response cannot silently apply a stale lookup. Manual entry and saved recipients remain available.

## Verification

- **344 Node tests passed**, with no failures, cancellations or skips. Address coverage includes strict house/street/locality filtering, international Unicode and case handling, opt-in, bounded provider requests, throttling, cache isolation, multiple ZIP places, outages and address-only saved-contact matching before the result limit. Address-only results exclude contact identity and require no external request.
- **28 new address browser checks passed**, covering ZIP-first entry in both sections, full street selection, manual-value protection, ZIP changes after choosing a street, typing while lookup runs, stale responses, country changes, reset, explicit multi-city choices, narrow screens, busy retry, provider outages, online help off, and identity-safe saved addresses with partial words, ordinals and ZIP city aliases. No browser exceptions occurred.
- The existing **30 sender/recipient browser checks** and **27 full two-box website workflow checks** passed. They cover layout at 320–1920px, address roles, manual sender validation, quote invalidation, saved recipients, reset, one markup, packing charges, payment confirmation, receipt/report references, tracking and handoff. All carrier, Silver and printer operations were simulated or intercepted.
- A bounded live check of public civic information returned Modesto, CA for ZIP 95354 and exactly `1010 10th Street, Modesto, CA 95354` for `1010 Tenth Street` plus that ZIP. The raw provider also returned unrelated houses; the new filtering rejected them.

## Limits

These are account-free public lookup services, with incomplete coverage and no availability guarantee. A preferred ZIP place name can differ from the municipal name; verify it with the customer. Autocomplete does not verify an apartment, postal deliverability or carrier acceptance. International city/state fields remain manual; matching street suggestions require locality and available map data.

All browser workflow checks use isolated memory fixtures and synthetic address responses. Live public-service checks use public civic addresses only. No production customer records, payments, carrier purchases, physical prints, backup configuration or recovery are created by this fix. Previously deferred signed-in carrier trials and physical Zebra ZD421 acceptance remain unperformed.

Provider references: [Photon API](https://github.com/komoot/photon/blob/master/docs/api-v1.md), [Photon demo-service limits](https://github.com/komoot/photon), [Zippopotam.us ZIP lookup and multiple places](https://docs.zippopotam.us/docs/v1/), [Zippopotam.us data and intended use](https://docs.zippopotam.us/docs/getting-started/).
