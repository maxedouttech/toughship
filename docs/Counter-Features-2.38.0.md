# ShipSimple 2.38.0 — easier inventory work

Open **More tools → Count stock** for a physical inventory count. Scan or find a product, enter the number of individual units on the shelf and save the count. Continue through the list without reopening each item. Optional blind counting hides the saved quantity until review. Pause and continue after signing in again, including at another connected register.

The owner reviews differences before posting. A sale or stock change during counting asks for a recount; ShipSimple does not silently overwrite newer stock. A lost posting reply checks the original saved result. An unavailable employee's count can be handed over explicitly while retaining who counted each row. Old discarded temporary notes have a separate owner-reviewed cleanup; unfinished work and posted stock receipts remain saved.

**Extra product codes** lets the owner add another unit barcode or an explicitly reviewed case barcode to an existing product. A case code shows its exact individual-unit quantity before approval. Scanning it in the register adds that reviewed quantity at the product's existing price and tax treatment. Stock counting uses the code to find the product and still requires the physical individual-unit count. Earlier and stopped code claims cannot silently move to another product.

Download the separate extra-code CSV template to add several codes and supplier references. Review, edit or remove rows before approval. Unfinished source rows remain private to their employee; switching employees hides them. Supplier reference text does not become a scan command or change stock quantities.

For a retailer's differently named CSV columns, **Import items** opens **Match your columns**. Choose the name/barcode/price columns, explicitly select dollars or cents, and review stock and tax choices. Leading zeros remain text. Unknown tax-rate and account-balance columns are ignored visibly. The normal inventory template continues directly to the existing item review.

Saved column choices can be reused at another register. They contain column names and options, not uploaded item rows. Resuming keeps the original selected mapping if it is still current; a mapping changed or removed elsewhere requires a fresh choice. A partial price file preserves blank existing cost, stock, category, low-stock and stopped-status values. Inventory still saves through the original reviewed import and receipt controller.

The release also strengthens older owner-only register requests against an employee change during input or encrypted saving. Renewing owner access by itself does not interrupt ordinary work by the same employee. Cash drawers and printer settings remain local to their own registers.

See the [validation report](Validation-Report-2.38.0.md) and [implementation plan](implementation/Implementation-Plan.md). This is an inventory improvement group, not completion of the entire roadmap or physical store acceptance.
