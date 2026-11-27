# Known Limitations & Transparent Disclosures — Frens

**Document Status:** Iteration 0 — Living Disclosure Register

Per engineering governance, Frens never makes unsupported claims regarding cryptography, device deletion guarantees, or OS-level capabilities. All active architectural and platform constraints are disclosed here and in user-facing UI primers.

---

## 1. Ephemeral Media (`Drop`, `Vanish`, `Moments`) Limitations

1. **Screen Capture & External Recording:** Web browsers (and mobile OS environments against external cameras) cannot cryptographically prevent a recipient from photographing their display, using OS screen-recording utilities, or copying visible text while a message or Drop is open. Browser `visibilitychange` / keyboard shortcut heuristics are unreliable and can be bypassed; Frens therefore warns users clearly rather than promising screenshot prevention.
2. **Rolling Infrastructure Backups:** While PostgreSQL RLS immediately blocks read access at `expires_at` and `pg_cron` deletes expired rows and Storage blobs within ~60 seconds, encrypted infrastructure snapshots (when enabled in production) may retain underlying disk blocks until the rolling backup retention window expires.
3. **Offline Recipient Cache Prior to Expiry:** If a recipient legitimately viewed a non-`view_once` message while online and immediately placed their device in airplane mode before `expires_at`, the in-memory DOM view persists until client timer tick, tab close, or reconnection sync clears it.

---

## 2. End-to-End Encryption (E2EE) Prototype Status

1. **Un-Audited Prototype:** E2EE 1:1 messaging uses standard Web Crypto API / `libsodium` primitives (`@frens/security`), but the end-to-end integration has **not yet undergone an independent third-party cryptographic security audit**. It is labeled in-app as a prototype capability and is not marketed as Signal-equivalent.
2. **Single-Device Browser Keystore in MVP:** Private keys reside in browser `IndexedDB`. Clearing browser site storage without exporting a key-backup bundle makes prior E2EE ciphertext unreadable on that browser profile. Multi-device encrypted synchronization is scheduled Post-MVP.
3. **Local Search Only for E2EE:** Server-side search intentionally cannot index E2EE ciphertext; searching encrypted messages operates only over locally decrypted session/cached history.

---

## 3. Progressive Web Application (PWA) Platform Constraints

1. **iOS / iPadOS Web Push:** Apple Safari requires users on iOS/iPadOS `16.4+` to install Frens to their **Home Screen** (`display-mode: standalone`) before Web Push API subscriptions can be granted. Frens detects mobile Safari and displays clear step-by-step install guidance.
2. **Camera & Torch Hardware APIs:** `MediaStreamTrack` torch/flash control (`fillLightMode` / `torch: true`) is supported on Chromium Android browsers and select mobile devices, but is unavailable on desktop webcams and restricted on iOS Safari WebKit; the flash toggle gracefully hides or uses a screen-glow front-flash fallback where hardware torch is unsupported.
3. **Background Sync:** Background message pre-fetching while the PWA is completely closed depends on push notification wakeups and OS battery policies rather than persistent background sockets.

---

## 4. Launch Age Eligibility (`18+` MVP Policy)

- The MVP enforces an **18-and-over** registration policy based on user-supplied Date of Birth verification. Support for younger teen cohorts (`13–17`) is intentionally disabled until dedicated child-safety workflows, parental/guardian controls where applicable, and regional legal reviews are completed.
