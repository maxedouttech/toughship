# E12 — Clock status beside the employee name

The existing employee group now shows Clocked out, Working, or the elapsed saved break time. The name, Switch employee and Lock controls stay visible. Clocked-out staff get a direct Clock in button; staff on a break get End break. Otherwise the button opens the existing time-clock screen for clock-out, start-break and history. No reminder configuration or automatic clock action was added.

The server's saved shift and sample time are authoritative. The display advances elapsed time with the browser's monotonic timer. It never creates a start time from sign-in or the PC wall clock. A passive visible poll and shared staff-change notifications refresh another register's view of the same employee. These reads do not touch the idle deadline, record a continuity intent or capture a continuity mutation. Unknown/offline status pauses clock writes.

Clock controls use deliberate button activation. Enter in an unrelated field cannot submit a clock action. Every mutation retains the original request UUID and displayed employee/shift context. If a reply is interrupted, Check saved clock action privately looks up that exact immutable request fingerprint, including the earlier-history index. If no receipt is found, a separate explicit Retry sends the same original UUID; no timer, frame callback or reconnect automatically retries it.

The request captures employee and physical-register scope before body parsing. The staff service rechecks the original stable authentication generation at the protected native commit boundary, after encryption. A changed employee, same-person reauthentication or expiry refuses the stale write. Rendering, source refreshes and late replies are generation-bound; an old callback cannot replace the new employee's status. The clock action's busy state belongs to its own operation and does not disable Lock or Switch employee.

Integration must place the clock request scope next to the parent's newer pre-gate request scopes, preserving the released generic register/device gate. It must not move any scope back below a catalog/reference wait. The frozen R07 source worktree remains unchanged.

Verified in isolation: 8 new focused tests; a 105-test clock/staff/history/permission cohort; and 21 actual three-register TLS browser checks, including five controlled interrupted-reply/employee-change cases. The CURRENT parent `verifyBrowserSummary(..., {verifyTests:false})` accepts the summary: 16 main checks, 5 controlled checks, browser closed, unchanged executable source hashes and business records, exit code 0 and all five fixture ports closed. The unrelated cart remains intact and hardware spools remain empty. The browser screenshot was visually reviewed at a 1024 px counter width.

All employees, time records, ciphers and devices used by the fixtures are synthetic. No live store, account, hardware, installer, source-version bump or release publication is part of this change.
