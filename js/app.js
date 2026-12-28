/* =====================================================================
   Lab Maya: Rangkaian Listrik Seri dan Paralel
   Modul Utama SPA (app.js) — Scaler 16:9 IFP, Navigasi, State,
   Cover, Panduan, Kreator & Paginasi Zero-Scroll (Teori, Prosedur, Kreator)
   100% Offline, Aman Iframe Sandbox, ES5 Murni (Chrome 64+ / Safari 12+)
   ===================================================================== */

(function () {
  "use strict";

  var STEPS = [
    { id: "cover", label: "Laman Muka" },
    { id: "panduan", label: "Panduan & Teori" },
    { id: "simulasi", label: "Simulasi" },
    { id: "lkpd", label: "LKPD & Evaluasi" },
    { id: "kreator", label: "Identitas Kreator" }
  ];

  var STORAGE_KEYS = {
    audioMuted: "lab_maya_sp_audio_muted_v1"
  };

  var state = {
    currentStepIndex: 0,
    visitedSteps: { cover: true },
    activeTabs: {
      panduan: "teori",
      lkpd: "lkpd"
    },
    audioMuted: false,
    stepChangeListeners: [],
    tabChangeListeners: [],
    observationCount: 0
  };

  var toastTimer = null;
  var confirmCallback = null;
  var lastFocusedBeforeModal = null;
  var lastErrorToastAt = 0;
  var lastStageViewportW = 0;
  var lastStageViewportH = 0;
  var stageResizeTimer = null;

  /* -------------------------------------------------------------------
     UTILITAS KEAMANAN & PENYIMPANAN (Aman di Iframe Sandbox)
     ------------------------------------------------------------------- */
  function escapeHtml(text) {
    return String(text === null || text === undefined ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeSelectorToken(value) {
    return String(value === null || value === undefined ? "" : value).replace(
      /[^a-zA-Z0-9_-]/g,
      ""
    );
  }

  function safeSave(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function safeLoad(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw === null || raw === undefined || raw === "") {
        return fallback;
      }
      return JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  function syncAudioModuleMuted() {
    if (window.LabAudio && typeof window.LabAudio.setMuted === "function") {
      try {
        window.LabAudio.setMuted(state.audioMuted);
      } catch (err) {
        /* Abaikan jika konteks audio belum tersedia */
      }
    }
  }

  function playSfx(name) {
    if (state.audioMuted) return;
    if (window.LabAudio && typeof window.LabAudio[name] === "function") {
      try {
        syncAudioModuleMuted();
        window.LabAudio[name]();
      } catch (err) {
        /* Abaikan bila AudioContext dibatasi perangkat */
      }
    }
  }

  /* -------------------------------------------------------------------
     SCALER PANGGUNG 16:9 FLUID (IFP HD / FHD 1080p / 4K / Potret)
     Menjaga rasio tepat 16:9 di Chrome 64+ / Firefox 67+ / Safari 12+
     tanpa menimpa penskalaan rem di css/style.css.
     ------------------------------------------------------------------- */
  function isEditableFocused() {
    var active = document.activeElement;
    if (!active || !active.tagName) return false;
    var tag = active.tagName.toLowerCase();
    return (
      tag === "input" ||
      tag === "textarea" ||
      tag === "select" ||
      Boolean(active.isContentEditable)
    );
  }

  function resetWindowScrollSafe() {
    try {
      if (typeof window.scrollTo === "function") {
        window.scrollTo(0, 0);
      }
    } catch (err) {
      /* Abaikan jika dibatasi sandbox */
    }
    try {
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    } catch (err) {
      /* Tidak kritis */
    }
  }

  function fitStage16x9(forceUpdate) {
    var stage = document.getElementById("lab-stage");
    if (!stage) return;

    var vw = document.documentElement.clientWidth || window.innerWidth || 1280;
    var vh = document.documentElement.clientHeight || window.innerHeight || 720;

    /* Cegah penyusutan panggung saat keyboard virtual muncul di IFP Android/iPad */
    if (
      !forceUpdate &&
      isEditableFocused() &&
      lastStageViewportW > 0 &&
      lastStageViewportH > 0 &&
      Math.abs(vw - lastStageViewportW) < 40 &&
      vh < lastStageViewportH * 0.82
    ) {
      return;
    }

    lastStageViewportW = vw;
    lastStageViewportH = vh;

    var isCompact = vw <= 820 || (vw <= 900 && vh > vw);
    if (isCompact) {
      stage.classList.add("is-compact-portrait");
      stage.style.width = vw + "px";
      stage.style.height = vh + "px";
      return;
    }

    stage.classList.remove("is-compact-portrait");
    var targetRatio = 16 / 9;
    var stageW = vw;
    var stageH = stageW / targetRatio;

    if (stageH > vh) {
      stageH = vh;
      stageW = stageH * targetRatio;
    }

    stage.style.width = Math.floor(stageW) + "px";
    stage.style.height = Math.floor(stageH) + "px";
  }

  function bindViewportScaler() {
    window.addEventListener("resize", function () {
      if (stageResizeTimer) window.clearTimeout(stageResizeTimer);
      stageResizeTimer = window.setTimeout(function () {
        fitStage16x9(false);
      }, 60);
    });

    window.addEventListener("orientationchange", function () {
      fitStage16x9(true);
      window.setTimeout(function () {
        fitStage16x9(true);
        resetWindowScrollSafe();
      }, 160);
    });

    document.addEventListener("focusout", function () {
      window.setTimeout(function () {
        if (!isEditableFocused()) {
          fitStage16x9(true);
          resetWindowScrollSafe();
        }
      }, 180);
    });
  }

  /* -------------------------------------------------------------------
     KONTROL LAYAR PENUH OPSIONAL (Aktif bila #btn-fullscreen-toggle ada)
     ------------------------------------------------------------------- */
  function isFullscreenSupported() {
    var root = document.documentElement;
    if (!root) return false;
    var enabled =
      document.fullscreenEnabled ||
      document.webkitFullscreenEnabled ||
      document.mozFullScreenEnabled ||
      document.msFullscreenEnabled;
    if (enabled === false) return false;
    return Boolean(
      root.requestFullscreen ||
        root.webkitRequestFullscreen ||
        root.mozRequestFullScreen ||
        root.msRequestFullscreen
    );
  }

  function getFullscreenElement() {
    return (
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement ||
      null
    );
  }

  function bindFullscreenToggle() {
    var btn = document.getElementById("btn-fullscreen-toggle");
    if (!btn) return;

    if (!isFullscreenSupported()) {
      btn.hidden = true;
      return;
    }

    function syncLabel() {
      var active = Boolean(getFullscreenElement());
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.setAttribute(
        "aria-label",
        active ? "Keluar dari layar penuh" : "Buka layar penuh"
      );
      var textEl = btn.querySelector(".fullscreen-status-text");
      if (textEl) {
        textEl.textContent = active ? "Keluar" : "Layar Penuh";
      }
    }

    btn.addEventListener("click", function () {
      playSfx("click");
      try {
        if (getFullscreenElement()) {
          var exitFn =
            document.exitFullscreen ||
            document.webkitExitFullscreen ||
            document.mozCancelFullScreen ||
            document.msExitFullscreen;
          if (exitFn) {
            var exitRes = exitFn.call(document);
            if (exitRes && typeof exitRes.catch === "function") {
              exitRes.catch(function () {});
            }
          }
        } else {
          var target = document.getElementById("lab-stage") || document.documentElement;
          var reqFn =
            target.requestFullscreen ||
            target.webkitRequestFullscreen ||
            target.mozRequestFullScreen ||
            target.msRequestFullscreen;
          if (reqFn) {
            var reqRes = reqFn.call(target);
            if (reqRes && typeof reqRes.catch === "function") {
              reqRes.catch(function () {
                showToast("Mode layar penuh dibatasi oleh peramban/iframe.", 2400);
              });
            }
          }
        }
      } catch (err) {
        showToast("Mode layar penuh tidak tersedia pada perangkat ini.", 2400);
      }
    });

    document.addEventListener("fullscreenchange", function () {
      syncLabel();
      fitStage16x9(true);
    });
    document.addEventListener("webkitfullscreenchange", function () {
      syncLabel();
      fitStage16x9(true);
    });
    syncLabel();
  }

  /* -------------------------------------------------------------------
     KONTROL NOTIFIKASI TOAST & MODAL KONFIRMASI INLINE
     ------------------------------------------------------------------- */
  function showToast(message, durationMs) {
    var toast = document.getElementById("stage-toast");
    if (!toast) return;
    var text = String(message === null || message === undefined ? "" : message);
    if (!text) return;

    var dur =
      typeof durationMs === "number" && durationMs > 0 ? durationMs : 2600;
    toast.textContent = text;
    toast.hidden = false;
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      toast.hidden = true;
      toastTimer = null;
    }, dur);
  }

  function closeConfirmModal() {
    var modal = document.getElementById("confirm-modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    confirmCallback = null;

    if (
      lastFocusedBeforeModal &&
      typeof lastFocusedBeforeModal.focus === "function" &&
      document.body &&
      document.body.contains(lastFocusedBeforeModal)
    ) {
      try {
        lastFocusedBeforeModal.focus();
      } catch (err) {
        /* Tidak kritis */
      }
    }
    lastFocusedBeforeModal = null;
  }

  function showConfirmModal(options) {
    var opts = options || {};
    var modal = document.getElementById("confirm-modal");
    var titleEl = document.getElementById("confirm-modal-title");
    var msgEl = document.getElementById("confirm-modal-message");
    var okBtn = document.getElementById("btn-confirm-ok");
    var cancelBtn = document.getElementById("btn-confirm-cancel");
    if (!modal || !titleEl || !msgEl || !okBtn || !cancelBtn) return;

    if (modal.hidden) {
      lastFocusedBeforeModal = document.activeElement;
    }

    titleEl.textContent = opts.title || "Konfirmasi Tindakan";
    msgEl.textContent = opts.message || "Apakah kamu yakin ingin melanjutkan?";
    okBtn.textContent = opts.confirmText || "Ya, Lanjutkan";
    cancelBtn.textContent = opts.cancelText || "Batal";
    confirmCallback =
      typeof opts.onConfirm === "function" ? opts.onConfirm : null;

    modal.hidden = false;
    try {
      cancelBtn.focus();
    } catch (err) {
      /* Tidak kritis */
    }
  }

  function bindConfirmModalEvents() {
    var modal = document.getElementById("confirm-modal");
    var okBtn = document.getElementById("btn-confirm-ok");
    var cancelBtn = document.getElementById("btn-confirm-cancel");
    if (!modal || !okBtn || !cancelBtn) return;

    cancelBtn.addEventListener("click", function () {
      playSfx("click");
      closeConfirmModal();
    });

    okBtn.addEventListener("click", function () {
      var cb = confirmCallback;
      closeConfirmModal();
      if (cb) {
        try {
          cb();
        } catch (err) {
          showToast(
            "Terjadi kendala saat menjalankan tindakan. Silakan coba lagi.",
            2800
          );
        }
      }
    });

    modal.addEventListener("click", function (event) {
      if (event.target === modal) {
        playSfx("click");
        closeConfirmModal();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (modal.hidden) return;

      if (event.key === "Escape" || event.key === "Esc") {
        event.preventDefault();
        playSfx("click");
        closeConfirmModal();
        return;
      }

      /* Focus trap agar Tab / Shift+Tab tetap di dalam dialog modal */
      if (event.key === "Tab") {
        var candidates = [cancelBtn, okBtn];
        var focusables = [];
        var i;
        for (i = 0; i < candidates.length; i++) {
          if (candidates[i] && !candidates[i].disabled && !candidates[i].hidden) {
            focusables.push(candidates[i]);
          }
        }
        if (!focusables.length) return;
        var activeIdx = focusables.indexOf(document.activeElement);
        if (event.shiftKey && (activeIdx === 0 || activeIdx === -1)) {
          event.preventDefault();
          focusables[focusables.length - 1].focus();
        } else if (
          !event.shiftKey &&
          (activeIdx === focusables.length - 1 || activeIdx === -1)
        ) {
          event.preventDefault();
          focusables[0].focus();
        }
      }
    });
  }

  /* -------------------------------------------------------------------
     TOGGLE AUDIO (TERINTEGRASI AMAN DENGAN js/audio.js)
     ------------------------------------------------------------------- */
  function syncAudioButtonUI() {
    var btn = document.getElementById("btn-audio-toggle");
    var textEl = document.getElementById("audio-status-text");
    if (!btn) return;
    var onIcon = btn.querySelector(".icon-sound-on");
    var offIcon = btn.querySelector(".icon-sound-off");

    btn.setAttribute("aria-pressed", state.audioMuted ? "true" : "false");
    btn.setAttribute(
      "aria-label",
      state.audioMuted ? "Aktifkan efek suara" : "Matikan efek suara"
    );
    if (onIcon) onIcon.hidden = state.audioMuted;
    if (offIcon) offIcon.hidden = !state.audioMuted;
    if (textEl) textEl.textContent = state.audioMuted ? "Senyap" : "Suara";
  }

  function setAudioMuted(muted, silentNotice) {
    state.audioMuted = Boolean(muted);
    syncAudioModuleMuted();
    safeSave(STORAGE_KEYS.audioMuted, state.audioMuted);
    syncAudioButtonUI();
    if (!silentNotice) {
      if (!state.audioMuted) playSfx("click");
      showToast(
        state.audioMuted ? "Efek suara dimatikan" : "Efek suara diaktifkan",
        1800
      );
    }
  }

  function bindAudioToggle() {
    var saved = safeLoad(STORAGE_KEYS.audioMuted, false);
    state.audioMuted = Boolean(saved);
    syncAudioModuleMuted();
    syncAudioButtonUI();

    var btn = document.getElementById("btn-audio-toggle");
    if (!btn) return;
    btn.addEventListener("click", function () {
      setAudioMuted(!state.audioMuted, false);
    });
  }

  /* -------------------------------------------------------------------
     NAVIGASI SPA & INDIKATOR PROGRES (STATE TETAP TERSIMPAN)
     ------------------------------------------------------------------- */
  function updateLkpdBadge(count) {
    var num = Number(count);
    state.observationCount = isNaN(num) || num < 0 ? 0 : Math.floor(num);
    var badge = document.getElementById("lkpd-count-badge");
    if (badge) {
      badge.textContent = state.observationCount + " data tercatat";
    }
  }

  function goToStep(stepId, options) {
    var opts = options || {};
    var index = -1;
    var i;
    for (i = 0; i < STEPS.length; i++) {
      if (STEPS[i].id === stepId) {
        index = i;
        break;
      }
    }
    if (index === -1) return;

    state.currentStepIndex = index;
    state.visitedSteps[stepId] = true;

    var screens = document.querySelectorAll("[data-screen]");
    for (i = 0; i < screens.length; i++) {
      screens[i].hidden = screens[i].getAttribute("data-screen") !== stepId;
    }

    var progressLabel = document.getElementById("progress-label");
    var progressTrack = document.getElementById("progress-track");
    var progressFill = document.getElementById("progress-fill");
    var current = STEPS[index];
    var pct = Math.round(((index + 1) / STEPS.length) * 100);

    if (progressLabel) {
      progressLabel.textContent =
        "Langkah " +
        (index + 1) +
        " dari " +
        STEPS.length +
        ": " +
        current.label;
    }
    if (progressTrack) {
      progressTrack.setAttribute("aria-valuenow", String(index + 1));
    }
    if (progressFill) {
      progressFill.style.width = pct + "%";
    }

    var pills = document.querySelectorAll(".step-pill");
    for (i = 0; i < pills.length; i++) {
      var target = pills[i].getAttribute("data-nav-target");
      var isActive = target === stepId;
      pills[i].classList.toggle("is-active", isActive);
      pills[i].classList.toggle(
        "is-visited",
        Boolean(state.visitedSteps[target]) && !isActive
      );
      if (isActive) {
        pills[i].setAttribute("aria-current", "step");
      } else {
        pills[i].removeAttribute("aria-current");
      }
    }

    var prevBtn = document.getElementById("btn-prev-step");
    var nextBtn = document.getElementById("btn-next-step");
    if (prevBtn) prevBtn.disabled = index === 0;
    if (nextBtn) {
      nextBtn.disabled = index === STEPS.length - 1;
      nextBtn.textContent =
        index === STEPS.length - 1 ? "Halaman Akhir" : "Berikutnya →";
    }

    var stageBody = document.getElementById("stage-body");
    if (stageBody) {
      stageBody.scrollTop = 0;
      stageBody.scrollLeft = 0;
    }
    resetWindowScrollSafe();

    if (!opts.silent) {
      playSfx("click");
    }

    for (i = 0; i < state.stepChangeListeners.length; i++) {
      try {
        state.stepChangeListeners[i](stepId, index);
      } catch (err) {
        /* Pastikan error modul lain tidak memutus navigasi */
      }
    }
  }

  function bindNavigationEvents() {
    document.addEventListener("click", function (event) {
      if (!event.target || typeof event.target.closest !== "function") return;
      var targetBtn = event.target.closest("[data-nav-target]");
      if (
        !targetBtn ||
        targetBtn.disabled ||
        targetBtn.getAttribute("aria-disabled") === "true"
      ) {
        return;
      }
      var targetStep = targetBtn.getAttribute("data-nav-target");
      if (targetStep) {
        goToStep(targetStep);
      }
    });

    var prevBtn = document.getElementById("btn-prev-step");
    var nextBtn = document.getElementById("btn-next-step");

    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        if (state.currentStepIndex > 0) {
          goToStep(STEPS[state.currentStepIndex - 1].id);
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        if (state.currentStepIndex < STEPS.length - 1) {
          goToStep(STEPS[state.currentStepIndex + 1].id);
        }
      });
    }
  }

  /* -------------------------------------------------------------------
     TAB MANAGEMENT (Roving Tabindex, Keyboard & Sentuh, Simpan Tab Aktif)
     ------------------------------------------------------------------- */
  function setActiveTab(group, tabName, opts) {
    var safeGroup = sanitizeSelectorToken(group);
    var safeTab = sanitizeSelectorToken(tabName);
    if (!safeGroup || !safeTab) return;

    var options = opts || {};
    state.activeTabs[safeGroup] = safeTab;

    var tabButtons = document.querySelectorAll(
      '[data-tab-group="' + safeGroup + '"][data-tab]'
    );
    var i;
    for (i = 0; i < tabButtons.length; i++) {
      var isActive = tabButtons[i].getAttribute("data-tab") === safeTab;
      tabButtons[i].classList.toggle("is-active", isActive);
      tabButtons[i].setAttribute("aria-selected", isActive ? "true" : "false");
      tabButtons[i].setAttribute("tabindex", isActive ? "0" : "-1");
    }

    var panels = document.querySelectorAll(
      '[data-tab-panel^="' + safeGroup + ':"]'
    );
    var expected = safeGroup + ":" + safeTab;
    for (i = 0; i < panels.length; i++) {
      panels[i].hidden = panels[i].getAttribute("data-tab-panel") !== expected;
    }

    if (!options.silent) {
      playSfx("click");
    }

    for (i = 0; i < state.tabChangeListeners.length; i++) {
      try {
        state.tabChangeListeners[i](safeGroup, safeTab);
      } catch (err) {
        /* Pastikan error modul lain tidak memutus perpindahan tab */
      }
    }
  }

  function bindTabEvents() {
    document.addEventListener("click", function (event) {
      if (!event.target || typeof event.target.closest !== "function") return;
      var btn = event.target.closest("[data-tab-group][data-tab]");
      if (
        !btn ||
        btn.disabled ||
        btn.getAttribute("aria-disabled") === "true"
      ) {
        return;
      }
      var group = btn.getAttribute("data-tab-group");
      var tabName = btn.getAttribute("data-tab");
      setActiveTab(group, tabName);
    });

    document.addEventListener("keydown", function (event) {
      var key = event.key;
      if (
        key !== "ArrowRight" &&
        key !== "ArrowLeft" &&
        key !== "Home" &&
        key !== "End"
      ) {
        return;
      }

      var active = document.activeElement;
      if (
        !active ||
        typeof active.matches !== "function" ||
        !active.matches("[data-tab-group][data-tab]")
      ) {
        return;
      }

      var group = sanitizeSelectorToken(active.getAttribute("data-tab-group"));
      if (!group) return;

      var list = Array.prototype.slice.call(
        document.querySelectorAll('[data-tab-group="' + group + '"][data-tab]')
      );
      var idx = list.indexOf(active);
      if (idx === -1 || list.length < 2) return;

      var nextIdx = idx;
      if (key === "ArrowRight") {
        nextIdx = (idx + 1) % list.length;
      } else if (key === "ArrowLeft") {
        nextIdx = (idx - 1 + list.length) % list.length;
      } else if (key === "Home") {
        nextIdx = 0;
      } else if (key === "End") {
        nextIdx = list.length - 1;
      }

      var nextBtn = list[nextIdx];
      event.preventDefault();
      nextBtn.focus();
      setActiveTab(group, nextBtn.getAttribute("data-tab"));
    });
  }

  /* -------------------------------------------------------------------
     AUDIT ZERO-SCROLL (Tahap 3E / QA di Semua Layar & Sub-Halaman)
     ------------------------------------------------------------------- */
  function auditNoOverflow() {
    var issues = [];
    var selectors = [
      ".stage-body",
      ".screen",
      ".tab-panel",
      ".theory-pager",
      ".theory-pager-stage",
      ".theory-subpage",
      ".theory-subpage-body",
      ".lkpd-table-wrap",
      ".sim-board-col",
      ".sim-control-col",
      "#sim-controls-slot",
      "#kreator-content-slot",
      ".creator-layout",
      ".proc-layout"
    ].join(", ");

    var targets = document.querySelectorAll(selectors);
    var i;
    for (i = 0; i < targets.length; i++) {
      var el = targets[i];
      if (!el || el.hidden || el.offsetParent === null) continue;
      if (
        el.scrollHeight > el.clientHeight + 2 ||
        el.scrollWidth > el.clientWidth + 2
      ) {
        issues.push({
          el:
            el.id ||
            el.getAttribute("data-screen") ||
            el.getAttribute("data-tab-panel") ||
            el.className,
          overflowY: el.scrollHeight - el.clientHeight,
          overflowX: el.scrollWidth - el.clientWidth
        });
      }
    }
    return issues;
  }

  /* -------------------------------------------------------------------
     RENDER LAYAR 1: LAMAN MUKA / COVER
     ------------------------------------------------------------------- */
  function renderCoverVisual() {
    var slot = document.getElementById("cover-visual-slot");
    if (!slot) return;

    slot.innerHTML = [
      '<svg class="cover-svg" viewBox="0 0 540 390" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Perbandingan visual rangkaian seri dan paralel dengan nyala lampu">',
      '  <defs>',
      '    <pattern id="cover-grid" width="24" height="24" patternUnits="userSpaceOnUse">',
      '      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(148,163,184,0.14)" stroke-width="1"/>',
      '    </pattern>',
      '    <radialGradient id="bulb-glow-soft" cx="50%" cy="50%" r="50%">',
      '      <stop offset="0%" stop-color="#fde68a" stop-opacity="0.72"/>',
      '      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>',
      '    </radialGradient>',
      '    <radialGradient id="bulb-glow-bright" cx="50%" cy="50%" r="50%">',
      '      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.98"/>',
      '      <stop offset="55%" stop-color="#fbbf24" stop-opacity="0.45"/>',
      '      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>',
      '    </radialGradient>',
      '  </defs>',
      '  <rect x="0" y="0" width="540" height="390" rx="14" fill="url(#cover-grid)"/>',

      /* KARTU ATAS: RANGKAIAN SERI */
      '  <rect x="18" y="18" width="504" height="166" rx="14" fill="#132238" stroke="#38bdf8" stroke-width="2"/>',
      '  <rect x="34" y="30" width="84" height="26" rx="13" fill="#0369a1"/>',
      '  <text x="76" y="48" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="13" font-weight="800">SERI</text>',
      '  <text x="504" y="48" text-anchor="end" fill="#bae6fd" font-family="system-ui,sans-serif" font-size="12" font-weight="700">Arus sama &bull; Tegangan terbagi</text>',
      '  <path d="M 76 112 L 76 76 L 464 76 L 464 156 L 76 156 L 76 128" fill="none" stroke="#475569" stroke-width="5" stroke-linejoin="round"/>',
      '  <path class="flow-dash" d="M 76 112 L 76 76 L 464 76 L 464 156 L 76 156 L 76 128" fill="none" stroke="#38bdf8" stroke-width="3" stroke-linejoin="round"/>',
      '  <rect x="64" y="108" width="24" height="22" fill="#132238"/>',
      '  <line x1="56" y1="112" x2="96" y2="112" stroke="#f8fafc" stroke-width="4" stroke-linecap="round"/>',
      '  <line x1="65" y1="126" x2="87" y2="126" stroke="#94a3b8" stroke-width="5" stroke-linecap="round"/>',
      '  <text x="44" y="114" fill="#fca5a5" font-family="system-ui,sans-serif" font-size="16" font-weight="800">+</text>',
      '  <text x="44" y="135" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="17" font-weight="800">&minus;</text>',
      '  <circle cx="190" cy="76" r="28" fill="url(#bulb-glow-soft)"/>',
      '  <circle cx="190" cy="76" r="16" fill="#fef3c7" stroke="#f59e0b" stroke-width="3"/>',
      '  <path d="M 183 76 L 187 70 L 193 82 L 197 76" fill="none" stroke="#b45309" stroke-width="2.2" stroke-linecap="round"/>',
      '  <text x="190" y="112" text-anchor="middle" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="12" font-weight="700">L<tspan dy="3" font-size="9">1</tspan></text>',
      '  <circle cx="290" cy="76" r="28" fill="url(#bulb-glow-soft)"/>',
      '  <circle cx="290" cy="76" r="16" fill="#fef3c7" stroke="#f59e0b" stroke-width="3"/>',
      '  <path d="M 283 76 L 287 70 L 293 82 L 297 76" fill="none" stroke="#b45309" stroke-width="2.2" stroke-linecap="round"/>',
      '  <text x="290" y="112" text-anchor="middle" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="12" font-weight="700">L<tspan dy="3" font-size="9">2</tspan></text>',
      '  <circle cx="390" cy="76" r="28" fill="url(#bulb-glow-soft)"/>',
      '  <circle cx="390" cy="76" r="16" fill="#fef3c7" stroke="#f59e0b" stroke-width="3"/>',
      '  <path d="M 383 76 L 387 70 L 393 82 L 397 76" fill="none" stroke="#b45309" stroke-width="2.2" stroke-linecap="round"/>',
      '  <text x="390" y="112" text-anchor="middle" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="12" font-weight="700">L<tspan dy="3" font-size="9">3</tspan></text>',

      /* KARTU BAWAH: RANGKAIAN PARALEL */
      '  <rect x="18" y="204" width="504" height="168" rx="14" fill="#132238" stroke="#34d399" stroke-width="2"/>',
      '  <rect x="34" y="216" width="102" height="26" rx="13" fill="#047857"/>',
      '  <text x="85" y="234" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="13" font-weight="800">PARALEL</text>',
      '  <text x="504" y="234" text-anchor="end" fill="#a7f3d0" font-family="system-ui,sans-serif" font-size="12" font-weight="700">Tegangan sama &bull; Arus bercabang</text>',
      '  <path d="M 76 296 L 76 260 L 420 260 M 420 348 L 76 348 L 76 314" fill="none" stroke="#475569" stroke-width="5" stroke-linejoin="round"/>',
      '  <line x1="200" y1="260" x2="200" y2="348" stroke="#475569" stroke-width="5"/>',
      '  <line x1="310" y1="260" x2="310" y2="348" stroke="#475569" stroke-width="5"/>',
      '  <line x1="420" y1="260" x2="420" y2="348" stroke="#475569" stroke-width="5"/>',
      '  <path class="flow-dash-fast" d="M 76 296 L 76 260 L 420 260 M 420 348 L 76 348 L 76 314" fill="none" stroke="#34d399" stroke-width="3" stroke-linejoin="round"/>',
      '  <line class="flow-dash" x1="200" y1="260" x2="200" y2="348" stroke="#34d399" stroke-width="3"/>',
      '  <line class="flow-dash" x1="310" y1="260" x2="310" y2="348" stroke="#34d399" stroke-width="3"/>',
      '  <line class="flow-dash" x1="420" y1="260" x2="420" y2="348" stroke="#34d399" stroke-width="3"/>',
      '  <circle cx="200" cy="260" r="5" fill="#6ee7b7"/>',
      '  <circle cx="310" cy="260" r="5" fill="#6ee7b7"/>',
      '  <circle cx="200" cy="348" r="5" fill="#6ee7b7"/>',
      '  <circle cx="310" cy="348" r="5" fill="#6ee7b7"/>',
      '  <rect x="64" y="294" width="24" height="22" fill="#132238"/>',
      '  <line x1="56" y1="298" x2="96" y2="298" stroke="#f8fafc" stroke-width="4" stroke-linecap="round"/>',
      '  <line x1="65" y1="312" x2="87" y2="312" stroke="#94a3b8" stroke-width="5" stroke-linecap="round"/>',
      '  <text x="44" y="300" fill="#fca5a5" font-family="system-ui,sans-serif" font-size="16" font-weight="800">+</text>',
      '  <text x="44" y="321" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="17" font-weight="800">&minus;</text>',
      '  <circle cx="200" cy="304" r="34" fill="url(#bulb-glow-bright)"/>',
      '  <circle cx="200" cy="304" r="16" fill="#fef08a" stroke="#eab308" stroke-width="3"/>',
      '  <path d="M 193 304 L 197 298 L 203 310 L 207 304" fill="none" stroke="#a16207" stroke-width="2.2" stroke-linecap="round"/>',
      '  <text x="230" y="309" fill="#ecfdf5" font-family="system-ui,sans-serif" font-size="12" font-weight="700">L<tspan dy="3" font-size="9">1</tspan></text>',
      '  <circle cx="310" cy="304" r="34" fill="url(#bulb-glow-bright)"/>',
      '  <circle cx="310" cy="304" r="16" fill="#fef08a" stroke="#eab308" stroke-width="3"/>',
      '  <path d="M 303 304 L 307 298 L 313 310 L 317 304" fill="none" stroke="#a16207" stroke-width="2.2" stroke-linecap="round"/>',
      '  <text x="340" y="309" fill="#ecfdf5" font-family="system-ui,sans-serif" font-size="12" font-weight="700">L<tspan dy="3" font-size="9">2</tspan></text>',
      '  <circle cx="420" cy="304" r="34" fill="url(#bulb-glow-bright)"/>',
      '  <circle cx="420" cy="304" r="16" fill="#fef08a" stroke="#eab308" stroke-width="3"/>',
      '  <path d="M 413 304 L 417 298 L 423 310 L 427 304" fill="none" stroke="#a16207" stroke-width="2.2" stroke-linecap="round"/>',
      '  <text x="450" y="309" fill="#ecfdf5" font-family="system-ui,sans-serif" font-size="12" font-weight="700">L<tspan dy="3" font-size="9">3</tspan></text>',
      '</svg>'
    ].join("\n");
  }

  /* -------------------------------------------------------------------
     RENDER LAYAR 2: TEORI INTI (3 DIAGRAM SVG & RUMUS)
     ------------------------------------------------------------------- */
  function diagramSeriSvg() {
    return [
      '<svg viewBox="0 0 340 165" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Diagram skema rangkaian seri tiga hambatan">',
      '  <path d="M 42 70 L 42 38 L 72 38 M 124 38 L 150 38 M 202 38 L 228 38 M 280 38 L 308 38 L 308 130 L 42 130 L 42 84" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
      '  <polyline points="72,38 78,38 83,28 91,48 99,28 107,48 115,28 120,38 124,38" fill="none" stroke="#0369a1" stroke-width="3" stroke-linejoin="round"/>',
      '  <polyline points="150,38 156,38 161,28 169,48 177,28 185,48 193,28 198,38 202,38" fill="none" stroke="#0369a1" stroke-width="3" stroke-linejoin="round"/>',
      '  <polyline points="228,38 234,38 239,28 247,48 255,28 263,48 271,28 276,38 280,38" fill="none" stroke="#0369a1" stroke-width="3" stroke-linejoin="round"/>',
      '  <line x1="27" y1="70" x2="57" y2="70" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round"/>',
      '  <line x1="34" y1="84" x2="50" y2="84" stroke="#0f172a" stroke-width="5.5" stroke-linecap="round"/>',
      '  <text x="17" y="69" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="14" font-weight="800">+</text>',
      '  <text x="18" y="92" fill="#475569" font-family="system-ui,sans-serif" font-size="16" font-weight="800">&minus;</text>',
      '  <text x="15" y="114" fill="#0f172a" font-family="system-ui,sans-serif" font-size="13" font-weight="800">V</text>',
      '  <text x="98" y="21" text-anchor="middle" fill="#075985" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">1</tspan></text>',
      '  <text x="176" y="21" text-anchor="middle" fill="#075985" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">2</tspan></text>',
      '  <text x="254" y="21" text-anchor="middle" fill="#075985" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">3</tspan></text>',
      '  <polygon points="184,130 171,123 171,137" fill="#0f766e" transform="rotate(180 177 130)"/>',
      '  <text x="176" y="152" text-anchor="middle" fill="#0f766e" font-family="system-ui,sans-serif" font-size="13" font-weight="800">Arus I sama di setiap titik</text>',
      '</svg>'
    ].join("\n");
  }

  function diagramParalelSvg() {
    return [
      '<svg viewBox="0 0 340 165" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Diagram skema rangkaian paralel tiga hambatan">',
      '  <path d="M 42 70 L 42 28 L 274 28 M 274 134 L 42 134 L 42 84" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
      '  <path d="M 114 28 L 114 54 M 114 108 L 114 134" fill="none" stroke="#0f172a" stroke-width="3"/>',
      '  <path d="M 194 28 L 194 54 M 194 108 L 194 134" fill="none" stroke="#0f172a" stroke-width="3"/>',
      '  <path d="M 274 28 L 274 54 M 274 108 L 274 134" fill="none" stroke="#0f172a" stroke-width="3"/>',
      '  <polyline points="114,54 114,60 104,65 124,73 104,81 124,89 104,97 114,102 114,108" fill="none" stroke="#0369a1" stroke-width="3" stroke-linejoin="round"/>',
      '  <polyline points="194,54 194,60 184,65 204,73 184,81 204,89 184,97 194,102 194,108" fill="none" stroke="#0369a1" stroke-width="3" stroke-linejoin="round"/>',
      '  <polyline points="274,54 274,60 264,65 284,73 264,81 284,89 264,97 274,102 274,108" fill="none" stroke="#0369a1" stroke-width="3" stroke-linejoin="round"/>',
      '  <circle cx="114" cy="28" r="4.5" fill="#0f766e"/>',
      '  <circle cx="194" cy="28" r="4.5" fill="#0f766e"/>',
      '  <circle cx="114" cy="134" r="4.5" fill="#0f766e"/>',
      '  <circle cx="194" cy="134" r="4.5" fill="#0f766e"/>',
      '  <line x1="27" y1="70" x2="57" y2="70" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round"/>',
      '  <line x1="34" y1="84" x2="50" y2="84" stroke="#0f172a" stroke-width="5.5" stroke-linecap="round"/>',
      '  <text x="17" y="69" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="14" font-weight="800">+</text>',
      '  <text x="18" y="92" fill="#475569" font-family="system-ui,sans-serif" font-size="16" font-weight="800">&minus;</text>',
      '  <text x="15" y="114" fill="#0f172a" font-family="system-ui,sans-serif" font-size="13" font-weight="800">V</text>',
      '  <text x="77" y="19" text-anchor="middle" fill="#0f766e" font-family="system-ui,sans-serif" font-size="12" font-weight="800">I<tspan dy="3" font-size="9">tot</tspan></text>',
      '  <text x="131" y="85" fill="#075985" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">1</tspan></text>',
      '  <text x="211" y="85" fill="#075985" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">2</tspan></text>',
      '  <text x="291" y="85" fill="#075985" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">3</tspan></text>',
      '  <text x="194" y="155" text-anchor="middle" fill="#0f766e" font-family="system-ui,sans-serif" font-size="13" font-weight="800">Tegangan V sama di tiap cabang</text>',
      '</svg>'
    ].join("\n");
  }

  function diagramCampuranSvg() {
    return [
      '<svg viewBox="0 0 340 165" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Diagram skema rangkaian campuran R1 seri terhadap paralel R2 dan R3">',
      '  <rect x="148" y="42" width="168" height="82" rx="10" fill="#e0f2fe" fill-opacity="0.45" stroke="#0369a1" stroke-width="1.5" stroke-dasharray="5 4"/>',
      '  <path d="M 42 70 L 42 30 L 66 30 M 118 30 L 274 30 M 274 134 L 42 134 L 42 84" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
      '  <path d="M 174 30 L 174 56 M 174 110 L 174 134" fill="none" stroke="#0f172a" stroke-width="3"/>',
      '  <path d="M 274 30 L 274 56 M 274 110 L 274 134" fill="none" stroke="#0f172a" stroke-width="3"/>',
      '  <polyline points="66,30 72,30 77,20 85,40 93,20 101,40 109,20 114,30 118,30" fill="none" stroke="#0369a1" stroke-width="3" stroke-linejoin="round"/>',
      '  <polyline points="174,56 174,62 164,67 184,75 164,83 184,91 164,99 174,104 174,110" fill="none" stroke="#0f766e" stroke-width="3" stroke-linejoin="round"/>',
      '  <polyline points="274,56 274,62 264,67 284,75 264,83 284,91 264,99 274,104 274,110" fill="none" stroke="#0f766e" stroke-width="3" stroke-linejoin="round"/>',
      '  <circle cx="174" cy="30" r="4.5" fill="#0f766e"/>',
      '  <circle cx="174" cy="134" r="4.5" fill="#0f766e"/>',
      '  <line x1="27" y1="70" x2="57" y2="70" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round"/>',
      '  <line x1="34" y1="84" x2="50" y2="84" stroke="#0f172a" stroke-width="5.5" stroke-linecap="round"/>',
      '  <text x="17" y="69" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="14" font-weight="800">+</text>',
      '  <text x="18" y="92" fill="#475569" font-family="system-ui,sans-serif" font-size="16" font-weight="800">&minus;</text>',
      '  <text x="15" y="114" fill="#0f172a" font-family="system-ui,sans-serif" font-size="13" font-weight="800">V</text>',
      '  <text x="92" y="15" text-anchor="middle" fill="#075985" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">1</tspan></text>',
      '  <text x="192" y="87" fill="#0f766e" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">2</tspan></text>',
      '  <text x="292" y="87" fill="#0f766e" font-family="system-ui,sans-serif" font-size="13" font-weight="800">R<tspan dy="3" font-size="10">3</tspan></text>',
      '  <text x="228" y="155" text-anchor="middle" fill="#075985" font-family="system-ui,sans-serif" font-size="12" font-weight="800">Blok paralel (R<tspan dy="3" font-size="9">p</tspan><tspan dy="-3">) seri dengan R</tspan><tspan dy="3" font-size="9">1</tspan></text>',
      '</svg>'
    ].join("\n");
  }

  function renderPanduanPanels() {
    var teoriPanel = document.getElementById("panel-teori");
    if (teoriPanel) {
      teoriPanel.innerHTML = [
        '<div class="theory-intro-bar">',
        '  <div class="concept-pill-card">',
        '    <h3>Hukum Ohm</h3>',
        '    <p>Kuat arus (<strong>I</strong>) sebanding dengan tegangan (<strong>V</strong>) dan berbanding terbalik dengan hambatan (<strong>R</strong>): <strong>I = V / R</strong> atau <strong>V = I &times; R</strong>.</p>',
        '  </div>',
        '  <div class="concept-pill-card">',
        '    <h3>Hukum I Kirchhoff</h3>',
        '    <p>Pada setiap titik percabangan (simpul), jumlah kuat arus yang masuk sama dengan jumlah kuat arus yang keluar: <strong>&Sigma;I<sub>masuk</sub> = &Sigma;I<sub>keluar</sub></strong>.</p>',
        '  </div>',
        '  <div class="concept-pill-card">',
        '    <h3>Daya &amp; Kecerahan Lampu</h3>',
        '    <p>Kecerahan lampu ditentukan oleh daya listrik <strong>P = V &times; I = I&sup2;R = V&sup2;/R</strong>. Semakin besar daya yang diserap lampu, semakin terang nyalanya.</p>',
        '  </div>',
        '</div>',

        '<div class="theory-grid">',
        '  <article class="card theory-card">',
        '    <h3>Rangkaian Seri <span class="theory-tag">1 Jalur</span></h3>',
        '    <div class="theory-diagram-box">' + diagramSeriSvg() + '</div>',
        '    <div class="formula-box">R<sub>s</sub> = R<sub>1</sub> + R<sub>2</sub> + R<sub>3</sub><br>I<sub>tot</sub> = I<sub>1</sub> = I<sub>2</sub> = I<sub>3</sub><br>V<sub>tot</sub> = V<sub>1</sub> + V<sub>2</sub> + V<sub>3</sub></div>',
        '    <ul class="theory-points">',
        '      <li>Lampu berhambatan <strong>terbesar</strong> menyerap daya terbesar (paling terang).</li>',
        '      <li>Jika satu lampu putus, arus berhenti (0 A) dan seluruh lampu padam.</li>',
        '    </ul>',
        '  </article>',

        '  <article class="card theory-card">',
        '    <h3>Rangkaian Paralel <span class="theory-tag">Bercabang</span></h3>',
        '    <div class="theory-diagram-box">' + diagramParalelSvg() + '</div>',
        '    <div class="formula-box">1/R<sub>p</sub> = 1/R<sub>1</sub> + 1/R<sub>2</sub> + 1/R<sub>3</sub><br>V<sub>tot</sub> = V<sub>1</sub> = V<sub>2</sub> = V<sub>3</sub><br>I<sub>tot</sub> = I<sub>1</sub> + I<sub>2</sub> + I<sub>3</sub></div>',
        '    <ul class="theory-points">',
        '      <li>Lampu berhambatan <strong>terkecil</strong> mengalirkan arus dan daya terbesar (paling terang).</li>',
        '      <li>Jika satu lampu putus, cabang lain tetap menyala normal.</li>',
        '    </ul>',
        '  </article>',

        '  <article class="card theory-card">',
        '    <h3>Campuran <span class="theory-tag">R<sub>1</sub> + (R<sub>2</sub> &parallel; R<sub>3</sub>)</span></h3>',
        '    <div class="theory-diagram-box">' + diagramCampuranSvg() + '</div>',
        '    <div class="formula-box">R<sub>p</sub> = (R<sub>2</sub>&middot;R<sub>3</sub>)/(R<sub>2</sub>+R<sub>3</sub>)<br>R<sub>tot</sub> = R<sub>1</sub> + R<sub>p</sub> | I<sub>1</sub> = I<sub>2</sub> + I<sub>3</sub><br>V<sub>23</sub> = V<sub>tot</sub> &minus; V<sub>1</sub></div>',
        '    <ul class="theory-points">',
        '      <li>Jika R<sub>1</sub> putus, seluruh lampu padam karena memutus jalur utama.</li>',
        '      <li>Jika R<sub>2</sub> putus, R<sub>1</sub> dan R<sub>3</sub> menjadi seri murni: R<sub>1</sub> meredup, R<sub>3</sub> makin terang.</li>',
        '    </ul>',
        '  </article>',
        '</div>',

        '<div class="theory-note-bar" role="note">',
        '  Asumsi model praktikum: Sumber tegangan diperlakukan sebagai baterai ideal dengan hambatan dalam <strong>r = 0 &Omega;</strong> dan kabel penghubung tanpa hambatan agar fokus konsep tetap tajam.',
        '</div>'
      ].join("\n");
    }

    var prosedurPanel = document.getElementById("panel-prosedur");
    if (prosedurPanel) {
      prosedurPanel.innerHTML = [
        '<div class="proc-layout">',
        '  <section class="card" aria-labelledby="proc-tools-heading">',
        '    <h3 class="section-heading-sm" id="proc-tools-heading">Pengenalan Alat &amp; Variabel</h3>',
        '    <div class="tool-grid">',
        '      <div class="tool-card">',
        '        <span class="tool-symbol" aria-hidden="true">V</span>',
        '        <div class="tool-info"><strong>Catu Daya / Baterai DC</strong><span>Tegangan sumber diatur 3&ndash;24 Volt (langkah 1 V).</span></div>',
        '      </div>',
        '      <div class="tool-card">',
        '        <span class="tool-symbol" aria-hidden="true">&Omega;</span>',
        '        <div class="tool-info"><strong>Beban R<sub>1</sub>, R<sub>2</sub>, R<sub>3</sub></strong><span>Bisa ditampilkan sebagai lampu pijar atau resistor (2&ndash;20 &Omega;).</span></div>',
        '      </div>',
        '      <div class="tool-card">',
        '        <span class="tool-symbol" aria-hidden="true">ON</span>',
        '        <div class="tool-info"><strong>Sakelar Utama &amp; Cabang</strong><span>Ketuk langsung untuk menyambung atau memutus beban.</span></div>',
        '      </div>',
        '      <div class="tool-card">',
        '        <span class="tool-symbol" aria-hidden="true">A</span>',
        '        <div class="tool-info"><strong>Amperemeter Virtual</strong><span>Mengukur kuat arus listrik total dan tiap cabang (Ampere).</span></div>',
        '      </div>',
        '      <div class="tool-card">',
        '        <span class="tool-symbol" aria-hidden="true">&Delta;V</span>',
        '        <div class="tool-info"><strong>Voltmeter Virtual</strong><span>Mengukur beda potensial di tiap beban maupun sumber (Volt).</span></div>',
        '      </div>',
        '      <div class="tool-card">',
        '        <span class="tool-symbol" aria-hidden="true">e&minus;</span>',
        '        <div class="tool-info"><strong>Arah Arus Listrik</strong><span>Ubah antara arus konvensional (+ ke &minus;) dan aliran elektron (&minus; ke +).</span></div>',
        '      </div>',
        '    </div>',
        '    <div class="formula-box" style="margin-top: 10px;">',
        '      Tip layar sentuh: Gunakan tombol <strong>&minus; / +</strong> di samping slider untuk mengatur angka tepat, lalu tekan <strong>Catat ke LKPD</strong> setiap selesai menguji skenario.',
        '    </div>',
        '  </section>',

        '  <section class="card" aria-labelledby="proc-steps-heading">',
        '    <h3 class="section-heading-sm" id="proc-steps-heading">Langkah Percobaan Berurutan</h3>',
        '    <ol class="proc-steps">',
        '      <li class="proc-step-item"><span class="proc-step-num">1</span><span>Pilih topologi <strong>Seri</strong> dan aktifkan <strong>Skenario 1</strong> (hambatan identik 6 &Omega;, 6 &Omega;, 6 &Omega;) dengan tegangan 12 V. Amati arus, tegangan tiap lampu, dan nyalanya, lalu tekan <strong>Catat ke LKPD</strong>.</span></li>',
        '      <li class="proc-step-item"><span class="proc-step-num">2</span><span>Tanpa mengubah nilai tegangan dan resistor, beralihlah ke topologi <strong>Paralel</strong>. Bandingkan <em>R<sub>total</sub></em>, <em>I<sub>total</sub></em>, serta tingkat kecerahan lampu, lalu catat datanya ke LKPD.</span></li>',
        '      <li class="proc-step-item"><span class="proc-step-num">3</span><span>Jalankan <strong>Skenario 2</strong> (hambatan berbeda 3 &Omega;, 6 &Omega;, 12 &Omega;) pada rangkaian <strong>Seri</strong> dan <strong>Paralel</strong>. Buktikan lampu mana yang paling terang di kedua topologi tersebut.</span></li>',
        '      <li class="proc-step-item"><span class="proc-step-num">4</span><span>Buka topologi <strong>Campuran</strong>, kemudian amati pembagian arus pada simpul cabang dan tegangan tiap lampu untuk membuktikan Hukum Ohm dan Hukum I Kirchhoff.</span></li>',
        '      <li class="proc-step-item"><span class="proc-step-num">5</span><span>Uji <strong>Skenario 3</strong> (putus lampu <em>R<sub>2</sub></em>) pada ketiga topologi. Catat perbedaannya: lampu mana yang padam, tetap stabil, meredup, atau justru menyala lebih terang.</span></li>',
        '      <li class="proc-step-item"><span class="proc-step-num">6</span><span>Masuk ke layar <strong>LKPD &amp; Evaluasi</strong> untuk mengisi refleksi pengamatan, menyalin atau mengunduh hasil lokal, lalu kerjakan 5 soal penerapan studi kasus.</span></li>',
        '    </ol>',
        '  </section>',
        '</div>'
      ].join("\n");
    }
  }

  /* -------------------------------------------------------------------
     RENDER LAYAR 5: IDENTITAS KREATOR & KREDIT
     ------------------------------------------------------------------- */
  function renderKreatorScreen() {
    var slot = document.getElementById("kreator-content-slot");
    if (!slot) return;

    slot.innerHTML = [
      '<div class="creator-layout">',
      '  <section class="card creator-card" aria-labelledby="creator-section-title">',
      '    <div class="creator-profile-head">',
      '      <div class="creator-avatar" aria-hidden="true">W</div>',
      '      <div>',
      '        <h2 class="creator-name" id="creator-section-title">Wahyudi</h2>',
      '        <p class="creator-role">Kreator Laboratorium Maya (Individu)</p>',
      '      </div>',
      '    </div>',
      '    <ul class="creator-meta-list">',
      '      <li><span class="meta-label">Instansi Asal</span><span class="meta-val">UPT SMAN 1 Balongpanggang, Gresik, Jawa Timur</span></li>',
      '      <li><span class="meta-label">Judul Bahan Ajar</span><span class="meta-val">Rangkaian Listrik Seri dan Paralel</span></li>',
      '      <li><span class="meta-label">Tipe &amp; Format Media</span><span class="meta-val">Laboratorium Maya Interaktif (SPA HTML/CSS/JS, Rasio 16:9)</span></li>',
      '      <li><span class="meta-label">Target Perangkat Utama</span><span class="meta-val">Interactive Flat Panel (IFP) &amp; layar sentuh lintas OS/peramban</span></li>',
      '    </ul>',
      '    <div><span class="badge-offline">&#10003; 100% Offline &bull; Tanpa Server Eksternal</span></div>',
      '  </section>',

      '  <section class="card creator-card" aria-labelledby="credit-section-title">',
      '    <h2 class="section-heading-sm" id="credit-section-title" style="font-size: 1.15rem; margin-bottom: 0;">Kredit Aset, Referensi &amp; Kepatuhan</h2>',
      '    <ul class="credit-list">',
      '      <li><strong>Aset Visual:</strong> Seluruh ikon, diagram skema teori, dan ilustrasi simulasi dibangun secara kustom menggunakan vektor <strong>SVG offline</strong> bebas hak cipta (tidak memuat gambar stok berbayar maupun gambar hasil generator AI eksternal di dalam paket aplikasi).</li>',
      '      <li><strong>Aset Audio:</strong> Efek suara antarmuka disintesis secara lokal menggunakan <strong>Web Audio API</strong> (0 KB file eksternal, bebas hak cipta) dan dapat dimatikan kapan saja lewat tombol <em>Suara</em>.</li>',
      '      <li><strong>Rujukan Substansi:</strong> Konsep Hukum Ohm, Hukum I Kirchhoff, daya listrik, serta analisis rangkaian seri, paralel, dan campuran selaras dengan buku teks Fisika kurikulum yang berlaku (Kemendikdasmen).</li>',
      '      <li><strong>Asumsi Model:</strong> Simulasi menggunakan model catu daya ideal (<em>r</em> = 0 &Omega;) dan kabel penghubung ideal tanpa hambatan.</li>',
      '      <li><strong>Privasi &amp; Keamanan:</strong> Seluruh catatan pengamatan LKPD hanya disimpan sementara di perangkat pengguna tanpa dikirim ke server mana pun, serta bebas konten komersial atau tautan berbayar.</li>',
      '    </ul>',
      '    <div class="creator-actions">',
      '      <button type="button" class="btn btn-primary" data-nav-target="simulasi">Kembali ke Simulasi</button>',
      '      <button type="button" class="btn btn-secondary" data-nav-target="cover">Ke Laman Muka</button>',
      '    </div>',
      '  </section>',
      '</div>'
    ].join("\n");
  }

  /* -------------------------------------------------------------------
     PENANGKAP ERROR GLOBAL DENGAN THROTTLE (Cegah Spam Toast)
     ------------------------------------------------------------------- */
  function bindGlobalErrorHandler() {
    window.addEventListener("error", function () {
      var now = Date.now();
      if (now - lastErrorToastAt < 4000) return;
      lastErrorToastAt = now;
      showToast(
        "Terjadi kendala ringan pada antarmuka. Coba ulangi tindakan terakhir.",
        2800
      );
    });
  }

  /* -------------------------------------------------------------------
     API PUBLIK UNTUK MODUL LAIN (simulation.js, lkpd-evaluasi.js, audio.js)
     ------------------------------------------------------------------- */
  window.LabApp = {
    STEPS: STEPS,
    getState: function () {
      return state;
    },
    goToStep: goToStep,
    setActiveTab: setActiveTab,
    showToast: showToast,
    showConfirmModal: showConfirmModal,
    closeConfirmModal: closeConfirmModal,
    playSfx: playSfx,
    isAudioMuted: function () {
      return state.audioMuted;
    },
    escapeHtml: escapeHtml,
    safeSave: safeSave,
    safeLoad: safeLoad,
    updateLkpdBadge: updateLkpdBadge,
    fitStage16x9: function () {
      fitStage16x9(true);
    },
    isFullscreenSupported: isFullscreenSupported,
    auditNoOverflow: auditNoOverflow,
    onStepChange: function (listener) {
      if (typeof listener === "function") {
        state.stepChangeListeners.push(listener);
      }
    },
    onTabChange: function (listener) {
      if (typeof listener === "function") {
        state.tabChangeListeners.push(listener);
      }
    }
  };

  /* -------------------------------------------------------------------
     INISIALISASI APLIKASI
     ------------------------------------------------------------------- */
  function init() {
    bindGlobalErrorHandler();

    fitStage16x9(true);
    bindViewportScaler();
    bindFullscreenToggle();

    renderCoverVisual();
    renderPanduanPanels();
    renderKreatorScreen();

    bindConfirmModalEvents();
    bindAudioToggle();
    bindNavigationEvents();
    bindTabEvents();

    setActiveTab("panduan", state.activeTabs.panduan, { silent: true });
    setActiveTab("lkpd", state.activeTabs.lkpd, { silent: true });
    goToStep("cover", { silent: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

/* =====================================================================
   MODUL TERINTEGRASI: Paginasi Zero-Scroll Halaman Teori (LabTheoryPager)
   - Desktop / Laptop / IFP 16:9: 2 halaman (Konsep Dasar | Topologi 3 Kolom)
   - Layar sempit (<= 760px) / tablet portrait (<= 900px): 4 halaman (1 kartu/hal)
   - Non-destruktif (memindahkan node asli), bebas loop MutationObserver
   ===================================================================== */

(function () {
  "use strict";

  var STORAGE_KEY_PAGE = "lab_maya_sp_theory_page_v1";
  var currentPage = 0;
  var totalPages = 0;
  var currentMode = ""; /* "landscape" | "portrait" | "generic" */
  var origParts = null;
  var lockedAncestors = [];
  var isMutating = false;
  var stepHookBound = false;
  var resizeTimer = null;
  var panelObserver = null;
  var parentObserver = null;

  function toArray(list) {
    var arr = [];
    if (!list) return arr;
    var i;
    for (i = 0; i < list.length; i++) {
      arr.push(list[i]);
    }
    return arr;
  }

  function findTheoryPanel() {
    return (
      document.getElementById("panel-teori") ||
      document.querySelector('[data-panel="teori"]') ||
      document.querySelector('[data-screen="teori"]')
    );
  }

  function isNarrowPortrait() {
    var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    var vh = window.innerHeight || document.documentElement.clientHeight || 720;
    return vw <= 760 || (vw <= 900 && vh > vw);
  }

  function isPanelVisible(panel) {
    if (!panel || panel.hidden) return false;
    var st = null;
    try {
      st = window.getComputedStyle(panel);
      if (st && (st.display === "none" || st.visibility === "hidden")) {
        return false;
      }
    } catch (err) {
      /* Abaikan jika getComputedStyle tidak tersedia */
    }
    if (st && st.position === "fixed") return true;
    return panel.offsetParent !== null;
  }

  function playClickSfx() {
    if (window.LabApp && typeof window.LabApp.playSfx === "function") {
      window.LabApp.playSfx("click");
    }
  }

  function savePageIndex(idx) {
    if (window.LabApp && typeof window.LabApp.safeSave === "function") {
      window.LabApp.safeSave(STORAGE_KEY_PAGE, idx);
    }
  }

  function loadPageIndex() {
    if (window.LabApp && typeof window.LabApp.safeLoad === "function") {
      var saved = window.LabApp.safeLoad(STORAGE_KEY_PAGE, 0);
      var parsed = parseInt(saved, 10);
      return !isNaN(parsed) && parsed >= 0 ? parsed : 0;
    }
    return 0;
  }

  /* -------------------------------------------------------------------
     MANAJEMEN OBSERVER & KUNCI ANCESTOR (ANTI INFINITE LOOP)
     ------------------------------------------------------------------- */
  function disconnectObservers() {
    if (panelObserver) panelObserver.disconnect();
    if (parentObserver) parentObserver.disconnect();
  }

  function connectObservers(panel) {
    if (typeof MutationObserver !== "function" || !panel) return;

    disconnectObservers();

    if (!panelObserver) {
      panelObserver = new MutationObserver(function (mutations) {
        if (isMutating) return;
        var p = findTheoryPanel();
        if (!p) return;

        var needRebuild = false;
        var needLockSync = false;
        var i;
        for (i = 0; i < mutations.length; i++) {
          if (mutations[i].type === "childList") {
            if (!p.querySelector('[data-theory-pager="1"]')) {
              needRebuild = true;
            }
          } else if (mutations[i].type === "attributes") {
            needLockSync = true;
          }
        }
        if (needRebuild) {
          initOrRefresh(true);
        } else if (needLockSync) {
          syncAncestorLocks(p);
          if (
            origParts &&
            origParts.mode === "generic" &&
            isPanelVisible(p) &&
            !p.querySelector('[data-theory-pager="1"]')
          ) {
            initOrRefresh(false);
          }
        }
      });
    }

    panelObserver.observe(panel, {
      attributes: true,
      attributeFilter: ["hidden", "class", "style"],
      childList: true
    });

    if (panel.parentElement) {
      if (!parentObserver) {
        parentObserver = new MutationObserver(function () {
          if (isMutating) return;
          var p = findTheoryPanel();
          if (!p) return;
          syncAncestorLocks(p);
          if (
            origParts &&
            origParts.mode === "generic" &&
            isPanelVisible(p) &&
            !p.querySelector('[data-theory-pager="1"]')
          ) {
            initOrRefresh(false);
          }
        });
      }
      var ancestor = panel.parentElement;
      while (
        ancestor &&
        ancestor !== document.body &&
        ancestor !== document.documentElement
      ) {
        parentObserver.observe(ancestor, {
          attributes: true,
          attributeFilter: ["hidden", "class", "style"]
        });
        if (ancestor.classList && ancestor.classList.contains("stage-body")) {
          break;
        }
        ancestor = ancestor.parentElement;
      }
    }
  }

  function getDesiredLockAncestors(panel) {
    var desired = [];
    if (!panel || !isPanelVisible(panel)) return desired;
    var node = panel.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      if (node.classList) {
        desired.push(node);
      }
      if (node.classList && node.classList.contains("stage-body")) {
        break;
      }
      node = node.parentElement;
    }
    return desired;
  }

  function syncAncestorLocks(panel) {
    var manageObservers = !isMutating;
    if (manageObservers) {
      isMutating = true;
      disconnectObservers();
    }

    var changed = false;
    try {
      var desired = getDesiredLockAncestors(panel);
      var i;
      for (i = 0; i < lockedAncestors.length; i++) {
        var oldEl = lockedAncestors[i];
        if (
          oldEl &&
          desired.indexOf(oldEl) === -1 &&
          oldEl.classList &&
          oldEl.classList.contains("theory-ancestor-lock")
        ) {
          oldEl.classList.remove("theory-ancestor-lock");
          changed = true;
        }
      }
      for (i = 0; i < desired.length; i++) {
        var newEl = desired[i];
        if (
          newEl &&
          newEl.classList &&
          !newEl.classList.contains("theory-ancestor-lock")
        ) {
          newEl.classList.add("theory-ancestor-lock");
          changed = true;
        }
      }
      lockedAncestors = desired;
    } finally {
      if (manageObservers) {
        isMutating = false;
        if (panel) connectObservers(panel);
      }
    }
    return changed;
  }

  /* -------------------------------------------------------------------
     UTILITAS EKSTRAKSI & PENYUSUNAN SUB-HALAMAN
     ------------------------------------------------------------------- */
  function ensureSvgAspectRatio(container) {
    if (!container) return;
    var svgs = container.querySelectorAll(".theory-diagram-box svg");
    var i;
    for (i = 0; i < svgs.length; i++) {
      if (!svgs[i].getAttribute("preserveAspectRatio")) {
        svgs[i].setAttribute("preserveAspectRatio", "xMidYMid meet");
      }
    }
  }

  function extractCardTitle(cardEl, fallbackTitle) {
    if (!cardEl) return fallbackTitle;
    var h = cardEl.querySelector("h3, h4");
    if (!h) return fallbackTitle;
    var text = "";
    var i;
    for (i = 0; i < h.childNodes.length; i++) {
      var child = h.childNodes[i];
      if (
        child.nodeType === 1 &&
        child.classList &&
        child.classList.contains("theory-tag")
      ) {
        continue;
      }
      text += child.textContent || "";
    }
    text = text.replace(/\s+/g, " ").trim();
    return text || fallbackTitle;
  }

  function containsAny(container, targets) {
    var i;
    for (i = 0; i < targets.length; i++) {
      if (
        targets[i] &&
        (container === targets[i] || container.contains(targets[i]))
      ) {
        return true;
      }
    }
    return false;
  }

  function extractOriginalParts(panel) {
    var intro = panel.querySelector(".theory-intro-bar");
    var grid = panel.querySelector(".theory-grid");
    var note = panel.querySelector(".theory-note-bar");

    if (intro || grid) {
      var cards = grid ? toArray(grid.querySelectorAll(".theory-card")) : [];
      var extras = [];
      var children = toArray(panel.children);
      var i;
      for (i = 0; i < children.length; i++) {
        if (!containsAny(children[i], [intro, grid, note])) {
          extras.push(children[i]);
        }
      }
      return {
        mode: "structured",
        intro: intro,
        grid: grid,
        note: note,
        cards: cards,
        extras: extras
      };
    }

    return {
      mode: "generic",
      blocks: toArray(panel.children)
    };
  }

  function clearPanelChildren(panel) {
    while (panel.firstChild) {
      panel.removeChild(panel.firstChild);
    }
  }

  function restoreGenericBlocks(panel, blocks) {
    clearPanelChildren(panel);
    var i;
    for (i = 0; i < blocks.length; i++) {
      panel.appendChild(blocks[i]);
    }
  }

  function buildSubpageEl(title, bodyClass, nodes, pageIndex) {
    var section = document.createElement("section");
    section.className = "theory-subpage";
    section.setAttribute("data-theory-subpage", String(pageIndex));

    if (title) {
      var h = document.createElement("h3");
      h.className = "theory-subpage-title";
      h.setAttribute("tabindex", "-1");
      h.textContent = title;
      section.appendChild(h);
    }

    var body = document.createElement("div");
    body.className = "theory-subpage-body " + (bodyClass || "");
    var i;
    for (i = 0; i < nodes.length; i++) {
      if (nodes[i]) body.appendChild(nodes[i]);
    }
    section.appendChild(body);
    return section;
  }

  function buildNavBar(labels, showNav) {
    var nav = document.createElement("nav");
    nav.className = "theory-subpage-nav";
    nav.setAttribute("aria-label", "Navigasi halaman teori");
    if (!showNav) {
      nav.style.display = "none";
      return nav;
    }

    var prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-secondary theory-nav-btn";
    prevBtn.setAttribute("data-theory-prev", "1");
    prevBtn.setAttribute("aria-label", "Halaman sebelumnya");
    prevBtn.innerHTML =
      '<span class="theory-nav-label-full">← Halaman Sebelumnya</span>' +
      '<span class="theory-nav-label-short">← Sebelum</span>';

    var center = document.createElement("div");
    center.className = "theory-nav-center";

    var dotsWrap = document.createElement("div");
    dotsWrap.className = "theory-page-dots";
    dotsWrap.setAttribute("role", "group");
    dotsWrap.setAttribute("aria-label", "Pilih halaman teori");

    var i;
    for (i = 0; i < labels.length; i++) {
      var dot = document.createElement("button");
      dot.type = "button";
      dot.className = "theory-page-dot";
      dot.setAttribute("data-theory-jump", String(i));
      dot.setAttribute(
        "aria-label",
        "Buka halaman " + (i + 1) + ": " + labels[i].longLabel
      );
      dot.textContent = labels[i].shortLabel;
      dotsWrap.appendChild(dot);
    }

    var indicator = document.createElement("span");
    indicator.className = "theory-page-indicator";
    indicator.setAttribute("data-theory-indicator", "1");
    indicator.setAttribute("aria-live", "polite");

    center.appendChild(dotsWrap);
    center.appendChild(indicator);

    var nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-primary theory-nav-btn";
    nextBtn.setAttribute("data-theory-next", "1");
    nextBtn.setAttribute("aria-label", "Halaman selanjutnya");
    nextBtn.innerHTML =
      '<span class="theory-nav-label-full">Halaman Selanjutnya →</span>' +
      '<span class="theory-nav-label-short">Lanjut →</span>';

    nav.appendChild(prevBtn);
    nav.appendChild(center);
    nav.appendChild(nextBtn);
    return nav;
  }

  function updatePagerUI(panel, moveFocusToTitle) {
    var pages = panel.querySelectorAll("[data-theory-subpage]");
    if (!pages.length) return;

    totalPages = pages.length;
    var clamped = currentPage;
    if (clamped < 0) clamped = 0;
    if (clamped > totalPages - 1) clamped = totalPages - 1;
    if (clamped !== currentPage) {
      currentPage = clamped;
      savePageIndex(currentPage);
    }

    var i;
    for (i = 0; i < pages.length; i++) {
      pages[i].hidden = i !== currentPage;
    }

    var indicator = panel.querySelector("[data-theory-indicator]");
    if (indicator) {
      indicator.textContent =
        "Halaman " + (currentPage + 1) + " dari " + totalPages;
    }

    var dots = panel.querySelectorAll("[data-theory-jump]");
    for (i = 0; i < dots.length; i++) {
      var active = i === currentPage;
      if (active) {
        dots[i].classList.add("is-active");
        dots[i].setAttribute("aria-current", "page");
      } else {
        dots[i].classList.remove("is-active");
        dots[i].removeAttribute("aria-current");
      }
    }

    var prevBtn = panel.querySelector("[data-theory-prev]");
    var nextBtn = panel.querySelector("[data-theory-next]");
    if (prevBtn) prevBtn.disabled = currentPage === 0;
    if (nextBtn) nextBtn.disabled = currentPage === totalPages - 1;

    if (moveFocusToTitle) {
      var titleEl = pages[currentPage].querySelector(".theory-subpage-title");
      if (titleEl && typeof titleEl.focus === "function") {
        try {
          titleEl.focus();
        } catch (err) {
          /* Tidak kritis */
        }
      }
    }
  }

  function buildStructuredPager(panel, parts, mode) {
    var pager = document.createElement("div");
    pager.className = "theory-pager";
    pager.setAttribute("data-theory-pager", "1");

    var stage = document.createElement("div");
    stage.className = "theory-pager-stage";

    var labels = [];
    var pageIdx = 0;
    var i;

    var p1Nodes = [];
    if (parts.extras && parts.extras.length) {
      for (i = 0; i < parts.extras.length; i++) {
        p1Nodes.push(parts.extras[i]);
      }
    }
    if (parts.intro) p1Nodes.push(parts.intro);
    if (parts.note) p1Nodes.push(parts.note);

    if (p1Nodes.length) {
      stage.appendChild(
        buildSubpageEl(
          mode === "portrait"
            ? "Bagian 1 · Konsep Dasar Listrik"
            : "Bagian 1 · Konsep Dasar Listrik & Asumsi Model",
          "is-concepts",
          p1Nodes,
          pageIdx
        )
      );
      labels.push({
        shortLabel: mode === "portrait" ? "1" : "1. Konsep Dasar",
        longLabel: "Konsep Dasar"
      });
      pageIdx += 1;
    }

    if (parts.grid && parts.cards.length) {
      if (mode === "portrait") {
        for (i = 0; i < parts.cards.length; i++) {
          var card = parts.cards[i];
          var cardTitle = extractCardTitle(card, "Jenis Rangkaian " + (i + 1));
          ensureSvgAspectRatio(card);
          stage.appendChild(
            buildSubpageEl(
              "Bagian " + (pageIdx + 1) + " · " + cardTitle,
              "is-single-card",
              [card],
              pageIdx
            )
          );
          labels.push({
            shortLabel: String(pageIdx + 1),
            longLabel: cardTitle
          });
          pageIdx += 1;
        }
      } else {
        for (i = 0; i < parts.cards.length; i++) {
          parts.grid.appendChild(parts.cards[i]);
        }
        ensureSvgAspectRatio(parts.grid);
        stage.appendChild(
          buildSubpageEl(
            "Bagian " +
              (pageIdx + 1) +
              " · Perbandingan Rangkaian Seri, Paralel & Campuran",
            "is-topologies",
            [parts.grid],
            pageIdx
          )
        );
        labels.push({
          shortLabel: pageIdx + 1 + ". Jenis Rangkaian",
          longLabel: "Jenis Rangkaian"
        });
        pageIdx += 1;
      }
    }

    pager.appendChild(stage);
    pager.appendChild(buildNavBar(labels, labels.length > 1));

    clearPanelChildren(panel);
    panel.classList.add("theory-is-paginated");
    panel.appendChild(pager);
    updatePagerUI(panel, false);
  }

  function buildGenericPager(panel, parts) {
    if (!parts.blocks || !parts.blocks.length) {
      currentMode = "";
      return;
    }

    if (!isPanelVisible(panel)) {
      currentMode = "";
      return;
    }

    restoreGenericBlocks(panel, parts.blocks);
    panel.classList.add("theory-is-paginated");
    syncAncestorLocks(panel);

    var measuredH = panel.clientHeight;
    if (!measuredH || measuredH < 180) {
      var stageBody = document.querySelector(".stage-body");
      if (stageBody && stageBody.clientHeight > 120) {
        measuredH = stageBody.clientHeight - 56;
      }
    }
    var availH = measuredH - 86;
    if (availH < 180) availH = 260;

    var groups = [];
    var curGroup = [];
    var curH = 0;
    var i;

    for (i = 0; i < parts.blocks.length; i++) {
      var blk = parts.blocks[i];
      var h = blk.offsetHeight || 120;
      if (curGroup.length > 0 && curH + h + 10 > availH) {
        groups.push(curGroup);
        curGroup = [blk];
        curH = h;
      } else {
        curGroup.push(blk);
        curH += h + (curGroup.length > 1 ? 10 : 0);
      }
    }
    if (curGroup.length) groups.push(curGroup);

    var pager = document.createElement("div");
    pager.className = "theory-pager";
    pager.setAttribute("data-theory-pager", "1");

    var stage = document.createElement("div");
    stage.className = "theory-pager-stage";

    var labels = [];
    for (i = 0; i < groups.length; i++) {
      stage.appendChild(
        buildSubpageEl(
          groups.length > 1 ? "Ringkasan Teori — Bagian " + (i + 1) : "",
          "is-generic",
          groups[i],
          i
        )
      );
      labels.push({
        shortLabel: String(i + 1),
        longLabel: "Bagian " + (i + 1)
      });
    }

    pager.appendChild(stage);
    pager.appendChild(buildNavBar(labels, labels.length > 1));

    clearPanelChildren(panel);
    panel.classList.add("theory-is-paginated");
    panel.appendChild(pager);
    updatePagerUI(panel, false);
  }

  function bindStepHook() {
    if (stepHookBound) return;
    if (window.LabApp && typeof window.LabApp.onStepChange === "function") {
      stepHookBound = true;
      window.LabApp.onStepChange(function () {
        window.setTimeout(function () {
          var p = findTheoryPanel();
          if (!p) return;
          syncAncestorLocks(p);
          if (isPanelVisible(p) && !p.querySelector('[data-theory-pager="1"]')) {
            initOrRefresh(false);
          }
        }, 0);
      });
    }
  }

  function initOrRefresh(forceExtract) {
    var panel = findTheoryPanel();
    if (!panel) return;
    bindStepHook();

    if (isMutating) return;
    isMutating = true;
    disconnectObservers();

    try {
      var hasPager = Boolean(panel.querySelector('[data-theory-pager="1"]'));
      if (forceExtract || !origParts || !hasPager) {
        origParts = extractOriginalParts(panel);
        currentMode = "";
      }

      if (origParts.mode === "structured") {
        var desiredMode = isNarrowPortrait() ? "portrait" : "landscape";
        if (desiredMode !== currentMode || !hasPager) {
          currentMode = desiredMode;
          buildStructuredPager(panel, origParts, desiredMode);
        }
      } else {
        if (currentMode !== "generic" || !hasPager) {
          currentMode = "generic";
          buildGenericPager(panel, origParts);
        }
      }

      syncAncestorLocks(panel);
    } finally {
      isMutating = false;
      connectObservers(panel);
    }
  }

  function goToPage(index, moveFocus) {
    var panel = findTheoryPanel();
    if (!panel) return;
    if (index < 0 || index >= totalPages || index === currentPage) return;

    currentPage = index;
    savePageIndex(currentPage);
    playClickSfx();
    updatePagerUI(panel, Boolean(moveFocus));
  }

  function bindEvents() {
    document.addEventListener("click", function (event) {
      if (!event.target || typeof event.target.closest !== "function") return;

      var prevBtn = event.target.closest("[data-theory-prev]");
      if (prevBtn && !prevBtn.disabled) {
        goToPage(currentPage - 1, currentPage === 1);
        return;
      }

      var nextBtn = event.target.closest("[data-theory-next]");
      if (nextBtn && !nextBtn.disabled) {
        goToPage(currentPage + 1, currentPage + 1 >= totalPages - 1);
        return;
      }

      var jumpBtn = event.target.closest("[data-theory-jump]");
      if (jumpBtn && !jumpBtn.disabled) {
        var idx = parseInt(jumpBtn.getAttribute("data-theory-jump"), 10);
        if (!isNaN(idx)) goToPage(idx, false);
        return;
      }

      if (
        event.target.closest(
          '[role="tab"], [data-tab], [data-panduan-tab], [data-nav-target]'
        )
      ) {
        window.setTimeout(function () {
          bindStepHook();
          var p = findTheoryPanel();
          if (p) {
            syncAncestorLocks(p);
            if (isPanelVisible(p) && !p.querySelector('[data-theory-pager="1"]')) {
              initOrRefresh(false);
            }
          }
        }, 0);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      var key = event.key;
      if (
        key !== "ArrowLeft" &&
        key !== "ArrowRight" &&
        key !== "Home" &&
        key !== "End"
      ) {
        return;
      }

      var panel = findTheoryPanel();
      if (!isPanelVisible(panel) || totalPages <= 1) return;

      var target = event.target;
      if (target && panel.contains(target)) {
        var tag = target.tagName ? target.tagName.toLowerCase() : "";
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
        if (key === "ArrowLeft") goToPage(currentPage - 1, true);
        else if (key === "ArrowRight") goToPage(currentPage + 1, true);
        else if (key === "Home") goToPage(0, true);
        else if (key === "End") goToPage(totalPages - 1, true);
      }
    });

    function handleViewportChange() {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        var panel = findTheoryPanel();
        if (!panel) return;
        if (origParts && origParts.mode === "structured") {
          var nextMode = isNarrowPortrait() ? "portrait" : "landscape";
          if (nextMode !== currentMode) {
            initOrRefresh(false);
          }
        } else if (isPanelVisible(panel)) {
          currentMode = "";
          initOrRefresh(false);
        }
        syncAncestorLocks(panel);
      }, 120);
    }

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("orientationchange", handleViewportChange);
    bindStepHook();
  }

  function getOverflowReport() {
    var panel = findTheoryPanel();
    if (!panel || !isPanelVisible(panel)) return [];
    var targets = [panel];
    var extra = panel.querySelectorAll(
      ".theory-pager, .theory-pager-stage, .theory-subpage:not([hidden]), .theory-subpage:not([hidden]) .theory-subpage-body"
    );
    var i;
    for (i = 0; i < extra.length; i++) {
      if (isPanelVisible(extra[i])) targets.push(extra[i]);
    }
    var issues = [];
    for (i = 0; i < targets.length; i++) {
      var el = targets[i];
      if (
        el.scrollHeight > el.clientHeight + 2 ||
        el.scrollWidth > el.clientWidth + 2
      ) {
        issues.push({
          el: el.id || el.className,
          overflowY: el.scrollHeight - el.clientHeight,
          overflowX: el.scrollWidth - el.clientWidth
        });
      }
    }
    return issues;
  }

  window.LabTheoryPager = {
    goToPage: function (idx) {
      goToPage(idx, false);
    },
    refresh: function () {
      initOrRefresh(true);
    },
    getState: function () {
      return {
        currentPage: currentPage,
        totalPages: totalPages,
        mode: currentMode
      };
    },
    getOverflowReport: getOverflowReport
  };

  function init() {
    currentPage = loadPageIndex();
    initOrRefresh(true);
    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

/* =====================================================================
   MODUL TERINTEGRASI: Paginasi Zero-Scroll Prosedur (LabProsedurPager)
   - Lanskap / IFP (> 960px): 2 halaman (1. Alat & Variabel | 2. Langkah)
   - Layar sempit (<= 960px): 4 halaman (Alat 1-3, 4-6, Langkah 1-3, 4-6)
   - Memakai ulang komponen CSS .theory-pager agar seragam & ringan
   ===================================================================== */

(function () {
  "use strict";

  var STORAGE_KEY_PAGE = "lab_maya_sp_prosedur_page_v1";
  var currentPage = 0;
  var totalPages = 0;
  var currentMode = ""; /* "landscape" | "narrow" */
  var orig = null;
  var resizeTimer = null;

  function toArray(list) {
    var arr = [];
    if (!list) return arr;
    var i;
    for (i = 0; i < list.length; i++) {
      arr.push(list[i]);
    }
    return arr;
  }

  function clearEl(el) {
    while (el && el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function isNarrowMode() {
    var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    return vw <= 960;
  }

  function isPanelVisible(panel) {
    return Boolean(panel && !panel.hidden && panel.offsetParent !== null);
  }

  function playClickSfx() {
    if (window.LabApp && typeof window.LabApp.playSfx === "function") {
      window.LabApp.playSfx("click");
    }
  }

  function savePageIndex(idx) {
    if (window.LabApp && typeof window.LabApp.safeSave === "function") {
      window.LabApp.safeSave(STORAGE_KEY_PAGE, idx);
    }
  }

  function loadPageIndex() {
    if (window.LabApp && typeof window.LabApp.safeLoad === "function") {
      var saved = window.LabApp.safeLoad(STORAGE_KEY_PAGE, 0);
      var parsed = parseInt(saved, 10);
      return !isNaN(parsed) && parsed >= 0 ? parsed : 0;
    }
    return 0;
  }

  function buildSubpage(title, contentNode, idx) {
    var section = document.createElement("section");
    section.className = "theory-subpage";
    section.setAttribute("data-proc-subpage", String(idx));

    var h = document.createElement("h3");
    h.className = "theory-subpage-title";
    h.setAttribute("tabindex", "-1");
    h.textContent = title;
    section.appendChild(h);

    var body = document.createElement("div");
    body.className = "theory-subpage-body is-proc-body";
    body.appendChild(contentNode);
    section.appendChild(body);
    return section;
  }

  function buildNavBar(labels) {
    var nav = document.createElement("nav");
    nav.className = "theory-subpage-nav";
    nav.setAttribute("aria-label", "Navigasi halaman prosedur");

    var prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-secondary theory-nav-btn";
    prevBtn.setAttribute("data-proc-prev", "1");
    prevBtn.setAttribute("aria-label", "Halaman prosedur sebelumnya");
    prevBtn.innerHTML =
      '<span class="theory-nav-label-full">← Halaman Sebelumnya</span>' +
      '<span class="theory-nav-label-short">← Sebelum</span>';

    var center = document.createElement("div");
    center.className = "theory-nav-center";

    var dotsWrap = document.createElement("div");
    dotsWrap.className = "theory-page-dots";
    dotsWrap.setAttribute("role", "group");
    dotsWrap.setAttribute("aria-label", "Pilih halaman prosedur");

    var i;
    for (i = 0; i < labels.length; i++) {
      var dot = document.createElement("button");
      dot.type = "button";
      dot.className = "theory-page-dot";
      dot.setAttribute("data-proc-jump", String(i));
      dot.setAttribute(
        "aria-label",
        "Buka halaman " + (i + 1) + ": " + labels[i].longLabel
      );
      dot.textContent = labels[i].shortLabel;
      dotsWrap.appendChild(dot);
    }

    var indicator = document.createElement("span");
    indicator.className = "theory-page-indicator";
    indicator.setAttribute("data-proc-indicator", "1");
    indicator.setAttribute("aria-live", "polite");

    center.appendChild(dotsWrap);
    center.appendChild(indicator);

    var nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-primary theory-nav-btn";
    nextBtn.setAttribute("data-proc-next", "1");
    nextBtn.setAttribute("aria-label", "Halaman prosedur selanjutnya");
    nextBtn.innerHTML =
      '<span class="theory-nav-label-full">Halaman Selanjutnya →</span>' +
      '<span class="theory-nav-label-short">Lanjut →</span>';

    nav.appendChild(prevBtn);
    nav.appendChild(center);
    nav.appendChild(nextBtn);
    return nav;
  }

  function updateUI(panel, moveFocus) {
    var pages = panel.querySelectorAll("[data-proc-subpage]");
    if (!pages.length) return;

    totalPages = pages.length;
    var clamped = currentPage;
    if (clamped < 0) clamped = 0;
    if (clamped > totalPages - 1) clamped = totalPages - 1;
    if (clamped !== currentPage) {
      currentPage = clamped;
      savePageIndex(currentPage);
    }

    var i;
    for (i = 0; i < pages.length; i++) {
      pages[i].hidden = i !== currentPage;
    }

    var indicator = panel.querySelector("[data-proc-indicator]");
    if (indicator) {
      indicator.textContent =
        "Halaman " + (currentPage + 1) + " dari " + totalPages;
    }

    var dots = panel.querySelectorAll("[data-proc-jump]");
    for (i = 0; i < dots.length; i++) {
      var active = i === currentPage;
      dots[i].classList.toggle("is-active", active);
      if (active) {
        dots[i].setAttribute("aria-current", "page");
      } else {
        dots[i].removeAttribute("aria-current");
      }
    }

    var prevBtn = panel.querySelector("[data-proc-prev]");
    var nextBtn = panel.querySelector("[data-proc-next]");
    if (prevBtn) prevBtn.disabled = currentPage === 0;
    if (nextBtn) nextBtn.disabled = currentPage === totalPages - 1;

    if (moveFocus) {
      var titleEl = pages[currentPage].querySelector(".theory-subpage-title");
      if (titleEl && typeof titleEl.focus === "function") {
        try {
          titleEl.focus();
        } catch (err) {
          /* Tidak kritis */
        }
      }
    }
  }

  function extractOriginal(panel) {
    var layout = panel.querySelector(".proc-layout");
    if (!layout) return null;
    var sections = layout.querySelectorAll("section.card");
    if (sections.length < 2) return null;

    var toolsCard = sections[0];
    var stepsCard = sections[1];
    var toolsHeading = toolsCard.querySelector("h3");
    var toolGrid = toolsCard.querySelector(".tool-grid");
    var tipBox = toolsCard.querySelector(".formula-box");
    var stepsHeading = stepsCard.querySelector("h3");
    var stepsList = stepsCard.querySelector(".proc-steps");

    if (!toolGrid || !stepsList) return null;

    return {
      toolsCard: toolsCard,
      stepsCard: stepsCard,
      toolsHeading: toolsHeading,
      toolGrid: toolGrid,
      toolCards: toArray(toolGrid.querySelectorAll(".tool-card")),
      tipBox: tipBox,
      stepsHeading: stepsHeading,
      stepsList: stepsList,
      stepItems: toArray(stepsList.querySelectorAll(".proc-step-item"))
    };
  }

  function buildCardChunk(label, listClass, items, extraNode) {
    var card = document.createElement("section");
    card.className = "card";
    card.setAttribute("aria-label", label);

    var wrap = document.createElement(listClass === "proc-steps" ? "ol" : "div");
    wrap.className = listClass;
    var i;
    for (i = 0; i < items.length; i++) {
      wrap.appendChild(items[i]);
    }
    card.appendChild(wrap);
    if (extraNode) {
      card.appendChild(extraNode);
    }
    return card;
  }

  function buildPager(panel, mode) {
    var pager = document.createElement("div");
    pager.className = "theory-pager";
    pager.setAttribute("data-proc-pager", "1");

    var stage = document.createElement("div");
    stage.className = "theory-pager-stage";

    var labels = [];
    var i;

    if (mode === "narrow") {
      stage.appendChild(
        buildSubpage(
          "Bagian 1 · Pengenalan Alat (1–3)",
          buildCardChunk(
            "Pengenalan alat 1 sampai 3",
            "tool-grid",
            orig.toolCards.slice(0, 3),
            null
          ),
          0
        )
      );
      stage.appendChild(
        buildSubpage(
          "Bagian 2 · Pengenalan Alat (4–6)",
          buildCardChunk(
            "Pengenalan alat 4 sampai 6",
            "tool-grid",
            orig.toolCards.slice(3),
            orig.tipBox
          ),
          1
        )
      );
      stage.appendChild(
        buildSubpage(
          "Bagian 3 · Langkah Percobaan (1–3)",
          buildCardChunk(
            "Langkah percobaan 1 sampai 3",
            "proc-steps",
            orig.stepItems.slice(0, 3),
            null
          ),
          2
        )
      );
      stage.appendChild(
        buildSubpage(
          "Bagian 4 · Langkah Percobaan (4–6)",
          buildCardChunk(
            "Langkah percobaan 4 sampai 6",
            "proc-steps",
            orig.stepItems.slice(3),
            null
          ),
          3
        )
      );
      labels = [
        { shortLabel: "1", longLabel: "Alat 1–3" },
        { shortLabel: "2", longLabel: "Alat 4–6" },
        { shortLabel: "3", longLabel: "Langkah 1–3" },
        { shortLabel: "4", longLabel: "Langkah 4–6" }
      ];
    } else {
      clearEl(orig.toolGrid);
      for (i = 0; i < orig.toolCards.length; i++) {
        orig.toolGrid.appendChild(orig.toolCards[i]);
      }
      clearEl(orig.toolsCard);
      if (orig.toolsHeading) orig.toolsCard.appendChild(orig.toolsHeading);
      orig.toolsCard.appendChild(orig.toolGrid);
      if (orig.tipBox) orig.toolsCard.appendChild(orig.tipBox);

      clearEl(orig.stepsList);
      for (i = 0; i < orig.stepItems.length; i++) {
        orig.stepsList.appendChild(orig.stepItems[i]);
      }
      clearEl(orig.stepsCard);
      if (orig.stepsHeading) orig.stepsCard.appendChild(orig.stepsHeading);
      orig.stepsCard.appendChild(orig.stepsList);

      stage.appendChild(
        buildSubpage("Bagian 1 · Pengenalan Alat & Variabel", orig.toolsCard, 0)
      );
      stage.appendChild(
        buildSubpage("Bagian 2 · Langkah Percobaan Berurutan", orig.stepsCard, 1)
      );
      labels = [
        { shortLabel: "1. Alat & Variabel", longLabel: "Alat & Variabel" },
        { shortLabel: "2. Langkah Percobaan", longLabel: "Langkah Percobaan" }
      ];
    }

    pager.appendChild(stage);
    pager.appendChild(buildNavBar(labels));

    clearEl(panel);
    panel.classList.add("theory-is-paginated");
    panel.appendChild(pager);
    updateUI(panel, false);
  }

  function refresh(forceExtract) {
    var panel = document.getElementById("panel-prosedur");
    if (!panel) return;
    if (forceExtract || !orig) {
      var extracted = extractOriginal(panel);
      if (extracted) orig = extracted;
    }
    if (!orig) return;

    var desiredMode = isNarrowMode() ? "narrow" : "landscape";
    var hasPager = Boolean(panel.querySelector('[data-proc-pager="1"]'));
    if (desiredMode !== currentMode || !hasPager || forceExtract) {
      currentMode = desiredMode;
      buildPager(panel, desiredMode);
    }
  }

  function goToPage(idx, moveFocus) {
    var panel = document.getElementById("panel-prosedur");
    if (!panel || idx < 0 || idx >= totalPages || idx === currentPage) return;
    currentPage = idx;
    savePageIndex(currentPage);
    playClickSfx();
    updateUI(panel, Boolean(moveFocus));
  }

  function bindEvents() {
    document.addEventListener("click", function (event) {
      if (!event.target || typeof event.target.closest !== "function") return;

      var prevBtn = event.target.closest("[data-proc-prev]");
      if (prevBtn && !prevBtn.disabled) {
        goToPage(currentPage - 1, currentPage === 1);
        return;
      }
      var nextBtn = event.target.closest("[data-proc-next]");
      if (nextBtn && !nextBtn.disabled) {
        goToPage(currentPage + 1, currentPage + 1 >= totalPages - 1);
        return;
      }
      var jumpBtn = event.target.closest("[data-proc-jump]");
      if (jumpBtn && !jumpBtn.disabled) {
        var idx = parseInt(jumpBtn.getAttribute("data-proc-jump"), 10);
        if (!isNaN(idx)) goToPage(idx, false);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      var key = event.key;
      if (
        key !== "ArrowLeft" &&
        key !== "ArrowRight" &&
        key !== "Home" &&
        key !== "End"
      ) {
        return;
      }
      var panel = document.getElementById("panel-prosedur");
      if (!isPanelVisible(panel) || totalPages <= 1) return;

      var target = event.target;
      if (target && panel.contains(target)) {
        var tag = target.tagName ? target.tagName.toLowerCase() : "";
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
        if (key === "ArrowLeft") goToPage(currentPage - 1, true);
        else if (key === "ArrowRight") goToPage(currentPage + 1, true);
        else if (key === "Home") goToPage(0, true);
        else if (key === "End") goToPage(totalPages - 1, true);
      }
    });

    function onViewportResize() {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        refresh(false);
      }, 120);
    }

    window.addEventListener("resize", onViewportResize);
    window.addEventListener("orientationchange", onViewportResize);
  }

  window.LabProsedurPager = {
    goToPage: function (idx) {
      goToPage(idx, false);
    },
    refresh: function () {
      refresh(true);
    },
    getState: function () {
      return {
        currentPage: currentPage,
        totalPages: totalPages,
        mode: currentMode
      };
    }
  };

  function init() {
    currentPage = loadPageIndex();
    refresh(true);
    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

/* =====================================================================
   MODUL TERINTEGRASI: Paginasi Responsif Kreator (LabKreatorPager)
   - Lanskap / IFP (> 960px): 2 kolom berdampingan asli (tanpa paginasi)
   - Layar sempit (<= 960px): 2 halaman (1. Profil | 2. Kredit & Kepatuhan)
   ===================================================================== */

(function () {
  "use strict";

  var STORAGE_KEY_PAGE = "lab_maya_sp_kreator_page_v1";
  var currentPage = 0;
  var totalPages = 2;
  var currentMode = ""; /* "wide" | "narrow" */
  var origLayout = null;
  var origCards = [];
  var resizeTimer = null;

  function toArray(list) {
    var arr = [];
    if (!list) return arr;
    var i;
    for (i = 0; i < list.length; i++) {
      arr.push(list[i]);
    }
    return arr;
  }

  function clearEl(el) {
    while (el && el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function isNarrowMode() {
    var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    return vw <= 960;
  }

  function playClickSfx() {
    if (window.LabApp && typeof window.LabApp.playSfx === "function") {
      window.LabApp.playSfx("click");
    }
  }

  function savePageIndex(idx) {
    if (window.LabApp && typeof window.LabApp.safeSave === "function") {
      window.LabApp.safeSave(STORAGE_KEY_PAGE, idx);
    }
  }

  function loadPageIndex() {
    if (window.LabApp && typeof window.LabApp.safeLoad === "function") {
      var saved = window.LabApp.safeLoad(STORAGE_KEY_PAGE, 0);
      var parsed = parseInt(saved, 10);
      return !isNaN(parsed) && parsed >= 0 ? parsed : 0;
    }
    return 0;
  }

  function updateUI(slot, moveFocus) {
    var pages = slot.querySelectorAll("[data-kreator-subpage]");
    if (!pages.length) return;
    totalPages = pages.length;
    if (currentPage < 0) currentPage = 0;
    if (currentPage > totalPages - 1) currentPage = totalPages - 1;

    var i;
    for (i = 0; i < pages.length; i++) {
      pages[i].hidden = i !== currentPage;
    }

    var indicator = slot.querySelector("[data-kreator-indicator]");
    if (indicator) {
      indicator.textContent =
        "Halaman " + (currentPage + 1) + " dari " + totalPages;
    }

    var dots = slot.querySelectorAll("[data-kreator-jump]");
    for (i = 0; i < dots.length; i++) {
      var active = i === currentPage;
      dots[i].classList.toggle("is-active", active);
      if (active) {
        dots[i].setAttribute("aria-current", "page");
      } else {
        dots[i].removeAttribute("aria-current");
      }
    }

    var prevBtn = slot.querySelector("[data-kreator-prev]");
    var nextBtn = slot.querySelector("[data-kreator-next]");
    if (prevBtn) prevBtn.disabled = currentPage === 0;
    if (nextBtn) nextBtn.disabled = currentPage === totalPages - 1;

    if (moveFocus) {
      var titleEl = pages[currentPage].querySelector(".theory-subpage-title");
      if (titleEl && typeof titleEl.focus === "function") {
        try {
          titleEl.focus();
        } catch (err) {
          /* Tidak kritis */
        }
      }
    }
  }

  function applyMode(slot, mode) {
    var i;
    if (mode === "wide") {
      clearEl(origLayout);
      for (i = 0; i < origCards.length; i++) {
        origCards[i].style.flex = "";
        origLayout.appendChild(origCards[i]);
      }
      clearEl(slot);
      slot.appendChild(origLayout);
      return;
    }

    var pager = document.createElement("div");
    pager.className = "theory-pager";
    pager.setAttribute("data-kreator-pager", "1");

    var stage = document.createElement("div");
    stage.className = "theory-pager-stage";

    var titles = [
      "Bagian 1 · Profil Kreator",
      "Bagian 2 · Kredit Aset & Kepatuhan"
    ];
    for (i = 0; i < origCards.length; i++) {
      origCards[i].style.flex = "1 1 auto";
      var sec = document.createElement("section");
      sec.className = "theory-subpage";
      sec.setAttribute("data-kreator-subpage", String(i));

      var h = document.createElement("h3");
      h.className = "theory-subpage-title";
      h.setAttribute("tabindex", "-1");
      h.textContent = titles[i] || "Bagian " + (i + 1);
      sec.appendChild(h);

      var body = document.createElement("div");
      body.className = "theory-subpage-body";
      body.appendChild(origCards[i]);
      sec.appendChild(body);
      stage.appendChild(sec);
    }

    var nav = document.createElement("nav");
    nav.className = "theory-subpage-nav";
    nav.setAttribute("aria-label", "Navigasi halaman kreator");
    nav.innerHTML =
      '<button type="button" class="btn btn-secondary theory-nav-btn" data-kreator-prev="1" aria-label="Halaman kreator sebelumnya">' +
      '<span class="theory-nav-label-full">← Halaman Sebelumnya</span>' +
      '<span class="theory-nav-label-short">← Sebelum</span>' +
      "</button>" +
      '<div class="theory-nav-center">' +
      '<div class="theory-page-dots" role="group" aria-label="Pilih halaman kreator">' +
      '<button type="button" class="theory-page-dot" data-kreator-jump="0" aria-label="Buka halaman 1: Profil Kreator">1</button>' +
      '<button type="button" class="theory-page-dot" data-kreator-jump="1" aria-label="Buka halaman 2: Kredit & Kepatuhan">2</button>' +
      "</div>" +
      '<span class="theory-page-indicator" data-kreator-indicator="1" aria-live="polite"></span>' +
      "</div>" +
      '<button type="button" class="btn btn-primary theory-nav-btn" data-kreator-next="1" aria-label="Halaman kreator selanjutnya">' +
      '<span class="theory-nav-label-full">Halaman Selanjutnya →</span>' +
      '<span class="theory-nav-label-short">Lanjut →</span>' +
      "</button>";

    pager.appendChild(stage);
    pager.appendChild(nav);

    clearEl(slot);
    slot.appendChild(pager);
    updateUI(slot, false);
  }

  function refresh() {
    var slot = document.getElementById("kreator-content-slot");
    if (!slot) return;
    if (!origLayout) {
      origLayout = slot.querySelector(".creator-layout");
      if (!origLayout) return;
      origCards = toArray(origLayout.querySelectorAll(".creator-card"));
      if (origCards.length < 2) return;
    }

    var desiredMode = isNarrowMode() ? "narrow" : "wide";
    if (desiredMode !== currentMode) {
      currentMode = desiredMode;
      applyMode(slot, desiredMode);
    }
  }

  function goToPage(idx, moveFocus) {
    var slot = document.getElementById("kreator-content-slot");
    if (!slot || currentMode !== "narrow") return;
    if (idx < 0 || idx >= totalPages || idx === currentPage) return;
    currentPage = idx;
    savePageIndex(currentPage);
    playClickSfx();
    updateUI(slot, Boolean(moveFocus));
  }

  function bindEvents() {
    document.addEventListener("click", function (event) {
      if (!event.target || typeof event.target.closest !== "function") return;

      var prevBtn = event.target.closest("[data-kreator-prev]");
      if (prevBtn && !prevBtn.disabled) {
        goToPage(currentPage - 1, currentPage === 1);
        return;
      }
      var nextBtn = event.target.closest("[data-kreator-next]");
      if (nextBtn && !nextBtn.disabled) {
        goToPage(currentPage + 1, currentPage + 1 >= totalPages - 1);
        return;
      }
      var jumpBtn = event.target.closest("[data-kreator-jump]");
      if (jumpBtn && !jumpBtn.disabled) {
        var idx = parseInt(jumpBtn.getAttribute("data-kreator-jump"), 10);
        if (!isNaN(idx)) goToPage(idx, false);
      }
    });

    function onViewportResize() {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(refresh, 120);
    }

    window.addEventListener("resize", onViewportResize);
    window.addEventListener("orientationchange", onViewportResize);
  }

  window.LabKreatorPager = {
    goToPage: function (idx) {
      goToPage(idx, false);
    },
    refresh: refresh,
    getState: function () {
      return {
        currentPage: currentPage,
        totalPages: totalPages,
        mode: currentMode
      };
    }
  };

  function init() {
    currentPage = loadPageIndex();
    refresh();
    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
