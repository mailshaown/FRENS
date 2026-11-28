# Frens Network — Phase 2 Architecture Assessment & Specification (`v0.5.0-phase2`)

**Brand Name:** Frens (`frens.`)  
**Phase 2 Tagline:** _Your People. Your Vibe. Your Space._  
**Product Philosophy:** _Connect more. Scroll less._  
**Core Privacy Principle:** _Your People. Your Vibe. Your Space. Your Permission._

---

## 1. Existing Phase 1 (`v0.4.0`) Preservation Assessment

Before designing Phase 2, we audited the complete Phase 1 codebase (`packages/types`, `packages/utils`, `packages/security`, `packages/ui`, `apps/web`, `apps/mobile`, `supabase/migrations`, and `tests/`):

- **Preserved Components & Tables:**
  - `users_auth`, `auth_tokens`, `profiles`, `user_private_account`, `user_settings`, `privacy_settings`, `user_devices`, `user_sessions`, `public_encryption_keys`, `user_totp`, `user_interests`, `blocked_users`, `friend_requests`, `friendships`, `inner_circles`, `inner_circle_members`, `profile_invites`, `media_assets`, `conversations`, `conversation_members`, `messages`, `message_attachments`, `message_receipts`, `message_reactions`, `pinned_messages`, `drops`, `drop_recipients`, `moments`, `moment_views`, `moment_reactions`, `memory_albums`, `memories`, `notifications`, `notification_preferences`, `moderation_cases`, `safety_reports`, `admin_roles`, `admin_audit_logs`, `communities`, `community_members`, `posts`, `post_media`, `comments`, `post_reactions`, `saved_posts`, `hidden_posts`, `follows`, `call_sessions`.
- **Non-Destructive Additive Migration Strategy:**
  - All Phase 1 tables, columns, REST routes, WebSocket events, and UI test selectors (`E2E-01` through `E2E-28`) are 100% preserved.
  - Phase 2 entities (`profile_vibes_meta`, `crews`, `crew_memberships`, `crew_invitations`, `sidequests`, `sidequest_memberships`, `sidequest_invitations`, `sharing_requests`, `sharing_grants`, `sparks`, `spark_participants`, `spark_join_requests`, `spark_messages`, `conversation_threads`, `thread_messages`, `loop_topic_preferences`, `vibe_check_terms`, `vibe_check_bookmarks`, `vibe_check_suggestions`) are introduced additively.

---

## 2. Centralized Authorization Service (`evaluateContentAuthorization`)

Phase 2 introduces a single centralized authorization evaluator in `FrensDatabase` that enforces privacy boundaries across **direct API calls, feeds (`The Loop`), search (`globalSearch`), notifications, shared references, and signed media URLs**:

```mermaid
flowchart TD
    Req["Actor requests Post / Reference / Media / Crew / SideQuest / Spark"] --> BlockCheck{"Blocked Either Way?"}
    BlockCheck -- Yes --> Deny["DENY (403 / 404)"]
    BlockCheck -- No --> ScopeCheck{"Evaluate Scope Boundary"}
    ScopeCheck -- "Crew Scope" --> CrewMem{"Active Member of Crew?"}
    CrewMem -- Yes --> Allow["ALLOW"]
    CrewMem -- No --> GrantCheck{"Active Unrevoked OP SharingGrant for Actor's Destination?"}
    ScopeCheck -- "SideQuest Scope" --> SQMem{"Accepted Member of THIS SideQuest?"}
    SQMem -- "No (Even if Parent Crew Lead!)" --> GrantCheck
    SQMem -- Yes --> Allow
    ScopeCheck -- "Spark Scope" --> SparkAuth{"Authorized Spark Participant?"}
    SparkAuth -- Yes --> AllowScoped["ALLOW (Spark Only — Zero Originating Crew Access)"]
    SparkAuth -- No --> Deny
    GrantCheck -- Yes --> AllowRef["ALLOW (Reference Only — No Redistribution Without New OP Grant)"]
    GrantCheck -- No --> Deny
```

### Key Architectural Invariants

1. **SideQuest Isolation from Parent Crew Leads:**
   - A `SideQuest` branches from a parent `Crew` (or parent `SideQuest` up to depth `4`), recording `parent_crew_id` and optional `parent_sidequest_id` purely as a social lineage link visible only to authorized members.
   - Any member of a Crew can create a SideQuest and become its `quest_lead` **without** approval from the parent `crew_lead`.
   - Authorization checks for a SideQuest (`canAccessSideQuest(userId, sidequestId)`) check **only** `sidequest_memberships WHERE sidequest_id = ? AND user_id = ? AND status = 'active'`. Parent `crew_lead` or `admin` roles grant **zero** access to SideQuest existence, membership, posts, or threads.
2. **OP-Controlled Sharing (`SharingRequest` & `SharingGrant`):**
   - Cross-boundary sharing (Crew $\to$ SideQuest, SideQuest $\to$ Parent Crew, SideQuest A $\to$ SideQuest B, Crew A $\to$ Crew B, Private/Crew $\to$ Public Loop, or Private/Crew $\to$ External DM) never duplicates content.
   - Instead, it creates a `sharing_requests` row (`status = 'pending'`). Until the Original Poster (`op_user_id`) approves, the target destination cannot read the post or its media.
   - Upon OP approval, a destination-bound `sharing_grants` row (`post_id`, `destination_type`, `destination_id`, `revoked_at IS NULL`) is created.
   - If the OP calls `revokeSharingGrant(opUserId, grantId)` or deletes the original post, `revoked_at` is set immediately and all future reads/renders in that destination are blocked.
3. **Spark External Participant Containment:**
   - External users approved into a `request_to_join` Spark (`spark_participants`) can view and message **only** inside that Spark (`canAccessSpark(userId, sparkId)`), and are never added to `crew_memberships` or `sidequest_memberships`.
4. **Local Privacy-Preserving `Vibe Check`:**
   - Contextual slang detection and dictionary lookups run 100% locally against the curated multi-context `vibe_check_terms` table without transmitting private messages to any external third-party AI API.
