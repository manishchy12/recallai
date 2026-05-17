/* ══════════════════════════════════════════════════════════
   RecallAI — Frontend
══════════════════════════════════════════════════════════ */

// ── State ──────────────────────────────────────────────────
const AppState = {
  user: null,          // { name, email, picture }
  videodb_key: null,
  use_case: null,      // 'gamer' | 'student' | 'worker' | 'creator'
  video_ids: [],       // active video IDs (1 or many)
  video_names: {},     // { id: name }
  conversation_history: [],
  is_demo: false,
  config: {},
  dashboard_loaded: false,
  last_shot_players: {},
  selected_video_ids: [],  // library multi-select
};

// ── Use Case Config ────────────────────────────────────────
const USE_CASES = {
  gamer: {
    label: "Gaming",
    emoji: "🎮",
    quick_queries: ["What were my best moments?", "When did I die most?", "Find the funniest clip", "How was my overall performance?"],
  },
  student: {
    label: "Study Session",
    emoji: "📚",
    quick_queries: ["What topics did I cover?", "Where did I struggle most?", "Summarize my session", "What should I review?"],
  },
  worker: {
    label: "Work Session",
    emoji: "💼",
    quick_queries: ["What did I accomplish today?", "What were my blockers?", "Show key decisions", "How was my focus?"],
  },
  creator: {
    label: "Content Creation",
    emoji: "🎬",
    quick_queries: ["Find my best take", "What moments are clip-worthy?", "Find the funniest bit", "Best thumbnail moment?"],
  },
};

// ── Demo Mock Data ─────────────────────────────────────────
const DEMO_DATA = {
  dashboard: {
    metrics: [
      { label: "Kill/Death Ratio", value: "2.8x", sub: "Above average performance" },
      { label: "Best Kill Streak", value: "7 kills", sub: "Peak at 41:52" },
      { label: "Session Length", value: "47 min", sub: "3 full rounds" },
      { label: "Shot Accuracy", value: "68%", sub: "Strong headshot rate" },
    ],
    moments: [
      { time: "12:34", text: "Epic 1v3 clutch with only a pistol — pure composure under pressure", tag: "Clutch" },
      { time: "28:15", text: "Fell off the map while doing a victory emote after a kill", tag: "Funny" },
      { time: "41:52", text: "7-kill streak peak — flanking maneuver caught the whole team off guard", tag: "Peak" },
    ],
    activityLevels: [20, 35, 55, 70, 85, 95, 82, 60, 73, 90, 88, 72, 58, 44, 76, 85],
  },
  responses: [
    {
      keywords: ["best moment", "highlight", "clutch", "best"],
      reply: "🎮 **Your top moments this session:**\n\n• **[12:34]** — Insane 1v3 clutch with 12 HP and only a pistol. You outplayed all three enemies back-to-back. This is your clip of the session.\n• **[41:52]** — 7-kill streak peak. Perfect high-ground positioning, you capitalized on every mistake.\n• **[28:15]** — OK this one's more funny than 'best' — you fell off the map while emoting after a kill 😂\n\nOverall solid session. KD of 2.8 is well above average!",
      timestamps: ["12:34", "41:52", "28:15"],
    },
    {
      keywords: ["die", "death", "worst", "bad", "mistake"],
      reply: "Looking at your deaths this session:\n\n• **[05:22]** — Pushed a 1v3 too early, got caught in crossfire\n• **[18:47]** — Flanked from behind while focused on the objective\n• **[28:15]** — The map fall 😂 mid-celebration\n• **[35:10]** — Low ammo, should've reloaded behind cover first\n\n**Pattern:** You're getting flanked from behind 3 times. Consider checking your six more often during kill streaks!",
      timestamps: ["05:22", "18:47", "28:15", "35:10"],
    },
    {
      keywords: ["performance", "stats", "overall", "how"],
      reply: "**Session Breakdown:**\n\n📊 **Stats**\n• KD Ratio: 2.8x 🔥\n• Best Streak: 7 kills at [41:52]\n• Session: 47 min, 3 rounds\n• Accuracy: ~68%\n\n💪 **Strengths**\n• Clutch plays under pressure ([12:34])\n• Positioning in rounds 1 and 3\n\n⚠️ **Watch out for**\n• Flank awareness on streaks\n• Round 2 had sloppy rotations\n\nOverall: great session, top 15% of your recent games!",
      timestamps: ["41:52", "12:34"],
    },
    {
      keywords: ["funny", "clip", "entertaining", "funniest"],
      reply: "😂 **Funniest moments:**\n\n1. **[28:15]** — THE map fall. You got a kill, started emoting, slowly walked backwards off the edge. The mic reaction is priceless.\n\n2. **[15:33]** — Grenade that bounced back and nearly killed you. You can hear yourself going 'no no NO' on mic.\n\n3. **[39:20]** — Teammate ran in front of your shot three times in a row.\n\nThe [28:15] fall is going straight to the clip reel. Pure content gold. 🏆",
      timestamps: ["28:15", "15:33", "39:20"],
    },
  ],
  default_reply: {
    reply: "🎮 I analyzed your gaming session and found some interesting patterns!\n\n• Your peak performance was around **[41:52]** with a 7-kill streak\n• The clutch moment at **[12:34]** shows great composure under pressure\n• Overall KD of 2.8x — solid session!\n\nAsk me about specific moments, your best plays, deaths, or overall performance for deeper insights.",
    timestamps: ["41:52", "12:34"],
  },
};

// ── Google SSO State ───────────────────────────────────────
let gsiReady = false;
let configFetched = false;

window.onGoogleLibraryLoad = () => {
  gsiReady = true;
  if (configFetched) initGoogleSSO();
};

// ══════════════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════════════
async function init() {
  try {
    const res = await fetch('/api/config');
    if (res.ok) AppState.config = await res.json();
  } catch { AppState.config = {}; }
  configFetched = true;
  if (gsiReady) initGoogleSSO();

  // Restore session from localStorage
  const savedUser     = safeParseJSON(localStorage.getItem('recallai_user'));
  const savedKey      = localStorage.getItem('recallai_videodb_key');
  const savedUC       = localStorage.getItem('recallai_use_case');
  const savedHistory  = safeParseJSON(localStorage.getItem('recallai_conversation'));

  // Multi-video IDs (new format)
  let savedVideoIds   = safeParseJSON(localStorage.getItem('recallai_video_ids'));
  let savedVideoNames = safeParseJSON(localStorage.getItem('recallai_video_names')) || {};

  // Backward compat: single video_id
  if (!savedVideoIds) {
    const legacy = localStorage.getItem('recallai_video_id');
    if (legacy) {
      savedVideoIds = [legacy];
      savedVideoNames = { [legacy]: localStorage.getItem('recallai_video_name') || legacy };
    }
  }

  if (savedUser) {
    AppState.user = savedUser;
    setUserUI(savedUser);
    showNavbar();

    if (savedKey) {
      AppState.videodb_key = savedKey;
      document.getElementById('videodb-key').value = savedKey;
    }
    if (savedUC) {
      AppState.use_case = savedUC;
      selectUseCase(savedUC);
    }

    // Full session: restore workspace
    if (savedKey && savedUC && savedVideoIds && savedVideoIds.length) {
      AppState.video_ids = savedVideoIds;
      AppState.video_names = savedVideoNames;
      AppState.conversation_history = Array.isArray(savedHistory) ? savedHistory : [];
      _updateWorkspaceBadge();
      setupQuickQueries();
      restoreConversation();
      showScreen('screen-workspace');
    } else if (savedKey && savedUC) {
      showScreen('screen-library');
      updateLibraryPill();
      loadLibrary();
    } else {
      showScreen('screen-setup');
    }
  } else {
    showScreen('screen-login');
  }
}

function restoreConversation() {
  const area = document.getElementById('messages-area');
  area.innerHTML = '';
  if (!AppState.conversation_history.length) {
    showWelcomeMessage();
    return;
  }
  AppState.conversation_history.forEach(msg => {
    if (msg.role === 'user') {
      addMessage('user', msg.content);
    } else if (msg.role === 'assistant') {
      addMessage('assistant', msg.content, msg.timestamps || []);
    }
  });
}

// ══════════════════════════════════════════════════════════
// SCREEN MANAGEMENT
// ══════════════════════════════════════════════════════════
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const screen = document.getElementById(id);
  if (screen) screen.classList.add('active');
}

// ══════════════════════════════════════════════════════════
// NAVBAR
// ══════════════════════════════════════════════════════════
function showNavbar() {
  document.getElementById('navbar').classList.remove('hidden');
  document.body.classList.add('has-navbar');
}

function hideNavbar() {
  document.getElementById('navbar').classList.add('hidden');
  document.body.classList.remove('has-navbar');
}

function setUserUI(user) {
  const avatar = document.getElementById('user-avatar');
  const nameEl = document.getElementById('user-name');
  if (user.picture) { avatar.src = user.picture; avatar.style.display = 'block'; }
  if (nameEl) nameEl.textContent = user.name || user.email || '';
}

// ══════════════════════════════════════════════════════════
// AUTH — Google SSO
// ══════════════════════════════════════════════════════════
function initGoogleSSO() {
  const clientId = AppState.config.google_client_id;
  if (!clientId) {
    document.getElementById('google-signin-container').innerHTML =
      '<p style="font-size:12px;color:var(--text-tertiary);text-align:center">Google sign-in not configured.<br>Use Demo Mode below.</p>';
    return;
  }
  try {
    google.accounts.id.initialize({ client_id: clientId, callback: handleGoogleLogin });
    google.accounts.id.renderButton(
      document.getElementById('google-signin-container'),
      { theme: 'outline', size: 'large', text: 'continue_with', width: 340 }
    );
  } catch (e) { console.error('GSI init failed:', e); }
}

function handleGoogleLogin(response) {
  try {
    const payload = JSON.parse(atob(response.credential.split('.')[1]));
    const user = { name: payload.name, email: payload.email, picture: payload.picture };
    AppState.user = user;
    localStorage.setItem('recallai_user', JSON.stringify(user));
    setUserUI(user);
    showNavbar();
    showScreen('screen-setup');
    showToast(`Welcome, ${user.name}!`, 'success');
  } catch { showToast('Login failed. Try Demo Mode.', 'error'); }
}

function logout() {
  AppState.user = null; AppState.videodb_key = null; AppState.use_case = null;
  AppState.video_ids = []; AppState.video_names = {};
  AppState.conversation_history = []; AppState.is_demo = false;
  AppState.selected_video_ids = [];
  ['recallai_user','recallai_videodb_key','recallai_use_case',
   'recallai_video_id','recallai_video_name','recallai_conversation',
   'recallai_video_ids','recallai_video_names'].forEach(k => localStorage.removeItem(k));
  hideNavbar();
  showScreen('screen-login');
  if (gsiReady && AppState.config.google_client_id) {
    try { google.accounts.id.disableAutoSelect(); } catch {}
  }
}

// ── Demo Mode ──────────────────────────────────────────────
function enableDemoMode() {
  const demoUser = { name: 'Demo Player', email: 'demo@recallai.app', picture: '' };
  AppState.user = demoUser;
  AppState.is_demo = true;
  AppState.videodb_key = 'demo_key';
  AppState.use_case = 'gamer';
  AppState.video_ids = ['DEMO_VIDEO'];
  AppState.video_names = { DEMO_VIDEO: 'Demo Gaming Session' };

  localStorage.setItem('recallai_user', JSON.stringify(demoUser));
  setUserUI(demoUser);
  showNavbar();
  loadWorkspace(['DEMO_VIDEO'], { DEMO_VIDEO: 'Demo Gaming Session' });
  showToast('Demo mode activated — sample gaming session loaded', 'info');
}

// ══════════════════════════════════════════════════════════
// SETUP SCREEN
// ══════════════════════════════════════════════════════════
function selectUseCase(id) {
  document.querySelectorAll('.use-case-card').forEach(c => c.classList.remove('selected'));
  const card = document.querySelector(`.use-case-card[data-id="${id}"]`);
  if (card) card.classList.add('selected');
  AppState.use_case = id;
  checkSetupReady();
}

function checkSetupReady() {
  const key = document.getElementById('videodb-key').value.trim();
  const hasUC = !!AppState.use_case;
  const hasKey = AppState.is_demo || key.length > 0;
  document.getElementById('continue-btn').disabled = !(hasKey && hasUC);
}

function saveSetup() {
  const key = document.getElementById('videodb-key').value.trim();
  if (!key && !AppState.is_demo) { showToast('Please enter your VideoDB API key', 'warning'); return; }
  if (!AppState.use_case) { showToast('Please select a use case', 'warning'); return; }

  AppState.videodb_key = key || AppState.videodb_key;
  if (key) AppState.is_demo = false;
  localStorage.setItem('recallai_videodb_key', AppState.videodb_key);
  localStorage.setItem('recallai_use_case', AppState.use_case);

  showScreen('screen-library');
  updateLibraryPill();
  loadLibrary();
}

// ══════════════════════════════════════════════════════════
// LIBRARY SCREEN
// ══════════════════════════════════════════════════════════
function updateLibraryPill() {
  const uc = USE_CASES[AppState.use_case] || USE_CASES.gamer;
  const pill = document.getElementById('lib-uc-pill');
  if (pill) pill.textContent = `${uc.emoji} ${uc.label}`;
}

async function loadLibrary() {
  const loading = document.getElementById('lib-loading');
  const empty   = document.getElementById('lib-empty');
  const grid    = document.getElementById('lib-grid');

  loading.classList.remove('hidden');
  empty.classList.add('hidden');
  grid.classList.add('hidden');
  grid.innerHTML = '';

  // Reset selection
  AppState.selected_video_ids = [];
  document.getElementById('selection-bar').classList.add('hidden');

  if (AppState.is_demo) {
    loading.classList.add('hidden');
    empty.classList.remove('hidden');
    return;
  }

  if (!AppState.videodb_key) {
    loading.classList.add('hidden');
    empty.classList.remove('hidden');
    return;
  }

  try {
    const res = await fetch(`/api/proxy/videodb/list?videodb_key=${encodeURIComponent(AppState.videodb_key)}`);
    if (!res.ok) throw new Error('Failed to load library');
    const data = await res.json();
    const videos = data.videos || [];

    loading.classList.add('hidden');

    if (!videos.length) {
      empty.classList.remove('hidden');
      return;
    }

    renderLibraryGrid(videos);
    grid.classList.remove('hidden');
  } catch (e) {
    loading.classList.add('hidden');
    empty.classList.remove('hidden');
    showToast('Could not load library: ' + e.message, 'error');
  }
}

function renderLibraryGrid(videos) {
  const grid = document.getElementById('lib-grid');
  grid.innerHTML = '';

  videos.forEach(v => {
    // Get stored metadata (use_case, name override)
    const meta = safeParseJSON(localStorage.getItem(`recallai_video_meta_${v.id}`)) || {};
    const useCase = meta.use_case || AppState.use_case || 'default';
    const name = meta.name || v.name || v.id;
    const uc = USE_CASES[useCase];
    const emoji = uc ? uc.emoji : '🎬';
    const ucLabel = uc ? uc.label : 'Video';
    const colorClass = `vc-color-${useCase}`;

    // Format date
    const dateStr = _formatDate(v.created_at || meta.indexed_at);

    const card = document.createElement('div');
    card.className = 'lib-video-card';
    card.dataset.id = v.id;
    card.innerHTML = `
      <div class="vc-header ${colorClass}">
        <label class="vc-check-wrap" onclick="event.stopPropagation()">
          <input type="checkbox" class="video-checkbox" id="check-${escapeAttr(v.id)}"
                 onchange="toggleVideoSelection('${escapeAttr(v.id)}')">
        </label>
        <span class="vc-emoji">${emoji}</span>
      </div>
      <div class="vc-body">
        <div class="vc-name" title="${escapeHTML(name)}">${escapeHTML(name)}</div>
        <div class="vc-date">${escapeHTML(dateStr)}</div>
        <div class="vc-footer">
          <span class="vc-uc-label">${escapeHTML(ucLabel)}</span>
          <button class="vc-open-btn" onclick="event.stopPropagation(); openVideoSolo('${escapeAttr(v.id)}', '${escapeAttr(name)}')">
            Open <i class="ti ti-arrow-right"></i>
          </button>
        </div>
      </div>
    `;
    card.addEventListener('click', () => {
      // Single-click on card body selects/deselects
      toggleVideoSelection(v.id);
    });
    grid.appendChild(card);
  });
}

function _formatDate(raw) {
  if (!raw) return 'Recently added';
  try {
    const d = new Date(typeof raw === 'number' ? raw : raw);
    if (isNaN(d)) return 'Recently added';
    const now = new Date();
    const diff = Math.floor((now - d) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff/3600)}h ago`;
    if (diff < 604800) return `${Math.floor(diff/86400)}d ago`;
    return d.toLocaleDateString();
  } catch { return 'Recently added'; }
}

// ── Multi-select ───────────────────────────────────────────
function toggleVideoSelection(videoId) {
  const idx = AppState.selected_video_ids.indexOf(videoId);
  if (idx >= 0) {
    AppState.selected_video_ids.splice(idx, 1);
  } else {
    AppState.selected_video_ids.push(videoId);
  }
  const isNowSelected = idx < 0;

  // Update card style
  const card = document.querySelector(`.lib-video-card[data-id="${videoId}"]`);
  if (card) card.classList.toggle('selected', isNowSelected);

  // Update checkbox
  const cb = document.getElementById(`check-${videoId}`);
  if (cb) cb.checked = isNowSelected;

  updateSelectionBar();
}

function updateSelectionBar() {
  const bar = document.getElementById('selection-bar');
  const count = AppState.selected_video_ids.length;
  if (count === 0) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  document.getElementById('sel-count').textContent = `${count} selected`;
  document.getElementById('sel-chat-label').textContent =
    count === 1 ? 'Chat with 1 video' : `Chat with ${count} videos`;
}

function clearSelection() {
  AppState.selected_video_ids = [];
  document.querySelectorAll('.lib-video-card').forEach(c => c.classList.remove('selected'));
  document.querySelectorAll('.video-checkbox').forEach(cb => { cb.checked = false; });
  updateSelectionBar();
}

function chatWithSelected() {
  const ids = [...AppState.selected_video_ids];
  if (!ids.length) return;
  const names = {};
  ids.forEach(id => {
    const meta = safeParseJSON(localStorage.getItem(`recallai_video_meta_${id}`));
    names[id] = meta?.name || id;
  });
  clearSelection();
  loadWorkspace(ids, names);
}

function openVideoSolo(videoId, name) {
  const names = {};
  names[videoId] = name;
  loadWorkspace([videoId], names);
}

// ── Add Video Modal ────────────────────────────────────────
function openAddVideoModal() {
  document.getElementById('add-video-modal').classList.remove('hidden');
  switchTab('upload');
  // Reset upload form
  document.getElementById('upload-zone').classList.remove('hidden');
  document.getElementById('upload-progress').classList.add('hidden');
}

function closeAddVideoModal() {
  document.getElementById('add-video-modal').classList.add('hidden');
  // Reset record UI
  document.getElementById('record-idle').classList.remove('hidden');
  document.getElementById('record-active').classList.add('hidden');
  // Reset focus mode UI only when not actively in a focus session
  if (!FocusState.sessionId) {
    document.getElementById('focus-mode-enabled').checked = false;
    document.getElementById('focus-goal-wrap').classList.add('hidden');
    document.getElementById('focus-goal').value = '';
    FocusState.enabled = false;
  }
}

function handleModalBackdropClick(e) {
  if (e.target.id === 'add-video-modal') closeAddVideoModal();
}

// ══════════════════════════════════════════════════════════
// TABS (shared between modal and legacy session screen)
// ══════════════════════════════════════════════════════════
function switchTab(tab) {
  document.querySelectorAll('.session-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));
  document.getElementById(`tab-${tab}`)?.classList.add('active');
  document.getElementById(`tab-content-${tab}`)?.classList.remove('hidden');
}

// ══════════════════════════════════════════════════════════
// FOCUS MODE  (VideoDB RTStream-based)
// ══════════════════════════════════════════════════════════
const FocusState = {
  enabled: false,
  goal: '',
  sessionId: null,
  eventSource: null,
  segmentMediaRecorder: null,
  segmentChunks: [],
  segmentNumber: 0,
  segmentInterval: null,
  lastUploadPromise: null,
  focusVideoIds: [],
  lastStatus: 'ok',
};

function toggleFocusMode(enabled) {
  FocusState.enabled = enabled;
  document.getElementById('focus-goal-wrap').classList.toggle('hidden', !enabled);
  if (enabled) {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
    document.getElementById('focus-goal').focus();
  }
}

async function startFocusSession(stream) {
  FocusState.goal = (document.getElementById('focus-goal')?.value || '').trim();
  if (!FocusState.goal) {
    showToast('Enter a goal to enable Focus Mode', 'warning');
    return false;
  }

  FocusState.sessionId = null;
  FocusState.segmentNumber = 0;
  FocusState.focusVideoIds = [];
  FocusState.lastUploadPromise = null;
  FocusState.lastStatus = 'ok';

  try {
    const res = await fetch('/api/focus/session/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        goal: FocusState.goal,
        use_case: AppState.use_case || 'worker',
        videodb_key: AppState.videodb_key,
      }),
    });
    if (!res.ok) throw new Error('Could not start focus session');
    const data = await res.json();
    FocusState.sessionId = data.session_id;
  } catch (e) {
    showToast('Focus session failed to start: ' + e.message, 'error');
    return false;
  }

  // Open SSE connection for real-time focus updates
  FocusState.eventSource = new EventSource(`/api/focus/session/${FocusState.sessionId}/events`);
  FocusState.eventSource.onmessage = (e) => {
    try { handleFocusUpdate(JSON.parse(e.data)); } catch {}
  };
  FocusState.eventSource.onerror = () => console.warn('[FOCUS] SSE connection error');

  document.getElementById('focus-status-bar')?.classList.remove('hidden');
  _setModeBadge('segments');
  document.getElementById('focus-screen-hint')?.style.setProperty('display', 'block');
  setFocusStatus('checking', 'Monitoring — first analysis after 30s...');

  _startFocusSegment(stream);
  FocusState.segmentInterval = setInterval(() => _rotateFocusSegment(stream), 30000);
  return true;
}

async function stopFocusSession() {
  // Stop segment cycling (segments mode only)
  if (FocusState.segmentInterval) {
    clearInterval(FocusState.segmentInterval);
    FocusState.segmentInterval = null;
  }

  // Stop the recorder — in segments mode fires onstop → sets lastUploadPromise
  if (FocusState.segmentMediaRecorder?.state === 'recording') {
    FocusState.segmentMediaRecorder.stop();
  }

  // Wait for the final chunk/segment to finish uploading to backend
  if (FocusState.lastUploadPromise) {
    try { await FocusState.lastUploadPromise; } catch {}
  }

  // End session on backend and collect segment video IDs
  let videoIds = [];
  if (FocusState.sessionId) {
    try {
      const res = await fetch(`/api/focus/session/${FocusState.sessionId}/end`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        videoIds = data.video_ids || [];
      }
    } catch (e) {
      console.warn('[FOCUS] end session error:', e.message);
    }
  }

  // Close SSE
  if (FocusState.eventSource) {
    FocusState.eventSource.close();
    FocusState.eventSource = null;
  }

  document.getElementById('focus-status-bar')?.classList.add('hidden');
  document.getElementById('focus-screen-hint')?.style.setProperty('display', 'none');
  FocusState.sessionId = null;
  FocusState.focusVideoIds = videoIds;
  return videoIds;
}

function _startFocusSegment(stream) {
  const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find(t => MediaRecorder.isTypeSupported(t)) || 'video/webm';

  FocusState.segmentChunks = [];
  FocusState.segmentMediaRecorder = new MediaRecorder(stream, { mimeType });
  FocusState.segmentMediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) FocusState.segmentChunks.push(e.data);
  };
  FocusState.segmentMediaRecorder.onstop = () => {
    const chunks = [...FocusState.segmentChunks];
    const segNum = FocusState.segmentNumber++;
    if (chunks.length > 0 && FocusState.sessionId) {
      FocusState.lastUploadPromise = _uploadFocusSegment(chunks, segNum);
    }
  };
  FocusState.segmentMediaRecorder.start(1000);
}

function _rotateFocusSegment(stream) {
  if (FocusState.segmentMediaRecorder?.state === 'recording') {
    FocusState.segmentMediaRecorder.stop();
  }
  setTimeout(() => {
    if (FocusState.sessionId) _startFocusSegment(stream);
  }, 200);
}

async function _uploadFocusSegment(chunks, segNum) {
  const blob = new Blob(chunks, { type: 'video/webm' });
  if (blob.size < 50 * 1024) {
    console.log(`[FOCUS] segment ${segNum} too small (${blob.size} bytes), skipping`);
    return;
  }
  console.log(`[FOCUS] uploading segment ${segNum} (${(blob.size/1024/1024).toFixed(1)} MB)`);
  try {
    const res = await fetch(
      `/api/focus/session/${FocusState.sessionId}/chunk?chunk_num=${segNum}`,
      { method: 'POST', headers: { 'Content-Type': 'video/webm' }, body: blob },
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.warn(`[FOCUS] segment ${segNum} failed:`, err.detail || res.status);
    } else {
      const data = await res.json();
      console.log(`[FOCUS] segment ${segNum}:`, data.status);
    }
  } catch (e) {
    console.warn(`[FOCUS] segment ${segNum} error:`, e.message);
  }
}

function handleFocusUpdate(event) {
  if (event.type === 'heartbeat' || event.type === 'skip' || event.type === 'connected') return;

  if (event.type === 'error') {
    console.warn('[FOCUS] backend error:', event.message);
    setFocusStatus('ok', 'Monitoring... (analysis unavailable)');
    return;
  }
  if (event.type === 'focus_check') {
    const countEl = document.getElementById('focus-check-count');
    if (countEl) countEl.textContent = `check #${(event.chunk || 0) + 1}`;
    if (event.on_task) {
      FocusState.lastStatus = 'ok';
      setFocusStatus('ok', `On track · ${event.summary || 'Focused on goal'}`);
    } else {
      FocusState.lastStatus = 'distracted';
      setFocusStatus('distracted', `Off track · ${event.summary || 'Distracted'}`);
      if (event.suggestion) _sendFocusAlert(event.suggestion);
    }
  }
  if (event.type === 'session_ended') {
    FocusState.focusVideoIds = event.video_ids || [];
  }
}

function _setModeBadge(state) {
  const el = document.getElementById('focus-mode-badge');
  if (!el) return;
  const map = {
    connecting: ['badge-connecting', 'Connecting…'],
    rtstream:   ['badge-rtstream',   'RTStream ●'],
    segments:   ['badge-segments',   'Segments'],
  };
  const [cls, label] = map[state] || map.segments;
  el.className = `focus-mode-badge ${cls}`;
  el.textContent = label;
}

function setFocusStatus(status, label) {
  const dot = document.getElementById('focus-dot');
  const lbl = document.getElementById('focus-status-label');
  if (dot) dot.className = `focus-dot focus-${status}`;
  if (lbl) lbl.textContent = label;
}

function _sendFocusAlert(message) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = 'toast toast-focus show';
  toast.innerHTML = `<i class="ti ti-target"></i><span>🎯 ${escapeHTML(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 6000);

  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('RecallAI — Focus Alert 🎯', { body: message, tag: 'recallai-focus' });
  }
}

// ══════════════════════════════════════════════════════════
// SCREEN RECORDING
// ══════════════════════════════════════════════════════════
const RecordState = {
  mediaRecorder: null,
  chunks: [],
  startTime: null,
  timerInterval: null,
  totalBytes: 0,
};

async function startScreenRecording() {
  if (AppState.is_demo) {
    showToast('Screen recording requires a real VideoDB API key — go to Settings to add one.', 'warning');
    return;
  }
  if (!navigator.mediaDevices?.getDisplayMedia) {
    showToast('Screen recording is not supported in this browser. Use Chrome or Edge.', 'error');
    return;
  }

  try {
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 15, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: true,
    });

    const tracks = [...displayStream.getTracks()];
    if (document.getElementById('record-mic').checked) {
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micStream.getAudioTracks().forEach(t => tracks.push(t));
      } catch { /* mic denied — continue without */ }
    }

    const combinedStream = new MediaStream(tracks);
    const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find(t => MediaRecorder.isTypeSupported(t)) || 'video/webm';

    RecordState.chunks = [];
    RecordState.totalBytes = 0;
    RecordState.mediaRecorder = new MediaRecorder(combinedStream, { mimeType });

    RecordState.mediaRecorder.ondataavailable = e => {
      if (e.data.size > 0) {
        RecordState.chunks.push(e.data);
        RecordState.totalBytes += e.data.size;
        document.getElementById('record-size').textContent =
          `${(RecordState.totalBytes / 1024 / 1024).toFixed(1)} MB recorded`;
      }
    };

    RecordState.mediaRecorder.onstop = () => _finalizeRecording();

    displayStream.getVideoTracks()[0].onended = () => {
      if (RecordState.mediaRecorder?.state === 'recording') RecordState.mediaRecorder.stop();
    };

    RecordState.mediaRecorder.start(1000);
    RecordState.startTime = Date.now();

    RecordState.timerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - RecordState.startTime) / 1000);
      const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
      const s = String(elapsed % 60).padStart(2, '0');
      document.getElementById('record-timer').textContent = `${m}:${s}`;
    }, 500);

    document.getElementById('record-idle').classList.add('hidden');
    document.getElementById('record-active').classList.remove('hidden');

    // Start Focus Mode if enabled
    if (FocusState.enabled) {
      const started = await startFocusSession(combinedStream);
      if (!started) {
        document.getElementById('focus-mode-enabled').checked = false;
        FocusState.enabled = false;
      }
    }

  } catch (err) {
    if (err.name === 'NotAllowedError') showToast('Screen share permission denied.', 'warning');
    else showToast(`Recording failed: ${err.message}`, 'error');
  }
}

function stopScreenRecording() {
  // Stop focus segment cycling — session is properly ended in _finalizeRecording
  if (FocusState.segmentInterval) {
    clearInterval(FocusState.segmentInterval);
    FocusState.segmentInterval = null;
  }
  if (FocusState.segmentMediaRecorder?.state === 'recording') {
    FocusState.segmentMediaRecorder.stop();
  }
  if (RecordState.mediaRecorder && RecordState.mediaRecorder.state !== 'inactive') {
    RecordState.mediaRecorder.stop();
    RecordState.mediaRecorder.stream.getTracks().forEach(t => t.stop());
  }
}

async function _finalizeRecording() {
  clearInterval(RecordState.timerInterval);

  document.getElementById('record-idle').classList.remove('hidden');
  document.getElementById('record-active').classList.add('hidden');
  document.getElementById('record-timer').textContent = '00:00';
  document.getElementById('record-size').textContent = '0 MB recorded';

  if (RecordState.chunks.length === 0) { showToast('Recording was empty.', 'warning'); return; }

  const blob = new Blob(RecordState.chunks, { type: 'video/webm' });
  const duration = Math.floor((Date.now() - RecordState.startTime) / 1000);
  const m = String(Math.floor(duration / 60)).padStart(2, '0');
  const s = String(duration % 60).padStart(2, '0');
  const name = `recording-${new Date().toISOString().slice(0,10)}-${m}m${s}s`;

  // End the focus session and collect all segment video IDs
  let focusVideoIds = [];
  if (FocusState.enabled && FocusState.sessionId) {
    showToast('Finalizing focus session...', 'info');
    try {
      focusVideoIds = await stopFocusSession();
    } catch (e) {
      console.warn('[FOCUS] session stop error:', e.message);
    }
    if (focusVideoIds.length > 0) {
      showToast(`${focusVideoIds.length} focus segment(s) will be available in chat`, 'success');
    }
  }

  const file = new File([blob], `${name}.webm`, { type: 'video/webm' });
  showToast(`Recording complete (${(blob.size/1024/1024).toFixed(1)} MB). Uploading...`, 'info');

  switchTab('upload');
  processFile(file, focusVideoIds);
}

function triggerFileInput() { document.getElementById('file-input').click(); }

function handleDragOver(e) {
  e.preventDefault();
  document.getElementById('upload-zone').classList.add('drag-over');
}

function handleDragLeave() { document.getElementById('upload-zone').classList.remove('drag-over'); }

function handleDrop(e) {
  e.preventDefault();
  document.getElementById('upload-zone').classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) processFile(file);
}

function handleFileSelect(e) {
  const file = e.target.files[0];
  if (file) processFile(file);
}

function processFile(file, focusVideoIds = []) {
  if (AppState.is_demo) {
    showToast('Demo mode uses sample data. Enter a real VideoDB API key to upload videos.', 'warning');
    return;
  }
  const maxSize = 2 * 1024 * 1024 * 1024;
  if (file.size > maxSize) { showToast('File too large. Maximum size is 2GB.', 'error'); return; }
  const allowed = ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm', 'video/avi'];
  if (!file.type.startsWith('video/') && !allowed.includes(file.type)) {
    showToast('Please upload a video file (MP4, MOV, AVI, WebM)', 'warning');
    return;
  }
  startUpload(file, focusVideoIds);
}

async function startUpload(file, focusVideoIds = []) {
  document.getElementById('upload-zone').classList.add('hidden');
  const progressEl = document.getElementById('upload-progress');
  progressEl.classList.remove('hidden');

  setStep('upload', 'active');
  setProgressMsg(`Preparing upload for ${file.name}...`);
  setProgressFill(5);

  try {
    const name = file.name.replace(/\.[^/.]+$/, '');

    setProgressFill(10);
    setProgressMsg(`Uploading ${file.name} via VideoDB SDK...`);

    const uploadResult = await uploadRawFile(file, name, (pct) => {
      document.getElementById('upload-pct').textContent = `${pct}%`;
      setProgressFill(10 + pct * 0.6);
      if (pct === 100) {
        document.getElementById('progress-fill').classList.add('waiting');
        let elapsed = 0;
        const timer = setInterval(() => {
          elapsed++;
          document.getElementById('upload-pct').textContent = `Processing... ${elapsed}s`;
          setProgressMsg(`Uploading to VideoDB servers... ${elapsed}s elapsed (large files take 1-3 min)`);
        }, 1000);
        window._uploadTimer = timer;
      }
    });

    const videoId = (uploadResult.data || uploadResult).id;
    if (!videoId) throw new Error('No video ID returned after upload');

    clearInterval(window._uploadTimer);
    document.getElementById('progress-fill').classList.remove('waiting');
    setStep('upload', 'done');
    setStep('index', 'active');
    setProgressFill(96);
    setProgressMsg('Indexing speech + scenes — this may take 2-4 minutes...');

    await indexVideo(videoId);

    setStep('index', 'done');
    setStep('ready', 'active');
    setProgressFill(100);
    setProgressMsg('Ready! Launching workspace...');

    // Store video metadata
    localStorage.setItem(`recallai_video_meta_${videoId}`, JSON.stringify({
      id: videoId, name, use_case: AppState.use_case, indexed_at: Date.now(),
    }));

    // Merge focus segment IDs so the full session is chattable
    const allIds = [videoId, ...focusVideoIds];
    const allNames = { [videoId]: name };
    focusVideoIds.forEach((id, i) => { allNames[id] = `Focus segment ${i + 1}`; });

    await sleep(600);
    loadWorkspace(allIds, allNames);

  } catch (e) {
    setProgressMsg(`Error: ${e.message}`);
    showToast(e.message, 'error');
    document.getElementById('upload-zone').classList.remove('hidden');
    progressEl.classList.add('hidden');
  }
}

function uploadRawFile(file, name, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const params = new URLSearchParams({ videodb_key: AppState.videodb_key, name });
    xhr.open('POST', `/api/proxy/videodb/upload?${params}`);
    xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText)); }
        catch { reject(new Error('Invalid response from server')); }
      } else {
        let msg = `Upload failed (${xhr.status})`;
        try { msg = JSON.parse(xhr.responseText).detail || msg; } catch {}
        reject(new Error(msg));
      }
    });

    xhr.addEventListener('error', () => reject(new Error('Network error — check server is running')));
    xhr.timeout = 30 * 60 * 1000;
    xhr.addEventListener('timeout', () => reject(new Error('Upload timed out — try a shorter recording')));
    xhr.send(file);
  });
}

async function indexVideo(videoId) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10 * 60 * 1000);
  try {
    const res = await fetch('/api/proxy/videodb/index', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_id: videoId, videodb_key: AppState.videodb_key, use_case: AppState.use_case }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Indexing failed (${res.status})`);
    }
    return res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Indexing timed out — paste the Video ID directly to skip');
    throw e;
  } finally { clearTimeout(timeout); }
}

function useVideoId() {
  const id = document.getElementById('video-id-input').value.trim();
  if (!id) { showToast('Please enter a Video ID', 'warning'); return; }
  const names = { [id]: id };
  loadWorkspace([id], names);
}

// ══════════════════════════════════════════════════════════
// WORKSPACE
// ══════════════════════════════════════════════════════════
function loadWorkspace(videoIds, names = {}) {
  const ids = Array.isArray(videoIds) ? videoIds : [videoIds];
  AppState.video_ids = ids;
  AppState.video_names = names;
  AppState.conversation_history = [];
  AppState.dashboard_loaded = false;

  // Persist
  localStorage.setItem('recallai_video_ids', JSON.stringify(ids));
  localStorage.setItem('recallai_video_names', JSON.stringify(names));
  localStorage.removeItem('recallai_conversation');

  // Close modal if open
  closeAddVideoModal();

  _updateWorkspaceBadge();
  showScreen('screen-workspace');
  setupQuickQueries();
  showWelcomeMessage();
  loadDashboard();
}

function _updateWorkspaceBadge() {
  const ids = AppState.video_ids;
  const names = AppState.video_names;
  let label;
  if (ids.length === 0) {
    label = '';
  } else if (ids.length === 1) {
    label = names[ids[0]] || ids[0];
  } else {
    label = `${ids.length} videos`;
  }
  const badge = document.getElementById('chat-video-badge');
  if (badge) badge.textContent = label;
}

function setupQuickQueries() {
  const uc = USE_CASES[AppState.use_case] || USE_CASES.gamer;
  const bar = document.getElementById('quick-queries-bar');
  bar.innerHTML = '';
  uc.quick_queries.forEach(q => {
    const chip = document.createElement('button');
    chip.className = 'quick-query-chip';
    chip.textContent = q;
    chip.onclick = () => sendMessage(q);
    bar.appendChild(chip);
  });
}

function showWelcomeMessage() {
  const area = document.getElementById('messages-area');
  const uc = USE_CASES[AppState.use_case] || USE_CASES.gamer;
  const ids = AppState.video_ids;
  const names = AppState.video_names;

  let subtitle;
  if (ids.length === 1) {
    subtitle = `Ask anything about "${names[ids[0]] || ids[0]}"`;
  } else if (ids.length > 1) {
    subtitle = `Ask anything across ${ids.length} videos — AI searches all of them`;
  } else {
    subtitle = 'Ask anything about your session';
  }

  area.innerHTML = `
    <div class="welcome-msg">
      <div class="welcome-emoji">${uc.emoji}</div>
      <div class="welcome-title">Your ${uc.label} is ready</div>
      <div class="welcome-sub">${subtitle}</div>
    </div>
  `;
}

// ══════════════════════════════════════════════════════════
// CHAT
// ══════════════════════════════════════════════════════════
function handleInputKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessageFromInput(); }
}

function sendMessageFromInput() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  autoResizeTextarea(input);
  sendMessage(text);
}

async function sendMessage(text) {
  const sendBtn = document.getElementById('send-btn');
  sendBtn.disabled = true;
  addMessage('user', text);
  const typingId = showTypingIndicator();

  try {
    let reply, timestamps;

    if (AppState.is_demo) {
      await sleep(800 + Math.random() * 600);
      const mock = getDemoResponse(text);
      reply = mock.reply; timestamps = mock.timestamps;
    } else {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: text,
          video_ids: AppState.video_ids,
          video_id: AppState.video_ids[0] || '',
          use_case: AppState.use_case,
          videodb_key: AppState.videodb_key,
          conversation_history: AppState.conversation_history.slice(-18),
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `API error (${res.status})`);
      }

      const data = await res.json();
      reply = data.reply;
      timestamps = data.timestamps || [];
      AppState.last_shot_players = data.shot_players || {};
    }

    AppState.conversation_history.push({ role: 'user', content: text });
    AppState.conversation_history.push({ role: 'assistant', content: reply, timestamps });
    if (AppState.conversation_history.length > 30) {
      AppState.conversation_history = AppState.conversation_history.slice(-30);
    }
    localStorage.setItem('recallai_conversation', JSON.stringify(AppState.conversation_history));

    hideTypingIndicator(typingId);
    addMessage('assistant', reply, timestamps, false, AppState.last_shot_players);

  } catch (e) {
    hideTypingIndicator(typingId);
    addMessage('assistant', `Sorry, I ran into an error: ${e.message}`, [], true);
  }

  sendBtn.disabled = false;
}

function addMessage(role, text, timestamps = [], isError = false, shotPlayers = {}) {
  const area = document.getElementById('messages-area');
  const welcome = area.querySelector('.welcome-msg');
  if (welcome) welcome.remove();

  const group = document.createElement('div');
  group.className = `message-group ${role}`;

  const bubble = document.createElement('div');
  bubble.className = `message-bubble${isError ? ' error-bubble' : ''}`;
  bubble.innerHTML = formatMessageText(text);
  group.appendChild(bubble);

  if (role === 'assistant' && timestamps && timestamps.length > 0) {
    const chipsRow = document.createElement('div');
    chipsRow.className = 'timestamp-chips';

    timestamps.forEach(ts => {
      const chip = document.createElement('button');
      chip.className = 'ts-chip';
      chip.innerHTML = `<i class="ti ti-player-play" style="font-size:10px"></i> ${ts}`;
      chip.title = shotPlayers[ts] ? 'Watch this moment' : `Timestamp ${ts}`;
      chip.onclick = () => {
        const url = shotPlayers[ts];
        if (url) window.open(url, '_blank');
        else showToast(`Timestamp: ${ts}`, 'info');
      };
      chipsRow.appendChild(chip);
    });

    if (!AppState.is_demo && timestamps.length > 0) {
      const reelBtn = document.createElement('button');
      reelBtn.className = 'ts-chip reel-btn';
      reelBtn.innerHTML = `<i class="ti ti-sparkles" style="font-size:10px"></i> Watch Highlights`;
      reelBtn.title = 'Compile all timestamps into a highlight reel';
      reelBtn.onclick = async () => {
        reelBtn.disabled = true;
        reelBtn.innerHTML = `<i class="ti ti-loader-2" style="font-size:10px"></i> Compiling...`;
        try {
          const res = await fetch('/api/compile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              video_id: AppState.video_ids[0] || '',
              videodb_key: AppState.videodb_key,
              timestamps,
              window_secs: 15,
            }),
          });
          const data = await res.json();
          if (data.player_url) {
            window.open(data.player_url, '_blank');
            reelBtn.innerHTML = `<i class="ti ti-check" style="font-size:10px"></i> Opened!`;
          } else {
            showToast('Could not compile highlight reel', 'warning');
            reelBtn.innerHTML = `<i class="ti ti-sparkles" style="font-size:10px"></i> Watch Highlights`;
            reelBtn.disabled = false;
          }
        } catch {
          showToast('Compile failed', 'error');
          reelBtn.disabled = false;
          reelBtn.innerHTML = `<i class="ti ti-sparkles" style="font-size:10px"></i> Watch Highlights`;
        }
      };
      chipsRow.appendChild(reelBtn);
    }

    group.appendChild(chipsRow);
  }

  area.appendChild(group);
  area.scrollTop = area.scrollHeight;
}

function formatMessageText(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[(\d{1,2}:\d{2})\]/g, '<strong>[$1]</strong>')
    .replace(/\n/g, '<br>');
}

function showTypingIndicator() {
  const area = document.getElementById('messages-area');
  const wrapper = document.createElement('div');
  wrapper.className = 'message-group assistant';
  const id = 'typing-' + Date.now();
  wrapper.id = id;
  wrapper.innerHTML = `<div class="typing-indicator"><span></span><span></span><span></span></div>`;
  area.appendChild(wrapper);
  area.scrollTop = area.scrollHeight;
  return id;
}

function hideTypingIndicator(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

function autoResizeTextarea(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

// ══════════════════════════════════════════════════════════
// DASHBOARD
// ══════════════════════════════════════════════════════════
async function loadDashboard() {
  const loading   = document.getElementById('dash-loading');
  const loaded    = document.getElementById('dash-loaded');
  const error     = document.getElementById('dash-error');
  const refreshBtn = document.getElementById('refresh-btn');

  loading.classList.remove('hidden');
  loaded.classList.add('hidden');
  error.classList.add('hidden');
  refreshBtn.classList.add('spinning');

  try {
    let data;

    if (AppState.is_demo) {
      await sleep(1200);
      data = DEMO_DATA.dashboard;
    } else {
      const res = await fetch('/api/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          video_ids: AppState.video_ids,
          video_id: AppState.video_ids[0] || '',
          use_case: AppState.use_case,
          videodb_key: AppState.videodb_key,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Dashboard error (${res.status})`);
      }
      data = await res.json();
    }

    renderDashboard(data);
    loading.classList.add('hidden');
    loaded.classList.remove('hidden');
    AppState.dashboard_loaded = true;

  } catch (e) {
    loading.classList.add('hidden');
    document.getElementById('dash-error-msg').textContent = e.message;
    error.classList.remove('hidden');
    showToast('Dashboard failed to load. You can still use chat!', 'warning');
  }

  refreshBtn.classList.remove('spinning');
}

function renderDashboard(data) {
  renderMetrics(data.metrics || []);
  renderActivityChart(data.activityLevels || Array(16).fill(50));
  renderMoments(data.moments || []);
}

function renderMetrics(metrics) {
  const grid = document.getElementById('metrics-grid');
  grid.innerHTML = '';
  metrics.slice(0, 4).forEach(m => {
    const card = document.createElement('div');
    card.className = 'metric-card';
    card.innerHTML = `
      <div class="metric-value">${escapeHTML(m.value)}</div>
      <div class="metric-label">${escapeHTML(m.label)}</div>
      <div class="metric-sub">${escapeHTML(m.sub || '')}</div>
    `;
    grid.appendChild(card);
  });
}

function renderActivityChart(levels) {
  const chart = document.getElementById('activity-chart');
  chart.innerHTML = '';
  levels.slice(0, 16).forEach((level, i) => {
    const bar = document.createElement('div');
    bar.className = 'activity-bar';
    bar.style.height = `${Math.max(4, level)}%`;
    bar.style.backgroundColor = getBarColor(level);
    bar.title = `Segment ${i + 1}: ${level}% activity`;
    chart.appendChild(bar);
  });
}

function getBarColor(level) {
  if (level >= 80) return '#534AB7';
  if (level >= 60) return '#7F77DD';
  if (level >= 40) return '#A8A3E8';
  return '#CECBF6';
}

function renderMoments(moments) {
  const list = document.getElementById('moments-list');
  list.innerHTML = '';
  moments.slice(0, 5).forEach(m => {
    const card = document.createElement('div');
    card.className = 'moment-card';
    card.title = 'Click to ask Claude about this moment';
    card.onclick = () => sendMessage(`Tell me more about the moment at ${m.time}`);
    card.innerHTML = `
      <span class="moment-ts">${escapeHTML(m.time)}</span>
      <div class="moment-body">
        <div class="moment-text">${escapeHTML(m.text)}</div>
        <span class="moment-tag">${escapeHTML(m.tag || 'Moment')}</span>
      </div>
    `;
    list.appendChild(card);
  });
}

// ══════════════════════════════════════════════════════════
// DEMO RESPONSE MATCHER
// ══════════════════════════════════════════════════════════
function getDemoResponse(query) {
  const q = query.toLowerCase();
  for (const r of DEMO_DATA.responses) {
    if (r.keywords.some(k => q.includes(k))) return { reply: r.reply, timestamps: r.timestamps };
  }
  return DEMO_DATA.default_reply;
}

// ══════════════════════════════════════════════════════════
// TOAST
// ══════════════════════════════════════════════════════════
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  const iconMap = { info: 'ti-info-circle', success: 'ti-check', error: 'ti-alert-circle', warning: 'ti-alert-triangle' };
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<i class="ti ${iconMap[type] || iconMap.info}"></i><span>${escapeHTML(message)}</span>`;
  container.appendChild(toast);
  requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add('show')));
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3500);
}

// ══════════════════════════════════════════════════════════
// UTILITIES
// ══════════════════════════════════════════════════════════
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function safeParseJSON(str) {
  try { return str ? JSON.parse(str) : null; } catch { return null; }
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  return String(str).replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

function toggleKeyVisibility() {
  const input = document.getElementById('videodb-key');
  const icon  = document.getElementById('key-eye-icon');
  if (input.type === 'password') { input.type = 'text'; icon.className = 'ti ti-eye-off'; }
  else { input.type = 'password'; icon.className = 'ti ti-eye'; }
}

function setStep(step, state) {
  const el = document.getElementById(`step-${step}`);
  if (!el) return;
  el.classList.remove('active', 'done');
  if (state) el.classList.add(state);
  if (state === 'done') {
    const line = el.nextElementSibling;
    if (line && line.classList.contains('step-line')) line.classList.add('done');
  }
}

function setProgressFill(pct) {
  const fill = document.getElementById('progress-fill');
  if (fill) fill.style.width = `${Math.min(100, pct)}%`;
}

function setProgressMsg(msg) {
  const el = document.getElementById('progress-msg');
  if (el) el.textContent = msg;
}

// ══════════════════════════════════════════════════════════
// BOOT
// ══════════════════════════════════════════════════════════
window.addEventListener('load', init);
