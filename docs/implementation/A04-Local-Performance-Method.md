# A04 local performance method

This is an isolated audit on `1c5b5ff32434ecc55336074681f4e971b228bc7b`. No production change is approved by this method alone. Before/after comparisons must use the same final harness, sample count, data, managed browser and explicit environment labels.

## Environment and scope

The fixture uses the actual full app with memory-only synthetic business data, three same-host loopback TLS register runtimes and a 500-product catalog under the existing cap. The main counter is measured. All ports are allocated; no real profiles, production store files, carrier accounts, hardware calls, payment or label purchases are used. The pinned QA runtime/dependencies/browser are read back. Browser profiles and caches belong to this worktree.

The development Windows PC is **not store hardware**. CPU model, logical cores, memory, Windows release, Node, Chromium and viewport are recorded. A quiet measurement window means no competing ShipSimple automated cohorts; ordinary host applications are not suspended. This is not a physical store, actual Wi-Fi, cold Windows boot, field Core Web Vitals or novice typing study.

Two profiles are planned:

- Development PC, unthrottled browser over loopback.
- Explicit simulation: browser transport 100 Mbps download, 40 Mbps upload, 20 ms configured latency; renderer CPU slowdown 4x. The backend and same-host TLS peers are not CPU/network throttled. This does not certify a particular store PC or Wi-Fi network.

## Samples and measurements

Use at least 20 completed samples per meaningful scenario/profile for the reported sample p50/p95. Retain every raw sample and report nearest-rank percentiles, min/max and sample counts. Fewer samples are exploratory and cannot establish an acceptance percentile. Do not silently remove slow samples; explain failures and rerun a separately labelled complete cohort.

Cold means a fresh owned browser context and disabled HTTP cache. The request guard uses CDP Fetch rather than Playwright routing, because routing would disable the cache and make the warm-cache claim misleading. The same guard is present in both cohorts; its automation overhead is not a store-hardware result. Warm reload enables the HTTP cache and records actual cache-served events; it does not assume that every resource is cacheable. PIN-ready is measured from browser navigation time origin until the visible PIN input is enabled. Navigation begins with `commit`, rather than waiting for all late resources and overstating the first interactive PIN time. A resource/load metric can still be incomplete at that moment. Warm startup is an already authenticated reload until the register action is enabled; it is a different scenario from the initial PIN gate.

Automated sign-in timing includes programmatic person selection/PIN fill/click and UI acknowledgement, not human typing speed. Owner access for authorized workspaces is established outside those timings. A fixed 500 ms harness-only settling interval precedes delayed workspace measurements; it is not an app delay or a counter step.

Record first opening of Register, Settings, Mailboxes and Reports, then reopening Register. Include necessary More tools navigation in workspace latency. Record a last-product search and barcode Enter-to-saved-cart acknowledgement using the actual 500-item catalog. Wait for painted interactive content, rather than merely the presence of an empty modal header.

After the main-workspace/heap measurements, also record the existing launcher-handler invocation to interactive content for the catalog editor, purchasing, label designer and bookkeeper export, then their reopen. These programmatic handler measurements exclude menu discovery/navigation and are labelled separately; they establish first-load regression bounds for candidate infrequent tools, not a novice task time. No preview/purchase/print/save is submitted in those tools.

Before the views and afterward, record resource count/type/decoded and transfer bytes, DOM elements/nodes, dialogs, listeners, JS heap, navigation/paint timings and observed long tasks. JS heap after an explicitly labelled post-workspace collection is separate from ordinary heap measurements; it is not total browser/Windows working set. Browser observer/automation overhead is common to both cohorts and remains a limitation.

## Preservation and privacy

Each completed sample keeps a typed sender and an unpaid scanned cart item while opening other workspaces. The measured warm flow must find the same unfinished work. After its measurements, the harness deliberately abandons only its own cart, never the fixture's unrelated preservation cart. No sale/payment is completed. Exact unrelated-cart, shared-settings and catalog checks complement the zero-sale and zero-hardware controls; benchmark draft events are expected to remain until the disposable fixture closes.

All resources remain local. No CDN, fonts, telemetry, service worker cache, CSP weakening, framework replacement, minification or limit increase is proposed. Any later lazy loader must bind the original employee/PIN/owner/station before import awaits, refuse late opening after navigation/access changes, preserve focus/forms, own only its generation's completion work, and retry a failed module/style fetch without a dead end.

## Decision gate

Static import sizes are candidate discovery, not measured latency savings. First publish the quiet baseline and propose two or three bounded changes with explicit before/after goals. Implement only after parent review. Keep a change only if the repeated same-profile measurements show useful benefit without a meaningful everyday-workspace regression, and its controlled access/navigation/failure tests pass. Real store-PC budgets and field acceptance remain separate.

## Incomplete first cohort

The 2026-11-04 first long attempt completed 40 raw browser cases (20 per profile) but failed its final independent preservation check. The separate bootstrap control session had outlived its 30-minute authorization window. The fixture returned exit code 1 and the runner recorded `fetch failed`; its stderr was not persisted, so an exact authorization error code is unavailable. No privilege was renewed. This is **INCOMPLETE exploratory evidence**, not a passing performance, browser, preservation or release gate. Raw cases, source/test identities and independently checked closure of all five owned ports and the QA profile are retained in `output/a04-baseline-incomplete/`.

The repaired method must checkpoint each completed case, inspect preservation with a new ordinary synthetic control session outside timing, and support an explicit pause or stop only between completed cases. An interrupted or failed cohort cannot become a passing one by keeping only its successful timings. A new accepted before/after cohort needs the same final harness and a newly authorized quiet window.
