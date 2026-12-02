# Third-Party Notices

ToughShip (`toughship.io`) ships with zero external runtime npm dependencies in `package.json`, while bundling a small set of self-contained open-source components locally so the app runs offline with strict Content Security Policy enforcement. Each bundled component retains its original copyright and license in-tree:

| Component | Location | License |
| --- | --- | --- |
| **Node.js Runtime (Windows builds)** | `runtime/NODE-LICENSE.txt` | MIT / OpenJS Foundation |
| **PDF.js & Standard Fonts** | `dist/vendor/pdfjs/LICENSE` (`LICENSE_FOXIT`, `LICENSE_LIBERATION`) | Apache-2.0 / GPL-with-font-exception |
| **@cantoo/pdf-lib & PDF form helpers** (`upng`, `fflate`, `culori`, `html-entities`, `node-html-better-parser`, `tslib`) | `lib/mailbox-forms-vendor/LICENSE*` | MIT / BSD / 0BSD |
| **Nodemailer (local SMTP transport)** | `lib/notifications-vendor/nodemailer/LICENSE` | MIT-0 |
| **axe-core (accessibility QA test suite only)** | `tests/qa-vendor/axe-core/LICENSE` | MPL-2.0 |

All ToughShip source code, UI components, geometric counter icons, and documentation are licensed under the [MIT License](LICENSE).
