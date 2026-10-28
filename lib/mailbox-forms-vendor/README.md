# Server-only PDF dependency

This directory contains an independently bundled maintained MIT fork, @cantoo/pdf-lib 2.11.1. It is used only by the local Node server to load the pinned official USPS Form 1583 and draw bounded text/checkmarks. There is no arbitrary-PDF upload/parser route and this directory is not a browser asset path.

The upstream prebuilt UMD was not retained. A fresh production dependency tree pinned pdf-lib 2.11.1 and overrode fflate to 0.8.3 to avoid GHSA-px8p-9vwx-vf98 (the ZIP64 loop advisory affecting fflate 0.8.0–0.8.2). The bundle was produced with esbuild 0.28.2, bundle/platform=node/format=cjs/minify, from the package's cjs/index.js. Installation used --ignore-scripts. No root project dependencies or build scripts were changed.

manifest.json records exact package versions, npm SHA-512 integrity values, licenses, bundle size and SHA-256. audit-2026-10-28.json records the npm production audit result (zero reported advisories at verification time). This is a point-in-time result, not a future security guarantee. Included license/copyright notices cover all runtime dependencies and the vendored UPNG code. The runtime verifies the bundle hash and pinned official PDF hash before first use.

Primary references: https://github.com/cantoo-scribe/pdf-lib and https://registry.npmjs.org/@cantoo%2fpdf-lib/2.11.1
