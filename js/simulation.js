/* ==========================================================================
   LAB MAYA RUANG MURID — js/simulation.js (Produksi IFP 16:9 & Zero-Scroll)
   Topik         : Rangkaian Listrik Seri, Paralel, dan Campuran
   Kompatibilitas: Chrome 64+, Edge 79+, Firefox 67+, Opera 51+, Safari 12+
   Prinsip       : ES5 murni, tanpa alert/confirm/prompt, SVG 16:9 tajam,
                   Pointer Events + fallback Touch + alternatif ketuk-pilih,
                   sinkron kecepatan partikel, bebas scroll internal.
   ========================================================================== */

window.LabSimulation = (function () {
  var SIM_STORAGE_KEY = "lab_maya_rangkaian_sim_v1";
  var OBS_FALLBACK_KEY = "lab_maya_rangkaian_obs_fallback_v1";
  var SVG_NS = "http://www.w3.org/2000/svg";
  var MAX_PARTICLE_SPEED = 2.2;
  var OVERLOAD_CURRENT_A = 10.0;

  var DEFAULT_STATE = {
    mode: "seri",           /* "seri" | "paralel" | "campuran" */
    switchClosed: true,
    vSource: 12,            /* 1..24 V */
    r1: 4,                  /* 1..24 Ohm */
    r2: 6,                  /* 1..24 Ohm */
    r3: 12,                 /* 1..24 Ohm */
    panelTab: "controls",   /* "controls" | "chart" | "detail" */
    probeTarget: "r1",      /* "v" | "r1" | "r2" | "r3" */
    probeArmed: false,
    exploredModes: { seri: true, paralel: false, campuran: false },
    testedOpenSwitch: false,
    recordedCount: 0
  };

  var state = cloneDefaults();
  var initialized = false;
  var rafId = null;
  var lastFrameTs = 0;
  var branchPhases = {};     /* Penyimpan fase agar partikel tidak melompat */
  var activeBranches = [];   /* Daftar segmen arus mode aktif */
  var lastFocusKey = "";
  var reducedMotion = false;
  var listenersBound = false;

  /* ----------------------------------------------------------------------
     1. HELPER UMUM & FORMAT ANGKA
     ---------------------------------------------------------------------- */
  function cloneDefaults() {
    return {
      mode: DEFAULT_STATE.mode,
      switchClosed: DEFAULT_STATE.switchClosed,
      vSource: DEFAULT_STATE.vSource,
      r1: DEFAULT_STATE.r1,
      r2: DEFAULT_STATE.r2,
      r3: DEFAULT_STATE.r3,
      panelTab: DEFAULT_STATE.panelTab,
      probeTarget: DEFAULT_STATE.probeTarget,
      probeArmed: false,
      exploredModes: { seri: true, paralel: false, campuran: false },
      testedOpenSwitch: false,
      recordedCount: 0
    };
  }

  function esc(val) {
    if (window.LabUtils && typeof window.LabUtils.escapeHtml === "function") {
      return window.LabUtils.escapeHtml(val);
    }
    var safe = val == null ? "" : String(val);
    return safe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function round2(val) {
    return Math.round(val * 100) / 100;
  }

  function fmt(val, decimals) {
    var d = decimals == null ? 2 : decimals;
    var num = Number(val);
    if (!isFinite(num)) num = 0;
    return num.toFixed(d).replace(".", ",");
  }

  function playSfx(name) {
    if (window.LabUtils && typeof window.LabUtils.playSfx === "function") {
      window.LabUtils.playSfx(name);
    }
  }

  function showToast(msg, variant) {
    if (window.LabUtils && typeof window.LabUtils.showToast === "function") {
      window.LabUtils.showToast(msg, variant);
    }
  }

  function setClassFlag(el, cls, active) {
    if (!el) return;
    if (window.LabUtils && typeof window.LabUtils.setClassFlag === "function") {
      window.LabUtils.setClassFlag(el, cls, active);
      return;
    }
    if (active && el.classList) el.classList.add(cls);
    else if (el.classList) el.classList.remove(cls);
  }

  function saveState() {
    if (window.LabUtils && typeof window.LabUtils.safeSave === "function") {
      window.LabUtils.safeSave(SIM_STORAGE_KEY, state);
    }
  }

  function loadState() {
    var saved = null;
    if (window.LabUtils && typeof window.LabUtils.safeLoad === "function") {
      saved = window.LabUtils.safeLoad(SIM_STORAGE_KEY, null);
    }
    if (!saved || typeof saved !== "object") return;

    if (saved.mode === "seri" || saved.mode === "paralel" || saved.mode === "campuran") {
      state.mode = saved.mode;
    }
    if (typeof saved.switchClosed === "boolean") state.switchClosed = saved.switchClosed;
    if (typeof saved.vSource === "number") state.vSource = clamp(Math.round(saved.vSource), 1, 24);
    if (typeof saved.r1 === "number") state.r1 = clamp(Math.round(saved.r1), 1, 24);
    if (typeof saved.r2 === "number") state.r2 = clamp(Math.round(saved.r2), 1, 24);
    if (typeof saved.r3 === "number") state.r3 = clamp(Math.round(saved.r3), 1, 24);
    if (saved.panelTab === "controls" || saved.panelTab === "chart" || saved.panelTab === "detail") {
      state.panelTab = saved.panelTab;
    }
    if (saved.probeTarget === "v" || saved.probeTarget === "r1" || saved.probeTarget === "r2" || saved.probeTarget === "r3") {
      state.probeTarget = saved.probeTarget;
    }
    if (saved.exploredModes && typeof saved.exploredModes === "object") {
      state.exploredModes = {
        seri: Boolean(saved.exploredModes.seri),
        paralel: Boolean(saved.exploredModes.paralel),
        campuran: Boolean(saved.exploredModes.campuran)
      };
    }
    state.exploredModes[state.mode] = true;
    state.testedOpenSwitch = Boolean(saved.testedOpenSwitch);
    if (typeof saved.recordedCount === "number") state.recordedCount = Math.max(0, Math.floor(saved.recordedCount));
  }

  function trackInteraction() {
    state.exploredModes[state.mode] = true;
    if (!state.switchClosed) state.testedOpenSwitch = true;
    if (window.LabState && typeof window.LabState.get === "function") {
      window.LabState.get().interactionsCount = (window.LabState.get().interactionsCount || 0) + 1;
      window.LabState.save();
    }
    saveState();
  }

  function getModeLabel(mode) {
    if (mode === "paralel") return "Paralel";
    if (mode === "campuran") return "Campuran";
    return "Seri";
  }

  /* Satu sumber kecepatan partikel agar posisi awal & animasi selalu konsisten */
  function getParticleSpeed(currentA) {
    if (!currentA || currentA <= 0) return 0;
    return Math.min(MAX_PARTICLE_SPEED, Math.max(0.08, currentA * 0.14));
  }

  function checkReducedMotion() {
    try {
      if (window.matchMedia) {
        reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      }
    } catch (err) {
      reducedMotion = false;
    }
  }

  /* ----------------------------------------------------------------------
     2. PERHITUNGAN FISIKA AKURAT (Seri, Paralel, Campuran R1 + (R2 || R3))
     ---------------------------------------------------------------------- */
  function computeMetrics(s) {
    var src = s || state;
    var V = clamp(Number(src.vSource) || 12, 1, 24);
    var R1 = clamp(Number(src.r1) || 4, 1, 24);
    var R2 = clamp(Number(src.r2) || 6, 1, 24);
    var R3 = clamp(Number(src.r3) || 12, 1, 24);
    var closed = Boolean(src.switchClosed);

    var rParallel = 0;
    var rTotal = 0;
    var iTotal = 0;
    var v1 = 0, v2 = 0, v3 = 0;
    var i1 = 0, i2 = 0, i3 = 0;

    if (src.mode === "seri") {
      rTotal = R1 + R2 + R3;
      if (closed) {
        iTotal = V / rTotal;
        i1 = iTotal;
        i2 = iTotal;
        i3 = iTotal;
        v1 = iTotal * R1;
        v2 = iTotal * R2;
        v3 = iTotal * R3;
      }
    } else if (src.mode === "paralel") {
      rTotal = 1 / ((1 / R1) + (1 / R2) + (1 / R3));
      rParallel = rTotal;
      if (closed) {
        v1 = V;
        v2 = V;
        v3 = V;
        i1 = V / R1;
        i2 = V / R2;
        i3 = V / R3;
        iTotal = i1 + i2 + i3;
      }
    } else {
      /* Campuran: R1 seri terhadap blok paralel (R2 || R3) */
      rParallel = (R2 * R3) / (R2 + R3);
      rTotal = R1 + rParallel;
      if (closed) {
        iTotal = V / rTotal;
        i1 = iTotal;
        v1 = iTotal * R1;
        var vBlock = iTotal * rParallel;
        v2 = vBlock;
        v3 = vBlock;
        i2 = vBlock / R2;
        i3 = vBlock / R3;
      }
    }

    var p1 = v1 * i1;
    var p2 = v2 * i2;
    var p3 = v3 * i3;
    var pTotal = closed ? V * iTotal : 0;
    var overload = closed && iTotal > OVERLOAD_CURRENT_A;

    return {
      mode: src.mode,
      switchClosed: closed,
      vSource: V,
      r1: R1,
      r2: R2,
      r3: R3,
      rParallel: rParallel,
      rTotal: rTotal,
      iTotal: iTotal,
      pTotal: pTotal,
      v1: v1, v2: v2, v3: v3,
      i1: i1, i2: i2, i3: i3,
      p1: p1, p2: p2, p3: p3,
      overload: overload
    };
  }

  function getComponentReading(m, target) {
    if (target === "v") {
      return { key: "v", label: "Sumber V", v: m.vSource, i: m.iTotal, p: m.pTotal, r: m.rTotal };
    }
    if (target === "r2") {
      return { key: "r2", label: "R2", v: m.v2, i: m.i2, p: m.p2, r: m.r2 };
    }
    if (target === "r3") {
      return { key: "r3", label: "R3", v: m.v3, i: m.i3, p: m.p3, r: m.r3 };
    }
    return { key: "r1", label: "R1", v: m.v1, i: m.i1, p: m.p1, r: m.r1 };
  }

  function getExploredCount() {
    var count = 0;
    if (state.exploredModes.seri) count++;
    if (state.exploredModes.paralel) count++;
    if (state.exploredModes.campuran) count++;
    return count;
  }

  /* ----------------------------------------------------------------------
     3. PEMBENTUKAN STRUKTUR DOM #screen-simulasi (Anti-Duplikat Legacy)
     ---------------------------------------------------------------------- */
  function hideLegacyDuplicateControls(screen) {
    var feedbacks = screen.querySelectorAll("#sim-feedback, .sim-feedback");
    if (feedbacks.length > 1) {
      for (var i = 0; i < feedbacks.length; i++) {
        var inRight = window.LabUtils && window.LabUtils.findClosest(feedbacks[i], "#sim-controls-slot");
        if (!inRight) feedbacks[i].hidden = true;
      }
    }
    var actionRows = screen.querySelectorAll(".sim-action-row");
    if (actionRows.length > 1) {
      for (var j = 0; j < actionRows.length; j++) {
        var actInRight = window.LabUtils && window.LabUtils.findClosest(actionRows[j], "#sim-controls-slot");
        if (!actInRight) actionRows[j].hidden = true;
      }
    }
  }

  function ensureShellMarkup() {
    var screen = document.getElementById("screen-simulasi") || document.querySelector('[data-screen="simulasi"]');
    if (!screen) return null;

    var existingSvgHost = document.getElementById("circuit-svg-host") || document.querySelector(".sim-canvas-wrap");
    var existingControls = document.getElementById("sim-controls-slot");
    var existingMeter = document.getElementById("meter-strip");

    if (!existingSvgHost || !existingControls || !existingMeter) {
      screen.innerHTML = ''
        + '<div class="sim-layout">'
        + '  <div class="sim-left">'
        + '    <div class="sim-toolbar" role="toolbar" aria-label="Pengaturan Mode Rangkaian dan Saklar">'
        + '      <div class="sim-seg" role="group" aria-label="Pilih Mode Rangkaian">'
        + '        <button type="button" class="sim-seg-btn" data-sim-mode="seri" data-focus-key="mode-seri" aria-pressed="true">Seri</button>'
        + '        <button type="button" class="sim-seg-btn" data-sim-mode="paralel" data-focus-key="mode-paralel" aria-pressed="false">Paralel</button>'
        + '        <button type="button" class="sim-seg-btn" data-sim-mode="campuran" data-focus-key="mode-campuran" aria-pressed="false">Campuran</button>'
        + '      </div>'
        + '      <button type="button" id="btn-switch-toggle" class="sim-tb-pill" data-sim-action="toggle-switch" data-focus-key="switch-toggle" aria-pressed="true">Saklar: Tertutup</button>'
        + '    </div>'
        + '    <div class="sim-canvas-wrap" id="circuit-svg-host"></div>'
        + '    <div id="meter-strip" class="meter-strip" aria-live="polite"></div>'
        + '  </div>'
        + '  <div id="sim-controls-slot" class="sim-right sim-controls-panel"></div>'
        + '</div>';
    } else {
      /* Pastikan toolbar memiliki kontrol mode & saklar lengkap */
      var toolbar = screen.querySelector(".sim-toolbar");
      if (toolbar && !toolbar.querySelector("[data-sim-mode]")) {
        toolbar.innerHTML = ''
          + '<div class="sim-seg" role="group" aria-label="Pilih Mode Rangkaian">'
          + '  <button type="button" class="sim-seg-btn" data-sim-mode="seri" data-focus-key="mode-seri" aria-pressed="true">Seri</button>'
          + '  <button type="button" class="sim-seg-btn" data-sim-mode="paralel" data-focus-key="mode-paralel" aria-pressed="false">Paralel</button>'
          + '  <button type="button" class="sim-seg-btn" data-sim-mode="campuran" data-focus-key="mode-campuran" aria-pressed="false">Campuran</button>'
          + '</div>'
          + '<button type="button" id="btn-switch-toggle" class="sim-tb-pill" data-sim-action="toggle-switch" data-focus-key="switch-toggle" aria-pressed="true">Saklar: Tertutup</button>';
      }
      if (!existingSvgHost.id) existingSvgHost.id = "circuit-svg-host";
      hideLegacyDuplicateControls(screen);
    }

    return screen;
  }

  /* ----------------------------------------------------------------------
     4. RENDER METER STRIP & TOOLBAR
     ---------------------------------------------------------------------- */
  function syncToolbar() {
    var modeBtns = document.querySelectorAll("[data-sim-mode]");
    for (var i = 0; i < modeBtns.length; i++) {
      var btn = modeBtns[i];
      var active = btn.getAttribute("data-sim-mode") === state.mode;
      setClassFlag(btn, "is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }

    var swBtn = document.querySelector('[data-sim-action="toggle-switch"]') || document.getElementById("btn-switch-toggle");
    if (swBtn) {
      setClassFlag(swBtn, "is-active", state.switchClosed);
      swBtn.setAttribute("aria-pressed", state.switchClosed ? "true" : "false");
      swBtn.textContent = state.switchClosed ? "Saklar: Tertutup" : "Saklar: Terbuka";
    }
  }

  function renderMeterStrip(m) {
    var strip = document.getElementById("meter-strip");
    if (!strip) return;

    if (!strip.querySelector("[data-meter-val]")) {
      strip.innerHTML = ''
        + '<div class="meter-card"><span class="meter-label">Tegangan (V)</span><span class="meter-value" data-meter-val="v">0,00 V</span></div>'
        + '<div class="meter-card"><span class="meter-label">Hambatan Total</span><span class="meter-value" data-meter-val="rt">0,00 &Omega;</span></div>'
        + '<div class="meter-card"><span class="meter-label">Arus Utama (I)</span><span class="meter-value" data-meter-val="i">0,00 A</span></div>'
        + '<div class="meter-card"><span class="meter-label">Daya Total (P)</span><span class="meter-value" data-meter-val="p">0,00 W</span></div>';
    }

    var vEl = strip.querySelector('[data-meter-val="v"]');
    var rtEl = strip.querySelector('[data-meter-val="rt"]');
    var iEl = strip.querySelector('[data-meter-val="i"]');
    var pEl = strip.querySelector('[data-meter-val="p"]');

    if (vEl) vEl.textContent = fmt(m.vSource, 1) + " V";
    if (rtEl) rtEl.textContent = fmt(m.rTotal, 2) + " \u03A9";
    if (iEl) {
      iEl.textContent = fmt(m.iTotal, 2) + " A";
      iEl.style.color = m.overload ? "#b91c1c" : (m.switchClosed ? "#075985" : "#64748b");
    }
    if (pEl) pEl.textContent = fmt(m.pTotal, 2) + " W";
  }

  /* ----------------------------------------------------------------------
     5. GEOMETRI & RENDER SVG RANGKAIAN + PARTIKEL KIRCHHOFF
     ---------------------------------------------------------------------- */
  function buildBranchDefs(m) {
    if (m.mode === "seri") {
      return [
        {
          id: "seri-main",
          points: [[96, 158], [96, 92], [544, 92], [544, 286], [96, 286], [96, 220]],
          current: m.iTotal,
          count: 14,
          color: "#0284c7"
        }
      ];
    }
    if (m.mode === "paralel") {
      return [
        { id: "par-top-main", points: [[96, 158], [96, 92], [266, 92]], current: m.iTotal, count: 4, color: "#0284c7" },
        { id: "par-top-12", points: [[266, 92], [398, 92]], current: m.i2 + m.i3, count: 3, color: "#0284c7" },
        { id: "par-top-23", points: [[398, 92], [530, 92]], current: m.i3, count: 2, color: "#0284c7" },
        { id: "par-b1", points: [[266, 92], [266, 286]], current: m.i1, count: 4, color: "#0f766e" },
        { id: "par-b2", points: [[398, 92], [398, 286]], current: m.i2, count: 4, color: "#0f766e" },
        { id: "par-b3", points: [[530, 92], [530, 286]], current: m.i3, count: 4, color: "#0f766e" },
        { id: "par-bot-32", points: [[530, 286], [398, 286]], current: m.i3, count: 2, color: "#0284c7" },
        { id: "par-bot-21", points: [[398, 286], [266, 286]], current: m.i2 + m.i3, count: 3, color: "#0284c7" },
        { id: "par-bot-main", points: [[266, 286], [96, 286], [96, 220]], current: m.iTotal, count: 4, color: "#0284c7" }
      ];
    }
    /* Campuran: R1 seri + (R2 || R3) */
    return [
      { id: "cmp-top-main", points: [[96, 158], [96, 92], [416, 92]], current: m.iTotal, count: 7, color: "#0284c7" },
      { id: "cmp-top-23", points: [[416, 92], [536, 92]], current: m.i3, count: 2, color: "#0284c7" },
      { id: "cmp-b2", points: [[416, 92], [416, 286]], current: m.i2, count: 4, color: "#0f766e" },
      { id: "cmp-b3", points: [[536, 92], [536, 286]], current: m.i3, count: 4, color: "#0f766e" },
      { id: "cmp-bot-32", points: [[536, 286], [416, 286]], current: m.i3, count: 2, color: "#0284c7" },
      { id: "cmp-bot-main", points: [[416, 286], [96, 286], [96, 220]], current: m.iTotal, count: 7, color: "#0284c7" }
    ];
  }

  function computePolylineLength(pts) {
    var total = 0;
    for (var i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0];
      var dy = pts[i][1] - pts[i - 1][1];
      total += Math.sqrt(dx * dx + dy * dy);
    }
    return total;
  }

  function pointOnPolyline(pts, ratio) {
    var total = computePolylineLength(pts);
    if (total <= 0) return pts[0];
    var dist = ((ratio % 1) + 1) % 1 * total;
    var acc = 0;
    for (var i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0];
      var dy = pts[i][1] - pts[i - 1][1];
      var seg = Math.sqrt(dx * dx + dy * dy);
      if (acc + seg >= dist || i === pts.length - 1) {
        var t = seg > 0 ? (dist - acc) / seg : 0;
        return [pts[i - 1][0] + dx * t, pts[i - 1][1] + dy * t];
      }
      acc += seg;
    }
    return pts[0];
  }

  function renderLampSvg(id, cx, cy, powerW, switchClosed) {
    var ratio = switchClosed ? clamp(powerW / 18, 0, 1) : 0;
    var haloOp = switchClosed ? (0.15 + ratio * 0.65).toFixed(2) : "0";
    var fill = switchClosed
      ? (ratio > 0.6 ? "#fde047" : (ratio > 0.25 ? "#fef08a" : "#fef9c3"))
      : "#e2e8f0";
    var stroke = switchClosed ? (ratio > 0.25 ? "#ca8a04" : "#94a3b8") : "#64748b";
    return ''
      + '<circle data-lamp-halo="' + id + '" cx="' + cx + '" cy="' + cy + '" r="' + (18 + ratio * 10).toFixed(1) + '" fill="#facc15" opacity="' + haloOp + '"/>'
      + '<circle data-lamp-bulb="' + id + '" cx="' + cx + '" cy="' + cy + '" r="13" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2.2"/>'
      + '<path d="M ' + (cx - 5) + ' ' + (cy + 3) + ' Q ' + cx + ' ' + (cy - 7) + ' ' + (cx + 5) + ' ' + (cy + 3) + '" fill="none" stroke="' + (switchClosed ? "#b45309" : "#64748b") + '" stroke-width="1.8" stroke-linecap="round"/>';
  }

  function buildResistorGroup(key, cx, cy, vertical, label, lampX, lampY, valueOhm, powerW, voltageDrop, isSelected, switchClosed) {
    var w = vertical ? 36 : 76;
    var h = vertical ? 74 : 32;
    var x = cx - w / 2;
    var y = cy - h / 2;
    var stroke = isSelected ? "#d97706" : "#b45309";
    var fill = isSelected ? "#fde68a" : "#fef3c7";
    var labelX = vertical ? cx : cx;
    var labelY = vertical ? (cy - 54) : (cy + 35);
    var subLabelX = vertical ? cx : cx;
    var subLabelY = vertical ? (cy + 58) : (cy + 52);

    if (state.mode === "seri" && key === "r3") {
      labelX = cx - 32;
      labelY = cy - 4;
      subLabelX = cx - 32;
      subLabelY = cy + 13;
    }

    var anchor = (state.mode === "seri" && key === "r3") ? "end" : "middle";

    return ''
      + '<g class="circuit-hotspot' + (isSelected ? " is-selected" : "") + '" data-probe-target="' + key + '" data-focus-key="svg-' + key + '" role="button" tabindex="0" aria-label="Pilih dan ukur ' + label + '">'
      + renderLampSvg(key, lampX, lampY, powerW, switchClosed)
      + '  <rect x="' + (x - 10) + '" y="' + (y - 10) + '" width="' + (w + 20) + '" height="' + (h + 20) + '" fill="transparent"/>'
      + '  <rect data-res-box="' + key + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (isSelected ? "3.4" : "2.6") + '"/>'
      + '  <text x="' + cx + '" y="' + (cy + 5) + '" text-anchor="middle" font-size="13.5" font-weight="800" fill="#78350f">' + label + '</text>'
      + '  <text data-res-val="' + key + '" x="' + labelX + '" y="' + labelY + '" text-anchor="' + anchor + '" font-size="12" font-weight="700" fill="#0f172a">' + label + ' = ' + valueOhm + ' &Omega;</text>'
      + '  <text data-res-sub="' + key + '" x="' + subLabelX + '" y="' + subLabelY + '" text-anchor="' + anchor + '" font-size="11.5" font-weight="700" fill="#0369a1">' + fmt(voltageDrop, 2) + ' V</text>'
      + '</g>';
  }

  function buildCircuitDiagram(m) {
    var host = document.getElementById("circuit-svg-host");
    if (!host) return;

    var wireColor = m.overload ? "#b91c1c" : (m.switchClosed ? "#0f172a" : "#64748b");
    var branches = buildBranchDefs(m);
    activeBranches = branches;

    /* Pastikan fase tersimpan & konsisten dengan getParticleSpeed() */
    var initialParticleSvg = [];
    for (var b = 0; b < branches.length; b++) {
      var br = branches[b];
      if (typeof branchPhases[br.id] !== "number") {
        branchPhases[br.id] = 0;
      }
      var speed = getParticleSpeed(br.current);
      /* Hitung offset awal pakai rumus kecepatan YANG SAMA dengan stepAnimation() */
      var baseOffset = branchPhases[br.id] + (speed * 0.001);
      var rDot = br.current > 6 ? 4.4 : 3.6;
      for (var p = 0; p < br.count; p++) {
        var pos = pointOnPolyline(br.points, baseOffset + (p / br.count));
        initialParticleSvg.push(
          '<circle class="flow-dot" data-branch="' + br.id + '" data-idx="' + p + '"'
          + ' cx="' + pos[0].toFixed(1) + '" cy="' + pos[1].toFixed(1) + '"'
          + ' r="' + rDot + '" fill="' + (m.overload ? "#dc2626" : br.color) + '"'
          + ' opacity="' + (m.switchClosed && br.current > 0 ? "0.92" : "0") + '"/>'
        );
      }
    }

    /* Kawat statis sesuai mode */
    var wiresSvg = "";
    if (m.mode === "seri") {
      wiresSvg = ''
        + '<polyline data-wire="1" points="96,158 96,92 164,92" fill="none" stroke="' + wireColor + '" stroke-width="3.6" stroke-linecap="round"/>'
        + '<line data-wire="1" x1="208" y1="92" x2="272" y2="92" stroke="' + wireColor + '" stroke-width="3.6"/>'
        + '<line data-wire="1" x1="348" y1="92" x2="404" y2="92" stroke="' + wireColor + '" stroke-width="3.6"/>'
        + '<polyline data-wire="1" points="480,92 544,92 544,153" fill="none" stroke="' + wireColor + '" stroke-width="3.6" stroke-linecap="round"/>'
        + '<polyline data-wire="1" points="544,227 544,286 206,286" fill="none" stroke="' + wireColor + '" stroke-width="3.6" stroke-linecap="round"/>'
        + '<polyline data-wire="1" points="136,286 96,286 96,220" fill="none" stroke="' + wireColor + '" stroke-width="3.6" stroke-linecap="round"/>';
    } else if (m.mode === "paralel") {
      wiresSvg = ''
        + '<polyline data-wire="1" points="96,158 96,92 164,92" fill="none" stroke="' + wireColor + '" stroke-width="3.6" stroke-linecap="round"/>'
        + '<line data-wire="1" x1="208" y1="92" x2="530" y2="92" stroke="' + wireColor + '" stroke-width="3.6"/>'
        + '<line data-wire="1" x1="266" y1="92" x2="266" y2="152" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="266" y1="226" x2="266" y2="286" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="398" y1="92" x2="398" y2="152" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="398" y1="226" x2="398" y2="286" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="530" y1="92" x2="530" y2="152" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="530" y1="226" x2="530" y2="286" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="530" y1="286" x2="206" y2="286" stroke="' + wireColor + '" stroke-width="3.6"/>'
        + '<polyline data-wire="1" points="136,286 96,286 96,220" fill="none" stroke="' + wireColor + '" stroke-width="3.6" stroke-linecap="round"/>'
        + '<circle cx="266" cy="92" r="4.5" fill="#0f766e"/><circle cx="398" cy="92" r="4.5" fill="#0f766e"/><circle cx="530" cy="92" r="4.5" fill="#0f766e"/>'
        + '<circle cx="266" cy="286" r="4.5" fill="#0f766e"/><circle cx="398" cy="286" r="4.5" fill="#0f766e"/><circle cx="530" cy="286" r="4.5" fill="#0f766e"/>';
    } else {
      wiresSvg = ''
        + '<rect x="378" y="64" width="234" height="240" rx="12" fill="#ecfeff" stroke="#0f766e" stroke-width="1.8" stroke-dasharray="6,5"/>'
        + '<text x="495" y="320" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0f766e">Blok Paralel: Rp = ' + fmt(m.rParallel, 2) + ' &Omega;</text>'
        + '<polyline data-wire="1" points="96,158 96,92 164,92" fill="none" stroke="' + wireColor + '" stroke-width="3.6" stroke-linecap="round"/>'
        + '<line data-wire="1" x1="208" y1="92" x2="252" y2="92" stroke="' + wireColor + '" stroke-width="3.6"/>'
        + '<line data-wire="1" x1="328" y1="92" x2="536" y2="92" stroke="' + wireColor + '" stroke-width="3.6"/>'
        + '<line data-wire="1" x1="416" y1="92" x2="416" y2="152" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="416" y1="226" x2="416" y2="286" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="536" y1="92" x2="536" y2="152" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="536" y1="226" x2="536" y2="286" stroke="' + wireColor + '" stroke-width="3.2"/>'
        + '<line data-wire="1" x1="536" y1="286" x2="206" y2="286" stroke="' + wireColor + '" stroke-width="3.6"/>'
        + '<polyline data-wire="1" points="136,286 96,286 96,220" fill="none" stroke="' + wireColor + '" stroke-width="3.6" stroke-linecap="round"/>'
        + '<circle cx="416" cy="92" r="4.5" fill="#0f766e"/><circle cx="536" cy="92" r="4.5" fill="#0f766e"/>'
        + '<circle cx="416" cy="286" r="4.5" fill="#0f766e"/><circle cx="536" cy="286" r="4.5" fill="#0f766e"/>';
    }

    /* Resistor sesuai mode */
    var resistorsSvg = "";
    if (m.mode === "seri") {
      resistorsSvg = buildResistorGroup("r1", 310, 92, false, "R1", 310, 44, m.r1, m.p1, m.v1, state.probeTarget === "r1", m.switchClosed)
        + buildResistorGroup("r2", 442, 92, false, "R2", 442, 44, m.r2, m.p2, m.v2, state.probeTarget === "r2", m.switchClosed)
        + buildResistorGroup("r3", 544, 190, true, "R3", 594, 190, m.r3, m.p3, m.v3, state.probeTarget === "r3", m.switchClosed);
    } else if (m.mode === "paralel") {
      resistorsSvg = buildResistorGroup("r1", 266, 189, true, "R1", 304, 189, m.r1, m.p1, m.i1, state.probeTarget === "r1", m.switchClosed)
        + buildResistorGroup("r2", 398, 189, true, "R2", 436, 189, m.r2, m.p2, m.i2, state.probeTarget === "r2", m.switchClosed)
        + buildResistorGroup("r3", 530, 189, true, "R3", 568, 189, m.r3, m.p3, m.i3, state.probeTarget === "r3", m.switchClosed);
    } else {
      resistorsSvg = buildResistorGroup("r1", 290, 92, false, "R1", 290, 44, m.r1, m.p1, m.v1, state.probeTarget === "r1", m.switchClosed)
        + buildResistorGroup("r2", 416, 189, true, "R2", 452, 189, m.r2, m.p2, m.i2, state.probeTarget === "r2", m.switchClosed)
        + buildResistorGroup("r3", 536, 189, true, "R3", 572, 189, m.r3, m.p3, m.i3, state.probeTarget === "r3", m.switchClosed);
    }

    var bladeX = m.switchClosed ? 206 : 194;
    var bladeY = m.switchClosed ? 286 : 254;
    var swColor = m.switchClosed ? "#15803d" : "#b91c1c";
    var vSelected = state.probeTarget === "v";

    var svgHtml = ''
      + '<svg id="circuit-svg" viewBox="0 0 640 360" role="img" aria-label="Diagram interaktif rangkaian listrik ' + esc(getModeLabel(m.mode)) + '">'
      + '  <rect x="0" y="0" width="640" height="360" fill="#ffffff"/>'
      + '  <g opacity="0.28">'
      + '    <line x1="0" y1="90" x2="640" y2="90" stroke="#e2e8f0" stroke-width="1"/>'
      + '    <line x1="0" y1="180" x2="640" y2="180" stroke="#e2e8f0" stroke-width="1"/>'
      + '    <line x1="0" y1="270" x2="640" y2="270" stroke="#e2e8f0" stroke-width="1"/>'
      + '    <line x1="160" y1="0" x2="160" y2="360" stroke="#e2e8f0" stroke-width="1"/>'
      + '    <line x1="320" y1="0" x2="320" y2="360" stroke="#e2e8f0" stroke-width="1"/>'
      + '    <line x1="480" y1="0" x2="480" y2="360" stroke="#e2e8f0" stroke-width="1"/>'
      + '  </g>'
      + wiresSvg
      + '  <g id="particle-layer">' + initialParticleSvg.join("") + '</g>'
      + '  <g class="circuit-hotspot' + (vSelected ? " is-selected" : "") + '" data-probe-target="v" data-focus-key="svg-v" role="button" tabindex="0" aria-label="Pilih dan ukur Sumber Tegangan">'
      + '    <rect x="16" y="142" width="104" height="94" rx="8" fill="' + (vSelected ? "#fef3c7" : "transparent") + '" stroke="' + (vSelected ? "#d97706" : "transparent") + '" stroke-width="2.4"/>'
      + '    <line x1="74" y1="158" x2="118" y2="158" stroke="#0f172a" stroke-width="3.6"/>'
      + '    <line x1="84" y1="176" x2="108" y2="176" stroke="#0f172a" stroke-width="6"/>'
      + '    <line x1="74" y1="198" x2="118" y2="198" stroke="#0f172a" stroke-width="3.6"/>'
      + '    <line x1="84" y1="220" x2="108" y2="220" stroke="#0f172a" stroke-width="6"/>'
      + '    <text x="66" y="160" text-anchor="end" font-size="14" font-weight="800" fill="#b91c1c">+</text>'
      + '    <text x="66" y="224" text-anchor="end" font-size="16" font-weight="800" fill="#0369a1">-</text>'
      + '    <text data-svg-vlabel="1" x="45" y="194" text-anchor="middle" font-size="13.5" font-weight="800" fill="#0f172a">' + fmt(m.vSource, 0) + ' V</text>'
      + '  </g>'
      + '  <g aria-label="Amperemeter utama">'
      + '    <circle cx="186" cy="92" r="22" fill="#e0f2fe" stroke="' + (m.overload ? "#b91c1c" : "#0369a1") + '" stroke-width="3"/>'
      + '    <text x="186" y="90" text-anchor="middle" font-size="12.5" font-weight="800" fill="#0369a1">A</text>'
      + '    <text data-svg-amp="1" x="186" y="104" text-anchor="middle" font-size="10.2" font-weight="800" fill="#0f172a">' + fmt(m.iTotal, 1) + ' A</text>'
      + '  </g>'
      + resistorsSvg
      + '  <g class="circuit-hotspot" data-sim-action="toggle-switch" data-focus-key="svg-switch" role="button" tabindex="0" aria-label="Ketuk untuk membuka atau menutup saklar utama">'
      + '    <rect x="118" y="242" width="106" height="86" fill="transparent"/>'
      + '    <circle cx="136" cy="286" r="6" fill="' + swColor + '"/>'
      + '    <circle cx="206" cy="286" r="6" fill="' + swColor + '"/>'
      + '    <line data-switch-blade="1" x1="136" y1="286" x2="' + bladeX + '" y2="' + bladeY + '" stroke="' + swColor + '" stroke-width="4.5" stroke-linecap="round"/>'
      + '    <text data-switch-text="1" x="171" y="314" text-anchor="middle" font-size="12" font-weight="800" fill="' + swColor + '">' + (m.switchClosed ? "Saklar Tertutup" : "Saklar Terbuka") + '</text>'
      + '  </g>'
      + '  <g id="svg-overload-badge"' + (m.overload ? "" : ' style="display:none;"') + '>'
      + '    <rect x="240" y="324" width="184" height="24" rx="12" fill="#fee2e2" stroke="#b91c1c" stroke-width="1.8"/>'
      + '    <text x="332" y="340" text-anchor="middle" font-size="11.5" font-weight="800" fill="#b91c1c">Peringatan: Arus Tinggi!</text>'
      + '  </g>'
      + '</svg>';

    /* Pasang SVG plus Probe Voltmeter HTML (draggable + ketuk-pilih) */
    host.style.position = "relative";
    var reading = getComponentReading(m, state.probeTarget);
    var probeHtml = ''
      + '<button type="button" id="voltmeter-probe-chip" class="sim-tb-pill sim-draggable' + (state.probeArmed ? " is-selected" : "") + '"'
      + ' data-draggable="true" data-focus-key="probe-chip" aria-pressed="' + (state.probeArmed ? "true" : "false") + '"'
      + ' style="position:absolute;top:8px;left:8px;z-index:4;padding:0.28em 0.68em;font-size:0.78em;background:' + (state.probeArmed ? "#fef3c7" : "#e0f2fe") + ';border-color:' + (state.probeArmed ? "#d97706" : "#0369a1") + ';color:#0f172a;box-shadow:0 2px 6px rgba(15,23,42,0.16);">'
      + 'Probe V (' + esc(reading.label) + '): ' + fmt(reading.v, 2) + ' V &bull; ' + fmt(reading.i, 2) + ' A'
      + '</button>';

    host.innerHTML = svgHtml + probeHtml;
    bindProbeDrag();
  }

  function updateSvgDynamicValues(m) {
    var svg = document.getElementById("circuit-svg");
    if (!svg) {
      buildCircuitDiagram(m);
      return;
    }

    var wireColor = m.overload ? "#b91c1c" : (m.switchClosed ? "#0f172a" : "#64748b");
    var wires = svg.querySelectorAll("[data-wire]");
    for (var i = 0; i < wires.length; i++) {
      wires[i].setAttribute("stroke", wireColor);
    }

    var vLabel = svg.querySelector("[data-svg-vlabel]");
    if (vLabel) vLabel.textContent = fmt(m.vSource, 0) + " V";

    var ampText = svg.querySelector("[data-svg-amp]");
    if (ampText) ampText.textContent = fmt(m.iTotal, 1) + " A";

    var blade = svg.querySelector("[data-switch-blade]");
    var swText = svg.querySelector("[data-switch-text]");
    var swColor = m.switchClosed ? "#15803d" : "#b91c1c";
    if (blade) {
      blade.setAttribute("x2", m.switchClosed ? "206" : "194");
      blade.setAttribute("y2", m.switchClosed ? "286" : "254");
      blade.setAttribute("stroke", swColor);
    }
    if (swText) {
      swText.textContent = m.switchClosed ? "Saklar Tertutup" : "Saklar Terbuka";
      swText.setAttribute("fill", swColor);
    }

    var ovBadge = document.getElementById("svg-overload-badge");
    if (ovBadge) {
      ovBadge.style.display = m.overload ? "" : "none";
    }

    /* Update teks resistor & kecerahan lampu */
    var specs = [
      { key: "r1", label: "R1", ohm: m.r1, p: m.p1, sub: (m.mode === "paralel") ? (fmt(m.i1, 2) + " A") : (fmt(m.v1, 2) + " V") },
      { key: "r2", label: "R2", ohm: m.r2, p: m.p2, sub: (m.mode === "seri") ? (fmt(m.v2, 2) + " V") : (fmt(m.i2, 2) + " A") },
      { key: "r3", label: "R3", ohm: m.r3, p: m.p3, sub: (m.mode === "seri") ? (fmt(m.v3, 2) + " V") : (fmt(m.i3, 2) + " A") }
    ];
    for (var j = 0; j < specs.length; j++) {
      var sp = specs[j];
      var valEl = svg.querySelector('[data-res-val="' + sp.key + '"]');
      var subEl = svg.querySelector('[data-res-sub="' + sp.key + '"]');
      if (valEl) valEl.textContent = sp.label + " = " + sp.ohm + " \u03A9";
      if (subEl) subEl.textContent = sp.sub;

      var ratio = m.switchClosed ? clamp(sp.p / 18, 0, 1) : 0;
      var halo = svg.querySelector('[data-lamp-halo="' + sp.key + '"]');
      var bulb = svg.querySelector('[data-lamp-bulb="' + sp.key + '"]');
      if (halo) {
        halo.setAttribute("r", (18 + ratio * 10).toFixed(1));
        halo.setAttribute("opacity", m.switchClosed ? (0.15 + ratio * 0.65).toFixed(2) : "0");
      }
      if (bulb) {
        var fill = m.switchClosed
          ? (ratio > 0.6 ? "#fde047" : (ratio > 0.25 ? "#fef08a" : "#fef9c3"))
          : "#e2e8f0";
        bulb.setAttribute("fill", fill);
      }

      var hotspot = svg.querySelector('[data-probe-target="' + sp.key + '"]');
      var box = svg.querySelector('[data-res-box="' + sp.key + '"]');
      var sel = state.probeTarget === sp.key;
      setClassFlag(hotspot, "is-selected", sel);
      if (box) {
        box.setAttribute("fill", sel ? "#fde68a" : "#fef3c7");
        box.setAttribute("stroke", sel ? "#d97706" : "#b45309");
        box.setAttribute("stroke-width", sel ? "3.4" : "2.6");
      }
    }

    var vHot = svg.querySelector('[data-probe-target="v"]');
    if (vHot) {
      setClassFlag(vHot, "is-selected", state.probeTarget === "v");
      var vRect = vHot.querySelector("rect");
      if (vRect) {
        vRect.setAttribute("fill", state.probeTarget === "v" ? "#fef3c7" : "transparent");
        vRect.setAttribute("stroke", state.probeTarget === "v" ? "#d97706" : "transparent");
      }
    }

    /* Update data cabang untuk animasi */
    activeBranches = buildBranchDefs(m);
    var dots = svg.querySelectorAll(".flow-dot");
    for (var d = 0; d < dots.length; d++) {
      var dot = dots[d];
      var bid = dot.getAttribute("data-branch");
      var br = findBranch(bid);
      if (br) {
        dot.setAttribute("opacity", m.switchClosed && br.current > 0 ? "0.92" : "0");
        dot.setAttribute("fill", m.overload ? "#dc2626" : br.color);
        dot.setAttribute("r", br.current > 6 ? "4.4" : "3.6");
      }
    }

    /* Update label probe badge */
    var probeChip = document.getElementById("voltmeter-probe-chip");
    if (probeChip) {
      var rd = getComponentReading(m, state.probeTarget);
      probeChip.textContent = "Probe V (" + rd.label + "): " + fmt(rd.v, 2) + " V \u2022 " + fmt(rd.i, 2) + " A";
      probeChip.setAttribute("aria-pressed", state.probeArmed ? "true" : "false");
      probeChip.style.background = state.probeArmed ? "#fef3c7" : "#e0f2fe";
      probeChip.style.borderColor = state.probeArmed ? "#d97706" : "#0369a1";
      setClassFlag(probeChip, "is-selected", state.probeArmed);
    }

    if (reducedMotion) {
      renderParticlesAtCurrentPhases();
    }
  }

  function findBranch(id) {
    for (var i = 0; i < activeBranches.length; i++) {
      if (activeBranches[i].id === id) return activeBranches[i];
    }
    return null;
  }

  function renderParticlesAtCurrentPhases() {
    var svg = document.getElementById("circuit-svg");
    if (!svg) return;
    var dots = svg.querySelectorAll(".flow-dot");
    for (var i = 0; i < dots.length; i++) {
      var dot = dots[i];
      var bid = dot.getAttribute("data-branch");
      var idx = Number(dot.getAttribute("data-idx")) || 0;
      var br = findBranch(bid);
      if (!br) continue;
      var phase = branchPhases[bid] || 0;
      var pos = pointOnPolyline(br.points, phase + (idx / br.count));
      dot.setAttribute("cx", pos[0].toFixed(1));
      dot.setAttribute("cy", pos[1].toFixed(1));
    }
  }

  function stepAnimation(ts) {
    rafId = null;
    var screen = document.getElementById("screen-simulasi") || document.querySelector('[data-screen="simulasi"]');
    if (!screen || screen.hidden || screen.offsetParent === null || reducedMotion) {
      return;
    }

    if (!lastFrameTs) lastFrameTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - lastFrameTs) / 1000));
    lastFrameTs = ts;

    if (state.switchClosed) {
      for (var i = 0; i < activeBranches.length; i++) {
        var br = activeBranches[i];
        var speed = getParticleSpeed(br.current);
        if (speed > 0) {
          var prev = branchPhases[br.id] || 0;
          branchPhases[br.id] = (prev + speed * dt * 0.45) % 1;
        }
      }
      renderParticlesAtCurrentPhases();
    }

    rafId = window.requestAnimationFrame(stepAnimation);
  }

  function startAnimationLoop() {
    if (rafId != null || reducedMotion) return;
    var screen = document.getElementById("screen-simulasi") || document.querySelector('[data-screen="simulasi"]');
    if (!screen || screen.hidden) return;
    lastFrameTs = 0;
    if (window.requestAnimationFrame) {
      rafId = window.requestAnimationFrame(stepAnimation);
    }
  }

  function stopAnimationLoop() {
    if (rafId != null && window.cancelAnimationFrame) {
      window.cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  /* Drag universal Probe Voltmeter + alternatif ketuk-pilih */
  function bindProbeDrag() {
    var probe = document.getElementById("voltmeter-probe-chip");
    if (!probe || !window.LabUtils || typeof window.LabUtils.attachUniversalDrag !== "function") return;

    window.LabUtils.attachUniversalDrag(probe, {
      onDrop: function (el, x, y, moved) {
        if (!moved) {
          /* Mode ketuk-pilih: aktifkan probe lalu ketuk komponen SVG */
          state.probeArmed = !state.probeArmed;
          playSfx("click");
          updateSvgDynamicValues(computeMetrics(state));
          updateFeedback(computeMetrics(state));
          return;
        }
        /* Cari target komponen SVG di bawah posisi lepas */
        var targets = document.querySelectorAll("#circuit-svg [data-probe-target]");
        var matched = null;
        for (var i = 0; i < targets.length; i++) {
          var r = targets[i].getBoundingClientRect();
          if (x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 12 && y <= r.bottom + 12) {
            matched = targets[i].getAttribute("data-probe-target");
            break;
          }
        }
        state.probeArmed = false;
        if (matched) {
          state.probeTarget = matched;
          playSfx("click");
          trackInteraction();
          refreshDynamicAll();
          showToast("Probe Voltmeter dipasang pada " + getComponentReading(computeMetrics(state), matched).label + ".", "success");
        }
      }
    });
  }

  /* ----------------------------------------------------------------------
     6. RENDER PANEL KANAN (#sim-controls-slot) — BEBAS SCROLL & TAB RINGKAS
     ---------------------------------------------------------------------- */
  function buildIvChartSvg(m) {
    var w = 320;
    var h = 166;
    var padL = 42, padR = 14, padT = 16, padB = 30;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    var maxV = 24;
    var maxI = Math.max(4, Math.ceil((maxV / m.rTotal) * 1.15));

    var xEnd = padL + plotW;
    var yEnd = m.switchClosed ? (padT + plotH - ((maxV / m.rTotal) / maxI) * plotH) : (padT + plotH);
    var curX = padL + (m.vSource / maxV) * plotW;
    var curY = padT + plotH - (m.iTotal / maxI) * plotH;

    return ''
      + '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:100%;display:block;" role="img" aria-label="Grafik hubungan arus terhadap tegangan">'
      + '  <line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (padT + plotH) + '" stroke="#475569" stroke-width="2"/>'
      + '  <line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (padL + plotW) + '" y2="' + (padT + plotH) + '" stroke="#475569" stroke-width="2"/>'
      + '  <line x1="' + padL + '" y1="' + (padT + plotH / 2) + '" x2="' + (padL + plotW) + '" y2="' + (padT + plotH / 2) + '" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4,3"/>'
      + '  <line x1="' + (padL + plotW / 2) + '" y1="' + padT + '" x2="' + (padL + plotW / 2) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4,3"/>'
      + '  <line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + xEnd + '" y2="' + yEnd.toFixed(1) + '" stroke="#0369a1" stroke-width="3" stroke-linecap="round"/>'
      + '  <line x1="' + curX.toFixed(1) + '" y1="' + (padT + plotH) + '" x2="' + curX.toFixed(1) + '" y2="' + curY.toFixed(1) + '" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4,3"/>'
      + '  <line x1="' + padL + '" y1="' + curY.toFixed(1) + '" x2="' + curX.toFixed(1) + '" y2="' + curY.toFixed(1) + '" stroke="#d97706" stroke-width="1.6" stroke-dasharray="4,3"/>'
      + '  <circle cx="' + curX.toFixed(1) + '" cy="' + curY.toFixed(1) + '" r="6" fill="#d97706" stroke="#ffffff" stroke-width="2"/>'
      + '  <text x="' + (padL - 6) + '" y="' + (padT + 5) + '" text-anchor="end" font-size="10.5" font-weight="700" fill="#475569">' + maxI + ' A</text>'
      + '  <text x="' + (padL - 6) + '" y="' + (padT + plotH + 4) + '" text-anchor="end" font-size="10.5" font-weight="700" fill="#475569">0</text>'
      + '  <text x="' + (padL + plotW / 2) + '" y="' + (h - 6) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">Tegangan V (0 - 24 V)</text>'
      + '  <text x="' + (padL + plotW) + '" y="' + (padT + plotH + 14) + '" text-anchor="end" font-size="10.5" font-weight="700" fill="#475569">24 V</text>'
      + '  <text x="' + (padL + 6) + '" y="' + (padT + 10) + '" font-size="10.5" font-weight="800" fill="#0369a1">Gradien = 1 / Rt (' + fmt(1 / m.rTotal, 2) + ' S)</text>'
      + '</svg>';
  }

  function buildControlGroupHtml(key, label, value, unit) {
    return ''
      + '<div class="control-group">'
      + '  <div class="control-head">'
      + '    <span class="control-label">' + esc(label) + '</span>'
      + '    <span class="control-val" data-ctrl-val="' + key + '">' + value + ' ' + unit + '</span>'
      + '  </div>'
      + '  <div class="slider-stepper">'
      + '    <button type="button" class="stepper-btn" data-step-var="' + key + '" data-step-delta="-1" data-focus-key="dec-' + key + '" aria-label="Kurangi ' + esc(label) + '">&minus;</button>'
      + '    <input type="range" min="1" max="24" step="1" value="' + value + '" data-slider-var="' + key + '" data-focus-key="slider-' + key + '" aria-label="' + esc(label) + '">'
      + '    <button type="button" class="stepper-btn" data-step-var="' + key + '" data-step-delta="1" data-focus-key="inc-' + key + '" aria-label="Tambah ' + esc(label) + '">+</button>'
      + '  </div>'
      + '</div>';
  }

  function buildDetailTableHtml(m) {
    function barWidth(p) {
      if (!m.switchClosed || m.pTotal <= 0) return "0%";
      return clamp((p / m.pTotal) * 100, 2, 100).toFixed(0) + "%";
    }
    return ''
      + '<table class="variable-table" style="font-size:0.8em;margin-bottom:0.45em;">'
      + '  <thead><tr><th>Komp.</th><th>R (&Omega;)</th><th>V (V)</th><th>I (A)</th><th>P (W)</th></tr></thead>'
      + '  <tbody>'
      + '    <tr><td><strong>R1</strong></td><td>' + fmt(m.r1, 0) + '</td><td>' + fmt(m.v1, 2) + '</td><td>' + fmt(m.i1, 2) + '</td><td>' + fmt(m.p1, 2) + '</td></tr>'
      + '    <tr><td><strong>R2</strong></td><td>' + fmt(m.r2, 0) + '</td><td>' + fmt(m.v2, 2) + '</td><td>' + fmt(m.i2, 2) + '</td><td>' + fmt(m.p2, 2) + '</td></tr>'
      + '    <tr><td><strong>R3</strong></td><td>' + fmt(m.r3, 0) + '</td><td>' + fmt(m.v3, 2) + '</td><td>' + fmt(m.i3, 2) + '</td><td>' + fmt(m.p3, 2) + '</td></tr>'
      + '    <tr style="background:#e0f2fe;"><td><strong>Total</strong></td><td><strong>' + fmt(m.rTotal, 2) + '</strong></td><td><strong>' + fmt(m.vSource, 2) + '</strong></td><td><strong>' + fmt(m.iTotal, 2) + '</strong></td><td><strong>' + fmt(m.pTotal, 2) + '</strong></td></tr>'
      + '  </tbody>'
      + '</table>'
      + '<div class="card" style="padding:0.42em 0.6em;box-shadow:none;background:#f8fafc;">'
      + '  <div style="font-size:0.76em;font-weight:700;color:#334155;margin-bottom:0.28em;">Distribusi Daya Beban</div>'
      + '  <div style="display:grid;grid-template-columns:28px minmax(0,1fr) 44px;grid-gap:6px;gap:6px;align-items:center;font-size:0.74em;margin-bottom:0.18em;"><strong>R1</strong><div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden;"><div style="height:100%;background:#0369a1;width:' + barWidth(m.p1) + ';"></div></div><span>' + fmt(m.p1, 1) + ' W</span></div>'
      + '  <div style="display:grid;grid-template-columns:28px minmax(0,1fr) 44px;grid-gap:6px;gap:6px;align-items:center;font-size:0.74em;margin-bottom:0.18em;"><strong>R2</strong><div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden;"><div style="height:100%;background:#0f766e;width:' + barWidth(m.p2) + ';"></div></div><span>' + fmt(m.p2, 1) + ' W</span></div>'
      + '  <div style="display:grid;grid-template-columns:28px minmax(0,1fr) 44px;grid-gap:6px;gap:6px;align-items:center;font-size:0.74em;"><strong>R3</strong><div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden;"><div style="height:100%;background:#b45309;width:' + barWidth(m.p3) + ';"></div></div><span>' + fmt(m.p3, 1) + ' W</span></div>'
      + '</div>';
  }

  function buildFeedbackText(m) {
    var explored = getExploredCount();
    if (!m.switchClosed) {
      return {
        cls: "is-warning",
        text: "Saklar terbuka sehingga arus listrik 0,00 A. Tutup saklar untuk mengalirkan arus! (Mode dicoba: " + explored + "/3)"
      };
    }
    if (m.overload) {
      return {
        cls: "is-danger",
        text: "Perhatian! Arus mencapai " + fmt(m.iTotal, 2) + " A (tinggi). Naikkan nilai resistor atau turunkan V untuk menjaga keamanan!"
      };
    }
    if (state.probeArmed) {
      return {
        cls: "is-warning",
        text: "Probe siap dipasang! Ketuk sumber V, R1, R2, atau R3 pada diagram untuk membaca tegangan dan arusnya."
      };
    }
    var rd = getComponentReading(m, state.probeTarget);
    return {
      cls: explored >= 3 ? "is-success" : "",
      text: "Mode " + getModeLabel(m.mode) + " (" + explored + "/3) \u2022 " + rd.label + ": " + fmt(rd.v, 2) + " V, " + fmt(rd.i, 2) + " A, " + fmt(rd.p, 2) + " W. Tercatat: " + state.recordedCount + " data."
    };
  }

  function updateFeedback(m) {
    var fb = document.getElementById("sim-feedback");
    if (!fb) return;
    var info = buildFeedbackText(m);
    fb.className = "sim-feedback" + (info.cls ? " " + info.cls : "");
    fb.textContent = info.text;
  }

  function renderRightPanel(restoreFocusKey) {
    var slot = document.getElementById("sim-controls-slot");
    if (!slot) return;

    var m = computeMetrics(state);
    var bodyHtml = "";

    if (state.panelTab === "chart") {
      bodyHtml = ''
        + '<div class="sim-chart-box" id="sim-chart-box" style="flex:1 1 auto;min-height:9.5em;">' + buildIvChartSvg(m) + '</div>'
        + '<div class="formula-box" style="font-size:0.86em;padding:0.4em 0.6em;margin:0.35em 0;">'
        + 'I = V / R<sub>t</sub> = ' + fmt(m.vSource, 1) + ' / ' + fmt(m.rTotal, 2) + ' = <strong>' + fmt(m.iTotal, 2) + ' A</strong>'
        + '</div>';
    } else if (state.panelTab === "detail") {
      bodyHtml = '<div id="sim-detail-box" style="flex:1 1 auto;min-height:0;overflow:hidden;">' + buildDetailTableHtml(m) + '</div>';
    } else {
      bodyHtml = ''
        + '<div id="sim-sliders-box" style="flex:1 1 auto;min-height:0;">'
        + buildControlGroupHtml("vSource", "Sumber Tegangan (V)", m.vSource, "V")
        + buildControlGroupHtml("r1", "Resistor R1", m.r1, "\u03A9")
        + buildControlGroupHtml("r2", "Resistor R2", m.r2, "\u03A9")
        + buildControlGroupHtml("r3", "Resistor R3", m.r3, "\u03A9")
        + '</div>';
    }

    var fbInfo = buildFeedbackText(m);
    slot.innerHTML = ''
      + '<div class="sim-chart-tabs" role="tablist" aria-label="Tampilan Panel Kontrol">'
      + '  <button type="button" class="mini-pill' + (state.panelTab === "controls" ? " is-active" : "") + '" role="tab" data-panel-tab="controls" data-focus-key="panel-tab-controls" aria-pressed="' + (state.panelTab === "controls" ? "true" : "false") + '">Variabel</button>'
      + '  <button type="button" class="mini-pill' + (state.panelTab === "chart" ? " is-active" : "") + '" role="tab" data-panel-tab="chart" data-focus-key="panel-tab-chart" aria-pressed="' + (state.panelTab === "chart" ? "true" : "false") + '">Grafik I&ndash;V</button>'
      + '  <button type="button" class="mini-pill' + (state.panelTab === "detail" ? " is-active" : "") + '" role="tab" data-panel-tab="detail" data-focus-key="panel-tab-detail" aria-pressed="' + (state.panelTab === "detail" ? "true" : "false") + '">Rincian R</button>'
      + '</div>'
      + bodyHtml
      + '<div id="sim-feedback" class="sim-feedback' + (fbInfo.cls ? " " + fbInfo.cls : "") + '" aria-live="polite">' + esc(fbInfo.text) + '</div>'
      + '<div class="sim-action-row">'
      + '  <button type="button" class="btn btn-primary" data-sim-action="record-lkpd" data-focus-key="btn-record-lkpd">Catat ke LKPD</button>'
      + '  <button type="button" class="btn btn-outline-danger" data-sim-action="reset-sim" data-focus-key="btn-reset-sim">Reset</button>'
      + '</div>';

    if (restoreFocusKey) {
      restoreFocus(restoreFocusKey);
    }
  }

  function refreshDynamicAll() {
    var m = computeMetrics(state);
    syncToolbar();
    renderMeterStrip(m);
    updateSvgDynamicValues(m);
    updateFeedback(m);

    var keys = ["vSource", "r1", "r2", "r3"];
    var units = { vSource: "V", r1: "\u03A9", r2: "\u03A9", r3: "\u03A9" };
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var valEl = document.querySelector('[data-ctrl-val="' + k + '"]');
      var sliderEl = document.querySelector('[data-slider-var="' + k + '"]');
      if (valEl) valEl.textContent = m[k] + " " + units[k];
      if (sliderEl && Number(sliderEl.value) !== m[k]) sliderEl.value = String(m[k]);
    }

    if (state.panelTab === "chart") {
      var chartBox = document.getElementById("sim-chart-box");
      if (chartBox) chartBox.innerHTML = buildIvChartSvg(m);
    } else if (state.panelTab === "detail") {
      var detailBox = document.getElementById("sim-detail-box");
      if (detailBox) detailBox.innerHTML = buildDetailTableHtml(m);
    }
  }

  function renderAll(restoreFocusKey) {
    var m = computeMetrics(state);
    syncToolbar();
    renderMeterStrip(m);
    buildCircuitDiagram(m);
    renderRightPanel(restoreFocusKey || lastFocusKey);
    startAnimationLoop();
  }

  function restoreFocus(focusKey) {
    if (!focusKey) return;
    var el = document.querySelector('#screen-simulasi [data-focus-key="' + focusKey + '"]');
    if (!el) el = document.querySelector('[data-focus-key="' + focusKey + '"]');
    if (el && typeof el.focus === "function" && !el.hidden && !el.disabled) {
      try { el.focus(); } catch (err) {}
    }
  }

  /* ----------------------------------------------------------------------
     7. AKSI INTERAKTIF: MODE, SAKLAR, SLIDER, CATAT LKPD & RESET INLINE
     ---------------------------------------------------------------------- */
  function setMode(mode) {
    if (mode !== "seri" && mode !== "paralel" && mode !== "campuran") return;
    if (state.mode === mode) return;
    state.mode = mode;
    playSfx("click");
    trackInteraction();
    renderAll(lastFocusKey);
  }

  function toggleSwitch() {
    state.switchClosed = !state.switchClosed;
    playSfx("click");
    trackInteraction();
    refreshDynamicAll();
  }

  function setVariable(key, nextValue) {
    if (key !== "vSource" && key !== "r1" && key !== "r2" && key !== "r3") return;
    var clamped = clamp(Math.round(Number(nextValue) || 1), 1, 24);
    if (state[key] === clamped) return;
    state[key] = clamped;
    trackInteraction();
    refreshDynamicAll();
  }

  function recordCurrentObservation() {
    var m = computeMetrics(state);
    var rec = {
      id: "obs_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000),
      mode: m.mode,
      modeLabel: getModeLabel(m.mode),
      switchClosed: m.switchClosed,
      vSource: round2(m.vSource),
      r1: round2(m.r1),
      r2: round2(m.r2),
      r3: round2(m.r3),
      rTotal: round2(m.rTotal),
      iTotal: round2(m.iTotal),
      pTotal: round2(m.pTotal),
      v1: round2(m.v1), v2: round2(m.v2), v3: round2(m.v3),
      i1: round2(m.i1), i2: round2(m.i2), i3: round2(m.i3),
      p1: round2(m.p1), p2: round2(m.p2), p3: round2(m.p3),
      note: m.switchClosed ? (m.overload ? "Arus tinggi" : "Normal") : "Saklar terbuka"
    };

    var savedToLkpd = false;
    if (window.LabLkpd && typeof window.LabLkpd.addObservation === "function") {
      try {
        window.LabLkpd.addObservation(rec);
        savedToLkpd = true;
      } catch (err) {
        savedToLkpd = false;
      }
    }

    if (!savedToLkpd && window.LabUtils) {
      var list = window.LabUtils.safeLoad(OBS_FALLBACK_KEY, []);
      if (!Array.isArray(list)) list = [];
      list.push(rec);
      window.LabUtils.safeSave(OBS_FALLBACK_KEY, list);
    }

    state.recordedCount++;
    saveState();
    playSfx("correct");
    updateFeedback(m);
    showToast("Data " + rec.modeLabel + " (" + fmt(rec.iTotal, 2) + " A) dicatat ke LKPD!", "success");
    return rec;
  }

  function performReset() {
    var prevObsCount = state.recordedCount;
    state = cloneDefaults();
    state.recordedCount = prevObsCount;
    branchPhases = {};
    saveState();
    playSfx("click");
    renderAll("mode-seri");
    showToast("Simulasi dikembalikan ke pengaturan awal.", "");
  }

  function confirmReset() {
    if (window.LabUtils && typeof window.LabUtils.showConfirmModal === "function") {
      window.LabUtils.showConfirmModal({
        title: "Reset Eksperimen?",
        message: "Nilai tegangan, resistor R1-R3, saklar, dan mode akan dikembalikan ke awal. Data yang sudah dicatat di LKPD tetap aman.",
        confirmLabel: "Ya, Reset Simulasi",
        cancelLabel: "Batal",
        confirmClass: "btn-danger",
        onConfirm: performReset
      });
    } else {
      performReset();
    }
  }

  /* ----------------------------------------------------------------------
     8. EVENT DELEGATION (Mouse, Sentuh IFP & Keyboard Enter/Space)
     ---------------------------------------------------------------------- */
  function handleTargetActivate(el) {
    var fKey = el.getAttribute("data-focus-key");
    if (fKey) lastFocusKey = fKey;

    var mode = el.getAttribute("data-sim-mode");
    if (mode) {
      setMode(mode);
      return true;
    }

    var pTab = el.getAttribute("data-panel-tab");
    if (pTab) {
      if (state.panelTab !== pTab) {
        state.panelTab = pTab;
        saveState();
        playSfx("click");
        renderRightPanel(fKey);
      }
      return true;
    }

    var stepVar = el.getAttribute("data-step-var");
    if (stepVar) {
      var delta = Number(el.getAttribute("data-step-delta")) || 0;
      playSfx("click");
      setVariable(stepVar, state[stepVar] + delta);
      return true;
    }

    var action = el.getAttribute("data-sim-action");
    if (action === "toggle-switch") {
      toggleSwitch();
      return true;
    }
    if (action === "record-lkpd") {
      recordCurrentObservation();
      return true;
    }
    if (action === "reset-sim") {
      confirmReset();
      return true;
    }

    var probeTarget = el.getAttribute("data-probe-target");
    if (probeTarget) {
      state.probeTarget = probeTarget;
      state.probeArmed = false;
      playSfx("click");
      trackInteraction();
      refreshDynamicAll();
      return true;
    }

    return false;
  }

  function bindEvents() {
    if (listenersBound) return;
    listenersBound = true;

    document.addEventListener("click", function (e) {
      var screen = document.getElementById("screen-simulasi") || document.querySelector('[data-screen="simulasi"]');
      if (!screen || !window.LabUtils) return;
      if (!window.LabUtils.findClosest(e.target, "#screen-simulasi, [data-screen=\"simulasi\"]")) return;

      var target = window.LabUtils.findClosest(
        e.target,
        "[data-sim-mode], [data-panel-tab], [data-step-var], [data-sim-action], [data-probe-target]"
      );
      if (target) {
        handleTargetActivate(target);
      }
    });

    document.addEventListener("input", function (e) {
      var slider = e.target;
      if (!slider || !slider.getAttribute) return;
      var varKey = slider.getAttribute("data-slider-var");
      if (!varKey) return;
      lastFocusKey = slider.getAttribute("data-focus-key") || "";
      setVariable(varKey, slider.value);
    });

    document.addEventListener("change", function (e) {
      var slider = e.target;
      if (!slider || !slider.getAttribute) return;
      var varKey = slider.getAttribute("data-slider-var");
      if (!varKey) return;
      playSfx("click");
      setVariable(varKey, slider.value);
    });

    document.addEventListener("keydown", function (e) {
      var key = e.key || e.keyCode;
      if (key !== "Enter" && key !== " " && key !== 13 && key !== 32) return;
      var active = e.target;
      if (!active || !active.getAttribute) return;
      if (active.tagName && active.tagName.toUpperCase() === "BUTTON") return;
      var hotspot = window.LabUtils && window.LabUtils.findClosest(active, ".circuit-hotspot");
      if (hotspot) {
        if (e.preventDefault) e.preventDefault();
        handleTargetActivate(hotspot);
      }
    });
  }

  /* ----------------------------------------------------------------------
     9. SIKLUS HIDUP & API PUBLIK
     ---------------------------------------------------------------------- */
  function init() {
    checkReducedMotion();
    if (!initialized) {
      initialized = true;
      loadState();
      bindEvents();
    }
    var screen = ensureShellMarkup();
    if (!screen) return;
    renderAll("");
  }

  function onEnter() {
    checkReducedMotion();
    if (!initialized) {
      init();
    } else {
      refreshDynamicAll();
      startAnimationLoop();
    }
  }

  function onLeave() {
    stopAnimationLoop();
  }

  return {
    init: init,
    onEnter: onEnter,
    onLeave: onLeave,
    getState: function () { return state; },
    getMetrics: function () { return computeMetrics(state); },
    setMode: setMode,
    toggleSwitch: toggleSwitch,
    setVariable: setVariable,
    resetExperiment: confirmReset,
    recordCurrentObservation: recordCurrentObservation,
    getFallbackObservations: function () {
      return (window.LabUtils && window.LabUtils.safeLoad(OBS_FALLBACK_KEY, [])) || [];
    },
    clearFallbackObservations: function () {
      if (window.LabUtils) window.LabUtils.safeSave(OBS_FALLBACK_KEY, []);
    }
  };
})();
