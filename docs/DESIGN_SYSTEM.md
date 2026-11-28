# Branding & Design System Specification — Frens (`frens.`)

**Document Status:** Approved Baseline — **Logo Concept 1 (Kinetic Overlap)** + **Visual Concept C (Editorial Raw / Zine Pulse)**

---

## 1. Brand Identity Architecture

- **Brand Name:** Frens
- **Wordmark Styling:** `frens.` (strictly lowercase with signature Electric Lime or high-contrast terminal period)
- **Pronunciation:** _Friends_
- **Primary Tagline:** _Your people. Your vibe._
- **Secondary Tagline:** _Chat. Capture. Connect._
- **Brand Philosophy:** _Social without the pressure._
- **Personality Attributes:** Youthful, tactile, premium, playful, expressive, minimalist, calm, internationally legible.

---

## 2. Color System & Accessibility Contrast Rules (WCAG 2.1 AA)

### 2.1 Core Brand Palette

| Token Name         | Hex       | CSS Variable       | Primary Role                                                       | Accessibility / Contrast Mandate                                                                                                                                                                                       |
| ------------------ | --------- | ------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Electric Lime**  | `#D4FC53` | `--frens-lime`     | Primary brand accent, active pills, Camera CTA orb                 | **14.7:1 (AAA)** against `#141414` Midnight Black. **1.18:1** against `#FFFFFF` — **NEVER** use `#D4FC53` as text or thin icon stroke directly on white/light surfaces; always pair `#D4FC53` fill with `#141414` ink! |
| **Midnight Black** | `#141414` | `--frens-midnight` | Primary dark surface & primary light-mode ink                      | **16.7:1 (AAA)** against `#F7F7F7` Cloud White; **18.1:1 (AAA)** against `#FFFFFF`.                                                                                                                                    |
| **Digital Violet** | `#7856FF` | `--frens-violet`   | Secondary accent (Inner Circle rings, E2EE verified badge)         | **4.62:1 (AA)** with `#FFFFFF` white text; **4.1:1 (AA Large/UI)** against `#141414` (use `#9B82FF` tint for small body text on dark surfaces to maintain `>= 5.8:1`).                                                 |
| **Cloud White**    | `#F7F7F7` | `--frens-cloud`    | Light mode app canvas & subtle input fills                         | Base light canvas freeing cards (`#FFFFFF`) to pop cleanly with `1.5px` `#E0E0E4` architectural dividers.                                                                                                              |
| **Pure White**     | `#FFFFFF` | `--frens-white`    | Light mode elevated cards, modals, dark mode primary ink           | Crisp primary foreground in Dark Mode.                                                                                                                                                                                 |
| **Soft Gray**      | `#A3A3A3` | `--frens-gray`     | Secondary text on Dark Mode (`7.1:1` on `#141414`)                 | In Light Mode, map secondary body text to **Charcoal Gray `#595959`** (`6.4:1` on `#F7F7F7`) and reserve `#A3A3A3` strictly for decorative borders/disabled hints.                                                     |
| **Coral**          | `#FF704B` | `--frens-coral`    | Expressive accents (Drops, Vanish timers, alerts, heart reactions) | **6.1:1 (AA)** against `#141414` ink; use `#D94620` text variant if needed for small text on white.                                                                                                                    |

### 2.2 Semantic Surface Tokens (Light vs. Dark)

| Semantic Token          | Light Mode Value                       | Dark Mode Value                        |
| ----------------------- | -------------------------------------- | -------------------------------------- |
| `--bg-canvas`           | `#F7F7F7` (Cloud White)                | `#141414` (Midnight Black)             |
| `--bg-surface`          | `#FFFFFF` (Pure White)                 | `#1C1C1F` (Elevated Charcoal)          |
| `--bg-elevated`         | `#F0F0F3`                              | `#252529` (Sheet / Modal Surface)      |
| `--border-subtle`       | `#DCDCE0` (`1.5px` architectural rule) | `#2C2C32` (`1.5px` architectural rule) |
| `--text-primary`        | `#141414`                              | `#FFFFFF`                              |
| `--text-secondary`      | `#575757`                              | `#A3A3A3`                              |
| `--accent-primary`      | `#D4FC53` (ink: `#141414`)             | `#D4FC53` (ink: `#141414`)             |
| `--accent-inner-circle` | `#7856FF` (ink: `#FFFFFF`)             | `#7856FF` (ink: `#FFFFFF`)             |
| `--accent-ephemeral`    | `#FF704B` (ink: `#141414`)             | `#FF704B` (ink: `#141414`)             |

---

## 3. Typography Evaluation & Approved Pairing (Concept C)

### Font Alternatives Evaluated

1. **Space Grotesk:** Distinctive geometric display character, crisp ink traps, unmistakable Gen Z tech-creative identity for `frens.` wordmark and bold editorial section headers.
2. **Manrope:** Clean, modern semi-condensed numeric & geometric UI font pairing seamlessly with Concept C's architectural Zine framing.
3. **Plus Jakarta Sans:** Warm humanist geometric alternative evaluated during Iteration 0.
4. **Inter & DM Sans:** Evaluated alternatives.

### Approved Typography Pairing

- **Display & Wordmark (`--font-display`):** **Space Grotesk** (`600 SemiBold`, `700 Bold`), tight tracking (`-0.03em` on headlines, `-0.04em` on `frens.` wordmark).
- **Interface & Messaging (`--font-sans`):** **Manrope** (`400 Regular`, `500 Medium`, `600 SemiBold`, `700 Bold`), `1.45` line-height for chat bubbles, minimum `12px` (`0.75rem`) caption floor.
- **Monospace / Codes (`--font-mono`):** **JetBrains Mono** (`500 Medium`) with `font-variant-numeric: tabular-nums` for Vanish countdowns, FrenCode IDs, and E2EE key fingerprints.

---

## 4. Approved Logo Mark: Concept 1 — "Kinetic Overlap"

All three Iteration 0 marks remain archived for reference; **Logo Concept 1** is approved for implementation:

1. **[APPROVED] Logo Concept 1 — "Kinetic Overlap" (Interconnected Dual Speech Pebbles):**
   - Two rounded geometric chat pebbles interlocked at a 45° angle (Electric Lime `#D4FC53` overlapping Digital Violet `#7856FF`), carving a subtle negative-space connection spark between them. Includes Dark, Light, Monochrome, Favicon (`16px`–`32px`), Maskable PWA App Icon (`512px`), and single-shot `500ms` startup entrance animation respecting `prefers-reduced-motion`.
2. _(Archived)_ Logo Concept 2 — "Pip" (Minimalist Geometric Friend Mascot).
3. _(Archived)_ Logo Concept 3 — "The Bond `f.`" (Stylized Lowercase `f` + Lime Period).

---

## 5. Approved Visual Direction: Concept C — "Editorial Raw / Zine Pulse"

| Dimension        | Concept A _(Archived)_        | Concept B _(Archived)_        | **[APPROVED] Concept C: "Editorial Raw / Zine Pulse"**                                                                       |
| ---------------- | ----------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Visual Vibe**  | Precision consumer social     | Cushioned rounded bento       | **High-contrast typographic framing, bold Space Grotesk headers, minimal chrome so candid photos, Moments & Drops dominate** |
| **Corner Radii** | `16px` cards · `9999px` pills | `24px` cards · `9999px` pills | **`10px` cards · `14px` chat bubbles · `8px` architectural buttons & tags**                                                  |
| **Elevation**    | `1px` hairlines + soft shadow | Soft layered elevation        | **Crisp `1.5px` architectural dividers, zero drop-shadow fuzz, tactile solid offset active states**                          |

---

## 6. Component Library Inventory (24 Foundational Primitives)

Implemented inside `packages/ui` prior to screen assembly:

1. **Buttons:** Primary (`#D4FC53` bg + `#141414` ink), Secondary (surface + border), Ghost, Destructive (`#FF704B`).
2. **Icon Buttons:** `40×40px` (`44×44px` touch target on mobile) with accessible `aria-label` & focus ring.
3. **Input Fields & Password Reveal:** Floating/top accessible `<label>`, inline validation hint, error state icon + text (never color-only).
4. **Search Fields:** Instant clear button, debounce spinner, scoped filter chips (`@frens`, `Chats`, `Memz`).
5. **Expandable Text Areas / Message Composer:** Auto-grows `1–5` lines, Enter-to-send (Shift+Enter newline) on desktop, attachment/emoji/FrenCam triggers.
6. **Dropdown Menus & Context Menus:** Radix-backed full keyboard arrow navigation.
7. **Avatars & Presence Dots:** Fallback initials, online badge (shape + color dot), customizable user accent border.
8. **Story Rings (`MomentRing`):** Unviewed (`#D4FC53` Lime ring), Inner Circle (`#7856FF` Violet ring with star glyph), Viewed (`#A3A3A3` muted hairline).
9. **Badges & Vibe Chips:** Compact pill tags for Vibe presets, unread counters, and E2EE lock state.
10. **Cards:** Standard surface containers with standardized `16px`/`20px` padding.
11. **Message Bubbles:** Outgoing, incoming, grouped consecutive border-radius tapering, reply quote header, reaction tray, delivery state icon (`clock`, `check`, `check-check`), and Vanish countdown pill.
12. **Modal Windows (Desktop) & Bottom Sheets (Mobile):** Responsive adaptive dialog (`Dialog` >= `768px`, swipe-dismissable `Drawer` < `768px`).
13. **Navigation Bars:** 5-tab mobile bottom bar (with elevated central `Camera` orb) + multi-section desktop sidebar rail.
14. **Tabs:** Animated pill/underline indicator respecting `prefers-reduced-motion`.
15. **Tooltips:** Keyboard-focus and hover accessible micro-hints.
16. **Toast Notifications:** Non-blocking polite `aria-live="polite"` status banners.
17. **Loading Indicators & Skeleton Screens:** Content-matched shimmer skeletons (zero jarring layout shift).
18. **Empty States & Error States:** Encouraging, human-written guidance with clear primary recovery action.
19. **Camera Controls (`FrenCam`):** Shutter button (tap photo / hold video ring), flip camera, flash toggle, upload fallback button, overlay toolbar.
20. **Media Previews & Drop Envelopes:** Sealed tactile Drop card (`View Once · Coral accent`) vs blurred expired state.
21. **Privacy Indicators:** Clear inline badges (`Friends Only`, `Inner Circle`, `Only Me`, `Vanish: 1m`, `Prototype E2EE`) with icon + label so status never relies on color alone.
22. **Appearance Widget:** Segmented `Light` / `Dark` / `Auto` toggle persisted in `localStorage` + `user_settings` with zero-FOUC inline `<head>` script.

---

## 7. Responsive Navigation Architecture

### Mobile (`< 768px`) — 5-Tab Native-Feel Bottom Bar

1. **Chats** (Unread counter badge; 1:1 FrenChat + Frenzy groups + Moments tray at top)
2. **Frens** (Friend requests, mutuals, Vibe check-ins, FrenCode scanner)
3. **Camera** _(Central elevated `#D4FC53` Electric Lime action button — opens FrenCam)_
4. **Discover** (Friends Moments grid, chronological feed & opt-in communities in later iterations)
5. **Profile** (Personal profile, Vibe switcher, Memz private vault, Settings gear)

### Desktop (`>= 768px`) — Multi-Column Workspace

- **Column 1 — Navigation Rail / Sidebar (`240px`, collapsible to `72px`):** `frens.` animated logo, Chats, Friends, Moments, Camera, Discover, Inner Circle, Memories (`Memz`), Notifications, Settings, User Profile summary card, and global **Appearance Widget** (`Light · Dark · Auto`).
- **Column 2 — Context List (`320px–360px`):** Active conversation list, friend directory, or Memz albums with instant search.
- **Column 3 — Primary Stage (`flex-1`):** Active FrenChat thread, FrenCam studio, Moment theatre, or Profile view.
- **Column 4 — Inspector Drawer (`300px`, toggleable):** Shared media, pinned messages, Vanish settings, E2EE safety numbers, and privacy/block controls.
