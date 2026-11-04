# Original private entry scope

The next-release integration captures the accounting-export and imported-label
request's employee, permission-policy revision, owner lease where required, and
physical register synchronously before the first staff-service await. It then
composes the existing post-load employee check and preserves the scoped session's
base identity. The bounded accounting reader and accepted imported print-result
recovery remain unchanged. Ordinary imported-label reads still use counter access.

Carrier programs now use that same original-scope helper, retaining their separate
store-location guard and original native owner binding. Existing carrier access
errors retain their established code and status. Supported permission changes
already invalidate employee authentication and were caught by the earlier helper;
policy-only source replacement checks are additional consistency hardening, not
evidence of a reachable bypass through the normal permission settings screen.

The regression checkpoint is `3055acbf11082c6f4bf22b205b91b49054d3c75c`,
before the implementation change. The actual main-handler tests target its first
resolved staff-service await; this is a controlled handler boundary rather than a
full HTTP or real store claim. Separate protected-file tests hold encryption and
the continuity publication lock with unchanged person, PIN and owner lease.
Passing/failing execution evidence will be recorded after the independent quiet
performance measurement finishes. No test result is claimed by this document.

No payment, purchase, refund, print, backup, schema, retention or limit is changed.
