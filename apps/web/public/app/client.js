/**
 * Frens Progressive Web Application Client — Approved Logo 1 + Visual Concept C
 * Zero inline event handlers (100% CSP `script-src 'self'` compliant).
 * Connects directly to real SQLite/Auth/Storage REST endpoints & RFC 6455 WebSocket Hub.
 */

const VIBE_OPTIONS = [
  'Locked In',
  'Lowkey',
  'Just Vibing',
  'AFK',
  'Touching Grass',
  'In My Era',
  'Down to Hang',
  'Do Not Disturb',
  'Custom Vibe',
  "Vibin'",
  'Busy',
  'Available',
  'In my era',
  'Chilling',
  'On a mission',
  'Do not disturb',
  'Touching grass',
  'Offline',
];

const PHASE2_TOPICS = [
  'Gaming',
  'Technology',
  'Music',
  'Photography',
  'Travel',
  'Food',
  'Art',
  'Sports',
  'Education',
  'Lifestyle',
  'Movies & TV',
  'Fitness',
  'Fashion',
  'Books',
  'Cars',
  'Memes & Culture',
];

const REPORT_CATS = [
  ['spam', 'Spam'],
  ['harassment', 'Harassment'],
  ['bullying', 'Bullying'],
  ['impersonation', 'Impersonation'],
  ['fraud', 'Fraud'],
  ['threats', 'Threats'],
  ['inappropriate_content', 'Inappropriate Content'],
  ['exploitation', 'Exploitation'],
  ['privacy_violation', 'Privacy Violation'],
  ['other', 'Other Guideline Violation'],
];

const appState = {
  bootedOnce: false,
  themeMode: localStorage.getItem('frens_theme') || 'dark', // 'light' | 'dark' | 'auto'
  route: window.location.pathname || '/',
  me: null, // populated from GET /api/me
  conversations: [],
  activeConvId: null,
  activeMessages: [],
  activeMembers: [],
  pinnedIds: [],
  typingPeers: {},
  onlineFriendIds: new Set(),
  moments: [],
  activeMomentIndex: 0,
  memz: [],
  memzQuery: '',
  feedPosts: [],
  feedFilter: 'friends',
  communities: [],
  selectedCategory: '',
  globalSearchQuery: '',
  globalSearchData: null,
  callHistory: [],
  activeCall: null,
  callMicMuted: false,
  callCamEnabled: true,
  searchResults: [],
  searchQuery: '',
  adminData: null,
  // Phase 2 State: The Loop, Crews, SideQuests, OP Sharing, Sparks, Threads & Vibe Check
  loopView: 'for_your_vibe',
  loopItems: [],
  myCrews: [],
  discoverableCrews: [],
  activeCrewId: null,
  activeCrewDetails: null,
  mySideQuests: [],
  activeSideQuestId: null,
  activeSideQuestDetails: null,
  opSharing: { incomingRequests: [], activeGrants: [], outgoingRequests: [] },
  sparks: [],
  activeSparkId: null,
  activeSparkDetails: null,
  vibeCheckTerms: [],
  vibeCheckQuery: '',
  vibeCheckDetected: [],
  vibeCheckSampleText: '',
  activeTab: 'chats', // 'chats' | 'frens' | 'crews' | 'sparks' | 'camera' | 'moments' | 'discover' | 'profile' | 'notifications' | 'settings' | 'admin'
  replyToMessage: null,
  editingMessageId: null,
  camFilter: 'original',
  camCaption: '',
  camSticker: '⚡',
  camStream: null,
  capturedDataUrl: null,
  legalDocOpen: null,
  invitePreview: null,
  ws: null,
  wsReconnectTimer: null,
};

/* ==========================================================================
   UTILITIES, ESCAPING, LOGO 1 SVG & THEME ENGINE
   ========================================================================== */
function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveDark() {
  if (appState.themeMode === 'dark') return true;
  if (appState.themeMode === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyTheme(mode, persistServer = false) {
  appState.themeMode = mode;
  localStorage.setItem('frens_theme', mode);
  const dark = resolveDark();
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  if (persistServer && appState.me) {
    apiFetch('/api/me/theme', { method: 'PATCH', body: { themeMode: mode } }).catch(() => {});
  }
}

function logoSvg(size = 32, animateOnce = false) {
  const dark = resolveDark();
  const cut = dark ? '#141414' : '#ffffff';
  const cls = animateOnce ? 'frens-logo-once' : '';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" role="img" aria-label="Frens Logo">
    <path class="lp-back" d="M22 14C22 9.58 25.58 6 30 6H36C40.42 6 44 9.58 44 14V22C44 26.42 40.42 30 36 30H33L27 35V30C24.24 30 22 27.76 22 25V14Z" fill="#7856FF"/>
    <path class="lp-front" d="M4 21C4 16.03 8.03 12 13 12H21C25.97 12 30 16.03 30 21V28C30 32.97 25.97 37 21 37H15L8 42.5V37C5.79 37 4 35.21 4 33V21Z" fill="#D4FC53" stroke="${cut}" stroke-width="2.5"/>
    <circle class="lp-spark" cx="17" cy="24.5" r="2.6" fill="#141414"/>
  </svg>`;
}

function appearanceWidgetHtml(idPrefix = 'tw') {
  return `<div class="theme-widget" role="group" aria-label="Appearance Mode">
    <button type="button" id="${idPrefix}-light" data-action="set-theme" data-theme-val="light" aria-pressed="${appState.themeMode === 'light'}">Light</button>
    <button type="button" id="${idPrefix}-dark" data-action="set-theme" data-theme-val="dark" aria-pressed="${appState.themeMode === 'dark'}">Dark</button>
    <button type="button" id="${idPrefix}-auto" data-action="set-theme" data-theme-val="auto" aria-pressed="${appState.themeMode === 'auto'}">Auto</button>
  </div>`;
}

let toastTimeout = null;
function showToast(text) {
  const el = document.getElementById('toast-root');
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}

async function apiFetch(url, opts = {}) {
  const init = {
    method: opts.method || 'GET',
    headers: { ...(opts.headers || {}) },
    credentials: 'same-origin',
  };
  if (opts.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  const resp = await fetch(url, init);
  const json = await resp.json().catch(() => ({ ok: false, error: { message: 'Invalid JSON' } }));
  return { status: resp.status, ...json };
}

function navigate(path, push = true) {
  stopLiveCamera();
  appState.route = path;
  if (push && window.location.pathname !== path) {
    window.history.pushState({}, '', path);
  }
  render();
}

/* ==========================================================================
   WEBSOCKET REALTIME CLIENT & RECONNECTION ENGINE
   ========================================================================== */
function connectWebSocket() {
  if (!appState.me || appState.ws) return;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
  appState.ws = ws;

  ws.addEventListener('message', async (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.event === 'connected' && Array.isArray(msg.onlineFriendIds)) {
        appState.onlineFriendIds = new Set(msg.onlineFriendIds);
        if (appState.route.startsWith('/app')) render();
      } else if (msg.event === 'presence') {
        if (msg.online) appState.onlineFriendIds.add(msg.userId);
        else appState.onlineFriendIds.delete(msg.userId);
        if (appState.route.startsWith('/app')) render();
      } else if (msg.event === 'typing') {
        if (msg.isTyping) appState.typingPeers[msg.conversationId] = msg.displayName;
        else delete appState.typingPeers[msg.conversationId];
        renderTypingIndicatorOnly();
      } else if (
        msg.event === 'message:new' ||
        msg.event === 'message:updated' ||
        msg.event === 'receipt:read' ||
        msg.event === 'conversation:new' ||
        msg.event === 'conversation:updated'
      ) {
        if (msg.event === 'message:new' && msg.senderId && msg.senderId === appState.me?.userId) {
          return;
        }
        await refreshConversations();
        if (
          appState.activeConvId &&
          (!msg.conversationId || msg.conversationId === appState.activeConvId)
        ) {
          await loadActiveMessages(appState.activeConvId);
        }
        render();
      } else if (msg.event === 'friend_request:new') {
        await refreshMe();
        showToast('New Fren Request received!');
        render();
      } else if (msg.event === 'call:incoming') {
        appState.activeCall = {
          id: msg.callId,
          conversationId: msg.conversationId,
          callerId: msg.callerId,
          peerName: msg.callerDisplayName,
          callType: msg.callType,
          status: 'ringing',
          incoming: true,
        };
        showCallModal();
      } else if (msg.event === 'call:updated' && msg.call) {
        if (appState.activeCall && appState.activeCall.id === msg.call.id) {
          appState.activeCall.status = msg.call.status;
          if (msg.call.status === 'ended' || msg.call.status === 'declined') {
            appState.activeCall = null;
            closeModal();
            showToast(`Call ${msg.call.status}`);
          } else {
            showCallModal();
          }
        }
        await refreshCalls();
        render();
      }
    } catch {
      // Ignore malformed frame
    }
  });

  ws.addEventListener('close', () => {
    appState.ws = null;
    if (appState.me) {
      clearTimeout(appState.wsReconnectTimer);
      appState.wsReconnectTimer = setTimeout(connectWebSocket, 1800);
    }
  });
}

function disconnectWebSocket() {
  clearTimeout(appState.wsReconnectTimer);
  if (appState.ws) {
    appState.ws.close();
    appState.ws = null;
  }
}

function sendTypingSignal(conversationId, isTyping) {
  if (appState.ws && appState.ws.readyState === WebSocket.OPEN) {
    appState.ws.send(JSON.stringify({ type: 'typing', conversationId, isTyping }));
  }
}

function renderTypingIndicatorOnly() {
  const el = document.getElementById('live-typing-indicator');
  if (!el || !appState.activeConvId) return;
  const who = appState.typingPeers[appState.activeConvId];
  el.textContent = who ? `${who} is typing...` : '';
  el.hidden = !who;
}

/* ==========================================================================
   DATA HYDRATION HELPERS
   ========================================================================== */
async function refreshMe() {
  const res = await apiFetch('/api/me');
  if (res.ok) {
    appState.me = res.data;
    if (res.data.userSettings?.themeMode) {
      applyTheme(res.data.userSettings.themeMode, false);
    }
    document.documentElement.setAttribute(
      'data-reduced-motion',
      res.data.userSettings?.reducedMotion ? 'true' : 'false',
    );
    connectWebSocket();
    return true;
  }
  appState.me = null;
  disconnectWebSocket();
  return false;
}

async function refreshConversations() {
  if (!appState.me) return;
  const res = await apiFetch('/api/conversations');
  if (res.ok) {
    appState.conversations = res.data.conversations || [];
  }
}

let msgLoadSeq = 0;
async function loadActiveMessages(convId) {
  if (!convId) return;
  const seq = ++msgLoadSeq;
  const res = await apiFetch(`/api/conversations/${encodeURIComponent(convId)}/messages`);
  if (res.ok && seq === msgLoadSeq) {
    appState.activeConvId = convId;
    appState.activeMessages = res.data.messages || [];
    appState.pinnedIds = res.data.pinnedMessageIds || [];
    appState.activeMembers = res.data.members || [];
  }
}

async function refreshMomentsAndMemz() {
  if (!appState.me) return;
  const [mo, mz, fp, cm, lp] = await Promise.all([
    apiFetch('/api/moments'),
    apiFetch(`/api/memz?q=${encodeURIComponent(appState.memzQuery)}`),
    apiFetch(`/api/posts?filter=${encodeURIComponent(appState.feedFilter)}`),
    apiFetch(`/api/communities?category=${encodeURIComponent(appState.selectedCategory)}`),
    apiFetch(`/api/loop?view=${encodeURIComponent(appState.loopView)}`),
  ]);
  if (mo.ok) appState.moments = mo.data.moments || [];
  if (mz.ok) appState.memz = mz.data.memories || [];
  if (fp.ok) appState.feedPosts = fp.data.posts || [];
  if (cm.ok) appState.communities = cm.data.communities || [];
  if (lp.ok) appState.loopItems = lp.data.items || [];
}

async function refreshPhase2Data() {
  if (!appState.me) return;
  const [cr, sq, sh, sp, vc, lp] = await Promise.all([
    apiFetch('/api/crews'),
    apiFetch('/api/sidequests'),
    apiFetch('/api/sharing'),
    apiFetch('/api/sparks'),
    apiFetch(`/api/vibe-check?q=${encodeURIComponent(appState.vibeCheckQuery)}`),
    apiFetch(`/api/loop?view=${encodeURIComponent(appState.loopView)}`),
  ]);
  if (cr.ok) {
    appState.myCrews = cr.data.myCrews || [];
    appState.discoverableCrews = cr.data.discoverableCrews || [];
  }
  if (sq.ok) {
    appState.mySideQuests = sq.data.sidequests || [];
  }
  if (sh.ok) {
    appState.opSharing = sh.data || {
      incomingRequests: [],
      activeGrants: [],
      outgoingRequests: [],
    };
  }
  if (sp.ok) {
    appState.sparks = sp.data.sparks || [];
  }
  if (vc.ok) {
    appState.vibeCheckTerms = vc.data.terms || [];
  }
  if (lp.ok) {
    appState.loopItems = lp.data.items || [];
  }
  if (appState.activeCrewId) {
    const cd = await apiFetch(`/api/crews/${encodeURIComponent(appState.activeCrewId)}`);
    appState.activeCrewDetails = cd.ok ? cd.data : null;
  } else if (appState.myCrews[0] && appState.myCrews[0].myStatus === 'active') {
    appState.activeCrewId = appState.myCrews[0].id;
    const cd = await apiFetch(`/api/crews/${encodeURIComponent(appState.activeCrewId)}`);
    appState.activeCrewDetails = cd.ok ? cd.data : null;
  }
  if (appState.activeSideQuestId) {
    const sd = await apiFetch(`/api/sidequests/${encodeURIComponent(appState.activeSideQuestId)}`);
    appState.activeSideQuestDetails = sd.ok ? sd.data : null;
  }
  if (appState.activeSparkId) {
    const spd = await apiFetch(`/api/sparks/${encodeURIComponent(appState.activeSparkId)}`);
    appState.activeSparkDetails = spd.ok ? spd.data : null;
  }
}

async function refreshCalls() {
  if (!appState.me) return;
  const res = await apiFetch('/api/calls');
  if (res.ok) appState.callHistory = res.data.calls || [];
}

/* ==========================================================================
   PUBLIC LANDING, LEGAL & FRENLINK INVITE VIEWS
   ========================================================================== */
function renderLandingPage() {
  const anim = !appState.bootedOnce;
  appState.bootedOnce = true;
  return `
    <div style="max-width:1120px; margin:0 auto; padding:1.25rem;">
      <header style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:1rem; padding-bottom:1rem; border-bottom:var(--border-w) solid var(--border-zine);">
        <div style="display:flex; align-items:center; gap:0.65rem;">
          ${logoSvg(36, anim)}
          <span class="font-display" style="font-size:1.55rem; font-weight:700;">frens<span style="color:var(--brand-dot);">.</span></span>
        </div>
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.65rem;">
          ${appearanceWidgetHtml('land-tw')}
          <button type="button" id="landing-signin-btn" class="btn btn-secondary" data-action="nav" data-path="/login">Sign In</button>
          <button type="button" id="landing-getstarted-btn" class="btn btn-primary" data-action="nav" data-path="/signup">Get Started</button>
        </div>
      </header>

      <section style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:1.5rem; align-items:center; padding:2.5rem 0;">
        <div>
          <span class="badge badge-lime" style="margin-bottom:0.65rem;">Your People. Your Vibe. Your Space. Your Permission.</span>
          <h1 class="font-display" style="font-size:clamp(2.2rem, 5vw, 3.6rem); line-height:1.05;">frens<span style="color:var(--brand-dot);">.</span><br/>Your people. Your vibe.</h1>
          <p class="font-display" style="font-size:1.25rem; color:var(--accent-violet); margin-top:0.75rem; font-weight:700;">Chat. Capture. Connect. · Connect more. Scroll less.</p>
          <p style="color:var(--text-secondary); margin-top:0.85rem; max-width:52ch;">
            Social without the pressure. Frens combines real-time private FrenChat, Crews, private SideQuests, OP-Controlled Sharing, Sparks, The Loop discovery, and silent Inner Circles — free of public follower counts or manipulative engagement traps.
          </p>
          <div style="display:flex; flex-wrap:wrap; gap:0.75rem; margin-top:1.35rem;">
            <button type="button" id="hero-cta-signup" class="btn btn-primary" data-action="nav" data-path="/signup">Create Account (18+)</button>
            <button type="button" id="hero-cta-signin" class="btn btn-ghost" data-action="nav" data-path="/login">Sign In</button>
          </div>
        </div>

        <div class="zine-card" aria-label="Application Preview">
          <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:0.7rem; border-bottom:var(--border-w) solid var(--border-zine);">
            <span class="font-display" style="font-weight:700;">FrenChat · @maya.chen</span>
            <span class="badge badge-violet">★ Inner Circle</span>
          </div>
          <div style="padding:0.9rem 0; display:flex; flex-direction:column; gap:0.65rem;">
            <div class="msg-bubble msg-peer">Rooftop screening starts at 8 — bringing 35mm film!</div>
            <div class="msg-bubble msg-self" style="align-self:flex-end;">Sending a View-Once Drop of the sunset right now ⚡</div>
            <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:0.82rem; font-weight:700;">📸 Instant Drop · View Once</span>
              <span class="badge badge-coral">Server-Authoritative Expiry</span>
            </div>
          </div>
        </div>
      </section>

      <section style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:1rem; padding:1rem 0;">
        <article class="zine-card">
          <h2 style="font-size:1.05rem;">Private FrenChat &amp; Vanish</h2>
          <p style="font-size:0.85rem; color:var(--text-secondary); margin-top:0.4rem;">Instant 1:1 and Frenzy group conversations with configurable Vanish timers (30s to 7d) and optional 1:1 prototype E2EE.</p>
        </article>
        <article class="zine-card">
          <h2 style="font-size:1.05rem;">FrenCam &amp; Instant Drops</h2>
          <p style="font-size:0.85rem; color:var(--text-secondary); margin-top:0.4rem;">Capture spontaneous photos with captions and filters, or upload seamlessly. Share View-Once Drops with transparent privacy boundaries.</p>
        </article>
        <article class="zine-card">
          <h2 style="font-size:1.05rem;">24h Moments &amp; Inner Circle</h2>
          <p style="font-size:0.85rem; color:var(--text-secondary); margin-top:0.4rem;">Default friends-only 24-hour updates and a private Inner Circle that never notifies people when your close list changes.</p>
        </article>
        <article class="zine-card">
          <h2 style="font-size:1.05rem;">Privacy &amp; Safety First</h2>
          <p style="font-size:0.85rem; color:var(--text-secondary); margin-top:0.4rem;">Zero automatic contact-book uploads, hidden notification previews by default, instant blocking, and audited moderation.</p>
        </article>
      </section>

      <section class="zine-card" style="margin-top:1rem;">
        <h2 style="font-size:1.15rem; margin-bottom:0.75rem;">Frequently Asked Questions</h2>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:1rem; font-size:0.85rem;">
          <div>
            <strong>Are there public follower or like counts?</strong>
            <p style="color:var(--text-secondary); margin:0.25rem 0 0;">No. Frens eliminates public popularity metrics so you can share naturally with real friends.</p>
          </div>
          <div>
            <strong>Can Frens prevent screenshots of Drops?</strong>
            <p style="color:var(--text-secondary); margin:0.25rem 0 0;">Server access expires immediately after viewing, though OS screenshots or external cameras cannot be prevented on all devices. Only Drop with frens you trust.</p>
          </div>
          <div>
            <strong>Who can join during the MVP?</strong>
            <p style="color:var(--text-secondary); margin:0.25rem 0 0;">Users aged 18 and older. Email addresses and dates of birth are never displayed on public profiles.</p>
          </div>
        </div>
      </section>

      <footer style="margin-top:1.75rem; padding-top:1rem; border-top:var(--border-w) solid var(--border-zine); display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.75rem; font-size:0.8rem; color:var(--text-secondary);">
        <span>© 2026 frens. — Social without the pressure.</span>
        <div style="display:flex; flex-wrap:wrap; gap:0.85rem;">
          <button type="button" class="btn btn-ghost" style="padding:0.25rem 0.6rem; min-height:30px;" data-action="open-legal" data-doc="terms">Terms of Service</button>
          <button type="button" class="btn btn-ghost" style="padding:0.25rem 0.6rem; min-height:30px;" data-action="open-legal" data-doc="privacy">Privacy Policy</button>
          <button type="button" class="btn btn-ghost" style="padding:0.25rem 0.6rem; min-height:30px;" data-action="open-legal" data-doc="guidelines">Community Guidelines</button>
          <a href="mailto:support@frens.example" style="color:var(--text-primary); align-self:center;">Contact</a>
        </div>
      </footer>
    </div>
  `;
}

/* ==========================================================================
   AUTHENTICATION & 10-STEP ONBOARDING VIEWS
   ========================================================================== */
function renderSignupPage() {
  return `
    <main style="max-width:560px; margin:1.75rem auto; padding:0 1rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
        <button type="button" class="btn btn-ghost" data-action="nav" data-path="/">← Home</button>
        ${appearanceWidgetHtml('auth-tw')}
      </div>
      <div class="zine-card">
        <div style="display:flex; align-items:center; gap:0.6rem; margin-bottom:0.6rem;">
          ${logoSvg(30, false)}
          <h1 class="font-display" style="font-size:1.45rem;">Join frens.</h1>
        </div>
        <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:1rem;">
          18+ launch policy. Your email and date of birth remain strictly private.
        </p>
        <div id="signup-error" hidden role="alert" class="badge-coral" style="display:none; padding:0.55rem 0.75rem; border-radius:8px; margin-bottom:0.85rem; font-size:0.82rem; font-weight:700;"></div>
        <form id="signup-form" style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem;">
          <div>
            <label class="field-label" for="reg-first">First name</label>
            <input id="reg-first" name="firstName" class="field-input" required maxlength="64" />
          </div>
          <div>
            <label class="field-label" for="reg-last">Last name</label>
            <input id="reg-last" name="lastName" class="field-input" required maxlength="64" />
          </div>
          <div>
            <label class="field-label" for="reg-display">Display name</label>
            <input id="reg-display" name="displayName" class="field-input" required maxlength="64" />
          </div>
          <div>
            <label class="field-label" for="reg-dob">Date of birth (18+)</label>
            <input id="reg-dob" name="dateOfBirth" type="date" class="field-input" required />
          </div>
          <div style="grid-column:1 / -1;">
            <label class="field-label" for="reg-username">Unique @username</label>
            <input id="reg-username" name="username" class="field-input font-mono" placeholder="maya.chen" required maxlength="24" />
            <small id="username-hint" style="display:block; margin-top:0.25rem; font-size:0.76rem; color:var(--text-secondary);">3–24 letters, numbers, periods, or underscores.</small>
          </div>
          <div style="grid-column:1 / -1;">
            <label class="field-label" for="reg-email">Email address</label>
            <input id="reg-email" name="email" type="email" class="field-input" required />
          </div>
          <div style="grid-column:1 / -1;">
            <label class="field-label" for="reg-password">Password (min 10 characters)</label>
            <input id="reg-password" name="password" type="password" class="field-input" minlength="10" required />
          </div>
          <label style="grid-column:1 / -1; display:flex; align-items:center; gap:0.5rem; font-size:0.8rem;">
            <input id="reg-tos" name="acceptedTerms" type="checkbox" required />
            <span>I accept the Terms of Service.</span>
          </label>
          <label style="grid-column:1 / -1; display:flex; align-items:center; gap:0.5rem; font-size:0.8rem;">
            <input id="reg-privacy" name="acknowledgedPrivacy" type="checkbox" required />
            <span>I acknowledge the Privacy Policy.</span>
          </label>
          <div style="grid-column:1 / -1; display:flex; justify-content:space-between; align-items:center; margin-top:0.4rem;">
            <button type="button" class="btn btn-ghost" data-action="nav" data-path="/login">Already have an account?</button>
            <button id="signup-submit-btn" type="submit" class="btn btn-primary">Create Account →</button>
          </div>
        </form>
      </div>
    </main>
  `;
}

function renderLoginPage() {
  return `
    <main style="max-width:460px; margin:2rem auto; padding:0 1rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
        <button type="button" class="btn btn-ghost" data-action="nav" data-path="/">← Home</button>
        ${appearanceWidgetHtml('login-tw')}
      </div>
      <div class="zine-card">
        <div style="display:flex; align-items:center; gap:0.6rem; margin-bottom:0.75rem;">
          ${logoSvg(30, false)}
          <h1 class="font-display" style="font-size:1.45rem;">Sign in to frens.</h1>
        </div>
        <div id="login-error" hidden role="alert" class="badge-coral" style="display:none; padding:0.55rem 0.75rem; border-radius:8px; margin-bottom:0.85rem; font-size:0.82rem; font-weight:700;"></div>
        <form id="login-form" style="display:flex; flex-direction:column; gap:0.75rem;">
          <div>
            <label class="field-label" for="login-id">Email or @username</label>
            <input id="login-id" name="identifier" class="field-input" required />
          </div>
          <div>
            <label class="field-label" for="login-pw">Password</label>
            <input id="login-pw" name="password" type="password" class="field-input" required />
          </div>
          <button id="login-submit-btn" type="submit" class="btn btn-primary" style="width:100%;">Sign In</button>
        </form>

        <hr style="border:none; border-top:var(--border-w) solid var(--border-zine); margin:1rem 0;" />
        <details style="font-size:0.82rem;">
          <summary style="cursor:pointer; font-weight:700;">Passwordless Magic Link or Password Recovery</summary>
          <div style="margin-top:0.65rem; display:flex; flex-direction:column; gap:0.5rem;">
            <label class="field-label" for="magic-email">Account Email</label>
            <input id="magic-email" type="email" class="field-input" placeholder="you@example.com" />
            <div style="display:flex; gap:0.5rem;">
              <button type="button" class="btn btn-secondary" data-action="send-magic-link" style="flex:1;">Send Magic Link</button>
              <button type="button" class="btn btn-ghost" data-action="send-pw-reset" style="flex:1;">Reset Password</button>
            </div>
          </div>
        </details>
        <p style="font-size:0.82rem; color:var(--text-secondary); margin-top:1rem; text-align:center;">
          New here? <button type="button" class="btn btn-ghost" style="padding:0.2rem 0.55rem; min-height:28px;" data-action="nav" data-path="/signup">Create an account</button>
        </p>
      </div>
    </main>
  `;
}

function renderOnboardingPage() {
  if (!appState.me) return renderLoginPage();
  const p = appState.me.profile || {};
  const step = Math.max(1, Math.min(10, Number(p.onboardingStep || 2)));
  const pct = step * 10;

  return `
    <main style="max-width:600px; margin:1.75rem auto; padding:0 1rem;">
      <div class="zine-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
          <span class="badge badge-lime">Onboarding · Step ${step} of 10</span>
          <span class="font-mono" style="font-size:0.8rem; color:var(--text-secondary);">${pct}%</span>
        </div>
        <div style="height:8px; background:var(--bg-elevated); border-radius:6px; overflow:hidden; margin-bottom:1.1rem;">
          <div style="height:100%; width:${pct}%; background:var(--accent-lime);"></div>
        </div>

        ${
          !appState.me.emailVerified
            ? `
          <div class="zine-card-elevated" style="margin-bottom:1rem;">
            <h2 style="font-size:1.05rem;">Step 2: Verify your email address</h2>
            <p style="font-size:0.83rem; color:var(--text-secondary); margin:0.35rem 0 0.75rem;">
              Enter your verification token to activate full account safety protections.
            </p>
            <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
              <input id="verify-token-input" class="field-input font-mono" value="${esc(appState.verifyTokenDraft || '')}" placeholder="frn_verify_..." style="flex:1;" />
              <button id="verify-submit-btn" type="button" class="btn btn-primary" data-action="submit-verify-token">Verify</button>
              <button id="autofill-dev-token-btn" type="button" class="btn btn-secondary" data-action="fetch-dev-verify-token">Fetch Dev Mailbox Token</button>
            </div>
          </div>
        `
            : ''
        }

        <form id="onboarding-form" style="display:flex; flex-direction:column; gap:0.85rem;">
          <h1 class="font-display" style="font-size:1.35rem;">Customize your vibe &amp; privacy</h1>
          <div>
            <label class="field-label" for="onb-display">Display name</label>
            <input id="onb-display" name="displayName" class="field-input" value="${esc(p.displayName)}" required />
          </div>
          <div>
            <label class="field-label" for="onb-bio">Short bio (optional)</label>
            <input id="onb-bio" name="bio" class="field-input" maxlength="160" value="${esc(p.bio)}" placeholder="35mm film, rooftop coffee, zero pressure" />
          </div>
          <div>
            <label class="field-label" for="onb-vibe">Current Vibe</label>
            <select id="onb-vibe" name="vibePreset" class="field-select">
              ${VIBE_OPTIONS.map((v) => `<option value="${esc(v)}" ${p.vibePreset === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label" for="onb-interests">Interests (comma-separated, optional)</label>
            <input id="onb-interests" name="interests" class="field-input" value="${esc((p.interests || []).join(', '))}" placeholder="music, photography, gaming" />
          </div>
          <div class="zine-card-elevated" style="font-size:0.82rem;">
            <strong>Permission Primer (No Automatic Prompts)</strong>
            <p style="color:var(--text-secondary); margin:0.3rem 0 0;">
              Frens defaults your profile and Moments to <strong>Friends Only</strong> and never requests Camera, Microphone, or Push Notification permissions until you explicitly choose those features.
            </p>
          </div>
          <div style="display:flex; justify-content:space-between; gap:0.65rem; flex-wrap:wrap;">
            <button id="onboarding-skip-btn" type="button" class="btn btn-ghost" data-action="finish-onboarding-skip">Skip Optional &amp; Enter App</button>
            <button id="onboarding-complete-btn" type="submit" class="btn btn-primary">Save &amp; Launch Dashboard →</button>
          </div>
        </form>
      </div>
    </main>
  `;
}

/* ==========================================================================
   AUTHENTICATED WORKSPACE PANELS (CHATS, FRENS, CAM, MOMENTS, PROFILE, SETTINGS, ADMIN)
   ========================================================================== */
function renderChatsTab() {
  const activeConv = appState.conversations.find((c) => c.id === appState.activeConvId) || null;
  const unreadTotal = appState.conversations.reduce((s, c) => s + Number(c.unreadCount || 0), 0);

  const convListHtml =
    appState.conversations.length === 0
      ? `<p style="font-size:0.84rem; color:var(--text-secondary); padding:0.5rem 0;">No active conversations yet. Head to <strong>Frens</strong> to connect and start chatting!</p>`
      : appState.conversations
          .map((c) => {
            const isSel = c.id === appState.activeConvId;
            const peerOnline = c.peer && appState.onlineFriendIds.has(c.peer.id);
            return `
              <button type="button" data-action="select-conv" data-conv-id="${esc(c.id)}"
                class="zine-card-elevated"
                style="width:100%; text-align:left; margin-bottom:0.5rem; cursor:pointer; display:flex; justify-content:space-between; align-items:center; border-color:${isSel ? 'var(--accent-lime)' : 'var(--border-zine)'};">
                <div style="min-width:0;">
                  <div style="display:flex; align-items:center; gap:0.4rem;">
                    <strong style="font-size:0.88rem;">${esc(c.title)}</strong>
                    ${peerOnline ? `<span class="badge badge-lime" title="Online">● Online</span>` : ''}
                    ${c.kind === 'frenzy_group' ? `<span class="badge badge-violet">Frenzy</span>` : ''}
                    ${c.isPinned ? `<span class="badge">📌</span>` : ''}
                  </div>
                  <div style="font-size:0.78rem; color:var(--text-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                    ${c.lastMessage ? esc(c.lastMessage.preview) : 'Start the conversation'}
                  </div>
                </div>
                ${c.unreadCount > 0 ? `<span class="badge badge-lime">${c.unreadCount}</span>` : ''}
              </button>
            `;
          })
          .join('');

  const messagesHtml = !activeConv
    ? `<div style="padding:2.5rem; text-align:center; color:var(--text-secondary);">
         <h2 class="font-display" style="font-size:1.25rem; color:var(--text-primary);">Select a FrenChat or Frenzy group</h2>
         <p style="font-size:0.85rem; margin-top:0.4rem;">Messages deliver in real time over WebSockets with server-enforced Vanish and Drops.</p>
       </div>`
    : `
      <div style="display:flex; flex-direction:column; height:100%; justify-content:space-between;">
        <header style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; padding-bottom:0.75rem; border-bottom:var(--border-w) solid var(--border-zine);">
          <div>
            <div style="display:flex; align-items:center; gap:0.45rem;">
              <h2 class="font-display" style="font-size:1.1rem;">${esc(activeConv.title)}</h2>
              ${activeConv.isE2ee ? `<span class="badge badge-violet">🔒 Prototype E2EE</span>` : ''}
              ${activeConv.vanishMode !== 'off' ? `<span class="badge badge-coral">Vanish: ${esc(activeConv.vanishMode)}</span>` : ''}
            </div>
            <small style="color:var(--text-secondary); font-size:0.76rem;">
              ${activeConv.kind === 'frenzy_group' ? `${appState.activeMembers.length} active group members` : `@${esc(activeConv.peer?.username || '')}`}
            </small>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center;">
            <label style="font-size:0.76rem; font-weight:700; display:inline-flex; align-items:center; gap:0.25rem;">
              Vanish
              <select id="conv-vanish-select" data-action="change-vanish" data-conv-id="${esc(activeConv.id)}" class="field-select" style="width:auto; padding:0.25rem 0.45rem; font-size:0.76rem;">
                ${['off', '30s', '1m', '5m', '1h', '24h', '7d'].map((v) => `<option value="${v}" ${activeConv.vanishMode === v ? 'selected' : ''}>${v}</option>`).join('')}
              </select>
            </label>
            <button type="button" class="btn btn-secondary" style="padding:0.3rem 0.6rem; min-height:32px; font-size:0.76rem;" data-action="toggle-pin-conv" data-conv-id="${esc(activeConv.id)}">${activeConv.isPinned ? 'Unpin' : 'Pin'}</button>
            ${
              activeConv.kind === 'frenzy_group'
                ? `<button id="manage-frenzy-btn" type="button" class="btn btn-secondary" style="padding:0.3rem 0.6rem; min-height:32px; font-size:0.76rem;" data-action="open-frenzy-members" data-conv-id="${esc(activeConv.id)}">Members</button>`
                : `
                  <button id="open-e2ee-modal-btn" type="button" class="btn btn-secondary" style="padding:0.3rem 0.6rem; min-height:32px; font-size:0.76rem;" data-action="open-e2ee-modal" data-conv-id="${esc(activeConv.id)}" title="Verify Prototype E2EE Safety Number &amp; Keys">🔒 E2EE Keys</button>
                  <button id="start-voice-call-btn" type="button" class="btn btn-secondary" style="padding:0.3rem 0.6rem; min-height:32px; font-size:0.76rem;" data-action="start-call" data-conv-id="${esc(activeConv.id)}" data-call-type="voice" data-peer-name="${esc(activeConv.title)}" title="Start Voice Call">📞 Voice</button>
                  <button id="start-video-call-btn" type="button" class="btn btn-secondary" style="padding:0.3rem 0.6rem; min-height:32px; font-size:0.76rem;" data-action="start-call" data-conv-id="${esc(activeConv.id)}" data-call-type="video" data-peer-name="${esc(activeConv.title)}" title="Start Video Call">📹 Video</button>
                  <button id="report-peer-btn" type="button" class="btn btn-ghost" style="padding:0.3rem 0.6rem; min-height:32px; font-size:0.76rem;" data-action="open-report-modal" data-target-type="account" data-target-id="${esc(activeConv.peer?.id || '')}" data-reported-user="${esc(activeConv.peer?.id || '')}">Report</button>
                `
            }
          </div>
        </header>

        <div id="messages-list" style="flex:1; overflow-y:auto; max-height:430px; padding:0.85rem 0; display:flex; flex-direction:column; gap:0.65rem;">
          ${appState.activeMessages
            .map((m) => {
              const isMe = m.senderId === appState.me.userId;
              const readAny = (m.receipts || []).some((r) => r.readAt);
              const deliveredAny = (m.receipts || []).some((r) => r.deliveredAt);
              const receiptLabel = readAny ? '✓✓ Read' : deliveredAny ? '✓✓ Delivered' : '✓ Sent';

              if (m.kind === 'drop' && m.drop) {
                const st = m.drop.myStatus;
                const canOpen =
                  !isMe &&
                  (st === 'sent' ||
                    st === 'delivered' ||
                    (m.drop.viewPolicy === 'keep' && st === 'opened'));
                return `
                  <div style="display:flex; flex-direction:column; align-items:${isMe ? 'flex-end' : 'flex-start'};" data-testid="drop-card">
                    <div class="zine-card-elevated" style="max-width:300px; border-color:${canOpen ? 'var(--accent-coral)' : 'var(--border-zine)'};">
                      <div style="display:flex; justify-content:space-between; gap:0.5rem; align-items:center;">
                        <strong style="font-size:0.82rem;">📸 Instant Drop (${esc(m.drop.viewPolicy)})</strong>
                        <span class="badge ${st === 'expired' ? '' : 'badge-coral'}">${esc(st)}</span>
                      </div>
                      ${m.drop.caption ? `<p style="font-size:0.8rem; margin:0.35rem 0 0; color:var(--text-secondary);">${esc(m.drop.caption)}</p>` : ''}
                      <div style="margin-top:0.55rem;">
                        ${
                          canOpen
                            ? `<button type="button" class="btn btn-danger open-drop-btn" style="width:100%; font-size:0.78rem;" data-action="open-drop" data-drop-id="${esc(m.drop.id)}">Tap to Open Drop</button>`
                            : `<span style="font-size:0.75rem; color:var(--text-secondary);">${isMe ? `Recipient status: ${esc(st)}` : 'Drop expired / already viewed'}</span>`
                        }
                      </div>
                    </div>
                  </div>
                `;
              }

              return `
                <div style="display:flex; flex-direction:column; align-items:${isMe ? 'flex-end' : 'flex-start'};" data-msg-id="${esc(m.id)}">
                  <div style="font-size:0.74rem; color:var(--text-secondary); margin-bottom:0.15rem; display:flex; gap:0.4rem;">
                    <span>${isMe ? 'You' : esc(m.senderDisplayName || 'Fren')}</span>
                    ${m.vanishMode && m.vanishMode !== 'off' ? `<span class="badge badge-coral">Vanish ${esc(m.vanishMode)}</span>` : ''}
                    ${m.editedAt ? `<span>(edited)</span>` : ''}
                  </div>
                  <div class="msg-bubble ${isMe ? 'msg-self' : 'msg-peer'}">
                    <div>${esc(m.body)}</div>
                    ${(m.attachments || [])
                      .map((a) =>
                        String(a.mimeType || '').startsWith('audio/')
                          ? `<audio controls src="${esc(a.url)}" data-testid="voice-note-audio" style="max-width:220px; height:34px; margin-top:0.4rem; display:block;"></audio>`
                          : `<img src="${esc(a.url)}" alt="Shared attachment" style="max-width:220px; border-radius:8px; margin-top:0.45rem; display:block;" />`,
                      )
                      .join('')}
                  </div>
                  <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.3rem; margin-top:0.2rem; font-size:0.74rem; color:var(--text-secondary);">
                    ${(m.reactions || []).map((r) => `<span class="badge">${esc(r.emoji)}</span>`).join('')}
                    <button type="button" class="btn btn-ghost" style="padding:0.1rem 0.35rem; min-height:22px; font-size:0.72rem;" data-action="react-msg" data-msg-id="${esc(m.id)}" data-emoji="🔥">+🔥</button>
                    ${isMe && !m.deletedForEveryone ? `<button type="button" class="btn btn-ghost" style="padding:0.1rem 0.35rem; min-height:22px; font-size:0.72rem;" data-action="unsend-msg" data-msg-id="${esc(m.id)}">Unsend</button>` : ''}
                    ${isMe ? `<span data-testid="msg-receipt">${receiptLabel}</span>` : ''}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div>
          <div id="live-typing-indicator" hidden style="font-size:0.76rem; font-style:italic; color:var(--text-secondary); margin-bottom:0.3rem;"></div>
          <form id="chat-composer-form" style="display:flex; gap:0.45rem; align-items:center; padding-top:0.65rem; border-top:var(--border-w) solid var(--border-zine);">
            <label class="btn btn-secondary" style="padding:0.45rem 0.65rem; cursor:pointer;" title="Attach Image">
              📎
              <input id="chat-image-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
            </label>
            <button id="send-voice-note-btn" type="button" class="btn btn-secondary" style="padding:0.45rem 0.65rem;" data-action="send-voice-note" title="Send Voice Message">🎙️</button>
            <button type="button" class="btn btn-secondary" style="padding:0.45rem 0.65rem;" data-action="switch-tab" data-tab="camera" title="Send Drop via FrenCam">📷</button>
            <input id="chat-message-input" class="field-input" placeholder="Write a message..." autocomplete="off" />
            <button id="chat-send-btn" type="submit" class="btn btn-primary">Send</button>
          </form>
        </div>
      </div>
    `;

  return `
    <div class="chat-split">
      <section class="zine-card" aria-label="Conversations List">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem; flex-wrap:wrap; gap:0.35rem;">
          <h1 class="font-display" style="font-size:1.2rem;">Chats ${unreadTotal ? `(${unreadTotal})` : ''}</h1>
          <div style="display:flex; gap:0.35rem;">
            <button id="open-call-history-btn" type="button" class="btn btn-secondary" style="padding:0.35rem 0.55rem; min-height:32px; font-size:0.76rem;" data-action="open-call-history" title="Call History">📞 Calls</button>
            <button id="new-frenzy-btn" type="button" class="btn btn-violet" style="padding:0.35rem 0.65rem; min-height:32px; font-size:0.78rem;" data-action="open-create-frenzy">+ Frenzy Group</button>
          </div>
        </div>
        ${convListHtml}
      </section>
      <section class="zine-card" aria-label="Active Conversation">${messagesHtml}</section>
    </div>
  `;
}

function renderFrensTab() {
  const rel = appState.me.relationships || {
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    innerCircleIds: [],
    blockedUsers: [],
  };
  const icSet = new Set(rel.innerCircleIds || []);

  return `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(310px, 1fr)); gap:1rem;">
      <section class="zine-card">
        <h1 class="font-display" style="font-size:1.25rem; margin-bottom:0.5rem;">Find &amp; Add Frens</h1>
        <p style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.75rem;">Search by exact @username. Frens never scrapes your device contacts.</p>
        <form id="user-search-form" style="display:flex; gap:0.5rem; margin-bottom:0.85rem;">
          <input id="user-search-input" class="field-input font-mono" value="${esc(appState.searchQuery)}" placeholder="@username" />
          <button id="user-search-btn" type="submit" class="btn btn-primary">Search</button>
        </form>
        <div id="user-search-results" style="display:flex; flex-direction:column; gap:0.5rem;">
          ${appState.searchResults
            .map(
              (u) => `
            <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;" data-testid="search-result-card">
              <div>
                <strong>${esc(u.displayName)}</strong>
                <div class="font-mono" style="font-size:0.76rem; color:var(--text-secondary);">@${esc(u.username)} · ${esc(u.vibePreset || '')}</div>
              </div>
              <div style="display:flex; gap:0.35rem;">
                ${
                  u.relationship === 'not_connected'
                    ? `<button type="button" class="btn btn-primary send-friend-req-btn" data-action="send-friend-req" data-target="${esc(u.username)}">Add Fren</button>`
                    : `<span class="badge">${esc(u.relationship)}</span>`
                }
              </div>
            </div>
          `,
            )
            .join('')}
        </div>

        <h2 class="font-display" style="font-size:1.05rem; margin:1.25rem 0 0.5rem;">Incoming Requests (${rel.incomingRequests.length})</h2>
        ${
          rel.incomingRequests.length === 0
            ? `<p style="font-size:0.8rem; color:var(--text-secondary);">No pending incoming requests.</p>`
            : rel.incomingRequests
                .map(
                  (r) => `
              <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.45rem;" data-testid="incoming-req-row">
                <div>
                  <strong>${esc(r.displayName)}</strong>
                  <div class="font-mono" style="font-size:0.76rem; color:var(--text-secondary);">@${esc(r.username)}</div>
                </div>
                <div style="display:flex; gap:0.35rem;">
                  <button type="button" class="btn btn-primary accept-friend-req-btn" data-action="respond-req" data-req-id="${esc(r.requestId)}" data-decision="accept">Accept</button>
                  <button type="button" class="btn btn-ghost" data-action="respond-req" data-req-id="${esc(r.requestId)}" data-decision="decline">Decline</button>
                </div>
              </div>
            `,
                )
                .join('')
        }
      </section>

      <section class="zine-card">
        <h2 class="font-display" style="font-size:1.2rem; margin-bottom:0.65rem;">Your Frens (${rel.friends.length})</h2>
        ${
          rel.friends.length === 0
            ? `<p style="font-size:0.82rem; color:var(--text-secondary);">Your frens list is empty — add someone on the left or share your FrenCode!</p>`
            : rel.friends
                .map(
                  (f) => `
              <div class="zine-card-elevated" style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.5rem;" data-testid="friend-row">
                <div>
                  <strong>${esc(f.displayName)}</strong>
                  ${icSet.has(f.id) ? `<span class="badge badge-violet">★ Inner Circle</span>` : ''}
                  <div class="font-mono" style="font-size:0.76rem; color:var(--text-secondary);">@${esc(f.username)} · ${esc(f.vibePreset)}</div>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
                  <button type="button" class="btn btn-primary start-chat-btn" style="padding:0.35rem 0.65rem; min-height:32px; font-size:0.76rem;" data-action="start-direct-chat" data-peer-id="${esc(f.id)}">Message</button>
                  <button type="button" class="btn btn-secondary" style="padding:0.35rem 0.65rem; min-height:32px; font-size:0.76rem;" data-action="toggle-inner-circle" data-friend-id="${esc(f.id)}" data-include="${icSet.has(f.id) ? '0' : '1'}">${icSet.has(f.id) ? 'Remove ★' : '+ Inner Circle'}</button>
                  <button type="button" class="btn btn-danger block-user-btn" style="padding:0.35rem 0.65rem; min-height:32px; font-size:0.76rem;" data-action="block-user" data-target-id="${esc(f.id)}">Block</button>
                </div>
              </div>
            `,
                )
                .join('')
        }

        ${
          rel.blockedUsers.length > 0
            ? `
          <h3 class="font-display" style="font-size:1rem; margin:1rem 0 0.45rem;">Blocked Accounts (${rel.blockedUsers.length})</h3>
          ${rel.blockedUsers
            .map(
              (b) => `
            <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
              <span class="font-mono" style="font-size:0.8rem;">@${esc(b.username)}</span>
              <button type="button" class="btn btn-ghost" style="padding:0.25rem 0.55rem; min-height:28px;" data-action="unblock-user" data-target-id="${esc(b.userId)}">Unblock</button>
            </div>
          `,
            )
            .join('')}
        `
            : ''
        }
      </section>
    </div>
  `;
}

function renderCameraTab() {
  return `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(310px, 1fr)); gap:1rem;">
      <section class="zine-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.65rem;">
          <h1 class="font-display" style="font-size:1.25rem;">FrenCam Studio</h1>
          <span class="badge">EXIF GPS Stripped</span>
        </div>
        <canvas id="frencam-stage-canvas" width="480" height="320" style="width:100%; border-radius:8px; border:var(--border-w) solid var(--border-zine); display:block;"></canvas>
        <video id="frencam-live-video" autoplay playsinline muted hidden style="width:100%; border-radius:8px; margin-top:0.5rem;"></video>
        <div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-top:0.75rem;">
          <button id="frencam-enable-hw-btn" type="button" class="btn btn-secondary" data-action="enable-hw-camera">Enable Live Camera</button>
          <label class="btn btn-secondary" style="cursor:pointer;">
            Upload Photo Fallback
            <input id="frencam-file-input" type="file" accept="image/png,image/jpeg,image/webp" hidden />
          </label>
          <button id="frencam-save-memz-btn" type="button" class="btn btn-ghost" data-action="save-canvas-memz">Save to Memz</button>
        </div>
      </section>

      <section class="zine-card" style="display:flex; flex-direction:column; gap:0.8rem;">
        <h2 class="font-display" style="font-size:1.1rem;">Edit &amp; Share Destination</h2>
        <div>
          <label class="field-label" for="frencam-caption-input">Caption Overlay</label>
          <input id="frencam-caption-input" class="field-input" value="${esc(appState.camCaption)}" placeholder="Add a spontaneous caption..." />
        </div>
        <div>
          <span class="field-label">Filter Preset</span>
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
            ${['original', 'golden', 'mono', 'dusk']
              .map(
                (f) =>
                  `<button type="button" class="btn ${appState.camFilter === f ? 'btn-primary' : 'btn-secondary'}" style="padding:0.35rem 0.65rem; min-height:32px;" data-action="set-cam-filter" data-filter="${f}">${f}</button>`,
              )
              .join('')}
          </div>
        </div>
        <div>
          <label class="field-label" for="drop-target-conv">Send as Instant Drop to Conversation</label>
          <select id="drop-target-conv" class="field-select">
            ${
              appState.conversations.length === 0
                ? `<option value="">Start a conversation first</option>`
                : appState.conversations
                    .map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`)
                    .join('')
            }
          </select>
          <div style="display:flex; gap:0.5rem; margin-top:0.5rem; flex-wrap:wrap;">
            <select id="drop-policy-select" class="field-select" style="flex:1;">
              <option value="view_once">View Once (Expires on open)</option>
              <option value="timed">Timed (5 seconds)</option>
              <option value="keep">Keep in Conversation</option>
            </select>
            <button id="send-drop-submit-btn" type="button" class="btn btn-danger" data-action="send-captured-drop">Send Drop</button>
          </div>
        </div>
        <hr style="border:none; border-top:var(--border-w) solid var(--border-zine);" />
        <div>
          <span class="field-label">Or Publish as 24-Hour Moment</span>
          <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
            <select id="moment-vis-select" class="field-select" style="flex:1;">
              <option value="friends">All Frens (Default)</option>
              <option value="inner_circle">★ Inner Circle Only</option>
              <option value="only_me">Only Me</option>
            </select>
            <button id="publish-moment-btn" type="button" class="btn btn-violet" data-action="publish-captured-moment">Post Moment</button>
          </div>
        </div>
      </section>
    </div>
  `;
}

function renderMomentsTab() {
  const active = appState.moments[appState.activeMomentIndex] || null;
  const categories = [
    'Gaming',
    'Technology',
    'Music',
    'Travel',
    'Food',
    'Photography',
    'Art',
    'Sports',
    'Education',
    'Lifestyle',
  ];
  const gs = appState.globalSearchData;

  return `
    <div style="display:flex; flex-direction:column; gap:1rem;">
      <!-- 0. Global Authorized Search Bar (Section 34) -->
      <section class="zine-card" aria-label="Global Search">
        <form id="global-search-form" style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center;">
          <input id="global-search-input" class="field-input" value="${esc(appState.globalSearchQuery)}" placeholder="Search @users, frens, chats, public posts, communities, interests, or your Memz..." style="flex:1;" />
          <button id="global-search-submit" type="submit" class="btn btn-primary">Global Search</button>
          ${gs ? `<button type="button" class="btn btn-ghost" data-action="clear-global-search">Clear</button>` : ''}
        </form>
        ${
          gs
            ? `
          <div id="global-search-results" data-testid="global-search-results" style="margin-top:0.85rem; display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:0.65rem; font-size:0.8rem;">
            <div class="zine-card-elevated">
              <strong>Users &amp; Frens (${(gs.users || []).length})</strong>
              ${(gs.users || []).map((u) => `<div style="margin-top:0.3rem;">@${esc(u.username)} · <span class="badge">${esc(u.relationship)}</span></div>`).join('') || '<div style="color:var(--text-secondary);">None</div>'}
            </div>
            <div class="zine-card-elevated">
              <strong>Communities (${(gs.communities || []).length})</strong>
              ${(gs.communities || []).map((c) => `<div style="margin-top:0.3rem;">${esc(c.name)} (${esc(c.category)})</div>`).join('') || '<div style="color:var(--text-secondary);">None</div>'}
            </div>
            <div class="zine-card-elevated">
              <strong>Public Posts (${(gs.publicPosts || []).length})</strong>
              ${(gs.publicPosts || []).map((p) => `<div style="margin-top:0.3rem;">@${esc(p.username)}: ${esc(String(p.body).slice(0, 50))}</div>`).join('') || '<div style="color:var(--text-secondary);">None</div>'}
            </div>
            <div class="zine-card-elevated">
              <strong>Chats (${(gs.conversations || []).length}) &amp; Memz (${(gs.memories || []).length})</strong>
              ${(gs.conversations || []).map((c) => `<div style="margin-top:0.3rem;">💬 ${esc(c.title)}</div>`).join('')}
              ${(gs.memories || []).map((m) => `<div style="margin-top:0.3rem;">🎞️ ${esc(m.caption)}</div>`).join('')}
            </div>
          </div>
        `
            : ''
        }
      </section>

      <!-- 1. 24-Hour Moments & Inner Circle -->
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(310px, 1fr)); gap:1rem;">
        <section class="zine-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
            <h1 class="font-display" style="font-size:1.25rem;">Moments (24h)</h1>
            <button type="button" class="btn btn-primary" style="padding:0.35rem 0.7rem; min-height:32px;" data-action="switch-tab" data-tab="camera">+ New Moment</button>
          </div>
          <form id="quick-moment-form" style="display:flex; gap:0.45rem; margin-bottom:0.85rem; flex-wrap:wrap;">
            <input id="quick-moment-caption" class="field-input" placeholder="Post a quick 24h text Moment..." style="flex:1;" />
            <select id="quick-moment-vis" class="field-select" style="width:auto;">
              <option value="friends">All Frens</option>
              <option value="inner_circle">★ Inner Circle</option>
            </select>
            <button id="quick-moment-submit" type="submit" class="btn btn-primary">Post</button>
          </form>
          ${
            appState.moments.length === 0
              ? `<p style="font-size:0.83rem; color:var(--text-secondary);">No active Moments in the last 24 hours.</p>`
              : appState.moments
                  .map(
                    (m, idx) => `
                <button type="button" data-action="select-moment" data-idx="${idx}" class="zine-card-elevated"
                  style="width:100%; text-align:left; margin-bottom:0.5rem; cursor:pointer; display:flex; justify-content:space-between; align-items:center; border-color:${idx === appState.activeMomentIndex ? 'var(--accent-lime)' : 'var(--border-zine)'};" data-testid="moment-item">
                  <div style="display:flex; align-items:center; gap:0.6rem;">
                    <span class="moment-ring ${m.visibility === 'inner_circle' ? 'moment-ring-inner' : 'moment-ring-friends'}" style="width:40px; height:40px;">
                      <span style="background:var(--bg-surface); width:100%; height:100%; border-radius:50%; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:0.75rem;">${esc(
                        String(m.displayName || 'FR')
                          .slice(0, 2)
                          .toUpperCase(),
                      )}</span>
                    </span>
                    <div>
                      <strong style="font-size:0.86rem;">${esc(m.displayName)}</strong>
                      <div style="font-size:0.76rem; color:var(--text-secondary);">${esc(m.caption || 'Photo Moment')}</div>
                    </div>
                  </div>
                  <span class="badge ${m.visibility === 'inner_circle' ? 'badge-violet' : ''}">${m.visibility === 'inner_circle' ? '★ Inner Circle' : esc(m.visibility)}</span>
                </button>
              `,
                  )
                  .join('')
          }
        </section>

        <section class="zine-card" aria-label="Moment Viewer">
          ${
            !active
              ? `<p style="color:var(--text-secondary); font-size:0.85rem;">Select or post a Moment to view it here.</p>`
              : `
            <div style="background:#141414; color:#ffffff; border-radius:8px; padding:1.25rem; min-height:260px; display:flex; flex-direction:column; justify-content:space-between;">
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem;">
                <strong>@${esc(active.username)}</strong>
                <span class="badge ${active.visibility === 'inner_circle' ? 'badge-violet' : 'badge-lime'}">${esc(active.visibility)} · 24h</span>
              </div>
              <div style="margin:1.25rem 0; text-align:center;">
                ${active.mediaUrl ? `<img src="${esc(active.mediaUrl)}" alt="Moment media" style="max-height:220px; max-width:100%; border-radius:8px; margin:0 auto 0.75rem; display:block;" />` : ''}
                <p class="font-display" style="font-size:1.3rem;">${esc(active.caption)}</p>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                <div style="display:flex; gap:0.35rem;">
                  <button type="button" class="btn btn-secondary" style="padding:0.3rem 0.55rem; min-height:30px;" data-action="react-moment" data-moment-id="${esc(active.id)}" data-emoji="🔥">🔥</button>
                  <button type="button" class="btn btn-secondary" style="padding:0.3rem 0.55rem; min-height:30px;" data-action="react-moment" data-moment-id="${esc(active.id)}" data-emoji="💚">💚</button>
                </div>
                <span style="font-size:0.75rem; color:#a3a3a3;">Reactions: ${(active.reactions || []).map((r) => r.emoji).join(' ') || 'None yet'}</span>
              </div>
            </div>
          `
          }
        </section>
      </div>

      <!-- 2. Chronological Social Feed & Discover Communities (Iterations 6) -->
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(310px, 1fr)); gap:1rem;">
        <section class="zine-card" aria-label="Social Feed">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
            <h2 class="font-display" style="font-size:1.2rem;">Social Feed (Chronological)</h2>
            <div style="display:flex; gap:0.3rem;">
              ${[
                ['friends', 'Frens'],
                ['public', 'Public'],
                ['saved', 'Saved'],
              ]
                .map(
                  ([flt, lbl]) =>
                    `<button type="button" class="btn ${appState.feedFilter === flt ? 'btn-primary' : 'btn-secondary'}" style="padding:0.25rem 0.55rem; min-height:28px; font-size:0.75rem;" data-action="set-feed-filter" data-filter="${flt}">${lbl}</button>`,
                )
                .join('')}
            </div>
          </div>

          <form id="social-post-form" style="display:flex; flex-direction:column; gap:0.5rem; margin-bottom:1rem;">
            <textarea id="social-post-body" class="field-textarea" rows="2" placeholder="Share a low-pressure update with your frens..."></textarea>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.45rem; flex-wrap:wrap;">
              <div style="display:flex; gap:0.4rem;">
                <select id="social-post-vis" class="field-select" style="width:auto; font-size:0.78rem; padding:0.35rem 0.6rem;">
                  <option value="friends">Frens Only</option>
                  <option value="public">Public (Discoverable)</option>
                  <option value="only_me">Only Me</option>
                </select>
                <select id="social-post-community" class="field-select" style="width:auto; font-size:0.78rem; padding:0.35rem 0.6rem;">
                  <option value="">Personal Feed</option>
                  ${appState.communities.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
                </select>
              </div>
              <button id="social-post-submit" type="submit" class="btn btn-primary" style="padding:0.4rem 0.85rem; min-height:34px;">Publish Post</button>
            </div>
          </form>

          <div id="feed-posts-list" style="display:flex; flex-direction:column; gap:0.65rem;">
            ${
              appState.feedPosts.length === 0
                ? `<p style="font-size:0.83rem; color:var(--text-secondary);">No posts in this feed yet.</p>`
                : appState.feedPosts
                    .map(
                      (post) => `
                  <article class="zine-card-elevated" data-testid="feed-post-card" data-post-id="${esc(post.id)}">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
                      <div>
                        <strong>${esc(post.displayName)}</strong>
                        <span class="font-mono" style="font-size:0.75rem; color:var(--text-secondary);">@${esc(post.username)}</span>
                        ${post.communityName ? `<span class="badge badge-violet">${esc(post.communityName)}</span>` : ''}
                      </div>
                      <span class="badge">${esc(post.visibility)}</span>
                    </div>
                    <p style="font-size:0.88rem; margin:0.5rem 0;">${esc(post.body)}</p>
                    <div style="display:flex; flex-wrap:wrap; gap:0.35rem; align-items:center; font-size:0.75rem;">
                      <button type="button" class="btn btn-secondary post-react-btn" style="padding:0.2rem 0.5rem; min-height:26px; font-size:0.74rem;" data-action="mutate-post" data-post-id="${esc(post.id)}" data-mut-type="react" data-emoji="🔥">🔥 ${(post.reactions || []).map((r) => r.emoji).join(' ')}</button>
                      <button type="button" class="btn btn-secondary post-save-btn" style="padding:0.2rem 0.5rem; min-height:26px; font-size:0.74rem;" data-action="mutate-post" data-post-id="${esc(post.id)}" data-mut-type="save">${post.isSaved ? '★ Saved' : '☆ Save'}</button>
                      <button type="button" class="btn btn-ghost" style="padding:0.2rem 0.5rem; min-height:26px; font-size:0.74rem;" data-action="mutate-post" data-post-id="${esc(post.id)}" data-mut-type="hide">Hide</button>
                      ${post.authorId === appState.me.userId ? `<button type="button" class="btn btn-ghost" style="padding:0.2rem 0.5rem; min-height:26px; font-size:0.74rem;" data-action="mutate-post" data-post-id="${esc(post.id)}" data-mut-type="delete">Delete</button>` : ''}
                    </div>
                    <div style="margin-top:0.5rem; padding-top:0.45rem; border-top:1px solid var(--border-zine);">
                      ${(post.comments || [])
                        .map(
                          (cm) =>
                            `<div style="font-size:0.78rem; margin-bottom:0.25rem;" data-testid="post-comment-row"><strong>@${esc(cm.username)}:</strong> ${esc(cm.body)}</div>`,
                        )
                        .join('')}
                      <form class="post-comment-form" data-post-id="${esc(post.id)}" style="display:flex; gap:0.35rem; margin-top:0.35rem;">
                        <input class="field-input post-comment-input" placeholder="Write a comment..." style="padding:0.3rem 0.55rem; font-size:0.78rem;" required />
                        <button type="submit" class="btn btn-secondary post-comment-submit" style="padding:0.3rem 0.6rem; min-height:28px; font-size:0.75rem;">Reply</button>
                      </form>
                    </div>
                  </article>
                `,
                    )
                    .join('')
            }
          </div>
        </section>

        <section class="zine-card" aria-label="Discover Communities">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.65rem;">
            <h2 class="font-display" style="font-size:1.2rem;">Discover Communities</h2>
            <select id="community-category-filter" class="field-select" style="width:auto; font-size:0.78rem; padding:0.3rem 0.55rem;">
              <option value="">All 10 Categories</option>
              ${categories.map((cat) => `<option value="${cat}" ${appState.selectedCategory === cat ? 'selected' : ''}>${cat}</option>`).join('')}
            </select>
          </div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.75rem;">
            Approved interest communities. Private profiles are never recommended without explicit consent.
          </p>
          <div style="display:flex; flex-direction:column; gap:0.5rem; max-height:480px; overflow-y:auto;">
            ${appState.communities
              .map(
                (c) => `
              <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;" data-testid="community-card">
                <div>
                  <div style="display:flex; align-items:center; gap:0.4rem;">
                    <strong style="font-size:0.86rem;">${esc(c.name)}</strong>
                    <span class="badge">${esc(c.category)}</span>
                  </div>
                  <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:0.15rem;">${esc(c.description)}</div>
                </div>
                <button type="button" class="btn ${c.isJoined ? 'btn-violet' : 'btn-primary'} join-community-btn" style="padding:0.3rem 0.65rem; min-height:30px; font-size:0.76rem; shrink:0;" data-action="toggle-community" data-community-id="${esc(c.id)}" data-join="${c.isJoined ? '0' : '1'}">${c.isJoined ? 'Joined ✓' : 'Join'}</button>
              </div>
            `,
              )
              .join('')}
          </div>
        </section>
      </div>

      <!-- 3. Phase 2 — The Loop (Intelligent Discovery Feed with Transparent Controls) -->
      <section class="zine-card" aria-label="The Loop Discovery Feed" data-testid="the-loop-section">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
          <div>
            <h2 class="font-display" style="font-size:1.25rem;">The Loop · Personalized Discovery Feed</h2>
            <small style="color:var(--text-secondary); font-size:0.78rem;">Connect more. Scroll less. Private Crew &amp; SideQuest posts never leak into The Loop without OP permission.</small>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.3rem;">
            ${[
              ['for_your_vibe', 'For Your Vibe'],
              ['following', 'Following'],
              ['my_frens', 'My Frens'],
              ['my_crews', 'My Crews'],
              ['explore', 'Explore'],
            ]
              .map(
                ([vw, lbl]) =>
                  `<button type="button" id="loop-view-${vw}" class="btn ${appState.loopView === vw ? 'btn-primary' : 'btn-secondary'}" style="padding:0.25rem 0.6rem; min-height:28px; font-size:0.75rem;" data-action="set-loop-view" data-view="${vw}">${lbl}</button>`,
              )
              .join('')}
          </div>
        </div>

        <form id="loop-post-form" style="display:flex; flex-direction:column; gap:0.5rem; margin-bottom:1rem; padding:0.75rem; border-radius:8px; border:1px dashed var(--border-zine);">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.35rem;">
            <span id="loop-context-indicator" class="badge badge-lime">Posting to: The Loop · You are the OP (Your Post, Your Call)</span>
            <span class="font-mono" style="font-size:0.74rem; color:var(--text-secondary);">Cross-boundary shares require OP approval</span>
          </div>
          <textarea id="loop-post-body" class="field-textarea" rows="2" placeholder="Drop a thought, question, or creative update into The Loop..."></textarea>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.45rem; flex-wrap:wrap;">
            <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
              <select id="loop-post-topic" class="field-select" style="width:auto; font-size:0.78rem; padding:0.35rem 0.6rem;">
                ${PHASE2_TOPICS.map((t) => `<option value="${esc(t)}">#${esc(t)}</option>`).join('')}
              </select>
              <select id="loop-post-vis" class="field-select" style="width:auto; font-size:0.78rem; padding:0.35rem 0.6rem;">
                <option value="public">Public in The Loop</option>
                <option value="friends">Frens Only · OP Controlled</option>
              </select>
            </div>
            <button id="loop-post-submit" type="submit" class="btn btn-primary" style="padding:0.4rem 0.85rem; min-height:34px;">Post to The Loop</button>
          </div>
        </form>

        <div id="loop-items-list" style="display:flex; flex-direction:column; gap:0.65rem;">
          ${
            appState.loopItems.length === 0
              ? `<p style="font-size:0.83rem; color:var(--text-secondary);">No items in this Loop view yet — publish above or explore another tab!</p>`
              : appState.loopItems
                  .map(
                    (item) => `
                <article class="zine-card-elevated" data-testid="loop-item-card" data-loop-post-id="${esc(item.id)}">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem;">
                    <div>
                      <strong>${esc(item.opDisplayName || item.opUsername)}</strong>
                      <span class="font-mono" style="font-size:0.75rem; color:var(--text-secondary);">@${esc(item.opUsername)} (OP)</span>
                      <span class="badge">#${esc(item.topic_slug || 'general')}</span>
                    </div>
                    <span class="badge badge-violet" data-testid="loop-context-badge">${esc(item.contextIndicator || 'The Loop')}</span>
                  </div>
                  <p style="font-size:0.9rem; margin:0.55rem 0;">${esc(item.body)}</p>
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.45rem; font-size:0.75rem; padding-top:0.45rem; border-top:1px solid var(--border-zine);">
                    <span class="badge" data-testid="loop-why-badge" title="Transparent Recommendation Explanation">💡 Why seeing this: ${esc(item.whySeeingThis || 'Interest match')}</span>
                    <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
                      <button type="button" class="btn btn-primary loop-spark-btn" style="padding:0.2rem 0.55rem; min-height:26px; font-size:0.74rem;" data-action="quick-spark-from-post" data-post-id="${esc(item.id)}" data-post-body="${esc(String(item.body).slice(0, 60))}">⚡ Spark This</button>
                      <button type="button" class="btn btn-secondary loop-share-btn" style="padding:0.2rem 0.55rem; min-height:26px; font-size:0.74rem;" data-action="open-share-modal" data-post-id="${esc(item.id)}">🔄 Request OP Share</button>
                      <button type="button" class="btn btn-ghost" style="padding:0.2rem 0.45rem; min-height:26px; font-size:0.72rem;" data-action="set-loop-pref" data-topic="${esc(item.topic_slug || 'general')}" data-pref="more">+ More</button>
                      <button type="button" class="btn btn-ghost" style="padding:0.2rem 0.45rem; min-height:26px; font-size:0.72rem;" data-action="set-loop-pref" data-topic="${esc(item.topic_slug || 'general')}" data-pref="not_my_vibe">Not My Vibe</button>
                    </div>
                  </div>
                </article>
              `,
                  )
                  .join('')
          }
        </div>
      </section>
    </div>
  `;
}

function renderCrewsTab() {
  const cd = appState.activeCrewDetails;
  const sqd = appState.activeSideQuestDetails;
  const sh = appState.opSharing || { incomingRequests: [], activeGrants: [], outgoingRequests: [] };

  return `
    <div style="display:flex; flex-direction:column; gap:1rem;" data-testid="crews-workspace">
      <!-- Top Row: Crews Directory + Create Crew + Active Crew Workspace -->
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:1rem;">
        <section class="zine-card" aria-label="Crews Directory">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
            <h1 class="font-display" style="font-size:1.25rem;">Crews · Main Communities</h1>
            <span class="badge badge-lime">Private Default</span>
          </div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.75rem;">
            Crews are main social communities managed by a <strong>Crew Lead</strong>. Content posted inside a Crew requires <strong>OP approval</strong> before cross-boundary sharing.
          </p>

          <form id="create-crew-form" style="display:flex; flex-direction:column; gap:0.5rem; margin-bottom:1rem; padding:0.75rem; border-radius:8px; border:1px solid var(--border-zine);">
            <strong style="font-size:0.86rem;">Create a New Crew</strong>
            <input id="crew-name-input" class="field-input" placeholder="Crew name (e.g. College Class of '98)" required minlength="2" />
            <input id="crew-desc-input" class="field-input" placeholder="Description &amp; community vibe..." />
            <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
              <select id="crew-cat-select" class="field-select" style="flex:1; font-size:0.78rem;">
                ${PHASE2_TOPICS.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
              </select>
              <select id="crew-vis-select" class="field-select" style="flex:1; font-size:0.78rem;">
                <option value="private" selected>Private (Default)</option>
                <option value="request_to_join">Request to Join</option>
                <option value="public">Public</option>
              </select>
            </div>
            <button id="create-crew-submit" type="submit" class="btn btn-primary" style="align-self:flex-start;">Create Crew</button>
          </form>

          <h2 class="font-display" style="font-size:1rem; margin-bottom:0.45rem;">Your Crews (${appState.myCrews.length})</h2>
          <div id="my-crews-list" style="display:flex; flex-direction:column; gap:0.45rem;">
            ${
              appState.myCrews.length === 0
                ? `<p style="font-size:0.8rem; color:var(--text-secondary);">You haven't joined or created any Crews yet.</p>`
                : appState.myCrews
                    .map(
                      (c) => `
                  <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; border-color:${c.id === appState.activeCrewId ? 'var(--accent-lime)' : 'var(--border-zine)'};" data-testid="crew-row">
                    <div>
                      <strong style="font-size:0.86rem;">${esc(c.name)}</strong>
                      <div style="font-size:0.74rem; color:var(--text-secondary);">Role: <code>${esc(c.myRole)}</code> · ${esc(c.visibility)} · ${Number(c.memberCount || 1)} members</div>
                    </div>
                    <div style="display:flex; gap:0.3rem;">
                      ${
                        c.myStatus === 'invited'
                          ? `<button type="button" class="btn btn-primary accept-crew-invite-btn" style="padding:0.25rem 0.55rem; min-height:28px; font-size:0.75rem;" data-action="respond-crew-invite" data-crew-id="${esc(c.id)}" data-decision="accept">Accept Invite</button>`
                          : `<button type="button" class="btn btn-secondary select-crew-btn" style="padding:0.25rem 0.55rem; min-height:28px; font-size:0.75rem;" data-action="select-crew" data-crew-id="${esc(c.id)}">Open Crew</button>`
                      }
                    </div>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
        </section>

        <!-- Active Crew Workspace + Scoped Posts + Threads -->
        <section class="zine-card" aria-label="Active Crew Workspace" data-testid="active-crew-panel">
          ${
            !cd
              ? `<p style="font-size:0.85rem; color:var(--text-secondary);">Select or create a Crew on the left to view its posts, members, and discussion Threads.</p>`
              : `
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.5rem; padding-bottom:0.65rem; border-bottom:var(--border-w) solid var(--border-zine); margin-bottom:0.75rem;">
              <div>
                <div style="display:flex; align-items:center; gap:0.45rem;">
                  <h2 class="font-display" style="font-size:1.2rem;">${esc(cd.name)}</h2>
                  <span class="badge badge-violet">${esc(cd.visibility)}</span>
                  <span class="badge badge-lime">Role: ${esc(cd.myRole || 'member')}</span>
                </div>
                <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">${esc(cd.description || 'Crew workspace')}</p>
              </div>
              ${
                cd.myRole === 'crew_lead' || cd.myRole === 'admin'
                  ? `
                <form id="crew-invite-form" data-crew-id="${esc(cd.id)}" style="display:flex; gap:0.35rem;">
                  <input id="crew-invite-input" class="field-input font-mono" placeholder="Invite @username" style="width:150px; padding:0.25rem 0.5rem; font-size:0.76rem;" required />
                  <button id="crew-invite-submit" type="submit" class="btn btn-secondary" style="padding:0.25rem 0.55rem; min-height:28px; font-size:0.75rem;">Invite</button>
                </form>
              `
                  : ''
              }
            </div>

            <form id="crew-post-form" data-crew-id="${esc(cd.id)}" style="display:flex; flex-direction:column; gap:0.45rem; margin-bottom:0.85rem;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span class="badge">Posting to Crew: ${esc(cd.name)} · Private to Crew · OP Controlled</span>
              </div>
              <div style="display:flex; gap:0.4rem;">
                <input id="crew-post-body" class="field-input" placeholder="Share an update, poll, or photo with ${esc(cd.name)}..." required />
                <button id="crew-post-submit" type="submit" class="btn btn-primary">Post</button>
              </div>
            </form>

            <h3 class="font-display" style="font-size:0.95rem; margin-bottom:0.4rem;">Crew Feed &amp; Authorized OP References (${(cd.posts || []).length})</h3>
            <div id="crew-posts-list" style="display:flex; flex-direction:column; gap:0.5rem; max-height:260px; overflow-y:auto; margin-bottom:0.85rem;">
              ${
                (cd.posts || []).length === 0
                  ? `<p style="font-size:0.78rem; color:var(--text-secondary);">No posts in this Crew yet.</p>`
                  : (cd.posts || [])
                      .map(
                        (p) => `
                    <article class="zine-card-elevated" data-testid="crew-post-card" data-post-id="${esc(p.id)}">
                      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.35rem;">
                        <strong style="font-size:0.82rem;">@${esc(p.opUsername)} (OP)</strong>
                        <span class="badge ${p.isSharedReference ? 'badge-lime' : 'badge-violet'}" data-testid="post-origin-badge">${esc(p.contextBadge)}</span>
                      </div>
                      <p style="font-size:0.84rem; margin:0.35rem 0;">${esc(p.body)}</p>
                      <div style="display:flex; gap:0.35rem;">
                        <button type="button" class="btn btn-secondary" style="padding:0.15rem 0.45rem; min-height:24px; font-size:0.72rem;" data-action="open-share-modal" data-post-id="${esc(p.id)}">🔄 Request OP Share</button>
                        <button type="button" class="btn btn-ghost" style="padding:0.15rem 0.45rem; min-height:24px; font-size:0.72rem;" data-action="quick-spark-from-post" data-post-id="${esc(p.id)}" data-post-body="${esc(String(p.body).slice(0, 60))}">⚡ Spark</button>
                      </div>
                    </article>
                  `,
                      )
                      .join('')
              }
            </div>

            <div style="padding-top:0.65rem; border-top:1px solid var(--border-zine);">
              <h3 class="font-display" style="font-size:0.95rem; margin-bottom:0.4rem;">Focused Discussion Threads (${(cd.threads || []).length})</h3>
              <form id="create-thread-form" data-scope-type="crew" data-scope-id="${esc(cd.id)}" style="display:flex; gap:0.35rem; margin-bottom:0.55rem; flex-wrap:wrap;">
                <input id="thread-title-input" class="field-input" placeholder="New Thread topic..." style="flex:1; padding:0.25rem 0.5rem; font-size:0.78rem;" required />
                <input id="thread-msg-input" class="field-input" placeholder="Opening message..." style="flex:1; padding:0.25rem 0.5rem; font-size:0.78rem;" />
                <button id="create-thread-submit" type="submit" class="btn btn-secondary" style="padding:0.25rem 0.6rem; min-height:28px; font-size:0.76rem;">+ Thread</button>
              </form>
              <div id="crew-threads-list" style="display:flex; flex-direction:column; gap:0.4rem;">
                ${(cd.threads || [])
                  .map(
                    (t) => `
                  <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;" data-testid="thread-card">
                    <div>
                      <strong style="font-size:0.82rem;">🧵 ${esc(t.title)}</strong>
                      <div style="font-size:0.74rem; color:var(--text-secondary);">by @${esc(t.creatorUsername)} · ${(t.messages || []).length} replies</div>
                    </div>
                    <button type="button" class="btn btn-violet graduate-thread-btn" style="padding:0.2rem 0.5rem; min-height:26px; font-size:0.72rem;" data-action="graduate-thread" data-thread-id="${esc(t.id)}" data-thread-title="${esc(t.title)}" title="Branch into an invite-only SideQuest without migrating old messages">🌱 Graduate to SideQuest</button>
                  </div>
                `,
                  )
                  .join('')}
              </div>
            </div>
          `
          }
        </section>
      </div>

      <!-- Second Row: SideQuests (Private Circles Within Circles) + OP-Controlled Sharing Permission Center -->
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:1rem;">
        <section class="zine-card" aria-label="SideQuests" data-testid="sidequests-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
            <h2 class="font-display" style="font-size:1.2rem;">SideQuests · Private Circles Within Circles</h2>
            <span class="badge badge-violet">Parent Crew Lead Excluded</span>
          </div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.75rem;">
            Any Crew member can freely start an invite-only <strong>SideQuest</strong> without parent Crew Lead approval. You become the <strong>Quest Lead</strong>, and uninvited parent Crew members (including the Crew Lead) cannot see or access it.
          </p>

          <form id="create-sidequest-form" style="display:flex; flex-direction:column; gap:0.45rem; margin-bottom:0.85rem; padding:0.75rem; border-radius:8px; border:1px solid var(--border-zine);">
            <strong style="font-size:0.85rem;">Start an Invite-Only SideQuest (No Crew Lead Approval Needed)</strong>
            <select id="sq-parent-crew-select" class="field-select" style="font-size:0.78rem;" required>
              ${
                appState.myCrews.filter((c) => c.myStatus === 'active').length === 0
                  ? `<option value="">Join or create a Crew first</option>`
                  : appState.myCrews
                      .filter((c) => c.myStatus === 'active')
                      .map(
                        (c) =>
                          `<option value="${esc(c.id)}" ${c.id === appState.activeCrewId ? 'selected' : ''}>Branch from Crew: ${esc(c.name)}</option>`,
                      )
                      .join('')
              }
            </select>
            <input id="sq-name-input" class="field-input" placeholder="SideQuest name (e.g. Reunion Planning — SideQuest)" required minlength="2" />
            <input id="sq-purpose-input" class="field-input" placeholder="Purpose / private circle vibe..." />
            <input id="sq-invite-input" class="field-input font-mono" placeholder="Invite Crew members by @username (comma-separated)" />
            <button id="create-sidequest-submit" type="submit" class="btn btn-violet" style="align-self:flex-start;">Launch SideQuest</button>
          </form>

          <h3 class="font-display" style="font-size:0.95rem; margin-bottom:0.4rem;">Your Authorized SideQuests (${appState.mySideQuests.length})</h3>
          <div id="my-sidequests-list" style="display:flex; flex-direction:column; gap:0.45rem; margin-bottom:0.75rem;">
            ${
              appState.mySideQuests.length === 0
                ? `<p style="font-size:0.78rem; color:var(--text-secondary);">No authorized SideQuests yet. Uninvited SideQuests remain 100% invisible.</p>`
                : appState.mySideQuests
                    .map(
                      (sq) => `
                  <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; gap:0.45rem; border-color:${sq.id === appState.activeSideQuestId ? 'var(--accent-lime)' : 'var(--border-zine)'};" data-testid="sidequest-row">
                    <div>
                      <strong style="font-size:0.84rem;">🔒 ${esc(sq.name)}</strong>
                      <div style="font-size:0.73rem; color:var(--text-secondary);">Parent Crew: ${esc(sq.parentCrewName)} · Role: <code>${esc(sq.myRole)}</code> · Depth L${Number(sq.nesting_depth || 1)}</div>
                    </div>
                    <div>
                      ${
                        sq.myStatus === 'invited'
                          ? `<button type="button" class="btn btn-primary accept-sq-invite-btn" style="padding:0.2rem 0.5rem; min-height:26px; font-size:0.74rem;" data-action="respond-sq-invite" data-sq-id="${esc(sq.id)}" data-decision="accept">Accept Invite</button>`
                          : `<button type="button" class="btn btn-secondary select-sq-btn" style="padding:0.2rem 0.5rem; min-height:26px; font-size:0.74rem;" data-action="select-sidequest" data-sq-id="${esc(sq.id)}">Open SideQuest</button>`
                      }
                    </div>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>

          ${
            sqd
              ? `
            <div class="zine-card-elevated" data-testid="active-sidequest-panel" style="border-color:var(--accent-violet);">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.45rem;">
                <strong style="font-size:0.92rem;">🔒 ${esc(sqd.name)}</strong>
                <span class="badge badge-violet">Quest Lead Controlled · Parent Lead Excluded</span>
              </div>
              <form id="sq-post-form" data-sq-id="${esc(sqd.id)}" style="display:flex; gap:0.35rem; margin-bottom:0.55rem;">
                <input id="sq-post-body" class="field-input" placeholder="Post privately inside ${esc(sqd.name)}..." style="font-size:0.78rem; padding:0.3rem 0.5rem;" required />
                <button id="sq-post-submit" type="submit" class="btn btn-primary" style="padding:0.3rem 0.6rem; min-height:28px; font-size:0.76rem;">Post</button>
              </form>
              <div id="sq-posts-list" style="display:flex; flex-direction:column; gap:0.4rem;">
                ${(sqd.posts || [])
                  .map(
                    (p) => `
                  <div style="padding:0.45rem; border-radius:6px; background:var(--bg-surface); border:1px solid var(--border-zine);" data-testid="sq-post-card" data-post-id="${esc(p.id)}">
                    <div style="display:flex; justify-content:space-between; font-size:0.74rem;">
                      <strong>@${esc(p.opUsername)} (OP)</strong>
                      <span class="badge">${esc(p.contextBadge)}</span>
                    </div>
                    <p style="font-size:0.82rem; margin:0.25rem 0;">${esc(p.body)}</p>
                    <button type="button" class="btn btn-secondary sq-share-btn" style="padding:0.15rem 0.45rem; min-height:22px; font-size:0.71rem;" data-action="open-share-modal" data-post-id="${esc(p.id)}">🔄 Request OP Share to Parent Crew / Loop</button>
                  </div>
                `,
                  )
                  .join('')}
              </div>
            </div>
          `
              : ''
          }
        </section>

        <!-- OP-Controlled Sharing Permission Center ("Your Post. Your Call.") -->
        <section class="zine-card" aria-label="OP-Controlled Sharing Dashboard" data-testid="op-sharing-dashboard">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
            <h2 class="font-display" style="font-size:1.2rem;">OP Permission Center · Your Post, Your Call</h2>
            <span class="badge badge-lime">Destination-Scoped Grants</span>
          </div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.75rem;">
            Cross-boundary sharing requests remain 100% locked until you (the <strong>Original Poster</strong>) approve. Approving creates a traceable reference for that destination only, and revoking immediately blocks access.
          </p>

          <h3 class="font-display" style="font-size:0.95rem; margin-bottom:0.4rem;">Incoming OP Permission Requests (${(sh.incomingRequests || []).length})</h3>
          <div id="op-incoming-requests" style="display:flex; flex-direction:column; gap:0.45rem; margin-bottom:0.85rem;">
            ${
              (sh.incomingRequests || []).length === 0
                ? `<p style="font-size:0.78rem; color:var(--text-secondary);">No incoming sharing requests for your posts.</p>`
                : (sh.incomingRequests || [])
                    .map(
                      (r) => `
                  <div class="zine-card-elevated" data-testid="op-incoming-request-row" data-request-id="${esc(r.id)}">
                    <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.78rem;">
                      <strong>@${esc(r.requesterUsername)} requested to share to <code>${esc(r.destination_type)}</code></strong>
                      <span class="badge ${r.status === 'pending' ? 'badge-coral' : r.status === 'approved' ? 'badge-lime' : ''}" data-testid="share-req-status">${esc(r.status)}</span>
                    </div>
                    <p style="font-size:0.78rem; color:var(--text-secondary); margin:0.25rem 0;">Post: "${esc(String(r.postPreview || '').slice(0, 80))}"</p>
                    ${
                      r.status === 'pending'
                        ? `
                      <div style="display:flex; gap:0.35rem; margin-top:0.35rem;">
                        <button type="button" class="btn btn-primary op-approve-share-btn" style="padding:0.2rem 0.55rem; min-height:26px; font-size:0.74rem;" data-action="respond-share-req" data-req-id="${esc(r.id)}" data-decision="approve">Approve Share (Grant Access)</button>
                        <button type="button" class="btn btn-danger op-decline-share-btn" style="padding:0.2rem 0.55rem; min-height:26px; font-size:0.74rem;" data-action="respond-share-req" data-req-id="${esc(r.id)}" data-decision="decline">Decline</button>
                      </div>
                    `
                        : ''
                    }
                  </div>
                `,
                    )
                    .join('')
            }
          </div>

          <h3 class="font-display" style="font-size:0.95rem; margin-bottom:0.4rem;">Active OP Sharing Grants (${(sh.activeGrants || []).length})</h3>
          <div id="op-active-grants" style="display:flex; flex-direction:column; gap:0.45rem;">
            ${
              (sh.activeGrants || []).length === 0
                ? `<p style="font-size:0.78rem; color:var(--text-secondary);">No active cross-boundary sharing grants.</p>`
                : (sh.activeGrants || [])
                    .map(
                      (g) => `
                  <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; gap:0.45rem;" data-testid="op-active-grant-row" data-grant-id="${esc(g.id)}">
                    <div style="font-size:0.78rem;">
                      <strong>Shared by @${esc(g.sharedByUsername)} → <code>${esc(g.destination_type)}</code></strong>
                      <div style="color:var(--text-secondary);">"${esc(String(g.postPreview || '').slice(0, 60))}"</div>
                    </div>
                    <button type="button" class="btn btn-danger op-revoke-grant-btn" style="padding:0.2rem 0.55rem; min-height:26px; font-size:0.73rem;" data-action="revoke-share-grant" data-grant-id="${esc(g.id)}">Revoke Access</button>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderSparksTab() {
  const spd = appState.activeSparkDetails;

  return `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:1rem;" data-testid="sparks-vibecheck-workspace">
      <!-- Left Column: Sparks (Turn Content Into Connection) -->
      <section class="zine-card" aria-label="Sparks" data-testid="sparks-section">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
          <h1 class="font-display" style="font-size:1.25rem;">⚡ Sparks · Turn Content Into Connection</h1>
          <span class="badge badge-lime">Scoped Guest Access</span>
        </div>
        <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.75rem;">
          Transform any post or idea into an interactive hangout, poll, or discussion. Approved external guests gain access <strong>only</strong> to the Spark — never to the originating private Crew or SideQuest.
        </p>

        <form id="create-spark-form" style="display:flex; flex-direction:column; gap:0.45rem; margin-bottom:0.85rem; padding:0.75rem; border-radius:8px; border:1px solid var(--border-zine);">
          <strong style="font-size:0.85rem;">Launch a New Spark</strong>
          <input id="spark-title-input" class="field-input" placeholder="Spark title (e.g. Saturday Analog Photowalk &amp; Coffee)" required minlength="2" />
          <input id="spark-prompt-input" class="field-input" placeholder="Discussion prompt or plan details..." />
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
            <select id="spark-activity-select" class="field-select" style="flex:1; font-size:0.78rem;">
              <option value="hangout">Hangout</option>
              <option value="poll">Quick Poll</option>
              <option value="discussion">Group Discussion</option>
              <option value="activity">Shared Activity</option>
              <option value="plan">Event Plan</option>
            </select>
            <select id="spark-vis-select" class="field-select" style="flex:1; font-size:0.78rem;">
              <option value="request_to_join">Request to Join (OP + Host Approval)</option>
              <option value="private">Private (Invited Only)</option>
              <option value="public">Public Spark</option>
            </select>
          </div>
          <input id="spark-polls-input" class="field-input" placeholder="Optional poll options (comma-separated, e.g. Saturday 2PM, Sunday 4PM)" />
          <button id="create-spark-submit" type="submit" class="btn btn-primary" style="align-self:flex-start;">⚡ Create Spark</button>
        </form>

        <h2 class="font-display" style="font-size:0.98rem; margin-bottom:0.45rem;">Active &amp; Discoverable Sparks (${appState.sparks.length})</h2>
        <div id="sparks-list" style="display:flex; flex-direction:column; gap:0.45rem; margin-bottom:0.85rem;">
          ${
            appState.sparks.length === 0
              ? `<p style="font-size:0.78rem; color:var(--text-secondary);">No Sparks yet — create one above or click "⚡ Spark This" on any Loop or Crew post!</p>`
              : appState.sparks
                  .map(
                    (s) => `
                <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; gap:0.45rem;" data-testid="spark-row">
                  <div>
                    <strong style="font-size:0.85rem;">⚡ ${esc(s.title)}</strong>
                    <div style="font-size:0.74rem; color:var(--text-secondary);">by @${esc(s.creatorUsername)} · <span class="badge">${esc(s.activityType)}</span> · <span class="badge">${esc(s.visibility)}</span></div>
                  </div>
                  ${
                    s.hasFullAccess
                      ? `<button type="button" class="btn btn-secondary select-spark-btn" style="padding:0.2rem 0.55rem; min-height:26px; font-size:0.74rem;" data-action="select-spark" data-spark-id="${esc(s.id)}">Open Spark</button>`
                      : `<button type="button" class="btn btn-primary join-spark-btn" style="padding:0.2rem 0.55rem; min-height:26px; font-size:0.74rem;" data-action="join-spark" data-spark-id="${esc(s.id)}">Request to Join</button>`
                  }
                </div>
              `,
                  )
                  .join('')
          }
        </div>

        ${
          spd
            ? `
          <div class="zine-card-elevated" data-testid="active-spark-panel" style="border-color:var(--accent-lime);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.4rem;">
              <strong style="font-size:0.95rem;">⚡ ${esc(spd.title)}</strong>
              <span class="badge badge-violet">Isolated Spark Context</span>
            </div>
            <p style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.5rem;">${esc(spd.prompt)}</p>
            <div style="display:flex; flex-direction:column; gap:0.35rem; max-height:180px; overflow-y:auto; margin-bottom:0.5rem;" data-testid="spark-messages-list">
              ${(spd.messages || [])
                .map(
                  (m) => `
                <div style="font-size:0.78rem; padding:0.3rem 0.5rem; border-radius:6px; background:var(--bg-surface);">
                  <strong>@${esc(m.username)}:</strong> ${esc(m.body)}
                  ${m.vote_option ? `<span class="badge badge-lime">Voted: ${esc(m.vote_option)}</span>` : ''}
                </div>
              `,
                )
                .join('')}
            </div>
            <form id="spark-message-form" data-spark-id="${esc(spd.id)}" style="display:flex; gap:0.35rem; flex-wrap:wrap;">
              <input id="spark-msg-input" class="field-input" placeholder="Join the Spark conversation..." style="flex:1; font-size:0.78rem; padding:0.3rem 0.5rem;" required />
              ${
                (spd.pollOptions || []).length > 0
                  ? `
                <select id="spark-vote-select" class="field-select" style="width:auto; font-size:0.76rem; padding:0.25rem 0.45rem;">
                  <option value="">Vote option...</option>
                  ${(spd.pollOptions || []).map((opt) => `<option value="${esc(opt)}">${esc(opt)}</option>`).join('')}
                </select>
              `
                  : ''
              }
              <button id="spark-msg-submit" type="submit" class="btn btn-primary" style="padding:0.3rem 0.6rem; min-height:28px; font-size:0.76rem;">Send</button>
            </form>
          </div>
        `
            : ''
        }
      </section>

      <!-- Right Column: Vibe Check (Contextual Gen Z Language & Slang Assistant) -->
      <section class="zine-card" aria-label="Vibe Check Slang Assistant" data-testid="vibe-check-section">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
          <h2 class="font-display" style="font-size:1.25rem;">✨ Vibe Check · Gen Z Language Assistant</h2>
          <span class="badge badge-violet">100% Local &amp; Private</span>
        </div>
        <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.75rem;">
          Friendly, respectful cultural &amp; slang explanations for users of every generation. Processed locally without sending private messages to third-party services.
        </p>

        <!-- Contextual Phrase Detector -->
        <form id="vibe-check-detect-form" style="display:flex; flex-direction:column; gap:0.4rem; margin-bottom:0.85rem; padding:0.65rem; border-radius:8px; border:1px dashed var(--border-zine);">
          <label class="field-label" for="vibe-check-detect-input">Contextual Message Decoder</label>
          <div style="display:flex; gap:0.4rem;">
            <input id="vibe-check-detect-input" class="field-input" value="${esc(appState.vibeCheckSampleText)}" placeholder="Paste any message (e.g. No cap that synth patch ate, bet!)" />
            <button id="vibe-check-detect-submit" type="submit" class="btn btn-violet">Decode Vibe</button>
          </div>
          ${
            appState.vibeCheckDetected.length > 0
              ? `
            <div id="vibe-check-detect-results" data-testid="vibe-check-detect-results" style="display:flex; flex-direction:column; gap:0.35rem; margin-top:0.35rem;">
              ${appState.vibeCheckDetected
                .map(
                  (d) => `
                <div class="zine-card-elevated" style="font-size:0.78rem;">
                  <strong style="color:var(--accent-violet);">${esc(d.term)}:</strong> ${esc(d.primaryMeaning)}
                  <div style="font-size:0.73rem; color:var(--text-secondary); margin-top:0.15rem;">Context nuance: ${esc(d.alternateContext)}</div>
                </div>
              `,
                )
                .join('')}
            </div>
          `
              : ''
          }
        </form>

        <!-- Dictionary Search -->
        <form id="vibe-check-search-form" style="display:flex; gap:0.4rem; margin-bottom:0.65rem;">
          <input id="vibe-check-search-input" class="field-input" value="${esc(appState.vibeCheckQuery)}" placeholder="Search 14+ expressions (No Cap, Rizz, Bet, Ate, IYKYK...)" />
          <button id="vibe-check-search-btn" type="submit" class="btn btn-secondary">Search</button>
        </form>

        <div id="vibe-check-terms-list" style="display:flex; flex-direction:column; gap:0.45rem; max-height:330px; overflow-y:auto; margin-bottom:0.85rem;">
          ${appState.vibeCheckTerms
            .map(
              (t) => `
            <div class="zine-card-elevated" data-testid="vibe-check-term-card" data-term-slug="${esc(t.slug)}">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <strong style="font-size:0.88rem;">${esc(t.term)}</strong>
                  <span class="badge">${esc(t.category)}</span>
                </div>
                <button type="button" class="btn ${t.isBookmarked ? 'btn-primary' : 'btn-ghost'} bookmark-vibe-btn" style="padding:0.15rem 0.45rem; min-height:24px; font-size:0.72rem;" data-action="bookmark-vibe-term" data-term-slug="${esc(t.slug)}">${t.isBookmarked ? '★ Saved' : '☆ Bookmark'}</button>
              </div>
              <div style="font-size:0.8rem; margin-top:0.25rem;"><strong>Meaning:</strong> ${esc(t.primaryMeaning)}</div>
              <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:0.15rem;"><strong>Nuance:</strong> ${esc(t.alternateContext)}</div>
              <div class="font-mono" style="font-size:0.73rem; color:var(--text-secondary); margin-top:0.2rem;">"${esc(t.exampleUsage)}"</div>
            </div>
          `,
            )
            .join('')}
        </div>

        <details style="font-size:0.8rem;">
          <summary style="cursor:pointer; font-weight:700;">+ Suggest a New Slang Term or Definition</summary>
          <form id="vibe-check-suggest-form" style="display:flex; flex-direction:column; gap:0.4rem; margin-top:0.5rem;">
            <input id="vc-suggest-term" class="field-input" placeholder="Expression (e.g. Aura Points)" required />
            <input id="vc-suggest-meaning" class="field-input" placeholder="Meaning &amp; cultural context..." required />
            <button id="vc-suggest-submit" type="submit" class="btn btn-secondary" style="align-self:flex-start;">Submit Suggestion</button>
          </form>
        </details>
      </section>
    </div>
  `;
}

function renderProfileTab() {
  const p = appState.me.profile || {};
  const pv = appState.me.profileVibes || {};
  const fp = pv.fieldPrivacy || {
    bio: 'friends',
    interests: 'public',
    music: 'friends',
    crews: 'friends',
  };
  const pubCrews = pv.publicCrews || [];

  return `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(310px, 1fr)); gap:1rem;">
      <section class="zine-card" data-testid="profile-vibes-card">
        <div style="height:68px; border-radius:8px; background:linear-gradient(120deg, ${esc(p.accentColor || '#D4FC53')}, #7856FF); margin-bottom:0.85rem;"></div>
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem; flex-wrap:wrap;">
          <div>
            <h1 class="font-display" style="font-size:1.35rem;">${esc(pv.profileEmoji || '⚡')} ${esc(p.displayName)}</h1>
            <div class="font-mono" style="font-size:0.8rem; color:var(--text-secondary);">@${esc(p.username)} · <span class="badge badge-lime" data-testid="profile-vibe-badge">${esc(p.vibePreset)}</span></div>
          </div>
          <div style="display:flex; gap:0.4rem;">
            <button id="open-frencode-btn" type="button" class="btn btn-primary" data-action="open-frencode">FrenCode QR</button>
            <button type="button" class="btn btn-secondary" data-action="switch-tab" data-tab="settings">Settings</button>
          </div>
        </div>
        <p style="font-size:0.86rem; margin-top:0.65rem;">${esc(p.bio || 'No bio set yet.')}</p>

        <!-- Phase 2 Profile Vibes Identity Highlights -->
        <div class="zine-card-elevated" style="margin-top:0.75rem; font-size:0.79rem; display:flex; flex-direction:column; gap:0.3rem;" data-testid="profile-vibes-highlights">
          <div><strong>🎵 Favorite Music:</strong> <span data-testid="pv-music-val">${esc(pv.favoriteMusic || 'Not set')}</span> <span class="badge">${esc(fp.music)}</span></div>
          <div><strong>🎨 Hobbies &amp; Activities:</strong> <span data-testid="pv-hobbies-val">${esc(pv.hobbies || 'Not set')}</span></div>
          <div><strong>🎮 Favorite Games:</strong> <span data-testid="pv-games-val">${esc(pv.favoriteGames || 'Not set')}</span></div>
          <div>
            <strong>🌐 Publicly Visible Crews:</strong>
            ${
              pubCrews.length === 0
                ? `<span style="color:var(--text-secondary);">None (Private Crews &amp; SideQuests are never exposed)</span>`
                : pubCrews
                    .map((c) => `<span class="badge badge-violet">${esc(c.name)}</span>`)
                    .join(' ')
            }
          </div>
        </div>

        <form id="profile-edit-form" style="margin-top:1rem; padding-top:1rem; border-top:var(--border-w) solid var(--border-zine); display:flex; flex-direction:column; gap:0.65rem;">
          <h2 style="font-size:1rem;">Edit Profile Vibes &amp; Field-Level Privacy</h2>
          <div style="display:grid; grid-template-columns:1fr 90px; gap:0.5rem;">
            <div>
              <label class="field-label" for="prof-display">Display name</label>
              <input id="prof-display" name="displayName" class="field-input" value="${esc(p.displayName)}" required />
            </div>
            <div>
              <label class="field-label" for="prof-emoji">Vibe Emoji</label>
              <input id="prof-emoji" name="profileEmoji" class="field-input" value="${esc(pv.profileEmoji || '⚡')}" maxlength="8" />
            </div>
          </div>
          <div>
            <label class="field-label" for="prof-bio">Biography</label>
            <input id="prof-bio" name="bio" class="field-input" maxlength="160" value="${esc(p.bio)}" />
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
            <div>
              <label class="field-label" for="prof-vibe">Temporary Vibe Status</label>
              <select id="prof-vibe" name="vibePreset" class="field-select">
                ${VIBE_OPTIONS.map((v) => `<option value="${esc(v)}" ${p.vibePreset === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="field-label" for="prof-accent">Accent Hex</label>
              <input id="prof-accent" name="accentColor" class="field-input font-mono" value="${esc(p.accentColor || '#D4FC53')}" />
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
            <div>
              <label class="field-label" for="prof-music">Favorite Music / Licensed Track</label>
              <input id="prof-music" name="favoriteMusic" class="field-input" value="${esc(pv.favoriteMusic || '')}" placeholder="Boards of Canada, Fred again.." />
            </div>
            <div>
              <label class="field-label" for="prof-hobbies">Hobbies &amp; Activities</label>
              <input id="prof-hobbies" name="hobbies" class="field-input" value="${esc(pv.hobbies || '')}" placeholder="35mm Film, Rooftop Synths" />
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
            <div>
              <label class="field-label" for="prof-games">Favorite Games</label>
              <input id="prof-games" name="favoriteGames" class="field-input" value="${esc(pv.favoriteGames || '')}" placeholder="Outer Wilds, Valorant" />
            </div>
            <div>
              <label class="field-label" for="priv-field-music">Music &amp; Hobbies Privacy</label>
              <select id="priv-field-music" name="musicPrivacy" class="field-select">
                ${['public', 'friends', 'selected_crews', 'only_me'].map((lv) => `<option value="${lv}" ${fp.music === lv ? 'selected' : ''}>${lv}</option>`).join('')}
              </select>
            </div>
          </div>
          <button id="profile-save-btn" type="submit" class="btn btn-primary" style="align-self:flex-start;">Save Profile</button>
        </form>
      </section>

      <section class="zine-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.65rem;">
          <h2 class="font-display" style="font-size:1.15rem;">Memz — Private Memories Vault</h2>
          <span class="badge">Private · Encrypted at Rest</span>
        </div>
        <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.65rem;">
          Strictly private to you. Other people's disappearing Drops can never be saved here.
        </p>
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(130px, 1fr)); gap:0.6rem;">
          ${
            appState.memz.length === 0
              ? `<p style="font-size:0.82rem; color:var(--text-secondary); grid-column:1 / -1;">No saved Memz yet — save a capture from FrenCam!</p>`
              : appState.memz
                  .map(
                    (m) => `
                <div class="zine-card-elevated" style="padding:0.5rem;">
                  <img src="${esc(m.mediaUrl)}" alt="${esc(m.caption || 'Memory')}" style="width:100%; height:90px; object-fit:cover; border-radius:6px;" />
                  <div style="font-size:0.75rem; font-weight:700; margin-top:0.35rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(m.caption || 'Saved Capture')}</div>
                </div>
              `,
                  )
                  .join('')
          }
        </div>
      </section>
    </div>
  `;
}

function renderSettingsTab() {
  const priv = appState.me.privacySettings || {};
  const notif = appState.me.notificationPreferences || {};
  const totp = appState.me.totp || { enabled: false, backupCodesCount: 0 };
  const sessions = appState.me.sessions || [];
  const draft = appState.totpEnrollmentDraft;

  return `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(310px, 1fr)); gap:1rem;">
      <section class="zine-card">
        <h1 class="font-display" style="font-size:1.25rem; margin-bottom:0.75rem;">Privacy &amp; Safety Settings</h1>
        <form id="privacy-settings-form" style="display:flex; flex-direction:column; gap:0.7rem; font-size:0.85rem;">
          <div>
            <label class="field-label" for="priv-profile-vis">Profile Visibility</label>
            <select id="priv-profile-vis" name="profileVisibility" class="field-select">
              <option value="friends" ${priv.profileVisibility === 'friends' ? 'selected' : ''}>Friends Only (Default)</option>
              <option value="public" ${priv.profileVisibility === 'public' ? 'selected' : ''}>Public</option>
              <option value="only_me" ${priv.profileVisibility === 'only_me' ? 'selected' : ''}>Only Me</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="priv-req-perm">Who Can Send Friend Requests</label>
            <select id="priv-req-perm" name="whoCanRequest" class="field-select">
              <option value="everyone" ${priv.whoCanRequest === 'everyone' ? 'selected' : ''}>Everyone (via @username)</option>
              <option value="frencode_only" ${priv.whoCanRequest === 'frencode_only' ? 'selected' : ''}>FrenCode / FrenLink Only</option>
              <option value="no_one" ${priv.whoCanRequest === 'no_one' ? 'selected' : ''}>No One</option>
            </select>
          </div>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>Share Online Status</span>
            <input id="priv-online-chk" name="showOnlineStatus" type="checkbox" ${priv.showOnlineStatus ? 'checked' : ''} />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>Send Read Receipts</span>
            <input id="priv-receipts-chk" name="sendReadReceipts" type="checkbox" ${priv.sendReadReceipts ? 'checked' : ''} />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>Send Typing Indicators</span>
            <input id="priv-typing-chk" name="sendTypingIndicators" type="checkbox" ${priv.sendTypingIndicators ? 'checked' : ''} />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>Hide Push Notification Message Previews</span>
            <input id="priv-pushpreview-chk" name="hideNotificationPreviews" type="checkbox" ${priv.hideNotificationPreviews ? 'checked' : ''} />
          </label>
          <button id="save-privacy-btn" type="submit" class="btn btn-primary" style="align-self:flex-start;">Save Privacy Preferences</button>
        </form>

        <hr style="border:none; border-top:var(--border-w) solid var(--border-zine); margin:1rem 0;" />
        <h2 class="font-display" style="font-size:1.1rem; margin-bottom:0.5rem;">Notification Categories</h2>
        <form id="notification-settings-form" style="display:flex; flex-direction:column; gap:0.55rem; font-size:0.84rem;">
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>Enable Web Push Notifications</span>
            <input id="notif-push-chk" name="pushEnabled" type="checkbox" ${notif.pushEnabled ? 'checked' : ''} />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>Direct Messages &amp; Frenzy Groups</span>
            <input id="notif-msg-chk" name="messagesEnabled" type="checkbox" ${notif.messagesEnabled ? 'checked' : ''} />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>Incoming Fren Requests</span>
            <input id="notif-freq-chk" name="friendRequestsEnabled" type="checkbox" ${notif.friendRequestsEnabled ? 'checked' : ''} />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>24h Moments &amp; Reactions</span>
            <input id="notif-mom-chk" name="momentsEnabled" type="checkbox" ${notif.momentsEnabled ? 'checked' : ''} />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>Instant Drops</span>
            <input id="notif-drop-chk" name="dropsEnabled" type="checkbox" ${notif.dropsEnabled ? 'checked' : ''} />
          </label>
          <button id="save-notif-settings-btn" type="submit" class="btn btn-secondary" style="align-self:flex-start;">Save Notification Categories</button>
        </form>
      </section>

      <section class="zine-card" style="display:flex; flex-direction:column; justify-content:space-between; gap:1rem;">
        <div>
          <h2 class="font-display" style="font-size:1.15rem; margin-bottom:0.65rem;">Security, 2FA &amp; Active Devices</h2>

          <!-- TOTP Two-Factor Authentication Card -->
          <div class="zine-card-elevated" style="margin-bottom:0.85rem;" data-testid="totp-settings-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
              <strong style="font-size:0.9rem;">Two-Factor Authentication (TOTP 2FA)</strong>
              <span class="badge ${totp.enabled ? 'badge-lime' : ''}" data-testid="totp-status-badge">${totp.enabled ? '2FA Enabled ✓' : 'Disabled'}</span>
            </div>
            <p style="font-size:0.78rem; color:var(--text-secondary); margin:0.3rem 0 0.6rem;">
              RFC 6238 authenticator app protection (30s HMAC-SHA1 codes + recovery backup codes).
            </p>
            ${
              totp.enabled
                ? `<button id="disable-totp-btn" type="button" class="btn btn-ghost" style="padding:0.3rem 0.65rem; min-height:30px; font-size:0.76rem;" data-action="disable-totp">Disable 2FA</button>`
                : draft
                  ? `
                <div style="font-size:0.78rem; display:flex; flex-direction:column; gap:0.45rem;">
                  <div>Base32 Secret: <code class="font-mono" data-testid="totp-secret-code">${esc(draft.secretBase32)}</code></div>
                  <div>Dev Authenticator Code: <code class="font-mono badge badge-lime" data-testid="totp-preview-code">${esc(draft.currentCodePreview)}</code></div>
                  <div style="display:flex; gap:0.4rem;">
                    <input id="totp-code-input" class="field-input font-mono" value="${esc(draft.currentCodePreview)}" placeholder="6-digit code" maxlength="6" style="width:140px; padding:0.3rem 0.5rem;" />
                    <button id="confirm-totp-btn" type="button" class="btn btn-primary" style="padding:0.3rem 0.65rem; min-height:32px;" data-action="confirm-totp-enroll">Verify &amp; Activate 2FA</button>
                  </div>
                </div>
              `
                  : `<button id="start-totp-enroll-btn" type="button" class="btn btn-violet" style="padding:0.35rem 0.7rem; min-height:32px; font-size:0.78rem;" data-action="start-totp-enroll">Set Up 2FA (TOTP)</button>`
            }
          </div>

          <!-- Active Device Sessions Card -->
          <div class="zine-card-elevated" style="margin-bottom:0.85rem;" data-testid="active-sessions-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.45rem;">
              <strong style="font-size:0.9rem;">Active Sessions (${sessions.length})</strong>
              <button id="revoke-other-sessions-btn" type="button" class="btn btn-ghost" style="padding:0.2rem 0.5rem; min-height:26px; font-size:0.74rem;" data-action="revoke-session" data-session-id="others">Revoke Other Devices</button>
            </div>
            <div style="display:flex; flex-direction:column; gap:0.35rem;">
              ${sessions
                .map(
                  (s) => `
                <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.78rem; padding:0.25rem 0; border-bottom:1px solid var(--border-zine);" data-testid="session-row">
                  <div>
                    <strong>${esc(s.deviceLabel)}</strong>
                    ${s.isCurrent ? `<span class="badge badge-lime">Current</span>` : ''}
                  </div>
                  ${
                    !s.isCurrent
                      ? `<button type="button" class="btn btn-danger revoke-session-btn" style="padding:0.15rem 0.45rem; min-height:24px; font-size:0.72rem;" data-action="revoke-session" data-session-id="${esc(s.id)}">Revoke</button>`
                      : ''
                  }
                </div>
              `,
                )
                .join('')}
            </div>
          </div>

          <div style="margin-bottom:0.85rem;">
            <span class="field-label">Global Appearance Mode</span>
            ${appearanceWidgetHtml('settings-tw')}
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.5rem;">
            <a href="/api/me/export" download="frens-account-export.json" class="btn btn-secondary">Download Account Data</a>
            <button id="logout-btn" type="button" class="btn btn-secondary" data-action="logout">Log Out</button>
          </div>
        </div>

        <div class="zine-card-elevated" style="border-color:var(--accent-coral);">
          <h3 style="font-size:0.95rem;">Danger Zone — Delete Account</h3>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin:0.3rem 0 0.65rem;">
            Permanently deletes your profile, credentials, friendships, Moments, and private Memz storage.
          </p>
          <button id="delete-account-btn" type="button" class="btn btn-danger" data-action="delete-account">Delete My Account Permanently</button>
        </div>
      </section>
    </div>
  `;
}

function renderNotificationsTab() {
  const list = appState.me.notifications || [];
  return `
    <section class="zine-card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
        <h1 class="font-display" style="font-size:1.25rem;">Notifications</h1>
        <button type="button" class="btn btn-secondary" data-action="mark-notifs-read">Mark All Read</button>
      </div>
      ${
        list.length === 0
          ? `<p style="font-size:0.84rem; color:var(--text-secondary);">You are all caught up.</p>`
          : list
              .map(
                (n) => `
            <div class="zine-card-elevated" style="margin-bottom:0.45rem; display:flex; justify-content:space-between; align-items:center;">
              <div>
                <strong style="font-size:0.85rem;">${esc(n.safe_title)}</strong>
                <div style="font-size:0.78rem; color:var(--text-secondary);">@${esc(n.actorUsername || 'system')} ${esc(n.safe_preview)}</div>
              </div>
              ${!n.read_at ? `<span class="badge badge-lime">New</span>` : ''}
            </div>
          `,
              )
              .join('')
      }
    </section>
  `;
}

function renderAdminPortal() {
  if (!appState.adminData) {
    return `
      <section class="zine-card" data-testid="admin-denied">
        <h1 class="font-display" style="font-size:1.3rem;">Restricted Administration Portal</h1>
        <p style="color:var(--text-secondary); font-size:0.85rem; margin-top:0.4rem;">
          403 Forbidden — Your account does not hold an active administrative or moderation role.
        </p>
      </section>
    `;
  }
  const { actorRole, metrics, cases, auditLogs } = appState.adminData;
  return `
    <div style="display:flex; flex-direction:column; gap:1rem;" data-testid="admin-dashboard">
      <section class="zine-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.85rem;">
          <h1 class="font-display" style="font-size:1.3rem;">Frens Administration &amp; Moderation</h1>
          <span class="badge badge-violet">Role: ${esc(actorRole)} · Append-Only Audit Active</span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:0.65rem;">
          <div class="zine-card-elevated"><small style="color:var(--text-secondary);">Total Users</small><div class="font-display" style="font-size:1.35rem; font-weight:700;">${metrics.totalUsers}</div></div>
          <div class="zine-card-elevated"><small style="color:var(--text-secondary);">Pending Cases</small><div class="font-display" style="font-size:1.35rem; font-weight:700;">${metrics.pendingCases}</div></div>
          <div class="zine-card-elevated"><small style="color:var(--text-secondary);">Suspended</small><div class="font-display" style="font-size:1.35rem; font-weight:700;">${metrics.suspendedUsers}</div></div>
          <div class="zine-card-elevated"><small style="color:var(--text-secondary);">Private Chats Exposed</small><div class="font-display" style="font-size:1.35rem; font-weight:700;">0</div></div>
        </div>
      </section>

      <section class="zine-card">
        <h2 class="font-display" style="font-size:1.1rem; margin-bottom:0.65rem;">Moderation Queue (${cases.length})</h2>
        ${
          cases.length === 0
            ? `<p style="font-size:0.83rem; color:var(--text-secondary);">No moderation cases in queue.</p>`
            : cases
                .map(
                  (c) => `
              <div class="zine-card-elevated" style="margin-bottom:0.55rem; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.65rem;" data-testid="mod-case-row">
                <div>
                  <strong>@${esc(c.subjectUsername || 'unknown')}</strong> · <span class="badge">${esc(c.category)}</span> · <span class="badge">${esc(c.status)}</span>
                  <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.2rem;">${esc(c.description)}</div>
                </div>
                ${
                  c.status === 'open'
                    ? `
                  <div style="display:flex; gap:0.4rem;">
                    <button type="button" class="btn btn-danger admin-suspend-btn" data-action="admin-mod-action" data-case-id="${esc(c.caseId)}" data-target-user="${esc(c.subjectUserId || '')}" data-mod-type="suspend">Suspend Account</button>
                    <button type="button" class="btn btn-secondary" data-action="admin-mod-action" data-case-id="${esc(c.caseId)}" data-target-user="${esc(c.subjectUserId || '')}" data-mod-type="dismiss">Dismiss</button>
                  </div>
                `
                    : `<span class="font-mono" style="font-size:0.76rem;">${esc(c.resolutionSummary || 'Resolved')}</span>`
                }
              </div>
            `,
                )
                .join('')
        }
      </section>

      <section class="zine-card">
        <h2 class="font-display" style="font-size:1.05rem; margin-bottom:0.5rem;">Immutable Admin Audit Logs (${auditLogs.length})</h2>
        ${auditLogs
          .map(
            (l) => `
          <div class="font-mono" style="font-size:0.76rem; padding:0.35rem 0; border-bottom:1px solid var(--border-zine);" data-testid="audit-log-row">
            [${esc(l.created_at)}] ${esc(l.actor_role)} → ${esc(l.action)} (${esc(l.reason)})
          </div>
        `,
          )
          .join('')}
      </section>
    </div>
  `;
}

function renderAuthenticatedApp() {
  const p = appState.me.profile || {};
  const unreadNotifs = (appState.me.notifications || []).filter((n) => !n.read_at).length;
  const pendingIn = (appState.me.relationships?.incomingRequests || []).length;
  const pendingOpShares = (appState.opSharing?.incomingRequests || []).filter(
    (r) => r.status === 'pending',
  ).length;

  let mainContent = '';
  if (appState.activeTab === 'chats') mainContent = renderChatsTab();
  else if (appState.activeTab === 'frens') mainContent = renderFrensTab();
  else if (appState.activeTab === 'crews') mainContent = renderCrewsTab();
  else if (appState.activeTab === 'sparks') mainContent = renderSparksTab();
  else if (appState.activeTab === 'camera') mainContent = renderCameraTab();
  else if (appState.activeTab === 'moments' || appState.activeTab === 'discover')
    mainContent = renderMomentsTab();
  else if (appState.activeTab === 'profile') mainContent = renderProfileTab();
  else if (appState.activeTab === 'notifications') mainContent = renderNotificationsTab();
  else if (appState.activeTab === 'settings') mainContent = renderSettingsTab();
  else if (appState.activeTab === 'admin') mainContent = renderAdminPortal();

  const navDefs = [
    ['chats', 'Chats', ''],
    ['frens', 'Friends', pendingIn ? String(pendingIn) : ''],
    ['crews', 'Crews & SideQuests', pendingOpShares ? String(pendingOpShares) : ''],
    ['sparks', 'Sparks & Vibe Check', ''],
    ['moments', 'Moments', ''],
    ['discover', 'The Loop & Discover', ''],
    ['camera', 'Camera', ''],
    ['profile', 'Profile Vibes & Memz', ''],
    ['notifications', 'Notifications', unreadNotifs ? String(unreadNotifs) : ''],
    ['settings', 'Settings', ''],
  ];
  if (appState.me.adminRole) {
    navDefs.push(['admin', 'Admin Portal', '']);
  }

  return `
    <div class="app-shell">
      <!-- Desktop Responsive Sidebar -->
      <aside class="desktop-sidebar" aria-label="Desktop Navigation">
        <div>
          <div style="display:flex; align-items:center; gap:0.55rem; margin-bottom:1.25rem;">
            ${logoSvg(32, false)}
            <span class="font-display" style="font-size:1.35rem; font-weight:700;">frens<span style="color:var(--brand-dot);">.</span></span>
          </div>
          <nav style="display:flex; flex-direction:column; gap:0.35rem;">
            ${navDefs
              .map(
                ([key, label, badge]) => `
              <button type="button" id="desk-nav-${key}" data-action="switch-tab" data-tab="${key}"
                class="btn ${appState.activeTab === key ? 'btn-primary' : 'btn-ghost'}"
                style="justify-content:space-between; width:100%;">
                <span>${label}</span>
                ${badge ? `<span class="badge badge-violet">${badge}</span>` : ''}
              </button>
            `,
              )
              .join('')}
          </nav>
        </div>
        <div style="display:flex; flex-direction:column; gap:0.6rem; padding-top:0.85rem; border-top:var(--border-w) solid var(--border-zine);">
          ${appearanceWidgetHtml('desk-tw')}
          <div style="font-size:0.78rem;">
            <strong>@${esc(p.username)}</strong> · <span style="color:var(--text-secondary);">${esc(p.vibePreset)}</span>
          </div>
        </div>
      </aside>

      <!-- Mobile Top Bar -->
      <header class="mobile-topbar">
        <div style="display:flex; align-items:center; gap:0.45rem;">
          ${logoSvg(26, false)}
          <span class="font-display" style="font-weight:700; font-size:1.15rem;">frens<span style="color:var(--brand-dot);">.</span></span>
        </div>
        <div style="display:flex; gap:0.35rem; align-items:center;">
          <button type="button" class="btn btn-ghost" style="padding:0.25rem 0.5rem; min-height:32px;" data-action="switch-tab" data-tab="notifications" aria-label="Notifications">🔔${unreadNotifs ? ` ${unreadNotifs}` : ''}</button>
          <button type="button" class="btn btn-ghost" style="padding:0.25rem 0.5rem; min-height:32px;" data-action="switch-tab" data-tab="settings" aria-label="Settings">⚙️</button>
        </div>
      </header>

      <!-- Primary Workspace -->
      <main class="workspace-main">${mainContent}</main>

      <!-- Mobile 5-Tab Bottom Navigation Bar with Central Camera Button -->
      <nav class="mobile-bottom-nav" aria-label="Mobile Navigation">
        <button id="mob-nav-chats" type="button" class="mobile-nav-btn" data-action="switch-tab" data-tab="chats" aria-current="${appState.activeTab === 'chats' ? 'page' : 'false'}">
          <span>💬</span><span>Chats</span>
        </button>
        <button id="mob-nav-frens" type="button" class="mobile-nav-btn" data-action="switch-tab" data-tab="frens" aria-current="${appState.activeTab === 'frens' ? 'page' : 'false'}">
          <span>🤝</span><span>Frens${pendingIn ? ` (${pendingIn})` : ''}</span>
        </button>
        <button id="mob-nav-camera" type="button" class="mobile-cam-orb" data-action="switch-tab" data-tab="camera" aria-label="Camera">
          📷
        </button>
        <button id="mob-nav-discover" type="button" class="mobile-nav-btn" data-action="switch-tab" data-tab="moments" aria-current="${appState.activeTab === 'moments' ? 'page' : 'false'}">
          <span>✨</span><span>Discover</span>
        </button>
        <button id="mob-nav-profile" type="button" class="mobile-nav-btn" data-action="switch-tab" data-tab="profile" aria-current="${appState.activeTab === 'profile' ? 'page' : 'false'}">
          <span>👤</span><span>Profile</span>
        </button>
      </nav>
    </div>
  `;
}

/* ==========================================================================
   FRENCAM CANVAS RENDERER & CAPTURE HELPERS
   ========================================================================== */
function paintFrenCamCanvas() {
  const c = document.getElementById('frencam-stage-canvas');
  if (!(c instanceof HTMLCanvasElement)) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const w = c.width;
  const h = c.height;

  const drawOverlay = () => {
    ctx.font = '32px sans-serif';
    ctx.fillText(appState.camSticker, w - 58, 48);
    if (appState.camCaption) {
      ctx.fillStyle = 'rgba(20, 20, 20, 0.78)';
      ctx.fillRect(0, h - 48, w, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(appState.camCaption.slice(0, 48), 16, h - 18);
    }
  };

  if (appState.capturedDataUrl) {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, w, h);
      drawOverlay();
    };
    img.src = appState.capturedDataUrl;
    return;
  }

  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (appState.camFilter === 'golden') {
    grad.addColorStop(0, '#f97316');
    grad.addColorStop(1, '#27173a');
  } else if (appState.camFilter === 'mono') {
    grad.addColorStop(0, '#52525b');
    grad.addColorStop(1, '#141414');
  } else if (appState.camFilter === 'dusk') {
    grad.addColorStop(0, '#7856ff');
    grad.addColorStop(1, '#141414');
  } else {
    grad.addColorStop(0, '#1e3a5f');
    grad.addColorStop(0.6, '#ff704b');
    grad.addColorStop(1, '#141414');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(212, 252, 83, 0.25)';
  ctx.beginPath();
  ctx.arc(w * 0.75, h * 0.3, 46, 0, Math.PI * 2);
  ctx.fill();
  drawOverlay();
}

async function uploadCanvasAsset(bucket) {
  const c = document.getElementById('frencam-stage-canvas');
  if (!(c instanceof HTMLCanvasElement)) return null;
  const dataUrl = c.toDataURL('image/png');
  const b64 = dataUrl.split(',')[1] || '';
  const up = await apiFetch('/api/media-upload', {
    method: 'POST',
    body: { bucket, mimeType: 'image/png', base64Data: b64 },
  });
  return up.ok ? up.data.assetId : null;
}

function stopLiveCamera() {
  if (appState.camStream) {
    for (const track of appState.camStream.getTracks()) track.stop();
    appState.camStream = null;
  }
}

/* ==========================================================================
   MODALS (VIEW-ONCE DROP, FRENCODE QR, FRENZY GROUP, REPORT, LEGAL)
   ========================================================================== */
function openModalHtml(innerHtml) {
  const m = document.getElementById('modal-root');
  if (!m) return;
  m.innerHTML = `<div class="modal-overlay"><div class="zine-card" style="max-width:440px; width:100%;">${innerHtml}</div></div>`;
  m.hidden = false;
}

function closeModal() {
  const m = document.getElementById('modal-root');
  if (!m) return;
  m.innerHTML = '';
  m.hidden = true;
}

function showFrenCodeModal() {
  const p = appState.me?.profile || {};
  const code = String(p.frenCode || 'frn_invite');
  let rects = '';
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const finder = (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
      const bit = (code.charCodeAt((r * 11 + c) % code.length) + r * 5 + c * 11) % 3 === 0;
      if (finder || bit) {
        rects += `<rect x="${c * 10 + 10}" y="${r * 10 + 10}" width="8" height="8" rx="1.5" fill="#141414"/>`;
      }
    }
  }
  const link = `${window.location.origin}/u/${encodeURIComponent(p.username)}?i=${encodeURIComponent(code)}`;
  openModalHtml(`
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
      <h2 class="font-display" style="font-size:1.15rem;">Your FrenCode &amp; FrenLink</h2>
      <button type="button" class="btn btn-ghost" data-action="close-modal">Close</button>
    </div>
    <div style="background:#D4FC53; color:#141414; border-radius:8px; padding:1rem; text-align:center;">
      <svg width="140" height="140" viewBox="0 0 130 130" style="background:#ffffff; border-radius:8px; padding:6px;">${rects}</svg>
      <div class="font-display" style="font-weight:700; margin-top:0.5rem;">@${esc(p.username)}</div>
      <div class="font-mono" style="font-size:0.76rem;" data-testid="frencode-token">${esc(code)}</div>
    </div>
    <p style="font-size:0.78rem; color:var(--text-secondary); margin:0.65rem 0;">
      Shareable FrenLink: <code class="font-mono">${esc(link)}</code>
    </p>
    <div style="display:flex; gap:0.5rem;">
      <button id="rotate-frencode-btn" type="button" class="btn btn-violet" style="flex:1;" data-action="rotate-frencode">Rotate / Revoke Code</button>
      <button type="button" class="btn btn-primary" data-action="close-modal">Done</button>
    </div>
  `);
}

function showCreateFrenzyModal() {
  const friends = appState.me?.relationships?.friends || [];
  openModalHtml(`
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
      <h2 class="font-display" style="font-size:1.15rem;">Create Frenzy Group</h2>
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
    </div>
    <form id="create-frenzy-form" style="display:flex; flex-direction:column; gap:0.7rem;">
      <div>
        <label class="field-label" for="frenzy-title-input">Group Name</label>
        <input id="frenzy-title-input" class="field-input" placeholder="Weekend Film Crew" required minlength="2" />
      </div>
      <div>
        <span class="field-label">Select Frens to Invite</span>
        ${
          friends.length === 0
            ? `<p style="font-size:0.8rem; color:var(--text-secondary);">Add frens first to invite them.</p>`
            : friends
                .map(
                  (f) => `
              <label style="display:flex; align-items:center; gap:0.45rem; font-size:0.84rem; margin-bottom:0.3rem;">
                <input type="checkbox" name="frenzyMember" value="${esc(f.id)}" checked />
                <span>${esc(f.displayName)} (@${esc(f.username)})</span>
              </label>
            `,
                )
                .join('')
        }
      </div>
      <button id="create-frenzy-submit" type="submit" class="btn btn-primary">Create Group</button>
    </form>
  `);
}

function showReportModal(targetType, targetId, reportedUserId) {
  openModalHtml(`
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
      <h2 class="font-display" style="font-size:1.15rem;">Submit Safety Report</h2>
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
    </div>
    <form id="safety-report-form" data-target-type="${esc(targetType)}" data-target-id="${esc(targetId)}" data-reported-user="${esc(reportedUserId)}" style="display:flex; flex-direction:column; gap:0.65rem;">
      <div>
        <label class="field-label" for="report-cat-select">Category</label>
        <select id="report-cat-select" class="field-select">
          ${REPORT_CATS.map(([val, lbl]) => `<option value="${val}">${lbl}</option>`).join('')}
        </select>
      </div>
      <div>
        <label class="field-label" for="report-desc-input">Details</label>
        <textarea id="report-desc-input" class="field-textarea" rows="3" required placeholder="Describe what happened..."></textarea>
      </div>
      <button id="submit-report-btn" type="submit" class="btn btn-danger">Submit Report</button>
    </form>
  `);
}

function createVoiceNoteWavBase64() {
  // Generates a valid 44-byte RIFF/WAVE PCM header + 400 samples of 440Hz sine tone
  const numSamples = 400;
  const sampleRate = 8000;
  const byteSize = 44 + numSamples;
  const buf = new Uint8Array(byteSize);
  const writeAscii = (offset, str) => {
    for (let i = 0; i < str.length; i++) buf[offset + i] = str.charCodeAt(i);
  };
  const writeU32 = (offset, val) => {
    buf[offset] = val & 0xff;
    buf[offset + 1] = (val >> 8) & 0xff;
    buf[offset + 2] = (val >> 16) & 0xff;
    buf[offset + 3] = (val >> 24) & 0xff;
  };
  const writeU16 = (offset, val) => {
    buf[offset] = val & 0xff;
    buf[offset + 1] = (val >> 8) & 0xff;
  };
  writeAscii(0, 'RIFF');
  writeU32(4, byteSize - 8);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  writeU32(16, 16);
  writeU16(20, 1); // PCM
  writeU16(22, 1); // Mono
  writeU32(24, sampleRate);
  writeU32(28, sampleRate);
  writeU16(32, 1);
  writeU16(34, 8);
  writeAscii(36, 'data');
  writeU32(40, numSamples);
  for (let i = 0; i < numSamples; i++) {
    buf[44 + i] = 128 + Math.round(45 * Math.sin((2 * Math.PI * 440 * i) / sampleRate));
  }
  let bin = '';
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return btoa(bin);
}

function showCallModal() {
  const call = appState.activeCall;
  if (!call) return;
  openModalHtml(`
    <div data-testid="call-modal">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
        <span class="badge ${call.status === 'active' ? 'badge-lime' : 'badge-violet'}">
          ${call.callType === 'video' ? '📹 Video Call' : '📞 Voice Call'} · ${esc(call.status)}
        </span>
        <span class="font-mono" style="font-size:0.75rem;">WebRTC SRTP/DTLS</span>
      </div>
      <div style="background:#141414; color:#ffffff; border-radius:8px; padding:1.5rem; text-align:center; margin-bottom:0.75rem;">
        <div class="font-display" style="font-size:1.35rem; font-weight:700;">${esc(call.peerName || 'Fren')}</div>
        <p style="font-size:0.82rem; color:#a3a3a3; margin-top:0.3rem;">
          ${
            call.status === 'ringing'
              ? call.incoming
                ? 'Incoming call...'
                : 'Ringing peer via Realtime WebSocket signaling...'
              : `Connected · Mic: ${appState.callMicMuted ? 'Muted' : 'Live'}${call.callType === 'video' ? ` · Cam: ${appState.callCamEnabled ? 'On' : 'Off'}` : ''}`
          }
        </p>
      </div>
      <small style="display:block; font-size:0.73rem; color:var(--text-secondary); margin-bottom:0.75rem;">
        Architecture disclosure: Calls use WebRTC DTLS-SRTP media transport with authenticated WebSocket signaling. Not marketed as audited E2EE until independent verification.
      </small>
      <div style="display:flex; flex-wrap:wrap; gap:0.45rem; justify-content:center;">
        ${
          call.status === 'ringing' && call.incoming
            ? `
          <button id="accept-call-btn" type="button" class="btn btn-primary" data-action="call-decision" data-decision="accept">Accept Call</button>
          <button id="decline-call-btn" type="button" class="btn btn-danger" data-action="call-decision" data-decision="decline">Decline</button>
        `
            : `
          <button id="toggle-mic-btn" type="button" class="btn btn-secondary" data-action="toggle-call-mic">${appState.callMicMuted ? 'Unmute Mic' : 'Mute Mic'}</button>
          ${call.callType === 'video' ? `<button id="toggle-cam-btn" type="button" class="btn btn-secondary" data-action="toggle-call-cam">${appState.callCamEnabled ? 'Disable Camera' : 'Enable Camera'}</button>` : ''}
          <button id="end-call-btn" type="button" class="btn btn-danger" data-action="call-decision" data-decision="end">End Call</button>
        `
        }
      </div>
    </div>
  `);
}

function showCallHistoryModal() {
  openModalHtml(`
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
      <h2 class="font-display" style="font-size:1.15rem;">Voice &amp; Video Call History</h2>
      <button type="button" class="btn btn-ghost" data-action="close-modal">Close</button>
    </div>
    <div style="display:flex; flex-direction:column; gap:0.45rem; max-height:320px; overflow-y:auto;" data-testid="call-history-list">
      ${
        appState.callHistory.length === 0
          ? `<p style="font-size:0.82rem; color:var(--text-secondary);">No calls recorded yet.</p>`
          : appState.callHistory
              .map(
                (c) => `
            <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem;" data-testid="call-history-row">
              <div>
                <strong>${c.callType === 'video' ? '📹' : '📞'} @${esc(c.callerUsername)} → @${esc(c.calleeUsername)}</strong>
                <div style="font-size:0.74rem; color:var(--text-secondary);">${esc(c.startedAt)}</div>
              </div>
              <span class="badge">${esc(c.status)}</span>
            </div>
          `,
              )
              .join('')
      }
    </div>
  `);
}

function showE2eeKeyModal(data) {
  openModalHtml(`
    <div data-testid="e2ee-key-modal">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
        <h2 class="font-display" style="font-size:1.15rem;">🔒 Prototype 1:1 E2EE Verification</h2>
        <button type="button" class="btn btn-ghost" data-action="close-modal">Close</button>
      </div>
      <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.65rem;">
        Compare this 12-group Safety Number or X25519 key fingerprints with <strong>@${esc(data.peerUsername)}</strong> out of band.
      </p>
      <div style="background:#141414; color:#D4FC53; border-radius:8px; padding:0.9rem; text-align:center; margin-bottom:0.75rem;">
        <div style="font-size:0.72rem; color:#a3a3a3; margin-bottom:0.3rem;">SHARED SAFETY NUMBER (SHA-256)</div>
        <div class="font-mono" style="font-size:0.88rem; font-weight:700; letter-spacing:0.04em;" data-testid="e2ee-safety-number">${esc(data.safetyNumber)}</div>
      </div>
      <div class="zine-card-elevated" style="font-size:0.76rem; margin-bottom:0.75rem; display:flex; flex-direction:column; gap:0.4rem;">
        <div><strong>@${esc(data.myUsername)} (You):</strong> <code class="font-mono" data-testid="e2ee-my-fp">${esc(data.myFingerprint)}</code></div>
        <div><strong>@${esc(data.peerUsername)}:</strong> <code class="font-mono" data-testid="e2ee-peer-fp">${esc(data.peerFingerprint)}</code></div>
      </div>
      <small style="display:block; font-size:0.72rem; color:var(--text-secondary); margin-bottom:0.75rem;">
        Disclosure: Uses X25519 ECDH + HKDF-SHA256 + AES-256-GCM prototype encryption. Not marketed as audited E2EE until independent verification.
      </small>
      <div style="display:flex; gap:0.5rem;">
        <button id="toggle-conv-e2ee-btn" type="button" class="btn ${data.isE2ee ? 'btn-secondary' : 'btn-primary'}" style="flex:1;" data-action="toggle-conv-e2ee" data-conv-id="${esc(data.conversationId)}" data-enable="${data.isE2ee ? '0' : '1'}">
          ${data.isE2ee ? 'Disable Prototype E2EE' : 'Enable Prototype E2EE 🔒'}
        </button>
        <button type="button" class="btn btn-ghost" data-action="close-modal">Done</button>
      </div>
    </div>
  `);
}

function showOpShareModal(postId) {
  const activeCrews = appState.myCrews.filter((c) => c.myStatus === 'active');
  const activeSqs = appState.mySideQuests.filter((sq) => sq.myStatus === 'active');
  const destOptions = [
    ...activeCrews.map((c) => `<option value="crew:${esc(c.id)}">Crew: ${esc(c.name)}</option>`),
    ...activeSqs.map(
      (sq) => `<option value="sidequest:${esc(sq.id)}">SideQuest: ${esc(sq.name)}</option>`,
    ),
    `<option value="loop_public:loop">Public in The Loop</option>`,
  ];
  openModalHtml(`
    <div data-testid="op-share-modal">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.65rem;">
        <h2 class="font-display" style="font-size:1.15rem;">🔄 Request OP-Controlled Share</h2>
        <button type="button" class="btn btn-ghost" data-action="close-modal">Cancel</button>
      </div>
      <p style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.75rem;">
        <strong>Your Post. Your Call.</strong> Cross-boundary sharing requires the Original Poster's (OP) explicit permission before the target destination can view this reference.
      </p>
      <form id="op-share-request-form" data-post-id="${esc(postId)}" style="display:flex; flex-direction:column; gap:0.65rem;">
        <div>
          <label class="field-label" for="share-dest-select">Target Destination</label>
          <select id="share-dest-select" class="field-select" required>
            ${destOptions.join('')}
          </select>
        </div>
        <div>
          <label class="field-label" for="share-note-input">Note to OP (optional)</label>
          <input id="share-note-input" class="field-input" placeholder="Why you'd like to share this with that circle..." />
        </div>
        <button id="submit-op-share-btn" type="submit" class="btn btn-primary">Send OP Share Request</button>
      </form>
    </div>
  `);
}

/* ==========================================================================
   MASTER RENDER ROUTER
   ========================================================================== */
async function render() {
  const root = document.getElementById('app-root');
  if (!root) return;

  const prevInput = document.getElementById('chat-message-input');
  const savedDraft = prevInput instanceof HTMLInputElement ? prevInput.value : '';
  const hadFocus = document.activeElement === prevInput;

  const path = appState.route;
  if (path === '/admin') {
    if (!appState.me) {
      root.innerHTML = renderLoginPage();
      return;
    }
    if (!appState.adminData) {
      const adm = await apiFetch('/api/admin/dashboard');
      appState.adminData = adm.ok ? adm.data : null;
    }
    appState.activeTab = 'admin';
    root.innerHTML = renderAuthenticatedApp();
    return;
  }

  if (path === '/signup') {
    root.innerHTML = renderSignupPage();
    return;
  }
  if (path === '/login') {
    root.innerHTML = renderLoginPage();
    return;
  }
  if (path === '/onboarding') {
    root.innerHTML = renderOnboardingPage();
    return;
  }
  if (path.startsWith('/app') || appState.me) {
    if (!appState.me) {
      root.innerHTML = renderLoginPage();
      return;
    }
    root.innerHTML = renderAuthenticatedApp();
    const nextInput = document.getElementById('chat-message-input');
    if (nextInput instanceof HTMLInputElement && savedDraft) {
      nextInput.value = savedDraft;
      if (hadFocus) nextInput.focus();
    }
    if (appState.activeTab === 'camera') {
      requestAnimationFrame(paintFrenCamCanvas);
    }
    return;
  }

  root.innerHTML = renderLandingPage();
}

/* ==========================================================================
   DELEGATED EVENT HANDLERS (ZERO INLINE JS)
   ========================================================================== */
document.addEventListener('click', async (e) => {
  const target = e.target instanceof HTMLElement ? e.target.closest('[data-action]') : null;
  if (!target) return;
  const action = target.getAttribute('data-action');

  if (action === 'set-theme') {
    const val = target.getAttribute('data-theme-val') || 'dark';
    applyTheme(val, true);
    render();
  } else if (action === 'nav') {
    navigate(target.getAttribute('data-path') || '/');
  } else if (action === 'close-modal') {
    closeModal();
  } else if (action === 'open-legal') {
    const doc = target.getAttribute('data-doc');
    openModalHtml(`
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
        <h2 class="font-display" style="font-size:1.15rem; text-transform:capitalize;">Frens ${esc(doc)}</h2>
        <button type="button" class="btn btn-ghost" data-action="close-modal">Close</button>
      </div>
      <p style="font-size:0.84rem; color:var(--text-secondary);">
        Frens operates on privacy-first principles: 18+ eligibility, zero sale of personal conversation data, strict Row-Level Security, and zero tolerance for harassment, impersonation, or exploitation.
      </p>
    `);
  } else if (action === 'fetch-dev-verify-token') {
    const mb = await apiFetch('/api/me/dev-verify-token');
    const tok = mb.data?.token;
    if (tok) {
      appState.verifyTokenDraft = tok;
      const inp = document.getElementById('verify-token-input');
      if (inp instanceof HTMLInputElement) {
        inp.value = tok;
      }
      showToast('Loaded verification token from local dev mailbox');
    }
  } else if (action === 'submit-verify-token') {
    const inp = document.getElementById('verify-token-input');
    const token =
      (inp instanceof HTMLInputElement ? inp.value.trim() : '') || appState.verifyTokenDraft || '';
    const res = await apiFetch('/api/auth/verify-email', { method: 'POST', body: { token } });
    if (res.ok) {
      appState.verifyTokenDraft = '';
      await refreshMe();
      showToast('Email verified!');
      render();
    } else {
      showToast(res.error?.message || 'Invalid token');
    }
  } else if (action === 'finish-onboarding-skip') {
    await apiFetch('/api/me/profile', {
      method: 'PATCH',
      body: { onboardingStep: 10, completeOnboarding: true },
    });
    await refreshMe();
    await refreshConversations();
    navigate('/app');
  } else if (action === 'switch-tab') {
    const tab = target.getAttribute('data-tab') || 'chats';
    stopLiveCamera();
    appState.activeTab = tab;
    if (tab === 'chats') await refreshConversations();
    if (tab === 'moments' || tab === 'discover' || tab === 'profile') await refreshMomentsAndMemz();
    if (tab === 'crews' || tab === 'sparks' || tab === 'discover') await refreshPhase2Data();
    if (tab === 'frens' || tab === 'notifications' || tab === 'settings' || tab === 'profile')
      await refreshMe();
    if (tab === 'admin') {
      const adm = await apiFetch('/api/admin/dashboard');
      appState.adminData = adm.ok ? adm.data : null;
    }
    if (window.location.pathname !== '/app' && tab !== 'admin') {
      window.history.pushState({}, '', '/app');
      appState.route = '/app';
    }
    render();
  } else if (action === 'select-conv') {
    const cid = target.getAttribute('data-conv-id');
    await loadActiveMessages(cid);
    await refreshConversations();
    render();
  } else if (action === 'send-friend-req') {
    const handle = target.getAttribute('data-target') || '';
    const res = await apiFetch('/api/friends/requests', {
      method: 'POST',
      body: { target: handle },
    });
    if (res.ok) {
      showToast(`Friend request sent to @${handle}`);
      const s = await apiFetch(`/api/users/search?q=${encodeURIComponent(appState.searchQuery)}`);
      if (s.ok) appState.searchResults = s.data.users || [];
      await refreshMe();
      render();
    } else {
      showToast(res.error?.message || 'Could not send request');
    }
  } else if (action === 'respond-req') {
    const requestId = target.getAttribute('data-req-id');
    const decision = target.getAttribute('data-decision');
    const res = await apiFetch('/api/friends/respond', {
      method: 'POST',
      body: { requestId, decision },
    });
    if (res.ok) {
      await refreshMe();
      showToast(decision === 'accept' ? 'You are now Frens!' : 'Request updated');
      render();
    }
  } else if (action === 'start-direct-chat') {
    const peerUserId = target.getAttribute('data-peer-id');
    const res = await apiFetch('/api/conversations/direct', {
      method: 'POST',
      body: { peerUserId },
    });
    if (res.ok) {
      await refreshConversations();
      await loadActiveMessages(res.data.conversationId);
      appState.activeTab = 'chats';
      render();
    } else {
      showToast(res.error?.message || 'Unable to start chat');
    }
  } else if (action === 'toggle-inner-circle') {
    const friendId = target.getAttribute('data-friend-id');
    const include = target.getAttribute('data-include') === '1';
    await apiFetch('/api/inner-circle', { method: 'POST', body: { friendId, include } });
    await refreshMe();
    showToast(include ? 'Added to Inner Circle' : 'Removed silently from Inner Circle');
    render();
  } else if (action === 'block-user') {
    const targetUserId = target.getAttribute('data-target-id');
    await apiFetch('/api/safety/block', { method: 'POST', body: { targetUserId } });
    await refreshMe();
    await refreshConversations();
    if (
      appState.activeConvId &&
      !appState.conversations.some((c) => c.id === appState.activeConvId)
    ) {
      appState.activeConvId = null;
    }
    showToast('User blocked');
    render();
  } else if (action === 'unblock-user') {
    const targetUserId = target.getAttribute('data-target-id');
    await apiFetch('/api/safety/block', { method: 'POST', body: { targetUserId, unblock: true } });
    await refreshMe();
    showToast('User unblocked');
    render();
  } else if (action === 'react-msg') {
    const messageId = target.getAttribute('data-msg-id');
    const emoji = target.getAttribute('data-emoji') || '🔥';
    await apiFetch('/api/messages/mutate', {
      method: 'POST',
      body: { messageId, action: { type: 'react', emoji } },
    });
    await loadActiveMessages(appState.activeConvId);
    render();
  } else if (action === 'unsend-msg') {
    const messageId = target.getAttribute('data-msg-id');
    await apiFetch('/api/messages/mutate', {
      method: 'POST',
      body: { messageId, action: { type: 'delete_everyone' } },
    });
    await loadActiveMessages(appState.activeConvId);
    render();
  } else if (action === 'toggle-pin-conv') {
    const cid = target.getAttribute('data-conv-id');
    const conv = appState.conversations.find((c) => c.id === cid);
    if (!conv) return;
    await apiFetch(`/api/conversations/${encodeURIComponent(cid)}/settings`, {
      method: 'PATCH',
      body: { isPinned: !conv.isPinned },
    });
    await refreshConversations();
    render();
  } else if (action === 'open-create-frenzy') {
    showCreateFrenzyModal();
  } else if (action === 'open-frenzy-members') {
    openModalHtml(`
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.7rem;">
        <h2 class="font-display" style="font-size:1.1rem;">Frenzy Group Members</h2>
        <button type="button" class="btn btn-ghost" data-action="close-modal">Done</button>
      </div>
      ${appState.activeMembers
        .map(
          (m) => `
        <div class="zine-card-elevated" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
          <span><strong>${esc(m.displayName)}</strong> (@${esc(m.username)}) · ${esc(m.role)}</span>
          ${
            m.userId !== appState.me.userId && m.role !== 'owner'
              ? `<button type="button" class="btn btn-danger" style="padding:0.2rem 0.5rem; min-height:28px;" data-action="remove-frenzy-member" data-user-id="${esc(m.userId)}">Remove</button>`
              : ''
          }
        </div>
      `,
        )
        .join('')}
    `);
  } else if (action === 'remove-frenzy-member') {
    const targetUserId = target.getAttribute('data-user-id');
    await apiFetch('/api/conversations/frenzy/members', {
      method: 'POST',
      body: { conversationId: appState.activeConvId, targetUserId, action: 'remove' },
    });
    await loadActiveMessages(appState.activeConvId);
    closeModal();
    showToast('Removed member from Frenzy group');
    render();
  } else if (action === 'send-voice-note') {
    if (!appState.activeConvId) return;
    const wavB64 = createVoiceNoteWavBase64();
    const up = await apiFetch('/api/media-upload', {
      method: 'POST',
      body: { bucket: 'voice-notes', mimeType: 'audio/wav', base64Data: wavB64 },
    });
    if (up.ok) {
      await apiFetch('/api/messages', {
        method: 'POST',
        body: {
          conversationId: appState.activeConvId,
          clientMsgId: crypto.randomUUID(),
          kind: 'media',
          body: '🎙️ Voice message (0:01)',
          attachmentAssetIds: [up.data.assetId],
        },
      });
      await loadActiveMessages(appState.activeConvId);
      await refreshConversations();
      showToast('Voice message sent!');
      render();
    }
  } else if (action === 'start-call') {
    const convId = target.getAttribute('data-conv-id');
    const callType = target.getAttribute('data-call-type') || 'voice';
    const peerName = target.getAttribute('data-peer-name') || 'Fren';
    const res = await apiFetch('/api/calls/start', {
      method: 'POST',
      body: { conversationId: convId, callType },
    });
    if (res.ok) {
      appState.activeCall = {
        id: res.data.callId,
        conversationId: convId,
        peerName,
        callType,
        status: 'ringing',
        incoming: false,
      };
      appState.callMicMuted = false;
      appState.callCamEnabled = callType === 'video';
      showCallModal();
    } else {
      showToast(res.error?.message || 'Unable to start call');
    }
  } else if (action === 'call-decision') {
    if (!appState.activeCall) return;
    const decision = target.getAttribute('data-decision') || 'end';
    const res = await apiFetch('/api/calls/update', {
      method: 'POST',
      body: { callId: appState.activeCall.id, decision },
    });
    if (res.ok) {
      if (decision === 'accept') {
        appState.activeCall.status = 'active';
        showCallModal();
      } else {
        appState.activeCall = null;
        closeModal();
        await refreshCalls();
        showToast(`Call ${decision === 'decline' ? 'declined' : 'ended'}`);
        render();
      }
    }
  } else if (action === 'toggle-call-mic') {
    appState.callMicMuted = !appState.callMicMuted;
    showCallModal();
  } else if (action === 'toggle-call-cam') {
    appState.callCamEnabled = !appState.callCamEnabled;
    showCallModal();
  } else if (action === 'open-call-history') {
    await refreshCalls();
    showCallHistoryModal();
  } else if (action === 'set-feed-filter') {
    appState.feedFilter = target.getAttribute('data-filter') || 'friends';
    await refreshMomentsAndMemz();
    render();
  } else if (action === 'mutate-post') {
    const postId = target.getAttribute('data-post-id');
    const mutType = target.getAttribute('data-mut-type');
    const emoji = target.getAttribute('data-emoji') || '🔥';
    const res = await apiFetch('/api/posts/mutate', {
      method: 'POST',
      body: {
        postId,
        action: mutType === 'react' ? { type: 'react', emoji } : { type: mutType },
      },
    });
    if (res.ok) {
      await refreshMomentsAndMemz();
      render();
    }
  } else if (action === 'toggle-community') {
    const communityId = target.getAttribute('data-community-id');
    const join = target.getAttribute('data-join') === '1';
    const res = await apiFetch('/api/communities/join', {
      method: 'POST',
      body: { communityId, join },
    });
    if (res.ok) {
      await refreshMomentsAndMemz();
      showToast(join ? 'Joined community!' : 'Left community');
      render();
    }
  } else if (action === 'clear-global-search') {
    appState.globalSearchQuery = '';
    appState.globalSearchData = null;
    render();
  } else if (action === 'set-cam-filter') {
    appState.camFilter = target.getAttribute('data-filter') || 'original';
    render();
  } else if (action === 'enable-hw-camera') {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Camera API unavailable in this browser — use Upload Fallback');
      return;
    }
    try {
      appState.camStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      const vid = document.getElementById('frencam-live-video');
      if (vid instanceof HTMLVideoElement) {
        vid.srcObject = appState.camStream;
        vid.hidden = false;
      }
      showToast('Live camera connected');
    } catch {
      showToast('Camera permission denied — Upload Fallback remains ready');
    }
  } else if (action === 'send-captured-drop') {
    const convSel = document.getElementById('drop-target-conv');
    const polSel = document.getElementById('drop-policy-select');
    const convId = convSel instanceof HTMLSelectElement ? convSel.value : '';
    const viewPolicy = polSel instanceof HTMLSelectElement ? polSel.value : 'view_once';
    if (!convId) {
      showToast('Select or start a conversation first');
      return;
    }
    const assetId = await uploadCanvasAsset('drops');
    if (!assetId) return;
    const d = await apiFetch('/api/drops', {
      method: 'POST',
      body: { conversationId: convId, assetId, viewPolicy, caption: appState.camCaption },
    });
    if (d.ok) {
      await refreshConversations();
      await loadActiveMessages(convId);
      appState.activeTab = 'chats';
      showToast('Instant Drop sent!');
      render();
    }
  } else if (action === 'open-drop') {
    const dropId = target.getAttribute('data-drop-id');
    const res = await apiFetch(`/api/drops/${encodeURIComponent(dropId)}/open`, { method: 'POST' });
    if (!res.ok) {
      showToast(res.error?.message || 'Drop expired');
      await loadActiveMessages(appState.activeConvId);
      render();
      return;
    }
    openModalHtml(`
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.65rem;">
        <span class="badge badge-coral">Instant Drop · ${esc(res.data.viewPolicy)}</span>
        <button id="close-drop-viewer-btn" type="button" class="btn btn-secondary" data-action="close-modal">Close</button>
      </div>
      <img src="${esc(res.data.signedUrl)}" alt="Opened Drop" style="width:100%; border-radius:8px;" data-testid="opened-drop-img" />
      ${res.data.caption ? `<p style="margin:0.5rem 0 0; font-weight:700;">${esc(res.data.caption)}</p>` : ''}
      <small style="display:block; margin-top:0.5rem; color:var(--text-secondary); font-size:0.74rem;">
        Note: Server URL expires in 60s and View-Once Drops lock permanently after viewing, though external cameras or OS screenshots cannot be prevented on all devices.
      </small>
    `);
    await loadActiveMessages(appState.activeConvId);
    render();
  } else if (action === 'publish-captured-moment') {
    const visSel = document.getElementById('moment-vis-select');
    const visibility = visSel instanceof HTMLSelectElement ? visSel.value : 'friends';
    const assetId = await uploadCanvasAsset('moments');
    const mo = await apiFetch('/api/moments', {
      method: 'POST',
      body: { assetId, caption: appState.camCaption || 'Captured on FrenCam', visibility },
    });
    if (mo.ok) {
      await refreshMomentsAndMemz();
      appState.activeTab = 'moments';
      showToast('Published 24-hour Moment!');
      render();
    }
  } else if (action === 'save-canvas-memz') {
    const assetId = await uploadCanvasAsset('memz');
    if (!assetId) return;
    const saved = await apiFetch('/api/memz', {
      method: 'POST',
      body: { assetId, caption: appState.camCaption || 'FrenCam Memory', sourceType: 'frencam' },
    });
    if (saved.ok) {
      await refreshMomentsAndMemz();
      showToast('Saved privately to Memz!');
    }
  } else if (action === 'select-moment') {
    appState.activeMomentIndex = Number(target.getAttribute('data-idx') || 0);
    const m = appState.moments[appState.activeMomentIndex];
    if (m) {
      await apiFetch(`/api/moments/${encodeURIComponent(m.id)}/interact`, {
        method: 'POST',
        body: {},
      });
    }
    render();
  } else if (action === 'react-moment') {
    const mid = target.getAttribute('data-moment-id');
    const emoji = target.getAttribute('data-emoji');
    await apiFetch(`/api/moments/${encodeURIComponent(mid)}/interact`, {
      method: 'POST',
      body: { emoji },
    });
    await refreshMomentsAndMemz();
    render();
  } else if (action === 'open-frencode') {
    showFrenCodeModal();
  } else if (action === 'rotate-frencode') {
    const r = await apiFetch('/api/me/rotate-invite', { method: 'POST' });
    if (r.ok) {
      await refreshMe();
      showFrenCodeModal();
      showToast('FrenCode rotated — previous QR invalidated');
    }
  } else if (action === 'open-report-modal') {
    showReportModal(
      target.getAttribute('data-target-type') || 'account',
      target.getAttribute('data-target-id') || '',
      target.getAttribute('data-reported-user') || '',
    );
  } else if (action === 'mark-notifs-read') {
    await apiFetch('/api/notifications/read', { method: 'POST' });
    await refreshMe();
    render();
  } else if (action === 'admin-mod-action') {
    const caseId = target.getAttribute('data-case-id');
    const targetUserId = target.getAttribute('data-target-user');
    const actionType = target.getAttribute('data-mod-type');
    const res = await apiFetch('/api/admin/actions', {
      method: 'POST',
      body: {
        caseId,
        targetUserId,
        actionType,
        reason: `Automated moderator action (${actionType}) following report review`,
      },
    });
    if (res.ok) {
      const adm = await apiFetch('/api/admin/dashboard');
      appState.adminData = adm.ok ? adm.data : null;
      showToast(`Executed ${actionType} & logged to admin_audit_logs`);
      render();
    }
  } else if (action === 'logout') {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    appState.me = null;
    disconnectWebSocket();
    navigate('/');
  } else if (action === 'delete-account') {
    const res = await apiFetch('/api/me', { method: 'DELETE' });
    if (res.ok) {
      appState.me = null;
      disconnectWebSocket();
      showToast('Your account and private data have been deleted.');
      navigate('/');
    }
  } else if (action === 'send-magic-link') {
    const inp = document.getElementById('magic-email');
    const email = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    await apiFetch('/api/auth/magic-link', { method: 'POST', body: { email } });
    showToast('If that account exists, a sign-in link was dispatched.');
  } else if (action === 'send-pw-reset') {
    const inp = document.getElementById('magic-email');
    const email = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    await apiFetch('/api/auth/password-reset', { method: 'POST', body: { email } });
    showToast('If that account exists, recovery instructions were sent.');
  } else if (action === 'open-e2ee-modal') {
    const cid = target.getAttribute('data-conv-id');
    const res = await apiFetch(`/api/conversations/${encodeURIComponent(cid)}/e2ee`);
    if (res.ok) {
      showE2eeKeyModal(res.data);
    } else {
      showToast(res.error?.message || 'Unable to load E2EE key fingerprints');
    }
  } else if (action === 'toggle-conv-e2ee') {
    const cid = target.getAttribute('data-conv-id');
    const enabled = target.getAttribute('data-enable') === '1';
    const res = await apiFetch(`/api/conversations/${encodeURIComponent(cid)}/e2ee`, {
      method: 'POST',
      body: { enabled },
    });
    if (res.ok) {
      await refreshConversations();
      closeModal();
      showToast(enabled ? 'Prototype 1:1 E2EE enabled!' : 'Prototype 1:1 E2EE disabled');
      render();
    }
  } else if (action === 'start-totp-enroll') {
    const res = await apiFetch('/api/me/2fa/enroll', { method: 'POST' });
    if (res.ok) {
      appState.totpEnrollmentDraft = res.data;
      render();
    }
  } else if (action === 'confirm-totp-enroll') {
    const inp = document.getElementById('totp-code-input');
    const code =
      (inp instanceof HTMLInputElement ? inp.value.trim() : '') ||
      appState.totpEnrollmentDraft?.currentCodePreview ||
      '';
    const res = await apiFetch('/api/me/2fa/verify', { method: 'POST', body: { code } });
    if (res.ok) {
      appState.totpEnrollmentDraft = null;
      await refreshMe();
      showToast('Two-Factor Authentication (2FA) activated!');
      render();
    } else {
      showToast(res.error?.message || 'Invalid 6-digit code');
    }
  } else if (action === 'disable-totp') {
    await apiFetch('/api/me/2fa/disable', { method: 'POST' });
    appState.totpEnrollmentDraft = null;
    await refreshMe();
    showToast('2FA disabled');
    render();
  } else if (action === 'revoke-session') {
    const sessionId = target.getAttribute('data-session-id') || 'others';
    const res = await apiFetch('/api/me/sessions/revoke', {
      method: 'POST',
      body: { sessionId },
    });
    if (res.ok) {
      await refreshMe();
      showToast('Revoked device session(s)');
      render();
    }
  } else if (action === 'set-loop-view') {
    appState.loopView = target.getAttribute('data-view') || 'for_your_vibe';
    await refreshMomentsAndMemz();
    render();
  } else if (action === 'set-loop-pref') {
    const topicSlug = target.getAttribute('data-topic') || 'general';
    const preference = target.getAttribute('data-pref') || 'more';
    await apiFetch('/api/loop/preferences', {
      method: 'POST',
      body: { topicSlug, preference },
    });
    await refreshMomentsAndMemz();
    showToast(`Loop preference updated: #${topicSlug} (${preference})`);
    render();
  } else if (action === 'open-share-modal') {
    const postId = target.getAttribute('data-post-id') || '';
    await refreshPhase2Data();
    showOpShareModal(postId);
  } else if (action === 'quick-spark-from-post') {
    const postId = target.getAttribute('data-post-id') || '';
    const postBody = target.getAttribute('data-post-body') || 'Post Discussion';
    const res = await apiFetch('/api/sparks', {
      method: 'POST',
      body: {
        originPostId: postId,
        title: `Spark: ${postBody}`,
        prompt: `Interactive Hangout & Discussion sparked from post: "${postBody}"`,
        activityType: 'hangout',
        visibility: 'request_to_join',
        pollOptions: ['I am down!', 'Let us plan Saturday'],
      },
    });
    if (res.ok) {
      appState.activeSparkId = res.data.id;
      appState.activeTab = 'sparks';
      await refreshPhase2Data();
      showToast('⚡ Spark created from post!');
      render();
    } else {
      showToast(res.error?.message || 'Could not create Spark');
    }
  } else if (action === 'select-crew') {
    appState.activeCrewId = target.getAttribute('data-crew-id');
    await refreshPhase2Data();
    render();
  } else if (action === 'respond-crew-invite') {
    const crewId = target.getAttribute('data-crew-id') || '';
    const decision = target.getAttribute('data-decision') || 'accept';
    const res = await apiFetch(`/api/crews/${encodeURIComponent(crewId)}/respond`, {
      method: 'POST',
      body: { decision },
    });
    if (res.ok) {
      appState.activeCrewId = crewId;
      await refreshPhase2Data();
      showToast(decision === 'accept' ? 'Joined Crew!' : 'Invitation declined');
      render();
    }
  } else if (action === 'select-sidequest') {
    appState.activeSideQuestId = target.getAttribute('data-sq-id');
    await refreshPhase2Data();
    render();
  } else if (action === 'respond-sq-invite') {
    const sqId = target.getAttribute('data-sq-id') || '';
    const decision = target.getAttribute('data-decision') || 'accept';
    const res = await apiFetch(`/api/sidequests/${encodeURIComponent(sqId)}/respond`, {
      method: 'POST',
      body: { decision },
    });
    if (res.ok) {
      appState.activeSideQuestId = sqId;
      await refreshPhase2Data();
      showToast(decision === 'accept' ? 'Joined private SideQuest!' : 'SideQuest invite declined');
      render();
    }
  } else if (action === 'respond-share-req') {
    const requestId = target.getAttribute('data-req-id') || '';
    const decision = target.getAttribute('data-decision') || 'approve';
    const res = await apiFetch('/api/sharing/respond', {
      method: 'POST',
      body: { requestId, decision },
    });
    if (res.ok) {
      await refreshPhase2Data();
      await refreshMe();
      showToast(
        decision === 'approve'
          ? 'OP Sharing Grant approved for destination!'
          : 'Sharing request declined',
      );
      render();
    } else {
      showToast(res.error?.message || 'Only the OP can decide sharing permissions');
    }
  } else if (action === 'revoke-share-grant') {
    const grantId = target.getAttribute('data-grant-id') || '';
    const res = await apiFetch('/api/sharing/revoke', {
      method: 'POST',
      body: { grantId },
    });
    if (res.ok) {
      await refreshPhase2Data();
      await refreshMe();
      showToast('OP Sharing Grant revoked — destination access immediately removed!');
      render();
    }
  } else if (action === 'graduate-thread') {
    const threadId = target.getAttribute('data-thread-id') || '';
    const title = target.getAttribute('data-thread-title') || 'Thread';
    const res = await apiFetch(`/api/threads/${encodeURIComponent(threadId)}/graduate-sidequest`, {
      method: 'POST',
      body: { name: `${title} — SideQuest` },
    });
    if (res.ok) {
      appState.activeSideQuestId = res.data.id;
      await refreshPhase2Data();
      showToast('Graduated Thread into a clean SideQuest (0 prior messages migrated)!');
      render();
    }
  } else if (action === 'select-spark') {
    appState.activeSparkId = target.getAttribute('data-spark-id');
    await refreshPhase2Data();
    render();
  } else if (action === 'join-spark') {
    const sparkId = target.getAttribute('data-spark-id') || '';
    const res = await apiFetch(`/api/sparks/${encodeURIComponent(sparkId)}/join`, {
      method: 'POST',
    });
    if (res.ok) {
      await refreshPhase2Data();
      showToast('Requested to join Spark — awaiting OP / Host approval');
      render();
    }
  } else if (action === 'bookmark-vibe-term') {
    const termSlug = target.getAttribute('data-term-slug') || '';
    const res = await apiFetch('/api/vibe-check/bookmark', {
      method: 'POST',
      body: { termSlug },
    });
    if (res.ok) {
      await refreshPhase2Data();
      showToast(res.data.bookmarked ? 'Saved expression to Vibe Check!' : 'Removed bookmark');
      render();
    }
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return;

  if (t.id === 'conv-vanish-select' && t instanceof HTMLSelectElement) {
    const cid = t.getAttribute('data-conv-id');
    await apiFetch(`/api/conversations/${encodeURIComponent(cid)}/settings`, {
      method: 'PATCH',
      body: { vanishMode: t.value },
    });
    await refreshConversations();
    showToast(`Vanish timer set to ${t.value}`);
    render();
  } else if (t.id === 'community-category-filter' && t instanceof HTMLSelectElement) {
    appState.selectedCategory = t.value;
    await refreshMomentsAndMemz();
    render();
  } else if (t.id === 'chat-image-input' && t instanceof HTMLInputElement && t.files?.[0]) {
    const file = t.files[0];
    const reader = new FileReader();
    reader.onload = async () => {
      const b64 = String(reader.result || '').split(',')[1] || '';
      const up = await apiFetch('/api/media-upload', {
        method: 'POST',
        body: { bucket: 'chat-media', mimeType: file.type || 'image/png', base64Data: b64 },
      });
      if (up.ok && appState.activeConvId) {
        await apiFetch('/api/messages', {
          method: 'POST',
          body: {
            conversationId: appState.activeConvId,
            clientMsgId: crypto.randomUUID(),
            kind: 'media',
            body: 'Shared an image',
            attachmentAssetIds: [up.data.assetId],
          },
        });
        await loadActiveMessages(appState.activeConvId);
        render();
      } else {
        showToast(up.error?.message || 'Image upload failed');
      }
    };
    reader.readAsDataURL(file);
  } else if (t.id === 'frencam-file-input' && t instanceof HTMLInputElement && t.files?.[0]) {
    const reader = new FileReader();
    reader.onload = () => {
      appState.capturedDataUrl = String(reader.result || '');
      paintFrenCamCanvas();
    };
    reader.readAsDataURL(t.files[0]);
  }
});

let usernameCheckDebounce = null;
document.addEventListener('input', (e) => {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return;
  if (t.id === 'reg-username' && t instanceof HTMLInputElement) {
    clearTimeout(usernameCheckDebounce);
    usernameCheckDebounce = setTimeout(async () => {
      const hint = document.getElementById('username-hint');
      if (!hint) return;
      const r = await apiFetch(`/api/auth/username-check?username=${encodeURIComponent(t.value)}`);
      if (r.ok && r.data.available) {
        hint.textContent = `✓ @${r.data.normalized} is available`;
        hint.style.color = 'var(--accent-violet)';
      } else {
        hint.textContent = `✕ Unavailable (${r.data?.reason || 'invalid'})`;
        hint.style.color = 'var(--accent-coral)';
      }
    }, 180);
  } else if (t.id === 'chat-message-input' && appState.activeConvId) {
    sendTypingSignal(appState.activeConvId, Boolean(t.value));
  } else if (t.id === 'frencam-caption-input' && t instanceof HTMLInputElement) {
    appState.camCaption = t.value;
    paintFrenCamCanvas();
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement)) return;
  e.preventDefault();

  if (form.id === 'signup-form') {
    const fd = new FormData(form);
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: fd.get('firstName'),
        lastName: fd.get('lastName'),
        displayName: fd.get('displayName'),
        dateOfBirth: fd.get('dateOfBirth'),
        username: fd.get('username'),
        email: fd.get('email'),
        password: fd.get('password'),
        acceptedTerms: fd.get('acceptedTerms') === 'on',
        acknowledgedPrivacy: fd.get('acknowledgedPrivacy') === 'on',
      },
    });
    if (res.ok) {
      await refreshMe();
      navigate('/onboarding');
    } else {
      const errBox = document.getElementById('signup-error');
      if (errBox) {
        errBox.textContent = res.error?.message || 'Registration failed';
        errBox.style.display = 'block';
        errBox.hidden = false;
      }
    }
  } else if (form.id === 'login-form') {
    const fd = new FormData(form);
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { identifier: fd.get('identifier'), password: fd.get('password') },
    });
    if (res.ok) {
      await refreshMe();
      await Promise.all([refreshConversations(), refreshMomentsAndMemz(), refreshPhase2Data()]);
      navigate('/app');
    } else {
      const errBox = document.getElementById('login-error');
      if (errBox) {
        errBox.textContent = res.error?.message || 'Sign in failed';
        errBox.style.display = 'block';
        errBox.hidden = false;
      }
    }
  } else if (form.id === 'onboarding-form') {
    const fd = new FormData(form);
    const interests = String(fd.get('interests') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await apiFetch('/api/me/profile', {
      method: 'PATCH',
      body: {
        displayName: fd.get('displayName'),
        bio: fd.get('bio'),
        vibePreset: fd.get('vibePreset'),
        interests,
        onboardingStep: 10,
        completeOnboarding: true,
      },
    });
    await refreshMe();
    await refreshConversations();
    await refreshPhase2Data();
    navigate('/app');
  } else if (form.id === 'user-search-form') {
    const inp = document.getElementById('user-search-input');
    appState.searchQuery = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    const res = await apiFetch(`/api/users/search?q=${encodeURIComponent(appState.searchQuery)}`);
    if (res.ok) {
      appState.searchResults = res.data.users || [];
      render();
    }
  } else if (form.id === 'global-search-form') {
    const inp = document.getElementById('global-search-input');
    appState.globalSearchQuery = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    const res = await apiFetch(`/api/search?q=${encodeURIComponent(appState.globalSearchQuery)}`);
    if (res.ok) {
      appState.globalSearchData = res.data;
      render();
    }
  } else if (form.id === 'social-post-form') {
    const bodyInp = document.getElementById('social-post-body');
    const visSel = document.getElementById('social-post-vis');
    const commSel = document.getElementById('social-post-community');
    const body = bodyInp instanceof HTMLTextAreaElement ? bodyInp.value.trim() : '';
    const visibility = visSel instanceof HTMLSelectElement ? visSel.value : 'friends';
    const communityId =
      commSel instanceof HTMLSelectElement && commSel.value ? commSel.value : undefined;
    if (!body) return;
    const res = await apiFetch('/api/posts', {
      method: 'POST',
      body: { body, visibility, communityId },
    });
    if (res.ok) {
      await refreshMomentsAndMemz();
      showToast('Published post to feed!');
      render();
    }
  } else if (form.id === 'loop-post-form') {
    const bodyInp = document.getElementById('loop-post-body');
    const topicSel = document.getElementById('loop-post-topic');
    const visSel = document.getElementById('loop-post-vis');
    const body = bodyInp instanceof HTMLTextAreaElement ? bodyInp.value.trim() : '';
    const topicSlug = topicSel instanceof HTMLSelectElement ? topicSel.value : 'general';
    const visibility = visSel instanceof HTMLSelectElement ? visSel.value : 'public';
    if (!body) return;
    const res = await apiFetch('/api/scoped-posts', {
      method: 'POST',
      body: { scopeType: 'loop', body, topicSlug, visibility },
    });
    if (res.ok) {
      await refreshMomentsAndMemz();
      showToast('Published to The Loop!');
      render();
    }
  } else if (form.id === 'create-crew-form') {
    const nameInp = document.getElementById('crew-name-input');
    const descInp = document.getElementById('crew-desc-input');
    const catSel = document.getElementById('crew-cat-select');
    const visSel = document.getElementById('crew-vis-select');
    const res = await apiFetch('/api/crews', {
      method: 'POST',
      body: {
        name: nameInp instanceof HTMLInputElement ? nameInp.value.trim() : '',
        description: descInp instanceof HTMLInputElement ? descInp.value.trim() : '',
        category: catSel instanceof HTMLSelectElement ? catSel.value : 'Lifestyle',
        visibility: visSel instanceof HTMLSelectElement ? visSel.value : 'private',
      },
    });
    if (res.ok) {
      appState.activeCrewId = res.data.id;
      await refreshPhase2Data();
      showToast(`Created Crew "${res.data.name}" (${res.data.visibility})!`);
      render();
    } else {
      showToast(res.error?.message || 'Could not create Crew');
    }
  } else if (form.id === 'crew-invite-form') {
    const crewId = form.getAttribute('data-crew-id') || '';
    const inp = document.getElementById('crew-invite-input');
    const targetUsernameOrId = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    if (!crewId || !targetUsernameOrId) return;
    const res = await apiFetch(`/api/crews/${encodeURIComponent(crewId)}/membership`, {
      method: 'POST',
      body: { action: 'invite', targetUsernameOrId },
    });
    if (res.ok) {
      await refreshPhase2Data();
      showToast(`Invited ${targetUsernameOrId} to Crew!`);
      render();
    } else {
      showToast(res.error?.message || 'Invite failed');
    }
  } else if (form.id === 'crew-post-form') {
    const crewId = form.getAttribute('data-crew-id') || '';
    const inp = document.getElementById('crew-post-body');
    const body = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    if (!crewId || !body) return;
    const res = await apiFetch('/api/scoped-posts', {
      method: 'POST',
      body: { scopeType: 'crew', scopeId: crewId, body, visibility: 'crew' },
    });
    if (res.ok) {
      await refreshPhase2Data();
      showToast('Published OP-controlled post to Crew!');
      render();
    }
  } else if (form.id === 'create-thread-form') {
    const scopeType = form.getAttribute('data-scope-type') || 'crew';
    const scopeId = form.getAttribute('data-scope-id') || '';
    const titleInp = document.getElementById('thread-title-input');
    const msgInp = document.getElementById('thread-msg-input');
    const res = await apiFetch('/api/threads', {
      method: 'POST',
      body: {
        scopeType,
        scopeId,
        title: titleInp instanceof HTMLInputElement ? titleInp.value.trim() : '',
        initialMessage: msgInp instanceof HTMLInputElement ? msgInp.value.trim() : '',
      },
    });
    if (res.ok) {
      await refreshPhase2Data();
      showToast('Created focused discussion Thread!');
      render();
    }
  } else if (form.id === 'create-sidequest-form') {
    const parentSel = document.getElementById('sq-parent-crew-select');
    const nameInp = document.getElementById('sq-name-input');
    const purpInp = document.getElementById('sq-purpose-input');
    const invInp = document.getElementById('sq-invite-input');
    const inviteUsernamesOrIds =
      invInp instanceof HTMLInputElement
        ? invInp.value
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const res = await apiFetch('/api/sidequests', {
      method: 'POST',
      body: {
        parentCrewId: parentSel instanceof HTMLSelectElement ? parentSel.value : '',
        name: nameInp instanceof HTMLInputElement ? nameInp.value.trim() : '',
        purpose: purpInp instanceof HTMLInputElement ? purpInp.value.trim() : '',
        inviteUsernamesOrIds,
      },
    });
    if (res.ok) {
      appState.activeSideQuestId = res.data.id;
      await refreshPhase2Data();
      showToast('Launched invite-only SideQuest (Parent Crew Lead excluded unless invited)!');
      render();
    } else {
      showToast(res.error?.message || 'Could not launch SideQuest');
    }
  } else if (form.id === 'sq-post-form') {
    const sqId = form.getAttribute('data-sq-id') || '';
    const inp = document.getElementById('sq-post-body');
    const body = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    if (!sqId || !body) return;
    const res = await apiFetch('/api/scoped-posts', {
      method: 'POST',
      body: { scopeType: 'sidequest', scopeId: sqId, body, visibility: 'sidequest' },
    });
    if (res.ok) {
      await refreshPhase2Data();
      showToast('Posted privately inside SideQuest!');
      render();
    }
  } else if (form.id === 'op-share-request-form') {
    const postId = form.getAttribute('data-post-id') || '';
    const destSel = document.getElementById('share-dest-select');
    const noteInp = document.getElementById('share-note-input');
    const rawDest = destSel instanceof HTMLSelectElement ? destSel.value : 'loop_public:loop';
    const [destinationType, destinationId] = rawDest.split(':');
    const res = await apiFetch('/api/sharing/request', {
      method: 'POST',
      body: {
        postId,
        destinationType,
        destinationId,
        note: noteInp instanceof HTMLInputElement ? noteInp.value.trim() : '',
      },
    });
    if (res.ok) {
      closeModal();
      await refreshPhase2Data();
      await refreshMe();
      showToast(
        res.data.status === 'pending_op_approval'
          ? 'OP Sharing Permission Request sent — locked until OP approves!'
          : 'Shared immediately (you are the OP)!',
      );
      render();
    } else {
      showToast(res.error?.message || 'Sharing request rejected');
    }
  } else if (form.id === 'create-spark-form') {
    const titleInp = document.getElementById('spark-title-input');
    const promptInp = document.getElementById('spark-prompt-input');
    const actSel = document.getElementById('spark-activity-select');
    const visSel = document.getElementById('spark-vis-select');
    const pollsInp = document.getElementById('spark-polls-input');
    const pollOptions =
      pollsInp instanceof HTMLInputElement
        ? pollsInp.value
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const res = await apiFetch('/api/sparks', {
      method: 'POST',
      body: {
        title: titleInp instanceof HTMLInputElement ? titleInp.value.trim() : '',
        prompt: promptInp instanceof HTMLInputElement ? promptInp.value.trim() : '',
        activityType: actSel instanceof HTMLSelectElement ? actSel.value : 'hangout',
        visibility: visSel instanceof HTMLSelectElement ? visSel.value : 'request_to_join',
        pollOptions,
      },
    });
    if (res.ok) {
      appState.activeSparkId = res.data.id;
      await refreshPhase2Data();
      showToast('⚡ Created new Spark!');
      render();
    }
  } else if (form.id === 'spark-message-form') {
    const sparkId = form.getAttribute('data-spark-id') || '';
    const msgInp = document.getElementById('spark-msg-input');
    const voteSel = document.getElementById('spark-vote-select');
    const res = await apiFetch(`/api/sparks/${encodeURIComponent(sparkId)}/messages`, {
      method: 'POST',
      body: {
        body: msgInp instanceof HTMLInputElement ? msgInp.value.trim() : '',
        voteOption:
          voteSel instanceof HTMLSelectElement && voteSel.value ? voteSel.value : undefined,
      },
    });
    if (res.ok) {
      await refreshPhase2Data();
      render();
    }
  } else if (form.id === 'vibe-check-detect-form') {
    const inp = document.getElementById('vibe-check-detect-input');
    appState.vibeCheckSampleText = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    const res = await apiFetch('/api/vibe-check/detect', {
      method: 'POST',
      body: { text: appState.vibeCheckSampleText },
    });
    if (res.ok) {
      appState.vibeCheckDetected = res.data.matches || [];
      render();
    }
  } else if (form.id === 'vibe-check-search-form') {
    const inp = document.getElementById('vibe-check-search-input');
    appState.vibeCheckQuery = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    await refreshPhase2Data();
    render();
  } else if (form.id === 'vibe-check-suggest-form') {
    const termInp = document.getElementById('vc-suggest-term');
    const meanInp = document.getElementById('vc-suggest-meaning');
    const res = await apiFetch('/api/vibe-check/suggest', {
      method: 'POST',
      body: {
        term: termInp instanceof HTMLInputElement ? termInp.value.trim() : '',
        meaning: meanInp instanceof HTMLInputElement ? meanInp.value.trim() : '',
      },
    });
    if (res.ok) {
      showToast('Submitted new expression to Vibe Check!');
      render();
    }
  } else if (form.classList.contains('post-comment-form')) {
    const postId = form.getAttribute('data-post-id');
    const inp = form.querySelector('.post-comment-input');
    const body = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    if (!body || !postId) return;
    const res = await apiFetch('/api/posts/mutate', {
      method: 'POST',
      body: { postId, action: { type: 'comment', body } },
    });
    if (res.ok) {
      await refreshMomentsAndMemz();
      render();
    }
  } else if (form.id === 'chat-composer-form') {
    const inp = document.getElementById('chat-message-input');
    const text = inp instanceof HTMLInputElement ? inp.value.trim() : '';
    if (!text || !appState.activeConvId) return;
    inp.value = '';
    sendTypingSignal(appState.activeConvId, false);
    const res = await apiFetch('/api/messages', {
      method: 'POST',
      body: {
        conversationId: appState.activeConvId,
        clientMsgId: crypto.randomUUID(),
        kind: 'text',
        body: text,
      },
    });
    if (res.ok) {
      await loadActiveMessages(appState.activeConvId);
      await refreshConversations();
      render();
    } else {
      showToast(res.error?.message || 'Failed to send message');
    }
  } else if (form.id === 'quick-moment-form') {
    const capInp = document.getElementById('quick-moment-caption');
    const visSel = document.getElementById('quick-moment-vis');
    const caption = capInp instanceof HTMLInputElement ? capInp.value.trim() : '';
    const visibility = visSel instanceof HTMLSelectElement ? visSel.value : 'friends';
    if (!caption) return;
    const res = await apiFetch('/api/moments', {
      method: 'POST',
      body: { caption, visibility },
    });
    if (res.ok) {
      await refreshMomentsAndMemz();
      showToast('Moment posted!');
      render();
    }
  } else if (form.id === 'profile-edit-form') {
    const fd = new FormData(form);
    const [res1, res2] = await Promise.all([
      apiFetch('/api/me/profile', {
        method: 'PATCH',
        body: {
          displayName: fd.get('displayName'),
          bio: fd.get('bio'),
          vibePreset: fd.get('vibePreset'),
          accentColor: fd.get('accentColor'),
        },
      }),
      apiFetch('/api/me/profile-vibes', {
        method: 'PATCH',
        body: {
          displayName: fd.get('displayName'),
          bio: fd.get('bio'),
          vibePreset: fd.get('vibePreset'),
          accentColor: fd.get('accentColor'),
          profileEmoji: fd.get('profileEmoji') || '⚡',
          favoriteMusic: fd.get('favoriteMusic') || '',
          hobbies: fd.get('hobbies') || '',
          favoriteGames: fd.get('favoriteGames') || '',
          fieldPrivacy: {
            music: fd.get('musicPrivacy') || 'friends',
          },
        },
      }),
    ]);
    if (res1.ok && res2.ok) {
      await refreshMe();
      showToast('Profile Vibes & Field-Level Privacy updated!');
      render();
    } else {
      showToast(res1.error?.message || res2.error?.message || 'Invalid profile fields');
    }
  } else if (form.id === 'privacy-settings-form') {
    const fd = new FormData(form);
    await apiFetch('/api/me/privacy', {
      method: 'PATCH',
      body: {
        profileVisibility: fd.get('profileVisibility'),
        whoCanRequest: fd.get('whoCanRequest'),
        showOnlineStatus: fd.get('showOnlineStatus') === 'on',
        sendReadReceipts: fd.get('sendReadReceipts') === 'on',
        sendTypingIndicators: fd.get('sendTypingIndicators') === 'on',
        hideNotificationPreviews: fd.get('hideNotificationPreviews') === 'on',
      },
    });
    await refreshMe();
    showToast('Privacy settings saved!');
    render();
  } else if (form.id === 'notification-settings-form') {
    const fd = new FormData(form);
    await apiFetch('/api/me/notifications', {
      method: 'PATCH',
      body: {
        pushEnabled: fd.get('pushEnabled') === 'on',
        messagesEnabled: fd.get('messagesEnabled') === 'on',
        friendRequestsEnabled: fd.get('friendRequestsEnabled') === 'on',
        momentsEnabled: fd.get('momentsEnabled') === 'on',
        dropsEnabled: fd.get('dropsEnabled') === 'on',
      },
    });
    await refreshMe();
    showToast('Notification categories saved!');
    render();
  } else if (form.id === 'create-frenzy-form') {
    const titleInp = document.getElementById('frenzy-title-input');
    const title = titleInp instanceof HTMLInputElement ? titleInp.value.trim() : '';
    const checks = Array.from(form.querySelectorAll('input[name="frenzyMember"]:checked'));
    const memberIds = checks
      .map((c) => (c instanceof HTMLInputElement ? c.value : ''))
      .filter(Boolean);
    const res = await apiFetch('/api/conversations/frenzy', {
      method: 'POST',
      body: { title, memberIds },
    });
    if (res.ok) {
      closeModal();
      await refreshConversations();
      await loadActiveMessages(res.data.conversationId);
      appState.activeTab = 'chats';
      showToast('Created Frenzy group!');
      render();
    }
  } else if (form.id === 'safety-report-form') {
    const catSel = document.getElementById('report-cat-select');
    const descInp = document.getElementById('report-desc-input');
    const res = await apiFetch('/api/safety/reports', {
      method: 'POST',
      body: {
        targetType: form.getAttribute('data-target-type') || 'account',
        targetId: form.getAttribute('data-target-id') || '',
        reportedUserId: form.getAttribute('data-reported-user') || undefined,
        category: catSel instanceof HTMLSelectElement ? catSel.value : 'other',
        description: descInp instanceof HTMLTextAreaElement ? descInp.value : '',
      },
    });
    if (res.ok) {
      closeModal();
      showToast('Report submitted & acknowledged — thank you for keeping Frens safe.');
    }
  }
});

window.addEventListener('popstate', () => {
  appState.route = window.location.pathname || '/';
  render();
});

window.addEventListener('online', () => {
  const b = document.getElementById('network-banner');
  if (b) b.hidden = true;
});
window.addEventListener('offline', () => {
  const b = document.getElementById('network-banner');
  if (b) b.hidden = false;
});

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (appState.themeMode === 'auto') applyTheme('auto', false);
  });
}

/* ==========================================================================
   INITIALIZATION & SERVICE WORKER REGISTRATION
   ========================================================================== */
async function boot() {
  applyTheme(appState.themeMode, false);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  const authed = await refreshMe();
  if (authed) {
    await Promise.all([
      refreshConversations(),
      refreshMomentsAndMemz(),
      refreshCalls(),
      refreshPhase2Data(),
    ]);
    if (appState.conversations[0] && !appState.activeConvId) {
      await loadActiveMessages(appState.conversations[0].id);
    }
    if (appState.route === '/' || appState.route === '/login' || appState.route === '/signup') {
      appState.route = '/app';
      window.history.replaceState({}, '', '/app');
    }
  }
  await render();
}

boot();
