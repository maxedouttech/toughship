# Supported return-label scans

ShipSimple recognizes the existing human tracking-number formats, Code128 AIM prefixes `]C0` and `]C1`, and one trailing CR, LF or CRLF from a keyboard scanner. It removes the recognized wrapper before applying the same strict carrier format rules.

The documented numeric FedEx FDX1D envelope beginning `100`, containing exactly 34 digits with `00` at positions 21–22, yields the 12-digit tracking number at positions 23–34. Other full payloads, extra prefixes, GS1 product codes, embedded controls, PDF417 data, retailer URLs and QR payloads are rejected. There is no substring search or fallback to the last 12 digits.

The return screen shows the extracted tracking number for comparison with the physical label. A format match is not postage validation, carrier acceptance, retailer authorization or refund approval. Carrier ambiguity and existing prepaid-label confirmation remain in effect.

Primary references checked November 3, 2026:

- [FedEx Ship API: human-readable Express label details](https://developer.fedex.com/api/en-mz/catalog/ship/docs.html) specifies positions 21–34 and the leading two zeros.
- [Official FedEx Web Services guide, pages 423–424](https://www.fedex.com/us/developer/webhelp/ws/2022/Docs/FedEx_WebServices_DevelopersGuide_v2022_MEISA.pdf) gives an explicit `FEDEX_1D` example and its human tracking number; page 148 states the same positions.
- [Zebra: barcode input](https://techdocs.zebra.com/datawedge/latest/guide/input/barcode/) distinguishes recognized GS1 symbology from coincidentally similar data. Unknown GS1 application data is not decoded here.

The store's physical scanner output still needs an on-site check. An unsupported scan has a typing fallback using the human tracking number printed below the shipping barcode.
