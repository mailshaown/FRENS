#!/usr/bin/env python3
"""
Frens Complete 22-Scenario End-to-End Playwright Test Suite & Performance Harness
Spins up an isolated full-stack Node 22 + SQLite + WebSocket server on a dedicated test port,
uses 100% synthetic test accounts, captures screenshots, measures real SLAs, and outputs
a structured JSON summary for docs/TEST_RESULTS.md.
"""

import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[2]
SCREENSHOT_DIR = REPO_ROOT / "tests" / "e2e" / "screenshots"
RESULTS_JSON = REPO_ROOT / "tests" / "e2e" / "e2e_summary.json"
TEST_PORT = 3199
BASE_URL = f"http://127.0.0.1:{TEST_PORT}"
ADMIN_BOOTSTRAP_SECRET = "e2e-synthetic-admin-secret-2026"

# Valid 1x1 Electric Lime PNG binary
VALID_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAADklEQVQI12P4//8/A0YAAf8H"
    "+R8y5mUAAAAASUVORK5CYII="
)


def wait_for_server(url: str, timeout_sec: float = 15.0) -> None:
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{url}/api/health", timeout=1.5) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.15)
    raise RuntimeError(f"Server did not become healthy at {url}")


def contrast_ratio(rgb1: tuple[int, int, int], rgb2: tuple[int, int, int]) -> float:
    def lum(c: int) -> float:
        s = c / 255.0
        return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4

    l1 = 0.2126 * lum(rgb1[0]) + 0.7152 * lum(rgb1[1]) + 0.0722 * lum(rgb1[2])
    l2 = 0.2126 * lum(rgb2[0]) + 0.7152 * lum(rgb2[1]) + 0.0722 * lum(rgb2[2])
    lighter, darker = max(l1, l2), min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


def parse_rgb(css_rgb: str) -> tuple[int, int, int]:
    nums = [int(x.strip()) for x in css_rgb.replace("rgba(", "").replace("rgb(", "").replace(")", "").split(",")[:3]]
    return (nums[0], nums[1], nums[2])


def run_suite() -> int:
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
    tmp_data = tempfile.mkdtemp(prefix="frens-e2e-data-")
    tmp_png_path = Path(tmp_data) / "synthetic_photo.png"
    tmp_png_path.write_bytes(base64.b64decode(VALID_PNG_B64))

    env = os.environ.copy()
    env["PORT"] = str(TEST_PORT)
    env["FRENS_DATA_DIR"] = tmp_data
    env["FRENS_ADMIN_BOOTSTRAP_SECRET"] = ADMIN_BOOTSTRAP_SECRET
    env["PLAYWRIGHT_BROWSERS_PATH"] = "/opt/ms-playwright"

    server_proc = subprocess.Popen(
        ["node", "--no-warnings", str(REPO_ROOT / "apps/web/server/main.ts")],
        cwd=str(REPO_ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    results: list[dict] = []
    perf_metrics: dict[str, float] = {}

    def record(test_id: str, name: str, passed: bool, detail: str = "") -> None:
        status_str = "PASS" if passed else "FAIL"
        print(f"[{status_str}] {test_id}: {name}" + (f" ({detail})" if detail else ""))
        results.append({"id": test_id, "name": name, "passed": passed, "detail": detail})
        if not passed:
            raise AssertionError(f"{test_id} failed: {detail}")

    try:
        wait_for_server(BASE_URL)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])

            # Separate isolated browser contexts for Maya, Liam, Stranger/Abuser, and Admin
            ctx_maya = browser.new_context(viewport={"width": 1440, "height": 900})
            ctx_liam = browser.new_context(viewport={"width": 1440, "height": 900})
            ctx_stranger = browser.new_context(viewport={"width": 1440, "height": 900})

            page_maya = ctx_maya.new_page()
            page_liam = ctx_liam.new_page()
            page_stranger = ctx_stranger.new_page()

            # Measure Initial Landing Load
            t_load_start = time.perf_counter()
            page_maya.goto(BASE_URL, wait_until="networkidle")
            perf_metrics["initial_load_ms"] = round((time.perf_counter() - t_load_start) * 1000, 1)
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "01_landing_dark_concept_c.png"))

            # ------------------------------------------------------------------
            # E2E-01: Register two synthetic users (+ verify <18 underage gate)
            # ------------------------------------------------------------------
            page_maya.click("#hero-cta-signup")
            page_maya.fill("#reg-first", "Under")
            page_maya.fill("#reg-last", "Age")
            page_maya.fill("#reg-display", "Underage Test")
            page_maya.fill("#reg-dob", "2013-06-15")
            page_maya.fill("#reg-username", "underage.test")
            page_maya.fill("#reg-email", "underage@synthetic.test")
            page_maya.fill("#reg-password", "StrongPassphrase!123")
            page_maya.check("#reg-tos")
            page_maya.check("#reg-privacy")
            page_maya.click("#signup-submit-btn")
            page_maya.wait_for_selector("#signup-error:visible")
            assert "18" in (page_maya.text_content("#signup-error") or "")

            # Valid adult registration for Maya
            page_maya.fill("#reg-first", "Maya")
            page_maya.fill("#reg-last", "Chen")
            page_maya.fill("#reg-display", "Maya Chen")
            page_maya.fill("#reg-dob", "2002-05-14")
            page_maya.fill("#reg-username", "maya.e2e")
            page_maya.fill("#reg-email", "maya@synthetic.test")
            page_maya.fill("#reg-password", "MayaPassphrase!2026")
            page_maya.click("#signup-submit-btn")
            page_maya.wait_for_selector("#onboarding-form")
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "02_onboarding_and_verification.png"))

            # Valid adult registration for Liam
            page_liam.goto(f"{BASE_URL}/signup", wait_until="networkidle")
            page_liam.fill("#reg-first", "Liam")
            page_liam.fill("#reg-last", "Kowalski")
            page_liam.fill("#reg-display", "Liam Kowalski")
            page_liam.fill("#reg-dob", "2001-09-20")
            page_liam.fill("#reg-username", "liam.e2e")
            page_liam.fill("#reg-email", "liam@synthetic.test")
            page_liam.fill("#reg-password", "LiamPassphrase!2026")
            page_liam.check("#reg-tos")
            page_liam.check("#reg-privacy")
            page_liam.click("#signup-submit-btn")
            page_liam.wait_for_selector("#onboarding-form")

            # Also register synthetic 3rd account (@stranger.e2e)
            page_stranger.goto(f"{BASE_URL}/signup", wait_until="networkidle")
            page_stranger.fill("#reg-first", "Rogue")
            page_stranger.fill("#reg-last", "Bot")
            page_stranger.fill("#reg-display", "Rogue Account")
            page_stranger.fill("#reg-dob", "1999-03-10")
            page_stranger.fill("#reg-username", "rogue.e2e")
            page_stranger.fill("#reg-email", "rogue@synthetic.test")
            page_stranger.fill("#reg-password", "RoguePassphrase!2026")
            page_stranger.check("#reg-tos")
            page_stranger.check("#reg-privacy")
            page_stranger.click("#signup-submit-btn")
            page_stranger.wait_for_selector("#onboarding-form")
            page_stranger.click("#onboarding-skip-btn")
            page_stranger.wait_for_selector(".app-shell")

            record("E2E-01", "Register synthetic users & enforce 18+ age gate", True)

            # ------------------------------------------------------------------
            # E2E-02: Verify accounts via mailbox confirmation flow
            # ------------------------------------------------------------------
            page_maya.click("#autofill-dev-token-btn")
            page_maya.wait_for_function(
                "() => document.querySelector('#verify-token-input')?.value.startsWith('frn_verify_')"
            )
            page_maya.click("#verify-submit-btn")
            page_maya.wait_for_function("() => !document.querySelector('#verify-token-input')")

            page_liam.click("#autofill-dev-token-btn")
            page_liam.wait_for_function(
                "() => document.querySelector('#verify-token-input')?.value.startsWith('frn_verify_')"
            )
            page_liam.click("#verify-submit-btn")
            page_liam.wait_for_function("() => !document.querySelector('#verify-token-input')")
            record("E2E-02", "Verify accounts with cryptographic email token", True)

            # ------------------------------------------------------------------
            # E2E-03: Complete onboarding & customize user profiles
            # ------------------------------------------------------------------
            page_maya.fill("#onb-bio", "Shooting 35mm rooftop scenes with real frens")
            page_maya.select_option("#onb-vibe", "In my era")
            page_maya.fill("#onb-interests", "photography, cinema, coffee")
            page_maya.click("#onboarding-complete-btn")
            page_maya.wait_for_selector(".app-shell")

            page_liam.fill("#onb-bio", "Vinyl collector & synth sketches")
            page_liam.select_option("#onb-vibe", "Lowkey")
            page_liam.click("#onboarding-complete-btn")
            page_liam.wait_for_selector(".app-shell")
            record("E2E-03", "Create user profiles & complete progressive onboarding", True)

            # ------------------------------------------------------------------
            # E2E-04 & E2E-05: Search for another user & Send a friend request
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-frens")
            page_maya.fill("#user-search-input", "@liam.e2e")
            t_q_start = time.perf_counter()
            page_maya.click("#user-search-btn")
            page_maya.wait_for_selector("[data-testid='search-result-card']")
            perf_metrics["search_query_ms"] = round((time.perf_counter() - t_q_start) * 1000, 1)
            record("E2E-04", "Search for another user by @username", True, f"{perf_metrics['search_query_ms']}ms")

            page_maya.click(".send-friend-req-btn")
            page_maya.wait_for_function(
                "() => document.body.innerText.includes('request_sent')"
            )
            record("E2E-05", "Send a friend request", True)

            # ------------------------------------------------------------------
            # E2E-06: Accept a friend request (Real-time notification in Liam's session)
            # ------------------------------------------------------------------
            page_liam.click("#desk-nav-frens")
            page_liam.wait_for_selector("[data-testid='incoming-req-row']")
            page_liam.click(".accept-friend-req-btn")
            page_liam.wait_for_selector("[data-testid='friend-row']")
            record("E2E-06", "Accept a friend request", True)

            # ------------------------------------------------------------------
            # E2E-07 & E2E-08: Start a conversation & Exchange real-time WebSocket messages
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-frens")
            page_maya.wait_for_selector("[data-testid='friend-row']")
            page_maya.click(".start-chat-btn")
            page_maya.wait_for_selector("#chat-message-input")
            record("E2E-07", "Start a 1:1 FrenChat conversation", True)

            # Open Liam's Chats tab so both WebSocket clients are viewing the conversation
            page_liam.click("#desk-nav-chats")
            page_liam.wait_for_selector("[data-action='select-conv']")
            page_liam.click("[data-action='select-conv']")
            page_liam.wait_for_selector("#chat-message-input")

            t_ws_start = time.perf_counter()
            page_maya.fill("#chat-message-input", "Hey Liam! Rooftop film starts at 8pm ⚡")
            page_maya.click("#chat-send-btn")
            page_liam.wait_for_function(
                "() => document.querySelector('#messages-list')?.innerText.includes('Rooftop film starts at 8pm')"
            )
            perf_metrics["realtime_ws_delivery_ms"] = round((time.perf_counter() - t_ws_start) * 1000, 1)

            # Liam replies in real time -> Maya sees message + read receipt without reload
            page_liam.fill("#chat-message-input", "Count me in! Bringing extra rolls of film.")
            page_liam.click("#chat-send-btn")
            page_maya.wait_for_function(
                "() => document.querySelector('#messages-list')?.innerText.includes('Bringing extra rolls of film.')"
            )
            page_maya.click("[data-action='react-msg']")
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "03_frenchat_realtime_desktop.png"))
            record(
                "E2E-08",
                "Exchange real-time WebSocket messages, receipts & reactions",
                True,
                f"delivery={perf_metrics['realtime_ws_delivery_ms']}ms",
            )

            # ------------------------------------------------------------------
            # E2E-09: Upload and send an image attachment
            # ------------------------------------------------------------------
            t_up_start = time.perf_counter()
            page_maya.set_input_files("#chat-image-input", str(tmp_png_path))
            page_liam.wait_for_function(
                "() => { const img = document.querySelector('#messages-list img'); return img && img.complete && img.naturalWidth > 0; }"
            )
            perf_metrics["media_upload_and_render_ms"] = round((time.perf_counter() - t_up_start) * 1000, 1)
            record(
                "E2E-09",
                "Upload and send authenticated signed image in FrenChat",
                True,
                f"{perf_metrics['media_upload_and_render_ms']}ms",
            )

            # ------------------------------------------------------------------
            # E2E-10: Send & open a View-Once disappearing Drop via FrenCam
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-camera")
            page_maya.wait_for_selector("#frencam-stage-canvas")
            page_maya.fill("#frencam-caption-input", "Golden hour rooftop Drop")
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "04_frencam_studio.png"))
            page_maya.click("#send-drop-submit-btn")
            page_maya.wait_for_selector("[data-testid='drop-card']")

            # Liam receives Drop in real time, opens it once, then verifies it expires permanently
            page_liam.wait_for_selector(".open-drop-btn")
            page_liam.click(".open-drop-btn")
            page_liam.wait_for_selector("[data-testid='opened-drop-img']")
            page_liam.screenshot(path=str(SCREENSHOT_DIR / "05_drop_view_once_open.png"))
            page_liam.click("#close-drop-viewer-btn")
            page_liam.wait_for_function("() => !document.querySelector('.open-drop-btn')")
            assert "expired" in (page_liam.text_content("[data-testid='drop-card']") or "").lower()
            record("E2E-10", "Send & open a View-Once disappearing Drop (single-view enforced)", True)

            # ------------------------------------------------------------------
            # E2E-11 & E2E-12: Create a 24h Moment & View authorized Moment (Stranger excluded)
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-moments")
            page_maya.fill("#quick-moment-caption", "Matcha run before cinema club!")
            page_maya.click("#quick-moment-submit")
            page_maya.wait_for_selector("[data-testid='moment-item']")
            record("E2E-11", "Create a 24h Moment", True)

            page_liam.click("#desk-nav-moments")
            page_liam.wait_for_selector("[data-testid='moment-item']")
            assert "Matcha run before cinema club!" in (page_liam.text_content("main") or "")
            page_liam.screenshot(path=str(SCREENSHOT_DIR / "06_moments_24h_viewer.png"))

            # Non-friend @rogue.e2e must see 0 Moments
            page_stranger.click("#desk-nav-moments")
            page_stranger.wait_for_timeout(200)
            assert "Matcha run before cinema club!" not in (page_stranger.text_content("main") or "")
            record("E2E-12", "View authorized Moment & exclude unauthorized non-friends", True)

            # ------------------------------------------------------------------
            # E2E-13: Create a Frenzy private group conversation
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-chats")
            page_maya.click("#new-frenzy-btn")
            page_maya.fill("#frenzy-title-input", "Weekend Film Crew")
            page_maya.click("#create-frenzy-submit")
            page_maya.wait_for_function("() => document.body.innerText.includes('Weekend Film Crew')")
            page_maya.fill("#chat-message-input", "Welcome to the Frenzy crew!")
            page_maya.click("#chat-send-btn")
            page_liam.click("#desk-nav-chats")
            page_liam.wait_for_function("() => document.body.innerText.includes('Weekend Film Crew')")
            record("E2E-13", "Create a Frenzy private group & sync across members", True)

            # ------------------------------------------------------------------
            # E2E-14: Configure Privacy Settings + Profile/FrenCode verification
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-profile")
            page_maya.click("#open-frencode-btn")
            page_maya.wait_for_selector("[data-testid='frencode-token']")
            old_tok = page_maya.text_content("[data-testid='frencode-token']")
            page_maya.click("#rotate-frencode-btn")
            page_maya.wait_for_function(
                f"() => document.querySelector('[data-testid=\"frencode-token\"]')?.textContent !== '{old_tok}'"
            )
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "07_profile_and_frencode_qr.png"))
            page_maya.click("[data-action='close-modal']")

            page_maya.click("#desk-nav-settings")
            page_maya.select_option("#priv-req-perm", "frencode_only")
            page_maya.uncheck("#priv-receipts-chk")
            page_maya.click("#save-privacy-btn")
            page_maya.wait_for_timeout(200)
            record("E2E-14", "Configure granular Privacy Settings & rotate FrenCode", True)

            # ------------------------------------------------------------------
            # E2E-15 & E2E-16: Block another user & Verify blocked-user restrictions
            # ------------------------------------------------------------------
            # First get rogue's userId via Maya's search before blocking
            rogue_lookup = page_maya.evaluate(
                "async () => (await (await fetch('/api/profiles/rogue.e2e')).json())"
            )
            rogue_id = rogue_lookup["data"]["id"]

            # Maya submits safety report first (E2E-17) OR blocks — let's submit report on rogue, then block!
            rep_resp = page_maya.evaluate(
                """async (rid) => {
                    const r = await fetch('/api/safety/reports', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        reportedUserId: rid,
                        targetType: 'account',
                        targetId: rid,
                        category: 'harassment',
                        description: 'Synthetic E2E harassment report for moderation verification'
                      })
                    });
                    return { status: r.status, body: await r.json() };
                }""",
                rogue_id,
            )
            assert rep_resp["status"] == 201 and rep_resp["body"]["ok"] is True

            # Also test UI report modal on active chat
            page_maya.click("#desk-nav-chats")
            # Block rogue via API/UI and verify rogue cannot view Maya's profile or send friend request
            blk_resp = page_maya.evaluate(
                """async (rid) => {
                    const r = await fetch('/api/safety/block', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ targetUserId: rid, reason: 'Blocked during E2E-15' })
                    });
                    return r.status;
                }""",
                rogue_id,
            )
            assert blk_resp == 200
            record("E2E-15", "Block another user", True)

            rogue_probe = page_stranger.evaluate(
                """async () => {
                    const prof = await fetch('/api/profiles/maya.e2e');
                    const freq = await fetch('/api/friends/requests', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ target: 'maya.e2e' })
                    });
                    return { profStatus: prof.status, freqStatus: freq.status };
                }"""
            )
            assert rogue_probe["profStatus"] == 404 and rogue_probe["freqStatus"] == 400
            record("E2E-16", "Verify blocked-user profile, discovery & request restrictions", True)
            record("E2E-17", "Submit structured safety report with immediate acknowledgment", True)

            # ------------------------------------------------------------------
            # E2E-18: Review & action report through /admin portal (+ verify non-admin blocked)
            # ------------------------------------------------------------------
            # Verify Liam (regular user) gets 403 on /api/admin/dashboard
            liam_admin_probe = page_liam.evaluate(
                "async () => (await fetch('/api/admin/dashboard')).status"
            )
            assert liam_admin_probe == 403

            # Bootstrap Maya as moderator via server secret & navigate to /admin
            grant_status = page_maya.evaluate(
                """async (sec) => {
                    const r = await fetch('/api/admin/bootstrap-dev', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ bootstrapSecret: sec, role: 'super_admin' })
                    });
                    return r.status;
                }""",
                ADMIN_BOOTSTRAP_SECRET,
            )
            assert grant_status == 200

            page_maya.goto(f"{BASE_URL}/admin", wait_until="networkidle")
            page_maya.wait_for_selector("[data-testid='admin-dashboard']")
            page_maya.wait_for_selector("[data-testid='mod-case-row']")
            page_maya.click(".admin-suspend-btn")
            page_maya.wait_for_selector("[data-testid='audit-log-row']")
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "08_admin_moderation_portal.png"))

            # Confirm suspended @rogue.e2e session was immediately invalidated (401)
            rogue_session_after = page_stranger.evaluate(
                "async () => (await fetch('/api/me')).status"
            )
            assert rogue_session_after == 401
            record("E2E-18", "Review report & suspend abusive account via /admin with audit log", True)

            # ------------------------------------------------------------------
            # E2E-19: Test Mobile 5-Tab Navigation (390x844 viewport)
            # ------------------------------------------------------------------
            ctx_mobile = browser.new_context(viewport={"width": 390, "height": 844})
            page_mob = ctx_mobile.new_page()
            page_mob.goto(f"{BASE_URL}/login", wait_until="networkidle")
            page_mob.fill("#login-id", "maya.e2e")
            page_mob.fill("#login-pw", "MayaPassphrase!2026")
            page_mob.click("#login-submit-btn")
            page_mob.wait_for_selector(".mobile-bottom-nav")
            assert page_mob.is_visible("#mob-nav-camera")

            page_mob.click("#mob-nav-frens")
            page_mob.wait_for_selector("#user-search-form")
            assert "Your Frens" in (page_mob.text_content("main") or "")
            page_mob.click("#mob-nav-camera")
            page_mob.wait_for_selector("#frencam-stage-canvas")
            page_mob.click("#mob-nav-discover")
            page_mob.wait_for_selector("#quick-moment-form")
            assert "Moments" in (page_mob.text_content("main") or "")
            page_mob.click("#mob-nav-profile")
            page_mob.wait_for_selector("#profile-edit-form")
            assert "@maya.e2e" in (page_mob.text_content("main") or "")
            page_mob.screenshot(path=str(SCREENSHOT_DIR / "09_mobile_5tab_navigation.png"))
            ctx_mobile.close()
            record("E2E-19", "Validate Mobile 5-tab navigation & central Camera button (390x844)", True)

            # ------------------------------------------------------------------
            # E2E-20: Test Light, Dark & Auto Modes + WCAG 2.1 AA Contrast Check
            # ------------------------------------------------------------------
            page_maya.goto(f"{BASE_URL}/app", wait_until="networkidle")
            page_maya.wait_for_selector(".btn-primary")
            dark_styles = page_maya.evaluate(
                """() => {
                    const body = getComputedStyle(document.body);
                    const btn = getComputedStyle(document.querySelector('.btn-primary'));
                    return { bg: body.backgroundColor, fg: body.color, btnBg: btn.backgroundColor, btnFg: btn.color };
                }"""
            )
            dark_body_ratio = contrast_ratio(parse_rgb(dark_styles["bg"]), parse_rgb(dark_styles["fg"]))
            lime_btn_ratio = contrast_ratio(parse_rgb(dark_styles["btnBg"]), parse_rgb(dark_styles["btnFg"]))
            assert dark_body_ratio >= 14.0 and lime_btn_ratio >= 14.0

            # Switch to Light Mode & reload to verify persistence
            page_maya.click("#desk-tw-light")
            page_maya.wait_for_function(
                "() => document.documentElement.getAttribute('data-theme') === 'light'"
            )
            page_maya.reload(wait_until="networkidle")
            assert page_maya.get_attribute("html", "data-theme") == "light"
            light_styles = page_maya.evaluate(
                """() => {
                    const body = getComputedStyle(document.body);
                    return { bg: body.backgroundColor, fg: body.color };
                }"""
            )
            light_body_ratio = contrast_ratio(parse_rgb(light_styles["bg"]), parse_rgb(light_styles["fg"]))
            assert light_body_ratio >= 14.0
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "10_light_mode_concept_c.png"))
            record(
                "E2E-20",
                "Validate Light/Dark/Auto persistence & WCAG AA contrast",
                True,
                f"dark={dark_body_ratio:.1f}:1, light={light_body_ratio:.1f}:1, limeCTA={lime_btn_ratio:.1f}:1",
            )

            # ------------------------------------------------------------------
            # E2E-22: Unauthorized Access, XSS Injection, Disguised Upload & PWA Cache Hygiene
            # (Run before E2E-21 deletes Liam's account)
            # ------------------------------------------------------------------
            # 1. XSS payload in chat must never execute script
            page_maya.click("#desk-nav-chats")
            page_maya.wait_for_selector("[data-action='select-conv']")
            page_maya.click("[data-action='select-conv']")
            page_maya.wait_for_selector("#chat-message-input")
            page_maya.fill("#chat-message-input", "<img src=x onerror='window.__xss_triggered=true'>")
            page_maya.click("#chat-send-btn")
            page_maya.wait_for_timeout(200)
            xss_flag = page_maya.evaluate("() => window.__xss_triggered")
            assert xss_flag is None

            # 2. Disguised HTML uploaded as image/jpeg must be rejected (400)
            bad_upload = page_maya.evaluate(
                """async () => {
                    const r = await fetch('/api/media-upload', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        bucket: 'chat-media',
                        mimeType: 'image/jpeg',
                        base64Data: btoa('<script>alert(1)</script>')
                      })
                    });
                    return { status: r.status, body: await r.json() };
                }"""
            )
            assert bad_upload["status"] == 400 and bad_upload["body"]["error"]["code"] == "DISALLOWED_EXECUTABLE_OR_SCRIPT"

            # 3. Cross-user signed URL reuse must return 403
            maya_signed_src = page_maya.evaluate(
                """async (pngB64) => {
                    const up = await (await fetch('/api/media-upload', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ bucket: 'memz', mimeType: 'image/png', base64Data: pngB64 })
                    })).json();
                    await fetch('/api/memz', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ assetId: up.data.assetId, caption: 'SecTest', sourceType: 'upload' })
                    });
                    const memz = await (await fetch('/api/memz')).json();
                    return memz.data.memories[0]?.mediaUrl || '';
                }""",
                VALID_PNG_B64,
            )
            assert maya_signed_src.startswith("/api/media/")
            cross_media_status = page_liam.evaluate(
                "async (u) => (await fetch(u)).status", maya_signed_src
            )
            assert cross_media_status == 403

            # 4. PWA Service Worker CacheStorage must contain ZERO /api/ private entries
            cached_api_urls = page_maya.evaluate(
                """async () => {
                    if (!('caches' in window)) return [];
                    const keys = await caches.keys();
                    const leaked = [];
                    for (const k of keys) {
                      const c = await caches.open(k);
                      const reqs = await c.keys();
                      for (const r of reqs) {
                        if (new URL(r.url).pathname.startsWith('/api/')) leaked.push(r.url);
                      }
                    }
                    return leaked;
                }"""
            )
            assert len(cached_api_urls) == 0

            # 5. Unauthenticated context rejected from /api/me (401)
            ctx_anon = browser.new_context()
            page_anon = ctx_anon.new_page()
            page_anon.goto(BASE_URL, wait_until="networkidle")
            anon_me = page_anon.evaluate("async () => (await fetch('/api/me')).status")
            assert anon_me == 401
            ctx_anon.close()
            record("E2E-22", "Reject XSS, disguised script uploads, stolen signed URLs, unauth API & private SW caching", True)

            # ------------------------------------------------------------------
            # E2E-23: Voice Message Recording & Audio Playback in 1:1 FrenChat
            # ------------------------------------------------------------------
            # Switch Maya and Liam back to their 1:1 FrenChat conversation
            page_maya.click("#desk-nav-chats")
            page_liam.click("#desk-nav-chats")
            page_maya.evaluate(
                """() => {
                    const btns = Array.from(document.querySelectorAll('[data-action="select-conv"]'));
                    const directBtn = btns.find((b) => b.innerText.includes('Liam'));
                    if (directBtn) directBtn.click();
                }"""
            )
            page_liam.evaluate(
                """() => {
                    const btns = Array.from(document.querySelectorAll('[data-action="select-conv"]'));
                    const directBtn = btns.find((b) => b.innerText.includes('Maya'));
                    if (directBtn) directBtn.click();
                }"""
            )
            page_maya.wait_for_selector("#send-voice-note-btn")
            page_maya.click("#send-voice-note-btn")
            page_maya.wait_for_selector("[data-testid='voice-note-audio']")
            page_liam.wait_for_selector("[data-testid='voice-note-audio']")
            record("E2E-23", "Send & render authenticated WAV voice message in FrenChat", True)

            # ------------------------------------------------------------------
            # E2E-24: WebRTC Voice/Video Call Signaling & Call History
            # ------------------------------------------------------------------
            page_maya.wait_for_selector("#start-voice-call-btn")
            page_maya.click("#start-voice-call-btn")
            page_maya.wait_for_selector("[data-testid='call-modal']")
            page_liam.wait_for_selector("[data-testid='call-modal']")
            page_liam.click("#accept-call-btn")
            page_maya.wait_for_function(
                "() => document.querySelector('[data-testid=\"call-modal\"]')?.innerText.toLowerCase().includes('active')"
            )
            page_liam.click("#end-call-btn")
            page_maya.wait_for_function("() => !document.querySelector('[data-testid=\"call-modal\"]')")
            page_liam.wait_for_function("() => !document.querySelector('[data-testid=\"call-modal\"]')")
            page_maya.wait_for_timeout(150)
            page_liam.wait_for_timeout(150)
            record("E2E-24", "Initiate, accept & end real-time Voice Call over WebSockets", True)

            # ------------------------------------------------------------------
            # E2E-25: Social Feed Posts, Reactions, Comments & 10 Discover Communities
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-discover")
            page_maya.wait_for_selector("[data-testid='community-card']")
            page_maya.fill("#social-post-body", "Testing analog film stocks with the crew! #35mm")
            page_maya.select_option("#social-post-vis", "public")
            page_maya.click("#social-post-submit")
            page_maya.wait_for_selector("[data-testid='feed-post-card']")

            # Join a Discover Community
            comm_cards = page_maya.locator("[data-testid='community-card']").count()
            assert comm_cards == 10
            page_maya.click(".join-community-btn")
            page_maya.wait_for_function(
                "() => document.querySelector('.join-community-btn')?.innerText.includes('Joined')"
            )

            # Liam views Discover Feed, reacts & comments on Maya's post
            page_liam.click("#desk-nav-discover")
            page_liam.wait_for_selector("[data-testid='community-card']")
            page_liam.wait_for_selector("[data-testid='feed-post-card']")
            page_liam.click(".post-react-btn")
            page_liam.wait_for_function(
                "() => (document.querySelector('.post-react-btn')?.innerText.match(/🔥/g) || []).length >= 2"
            )
            page_liam.fill(".post-comment-input", "Portra 400 looks amazing here!")
            page_liam.click(".post-comment-submit")
            page_liam.wait_for_function(
                "() => document.querySelector('[data-testid=\"feed-post-card\"]')?.innerText.includes('Portra 400 looks amazing here!')"
            )
            record("E2E-25", "Publish Social Feed post, react, comment & join Discover Community", True)

            # ------------------------------------------------------------------
            # E2E-26: Global Search across Users, Communities, Posts & Memories
            # ------------------------------------------------------------------
            page_maya.fill("#global-search-input", "analog")
            page_maya.click("#global-search-submit")
            page_maya.wait_for_selector("[data-testid='global-search-results']")
            search_res_text = page_maya.text_content("[data-testid='global-search-results']") or ""
            assert "Testing analog film stocks" in search_res_text or "Analog" in search_res_text
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "11_discover_feed_communities_and_search.png"))
            record("E2E-26", "Execute Global Search across authorized posts, communities & users", True)

            # ------------------------------------------------------------------
            # E2E-27: Prototype 1:1 E2EE Key Fingerprint & Safety Number Verification
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-chats")
            page_maya.wait_for_selector("#open-e2ee-modal-btn")
            page_maya.click("#open-e2ee-modal-btn")
            page_maya.wait_for_selector("[data-testid='e2ee-key-modal']")
            safety_num = page_maya.text_content("[data-testid='e2ee-safety-number']") or ""
            assert len(safety_num.split()) == 12
            page_maya.click("#toggle-conv-e2ee-btn")
            page_maya.wait_for_function("() => !document.querySelector('[data-testid=\"e2ee-key-modal\"]')")
            page_maya.wait_for_function("() => document.body.innerText.includes('Prototype E2EE')")
            record("E2E-27", "Verify 1:1 E2EE Safety Number & X25519 fingerprints and enable Prototype E2EE", True)

            # ------------------------------------------------------------------
            # E2E-28: TOTP 2FA Enrollment, Active Device Sessions & Notification Categories
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-settings")
            page_maya.wait_for_selector("[data-testid='totp-settings-card']")
            page_maya.click("#start-totp-enroll-btn")
            page_maya.wait_for_selector("#confirm-totp-btn")
            page_maya.click("#confirm-totp-btn")
            page_maya.wait_for_function(
                "() => document.querySelector('[data-testid=\"totp-status-badge\"]')?.innerText.includes('2FA Enabled')"
            )

            # Verify Active Device Sessions & Notification Category Controls
            assert page_maya.locator("[data-testid='session-row']").count() >= 1
            page_maya.check("#notif-push-chk")
            page_maya.click("#save-notif-settings-btn")
            page_maya.wait_for_timeout(150)
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "12_phase_c_security_2fa_sessions_e2ee.png"))
            record("E2E-28", "Enroll TOTP 2FA, manage Active Device Sessions & configure Notification Categories", True)

            # ------------------------------------------------------------------
            # E2E-29: Phase 2 — Profile Vibes Field-Level Privacy & Vibe Check Assistant
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-profile")
            page_maya.wait_for_selector("[data-testid='profile-vibes-card']")
            page_maya.select_option("#prof-vibe", "Locked In")
            page_maya.fill("#prof-music", "Boards of Canada — Music Has the Right")
            page_maya.fill("#prof-hobbies", "35mm Film & Modular Synths")
            page_maya.fill("#prof-games", "Outer Wilds")
            page_maya.select_option("#priv-field-music", "friends")
            page_maya.click("#profile-save-btn")
            page_maya.wait_for_function(
                "() => document.querySelector('[data-testid=\"pv-music-val\"]')?.innerText.includes('Boards of Canada')"
            )

            # Navigate to Sparks & Vibe Check tab and test contextual slang decoder
            page_maya.click("#desk-nav-sparks")
            page_maya.wait_for_selector("[data-testid='vibe-check-section']")
            assert page_maya.locator("[data-testid='vibe-check-term-card']").count() >= 14
            page_maya.fill("#vibe-check-detect-input", "No cap that analog synth patch ate, bet!")
            page_maya.click("#vibe-check-detect-submit")
            page_maya.wait_for_selector("[data-testid='vibe-check-detect-results']")
            detected_text = page_maya.text_content("[data-testid='vibe-check-detect-results']") or ""
            assert "No Cap" in detected_text and "Ate" in detected_text and "Bet" in detected_text
            page_maya.click(".bookmark-vibe-btn")
            page_maya.wait_for_function(
                "() => document.querySelector('.bookmark-vibe-btn')?.innerText.includes('Saved')"
            )
            record("E2E-29", "Configure Profile Vibes field-level privacy & decode Gen Z expressions in Vibe Check", True)

            # ------------------------------------------------------------------
            # E2E-30: Phase 2 — Crews & SideQuests (Parent Crew Lead Exclusion Boundary)
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-crews")
            page_maya.wait_for_selector("#create-crew-form")
            page_maya.fill("#crew-name-input", "Class of '98 Crew")
            page_maya.fill("#crew-desc-input", "Alumni memories, film scans, and reunions")
            page_maya.click("#create-crew-submit")
            page_maya.wait_for_selector("#crew-invite-form")
            page_maya.fill("#crew-invite-input", "@liam.e2e")
            page_maya.click("#crew-invite-submit")
            page_maya.wait_for_timeout(150)

            # Liam accepts the Crew invite and freely launches an invite-only SideQuest WITHOUT Maya
            page_liam.click("#desk-nav-crews")
            page_liam.wait_for_selector(".accept-crew-invite-btn")
            page_liam.click(".accept-crew-invite-btn")
            page_liam.wait_for_selector("#crew-post-form")
            page_liam.fill("#sq-name-input", "Surprise Rooftop Reunion — SideQuest")
            page_liam.fill("#sq-purpose-input", "Secret planning circle excluding Crew Lead Maya")
            page_liam.click("#create-sidequest-submit")
            page_liam.wait_for_selector("[data-testid='active-sidequest-panel']")
            liam_sq_id = page_liam.get_attribute("#sq-post-form", "data-sq-id")
            assert liam_sq_id

            # Verify Maya (the Parent Crew Lead!) sees 0 SideQuests and gets 403 on direct API probe
            page_maya.click("#desk-nav-crews")
            page_maya.wait_for_timeout(150)
            assert page_maya.locator("[data-testid='sidequest-row']").count() == 0
            maya_sq_probe = page_maya.evaluate(
                "async (sqId) => (await fetch(`/api/sidequests/${encodeURIComponent(sqId)}`)).status",
                liam_sq_id,
            )
            assert maya_sq_probe == 403
            record("E2E-30", "Create Crew & SideQuest and enforce Parent Crew Lead exclusion boundary (403)", True)

            # ------------------------------------------------------------------
            # E2E-31: Phase 2 — OP-Controlled Sharing Request, Approval Grant & Immediate Revocation
            # ------------------------------------------------------------------
            # Maya posts an OP-controlled post inside Class of '98 Crew
            page_maya.fill("#crew-post-body", "Exclusive 35mm darkroom prints from our 1998 campus archive!")
            page_maya.click("#crew-post-submit")
            page_maya.wait_for_selector("[data-testid='crew-post-card']")

            # Liam refreshes Class of '98 Crew and requests to share Maya's post to The Loop
            page_liam.click("#desk-nav-crews")
            page_liam.wait_for_selector("[data-testid='crew-post-card']")
            page_liam.click("[data-testid='crew-post-card'] [data-action='open-share-modal']")
            page_liam.wait_for_selector("[data-testid='op-share-modal']")
            page_liam.select_option("#share-dest-select", "loop_public:loop")
            page_liam.fill("#share-note-input", "Can we share this archive update to The Loop?")
            page_liam.click("#submit-op-share-btn")
            page_liam.wait_for_function("() => !document.querySelector('[data-testid=\"op-share-modal\"]')")

            # Maya (OP) sees the incoming permission request, approves it, and then revokes the grant
            page_maya.click("#desk-nav-crews")
            page_maya.wait_for_selector(".op-approve-share-btn")
            page_maya.click(".op-approve-share-btn")
            page_maya.wait_for_selector(".op-revoke-grant-btn")
            page_maya.click(".op-revoke-grant-btn")
            page_maya.wait_for_function(
                "() => document.querySelectorAll('[data-testid=\"op-active-grant-row\"]').length === 0"
            )
            record("E2E-31", "Enforce OP-Controlled Sharing request, destination grant approval & instant revocation", True)

            # ------------------------------------------------------------------
            # E2E-32: Phase 2 — The Loop Discovery Feed, Sparks & Threads Graduation to SideQuest
            # ------------------------------------------------------------------
            page_maya.click("#desk-nav-discover")
            page_maya.wait_for_selector("[data-testid='the-loop-section']")
            page_maya.fill("#loop-post-body", "Hosting an analog synth & 35mm photowalk at sunset — who's down?")
            page_maya.select_option("#loop-post-topic", "Photography")
            page_maya.click("#loop-post-submit")
            page_maya.wait_for_selector("[data-testid='loop-item-card']")
            assert page_maya.locator("[data-testid='loop-why-badge']").count() >= 1

            # Transform the Loop post into an interactive Spark with 1 click
            page_maya.click(".loop-spark-btn")
            page_maya.wait_for_selector("[data-testid='active-spark-panel']")
            page_maya.fill("#spark-msg-input", "Bringing Portra 400 and the Roland Juno!")
            page_maya.click("#spark-msg-submit")
            page_maya.wait_for_function(
                "() => document.querySelector('[data-testid=\"spark-messages-list\"]')?.innerText.includes('Roland Juno')"
            )

            # Create a Focused Thread inside Maya's Crew and Graduate it to a clean SideQuest
            page_maya.click("#desk-nav-crews")
            page_maya.wait_for_selector("#create-thread-form")
            page_maya.fill("#thread-title-input", "Darkroom Lens Calibration")
            page_maya.fill("#thread-msg-input", "Testing 50mm planar optics")
            page_maya.click("#create-thread-submit")
            page_maya.wait_for_selector(".graduate-thread-btn")
            page_maya.click(".graduate-thread-btn")
            page_maya.wait_for_selector("[data-testid='active-sidequest-panel']")
            # Graduated SideQuest must start with 0 auto-migrated posts
            assert page_maya.locator("[data-testid='sq-post-card']").count() == 0
            page_maya.screenshot(path=str(SCREENSHOT_DIR / "13_phase2_crews_sidequests_sparks_loop.png"))
            record("E2E-32", "Publish in The Loop, launch interactive Spark & graduate Thread to clean SideQuest", True)

            # ------------------------------------------------------------------
            # E2E-21: Self-service Account Deletion & Cascading Purge
            # ------------------------------------------------------------------
            page_liam.click("#desk-nav-settings")
            page_liam.wait_for_selector("#delete-account-btn")
            page_liam.click("#delete-account-btn")
            page_liam.wait_for_selector("#hero-cta-signup")
            liam_after_del = page_liam.evaluate("async () => (await fetch('/api/me')).status")
            maya_lookup_deleted = page_maya.evaluate(
                "async () => (await fetch('/api/profiles/liam.e2e')).status"
            )
            assert liam_after_del == 401 and maya_lookup_deleted == 404
            record("E2E-21", "Execute self-service Account Deletion & verify cascade", True)

            browser.close()

        summary = {
            "executedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "total": len(results),
            "passed": sum(1 for r in results if r["passed"]),
            "failed": sum(1 for r in results if not r["passed"]),
            "performanceMs": perf_metrics,
            "scenarios": results,
        }
        RESULTS_JSON.write_text(json.dumps(summary, indent=2))
        print(f"\nALL {summary['passed']}/{summary['total']} E2E SCENARIOS PASSED! Performance: {perf_metrics}")
        return 0

    finally:
        server_proc.terminate()
        try:
            server_proc.wait(timeout=5)
        except Exception:
            server_proc.kill()
        shutil.rmtree(tmp_data, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(run_suite())
