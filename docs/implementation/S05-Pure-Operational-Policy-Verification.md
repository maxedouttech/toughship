# S05 pure operational policy: focused verification

Source: `8cf1380e7289f5f36f960f239d7e8d7b3e7cef59`, parent Next
`59ba04e710f9610e75c7badc4b373845aefa8122`. Root reviewed the exact source and
static pure import closure before authorizing these five explicit entries.

Result: **125 tests passed; 0 failed, cancelled, skipped or todo; process exit 0**.
Raw output uses explicit Node TAP. The PowerShell runner captured the native
launcher exit immediately after it returned and wrote
`output/s05-policy-pure-exit.json` **before any totals parser**. The reviewed
central launcher propagates the test child's exit. No parser-derived success
substitutes for that exit receipt.

```text
runtime/node.exe scripts/test-safety/launch.mjs --test --test-reporter=tap
  tests/cancellation-operational-policy-s05.test.mjs
  tests/shipping-source-v1-extraction-s05.test.mjs
  tests/original-account-review-retention2402.test.mjs
  tests/cancellation-owner-model-s05.test.mjs
  tests/cancellation-owner-legacy-model-s05.test.mjs
```

The exact entry definitions provide 38 new policy/reservation controls, 19 pinned
V1 extraction checks, 9 history-retention checks, 39 modern model checks and 20
legacy model checks. Their actual combined TAP total is 125/125. No name filters
or imported registering suites were used.

The raw-byte manifests cover **825 production files**, using the current release
policy's complete executable trees/files/helper list (documentation excluded),
plus **9 exact test/launcher/content-policy files** and the runtime. Before and
after manifests are byte-identical, SHA-256
`d4341976ebe25826aa06c2babf678db39dd38225fb0e0b9db5ff345c46f0d256`.
These are actual file-byte hashes, including CMD bytes without normalization.
Runtime SHA-256 is
`d702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5`, the exact
approved bundled Node 24.22.1.

Original registered run root, recorded by the central launcher:

```text
C:/Users/maxwa/AppData/Local/Temp/shipsimple-test-run-x8zzON
```

The root is retained. No manual cleanup, scope replacement, retry, provider call,
business storage factory, application server, device or browser action occurred.
Normal central-launcher root allocation/ACL/preload admission was used. No full
execution-scope/QA receipt was manufactured, and no historical descriptor was
inferred or retrofitted.

Artifacts remain in this worktree:

| Artifact | SHA-256 |
| --- | --- |
| `output/s05-policy-pure-tap.log` | `700ab1d66d13212a40ec547766fdb24ef067783fbd4c886e80e77ad6d4e4bd4e` |
| `output/s05-policy-pure-exit.json` | `0a575203de87a7b0eda3eee2f5111cb2f1bdef5a080392b7c3b843148a65d9bd` |
| `output/s05-policy-pure-before.json` | `d4341976ebe25826aa06c2babf678db39dd38225fb0e0b9db5ff345c46f0d256` |
| `output/s05-policy-pure-after.json` | `d4341976ebe25826aa06c2babf678db39dd38225fb0e0b9db5ff345c46f0d256` |

This is pure component evidence. The new helpers remain unused by current
shipping callers; the central public validator still rejects V2. There is no
native/index/portable/API/UI/producer or source-hold-release activation. Nothing
here establishes carrier approval, customer refund, settled invoice credit,
physical printing, custody, delivery or release acceptance.
