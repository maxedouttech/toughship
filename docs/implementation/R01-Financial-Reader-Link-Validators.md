# Bounded financial link validators: Stage A

This checkpoint adds async reader equivalents for account, forwarding and notification crosslinks. It does not activate financial cold storage, rewrite records, alter portable backup schemas or replace any current synchronous v3 validator. Existing financial/account/mail/notification source records remain undecorated.

The new object interfaces are:

- `validateCustomerAccountsRegisterLinksReader({snapshot, registerReader})`
- `validateCustomerInvoiceRegisterStockLinksReader({snapshot, registerReader})`
- `validateMailServicesExtrasLinksReader({extras, mailServices, shipments, registerReader})`
- `validateNotificationSourceLinksReader({source, context, registerReader, createdAt})`
- `validateNotificationsLinksReader({snapshot, customerAccounts, mailServices, shipments, registerReader})`

`registerReader` must provide the immutable protocol 1 interface. The shared helper checks bounded pages and synchronous authorization; it has no legacy full-state fallback. Every validator checks final access and head consistency. Reader failures propagate as failures rather than being converted into missing or unpaid records.

Account validation streams sales and refunds once. It keeps only source identities and minimal payment proof fields bounded by the existing account snapshot, with an explicit 2 MiB bound per original payment proof. It checks orphan reservation/release rows and point-resolves retired products without loading the retired catalog. Existing invoice stock and truthful-prefix payment/refund rules are retained.

Forwarding validation point-reads each linked original paid sale and fulfillment. Existing package custody, all-box, quote/manual shipment, packing and historical-refund rules remain intact. Notification validation point-reads named historical receipts/refunds and rental payments, while streaming matching invoice payment lines to detect an unrelated forged invoice source. Later payments/refunds do not rewrite prior saved notification proofs. Receipt consents with no queued message still require their original sale.

Tests use actual synthetic domain engines, canonical paid/refund/stock/retirement records, multi-box forwarding and all notification kinds. They compare acceptance/rejection with the existing validators, force small reader pages through unrelated history, refuse unbounded source pages, prohibit full-map fallback, and check access/head changes and unavailable originals. There is no new user workflow or browser activation in this checkpoint; activation and any cold-file/index format remain separate work.
