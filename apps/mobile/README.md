# Frens Mobile (`@frens/mobile` — Prepared Expo + React Native Workspace)

Per MVP scope (`PRODUCT_REQUIREMENTS.md` Section 5 & `ROADMAP.md` Phase 3), the initial launch prioritizes the installable Progressive Web Application (`apps/web`), while isolating all domain validation, cryptographic envelopes, and UI design tokens into shared workspace packages so native iOS and Android builds reuse 100% of core logic:

- **Shared Validation & DTOs:** `@frens/types` & `@frens/utils`
- **Shared E2EE & Signed Media Helpers:** `@frens/security` (swapping browser `IndexedDB` key storage for hardware-backed `expo-secure-store`)
- **Shared Brand & Concept C Tokens:** `@frens/ui` (`#D4FC53`, `#141414`, `#7856FF`, `#FF704B`, Logo Concept 1)
- **Planned Native Integrations (Iteration 8+):** `expo-router`, `expo-camera`, `expo-notifications`, `expo-secure-store`.
