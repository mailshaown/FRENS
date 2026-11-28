# Product & Technical Roadmap — Frens

**Document Status:** Iteration 0 — Phased Delivery & Post-MVP Evolution

---

## Phase 1: MVP Launch Track (Iterations 0–5 + Core Safety/Admin + QA)

```mermaid
flowchart LR
    I0["Iter 0<br/>Architecture & Brand Approval"] --> I1["Iter 1<br/>PWA Shell, Design System, Auth & Onboarding"]
    I1 --> I2["Iter 2<br/>Frens Graph & Real-Time FrenChat"]
    I2 --> I3["Iter 3<br/>RLS Hardening, Storage & Prototype E2EE"]
    I3 --> I4["Iter 4<br/>FrenCam, Drops & Vanish Timers"]
    I4 --> I5["Iter 5<br/>Moments, Inner Circle, Frenzy, Memz, Vibe & FrenCode"]
    I5 --> I7Core["Iter 7 (MVP Core)<br/>Moderation Queue & Audit Logs"]
    I7Core --> I9MVP["Iter 9<br/>22 E2E Tests, Accessibility & Staging Sign-Off"]
```

---

## Phase 2: Community & Rich Media Expansion (Post-MVP Iterations 6–8)

Unlocked strictly after MVP stability, security gates, and stakeholder approval:

1. **Social Feed & Discover (Iteration 6):** Chronological friends-first photo/text/video posts, nested comments, saved posts, and moderated interest communities (Gaming, Music, Art, Tech, Photography, Sports, Lifestyle).
2. **Full Administration & Analytics Suite (Iteration 7 Expansion):** Appeals center, cohort health telemetry, automated storage quota alerts.
3. **Voice & Video Communication (Iteration 8):** Push-to-record voice notes with waveform scrubbers; 1:1 WebRTC Voice & Video Calls backed by STUN/Coturn infrastructure after cost/TURN bandwidth approval.

---

## Phase 3: Native Mobile & Audited Multi-Device Security

1. **Native iOS & Android Apps (`apps/mobile`):** Expo + Expo Router sharing `@frens/types`, `@frens/utils`, and `@frens/security`, integrating `expo-camera`, `expo-notifications` (APNs/FCM), and hardware-backed `expo-secure-store` Keychain/Keystore.
2. **Independent Security Audit & Multi-Device E2EE Sync:** External cryptographic audit, device-to-device QR key transfer, and Messaging Layer Security (MLS) evaluation for encrypted Frenzy groups.

---

## Phase 4: Ethical Future Monetization (`Frens Plus` — Post-MVP Only)

Designed so core messaging, privacy, and friendships remain **100% free, ad-free, and tracker-free**:

- **Frens Plus (Optional Subscription):** Expanded **Memz** high-res cloud vault quota (e.g., 50 GB), custom app icons & profile shader accents, exclusive artist sticker packs, and advanced non-destructive media editing presets.
- **Creator & Community Supporter Badges:** Optional opt-in community patronage in Discover.
- **Permanent Non-Monetization Guardrails:** Never sell private messages, never scan DMs for ad targeting, and never gate basic privacy or safety controls behind a paywall.
