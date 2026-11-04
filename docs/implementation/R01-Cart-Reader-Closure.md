# Bounded original carts for quick checkout and return fees

This Stage A change replaces full financial projection reads in quick shipping's open-cart search and return-fee status lookup. The existing v3 canonical journal, prices, taxes, receipt IDs and retry commands remain unchanged. It does not activate cold storage or increase any limit.

Quick checkout streams original cart pages, retains at most one match, refuses a second match, and rechecks original access and the captured financial head after an empty or completed search. Existing payment, shipment-lock and quote checks still own the cash boundary.

Return-fee review point-reads its exact saved cart and receipt and streams only refunds related to that receipt. Original line identities and charged prices determine paid status. A removed or refunded line stays in review. Before adding another batch, the same original head is checked again at the protected fee-metadata commit boundary. Delayed reads cannot disclose a receipt after the original access ends. The API passes its original request session into options and review; the enclosing main API must supply the original employee/station-bound session.

Seven new regression tests exercise full-read refusal, the exact paid/refunded receipt, empty-search employee loss, financial-head changes, and a changed original payment while the metadata save waits. Together with existing shipping checkout, encrypted restart/recovery, original-reader and return-fee cohorts, 59 Node tests pass under bundled Node 24.22.1. A combined current-source browser/release run remains required after integration. No real carrier, payment, printer or store data is used.

Still open: other financial consumers and reducers, original historical request result coverage, source-index persistence and independent replay, complete backup/portable/continuity v4 validation and activation. Historical membership or absence never grants permission to repeat a charge.
