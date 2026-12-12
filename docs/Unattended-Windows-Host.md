# Start the store before Windows sign-in

This optional mode is for the owner and the person setting up the store PCs. Ordinary staff continue using the ToughShip desktop shortcut and employee PIN screen. It uses a managed Windows scheduled task, not a SYSTEM service. No task, Windows account or credential is installed automatically.

```text
Windows starts
      |
Password-logon task under the ORIGINAL Windows user
      |
Protected supervisor: exact store roots + program identity
      |
Normal startup             Saved update hold
      |                         |
Existing store +           Health-only screen
existing network          No store/network/promotion/background startup
```

## The identity matters

The account must be the same Windows user SID that already opens this PC's records, network profile and continuity profile. A Windows Hello PIN is not the account password. SYSTEM, Local Service, Network Service, S4U and an interactive-only task are not supported substitutes. CurrentUser DPAPI encryption stays unchanged; this feature does not move the records to machine-wide encryption.

Windows itself stores the password needed for Password-logon scheduling. ToughShip does not write it to its data, task XML, process arguments or logs. The deliberate native registration step uses Windows `Get-Credential` and passes that credential to the Windows task API in memory. The setup person must confirm the store's account policy, batch-logon permission, password maintenance and DPAPI/profile availability. If those requirements cannot be met, keep the existing **Open automatically after Windows sign-in** mode and document that a Windows sign-in is required after restart.

Microsoft documents [Password and S4U task logon types](https://learn.microsoft.com/en-us/windows/win32/api/taskschd/ne-taskschd-task_logon_type), including S4U's lack of access to encrypted files, and the [native COM task registration credential](https://learn.microsoft.com/en-us/windows/win32/api/taskschd/nf-taskschd-itaskfolder-registertask). Registration uses that direct COM call so the password is not a PowerShell cmdlet parameter or process argument. These describe Windows capabilities; they do not prove the store's actual logged-out startup.

## Deliberate one-time setup

Use the approved complete package with the release-identity and managed-maintenance protocol 1 modules. Finish store, network and continuity identity setup first. The supervisor requires all three original protected profiles and refuses a missing profile or an empty replacement store. If a continuity profile has never been saved, keep the existing after-sign-in startup mode until the setup person finishes that deliberate device-identity setup; no connection is invented for this feature.

1. Save a checked encrypted backup and keep its separate recovery kit/password. Review every register/replica so there is one authoritative store.
2. While signed in as the existing Windows user, open PowerShell in the approved ToughShip folder. Use the existing absolute paths for this register. The command prompts for each folder.

   ```powershell
   .\windows\managed-host-task.ps1 -Action Prepare -MetadataDirectory (Read-Host "Host metadata folder") -BusinessDirectory (Read-Host "Business records folder") -NetworkDirectory (Read-Host "Store network folder") -ContinuityDirectory (Read-Host "Continuity folder") -Confirmed
   ```

   Review the reported Windows identity, node ID and root binding. Metadata must be separate from business, device and program folders. Preparation leaves hosting **stopped**.
3. In an elevated PowerShell under that same Windows identity, run the script with **Install**, the same metadata directory and **-Confirmed**. Enter that account's password in the Windows credential prompt. A different account is refused. Installation replaces only an exactly matching ToughShip task; an unexpected collision is retained. It disables only ToughShip's recognized per-user sign-in startup file after the matching task has been verified. Other startup entries are kept.
4. Finish current work and restart Windows. At this first commissioning restart, the prepared host remains stopped. Sign into the intended user without launching the old counter server. The boot task should already have opened the stopped supervisor; otherwise use **-Action Start**. Use **-Action Enable -Confirmed** to deliberately start the owned counter process. An occupied port is reported; it never kills or adopts the unrelated process.
5. Check **-Action Status** and use the ordinary desktop shortcut. A registered task, requested start or expected saved release is not proof of a running host. The private owned-process probe must confirm the exact measured release/build and original store binding.
6. Reboot again and leave Windows at its sign-in screen. From another register, verify the existing authoritative connection, exact release and preserved work. Test the spare and witness separately before relying on automatic continuation.

Commands use only paths and operation IDs. Never paste a Windows password into a command. If a response is interrupted, retain its original `--operation` UUID when retrying an effect through `managed-host-setup.mjs` or the commissioned provider.

## Stops, maintenance and recovery

**Disable -Confirmed** saves a durable stopped state before stopping the exact owned child. The stopped state survives a Windows restart. **Remove -Confirmed** only removes the matching task after hosting is disabled; it keeps all protected records and metadata. A desktop shortcut still opens the normal counter; do not manually launch a second server while commissioning.

The supervisor launches only the configured runtime and app release. It checks the current Windows SID, CurrentUser DPAPI profiles, canonical nonlinked roots, directory file identities, runtime SHA-256 and measured app build. It does not infer ownership from a process name or an HTTP 200 response. A missing or changed profile stops startup; it does not create default folders or a separate store.

If a supervisor crashes, its child closes on private IPC disconnect. The Windows task has bounded failure restart settings. The child watchdog uses bounded backoff and restarts only its own child, with the same roots. It does not resubmit payments, purchases, email or printing. Original uncertain actions still need their original provider/queue/receipt checks. A stale supervisor lock can be reclaimed only when the original PID is confirmed absent. A live or reused PID is kept for the setup person's review; no other process is killed.

An update stop is different from disabling ordinary hosting. The saved plan/barrier/authority head remains a nonexpiring local hold. A held reboot is health-only: it opens no business store, network worker, continuity monitor, promotion or scheduled work. A missing authority or unreadable pause does not release that hold. Only the exact original plan plus a fresh verified resume proof may clear it, followed by an explicit process restart.

The generic cluster-update controls remain unavailable until the store has a commissioned current-owner authorization broker, positive protection acknowledgments for every active browser, durable cluster-wide authority pause and suppression of promotion, exact backup/preservation checks, and fresh verified resume hooks. The local pipe secret is not a substitute for fresh employee/owner approval. R04's **Apply** remains disabled without those complete providers.

## An approved restore replaced a folder

A legitimate cold restore can replace a directory's file identity. The host reports **HOST_REBIND_REQUIRED** and remains stopped. Keep the former folder and inspect the original recovery outcome first. If another register/replica can operate, join that authoritative store instead of creating a competing restored store.

After the approved recovery, use **Disable -Confirmed**, inspect **Status**, then **Rebind -Confirmed**. Rebind is explicit, revision checked and limited to the same original paths, same Windows SID and still-readable original logical connection identity. It changes the saved directory identities only. It does not copy records, waive carrier/payment checks, clear an update hold, reset credentials or choose another root. Then deliberately enable hosting and reconcile all registers to the single authoritative store.

If recovery is still staged, **HOST_RESTORE_REVIEW_REQUIRED** names the safe path: disable unattended hosting, complete that original checked recovery through the ordinary launcher under the original Windows account, review it, stop the ordinary instance, then rebind. The managed host does not apply a staged directory swap between checking its root and opening the store.

An approved connection/certificate renewal uses a separate stopped-only `replaceProfileBinding` operation tied to its original plan and exact old/new logical identity hashes. It cannot change a path or start a process. Routine network counters, leases and continuity active-generation changes are not pinned as immutable file bytes; the original station, cluster, mode/role, TLS pin and signing identity are checked. Unknown identity drift remains paused for review.

## Proven here and still to test at the store

Isolated tests use real Windows SID lookup, CurrentUser DPAPI round trips, PowerShell XML/AST parsing, named pipes and owned child-process IPC. They do not install tasks/services, enter real account credentials, alter Windows policy, use counter ports or operate physical devices. Other OS effects and authority/drain/resume controls are injected.

Real acceptance still requires actual task registration under the intended account; complete power-cycle startup before any interactive login; missing-network and clock/authority restart behavior; every required witness/replica; account password rotation and profile availability; and each register's own printer, drawer and scale. Hardware is not moved between registers. Session-zero printer visibility must be proved with the actual Windows queues before unattended physical printing is relied on. Preserve rollback/recovery instructions and the approved package separately.

The protected host sidecar is capped at 1 MiB and 256 operation receipts. Capacity refuses another operation and keeps history. It is local machine/account setup, not part of a portable business backup or a grant of cluster authority. Keep its original file for recovery review; do not copy it to another PC and expect the same user DPAPI or device ownership.
