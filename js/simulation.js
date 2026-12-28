/* =====================================================================
   Lab Maya: Rangkaian Listrik Seri dan Paralel
   Engine Simulasi Inti (js/simulation.js) - Versi Patch IFP & Kurasi
   - Dual Mode: "Komponen Asli" (realistik) & "Diagram Skema" (baku)
   - ViewBox 740x330 proporsional & bebas overlap di semua kombinasi
   - Animasi partikel arus berbasis fase per lintasan & kecepatan piksel
     sebanding arus (I), bebas lonjakan saat slider digeser
   - Target sentuh IFP aman (>=44px), ARIA role="group", 100% ES5 offline
   ===================================================================== */

(function () {
  "use strict";

  var STORAGE_KEY_SIM = "lab_maya_sp_sim_state_v1";
  var V_MIN = 3;
  var V_MAX = 24;
  var R_MIN = 2;
  var R_MAX = 20;
  var POWER_BRIGHT_REF = 48;
  var WARN_HIGH = 4;
  var WARN_VERY_HIGH = 8;

  /* Kecepatan visual partikel proporsional terhadap arus (px/detik per Ampere) */
  var PX_PER_AMP_SEC = 22;
  var MAX_PX_PER_SEC = 240;

  var RESISTOR_COLORS = [
    "#1e293b", /* 0 hitam */
    "#78350f", /* 1 cokelat */
    "#dc2626", /* 2 merah */
    "#ea580c", /* 3 oranye */
    "#eab308", /* 4 kuning */
    "#16a34a", /* 5 hijau */
    "#2563eb", /* 6 biru */
    "#7c3aed", /* 7 ungu */
    "#64748b", /* 8 abu-abu */
    "#f8fafc"  /* 9 putih */
  ];
  var BAND_GOLD = "#ca8a04";

  var FOCUS_ATTRS = [
    "data-sim-toggle-switch",
    "data-sim-toggle-load",
    "data-sim-probe",
    "data-sim-view",
    "data-sim-topo",
    "data-sim-toggle-type",
    "data-sim-toggle-flow",
    "data-sim-preset",
    "data-sim-chart",
    "data-sim-action",
    "data-sim-step"
  ];

  var DEFAULT_STATE = {
    topology: "series",
    viewMode: "real",     /* "real" | "diagram" */
    loadType: "lamp",     /* "lamp" | "resistor" */
    flowMode: "conventional",
    mainSwitch: true,
    voltage: 12,
    r1: 6,
    r2: 6,
    r3: 6,
    active1: true,
    active2: true,
    active3: true,
    probeTarget: "source",
    chartMode: "power"
  };

  var simState = cloneState(DEFAULT_STATE);
  var lastWarnLevel = 0;
  var snapshotSeq = 0;

  var animRafId = null;
  var animLastTs = 0;
  var animTrackPhases = {};
  var animTracks = [];
  var currentStepId = "cover";
  var reducedMotionQuery = null;

  /* -------------------------------------------------------------------
     UTILITAS UMUM, SANITASI, FOKUS & PENYIMPANAN
     ------------------------------------------------------------------- */
  function cloneState(src) {
    return {
      topology: normalizeTopology(src.topology),
      viewMode: src.viewMode === "diagram" ? "diagram" : "real",
      loadType: src.loadType === "resistor" ? "resistor" : "lamp",
      flowMode: src.flowMode === "electron" ? "electron" : "conventional",
      mainSwitch: src.mainSwitch !== false,
      voltage: clampInt(src.voltage, V_MIN, V_MAX, DEFAULT_STATE.voltage),
      r1: clampInt(src.r1, R_MIN, R_MAX, DEFAULT_STATE.r1),
      r2: clampInt(src.r2, R_MIN, R_MAX, DEFAULT_STATE.r2),
      r3: clampInt(src.r3, R_MIN, R_MAX, DEFAULT_STATE.r3),
      active1: src.active1 !== false,
      active2: src.active2 !== false,
      active3: src.active3 !== false,
      probeTarget: normalizeProbe(src.probeTarget),
      chartMode: normalizeChartMode(src.chartMode)
    };
  }

  function clampInt(val, min, max, fallback) {
    var n = Number(val);
    if (isNaN(n) || !isFinite(n)) return fallback;
    n = Math.round(n);
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function normalizeTopology(val) {
    if (val === "parallel" || val === "mixed" || val === "series") return val;
    return "series";
  }

  function normalizeProbe(val) {
    if (val === "1" || val === "2" || val === "3" || val === "source") return val;
    return "source";
  }

  function normalizeChartMode(val) {
    if (val === "current" || val === "voltage" || val === "power") return val;
    return "power";
  }

  function topologyLabel(topo) {
    if (topo === "parallel") return "Paralel";
    if (topo === "mixed") return "Campuran";
    return "Seri";
  }

  function roundNum(val, digits) {
    if (val === null || val === undefined || isNaN(val) || !isFinite(val)) {
      return null;
    }
    var factor = Math.pow(10, typeof digits === "number" ? digits : 2);
    var r = Math.round(val * factor) / factor;
    return Math.abs(r) < 1e-9 ? 0 : r;
  }

  function fmt(val, digits) {
    if (val === null || val === undefined || isNaN(val)) return "—";
    if (!isFinite(val)) return "∞";
    var n = Number(val);
    if (Math.abs(n) < 1e-9) n = 0;
    var d = typeof digits === "number" ? digits : 2;
    return n.toFixed(d).replace(".", ",");
  }

  function fmtOhm(val) {
    if (val === null || val === undefined || isNaN(val) || !isFinite(val)) {
      return "∞";
    }
    return fmt(val, 2) + " Ω";
  }

  function esc(text) {
    if (window.LabApp && typeof window.LabApp.escapeHtml === "function") {
      return window.LabApp.escapeHtml(text);
    }
    return String(text === null || text === undefined ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* Sanitasi terlebih dahulu lalu ubah notasi R1/L1/R_tot ke HTML <sub> (aman di Android IFP) */
  function formatSubHtml(text) {
    return esc(text)
      .replace(/R_tot/g, "R<sub>tot</sub>")
      .replace(/([RL])([123])(?![0-9])/g, "$1<sub>$2</sub>");
  }

  function findClosest(el, selector) {
    var cur = el;
    while (cur && cur.nodeType !== 1) {
      cur = cur.parentNode;
    }
    if (!cur) return null;
    if (typeof cur.closest === "function") {
      return cur.closest(selector);
    }
    var matches = cur.matches || cur.msMatchesSelector || cur.webkitMatchesSelector;
    while (cur && cur.nodeType === 1) {
      if (matches && matches.call(cur, selector)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  function getFocusSelector(container) {
    var activeEl = document.activeElement;
    if (!container || !activeEl || !container.contains(activeEl)) return null;
    var i;
    for (i = 0; i < FOCUS_ATTRS.length; i++) {
      var attr = FOCUS_ATTRS[i];
      if (activeEl.hasAttribute && activeEl.hasAttribute(attr)) {
        var val = activeEl.getAttribute(attr);
        return val !== null && val !== ""
          ? "[" + attr + '="' + val + '"]'
          : "[" + attr + "]";
      }
    }
    return null;
  }

  function restoreFocusSelector(container, selector) {
    if (!container || !selector) return;
    var target = container.querySelector(selector);
    if (target && typeof target.focus === "function") {
      try {
        target.focus();
      } catch (err) {
        /* Tidak kritis */
      }
    }
  }

  function playSfx(name) {
    if (window.LabApp && typeof window.LabApp.playSfx === "function") {
      window.LabApp.playSfx(name);
    }
  }

  function notify(msg, durationMs) {
    if (window.LabApp && typeof window.LabApp.showToast === "function") {
      window.LabApp.showToast(msg, durationMs);
    }
  }

  function saveState() {
    if (window.LabApp && typeof window.LabApp.safeSave === "function") {
      window.LabApp.safeSave(STORAGE_KEY_SIM, simState);
    }
  }

  function loadState() {
    if (window.LabApp && typeof window.LabApp.safeLoad === "function") {
      var saved = window.LabApp.safeLoad(STORAGE_KEY_SIM, null);
      if (saved && typeof saved === "object") {
        simState = cloneState(saved);
      }
    }
  }

  function isReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function isLoadActive(idx) {
    if (idx === 1) return simState.active1;
    if (idx === 2) return simState.active2;
    return simState.active3;
  }

  /* 4 gelang kode warna standar IEC 60062 untuk resistor 2-20 Ohm (toleransi +-5% emas) */
  function getResistorBands(ohm) {
    var val = clampInt(ohm, R_MIN, R_MAX, 6);
    var d1, d2, multColor;
    if (val < 10) {
      d1 = val;
      d2 = 0;
      multColor = BAND_GOLD; /* x0,1 emas */
    } else {
      d1 = Math.floor(val / 10);
      d2 = val % 10;
      multColor = "#1e293b"; /* x1 hitam */
    }
    return [
      RESISTOR_COLORS[d1],
      RESISTOR_COLORS[d2],
      multColor,
      BAND_GOLD /* toleransi emas +-5% */
    ];
  }

  /* -------------------------------------------------------------------
     PERHITUNGAN FISIKA INTI (Baterai Ideal r = 0 Ω, Kabel Ideal)
     ------------------------------------------------------------------- */
  function computeMetrics(s) {
    var V = s.voltage;
    var r1 = s.r1;
    var r2 = s.r2;
    var r3 = s.r3;
    var a1 = s.active1;
    var a2 = s.active2;
    var a3 = s.active3;

    var m = {
      topology: s.topology,
      isOpenCircuit: false,
      openReason: "",
      rTotal: null,
      iTotal: 0,
      i1: 0,
      i2: 0,
      i3: 0,
      v1: 0,
      v2: 0,
      v3: 0,
      p1: 0,
      p2: 0,
      p3: 0,
      pTotal: 0,
      rpMixed: null,
      probeLabel: "Sumber DC",
      probeVoltage: V,
      warnLevel: 0,
      warnText: "",
      brightestText: "—"
    };

    if (!s.mainSwitch) {
      m.isOpenCircuit = true;
      m.openReason = "Sakelar utama OFF. Tidak ada arus mengalir.";
    } else if (s.topology === "series") {
      if (a1 && a2 && a3) {
        m.rTotal = r1 + r2 + r3;
        m.iTotal = V / m.rTotal;
        m.i1 = m.iTotal;
        m.i2 = m.iTotal;
        m.i3 = m.iTotal;
        m.v1 = m.iTotal * r1;
        m.v2 = m.iTotal * r2;
        m.v3 = m.iTotal * r3;
      } else {
        m.isOpenCircuit = true;
        var brokenSer = [];
        if (!a1) brokenSer.push("R1");
        if (!a2) brokenSer.push("R2");
        if (!a3) brokenSer.push("R3");
        m.openReason =
          "Seri terbuka (" +
          brokenSer.join(", ") +
          " putus). Arus berhenti (0 A), semua beban padam.";
        if (brokenSer.length === 1) {
          m.v1 = a1 ? 0 : V;
          m.v2 = a2 ? 0 : V;
          m.v3 = a3 ? 0 : V;
        } else {
          m.v1 = a1 ? 0 : null;
          m.v2 = a2 ? 0 : null;
          m.v3 = a3 ? 0 : null;
        }
      }
    } else if (s.topology === "parallel") {
      var gSum = (a1 ? 1 / r1 : 0) + (a2 ? 1 / r2 : 0) + (a3 ? 1 / r3 : 0);
      m.v1 = V;
      m.v2 = V;
      m.v3 = V;
      if (gSum === 0) {
        m.isOpenCircuit = true;
        m.openReason = "Semua cabang paralel putus. Tidak ada arus mengalir.";
      } else {
        m.rTotal = 1 / gSum;
        m.i1 = a1 ? V / r1 : 0;
        m.i2 = a2 ? V / r2 : 0;
        m.i3 = a3 ? V / r3 : 0;
        m.iTotal = m.i1 + m.i2 + m.i3;
        var brokenPar = [];
        if (!a1) brokenPar.push("R1");
        if (!a2) brokenPar.push("R2");
        if (!a3) brokenPar.push("R3");
        if (brokenPar.length) {
          m.openReason =
            brokenPar.join(", ") +
            " putus; cabang lain tetap menyala penuh pada " +
            fmt(V, 0) +
            " V.";
        }
      }
    } else {
      if (!a1) {
        m.isOpenCircuit = true;
        m.openReason = "R1 (jalur utama) putus; seluruh rangkaian terbuka.";
        if (a2 || a3) {
          m.v1 = V;
          m.v2 = 0;
          m.v3 = 0;
        } else {
          m.v1 = null;
          m.v2 = null;
          m.v3 = null;
        }
      } else {
        var g23 = (a2 ? 1 / r2 : 0) + (a3 ? 1 / r3 : 0);
        if (g23 === 0) {
          m.isOpenCircuit = true;
          m.openReason = "R2 dan R3 putus; arus jalur utama berhenti.";
          m.v1 = 0;
          m.v2 = V;
          m.v3 = V;
        } else {
          m.rpMixed = 1 / g23;
          m.rTotal = r1 + m.rpMixed;
          m.iTotal = V / m.rTotal;
          m.i1 = m.iTotal;
          m.v1 = m.i1 * r1;
          var v23 = V - m.v1;
          m.v2 = v23;
          m.v3 = v23;
          m.i2 = a2 ? v23 / r2 : 0;
          m.i3 = a3 ? v23 / r3 : 0;
          if (!a2 && a3) {
            m.openReason =
              "R2 putus: R1 & R3 menjadi seri murni (R_tot = " +
              fmt(m.rTotal, 2) +
              " Ω).";
          } else if (a2 && !a3) {
            m.openReason =
              "R3 putus: R1 & R2 menjadi seri murni (R_tot = " +
              fmt(m.rTotal, 2) +
              " Ω).";
          }
        }
      }
    }

    m.p1 = a1 && m.v1 !== null ? m.v1 * m.i1 : 0;
    m.p2 = a2 && m.v2 !== null ? m.v2 * m.i2 : 0;
    m.p3 = a3 && m.v3 !== null ? m.v3 * m.i3 : 0;
    m.pTotal = m.p1 + m.p2 + m.p3;

    if (s.probeTarget === "1") {
      m.probeLabel = s.loadType === "lamp" ? "Lampu L1" : "Resistor R1";
      m.probeVoltage = m.v1;
    } else if (s.probeTarget === "2") {
      m.probeLabel = s.loadType === "lamp" ? "Lampu L2" : "Resistor R2";
      m.probeVoltage = m.v2;
    } else if (s.probeTarget === "3") {
      m.probeLabel = s.loadType === "lamp" ? "Lampu L3" : "Resistor R3";
      m.probeVoltage = m.v3;
    } else {
      m.probeLabel = "Sumber DC";
      m.probeVoltage = V;
    }

    if (m.iTotal >= WARN_VERY_HIGH) {
      m.warnLevel = 2;
      m.warnText =
        "Arus sangat tinggi (" +
        fmt(m.iTotal, 2) +
        " A ≥ 8 A)! Berisiko memutus sekering / panas berlebih.";
    } else if (m.iTotal >= WARN_HIGH) {
      m.warnLevel = 1;
      m.warnText =
        "Arus tinggi (" +
        fmt(m.iTotal, 2) +
        " A ≥ 4 A). Amati lonjakan daya disipasi total.";
    }

    if (m.pTotal > 0.0001) {
      var prefix = s.loadType === "lamp" ? "L" : "R";
      var ps = [m.p1, m.p2, m.p3];
      var maxP = Math.max(ps[0], ps[1], ps[2]);
      var winners = [];
      var k;
      for (k = 0; k < 3; k++) {
        if (ps[k] > 0 && Math.abs(ps[k] - maxP) < 0.02) {
          winners.push(prefix + String(k + 1));
        }
      }
      m.brightestText =
        winners.length === 3
          ? "Semua sama (" + fmt(maxP, 1) + " W)"
          : winners.join(" & ") + " (" + fmt(maxP, 1) + " W)";
    } else {
      m.brightestText = "Semua padam (0 W)";
    }

    return m;
  }

  function brightnessRatio(power) {
    if (!power || power <= 0) return 0;
    return Math.pow(Math.min(1, power / POWER_BRIGHT_REF), 0.52);
  }

  /* -------------------------------------------------------------------
     KONTAINER DOM AMAN + PEMBERSIH TOMBOL DUPLIKAT LAMA DARI HTML
     ------------------------------------------------------------------- */
  function hideLegacyDuplicateControls(controlCol, keepSlot) {
    if (!controlCol || !keepSlot) return;
    var children = controlCol.children;
    var i;
    for (i = 0; i < children.length; i++) {
      var child = children[i];
      if (child === keepSlot) continue;
      if (
        child.querySelector(
          "[data-sim-action], [data-sim-topo], [data-sim-slider], [data-sim-preset], [data-sim-probe]"
        ) ||
        child.hasAttribute("data-sim-action") ||
        /sim-action/i.test(child.className || "")
      ) {
        child.setAttribute("data-legacy-hidden", "1");
        child.setAttribute("aria-hidden", "true");
        child.style.display = "none";
      }
    }
  }

  function ensureWorkspaceStructure() {
    var screen = document.querySelector('[data-screen="simulasi"]');
    if (!screen) return false;

    var layout = screen.querySelector(".sim-layout");
    if (!layout) {
      layout = document.createElement("div");
      layout.className = "sim-layout";
      screen.appendChild(layout);
    }

    var boardCol = layout.querySelector(".sim-board-col");
    if (!boardCol) {
      boardCol = document.createElement("div");
      boardCol.className = "sim-board-col";
      layout.insertBefore(boardCol, layout.firstChild);
    }

    var controlCol = layout.querySelector(".sim-control-col");
    if (!controlCol) {
      controlCol = document.createElement("aside");
      controlCol.className = "sim-control-col";
      controlCol.setAttribute("aria-label", "Panel kontrol simulasi");
      layout.appendChild(controlCol);
    }

    var controlsSlot = document.getElementById("sim-controls-slot");
    if (!controlsSlot) {
      controlsSlot = document.createElement("div");
      controlsSlot.id = "sim-controls-slot";
      controlCol.appendChild(controlsSlot);
    }

    hideLegacyDuplicateControls(controlCol, controlsSlot);

    if (!boardCol.getAttribute("data-sim-mounted")) {
      boardCol.setAttribute("data-sim-mounted", "1");
      boardCol.innerHTML = [
        '<div id="sim-toolbar" class="sim-board-toolbar"></div>',
        '<div class="sim-board-frame">',
        '  <div class="circuit-canvas-wrap" role="region" aria-label="Papan simulasi rangkaian listrik interaktif"></div>',
        '  <div class="sim-canvas-hint">Ketuk <strong>sakelar</strong>, <strong>beban (L/R)</strong>, <strong>sumber daya</strong>, atau tombol <strong>V</strong> untuk interaksi langsung</div>',
        "</div>",
        '<div id="sim-feedback-banner" role="status" aria-live="polite"></div>',
        '<div class="sim-bottom-dock">',
        '  <div id="sim-meters-slot"></div>',
        '  <div id="sim-chart-slot"></div>',
        "</div>"
      ].join("\n");
    }

    return true;
  }

  /* -------------------------------------------------------------------
     KOMPONEN SVG: MODE "KOMPONEN ASLI" & MODE "DIAGRAM SKEMA"
     ------------------------------------------------------------------- */
  function buildBindingNodeSvg(cx, cy, isDiagram) {
    if (isDiagram) {
      return '<circle cx="' + cx + '" cy="' + cy + '" r="4.8" fill="#0f172a"/>';
    }
    return (
      '<circle cx="' +
      cx +
      '" cy="' +
      cy +
      '" r="6.2" fill="url(#sim-metal-grad)" stroke="#0f172a" stroke-width="1.4"/>' +
      '<circle cx="' +
      (cx - 1.5) +
      '" cy="' +
      (cy - 1.5) +
      '" r="1.8" fill="#fef9c3" opacity="0.88"/>'
    );
  }

  function buildWireSegmentSvg(d, role, isDiagram) {
    if (isDiagram) {
      return (
        '<path d="' +
        d +
        '" fill="none" stroke="#0f172a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>'
      );
    }
    var outer = "#1e293b";
    var inner = "#64748b";
    if (role === "pos") {
      outer = "#b91c1c";
      inner = "#f87171";
    } else if (role === "branch") {
      outer = "#334155";
      inner = "#94a3b8";
    }
    return (
      '<path d="' +
      d +
      '" fill="none" stroke="rgba(15,23,42,0.16)" stroke-width="8.5" stroke-linejoin="round" stroke-linecap="round" transform="translate(0,2)"/>' +
      '<path d="' +
      d +
      '" fill="none" stroke="' +
      outer +
      '" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<path d="' +
      d +
      '" fill="none" stroke="' +
      inner +
      '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.72"/>'
    );
  }

  function buildSourceSvg(s, isDiagram) {
    var srcProbed = s.probeTarget === "source";
    var out = [];
    out.push(
      '<g class="svg-hotspot" data-sim-probe="source" role="button" tabindex="0" aria-label="Sumber tegangan DC ' +
        s.voltage +
        ' Volt. Ketuk untuk mengukur tegangan sumber." aria-pressed="' +
        (srcProbed ? "true" : "false") +
        '">'
    );
    out.push(
      '<rect class="hotspot-ring" x="14" y="138" width="114" height="82" rx="12" fill="' +
        (srcProbed ? "rgba(124,58,237,0.10)" : "transparent") +
        '" stroke="' +
        (srcProbed ? "#7c3aed" : "transparent") +
        '" stroke-width="2" stroke-dasharray="5 3"/>'
    );

    if (isDiagram) {
      /* Simbol baku baterai lengkap dengan kaki penghubung vertikal ke kawat atas (y=152) & bawah (y=206) */
      out.push(
        '<rect x="20" y="159" width="70" height="40" rx="6" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>' +
          '<text x="55" y="177" text-anchor="middle" fill="#0f172a" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13.5" font-weight="900">' +
          s.voltage +
          " V</text>" +
          '<text x="55" y="191" text-anchor="middle" fill="#64748b" font-family="system-ui,sans-serif" font-size="9.5" font-weight="700">r = 0 Ω</text>' +
          '<line x1="122" y1="152" x2="122" y2="168" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>' +
          '<line x1="122" y1="186" x2="122" y2="206" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>' +
          '<rect x="104" y="169.5" width="36" height="15" fill="#ffffff"/>' +
          '<line x1="100" y1="168" x2="144" y2="168" stroke="#0f172a" stroke-width="2.8" stroke-linecap="round"/>' +
          '<line x1="110" y1="186" x2="134" y2="186" stroke="#0f172a" stroke-width="5.6" stroke-linecap="round"/>' +
          '<text x="149" y="172" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="14" font-weight="900">+</text>' +
          '<text x="149" y="193" fill="#334155" font-family="system-ui,sans-serif" font-size="15" font-weight="900">−</text>'
      );
    } else {
      /* Unit Catu Daya DC realistis dengan layar LED & banana jack */
      out.push(
        '<rect x="19" y="146" width="84" height="68" rx="9" fill="rgba(15,23,42,0.18)"/>' +
          '<rect x="18" y="143" width="84" height="68" rx="9" fill="url(#sim-bat-body)" stroke="#475569" stroke-width="1.6"/>' +
          '<text x="60" y="157" text-anchor="middle" fill="#cbd5e1" font-family="system-ui,sans-serif" font-size="8.5" font-weight="800" letter-spacing="0.06em">DC SUPPLY</text>' +
          '<rect x="27" y="162" width="66" height="25" rx="4" fill="#082f49" stroke="#38bdf8" stroke-width="1.3"/>' +
          '<text x="60" y="179.5" text-anchor="middle" fill="#bae6fd" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13.5" font-weight="900">' +
          s.voltage +
          " V</text>" +
          '<circle cx="38" cy="199" r="5" fill="#64748b" stroke="#cbd5e1" stroke-width="1.1"/>' +
          '<line x1="38" y1="199" x2="41" y2="195.5" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>' +
          '<text x="67" y="202" text-anchor="middle" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="8.5" font-weight="700">r = 0 Ω</text>' +
          '<line x1="102" y1="152" x2="122" y2="152" stroke="#dc2626" stroke-width="4.5" stroke-linecap="round"/>' +
          '<circle cx="102" cy="152" r="5" fill="#dc2626" stroke="#fecaca" stroke-width="1.3"/>' +
          '<circle cx="122" cy="152" r="4.5" fill="#dc2626" stroke="#ffffff" stroke-width="1.4"/>' +
          '<text x="132" y="156" fill="#dc2626" font-family="system-ui,sans-serif" font-size="14" font-weight="900">+</text>' +
          '<line x1="102" y1="206" x2="122" y2="206" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>' +
          '<circle cx="102" cy="206" r="5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.3"/>' +
          '<circle cx="122" cy="206" r="4.5" fill="#1e293b" stroke="#ffffff" stroke-width="1.4"/>' +
          '<text x="132" y="211" fill="#334155" font-family="system-ui,sans-serif" font-size="15" font-weight="900">−</text>'
      );
    }

    out.push("</g>");
    return out.join("\n");
  }

  function buildAmmeterSvg(m, isDiagram) {
    if (isDiagram) {
      return (
        '<g role="status" aria-label="Amperemeter arus total ' +
        fmt(m.iTotal, 2) +
        ' Ampere">' +
        '<line x1="92" y1="114" x2="107" y2="114" stroke="#0f766e" stroke-width="1.8" stroke-dasharray="3 2"/>' +
        '<rect x="18" y="100" width="74" height="28" rx="6" fill="#f0fdfa" stroke="#0f766e" stroke-width="1.5"/>' +
        '<text x="55" y="118.5" text-anchor="middle" fill="#0f766e" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" font-weight="900">' +
        fmt(m.iTotal, 2) +
        " A</text>" +
        '<circle cx="122" cy="114" r="14.5" fill="#ffffff" stroke="#0f172a" stroke-width="2.6"/>' +
        '<text x="122" y="119" text-anchor="middle" fill="#0f172a" font-family="system-ui,sans-serif" font-size="14" font-weight="900">A</text>' +
        "</g>"
      );
    }
    return (
      '<g role="status" aria-label="Amperemeter arus total ' +
      fmt(m.iTotal, 2) +
      ' Ampere">' +
      '<line x1="92" y1="114" x2="107" y2="114" stroke="#0f766e" stroke-width="2.5"/>' +
      '<rect x="18" y="99" width="76" height="30" rx="7" fill="#0f766e" stroke="#115e59" stroke-width="1.6"/>' +
      '<text x="56" y="118.5" text-anchor="middle" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" font-weight="900">' +
      fmt(m.iTotal, 2) +
      " A</text>" +
      '<circle cx="122" cy="114" r="15" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.8"/>' +
      '<text x="122" y="119" text-anchor="middle" fill="#115e59" font-family="system-ui,sans-serif" font-size="14" font-weight="900">A</text>' +
      "</g>"
    );
  }

  function buildSwitchSvg(s, isDiagram) {
    var swColor = s.mainSwitch ? "#059669" : "#dc2626";
    var swLabel = s.mainSwitch ? "ON" : "OFF";
    var out = [];

    out.push(
      '<g class="svg-hotspot" data-sim-toggle-switch role="button" tabindex="0" aria-label="Sakelar utama saat ini ' +
        swLabel +
        '. Ketuk untuk mengubah." aria-pressed="' +
        (s.mainSwitch ? "true" : "false") +
        '">' +
        '<rect class="hotspot-ring" x="160" y="218" width="96" height="82" rx="12" fill="transparent"/>'
    );

    if (isDiagram) {
      out.push('<rect x="180" y="242" width="56" height="16" fill="#ffffff"/>');
      out.push(
        '<circle cx="180" cy="250" r="4.5" fill="#ffffff" stroke="#0f172a" stroke-width="2.4"/>' +
          '<circle cx="236" cy="250" r="4.5" fill="#ffffff" stroke="#0f172a" stroke-width="2.4"/>'
      );
      if (s.mainSwitch) {
        out.push(
          '<line x1="184" y1="250" x2="232" y2="250" stroke="#059669" stroke-width="3.2" stroke-linecap="round"/>'
        );
      } else {
        out.push(
          '<line x1="183" y1="248" x2="228" y2="226" stroke="#dc2626" stroke-width="3.2" stroke-linecap="round"/>'
        );
      }
      out.push(
        '<text x="208" y="284" text-anchor="middle" fill="' +
          swColor +
          '" font-family="system-ui,sans-serif" font-size="11.5" font-weight="900">S : ' +
          swLabel +
          "</text>"
      );
    } else {
      out.push(
        '<rect x="170" y="242" width="76" height="17" rx="4" fill="#cbd5e1" stroke="#64748b" stroke-width="1.3"/>' +
          '<circle cx="180" cy="250" r="5.5" fill="url(#sim-metal-grad)" stroke="#0f172a" stroke-width="1.3"/>' +
          '<circle cx="236" cy="250" r="5.5" fill="url(#sim-metal-grad)" stroke="#0f172a" stroke-width="1.3"/>'
      );
      if (s.mainSwitch) {
        out.push(
          '<line x1="180" y1="250" x2="236" y2="250" stroke="#059669" stroke-width="4.8" stroke-linecap="round"/>' +
            '<rect x="200" y="239" width="16" height="9" rx="3" fill="#047857" stroke="#064e3b" stroke-width="1"/>'
        );
      } else {
        out.push(
          '<line x1="180" y1="250" x2="227" y2="225" stroke="#dc2626" stroke-width="4.8" stroke-linecap="round"/>' +
            '<circle cx="230" cy="224" r="5.5" fill="#dc2626" stroke="#ffffff" stroke-width="1.3"/>'
        );
      }
      out.push(
        '<rect x="164" y="269" width="88" height="24" rx="12" fill="' +
          (s.mainSwitch ? "#dcfce7" : "#fee2e2") +
          '" stroke="' +
          swColor +
          '" stroke-width="1.6"/>' +
          '<text x="208" y="285" text-anchor="middle" fill="' +
          swColor +
          '" font-family="system-ui,sans-serif" font-size="11" font-weight="900">SAKELAR: ' +
          swLabel +
          "</text>"
      );
    }

    out.push("</g>");
    return out.join("\n");
  }

  function buildLoadSymbolSvg(opts) {
    var idx = opts.idx;
    var x = opts.x;
    var y = opts.y;
    var vertical = Boolean(opts.vertical);
    var active = opts.active;
    var power = opts.power;
    var current = opts.current;
    var resistance = opts.resistance;
    var voltage = opts.voltage;
    var isDiagram = opts.isDiagram;
    var isLamp = simState.loadType === "lamp";
    var isProbed = simState.probeTarget === String(idx);
    var sub = String(idx);
    var code = (isLamp ? "L" : "R") + sub;
    var bright = active && simState.mainSwitch ? brightnessRatio(power) : 0;

    var ariaText =
      (isLamp ? "Lampu L" : "Resistor R") +
      sub +
      " (" +
      resistance +
      " Ohm), " +
      (active ? "terhubung" : "putus") +
      ". Ketuk untuk " +
      (active ? "memutus" : "menyambung") +
      ".";

    var out = [];
    out.push(
      '<g class="svg-hotspot" data-sim-toggle-load="' +
        idx +
        '" role="button" tabindex="0" aria-label="' +
        esc(ariaText) +
        '" aria-pressed="' +
        (active ? "true" : "false") +
        '">'
    );

    /* Lebar ring dikecilkan sedikit pada posisi vertikal agar rapi terhadap tombol V di x-40 */
    var ringHalfW = vertical ? 26 : 32;
    out.push(
      '<rect class="hotspot-ring" x="' +
        (x - ringHalfW) +
        '" y="' +
        (y - 28) +
        '" width="' +
        ringHalfW * 2 +
        '" height="58" rx="12" fill="' +
        (isProbed ? "rgba(124,58,237,0.10)" : "transparent") +
        '" stroke="' +
        (isProbed ? "#7c3aed" : "transparent") +
        '" stroke-width="2" stroke-dasharray="' +
        (isProbed ? "5 3" : "none") +
        '"/>'
    );

    if (isLamp) {
      if (bright > 0.02) {
        var glowR = Math.round((isDiagram ? 22 : 26) + bright * (isDiagram ? 16 : 30));
        var glowOp = (isDiagram ? 0.2 + bright * 0.4 : 0.32 + bright * 0.62).toFixed(2);
        out.push(
          '<circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="' +
            glowR +
            '" fill="url(#sim-bulb-glow)" opacity="' +
            glowOp +
            '"/>'
        );
      }

      if (isDiagram) {
        var dFill = bright > 0.5 ? "#fef08a" : bright > 0.05 ? "#fef3c7" : "#ffffff";
        var dStroke = active ? "#0f172a" : "#dc2626";
        out.push(
          '<circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="17" fill="' +
            dFill +
            '" stroke="' +
            dStroke +
            '" stroke-width="2.6"' +
            (active ? "" : ' stroke-dasharray="5 3"') +
            "/>" +
            '<path d="M ' +
            (x - 12) + " " + (y - 12) + " L " + (x + 12) + " " + (y + 12) +
            " M " +
            (x + 12) + " " + (y - 12) + " L " + (x - 12) + " " + (y + 12) +
            '" stroke="' + dStroke + '" stroke-width="2.4" stroke-linecap="round"/>'
        );
      } else {
        if (bright >= 0.22) {
          var ri;
          for (ri = 0; ri < 8; ri++) {
            var ang = (ri * Math.PI * 2) / 8;
            var rOut = Math.round(25 + bright * 12);
            out.push(
              '<line x1="' +
                (x + Math.cos(ang) * 21.5).toFixed(1) +
                '" y1="' +
                (y + Math.sin(ang) * 21.5).toFixed(1) +
                '" x2="' +
                (x + Math.cos(ang) * rOut).toFixed(1) +
                '" y2="' +
                (y + Math.sin(ang) * rOut).toFixed(1) +
                '" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" opacity="' +
                Math.min(0.95, 0.35 + bright * 0.6).toFixed(2) +
                '"/>'
            );
          }
        }

        out.push(
          '<circle cx="' + x + '" cy="' + y + '" r="20.5" fill="#94a3b8" stroke="#475569" stroke-width="1.4"/>' +
            '<circle cx="' + x + '" cy="' + y + '" r="18" fill="#e2e8f0" stroke="#64748b" stroke-width="1"/>'
        );

        var bulbFill = "#f1f5f9";
        var bulbStroke = active ? "#64748b" : "#dc2626";
        var filStroke = active ? "#475569" : "#dc2626";
        if (bright > 0.72) {
          bulbFill = "#fef08a";
          bulbStroke = "#ca8a04";
          filStroke = "#fffbeb";
        } else if (bright > 0.32) {
          bulbFill = "#fde68a";
          bulbStroke = "#d97706";
          filStroke = "#b45309";
        } else if (bright > 0.02) {
          bulbFill = "#fed7aa";
          bulbStroke = "#c2410c";
          filStroke = "#9a3412";
        }

        out.push(
          '<circle cx="' + x + '" cy="' + y + '" r="16" fill="' + bulbFill + '" stroke="' + bulbStroke + '" stroke-width="2.2"/>' +
            '<ellipse cx="' + (x - 5.5) + '" cy="' + (y - 6.5) + '" rx="5" ry="2.8" transform="rotate(-35 ' +
            (x - 5.5) + " " + (y - 6.5) + ')" fill="#ffffff" opacity="0.78"/>'
        );

        if (active) {
          out.push(
            '<path d="M ' + (x - 9) + " " + (y + 4) +
              " L " + (x - 5) + " " + (y - 6) +
              " L " + x + " " + (y + 5) +
              " L " + (x + 5) + " " + (y - 6) +
              " L " + (x + 9) + " " + (y + 4) +
              '" fill="none" stroke="' + filStroke + '" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'
          );
        } else {
          out.push(
            '<path d="M ' + (x - 8) + " " + (y - 8) + " L " + (x + 8) + " " + (y + 8) +
              " M " + (x + 8) + " " + (y - 8) + " L " + (x - 8) + " " + (y + 8) +
              '" stroke="#dc2626" stroke-width="3.2" stroke-linecap="round"/>'
          );
        }
      }
    } else if (isDiagram) {
      var rStroke = active ? "#0369a1" : "#dc2626";
      if (vertical) {
        out.push('<rect x="' + (x - 13) + '" y="' + (y - 26) + '" width="26" height="52" fill="#ffffff"/>');
        if (active) {
          out.push(
            '<polyline points="' +
              x + "," + (y - 26) + " " +
              x + "," + (y - 20) + " " +
              (x - 10) + "," + (y - 14) + " " +
              (x + 10) + "," + (y - 6) + " " +
              (x - 10) + "," + (y + 2) + " " +
              (x + 10) + "," + (y + 10) + " " +
              (x - 10) + "," + (y + 18) + " " +
              x + "," + (y + 22) + " " +
              x + "," + (y + 26) +
              '" fill="none" stroke="' + rStroke + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>'
          );
        } else {
          out.push(
            '<rect x="' + (x - 13) + '" y="' + (y - 16) + '" width="26" height="32" rx="4" fill="#fef2f2" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/>' +
              '<path d="M ' + (x - 7) + " " + (y - 7) + " L " + (x + 7) + " " + (y + 7) + " M " + (x + 7) + " " + (y - 7) + " L " + (x - 7) + " " + (y + 7) + '" stroke="#dc2626" stroke-width="2.8" stroke-linecap="round"/>'
          );
        }
      } else {
        out.push('<rect x="' + (x - 26) + '" y="' + (y - 13) + '" width="52" height="26" fill="#ffffff"/>');
        if (active) {
          out.push(
            '<polyline points="' +
              (x - 26) + "," + y + " " +
              (x - 20) + "," + y + " " +
              (x - 14) + "," + (y - 10) + " " +
              (x - 6) + "," + (y + 10) + " " +
              (x + 2) + "," + (y - 10) + " " +
              (x + 10) + "," + (y + 10) + " " +
              (x + 18) + "," + (y - 10) + " " +
              (x + 22) + "," + y + " " +
              (x + 26) + "," + y +
              '" fill="none" stroke="' + rStroke + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>'
          );
        } else {
          out.push(
            '<rect x="' + (x - 16) + '" y="' + (y - 13) + '" width="32" height="26" rx="4" fill="#fef2f2" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/>' +
              '<path d="M ' + (x - 7) + " " + (y - 7) + " L " + (x + 7) + " " + (y + 7) + " M " + (x + 7) + " " + (y - 7) + " L " + (x - 7) + " " + (y + 7) + '" stroke="#dc2626" stroke-width="2.8" stroke-linecap="round"/>'
          );
        }
      }
    } else {
      var bands = getResistorBands(resistance);
      if (vertical) {
        out.push(
          '<line x1="' + x + '" y1="' + (y - 29) + '" x2="' + x + '" y2="' + (y + 29) + '" stroke="' + (active ? "#94a3b8" : "#dc2626") + '" stroke-width="4.5" stroke-linecap="round"/>'
        );
        if (active) {
          out.push(
            '<rect x="' + (x - 13) + '" y="' + (y - 23) + '" width="26" height="46" rx="9" fill="url(#sim-res-v)" stroke="#92400e" stroke-width="1.8"/>' +
              '<rect x="' + (x - 12) + '" y="' + (y - 16) + '" width="24" height="4.5" fill="' + bands[0] + '"/>' +
              '<rect x="' + (x - 12) + '" y="' + (y - 7.5) + '" width="24" height="4.5" fill="' + bands[1] + '"/>' +
              '<rect x="' + (x - 12) + '" y="' + (y + 1) + '" width="24" height="4.5" fill="' + bands[2] + '"/>' +
              '<rect x="' + (x - 12) + '" y="' + (y + 11.5) + '" width="24" height="4" fill="' + bands[3] + '"/>' +
              '<rect x="' + (x - 9) + '" y="' + (y - 20) + '" width="4" height="40" rx="2" fill="#ffffff" opacity="0.34"/>'
          );
        } else {
          out.push(
            '<rect x="' + (x - 14) + '" y="' + (y - 16) + '" width="28" height="32" rx="8" fill="#fef2f2" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/>' +
              '<path d="M ' + (x - 8) + " " + (y - 8) + " L " + (x + 8) + " " + (y + 8) + " M " + (x + 8) + " " + (y - 8) + " L " + (x - 8) + " " + (y + 8) + '" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
          );
        }
      } else {
        out.push(
          '<line x1="' + (x - 29) + '" y1="' + y + '" x2="' + (x + 29) + '" y2="' + y + '" stroke="' + (active ? "#94a3b8" : "#dc2626") + '" stroke-width="4.5" stroke-linecap="round"/>'
        );
        if (active) {
          out.push(
            '<rect x="' + (x - 23) + '" y="' + (y - 13) + '" width="46" height="26" rx="9" fill="url(#sim-res-h)" stroke="#92400e" stroke-width="1.8"/>' +
              '<rect x="' + (x - 16) + '" y="' + (y - 12) + '" width="4.5" height="24" fill="' + bands[0] + '"/>' +
              '<rect x="' + (x - 7.5) + '" y="' + (y - 12) + '" width="4.5" height="24" fill="' + bands[1] + '"/>' +
              '<rect x="' + (x + 1) + '" y="' + (y - 12) + '" width="4.5" height="24" fill="' + bands[2] + '"/>' +
              '<rect x="' + (x + 11.5) + '" y="' + (y - 12) + '" width="4" height="24" fill="' + bands[3] + '"/>' +
              '<rect x="' + (x - 20) + '" y="' + (y - 9) + '" width="40" height="4" rx="2" fill="#ffffff" opacity="0.34"/>'
          );
        } else {
          out.push(
            '<rect x="' + (x - 16) + '" y="' + (y - 14) + '" width="32" height="28" rx="8" fill="#fef2f2" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/>' +
              '<path d="M ' + (x - 8) + " " + (y - 8) + " L " + (x + 8) + " " + (y + 8) + " M " + (x + 8) + " " + (y - 8) + " L " + (x - 8) + " " + (y + 8) + '" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
          );
        }
      }
    }

    if (!vertical) {
      out.push(
        '<text x="' + x + '" y="' + (y - 25) + '" text-anchor="middle" fill="#0f172a" font-family="system-ui,sans-serif" font-size="13" font-weight="800">' +
          (isLamp ? "L" : "R") +
          '<tspan dy="3" font-size="10">' + sub + '</tspan>' +
          '<tspan dy="-3" fill="#0369a1"> ' + resistance + " Ω</tspan></text>"
      );
      if (active) {
        out.push(
          '<rect x="' + (x - 54) + '" y="' + (y + 24) + '" width="108" height="36" rx="7" fill="#ffffff" fill-opacity="0.94" stroke="#e2e8f0" stroke-width="1"/>' +
            '<text x="' + x + '" y="' + (y + 39) + '" text-anchor="middle" fill="#0f766e" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11.5" font-weight="800">' +
            fmt(current, 2) + " A · " + fmt(power, 1) + " W</text>" +
            '<text x="' + x + '" y="' + (y + 53) + '" text-anchor="middle" fill="#6d28d9" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11" font-weight="800">' +
            (voltage === null ? "V = —" : fmt(voltage, 2) + " V") + "</text>"
        );
      } else {
        out.push(
          '<rect x="' + (x - 42) + '" y="' + (y + 26) + '" width="84" height="23" rx="6" fill="#fef2f2" stroke="#fca5a5" stroke-width="1.2"/>' +
            '<text x="' + x + '" y="' + (y + 41.5) + '" text-anchor="middle" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="11" font-weight="900">PUTUS</text>'
        );
      }
    } else {
      var lx = x + 26;
      out.push(
        '<text x="' + lx + '" y="' + (y - 18) + '" text-anchor="start" fill="#0f172a" font-family="system-ui,sans-serif" font-size="13" font-weight="800">' +
          (isLamp ? "L" : "R") +
          '<tspan dy="3" font-size="10">' + sub + '</tspan>' +
          '<tspan dy="-3" fill="#0369a1"> ' + resistance + " Ω</tspan></text>"
      );
      if (active) {
        out.push(
          '<rect x="' + (lx - 4) + '" y="' + (y - 9) + '" width="74" height="48" rx="7" fill="#ffffff" fill-opacity="0.94" stroke="#e2e8f0" stroke-width="1"/>' +
            '<text x="' + lx + '" y="' + (y + 6) + '" text-anchor="start" fill="#0f766e" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11.5" font-weight="800">' +
            fmt(current, 2) + " A</text>" +
            '<text x="' + lx + '" y="' + (y + 20.5) + '" text-anchor="start" fill="#b45309" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11.5" font-weight="800">' +
            fmt(power, 1) + " W</text>" +
            '<text x="' + lx + '" y="' + (y + 34.5) + '" text-anchor="start" fill="#6d28d9" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11" font-weight="800">' +
            (voltage === null ? "V = —" : fmt(voltage, 2) + " V") + "</text>"
        );
      } else {
        out.push(
          '<rect x="' + (lx - 3) + '" y="' + (y - 4) + '" width="62" height="23" rx="6" fill="#fef2f2" stroke="#fca5a5" stroke-width="1.2"/>' +
            '<text x="' + (lx + 28) + '" y="' + (y + 11.5) + '" text-anchor="middle" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="10.5" font-weight="900">PUTUS</text>'
        );
      }
    }

    out.push("</g>");

    /* Tombol Probe Voltmeter (V) dengan target sentuh tak terlihat r=22 (diameter 44 unit SVG) */
    var px = vertical ? x - 40 : x;
    var py = vertical ? y : y - 58;
    out.push(
      '<g class="svg-hotspot" data-sim-probe="' +
        idx +
        '" role="button" tabindex="0" aria-label="Ukur tegangan pada ' +
        esc(code) +
        '" aria-pressed="' +
        (isProbed ? "true" : "false") +
        '">' +
        '<circle class="hotspot-ring" cx="' + px + '" cy="' + py + '" r="22" fill="transparent"/>' +
        '<circle cx="' + px + '" cy="' + py + '" r="12.5" fill="' + (isProbed ? "#7c3aed" : "#ffffff") + '" stroke="#7c3aed" stroke-width="2.2"/>' +
        '<text x="' + px + '" y="' + (py + 4) + '" text-anchor="middle" fill="' + (isProbed ? "#ffffff" : "#6d28d9") + '" font-family="system-ui,sans-serif" font-size="11.5" font-weight="900">V</text>' +
        "</g>"
    );

    return out.join("\n");
  }

  function computePolylineGeom(pts) {
    var lengths = [];
    var totalLen = 0;
    var i;
    for (i = 0; i < pts.length - 1; i++) {
      var dx = pts[i + 1][0] - pts[i][0];
      var dy = pts[i + 1][1] - pts[i][1];
      var seg = Math.sqrt(dx * dx + dy * dy);
      lengths.push(seg);
      totalLen += seg;
    }
    return { lengths: lengths, totalLen: totalLen };
  }

  function buildTrackDefs(s, m) {
    var tracks = [];
    if (!s.mainSwitch) return tracks;

    if (s.topology === "series") {
      if (m.iTotal > 0) {
        tracks.push({
          key: "series_main",
          pts: [
            [122, 152],
            [122, 92],
            [678, 92],
            [678, 250],
            [122, 250],
            [122, 206]
          ],
          current: m.iTotal,
          count: 18
        });
      }
    } else if (s.topology === "parallel") {
      if (m.iTotal > 0) {
        tracks.push({ key: "par_top1", pts: [[122, 152], [122, 92], [278, 92]], current: m.iTotal, count: 4 });
        tracks.push({ key: "par_bot1", pts: [[278, 250], [122, 250], [122, 206]], current: m.iTotal, count: 4 });
      }
      if (m.i2 + m.i3 > 0) {
        tracks.push({ key: "par_top2", pts: [[278, 92], [444, 92]], current: m.i2 + m.i3, count: 3 });
        tracks.push({ key: "par_bot2", pts: [[444, 250], [278, 250]], current: m.i2 + m.i3, count: 3 });
      }
      if (m.i3 > 0) {
        tracks.push({
          key: "par_b3",
          pts: [[444, 92], [610, 92], [610, 250], [444, 250]],
          current: m.i3,
          count: 9
        });
      }
      if (m.i1 > 0) tracks.push({ key: "par_b1", pts: [[278, 92], [278, 250]], current: m.i1, count: 3 });
      if (m.i2 > 0) tracks.push({ key: "par_b2", pts: [[444, 92], [444, 250]], current: m.i2, count: 3 });
    } else {
      if (m.iTotal > 0) {
        tracks.push({ key: "mix_top", pts: [[122, 152], [122, 92], [420, 92]], current: m.iTotal, count: 6 });
        tracks.push({ key: "mix_bot", pts: [[420, 250], [122, 250], [122, 206]], current: m.iTotal, count: 6 });
      }
      if (m.i2 > 0) tracks.push({ key: "mix_b2", pts: [[420, 92], [420, 250]], current: m.i2, count: 3 });
      if (m.i3 > 0) {
        tracks.push({
          key: "mix_b3",
          pts: [[420, 92], [606, 92], [606, 250], [420, 250]],
          current: m.i3,
          count: 9
        });
      }
    }

    return tracks;
  }

  function pointOnPolyline(pts, lengths, totalLen, frac) {
    var d = Math.max(0, Math.min(1, frac)) * totalLen;
    var acc = 0;
    var i;
    for (i = 0; i < lengths.length; i++) {
      var segLen = lengths[i];
      if (acc + segLen >= d || i === lengths.length - 1) {
        var localT = segLen > 0 ? (d - acc) / segLen : 0;
        var a = pts[i];
        var b = pts[i + 1];
        return [a[0] + (b[0] - a[0]) * localT, a[1] + (b[1] - a[1]) * localT];
      }
      acc += segLen;
    }
    return pts[0];
  }

  function buildCircuitDiagram(s, m) {
    var wrap = document.querySelector(".circuit-canvas-wrap");
    if (!wrap) return;

    var isDiagram = s.viewMode === "diagram";
    var isElectron = s.flowMode === "electron";
    var dotColor = isElectron ? "#7c3aed" : "#0ea5e9";
    var tracks = buildTrackDefs(s, m);

    var focusedSelector = getFocusSelector(wrap);

    var svg = [];
    /* role="group" agar screen reader tetap bisa menavigasi tombol sakelar/beban/probe di dalam SVG */
    svg.push(
      '<svg class="sim-board-svg" viewBox="0 0 740 330" preserveAspectRatio="xMidYMid meet" role="group" aria-label="' +
        esc((isDiagram ? "Diagram skema" : "Papan komponen asli") + " rangkaian " + topologyLabel(s.topology)) +
        '">'
    );
    svg.push(
      "<defs>" +
        '<linearGradient id="sim-board-real" x1="0%" y1="0%" x2="0%" y2="100%">' +
        '<stop offset="0%" stop-color="#f9f7f2"/>' +
        '<stop offset="100%" stop-color="#eef2f6"/>' +
        "</linearGradient>" +
        '<linearGradient id="sim-bat-body" x1="0%" y1="0%" x2="0%" y2="100%">' +
        '<stop offset="0%" stop-color="#334155"/>' +
        '<stop offset="100%" stop-color="#0f172a"/>' +
        "</linearGradient>" +
        '<linearGradient id="sim-metal-grad" x1="0%" y1="0%" x2="100%" y2="100%">' +
        '<stop offset="0%" stop-color="#fde047"/>' +
        '<stop offset="60%" stop-color="#d97706"/>' +
        '<stop offset="100%" stop-color="#92400e"/>' +
        "</linearGradient>" +
        '<linearGradient id="sim-res-h" x1="0%" y1="0%" x2="0%" y2="100%">' +
        '<stop offset="0%" stop-color="#fef3c7"/>' +
        '<stop offset="45%" stop-color="#e5c799"/>' +
        '<stop offset="100%" stop-color="#c49a6c"/>' +
        "</linearGradient>" +
        '<linearGradient id="sim-res-v" x1="0%" y1="0%" x2="100%" y2="0%">' +
        '<stop offset="0%" stop-color="#fef3c7"/>' +
        '<stop offset="45%" stop-color="#e5c799"/>' +
        '<stop offset="100%" stop-color="#c49a6c"/>' +
        "</linearGradient>" +
        '<radialGradient id="sim-bulb-glow" cx="50%" cy="50%" r="50%">' +
        '<stop offset="0%" stop-color="#fef08a" stop-opacity="0.98"/>' +
        '<stop offset="55%" stop-color="#fbbf24" stop-opacity="0.48"/>' +
        '<stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>' +
        "</radialGradient>" +
        '<pattern id="sim-grid-real" width="20" height="20" patternUnits="userSpaceOnUse">' +
        '<path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(100,116,139,0.12)" stroke-width="1"/>' +
        "</pattern>" +
        '<pattern id="sim-grid-diag" width="20" height="20" patternUnits="userSpaceOnUse">' +
        '<path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(14,165,233,0.13)" stroke-width="1"/>' +
        "</pattern>" +
        "</defs>"
    );

    if (isDiagram) {
      svg.push(
        '<rect x="6" y="6" width="728" height="318" rx="12" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/>' +
          '<rect x="6" y="6" width="728" height="318" rx="12" fill="url(#sim-grid-diag)"/>'
      );
    } else {
      svg.push(
        '<rect x="6" y="6" width="728" height="318" rx="14" fill="url(#sim-board-real)" stroke="#cbd5e1" stroke-width="1.8"/>' +
          '<rect x="6" y="6" width="728" height="318" rx="14" fill="url(#sim-grid-real)"/>' +
          '<circle cx="20" cy="20" r="4.2" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/>' +
          '<circle cx="720" cy="20" r="4.2" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/>' +
          '<circle cx="20" cy="310" r="4.2" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/>' +
          '<circle cx="720" cy="310" r="4.2" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/>'
      );
    }

    if (s.topology === "series") {
      svg.push(buildWireSegmentSvg("M 122 152 L 122 92 L 678 92", "pos", isDiagram));
      svg.push(buildWireSegmentSvg("M 678 92 L 678 250 L 122 250 L 122 206", "neg", isDiagram));
    } else if (s.topology === "parallel") {
      svg.push(buildWireSegmentSvg("M 122 152 L 122 92 L 610 92", "pos", isDiagram));
      svg.push(buildWireSegmentSvg("M 610 250 L 122 250 L 122 206", "neg", isDiagram));
      svg.push(buildWireSegmentSvg("M 278 92 L 278 250", "branch", isDiagram));
      svg.push(buildWireSegmentSvg("M 444 92 L 444 250", "branch", isDiagram));
      svg.push(buildWireSegmentSvg("M 610 92 L 610 250", "branch", isDiagram));
    } else {
      svg.push(
        '<rect x="342" y="106" width="374" height="128" rx="12" fill="#e0f2fe" fill-opacity="' +
          (isDiagram ? "0.26" : "0.34") +
          '" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="6 4"/>' +
          '<rect x="442" y="57" width="152" height="23" rx="11.5" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.3"/>' +
          '<text x="518" y="72.5" text-anchor="middle" fill="#0369a1" font-family="system-ui,sans-serif" font-size="11.5" font-weight="800">' +
          'Blok paralel R<tspan dy="2.5" font-size="8.5">2</tspan><tspan dy="-2.5"> || R</tspan><tspan dy="2.5" font-size="8.5">3</tspan></text>'
      );
      svg.push(buildWireSegmentSvg("M 122 152 L 122 92 L 606 92", "pos", isDiagram));
      svg.push(buildWireSegmentSvg("M 606 250 L 122 250 L 122 206", "neg", isDiagram));
      svg.push(buildWireSegmentSvg("M 420 92 L 420 250", "branch", isDiagram));
      svg.push(buildWireSegmentSvg("M 606 92 L 606 250", "branch", isDiagram));
    }

    /* Layer partikel arus listrik dengan fase tersimpan agar halus saat slider digeser */
    svg.push('<g id="sim-particles-layer" aria-hidden="true">');
    var ti, pi;
    for (ti = 0; ti < tracks.length; ti++) {
      var tr = tracks[ti];
      var geom = computePolylineGeom(tr.pts);
      tr.lengths = geom.lengths;
      tr.totalLen = geom.totalLen;
      var trPhase = animTrackPhases[tr.key] || 0;

      for (pi = 0; pi < tr.count; pi++) {
        var offset = pi / tr.count;
        var rawFrac = (offset + trPhase) % 1;
        if (rawFrac < 0) rawFrac += 1;
        var pos = pointOnPolyline(tr.pts, tr.lengths, tr.totalLen, isElectron ? 1 - rawFrac : rawFrac);
        svg.push(
          '<circle data-track="' + ti + '" data-offset="' + offset.toFixed(4) +
            '" cx="' + pos[0].toFixed(1) + '" cy="' + pos[1].toFixed(1) +
            '" r="4.2" fill="' + dotColor + '" stroke="#ffffff" stroke-width="1.2"/>'
        );
      }
    }
    svg.push("</g>");

    if (s.topology === "parallel") {
      svg.push(
        buildBindingNodeSvg(278, 92, isDiagram) +
          buildBindingNodeSvg(444, 92, isDiagram) +
          buildBindingNodeSvg(278, 250, isDiagram) +
          buildBindingNodeSvg(444, 250, isDiagram)
      );
    } else if (s.topology === "mixed") {
      svg.push(buildBindingNodeSvg(420, 92, isDiagram) + buildBindingNodeSvg(420, 250, isDiagram));
    }

    svg.push(buildSourceSvg(s, isDiagram));
    svg.push(buildAmmeterSvg(m, isDiagram));
    svg.push(buildSwitchSvg(s, isDiagram));

    if (s.topology === "series") {
      svg.push(
        buildLoadSymbolSvg({ idx: 1, x: 266, y: 92, vertical: false, isDiagram: isDiagram, active: s.active1, power: m.p1, current: m.i1, resistance: s.r1, voltage: m.v1 }) +
          buildLoadSymbolSvg({ idx: 2, x: 414, y: 92, vertical: false, isDiagram: isDiagram, active: s.active2, power: m.p2, current: m.i2, resistance: s.r2, voltage: m.v2 }) +
          buildLoadSymbolSvg({ idx: 3, x: 562, y: 92, vertical: false, isDiagram: isDiagram, active: s.active3, power: m.p3, current: m.i3, resistance: s.r3, voltage: m.v3 })
      );
    } else if (s.topology === "parallel") {
      svg.push(
        buildLoadSymbolSvg({ idx: 1, x: 278, y: 171, vertical: true, isDiagram: isDiagram, active: s.active1, power: m.p1, current: m.i1, resistance: s.r1, voltage: m.v1 }) +
          buildLoadSymbolSvg({ idx: 2, x: 444, y: 171, vertical: true, isDiagram: isDiagram, active: s.active2, power: m.p2, current: m.i2, resistance: s.r2, voltage: m.v2 }) +
          buildLoadSymbolSvg({ idx: 3, x: 610, y: 171, vertical: true, isDiagram: isDiagram, active: s.active3, power: m.p3, current: m.i3, resistance: s.r3, voltage: m.v3 })
      );
    } else {
      svg.push(
        buildLoadSymbolSvg({ idx: 1, x: 248, y: 92, vertical: false, isDiagram: isDiagram, active: s.active1, power: m.p1, current: m.i1, resistance: s.r1, voltage: m.v1 }) +
          buildLoadSymbolSvg({ idx: 2, x: 420, y: 170, vertical: true, isDiagram: isDiagram, active: s.active2, power: m.p2, current: m.i2, resistance: s.r2, voltage: m.v2 }) +
          buildLoadSymbolSvg({ idx: 3, x: 606, y: 170, vertical: true, isDiagram: isDiagram, active: s.active3, power: m.p3, current: m.i3, resistance: s.r3, voltage: m.v3 })
      );
    }

    svg.push(
      '<g role="status" aria-label="Pembacaan Voltmeter pada ' + esc(m.probeLabel) + '">' +
        '<rect x="492" y="268" width="222" height="34" rx="9" fill="' + (isDiagram ? "#f5f3ff" : "#4c1d95") + '" stroke="#7c3aed" stroke-width="1.8"/>' +
        '<text x="506" y="289.5" fill="' + (isDiagram ? "#5b21b6" : "#ddd6fe") + '" font-family="system-ui,sans-serif" font-size="11.5" font-weight="800">V (' + esc(m.probeLabel) + ")</text>" +
        '<text x="702" y="290" text-anchor="end" fill="' + (isDiagram ? "#4c1d95" : "#ffffff") + '" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13.5" font-weight="900">' +
        (m.probeVoltage === null ? "—" : fmt(m.probeVoltage, 2) + " V") + "</text>" +
        "</g>"
    );

    svg.push("</svg>");
    wrap.innerHTML = svg.join("\n");

    cacheAnimTracks(wrap, tracks);
    restoreFocusSelector(wrap, focusedSelector);
  }

  /* -------------------------------------------------------------------
     ANIMASI PARTIKEL ARUS RINGAN (requestAnimationFrame)
     ------------------------------------------------------------------- */
  function cacheAnimTracks(wrap, tracks) {
    animTracks = [];
    var ti, i;
    for (ti = 0; ti < tracks.length; ti++) {
      var tr = tracks[ti];
      var lengths = tr.lengths;
      var totalLen = tr.totalLen;
      if (!lengths || !totalLen) {
        var geom = computePolylineGeom(tr.pts);
        lengths = geom.lengths;
        totalLen = geom.totalLen;
      }
      var circles = wrap.querySelectorAll('circle[data-track="' + ti + '"]');
      var nodes = [];
      for (i = 0; i < circles.length; i++) {
        nodes.push({
          el: circles[i],
          offset: parseFloat(circles[i].getAttribute("data-offset")) || 0
        });
      }
      if (nodes.length && totalLen > 0) {
        animTracks.push({
          key: tr.key,
          pts: tr.pts,
          lengths: lengths,
          totalLen: totalLen,
          current: tr.current,
          nodes: nodes
        });
      }
    }
  }

  function stepAnimation(ts) {
    animRafId = null;
    if (document.hidden || currentStepId !== "simulasi" || isReducedMotion() || !animTracks.length) {
      animLastTs = 0;
      return;
    }

    if (!animLastTs) animLastTs = ts;
    var dt = (ts - animLastTs) / 1000;
    if (dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    animLastTs = ts;

    var isElectron = simState.flowMode === "electron";
    var ti, ni;
    for (ti = 0; ti < animTracks.length; ti++) {
      var tr = animTracks[ti];
      var pxSpeed = Math.min(MAX_PX_PER_SEC, tr.current * PX_PER_AMP_SEC);
      var fracSpeed = tr.totalLen > 0 ? pxSpeed / tr.totalLen : 0;
      var phase = ((animTrackPhases[tr.key] || 0) + dt * fracSpeed) % 1;
      if (phase < 0) phase += 1;
      animTrackPhases[tr.key] = phase;

      for (ni = 0; ni < tr.nodes.length; ni++) {
        var node = tr.nodes[ni];
        var frac = (node.offset + phase) % 1;
        if (frac < 0) frac += 1;
        var pos = pointOnPolyline(tr.pts, tr.lengths, tr.totalLen, isElectron ? 1 - frac : frac);
        node.el.setAttribute("cx", pos[0].toFixed(1));
        node.el.setAttribute("cy", pos[1].toFixed(1));
      }
    }

    animRafId = window.requestAnimationFrame(stepAnimation);
  }

  function stopAnimLoop() {
    if (animRafId !== null && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(animRafId);
    }
    animRafId = null;
    animLastTs = 0;
  }

  function syncAnimLoop() {
    var shouldRun =
      !document.hidden &&
      currentStepId === "simulasi" &&
      !isReducedMotion() &&
      animTracks.length > 0 &&
      typeof window.requestAnimationFrame === "function";

    if (shouldRun && animRafId === null) {
      animLastTs = 0;
      animRafId = window.requestAnimationFrame(stepAnimation);
    } else if (!shouldRun && animRafId !== null) {
      stopAnimLoop();
    }
  }

  /* -------------------------------------------------------------------
     TOOLBAR ATAS KANVAS (ASLI/DIAGRAM, BEBAN, ARAH ARUS) & FEEDBACK
     ------------------------------------------------------------------- */
  function renderToolbarAndFeedback(s, m) {
    var bar = document.getElementById("sim-toolbar");
    if (bar) {
      var barFocus = getFocusSelector(bar);
      var formulaHint =
        s.topology === "series"
          ? "R<sub>s</sub> = R<sub>1</sub> + R<sub>2</sub> + R<sub>3</sub>"
          : s.topology === "parallel"
          ? "1/R<sub>p</sub> = 1/R<sub>1</sub> + 1/R<sub>2</sub> + 1/R<sub>3</sub>"
          : "R<sub>tot</sub> = R<sub>1</sub> + (R<sub>2</sub> || R<sub>3</sub>)";
      var isElec = s.flowMode === "electron";
      var isReal = s.viewMode === "real";

      bar.innerHTML = [
        '<div class="sim-topo-chips">',
        '  <span class="sim-topo-badge is-' + s.topology + '">' + esc(topologyLabel(s.topology)) + "</span>",
        '  <span class="sim-formula-hint">' + formulaHint + "</span>",
        "</div>",
        '<div class="sim-toolbar-controls">',
        '  <div class="sim-seg-group" role="group" aria-label="Mode tampilan rangkaian">',
        '    <button type="button" class="sim-seg-btn' + (isReal ? " is-active" : "") + '" data-sim-view="real" aria-pressed="' + (isReal ? "true" : "false") + '">Komponen Asli</button>',
        '    <button type="button" class="sim-seg-btn' + (!isReal ? " is-active" : "") + '" data-sim-view="diagram" aria-pressed="' + (!isReal ? "true" : "false") + '">Diagram Skema</button>',
        "  </div>",
        '  <button type="button" class="sim-tb-pill" data-sim-toggle-type aria-label="Ganti simbol beban">' +
          (s.loadType === "lamp" ? "Beban: Lampu" : "Beban: Resistor") + "</button>",
        '  <button type="button" class="sim-tb-pill" data-sim-toggle-flow aria-label="Ganti arah arus">' +
          '<span class="sim-flow-dot ' + (isElec ? "is-electron" : "is-conv") + '"></span>' +
          (isElec ? "Elektron: −→+" : "Arus: +→−") + "</button>",
        "</div>"
      ].join("\n");
      restoreFocusSelector(bar, barFocus);
    }

    var banner = document.getElementById("sim-feedback-banner");
    if (banner) {
      if (m.warnLevel === 2) {
        banner.innerHTML = '<div class="sim-banner is-danger">⚠ ' + formatSubHtml(m.warnText) + "</div>";
      } else if (m.warnLevel === 1) {
        banner.innerHTML = '<div class="sim-banner is-warn">⚠ ' + formatSubHtml(m.warnText) + "</div>";
      } else if (m.openReason) {
        banner.innerHTML = '<div class="sim-banner is-open">ℹ ' + formatSubHtml(m.openReason) + "</div>";
      } else {
        banner.innerHTML =
          '<div class="sim-banner is-info">Paling terang: <strong>' +
          formatSubHtml(m.brightestText) +
          "</strong> &bull; Probe: <strong>" +
          formatSubHtml(m.probeLabel) +
          " = " +
          (m.probeVoltage === null ? "—" : fmt(m.probeVoltage, 2) + " V") +
          "</strong></div>";
      }
    }
  }

  function renderMeters(m) {
    var slot = document.getElementById("sim-meters-slot");
    if (!slot) return;

    slot.innerHTML = [
      '<div class="sim-meters-grid">',
      '  <div class="sim-meter-card">',
      '    <span class="sim-meter-lbl">R<sub>total</sub></span>',
      '    <span class="sim-meter-val is-blue">' + fmtOhm(m.rTotal) + "</span>",
      "  </div>",
      '  <div class="sim-meter-card">',
      '    <span class="sim-meter-lbl">I<sub>total</sub></span>',
      '    <span class="sim-meter-val is-teal">' + fmt(m.iTotal, 2) + " A</span>",
      "  </div>",
      '  <div class="sim-meter-card">',
      '    <span class="sim-meter-lbl">V (' + formatSubHtml(m.probeLabel) + ")</span>",
      '    <span class="sim-meter-val is-violet">' + (m.probeVoltage === null ? "—" : fmt(m.probeVoltage, 2) + " V") + "</span>",
      "  </div>",
      '  <div class="sim-meter-card">',
      '    <span class="sim-meter-lbl">P<sub>total</sub></span>',
      '    <span class="sim-meter-val is-amber">' + fmt(m.pTotal, 1) + " W</span>",
      "  </div>",
      "</div>"
    ].join("\n");
  }

  function renderBarChart(s, m) {
    var slot = document.getElementById("sim-chart-slot");
    if (!slot) return;

    var chartFocus = getFocusSelector(slot);
    var prefix = s.loadType === "lamp" ? "L" : "R";
    var mode = s.chartMode;
    var vals, unit, maxScale, color;

    if (mode === "current") {
      vals = [m.i1, m.i2, m.i3];
      unit = "A";
      maxScale = Math.max(2, m.iTotal, vals[0], vals[1], vals[2]);
      color = "#0f766e";
    } else if (mode === "voltage") {
      vals = [m.v1, m.v2, m.v3];
      unit = "V";
      maxScale = Math.max(s.voltage, 1);
      color = "#7c3aed";
    } else {
      vals = [m.p1, m.p2, m.p3];
      unit = "W";
      maxScale = Math.max(12, vals[0], vals[1], vals[2]);
      color = "#d97706";
    }

    var bars = [];
    var i;
    for (i = 0; i < 3; i++) {
      var v = vals[i];
      var pct = v === null || isNaN(v) ? 0 : Math.max(0, Math.min(100, (v / maxScale) * 100));
      bars.push(
        '<div class="sim-bar-row">' +
          '<span class="sim-bar-name">' + prefix + "<sub>" + (i + 1) + "</sub></span>" +
          '<div class="sim-bar-track">' +
          '<div class="sim-bar-fill" style="width:' + pct.toFixed(1) + "%; background:" + (isLoadActive(i + 1) ? color : "#94a3b8") + ';"></div>' +
          "</div>" +
          '<span class="sim-bar-val">' + (v === null ? "—" : fmt(v, mode === "power" ? 1 : 2) + " " + unit) + "</span>" +
          "</div>"
      );
    }

    slot.innerHTML = [
      '<div class="sim-chart-card">',
      '  <div class="sim-chart-head">',
      '    <span class="sim-chart-title">Perbandingan Beban</span>',
      '    <div class="sim-chart-tabs" role="group" aria-label="Pilih besaran grafik">',
      '      <button type="button" class="mini-pill' + (mode === "power" ? " is-active" : "") + '" data-sim-chart="power" aria-pressed="' + (mode === "power" ? "true" : "false") + '">Daya</button>',
      '      <button type="button" class="mini-pill' + (mode === "current" ? " is-active" : "") + '" data-sim-chart="current" aria-pressed="' + (mode === "current" ? "true" : "false") + '">Arus</button>',
      '      <button type="button" class="mini-pill' + (mode === "voltage" ? " is-active" : "") + '" data-sim-chart="voltage" aria-pressed="' + (mode === "voltage" ? "true" : "false") + '">Tegangan</button>',
      "    </div>",
      "  </div>",
      '  <div class="sim-chart-bars">' + bars.join("") + "</div>",
      "</div>"
    ].join("\n");

    restoreFocusSelector(slot, chartFocus);
  }

  function sliderRowHtml(key, labelHtml, value, min, max, unit, ariaName) {
    return [
      '<div class="sim-inline-slider">',
      '  <label for="sim-slider-' + key + '" class="sim-s-label">' +
        "<span>" + labelHtml + "</span>" +
        '<strong id="sim-badge-' + key + '" class="sim-s-badge">' + value + " " + unit + "</strong>" +
        "</label>",
      '  <button type="button" class="btn sim-ui-btn sim-step-btn" data-sim-step="' + key + ':-1" aria-label="Kurangi ' + esc(ariaName) + '">−</button>',
      '  <input type="range" id="sim-slider-' + key + '" data-sim-slider="' + key + '" min="' + min + '" max="' + max + '" step="1" value="' + value + '">',
      '  <button type="button" class="btn sim-ui-btn sim-step-btn" data-sim-step="' + key + ':1" aria-label="Tambah ' + esc(ariaName) + '">+</button>',
      "</div>"
    ].join("\n");
  }

  function renderControls() {
    var slot = document.getElementById("sim-controls-slot");
    if (!slot) return;
    var s = simState;
    var ctrlFocus = getFocusSelector(slot);

    slot.innerHTML = [
      '<div class="sim-ctrl-stack">',

      '  <div class="sim-ctrl-group">',
      '    <div class="sim-ctrl-title">Topologi Rangkaian</div>',
      '    <div class="sim-btn-row cols-3" role="group" aria-label="Pilih topologi">',
      '      <button type="button" class="btn sim-ui-btn' + (s.topology === "series" ? " is-active" : "") + '" data-sim-topo="series" aria-pressed="' + (s.topology === "series" ? "true" : "false") + '">Seri</button>',
      '      <button type="button" class="btn sim-ui-btn' + (s.topology === "parallel" ? " is-active" : "") + '" data-sim-topo="parallel" aria-pressed="' + (s.topology === "parallel" ? "true" : "false") + '">Paralel</button>',
      '      <button type="button" class="btn sim-ui-btn' + (s.topology === "mixed" ? " is-active" : "") + '" data-sim-topo="mixed" aria-pressed="' + (s.topology === "mixed" ? "true" : "false") + '">Campuran</button>',
      "    </div>",
      "  </div>",

      '  <div class="sim-ctrl-group">',
      '    <div class="sim-ctrl-title">Skenario Cepat</div>',
      '    <div class="sim-btn-row cols-3">',
      '      <button type="button" class="btn sim-ui-btn sim-preset-btn" data-sim-preset="s1">1. Identik</button>',
      '      <button type="button" class="btn sim-ui-btn sim-preset-btn" data-sim-preset="s2">2. Berbeda</button>',
      '      <button type="button" class="btn sim-ui-btn sim-preset-btn" data-sim-preset="s3">3. Putus R<sub>2</sub></button>',
      "    </div>",
      "  </div>",

      '  <div class="sim-ctrl-group sim-sliders-box">',
      '    <div class="sim-ctrl-title">Atur Tegangan &amp; Hambatan</div>',
      sliderRowHtml("voltage", "V", s.voltage, V_MIN, V_MAX, "V", "Tegangan sumber"),
      sliderRowHtml("r1", "R<sub>1</sub>", s.r1, R_MIN, R_MAX, "Ω", "Hambatan R1"),
      sliderRowHtml("r2", "R<sub>2</sub>", s.r2, R_MIN, R_MAX, "Ω", "Hambatan R2"),
      sliderRowHtml("r3", "R<sub>3</sub>", s.r3, R_MIN, R_MAX, "Ω", "Hambatan R3"),
      "  </div>",

      '  <div class="sim-ctrl-group">',
      '    <div class="sim-ctrl-title">Probe Voltmeter</div>',
      '    <div class="sim-btn-row cols-4" role="group" aria-label="Pilih titik ukur voltmeter">',
      '      <button type="button" class="btn sim-ui-btn sim-probe-btn' + (s.probeTarget === "source" ? " is-active-violet" : "") + '" data-sim-probe="source" aria-pressed="' + (s.probeTarget === "source" ? "true" : "false") + '">V<sub>s</sub></button>',
      '      <button type="button" class="btn sim-ui-btn sim-probe-btn' + (s.probeTarget === "1" ? " is-active-violet" : "") + '" data-sim-probe="1" aria-pressed="' + (s.probeTarget === "1" ? "true" : "false") + '">R<sub>1</sub></button>',
      '      <button type="button" class="btn sim-ui-btn sim-probe-btn' + (s.probeTarget === "2" ? " is-active-violet" : "") + '" data-sim-probe="2" aria-pressed="' + (s.probeTarget === "2" ? "true" : "false") + '">R<sub>2</sub></button>',
      '      <button type="button" class="btn sim-ui-btn sim-probe-btn' + (s.probeTarget === "3" ? " is-active-violet" : "") + '" data-sim-probe="3" aria-pressed="' + (s.probeTarget === "3" ? "true" : "false") + '">R<sub>3</sub></button>',
      "    </div>",
      "  </div>",

      '  <div class="sim-btn-row sim-actions-bottom">',
      '    <button type="button" class="btn sim-ui-btn is-success" data-sim-action="record">Catat ke LKPD</button>',
      '    <button type="button" class="btn sim-ui-btn is-danger-outline" data-sim-action="reset">Reset</button>',
      "  </div>",

      "</div>"
    ].join("\n");

    restoreFocusSelector(slot, ctrlFocus);
  }

  function updateVisualsOnly(options) {
    var opts = options || {};
    var m = computeMetrics(simState);

    buildCircuitDiagram(simState, m);
    renderToolbarAndFeedback(simState, m);
    renderMeters(m);
    renderBarChart(simState, m);
    syncAnimLoop();

    if (!opts.silent && m.warnLevel > lastWarnLevel) {
      playSfx("warning");
    }
    lastWarnLevel = m.warnLevel;
  }

  function renderAll(options) {
    if (!ensureWorkspaceStructure()) return;
    renderControls();
    updateVisualsOnly(options);
  }

  /* -------------------------------------------------------------------
     SNAPSHOT, PRESET, SLIDER & RESET
     ------------------------------------------------------------------- */
  function buildSnapshot() {
    var m = computeMetrics(simState);
    snapshotSeq += 1;

    var recTime = "";
    try {
      recTime = new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    } catch (err) {
      var now = new Date();
      recTime =
        ("0" + now.getHours()).slice(-2) + ":" +
        ("0" + now.getMinutes()).slice(-2) + ":" +
        ("0" + now.getSeconds()).slice(-2);
    }

    return {
      id: "obs_" + Date.now() + "_" + snapshotSeq,
      isManual: false,
      manualNote: "",
      recordedAt: recTime,
      topology: simState.topology,
      topologyLabel: topologyLabel(simState.topology),
      mainSwitch: simState.mainSwitch,
      voltage: simState.voltage,
      r1: simState.r1,
      r2: simState.r2,
      r3: simState.r3,
      active1: simState.active1,
      active2: simState.active2,
      active3: simState.active3,
      rTotal: m.rTotal === null ? null : roundNum(m.rTotal, 2),
      iTotal: roundNum(m.iTotal, 2),
      pTotal: roundNum(m.pTotal, 1),
      i1: roundNum(m.i1, 2),
      i2: roundNum(m.i2, 2),
      i3: roundNum(m.i3, 2),
      v1: m.v1 === null ? null : roundNum(m.v1, 2),
      v2: m.v2 === null ? null : roundNum(m.v2, 2),
      v3: m.v3 === null ? null : roundNum(m.v3, 2)
    };
  }

  function applyPreset(presetId) {
    simState.mainSwitch = true;
    if (presetId === "s1") {
      simState.voltage = 12;
      simState.r1 = 6;
      simState.r2 = 6;
      simState.r3 = 6;
      simState.active1 = true;
      simState.active2 = true;
      simState.active3 = true;
      notify("Skenario 1 aktif: beban identik (6 Ω, 6 Ω, 6 Ω; 12 V).", 2200);
    } else if (presetId === "s2") {
      simState.voltage = 12;
      simState.r1 = 3;
      simState.r2 = 6;
      simState.r3 = 12;
      simState.active1 = true;
      simState.active2 = true;
      simState.active3 = true;
      notify("Skenario 2 aktif: beban berbeda (3 Ω, 6 Ω, 12 Ω; 12 V).", 2200);
    } else if (presetId === "s3") {
      simState.active1 = true;
      simState.active2 = false;
      simState.active3 = true;
      notify("Skenario 3 aktif: beban R2 diputus pada topologi " + topologyLabel(simState.topology) + ".", 2400);
    } else {
      return;
    }
    saveState();
    playSfx("toggle");
    renderAll();
  }

  function setNumericParam(key, nextVal) {
    var min = key === "voltage" ? V_MIN : R_MIN;
    var max = key === "voltage" ? V_MAX : R_MAX;
    var unit = key === "voltage" ? "V" : "Ω";
    var clamped = clampInt(nextVal, min, max, simState[key]);
    if (clamped === simState[key]) return;

    simState[key] = clamped;
    saveState();

    var sliderEl = document.getElementById("sim-slider-" + key);
    if (sliderEl && sliderEl.value !== String(clamped)) {
      sliderEl.value = String(clamped);
    }
    var badgeEl = document.getElementById("sim-badge-" + key);
    if (badgeEl) {
      badgeEl.textContent = clamped + " " + unit;
    }

    updateVisualsOnly();
  }

  function handleToggleAction(targetEl) {
    if (targetEl.hasAttribute("data-sim-toggle-switch")) {
      simState.mainSwitch = !simState.mainSwitch;
      saveState();
      playSfx("toggle");
      updateVisualsOnly();
      return true;
    }

    if (targetEl.hasAttribute("data-sim-toggle-load")) {
      var idx = parseInt(targetEl.getAttribute("data-sim-toggle-load"), 10);
      if (idx === 1) simState.active1 = !simState.active1;
      else if (idx === 2) simState.active2 = !simState.active2;
      else if (idx === 3) simState.active3 = !simState.active3;
      else return false;

      saveState();
      playSfx("toggle");
      updateVisualsOnly();
      return true;
    }

    if (targetEl.hasAttribute("data-sim-probe")) {
      simState.probeTarget = normalizeProbe(targetEl.getAttribute("data-sim-probe"));
      saveState();
      playSfx("click");
      renderAll();
      return true;
    }

    return false;
  }

  function resetExperiment(skipModal) {
    function doReset() {
      simState = cloneState(DEFAULT_STATE);
      animTrackPhases = {};
      lastWarnLevel = 0;
      saveState();
      renderAll({ silent: true });
      playSfx("reset");
      notify("Simulasi direset ke kondisi awal.", 2000);
    }

    if (!skipModal && window.LabApp && typeof window.LabApp.showConfirmModal === "function") {
      window.LabApp.showConfirmModal({
        title: "Reset Eksperimen?",
        message: "Pengaturan topologi, tegangan, hambatan, dan sakelar akan dikembalikan ke awal. Data di LKPD tetap aman.",
        confirmText: "Ya, Reset",
        cancelText: "Batal",
        onConfirm: doReset
      });
    } else {
      doReset();
    }
  }

  /* -------------------------------------------------------------------
     BINDING EVENT (Aman Sentuh, Keyboard, SVG & Browser Lama)
     ------------------------------------------------------------------- */
  function bindEvents() {
    var screen = document.querySelector('[data-screen="simulasi"]');
    if (!screen) return;

    function handleSliderEvent(event) {
      var el = event.target;
      if (!el || !el.hasAttribute || !el.hasAttribute("data-sim-slider")) return;
      var key = el.getAttribute("data-sim-slider");
      if (key === "voltage" || key === "r1" || key === "r2" || key === "r3") {
        setNumericParam(key, el.value);
      }
    }

    screen.addEventListener("input", handleSliderEvent);
    screen.addEventListener("change", handleSliderEvent);

    screen.addEventListener("click", function (event) {
      var viewBtn = findClosest(event.target, "[data-sim-view]");
      if (viewBtn && !viewBtn.disabled) {
        var nextView = viewBtn.getAttribute("data-sim-view") === "diagram" ? "diagram" : "real";
        if (nextView !== simState.viewMode) {
          simState.viewMode = nextView;
          saveState();
          playSfx("toggle");
          updateVisualsOnly({ silent: true });
        }
        return;
      }

      var svgInteractive = findClosest(
        event.target,
        "[data-sim-toggle-switch], [data-sim-toggle-load], [data-sim-probe]"
      );
      if (svgInteractive && !svgInteractive.disabled) {
        handleToggleAction(svgInteractive);
        return;
      }

      var topoBtn = findClosest(event.target, "[data-sim-topo]");
      if (topoBtn && !topoBtn.disabled) {
        var nextTopo = normalizeTopology(topoBtn.getAttribute("data-sim-topo"));
        if (nextTopo !== simState.topology) {
          simState.topology = nextTopo;
          saveState();
          playSfx("toggle");
          renderAll();
        }
        return;
      }

      if (findClosest(event.target, "[data-sim-toggle-type]")) {
        simState.loadType = simState.loadType === "lamp" ? "resistor" : "lamp";
        saveState();
        playSfx("toggle");
        renderAll();
        return;
      }

      if (findClosest(event.target, "[data-sim-toggle-flow]")) {
        simState.flowMode = simState.flowMode === "conventional" ? "electron" : "conventional";
        saveState();
        playSfx("toggle");
        updateVisualsOnly({ silent: true });
        return;
      }

      var presetBtn = findClosest(event.target, "[data-sim-preset]");
      if (presetBtn && !presetBtn.disabled) {
        applyPreset(presetBtn.getAttribute("data-sim-preset"));
        return;
      }

      var stepBtn = findClosest(event.target, "[data-sim-step]");
      if (stepBtn && !stepBtn.disabled) {
        var parts = String(stepBtn.getAttribute("data-sim-step")).split(":");
        var key = parts[0];
        var delta = parseInt(parts[1], 10);
        if ((key === "voltage" || key === "r1" || key === "r2" || key === "r3") && !isNaN(delta)) {
          setNumericParam(key, simState[key] + delta);
          playSfx("click");
        }
        return;
      }

      var chartBtn = findClosest(event.target, "[data-sim-chart]");
      if (chartBtn && !chartBtn.disabled) {
        simState.chartMode = normalizeChartMode(chartBtn.getAttribute("data-sim-chart"));
        saveState();
        playSfx("click");
        renderBarChart(simState, computeMetrics(simState));
        return;
      }

      var actBtn = findClosest(event.target, "[data-sim-action]");
      if (actBtn && !actBtn.disabled) {
        var act = actBtn.getAttribute("data-sim-action");
        if (act === "record") {
          if (window.LabLkpd && typeof window.LabLkpd.addRecord === "function") {
            window.LabLkpd.addRecord(buildSnapshot());
          } else {
            notify("Modul LKPD belum siap. Coba muat ulang halaman.", 2400);
          }
        } else if (act === "reset") {
          resetExperiment(false);
        }
      }
    });

    screen.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
      var el = event.target;
      if (!el || !el.tagName) return;
      var tag = el.tagName.toLowerCase();
      if (tag === "button" || tag === "input" || tag === "select") return;
      if (
        el.hasAttribute("data-sim-toggle-switch") ||
        el.hasAttribute("data-sim-toggle-load") ||
        el.hasAttribute("data-sim-probe")
      ) {
        event.preventDefault();
        handleToggleAction(el);
      }
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stopAnimLoop();
      else syncAnimLoop();
    });

    if (typeof window.matchMedia === "function") {
      try {
        reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === "function") {
          reducedMotionQuery.addEventListener("change", syncAnimLoop);
        } else if (reducedMotionQuery && typeof reducedMotionQuery.addListener === "function") {
          reducedMotionQuery.addListener(syncAnimLoop);
        }
      } catch (err) {
        reducedMotionQuery = null;
      }
    }

    if (window.LabApp && typeof window.LabApp.onStepChange === "function") {
      window.LabApp.onStepChange(function (stepId) {
        currentStepId = stepId;
        if (stepId === "simulasi") updateVisualsOnly({ silent: true });
        else stopAnimLoop();
      });
    }
  }

  window.LabSimulation = {
    getSnapshot: buildSnapshot,
    getState: function () { return cloneState(simState); },
    getMetrics: function () { return computeMetrics(simState); },
    applyPreset: applyPreset,
    reset: function () { resetExperiment(true); },
    render: function () { renderAll({ silent: true }); }
  };

  function init() {
    loadState();
    if (window.LabApp && typeof window.LabApp.getState === "function" && window.LabApp.STEPS) {
      var st = window.LabApp.getState();
      var stepObj = window.LabApp.STEPS[st.currentStepIndex];
      if (stepObj && stepObj.id) currentStepId = stepObj.id;
    }
    lastWarnLevel = computeMetrics(simState).warnLevel;
    renderAll({ silent: true });
    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
