/* ==========================================================================
   LAB MAYA RUANG MURID — js/app.js (Produksi IFP 16:9 & Zero-Scroll)
   Topik         : Rangkaian Listrik Seri, Paralel, dan Campuran
   Kompatibilitas: Chrome 64+, Edge 79+, Firefox 67+, Opera 51+, Safari 12+
   OS Target     : Windows 10/11 (touch), ChromeOS, Android 10+, iOS, macOS
   Keamanan      : ES5 murni, tanpa eval/document.write/alert/confirm/prompt,
                   tanpa manipulasi window.parent, sanitasi XSS, safe storage.
   ========================================================================== */

/* --------------------------------------------------------------------------
   1. KONFIGURASI UTAMA & IDENTITAS KREATOR (Ubah sesuai data publikasi CMS)
      Catatan: Identitas kreator hanya dirender di halaman paling belakang.
               Jangan mencantumkan informasi kelas di dalam teks materi.
   -------------------------------------------------------------------------- */
window.LAB_CONFIG = {
  storageKey: "lab_maya_rangkaian_listrik_v1",
  title: "Laboratorium Maya: Rangkaian Listrik",
  subtitle: "Seri, Paralel, dan Campuran",
  creatorMode: "individu", /* "individu" | "kolaborasi" | "instansi" */
  creatorPrimary: "Nama Kreator Utama",
  creatorMembers: [
    /* Contoh jika mode kolaborasi: "Nama Anggota 1", "Nama Anggota 2" */
  ],
  institution: "Nama Sekolah / Instansi / Komunitas",
  year: "2026",
  assetCredits: [
    "Ilustrasi diagram rangkaian & skema teori: SVG vektor kustom internal (offline).",
    "Efek suara interaksi (opsional): Web Audio API sintetis internal (0 KB aset eksternal).",
    "Ekspor LKPD: Dokumen Microsoft Word (.doc) offline berbasis XML/HTML standar."
  ],
  aiNotice: "Jika terdapat gambar bitmap sampul/ilustrasi tambahan yang dihasilkan dengan bantuan AI, cantumkan keterangan: \"Gambar ini dibuat oleh AI\" pada bagian ini."
};

/* --------------------------------------------------------------------------
   2. UTILITAS AMAN LINTAS BROWSER & IFRAME SANDBOX (LabUtils)
   -------------------------------------------------------------------------- */
window.LabUtils = (function () {
  var lastFocusedBeforeModal = null;
  var toastTimer = null;

  function escapeHtml(text) {
    var safe = text == null ? "" : String(text);
    return safe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeSave(key, data) {
    try {
      window.localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch (err) {
      return false;
    }
  }

  function safeLoad(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  function addClass(el, cls) {
    if (!el || !cls) return;
    if (el.classList) {
      el.classList.add(cls);
      return;
    }
    if ((" " + el.className + " ").indexOf(" " + cls + " ") === -1) {
      el.className = (el.className ? el.className + " " : "") + cls;
    }
  }

  function removeClass(el, cls) {
    if (!el || !cls) return;
    if (el.classList) {
      el.classList.remove(cls);
      return;
    }
    el.className = (" " + el.className + " ").replace(" " + cls + " ", " ").replace(/^\s+|\s+$/g, "");
  }

  function setClassFlag(el, cls, active) {
    if (active) addClass(el, cls);
    else removeClass(el, cls);
  }

  function findClosest(el, selector) {
    var node = el;
    while (node && node.nodeType === 1) {
      var match = node.matches || node.msMatchesSelector || node.webkitMatchesSelector;
      if (match && match.call(node, selector)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function getStageElement() {
    return document.getElementById("lab-stage") || document.querySelector(".lab-stage") || document.body;
  }

  function showToast(message, variant) {
    var stage = getStageElement();
    var toast = document.getElementById("toast-status");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "toast-status";
      toast.className = "toast-status";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      stage.appendChild(toast);
    }

    toast.textContent = message == null ? "" : String(message);
    toast.className = "toast-status" + (variant ? " is-" + variant : "");
    toast.hidden = false;

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 2600);
  }

  function closeModal() {
    var root = document.getElementById("lab-modal-backdrop");
    if (root && root.parentNode) {
      root.parentNode.removeChild(root);
    }
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      try { lastFocusedBeforeModal.focus(); } catch (err) {}
    }
    lastFocusedBeforeModal = null;
  }

  function showConfirmModal(options) {
    var cfg = options || {};
    closeModal();
    lastFocusedBeforeModal = document.activeElement;

    var stage = getStageElement();
    var backdrop = document.createElement("div");
    backdrop.id = "lab-modal-backdrop";
    backdrop.className = "modal-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-labelledby", "lab-modal-title");

    var card = document.createElement("div");
    card.className = "modal-card" + (cfg.wide ? " is-wide" : "");

    var titleEl = document.createElement("h2");
    titleEl.id = "lab-modal-title";
    titleEl.textContent = cfg.title || "Konfirmasi";

    var bodyEl = document.createElement("div");
    bodyEl.className = "modal-body";
    if (cfg.htmlContent) {
      bodyEl.innerHTML = cfg.htmlContent;
    } else {
      var p = document.createElement("p");
      p.textContent = cfg.message || "Apakah kamu yakin ingin melanjutkan tindakan ini?";
      bodyEl.appendChild(p);
    }

    var actions = document.createElement("div");
    actions.className = "modal-actions";

    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn-secondary";
    cancelBtn.textContent = cfg.cancelLabel || "Batal";
    cancelBtn.addEventListener("click", function () {
      closeModal();
      if (typeof cfg.onCancel === "function") cfg.onCancel();
    });

    actions.appendChild(cancelBtn);

    if (!cfg.hideConfirm) {
      var okBtn = document.createElement("button");
      okBtn.type = "button";
      okBtn.className = "btn " + (cfg.confirmClass || "btn-danger");
      okBtn.textContent = cfg.confirmLabel || "Ya, Lanjutkan";
      okBtn.addEventListener("click", function () {
        closeModal();
        if (typeof cfg.onConfirm === "function") cfg.onConfirm();
      });
      actions.appendChild(okBtn);
    }

    card.appendChild(titleEl);
    card.appendChild(bodyEl);
    card.appendChild(actions);
    backdrop.appendChild(card);

    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop) {
        closeModal();
        if (typeof cfg.onCancel === "function") cfg.onCancel();
      }
    });

    stage.appendChild(backdrop);
    try { cancelBtn.focus(); } catch (err) {}
  }

  /* Drag universal ramah IFP: Pointer Events + fallback Touch/Mouse (Safari 12+) */
  function attachUniversalDrag(el, options) {
    if (!el) return;
    var cfg = options || {};
    var onStart = cfg.onStart || null;
    var onMove = cfg.onMove || null;
    var onDrop = cfg.onDrop || null;
    var active = false;
    var startX = 0;
    var startY = 0;
    var moved = false;

    el.style.touchAction = "none";

    function startDrag(x, y, pointerId) {
      active = true;
      moved = false;
      startX = x;
      startY = y;
      addClass(el, "is-dragging");
      if (pointerId != null && el.setPointerCapture) {
        try { el.setPointerCapture(pointerId); } catch (err) {}
      }
      if (typeof onStart === "function") onStart(el, x, y);
    }

    function moveDrag(x, y) {
      if (!active) return;
      var dx = x - startX;
      var dy = y - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      el.style.transform = "translate3d(" + dx + "px, " + dy + "px, 0)";
      if (typeof onMove === "function") onMove(el, x, y, dx, dy);
    }

    function endDrag(x, y) {
      if (!active) return;
      active = false;
      removeClass(el, "is-dragging");
      el.style.transform = "";
      if (typeof onDrop === "function") onDrop(el, x, y, moved);
    }

    if (window.PointerEvent) {
      el.addEventListener("pointerdown", function (e) {
        if (e.button != null && e.button !== 0 && e.pointerType === "mouse") return;
        startDrag(e.clientX, e.clientY, e.pointerId);
      });
      el.addEventListener("pointermove", function (e) {
        moveDrag(e.clientX, e.clientY);
      });
      el.addEventListener("pointerup", function (e) {
        endDrag(e.clientX, e.clientY);
      });
      el.addEventListener("pointercancel", function (e) {
        endDrag(e.clientX, e.clientY);
      });
    } else {
      el.addEventListener("touchstart", function (e) {
        if (!e.touches || !e.touches[0]) return;
        var t = e.touches[0];
        startDrag(t.clientX, t.clientY, null);
      }, { passive: true });
      el.addEventListener("touchmove", function (e) {
        if (!active || !e.touches || !e.touches[0]) return;
        if (e.cancelable) e.preventDefault();
        var t = e.touches[0];
        moveDrag(t.clientX, t.clientY);
      }, { passive: false });
      el.addEventListener("touchend", function (e) {
        var t = (e.changedTouches && e.changedTouches[0]) || { clientX: startX, clientY: startY };
        endDrag(t.clientX, t.clientY);
      });
      el.addEventListener("mousedown", function (e) {
        if (e.button !== 0) return;
        startDrag(e.clientX, e.clientY, null);
        function onMouseMove(me) { moveDrag(me.clientX, me.clientY); }
        function onMouseUp(ue) {
          document.removeEventListener("mousemove", onMouseMove);
          document.removeEventListener("mouseup", onMouseUp);
          endDrag(ue.clientX, ue.clientY);
        }
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
      });
    }
  }

  function playSfx(name) {
    if (window.LabAudio && typeof window.LabAudio[name] === "function") {
      try { window.LabAudio[name](); } catch (err) {}
    }
  }

  return {
    escapeHtml: escapeHtml,
    safeSave: safeSave,
    safeLoad: safeLoad,
    addClass: addClass,
    removeClass: removeClass,
    setClassFlag: setClassFlag,
    findClosest: findClosest,
    getStageElement: getStageElement,
    showToast: showToast,
    showConfirmModal: showConfirmModal,
    closeModal: closeModal,
    attachUniversalDrag: attachUniversalDrag,
    playSfx: playSfx
  };
})();

/* --------------------------------------------------------------------------
   3. SCALER 16:9 IFP, FULLSCREEN AMAN, PAGINASI & AUDIT (LabStage)
   -------------------------------------------------------------------------- */
window.LabStage = (function () {
  var lastViewportW = 0;
  var resizeTimer = null;
  var initialized = false;

  function isTextInputFocused() {
    var el = document.activeElement;
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toUpperCase();
    if (tag === "TEXTAREA") return true;
    if (tag === "INPUT") {
      var type = (el.getAttribute("type") || "text").toLowerCase();
      return type !== "range" && type !== "checkbox" && type !== "radio" && type !== "button";
    }
    return false;
  }

  function fitStage16x9() {
    var stage = window.LabUtils.getStageElement();
    if (!stage || stage === document.body) return;

    var vw = document.documentElement.clientWidth || window.innerWidth || 1280;
    var vh = document.documentElement.clientHeight || window.innerHeight || 720;

    /* Tahan agar keyboard virtual IFP/iPad tidak mengecilkan seluruh panggung */
    if (isTextInputFocused() && lastViewportW > 0 && Math.abs(vw - lastViewportW) < 4) {
      return;
    }
    lastViewportW = vw;

    var isNarrowPortrait = vw < 640 && vh > vw;
    if (isNarrowPortrait) {
      window.LabUtils.addClass(stage, "is-compact-portrait");
      stage.style.width = Math.floor(vw) + "px";
      stage.style.height = Math.floor(vh) + "px";
      stage.style.fontSize = Math.max(13, Math.min(16, vw / 28)).toFixed(2) + "px";
      return;
    }

    window.LabUtils.removeClass(stage, "is-compact-portrait");
    var targetRatio = 16 / 9;
    var stageW = vw;
    var stageH = stageW / targetRatio;

    if (stageH > vh) {
      stageH = vh;
      stageW = stageH * targetRatio;
    }

    stage.style.width = Math.floor(stageW) + "px";
    stage.style.height = Math.floor(stageH) + "px";

    /* Skala font proporsional: 1280px -> 16px, 1920px -> 24px, 3840px -> 48px */
    var baseFont = Math.max(12, Math.min(48, stageW / 80));
    stage.style.fontSize = baseFont.toFixed(2) + "px";
  }

  function scheduleFit() {
    if (resizeTimer) clearTimeout(resizeTimer);
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(fitStage16x9);
    }
    resizeTimer = setTimeout(fitStage16x9, 120);
  }

  function getFullscreenElement() {
    return document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement ||
      null;
  }

  function initFullscreenButton(buttonId) {
    var btn = document.getElementById(buttonId || "btn-fullscreen");
    if (!btn) return;

    var stage = window.LabUtils.getStageElement();
    var canFs = Boolean(
      document.fullscreenEnabled ||
      document.webkitFullscreenEnabled ||
      document.mozFullScreenEnabled ||
      document.msFullscreenEnabled
    ) && Boolean(
      stage.requestFullscreen ||
      stage.webkitRequestFullscreen ||
      stage.mozRequestFullScreen ||
      stage.msRequestFullscreen
    );

    if (!canFs) {
      btn.hidden = true;
      btn.style.display = "none";
      return;
    }

    function syncLabel() {
      var active = Boolean(getFullscreenElement());
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.textContent = active ? "Keluar Layar Penuh" : "Layar Penuh";
    }

    btn.addEventListener("click", function () {
      window.LabUtils.playSfx("click");
      try {
        if (getFullscreenElement()) {
          var exitFn = document.exitFullscreen ||
            document.webkitExitFullscreen ||
            document.mozCancelFullScreen ||
            document.msExitFullscreen;
          if (exitFn) {
            var exitRes = exitFn.call(document);
            if (exitRes && exitRes.catch) exitRes.catch(function () {});
          }
        } else {
          var reqFn = stage.requestFullscreen ||
            stage.webkitRequestFullscreen ||
            stage.mozRequestFullScreen ||
            stage.msRequestFullscreen;
          if (reqFn) {
            var reqRes = reqFn.call(stage);
            if (reqRes && reqRes.catch) {
              reqRes.catch(function () {
                btn.hidden = true;
                btn.style.display = "none";
              });
            }
          }
        }
      } catch (err) {
        btn.hidden = true;
        btn.style.display = "none";
      }
    });

    document.addEventListener("fullscreenchange", function () { syncLabel(); scheduleFit(); });
    document.addEventListener("webkitfullscreenchange", function () { syncLabel(); scheduleFit(); });
    document.addEventListener("mozfullscreenchange", function () { syncLabel(); scheduleFit(); });
    document.addEventListener("MSFullscreenChange", function () { syncLabel(); scheduleFit(); });
    syncLabel();
  }

  function createPager(containerEl, onChange, initialIndex) {
    if (!containerEl) return null;
    var pages = containerEl.querySelectorAll("[data-subpage]");
    if (!pages || pages.length === 0) return null;

    var index = 0;
    var prevBtn = containerEl.querySelector("[data-page-prev]");
    var nextBtn = containerEl.querySelector("[data-page-next]");
    var indicator = containerEl.querySelector("[data-page-indicator]");

    function render(nextIdx) {
      index = Math.max(0, Math.min(nextIdx, pages.length - 1));
      for (var i = 0; i < pages.length; i++) {
        pages[i].hidden = (i !== index);
      }
      if (indicator) {
        indicator.textContent = "Halaman " + (index + 1) + " dari " + pages.length;
      }
      if (prevBtn) {
        prevBtn.disabled = (index === 0);
        prevBtn.setAttribute("aria-disabled", index === 0 ? "true" : "false");
      }
      if (nextBtn) {
        nextBtn.disabled = (index === pages.length - 1);
        nextBtn.setAttribute("aria-disabled", index === pages.length - 1 ? "true" : "false");
      }
      if (typeof onChange === "function") onChange(index, pages.length);
    }

    if (prevBtn && !prevBtn.getAttribute("data-pager-bound")) {
      prevBtn.setAttribute("data-pager-bound", "1");
      prevBtn.addEventListener("click", function () {
        window.LabUtils.playSfx("click");
        render(index - 1);
      });
    }
    if (nextBtn && !nextBtn.getAttribute("data-pager-bound")) {
      nextBtn.setAttribute("data-pager-bound", "1");
      nextBtn.addEventListener("click", function () {
        window.LabUtils.playSfx("click");
        render(index + 1);
      });
    }

    render(initialIndex || 0);
    return {
      goTo: render,
      next: function () { render(index + 1); },
      prev: function () { render(index - 1); },
      getIndex: function () { return index; },
      getTotal: function () { return pages.length; }
    };
  }

  function auditNoOverflow() {
    var issues = [];
    var selector = ".stage-body, .screen, .tab-panel, .subpage, .subpage-body, .lkpd-table-wrap, .modal-body";
    var nodes = document.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.hidden || el.offsetParent === null) continue;
      if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) {
        issues.push({
          el: el.id || el.getAttribute("data-screen") || el.getAttribute("data-subpage") || el.className,
          overflowY: el.scrollHeight - el.clientHeight,
          overflowX: el.scrollWidth - el.clientWidth
        });
      }
    }
    return issues;
  }

  function auditTouchTargets(minPx) {
    var threshold = minPx || 44;
    var small = [];
    var controls = document.querySelectorAll('button, select, input[type="range"], [role="button"], .interactive-target');
    for (var i = 0; i < controls.length; i++) {
      var el = controls[i];
      if (el.disabled || el.hidden || el.offsetParent === null) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width < threshold || rect.height < threshold) {
        var label = (el.textContent || el.getAttribute("aria-label") || el.className || "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").slice(0, 40);
        small.push({
          label: label,
          w: Math.round(rect.width),
          h: Math.round(rect.height)
        });
      }
    }
    return small;
  }

  function init() {
    if (initialized) {
      fitStage16x9();
      return;
    }
    initialized = true;
    fitStage16x9();
    window.addEventListener("resize", scheduleFit);
    window.addEventListener("orientationchange", function () {
      setTimeout(fitStage16x9, 160);
    });
    document.addEventListener("focusout", function () {
      setTimeout(fitStage16x9, 120);
    });
    initFullscreenButton("btn-fullscreen");
  }

  return {
    init: init,
    fitStage16x9: fitStage16x9,
    createPager: createPager,
    initFullscreenButton: initFullscreenButton,
    auditNoOverflow: auditNoOverflow,
    auditTouchTargets: auditTouchTargets
  };
})();

/* --------------------------------------------------------------------------
   4. STATE TERPUSAT & DAFTAR LANGKAH SPA (5 Langkah Utama)
   -------------------------------------------------------------------------- */
var LAB_STEPS = [
  { id: "cover", label: "Laman Muka" },
  { id: "panduan", label: "Panduan & Teori" },
  { id: "simulasi", label: "Simulasi" },
  { id: "lkpd", label: "LKPD & Evaluasi" },
  { id: "kreator", label: "Identitas Kreator" }
];

window.LabState = (function () {
  var defaultState = {
    currentStepId: "cover",
    visitedSteps: { cover: true },
    panduanTab: "teori",
    lkpdTab: "lkpd",
    subPageIndex: {
      teori: 0,
      prosedur: 0,
      lkpd: 0,
      evaluasi: 0,
      kreator: 0
    },
    audioMuted: false,
    interactionsCount: 0
  };

  var data = defaultState;

  function load() {
    var saved = window.LabUtils.safeLoad(window.LAB_CONFIG.storageKey, null);
    if (!saved || typeof saved !== "object") return data;

    if (saved.visitedSteps && typeof saved.visitedSteps === "object") {
      data.visitedSteps = saved.visitedSteps;
      data.visitedSteps.cover = true;
    }
    if (saved.panduanTab === "teori" || saved.panduanTab === "prosedur") {
      data.panduanTab = saved.panduanTab;
    }
    if (saved.lkpdTab === "lkpd" || saved.lkpdTab === "evaluasi") {
      data.lkpdTab = saved.lkpdTab;
    }
    if (saved.subPageIndex && typeof saved.subPageIndex === "object") {
      var keys = ["teori", "prosedur", "lkpd", "evaluasi", "kreator"];
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (typeof saved.subPageIndex[k] === "number") {
          data.subPageIndex[k] = Math.max(0, Math.floor(saved.subPageIndex[k]));
        }
      }
    }
    if (typeof saved.audioMuted === "boolean") {
      data.audioMuted = saved.audioMuted;
    }
    if (typeof saved.interactionsCount === "number") {
      data.interactionsCount = Math.max(0, Math.floor(saved.interactionsCount));
    }
    return data;
  }

  function save() {
    window.LabUtils.safeSave(window.LAB_CONFIG.storageKey, {
      visitedSteps: data.visitedSteps,
      panduanTab: data.panduanTab,
      lkpdTab: data.lkpdTab,
      subPageIndex: data.subPageIndex,
      audioMuted: data.audioMuted,
      interactionsCount: data.interactionsCount
    });
  }

  return {
    get: function () { return data; },
    load: load,
    save: save,
    resetUi: function () {
      data.visitedSteps = { cover: true };
      data.panduanTab = "teori";
      data.lkpdTab = "lkpd";
      data.subPageIndex = { teori: 0, prosedur: 0, lkpd: 0, evaluasi: 0, kreator: 0 };
      data.interactionsCount = 0;
      save();
    }
  };
})();

/* --------------------------------------------------------------------------
   5. DIAGRAM SVG TEORI (Rapi, Tajam di IFP 4K, Tanpa Aset Eksternal)
   -------------------------------------------------------------------------- */
function getTheorySvgOhm() {
  return ''
    + '<svg viewBox="0 0 420 230" role="img" aria-label="Diagram rangkaian tertutup Hukum Ohm dengan sumber tegangan, amperemeter, saklar, resistor, dan voltmeter">'
    + '  <rect x="4" y="4" width="412" height="222" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>'
    + '  <text x="210" y="24" text-anchor="middle" font-size="13" font-weight="700" fill="#0369a1">Rangkaian Tertutup &amp; Pengukuran Dasar</text>'
    + '  <polyline points="70,104 70,54 170,54" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>'
    + '  <polyline points="210,54 340,54 340,94" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>'
    + '  <polyline points="340,154 340,188 70,188 70,130" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>'
    + '  <line x1="52" y1="104" x2="88" y2="104" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <line x1="60" y1="116" x2="80" y2="116" stroke="#0f172a" stroke-width="5.5"/>'
    + '  <line x1="52" y1="130" x2="88" y2="130" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <text x="41" y="102" text-anchor="end" font-size="13" font-weight="700" fill="#b91c1c">+</text>'
    + '  <text x="41" y="138" text-anchor="end" font-size="15" font-weight="700" fill="#0369a1">-</text>'
    + '  <text x="34" y="121" text-anchor="end" font-size="14" font-weight="800" fill="#0f172a">V</text>'
    + '  <circle cx="190" cy="54" r="20" fill="#e0f2fe" stroke="#0369a1" stroke-width="2.8"/>'
    + '  <text x="190" y="59" text-anchor="middle" font-size="15" font-weight="800" fill="#0369a1">A</text>'
    + '  <text x="190" y="88" text-anchor="middle" font-size="10.5" font-weight="700" fill="#475569">Amperemeter (seri)</text>'
    + '  <rect x="322" y="94" width="36" height="60" rx="5" fill="#fef3c7" stroke="#b45309" stroke-width="2.8"/>'
    + '  <text x="340" y="129" text-anchor="middle" font-size="14" font-weight="800" fill="#92400e">R</text>'
    + '  <polyline points="340,76 272,76 272,106" fill="none" stroke="#0f766e" stroke-width="2.4" stroke-dasharray="5,4"/>'
    + '  <polyline points="272,142 272,170 340,170" fill="none" stroke="#0f766e" stroke-width="2.4" stroke-dasharray="5,4"/>'
    + '  <circle cx="272" cy="124" r="18" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.6"/>'
    + '  <text x="272" y="129" text-anchor="middle" font-size="14" font-weight="800" fill="#0f766e">V</text>'
    + '  <text x="246" y="128" text-anchor="end" font-size="10" font-weight="700" fill="#0f766e">Voltmeter</text>'
    + '  <text x="246" y="140" text-anchor="end" font-size="10" font-weight="700" fill="#0f766e">(paralel)</text>'
    + '  <circle cx="178" cy="188" r="4.5" fill="#15803d"/>'
    + '  <circle cx="222" cy="188" r="4.5" fill="#15803d"/>'
    + '  <line x1="178" y1="188" x2="222" y2="188" stroke="#15803d" stroke-width="4"/>'
    + '  <text x="200" y="210" text-anchor="middle" font-size="11" font-weight="700" fill="#15803d">Saklar Tertutup</text>'
    + '  <polygon points="122,47 134,54 122,61" fill="#0369a1"/>'
    + '  <text x="128" y="42" text-anchor="middle" font-size="11" font-weight="700" fill="#0369a1">Arus I</text>'
    + '</svg>';
}

function getTheorySvgSeriParalel() {
  return ''
    + '<svg viewBox="0 0 460 230" role="img" aria-label="Perbandingan rangkaian seri satu jalur dan rangkaian paralel bercabang">'
    + '  <rect x="6" y="6" width="214" height="218" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>'
    + '  <text x="113" y="28" text-anchor="middle" font-size="13" font-weight="800" fill="#0369a1">SERI (1 Jalur Arus)</text>'
    + '  <polyline points="38,104 38,66 70,66" fill="none" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="116" y1="66" x2="136" y2="66" stroke="#0f172a" stroke-width="3"/>'
    + '  <polyline points="182,66 200,66 200,174 38,174 38,132" fill="none" stroke="#0f172a" stroke-width="3"/>'
    + '  <rect x="70" y="53" width="46" height="26" rx="4" fill="#fef3c7" stroke="#b45309" stroke-width="2.4"/>'
    + '  <text x="93" y="71" text-anchor="middle" font-size="12" font-weight="800" fill="#92400e">R1</text>'
    + '  <rect x="136" y="53" width="46" height="26" rx="4" fill="#fef3c7" stroke="#b45309" stroke-width="2.4"/>'
    + '  <text x="159" y="71" text-anchor="middle" font-size="12" font-weight="800" fill="#92400e">R2</text>'
    + '  <line x1="25" y1="104" x2="51" y2="104" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="31" y1="118" x2="45" y2="118" stroke="#0f172a" stroke-width="5"/>'
    + '  <line x1="25" y1="132" x2="51" y2="132" stroke="#0f172a" stroke-width="3"/>'
    + '  <text x="19" y="122" text-anchor="end" font-size="12" font-weight="800" fill="#0f172a">V</text>'
    + '  <polygon points="118,167 106,174 118,181" fill="#0369a1"/>'
    + '  <text x="113" y="158" text-anchor="middle" font-size="11" font-weight="700" fill="#0369a1">I sama di semua R</text>'
    + '  <text x="113" y="205" text-anchor="middle" font-size="12.5" font-weight="800" fill="#0f172a">Rt = R1 + R2 + R3</text>'
    + '  <rect x="240" y="6" width="214" height="218" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>'
    + '  <text x="347" y="28" text-anchor="middle" font-size="13" font-weight="800" fill="#0f766e">PARALEL (Bercabang)</text>'
    + '  <polyline points="268,104 268,74 316,74" fill="none" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="316" y1="74" x2="316" y2="134" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="316" y1="74" x2="338" y2="74" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="386" y1="74" x2="416" y2="74" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="316" y1="134" x2="338" y2="134" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="386" y1="134" x2="416" y2="134" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="416" y1="74" x2="416" y2="134" stroke="#0f172a" stroke-width="3"/>'
    + '  <polyline points="416,134 416,174 268,174 268,132" fill="none" stroke="#0f172a" stroke-width="3"/>'
    + '  <circle cx="316" cy="74" r="4" fill="#0f766e"/>'
    + '  <circle cx="416" cy="74" r="4" fill="#0f766e"/>'
    + '  <circle cx="316" cy="134" r="4" fill="#0f766e"/>'
    + '  <circle cx="416" cy="134" r="4" fill="#0f766e"/>'
    + '  <rect x="338" y="61" width="48" height="26" rx="4" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.4"/>'
    + '  <text x="362" y="79" text-anchor="middle" font-size="12" font-weight="800" fill="#115e59">R1</text>'
    + '  <rect x="338" y="121" width="48" height="26" rx="4" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.4"/>'
    + '  <text x="362" y="139" text-anchor="middle" font-size="12" font-weight="800" fill="#115e59">R2</text>'
    + '  <line x1="255" y1="104" x2="281" y2="104" stroke="#0f172a" stroke-width="3"/>'
    + '  <line x1="261" y1="118" x2="275" y2="118" stroke="#0f172a" stroke-width="5"/>'
    + '  <line x1="255" y1="132" x2="281" y2="132" stroke="#0f172a" stroke-width="3"/>'
    + '  <text x="250" y="122" text-anchor="end" font-size="12" font-weight="800" fill="#0f172a">V</text>'
    + '  <text x="347" y="164" text-anchor="middle" font-size="11" font-weight="700" fill="#0f766e">V sama di tiap cabang</text>'
    + '  <text x="347" y="205" text-anchor="middle" font-size="12.5" font-weight="800" fill="#0f172a">1/Rt = 1/R1 + 1/R2</text>'
    + '</svg>';
}

function getTheorySvgCampuran() {
  return ''
    + '<svg viewBox="0 0 420 230" role="img" aria-label="Diagram rangkaian campuran dengan resistor R1 seri terhadap blok paralel R2 dan R3">'
    + '  <rect x="4" y="4" width="412" height="222" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>'
    + '  <text x="210" y="24" text-anchor="middle" font-size="13" font-weight="800" fill="#0369a1">Rangkaian Campuran: R1 + (R2 || R3)</text>'
    + '  <rect x="206" y="34" width="166" height="114" rx="8" fill="#ecfeff" stroke="#0f766e" stroke-width="2" stroke-dasharray="6,4"/>'
    + '  <polyline points="54,104 54,60 102,60" fill="none" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <rect x="102" y="47" width="56" height="26" rx="4" fill="#fef3c7" stroke="#b45309" stroke-width="2.6"/>'
    + '  <text x="130" y="65" text-anchor="middle" font-size="12.5" font-weight="800" fill="#92400e">R1</text>'
    + '  <line x1="158" y1="60" x2="256" y2="60" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <rect x="256" y="47" width="56" height="26" rx="4" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.6"/>'
    + '  <text x="284" y="65" text-anchor="middle" font-size="12.5" font-weight="800" fill="#115e59">R2</text>'
    + '  <line x1="312" y1="60" x2="356" y2="60" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <polyline points="220,60 220,122 256,122" fill="none" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <rect x="256" y="109" width="56" height="26" rx="4" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.6"/>'
    + '  <text x="284" y="127" text-anchor="middle" font-size="12.5" font-weight="800" fill="#115e59">R3</text>'
    + '  <polyline points="312,122 356,122 356,60" fill="none" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <polyline points="356,122 356,178 54,178 54,132" fill="none" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <circle cx="220" cy="60" r="4.5" fill="#0f766e"/>'
    + '  <circle cx="356" cy="60" r="4.5" fill="#0f766e"/>'
    + '  <line x1="38" y1="104" x2="70" y2="104" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <line x1="46" y1="118" x2="62" y2="118" stroke="#0f172a" stroke-width="5.2"/>'
    + '  <line x1="38" y1="132" x2="70" y2="132" stroke="#0f172a" stroke-width="3.2"/>'
    + '  <text x="30" y="122" text-anchor="end" font-size="13" font-weight="800" fill="#0f172a">V</text>'
    + '  <text x="289" y="164" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0f766e">Blok Paralel: Rp = (R2 x R3) / (R2 + R3)</text>'
    + '  <text x="210" y="206" text-anchor="middle" font-size="13" font-weight="800" fill="#0f172a">Hambatan Total: Rt = R1 + Rp</text>'
    + '</svg>';
}

/* --------------------------------------------------------------------------
   6. RENDER PANEL PANDUAN (TEORI & PROSEDUR) — LENGKAP & BEBAS SCROLL
   -------------------------------------------------------------------------- */
function renderPanduanPanels() {
  var screenPanduan = document.getElementById("screen-panduan") || document.querySelector('[data-screen="panduan"]');
  if (!screenPanduan) return;

  var teoriHost = document.getElementById("panel-teori");
  var prosedurHost = document.getElementById("panel-prosedur");

  /* Jika HTML belum menyediakan #panel-teori / #panel-prosedur, buat struktur baku */
  if (!teoriHost || !prosedurHost) {
    screenPanduan.innerHTML = ''
      + '<div class="tab-bar" role="tablist" aria-label="Menu Panduan dan Teori">'
      + '  <button type="button" class="tab-btn is-active" role="tab" id="tab-btn-teori" data-panduan-tab="teori" aria-selected="true" aria-controls="panel-teori">Teori Dasar</button>'
      + '  <button type="button" class="tab-btn" role="tab" id="tab-btn-prosedur" data-panduan-tab="prosedur" aria-selected="false" aria-controls="panel-prosedur">Panduan &amp; Prosedur</button>'
      + '</div>'
      + '<div id="panel-teori" class="tab-panel" role="tabpanel" aria-labelledby="tab-btn-teori"></div>'
      + '<div id="panel-prosedur" class="tab-panel" role="tabpanel" aria-labelledby="tab-btn-prosedur" hidden></div>';
    teoriHost = document.getElementById("panel-teori");
    prosedurHost = document.getElementById("panel-prosedur");
  }

  teoriHost.innerHTML = ''
    + '<div class="subpage-shell">'
    + '  <div class="subpage-body">'
    + '    <div class="subpage" data-subpage="0">'
    + '      <div class="theory-grid">'
    + '        <div class="theory-card">'
    + '          <span class="badge">Konsep 1 dari 3</span>'
    + '          <h2>Hukum Ohm &amp; Daya Listrik</h2>'
    + '          <p>Arus listrik (<strong>I</strong>) hanya mengalir saat rangkaian <strong>tertutup</strong> dan ada beda potensial (<strong>V</strong>) dari sumber tegangan. Besarnya arus berbanding lurus dengan tegangan dan berbanding terbalik dengan hambatan total (<strong>R</strong>).</p>'
    + '          <div class="formula-box">V = I &times; R &nbsp;|&nbsp; I = V / R &nbsp;|&nbsp; P = V &times; I</div>'
    + '          <ul class="step-list">'
    + '            <li><strong>Tegangan (V):</strong> dorongan listrik, satuan Volt (V).</li>'
    + '            <li><strong>Arus (I):</strong> aliran muatan per detik, satuan Ampere (A).</li>'
    + '            <li><strong>Hambatan (R):</strong> penahan arus, satuan Ohm (&Omega;).</li>'
    + '            <li><strong>Daya (P):</strong> energi per detik, satuan Watt (W).</li>'
    + '          </ul>'
    + '        </div>'
    + '        <div class="theory-diagram">' + getTheorySvgOhm() + '</div>'
    + '      </div>'
    + '    </div>'
    + '    <div class="subpage" data-subpage="1" hidden>'
    + '      <div class="theory-grid">'
    + '        <div class="theory-card">'
    + '          <span class="badge is-success">Konsep 2 dari 3</span>'
    + '          <h2>Rangkaian Seri vs Paralel</h2>'
    + '          <p>Susunan hambatan menentukan bagaimana arus dan tegangan terbagi di dalam rangkaian:</p>'
    + '          <ul class="step-list">'
    + '            <li><strong>Seri:</strong> semua komponen berada pada satu jalur. Arus sama (<em>I = I<sub>1</sub> = I<sub>2</sub></em>), tegangan terbagi (<em>V = V<sub>1</sub> + V<sub>2</sub></em>), hambatan total makin besar.</li>'
    + '            <li><strong>Paralel:</strong> komponen membentuk cabang. Tegangan tiap cabang sama (<em>V = V<sub>1</sub> = V<sub>2</sub></em>), arus terbagi (<em>I = I<sub>1</sub> + I<sub>2</sub></em>), hambatan total makin kecil.</li>'
    + '          </ul>'
    + '          <div class="formula-box">Seri: R<sub>t</sub> = R<sub>1</sub> + R<sub>2</sub> + R<sub>3</sub><br>Paralel: 1/R<sub>t</sub> = 1/R<sub>1</sub> + 1/R<sub>2</sub> + 1/R<sub>3</sub></div>'
    + '        </div>'
    + '        <div class="theory-diagram">' + getTheorySvgSeriParalel() + '</div>'
    + '      </div>'
    + '    </div>'
    + '    <div class="subpage" data-subpage="2" hidden>'
    + '      <div class="theory-grid">'
    + '        <div class="theory-card">'
    + '          <span class="badge is-warning">Konsep 3 dari 3</span>'
    + '          <h2>Rangkaian Campuran</h2>'
    + '          <p>Rangkaian campuran menggabungkan susunan seri dan paralel sekaligus. Pada Lab Maya ini, <strong>R<sub>1</sub></strong> dipasang seri dengan blok paralel <strong>R<sub>2</sub> &parallel; R<sub>3</sub></strong>.</p>'
    + '          <div class="formula-box">R<sub>p</sub> = (R<sub>2</sub> &times; R<sub>3</sub>) / (R<sub>2</sub> + R<sub>3</sub>)<br>R<sub>t</sub> = R<sub>1</sub> + R<sub>p</sub></div>'
    + '          <ul class="step-list">'
    + '            <li>Hitung hambatan pengganti cabang paralel (<strong>R<sub>p</sub></strong>) terlebih dahulu.</li>'
    + '            <li>Jumlahkan <strong>R<sub>1</sub> + R<sub>p</sub></strong> untuk memperoleh hambatan total (<strong>R<sub>t</sub></strong>).</li>'
    + '            <li>Gunakan <strong>I<sub>t</sub> = V / R<sub>t</sub></strong> untuk membaca arus utama dan daya total.</li>'
    + '          </ul>'
    + '        </div>'
    + '        <div class="theory-diagram">' + getTheorySvgCampuran() + '</div>'
    + '      </div>'
    + '    </div>'
    + '  </div>'
    + '  <div class="subpage-nav">'
    + '    <button type="button" class="btn btn-secondary" data-page-prev>&larr; Halaman Sebelumnya</button>'
    + '    <span class="page-indicator" data-page-indicator>Halaman 1 dari 3</span>'
    + '    <button type="button" class="btn btn-primary" data-page-next>Halaman Selanjutnya &rarr;</button>'
    + '  </div>'
    + '</div>';

  prosedurHost.innerHTML = ''
    + '<div class="subpage-shell">'
    + '  <div class="subpage-body">'
    + '    <div class="subpage" data-subpage="0">'
    + '      <div class="procedure-grid">'
    + '        <div class="procedure-card">'
    + '          <span class="badge">Panduan 1 dari 2</span>'
    + '          <h2>Alat &amp; Variabel Simulasi</h2>'
    + '          <table class="variable-table">'
    + '            <thead><tr><th>Alat / Variabel</th><th>Fungsi</th><th>Rentang / Satuan</th></tr></thead>'
    + '            <tbody>'
    + '              <tr><td><span class="pill-badge">Mode Rangkaian</span></td><td>Memilih susunan kabel</td><td>Seri, Paralel, Campuran</td></tr>'
    + '              <tr><td><span class="pill-badge">Sumber Tegangan (V)</span></td><td>Mengatur beda potensial baterai</td><td>Volt (V) sesuai slider</td></tr>'
    + '              <tr><td><span class="pill-badge">Resistor R1, R2, R3</span></td><td>Mengatur besar hambatan beban</td><td>Ohm (&Omega;) sesuai slider</td></tr>'
    + '              <tr><td><span class="pill-badge is-warning">Saklar Utama</span></td><td>Membuka atau menutup rangkaian</td><td>Terbuka / Tertutup</td></tr>'
    + '              <tr><td><span class="pill-badge is-success">Amperemeter &amp; Voltmeter</span></td><td>Membaca arus (I), tegangan (V), daya (P)</td><td>A, V, &Omega;, W (real-time)</td></tr>'
    + '            </tbody>'
    + '          </table>'
    + '        </div>'
    + '        <div class="procedure-card">'
    + '          <span class="badge is-success">Ramah Layar Sentuh &amp; IFP</span>'
    + '          <h2>Cara Mengoperasikan Alat</h2>'
    + '          <ul class="step-list">'
    + '            <li>Ketuk tombol mode <strong>Seri</strong>, <strong>Paralel</strong>, atau <strong>Campuran</strong> untuk mengganti topologi rangkaian.</li>'
    + '            <li>Geser slider atau ketuk tombol <strong>- / +</strong> besar agar akurat dipakai dengan jari maupun stylus.</li>'
    + '            <li>Ketuk <strong>Saklar</strong> (langsung di diagram atau di toolbar) untuk memutus dan menyambungkan arus.</li>'
    + '            <li>Jika ingin mengulang dari kondisi awal, tekan <strong>Reset Eksperimen</strong> dan konfirmasi pada kotak dialog.</li>'
    + '          </ul>'
    + '          <div class="formula-box">Tips: Berpindah halaman tidak menghapus data eksperimen kamu.</div>'
    + '        </div>'
    + '      </div>'
    + '    </div>'
    + '    <div class="subpage" data-subpage="1" hidden>'
    + '      <div class="procedure-grid">'
    + '        <div class="procedure-card">'
    + '          <span class="badge">Panduan 2 dari 2</span>'
    + '          <h2>Langkah Percobaan Terpandu</h2>'
    + '          <ol class="step-list">'
    + '            <li>Buka menu <strong>Simulasi</strong>, lalu pastikan saklar dalam posisi <strong>Terbuka</strong> terlebih dahulu dan amati arus (0 A).</li>'
    + '            <li>Pilih mode <strong>Seri</strong>, atur tegangan &amp; nilai R<sub>1</sub>, R<sub>2</sub>, R<sub>3</sub>, tutup saklar, lalu tekan <strong>Catat ke LKPD</strong>.</li>'
    + '            <li>Ganti ke mode <strong>Paralel</strong> dengan tegangan dan nilai resistor yang sama, lalu tekan <strong>Catat ke LKPD</strong>.</li>'
    + '            <li>Ganti ke mode <strong>Campuran</strong> dan bandingkan nilai R<sub>t</sub> serta arus utama I terhadap dua percobaan sebelumnya.</li>'
    + '            <li>Ubah nilai tegangan (V) untuk membuktikan hubungan sebanding antara V dan I pada hambatan tetap.</li>'
    + '            <li>Lanjutkan ke <strong>LKPD &amp; Evaluasi</strong>, jawab refleksi &amp; kuis, lalu unduh laporan dengan tombol <strong>Unduh LKPD (.doc)</strong>.</li>'
    + '          </ol>'
    + '        </div>'
    + '        <div class="procedure-card">'
    + '          <span class="badge is-warning">Tantangan Eksplorasi</span>'
    + '          <h2>Target Pengamatan Minimal</h2>'
    + '          <ul class="step-list">'
    + '            <li><strong>Skenario 1:</strong> Catat minimal 1 data <em>Seri</em> dan amati bahwa hambatan total adalah jumlah semua R.</li>'
    + '            <li><strong>Skenario 2:</strong> Catat minimal 1 data <em>Paralel</em> dan buktikan arus total lebih besar dibanding Seri pada V yang sama.</li>'
    + '            <li><strong>Skenario 3:</strong> Catat minimal 1 data <em>Campuran</em> dan cocokkan nilai I dengan rumus <em>V / (R<sub>1</sub> + R<sub>p</sub>)</em>.</li>'
    + '          </ul>'
    + '          <div class="btn-row" style="margin-top:auto;">'
    + '            <button type="button" class="btn btn-primary btn-lg" data-go-step="simulasi">Mulai Simulasi Sekarang &rarr;</button>'
    + '          </div>'
    + '        </div>'
    + '      </div>'
    + '    </div>'
    + '  </div>'
    + '  <div class="subpage-nav">'
    + '    <button type="button" class="btn btn-secondary" data-page-prev>&larr; Halaman Sebelumnya</button>'
    + '    <span class="page-indicator" data-page-indicator>Halaman 1 dari 2</span>'
    + '    <button type="button" class="btn btn-primary" data-page-next>Halaman Selanjutnya &rarr;</button>'
    + '  </div>'
    + '</div>';
}

/* --------------------------------------------------------------------------
   7. PENGATUR TAB & PAGINASI TEORI/PROSEDUR (LabTheoryPager)
   -------------------------------------------------------------------------- */
window.LabTheoryPager = (function () {
  var teoriPager = null;
  var prosedurPager = null;

  function setTab(tabName) {
    var target = tabName === "prosedur" ? "prosedur" : "teori";
    window.LabState.get().panduanTab = target;
    window.LabState.save();

    var panelTeori = document.getElementById("panel-teori");
    var panelProsedur = document.getElementById("panel-prosedur");
    if (panelTeori) panelTeori.hidden = (target !== "teori");
    if (panelProsedur) panelProsedur.hidden = (target !== "prosedur");

    var tabBtns = document.querySelectorAll("[data-panduan-tab]");
    for (var i = 0; i < tabBtns.length; i++) {
      var btn = tabBtns[i];
      var active = btn.getAttribute("data-panduan-tab") === target;
      window.LabUtils.setClassFlag(btn, "is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    }

    window.LabStage.fitStage16x9();
  }

  function init() {
    var panelTeori = document.getElementById("panel-teori");
    var panelProsedur = document.getElementById("panel-prosedur");
    var savedIdx = window.LabState.get().subPageIndex;

    if (panelTeori) {
      teoriPager = window.LabStage.createPager(panelTeori, function (idx) {
        window.LabState.get().subPageIndex.teori = idx;
        window.LabState.save();
      }, savedIdx.teori || 0);
    }

    if (panelProsedur) {
      prosedurPager = window.LabStage.createPager(panelProsedur, function (idx) {
        window.LabState.get().subPageIndex.prosedur = idx;
        window.LabState.save();
      }, savedIdx.prosedur || 0);
    }

    var tabBtns = document.querySelectorAll("[data-panduan-tab]");
    for (var i = 0; i < tabBtns.length; i++) {
      (function (btn) {
        if (btn.getAttribute("data-tab-bound")) return;
        btn.setAttribute("data-tab-bound", "1");
        btn.addEventListener("click", function () {
          window.LabUtils.playSfx("click");
          setTab(btn.getAttribute("data-panduan-tab"));
        });
      })(tabBtns[i]);
    }

    setTab(window.LabState.get().panduanTab || "teori");
  }

  return {
    init: init,
    setTab: setTab,
    goToTeoriPage: function (idx) { if (teoriPager) teoriPager.goTo(idx); },
    goToProsedurPage: function (idx) { if (prosedurPager) prosedurPager.goTo(idx); }
  };
})();

/* --------------------------------------------------------------------------
   8. RENDER HALAMAN AKHIR IDENTITAS KREATOR & KREDIT ASET
   -------------------------------------------------------------------------- */
function renderKreatorScreen() {
  var screenKreator = document.getElementById("screen-kreator") || document.querySelector('[data-screen="kreator"]');
  if (!screenKreator) return;

  /* Pertahankan jika HTML sudah mengisi konten kustom sendiri (selain wadah kosong) */
  if (screenKreator.getAttribute("data-custom-creator") === "true") return;

  var cfg = window.LAB_CONFIG;
  var esc = window.LabUtils.escapeHtml;

  var membersHtml = "";
  if (cfg.creatorMembers && cfg.creatorMembers.length > 0) {
    var items = [];
    for (var i = 0; i < cfg.creatorMembers.length; i++) {
      items.push("<li>" + esc(cfg.creatorMembers[i]) + "</li>");
    }
    membersHtml = '<li><strong>Tim Kolaborator:</strong><ul class="creator-meta-list">' + items.join("") + "</ul></li>";
  }

  var creditsHtml = [];
  for (var j = 0; j < cfg.assetCredits.length; j++) {
    creditsHtml.push("<li>" + esc(cfg.assetCredits[j]) + "</li>");
  }

  screenKreator.innerHTML = ''
    + '<div class="subpage-shell">'
    + '  <div class="subpage-body">'
    + '    <div class="creator-grid">'
    + '      <div class="creator-card">'
    + '        <span class="badge">Identitas Penyusun</span>'
    + '        <h2>' + esc(cfg.title) + '</h2>'
    + '        <p>' + esc(cfg.subtitle) + ' &mdash; Media Pembelajaran Interaktif (Laboratorium Maya) siap luring untuk Sumber Belajar Ruang Murid.</p>'
    + '        <ul class="creator-meta-list">'
    + '          <li><strong>Kreator Utama:</strong> ' + esc(cfg.creatorPrimary) + '</li>'
    + membersHtml
    + '          <li><strong>Instansi / Lembaga:</strong> ' + esc(cfg.institution) + '</li>'
    + '          <li><strong>Tahun Terbit:</strong> ' + esc(cfg.year) + '</li>'
    + '        </ul>'
    + '      </div>'
    + '      <div class="credit-card">'
    + '        <span class="badge is-success">Kredit Aset &amp; Lisensi</span>'
    + '        <h2>Sumber &amp; Teknologi</h2>'
    + '        <ul class="creator-meta-list">' + creditsHtml.join("") + '</ul>'
    + '        <div class="ai-notice">' + esc(cfg.aiNotice) + '</div>'
    + '      </div>'
    + '    </div>'
    + '  </div>'
    + '  <div class="subpage-nav">'
    + '    <button type="button" class="btn btn-secondary" data-go-step="lkpd">&larr; Kembali ke LKPD</button>'
    + '    <span class="page-indicator">Terima kasih telah bereksperimen!</span>'
    + '    <button type="button" class="btn btn-primary" data-go-step="cover">Ke Laman Muka</button>'
    + '  </div>'
    + '</div>';
}

/* --------------------------------------------------------------------------
   9. ROUTER SPA, TAB LKPD/EVALUASI, AUDIO & INISIALISASI (LabApp)
   -------------------------------------------------------------------------- */
window.LabApp = (function () {
  var audioBound = false;

  function findStepIndex(stepId) {
    for (var i = 0; i < LAB_STEPS.length; i++) {
      if (LAB_STEPS[i].id === stepId) return i;
    }
    return -1;
  }

  function findScreenEl(stepId) {
    return document.getElementById("screen-" + stepId) ||
      document.querySelector('[data-screen="' + stepId + '"]');
  }

  function updateProgressUI(stepIndex) {
    var step = LAB_STEPS[stepIndex];
    var progressLabel = document.getElementById("progress-label") || document.querySelector(".progress-label");
    if (progressLabel) {
      progressLabel.textContent = "Langkah " + (stepIndex + 1) + " dari " + LAB_STEPS.length + ": " + step.label;
    }

    var dots = document.querySelectorAll(".step-dot");
    var visited = window.LabState.get().visitedSteps;
    for (var i = 0; i < dots.length; i++) {
      var dotStep = dots[i].getAttribute("data-step-dot") || (LAB_STEPS[i] ? LAB_STEPS[i].id : "");
      window.LabUtils.setClassFlag(dots[i], "is-active", dotStep === step.id);
      window.LabUtils.setClassFlag(dots[i], "is-done", Boolean(visited[dotStep]) && dotStep !== step.id);
    }

    var navBtns = document.querySelectorAll(".step-nav-btn[data-go-step]");
    for (var j = 0; j < navBtns.length; j++) {
      var targetId = navBtns[j].getAttribute("data-go-step");
      var isCurrent = targetId === step.id;
      window.LabUtils.setClassFlag(navBtns[j], "is-active", isCurrent);
      window.LabUtils.setClassFlag(navBtns[j], "is-done", Boolean(visited[targetId]) && !isCurrent);
      if (isCurrent) navBtns[j].setAttribute("aria-current", "page");
      else navBtns[j].removeAttribute("aria-current");
    }
  }

  function setLkpdTab(tabName) {
    var target = tabName === "evaluasi" ? "evaluasi" : "lkpd";
    window.LabState.get().lkpdTab = target;
    window.LabState.save();

    var panelLkpd = document.getElementById("panel-lkpd");
    var panelEval = document.getElementById("panel-evaluasi");
    if (panelLkpd) panelLkpd.hidden = (target !== "lkpd");
    if (panelEval) panelEval.hidden = (target !== "evaluasi");

    var btns = document.querySelectorAll("[data-lkpd-tab]");
    for (var i = 0; i < btns.length; i++) {
      var active = btns[i].getAttribute("data-lkpd-tab") === target;
      window.LabUtils.setClassFlag(btns[i], "is-active", active);
      btns[i].setAttribute("aria-selected", active ? "true" : "false");
    }

    if (window.LabLkpd && typeof window.LabLkpd.onTabChange === "function") {
      window.LabLkpd.onTabChange(target);
    }
    window.LabStage.fitStage16x9();
  }

  function goToStep(stepId) {
    var idx = findStepIndex(stepId);
    if (idx === -1) return;

    var state = window.LabState.get();
    state.currentStepId = stepId;
    state.visitedSteps[stepId] = true;
    window.LabState.save();

    for (var i = 0; i < LAB_STEPS.length; i++) {
      var el = findScreenEl(LAB_STEPS[i].id);
      if (el) el.hidden = (LAB_STEPS[i].id !== stepId);
    }

    updateProgressUI(idx);
    window.LabStage.fitStage16x9();

    if (stepId === "panduan") {
      window.LabTheoryPager.setTab(state.panduanTab || "teori");
    } else if (stepId === "simulasi") {
      if (window.LabSimulation && typeof window.LabSimulation.onEnter === "function") {
        window.LabSimulation.onEnter();
      }
    } else if (stepId === "lkpd") {
      setLkpdTab(state.lkpdTab || "lkpd");
      if (window.LabLkpd && typeof window.LabLkpd.render === "function") {
        window.LabLkpd.render();
      }
    }
  }

  function bindGlobalClicks() {
    document.addEventListener("click", function (e) {
      var goTrigger = window.LabUtils.findClosest(e.target, "[data-go-step]");
      if (goTrigger) {
        var stepId = goTrigger.getAttribute("data-go-step");
        if (stepId) {
          window.LabUtils.playSfx("click");
          goToStep(stepId);
        }
        return;
      }

      var lkpdTabBtn = window.LabUtils.findClosest(e.target, "[data-lkpd-tab]");
      if (lkpdTabBtn) {
        window.LabUtils.playSfx("click");
        setLkpdTab(lkpdTabBtn.getAttribute("data-lkpd-tab"));
      }
    });

    /* Tombol navigasi cepat di Cover (jika menggunakan ID khusus) */
    var coverStart = document.getElementById("btn-start-lab");
    if (coverStart && !coverStart.getAttribute("data-go-step")) {
      coverStart.addEventListener("click", function () {
        window.LabUtils.playSfx("click");
        goToStep("panduan");
      });
    }
    var coverDirectSim = document.getElementById("btn-cover-simulasi");
    if (coverDirectSim && !coverDirectSim.getAttribute("data-go-step")) {
      coverDirectSim.addEventListener("click", function () {
        window.LabUtils.playSfx("click");
        goToStep("simulasi");
      });
    }

    /* Escape menutup modal inline (opsional keyboard, tidak wajib bagi IFP sentuh) */
    document.addEventListener("keydown", function (e) {
      var key = e.key || e.keyCode;
      if (key === "Escape" || key === 27) {
        window.LabUtils.closeModal();
      }
    });
  }

  function initAudioToggle() {
    if (audioBound) return;
    audioBound = true;

    var state = window.LabState.get();
    var btns = document.querySelectorAll("#btn-audio-toggle, [data-audio-toggle]");

    function syncAudio() {
      var muted = Boolean(state.audioMuted);
      if (window.LabAudio && typeof window.LabAudio.setMuted === "function") {
        window.LabAudio.setMuted(muted);
      }
      for (var i = 0; i < btns.length; i++) {
        btns[i].setAttribute("aria-pressed", muted ? "true" : "false");
        btns[i].textContent = muted ? "Suara: Senyap" : "Suara: Aktif";
      }
    }

    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        state.audioMuted = !state.audioMuted;
        window.LabState.save();
        syncAudio();
        if (!state.audioMuted) window.LabUtils.playSfx("click");
      });
    }

    syncAudio();
  }

  function runFullAudit() {
    var stage = window.LabUtils.getStageElement();
    var rect = stage.getBoundingClientRect();
    var externalLinks = [];
    var tags = document.querySelectorAll("script[src], link[href], img[src]");
    for (var i = 0; i < tags.length; i++) {
      var url = tags[i].getAttribute("src") || tags[i].getAttribute("href") || "";
      if (/^https?:\/\//i.test(url) || url.indexOf("//") === 0) {
        externalLinks.push(url);
      }
    }
    var report = {
      viewport: {
        w: document.documentElement.clientWidth || window.innerWidth,
        h: document.documentElement.clientHeight || window.innerHeight
      },
      stageSize: {
        w: Math.round(rect.width),
        h: Math.round(rect.height),
        ratio: rect.height > 0 ? Number((rect.width / rect.height).toFixed(3)) : 0
      },
      overflowIssues: window.LabStage.auditNoOverflow(),
      smallTouchTargets48: window.LabStage.auditTouchTargets(48),
      smallTouchTargets44: window.LabStage.auditTouchTargets(44),
      externalResources: externalLinks
    };
    if (window.console && typeof window.console.log === "function") {
      window.console.log("=== AUDIT LAB MAYA ===", report);
    }
    return report;
  }

  function bootstrap() {
    window.LabState.load();
    window.LabStage.init();

    renderPanduanPanels();
    window.LabTheoryPager.init();
    renderKreatorScreen();

    bindGlobalClicks();
    initAudioToggle();

    if (window.LabSimulation && typeof window.LabSimulation.init === "function") {
      window.LabSimulation.init();
    }
    if (window.LabLkpd && typeof window.LabLkpd.init === "function") {
      window.LabLkpd.init();
    }

    /* Selalu mulai di Laman Muka bersih tanpa nama kreator */
    goToStep("cover");
  }

  return {
    init: bootstrap,
    goToStep: goToStep,
    setPanduanTab: function (tab) { window.LabTheoryPager.setTab(tab); },
    setLkpdTab: setLkpdTab,
    getSteps: function () { return LAB_STEPS; },
    runFullAudit: runFullAudit
  };
})();

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", function () { window.LabApp.init(); });
} else {
  window.LabApp.init();
}
