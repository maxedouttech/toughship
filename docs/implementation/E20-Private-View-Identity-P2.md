# Price-tag view authorization follow-up

The price-tag screen now uses the shared private-view identity rather than an
employee-only key. Employee authentication, permission-policy revision, granted
capabilities, owner lease, store credential epoch and physical station identity
all belong to the open view. Moving activity deadlines do not change its
identity; current expiry and `cost_view` are checked separately. A mounted view
is masked even while its request is busy, and a short open-dialog timer also
checks expiry. Old callbacks, errors and `finally` blocks cannot finish or
repaint a newer view.

The explicit **Unlock price tags** button has one narrow transition: it retains
the original employee, policy and station, checks the successful server-returned
owner lease, then accepts only that exact lease after the connected state is
refreshed. This transition does not apply to an unrelated owner unlock, employee
change or permission change. Scanner Enter in the PIN remains inert. Under the
explicit employee-permissions policy, owner settings approval does not add a
missing `cost_view` capability; the screen explains how to ask for access.

Masking clears mounted private content, PINs and print-review checkboxes. It
preserves the existing opaque original-batch pointer, request IDs and product
selection. Explicit reopen reads the original saved batch and never prints,
replays a command or carries forward a loaded-stock approval. No backend model,
canonical business record, printer queue or permission policy is changed by
this follow-up.

Validation on the isolated checkout based on `9c930c7`:

- 35 focused Node tests passed for tag models, API/access, queue origins,
  backup preservation and shared private-view identity.
- The existing protected full-app E20 flow passed all 29 checks (17 main and
  12 controlled), including owner unlock, employee handover, unknown spool
  recovery, per-product copies, saved originals and original-register fencing.
- A new protected full-app flow passed 19 checks (6 main and 13 controlled): an
  accepted history reply is held, the same employee renews the owner lease and
  refreshes an unlocked state, the old body is immediately masked, a new view
  opens before the old reply settles, and the old `finally` cannot clear its
  busy state. Real staff policy/role changes also mask the view; a Bookkeeper
  without product-price permission cannot recover the old body with owner
  settings unlocked. Exact original batch and unrelated sale/stock/costs remain.
- Both browser summaries pass the current `verifyBrowserSummary` with
  `verifyTests:false`. They record stable source hashes, unchanged business
  data, closed browser, exit code 0, closed ports and removed owned temporary
  protected roots.

The browser fixture uses actual loopback app servers with shared protected
stores and synthetic Windows printing. It is not a paired-TLS or physical
printer acceptance claim. No real account, carrier, printer, cash drawer or
installed store data was used.
