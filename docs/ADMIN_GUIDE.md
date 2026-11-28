# Administration & Trust-and-Safety Guide — Frens

**Document Status:** Iteration 0 — Governance & Moderation Operations Manual

---

## 1. Least-Privilege Administrative Role Matrix

Every action inside `/admin` is gated on both server middleware and PostgreSQL RLS via `public.has_admin_role(...)`.

| Capability                                                               | `read_only_analyst` | `support_agent` | `moderator` | `platform_admin` | `super_admin` |
| ------------------------------------------------------------------------ | :-----------------: | :-------------: | :---------: | :--------------: | :-----------: |
| View aggregate operational metrics (no private chats)                    |         Yes         |       Yes       |     Yes     |       Yes        |      Yes      |
| Search accounts & view permitted account status metadata                 |         No          |       Yes       |     Yes     |       Yes        |      Yes      |
| View & claim moderation queue cases (`moderation_cases`)                 |         No          |    Read-Only    |     Yes     |       Yes        |      Yes      |
| Dismiss report / remove reported public or voluntarily-submitted content |         No          |       No        |     Yes     |       Yes        |      Yes      |
| Restrict or temporarily suspend abusive account                          |         No          |       No        |     Yes     |       Yes        |      Yes      |
| Permanently terminate account or restore suspended account               |         No          |       No        |     No      |       Yes        |      Yes      |
| Review appeals & override moderator actions                              |         No          |       No        |     No      |       Yes        |      Yes      |
| View immutable `admin_audit_logs`                                        |         Yes         |       No        |     No      |       Yes        |      Yes      |
| Grant / revoke `admin_roles` & modify `application_settings`             |         No          |       No        |     No      |        No        |      Yes      |

---

## 2. Privacy Boundaries for Administrators

1. **Zero Analytics Peeking:** Operational dashboards display aggregate counts only (registered users, DAU/MAU, active communities, report volume, queue SLA, storage bytes, error rates) — **never** private conversation threads, Memz libraries, or Inner Circle rosters.
2. **E2EE Reporting Integrity:** Administrators cannot silently decrypt end-to-end encrypted messages. When a user reports harassment or threats inside an encrypted thread, the client report dialog transparently asks whether the reporter consents to attach the specific reported message payload (`voluntary_evidence_json`) for moderator review.

---

## 3. Moderation Workflow & Escalation SOP

```mermaid
stateDiagram-v2
    [*] --> Submitted: User submits report
    Submitted --> Acknowledged: Auto-receipt sent to reporter
    Acknowledged --> Assigned: Moderator claims case
    Assigned --> Investigating: Evidence & prior history reviewed
    Investigating --> Resolved_Dismissed: No violation found
    Investigating --> Resolved_Restricted: Feature cooldown (24h-7d)
    Investigating --> Resolved_Suspended: Account login suspended
    Investigating --> Escalated_PlatformAdmin: Severe threat / exploitation
    Escalated_PlatformAdmin --> Terminated: Permanent account ban
    Resolved_Restricted --> Appealed: User files appeal
    Resolved_Suspended --> Appealed: User files appeal
    Appealed --> Restored: Platform Admin upholds appeal
    Appealed --> Terminated: Violation confirmed
```

### Mandatory Audit Trail

Every moderation decision requires a structured `action_type` and a non-empty human-written `reason` (`>= 10` characters), recorded atomically in `admin_audit_logs` (`actor_id`, `actor_role`, `action`, `target_table`, `target_record_id`, `reason`, `created_at`).
