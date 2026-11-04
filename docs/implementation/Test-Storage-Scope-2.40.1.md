# Test storage protection: source checkpoint

Status: source and test definitions only. No test, fixture, application storage constructor, Windows native operation or cleanup has been executed for this checkpoint. It must be combined with the strict factory, runtime and server admission changes and reviewed before execution. E18 remains frozen separately.

## Two complementary boundaries

Low-level native storage factories require an explicit directory and reject unsupported `memory` options before defaults, DPAPI, reads or mkdir. Those changes are owned by the other storage-safety groups. They catch an omitted-directory diagnostic even when no test flag exists.

This group adds an isolated-test scope. It prevents application storage from escaping an original registered run root once a process declares it is a test. It is accident prevention, not an arbitrary-JavaScript sandbox: raw filesystem calls and code that deliberately strips all test indicators are not globally monkeypatched. A bare production CLI launch is not inferred to be a test. Use the guarded launch entry for direct pilots and require explicit factory paths universally.

`scripts/test-safety/launch.mjs` supports Node `--test` and ordinary pilot/fixture entry files. `createTestExecution` validates the temporary parent and exact `shipsimple-test-run-` prefix before allocation, creates one fresh run root, restricts its Windows ACL, records its original directory identity and nonce, and writes a private descriptor. It redirects LOCALAPPDATA, APPDATA, TEMP and TMP inside the root as secondary protection. No business record is seeded by registration.

The child receives both a Node preload argument and inherited NODE_OPTIONS. The preload validates the descriptor before the application's module graph. Node/browser proof wrappers create a scope, or borrow the already active one; the QA runner requires that scope and propagates it. Playwright's existing separately checked source-local browser-profile/daemon lifecycle remains unchanged; its child TEMP/TMP now remain inside the registered run. The original scope is also passed explicitly to the three current/extracted first-launch fixture processes. Those fixtures verify their owned path and redirect their fresh LOCALAPPDATA before dynamically importing the app.

## Synchronous application contract

`assertTestStoragePath(directory)` returns true or throws TestStorageScopeError. An undeclared production process passes through; native factory admission still requires its explicit directory. Declared tests require the exact original mode/descriptor, nonce, marker bytes and root identity. Existing ancestors are checked for links or changed real locations; missing descendants are allowed only under the original root. The check is synchronous so original publication boundaries can call it without creating an await race. The descriptor is captured privately; later clearing or replacing environment values cannot turn the process back into production.

`requireTestStorageScope()` validates and returns frozen metadata. `isIsolatedTestProcess()` identifies a declared scope, Node test context/argument, or an entry under this checkout's tests directory. Missing metadata in a declared process fails closed. It does not treat any arbitrary ancestor named Tests as proof of test intent.

`testChildEnvironment(overrides)` preserves the original descriptor and preload and verifies all four child environment paths remain owned. `testNodeArguments(args)` returns the original preload as a file URL plus the literal arguments. Use both for actual app processes and Workers that replace execArgv or build an explicit environment; inherited environment alone must not be assumed when a child deliberately rebuilds it.

`assertTestNativeEffect(effect,{target,injected})` allows a trusted virtual boundary explicitly. Real storage ACL, DPAPI, Startup-file and desktop-shortcut effects additionally require an actual owned target. Global firewall/trust/service/desktop-launcher effects remain denied even if an executable lives inside the run root. These options are trusted code, never request or business-record properties. Ephemeral TLS certificate generation is not a trust-store mutation and is not blanket-disabled. The native Startup adapter identifies injected filesystem calls by function/object identity. The real desktop launcher is denied before it can probe/adopt the live port or invoke Windows GetFolderPath.

## Retention and evidence

There is no recursive-delete implementation in the new allocator/launcher. Registered run roots and descriptors are retained on success, failure and uncertainty. They are a new explicit retained-root category, separate from the eight pre-existing preserved diagnostic residues. `recordClosed` only records a normal-closed state after a trusted caller supplies independent owned-child/browser/fixture shutdown evidence; it never deletes the root. A generic pilot exit cannot manufacture that evidence. Existing approved fixture and QA lifecycles keep their own scoped cleanup policy; no rejected cleanup is retried.

The Node/browser proof wrappers include the registered descriptor and truthful retained-root status. Registration alone does not claim tests passed, native devices worked, real store records were preserved, children closed or cleanup completed.

The new tests are definitions awaiting combined review. They cover owned/outside admission, child and nested propagation, malformed/missing/changed metadata before main code, native global-effect refusal, no recursive cleanup and first-launch import order. Integration acceptance still needs the combined actual child/Worker/native/file-publication tests, protected fixture/browsers, independent closed-port/root evidence and a source-bound complete release run. No such result is claimed here.

The source-only review follow-up captures directory identity using bigint lstat device, inode and birthtimeNs as exact decimal strings; it does not pass Windows 64-bit identifiers through Number. A05 QA_FILES now binds the core guard, allocator, preload and direct launcher. Allocation also rejects every declared test process lacking an inherited descriptor, including a direct tests-directory script outside node --test, before mkdtemp. The deliberate central launcher and release wrappers remain allocators. Additional definitions cover those boundaries; none has been executed for this checkpoint.
