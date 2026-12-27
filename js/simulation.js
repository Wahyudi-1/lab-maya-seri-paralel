/* =====================================================================
   Lab Maya: Rangkaian Listrik Seri dan Paralel
   Engine Simulasi Inti (js/simulation.js)
   - Visual papan praktikum realistis: catu daya DC, sakelar pisau,
     resistor berkode warna Ω, lampu pijar berpijar, simpul kuningan
   - ViewBox 680x318 anti-overlap pada ketiga topologi (Seri/Paralel/Campuran)
   - Slider inline 1 baris: semua tombol >= 44px muat penuh di layar 16:9
   - 100% Offline, Aman Iframe Sandbox, ES5 murni (Chrome 64+ / Safari 12+)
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

  var DEFAULT_STATE = {
    topology: "series",
    loadType: "lamp",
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
  var animPhase = 0;
  var animTracks = [];
  var currentStepId = "cover";
  var reducedMotionQuery = null;

  /* -------------------------------------------------------------------
     UTILITAS UMUM, SANITASI & PENYIMPANAN
     ------------------------------------------------------------------- */
  function cloneState(src) {
    return {
      topology: normalizeTopology(src.topology),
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
    return Math.round(val * factor) / factor;
  }

  function fmt(val, digits) {
    if (val === null || val === undefined || isNaN(val)) return "—";
    if (!isFinite(val)) return "∞";
    var d = typeof digits === "number" ? digits : 2;
    return Number(val).toFixed(d).replace(".", ",");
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

  /* 4-gelang warna resistor realistis untuk nilai 2-20 Ohm */
  function getResistorBands(ohm) {
    var val = clampInt(ohm, R_MIN, R_MAX, 6);
    var d1, d2, multColor;
    if (val < 10) {
      d1 = val;
      d2 = 0;
      multColor = "#ca8a04"; /* x0,1 emas */
    } else {
      d1 = Math.floor(val / 10);
      d2 = val % 10;
      multColor = "#1e293b"; /* x1 hitam */
    }
    return [
      RESISTOR_COLORS[d1],
      RESISTOR_COLORS[d2],
      multColor,
      "#d97706" /* toleransi emas */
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
      m.openReason = "Sakelar utama OFF. Tidak ada arus mengalir ke beban.";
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
        if (!a1) brokenSer.push("R₁");
        if (!a2) brokenSer.push("R₂");
        if (!a3) brokenSer.push("R₃");
        m.openReason =
          "Rangkaian seri terbuka (" +
          brokenSer.join(", ") +
          " putus). Arus berhenti (0 A) sehingga semua beban padam.";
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
        m.openReason =
          "Semua cabang paralel putus. Tidak ada jalur arus dari sumber.";
      } else {
        m.rTotal = 1 / gSum;
        m.i1 = a1 ? V / r1 : 0;
        m.i2 = a2 ? V / r2 : 0;
        m.i3 = a3 ? V / r3 : 0;
        m.iTotal = m.i1 + m.i2 + m.i3;
        var brokenPar = [];
        if (!a1) brokenPar.push("R₁");
        if (!a2) brokenPar.push("R₂");
        if (!a3) brokenPar.push("R₃");
        if (brokenPar.length) {
          m.openReason =
            brokenPar.join(", ") +
            " putus, cabang aktif lain tetap bekerja pada tegangan penuh " +
            fmt(V, 0) +
            " V.";
        }
      }
    } else {
      if (!a1) {
        m.isOpenCircuit = true;
        m.openReason =
          "R₁ berada di jalur utama dan sedang putus, seluruh rangkaian terbuka.";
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
          m.openReason =
            "Kedua cabang paralel (R₂ & R₃) putus, arus jalur utama berhenti.";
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
              "R₂ putus: R₁ & R₃ tersusun seri murni (R_tot = " +
              fmt(m.rTotal, 2) +
              " Ω).";
          } else if (a2 && !a3) {
            m.openReason =
              "R₃ putus: R₁ & R₂ tersusun seri murni (R_tot = " +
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
      m.probeLabel = s.loadType === "lamp" ? "Lampu L₁" : "Resistor R₁";
      m.probeVoltage = m.v1;
    } else if (s.probeTarget === "2") {
      m.probeLabel = s.loadType === "lamp" ? "Lampu L₂" : "Resistor R₂";
      m.probeVoltage = m.v2;
    } else if (s.probeTarget === "3") {
      m.probeLabel = s.loadType === "lamp" ? "Lampu L₃" : "Resistor R₃";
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
        " A ≥ 8 A)! Pada instalasi nyata, berisiko memutus sekering atau memanaskan kabel.";
    } else if (m.iTotal >= WARN_HIGH) {
      m.warnLevel = 1;
      m.warnText =
        "Perhatian: arus tinggi (" +
        fmt(m.iTotal, 2) +
        " A ≥ 4 A). Amati kenaikan daya disipasi total pada sumber.";
    }

    if (m.pTotal > 0.0001) {
      var prefix = s.loadType === "lamp" ? "L" : "R";
      var subs = ["₁", "₂", "₃"];
      var ps = [m.p1, m.p2, m.p3];
      var maxP = Math.max(ps[0], ps[1], ps[2]);
      var winners = [];
      var k;
      for (k = 0; k < 3; k++) {
        if (ps[k] > 0 && Math.abs(ps[k] - maxP) < 0.02) {
          winners.push(prefix + subs[k]);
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
     PENYIAPAN KONTAINER DOM AMAN (IDEMPOTENT)
     ------------------------------------------------------------------- */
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

    if (!boardCol.getAttribute("data-sim-mounted")) {
      boardCol.setAttribute("data-sim-mounted", "1");
      boardCol.innerHTML = [
        '<div id="sim-status-bar" class="sim-board-status-bar">',
        '  <div id="sim-topo-chip-slot" class="sim-topo-chips"></div>',
        '  <div id="sim-flow-legend-slot" class="sim-flow-legend"></div>',
        "</div>",
        '<div class="sim-board-frame">',
        '  <div class="circuit-canvas-wrap" role="region" aria-label="Papan simulasi rangkaian listrik interaktif"></div>',
        '  <div class="sim-canvas-hint">Ketuk langsung <strong>sakelar</strong>, <strong>beban (R/L)</strong>, <strong>baterai</strong>, atau tombol <strong>V</strong> untuk berinteraksi</div>',
        "</div>",
        '<div id="sim-feedback-banner" role="status" aria-live="polite"></div>',
        '<div id="sim-meters-slot"></div>',
        '<div id="sim-chart-slot"></div>'
      ].join("\n");
    }

    return true;
  }

  /* -------------------------------------------------------------------
     KOMPONEN SVG REALISTIS (BEBAN, SIMPUL, CATU DAYA, SAKELAR PISAU)
     ------------------------------------------------------------------- */
  function buildBindingNodeSvg(cx, cy) {
    return (
      '<circle cx="' +
      cx +
      '" cy="' +
      cy +
      '" r="6" fill="url(#sim-metal-grad)" stroke="#0f172a" stroke-width="1.4"/>' +
      '<circle cx="' +
      (cx - 1.4) +
      '" cy="' +
      (cy - 1.4) +
      '" r="1.8" fill="#fef9c3" opacity="0.85"/>'
    );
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
    var isLamp = simState.loadType === "lamp";
    var isProbed = simState.probeTarget === String(idx);
    var sub = idx === 1 ? "1" : idx === 2 ? "2" : "3";
    var code = (isLamp ? "L" : "R") + sub;
    var bright = active && simState.mainSwitch ? brightnessRatio(power) : 0;

    var ariaText =
      (isLamp ? "Lampu L" : "Resistor R") +
      idx +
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
        (active ? "false" : "true") +
        '">'
    );

    /* Area ketuk lebar & highlight hover/focus */
    out.push(
      '<rect class="hotspot-ring" x="' +
        (x - 32) +
        '" y="' +
        (y - 30) +
        '" width="64" height="60" rx="12" fill="' +
        (isProbed ? "rgba(124,58,237,0.10)" : "rgba(255,255,255,0.01)") +
        '" stroke="' +
        (isProbed ? "#7c3aed" : "transparent") +
        '" stroke-width="2" stroke-dasharray="' +
        (isProbed ? "5 3" : "none") +
        '"/>'
    );

    if (isLamp) {
      if (bright > 0.02) {
        var glowR = Math.round(24 + bright * 30);
        var glowOpacity = (0.3 + bright * 0.65).toFixed(2);
        out.push(
          '<circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="' +
            glowR +
            '" fill="url(#sim-bulb-glow)" opacity="' +
            glowOpacity +
            '"/>'
        );
        if (bright >= 0.22) {
          var rayCount = 8;
          var rInner = 21;
          var rOuter = Math.round(25 + bright * 12);
          var rayAlpha = Math.min(0.95, 0.35 + bright * 0.6).toFixed(2);
          var ri;
          for (ri = 0; ri < rayCount; ri++) {
            var ang = (ri * Math.PI * 2) / rayCount;
            out.push(
              '<line x1="' +
                (x + Math.cos(ang) * rInner).toFixed(1) +
                '" y1="' +
                (y + Math.sin(ang) * rInner).toFixed(1) +
                '" x2="' +
                (x + Math.cos(ang) * rOuter).toFixed(1) +
                '" y2="' +
                (y + Math.sin(ang) * rOuter).toFixed(1) +
                '" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" opacity="' +
                rayAlpha +
                '"/>'
            );
          }
        }
      }

      /* Dudukan fitting logam (socket) di sisi belakang bohlam */
      out.push(
        '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="20" fill="#cbd5e1" stroke="#475569" stroke-width="1.6"/>'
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
        '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="16.5" fill="' +
          bulbFill +
          '" stroke="' +
          bulbStroke +
          '" stroke-width="2.4"/>'
      );
      /* Kilau kaca bohlam */
      out.push(
        '<ellipse cx="' +
          (x - 6) +
          '" cy="' +
          (y - 7) +
          '" rx="5" ry="3" transform="rotate(-35 ' +
          (x - 6) +
          " " +
          (y - 7) +
          ')" fill="#ffffff" opacity="0.72"/>'
      );

      if (active) {
        out.push(
          '<path d="M ' +
            (x - 9) +
            " " +
            (y + 4) +
            " L " +
            (x - 5) +
            " " +
            (y - 6) +
            " L " +
            x +
            " " +
            (y + 5) +
            " L " +
            (x + 5) +
            " " +
            (y - 6) +
            " L " +
            (x + 9) +
            " " +
            (y + 4) +
            '" fill="none" stroke="' +
            filStroke +
            '" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'
        );
      } else {
        out.push(
          '<path d="M ' +
            (x - 8) +
            " " +
            (y - 8) +
            " L " +
            (x + 8) +
            " " +
            (y + 8) +
            " M " +
            (x + 8) +
            " " +
            (y - 8) +
            " L " +
            (x - 8) +
            " " +
            (y + 8) +
            '" stroke="#dc2626" stroke-width="3.2" stroke-linecap="round"/>'
        );
      }
    } else {
      /* Resistor keramik realistis dengan 4 gelang warna Ω */
      var bands = getResistorBands(resistance);
      if (vertical) {
        /* Kaki kawat logam */
        out.push(
          '<line x1="' +
            x +
            '" y1="' +
            (y - 29) +
            '" x2="' +
            x +
            '" y2="' +
            (y + 29) +
            '" stroke="' +
            (active ? "#94a3b8" : "#dc2626") +
            '" stroke-width="4.5" stroke-linecap="round"/>'
        );
        if (active) {
          out.push(
            '<rect x="' +
              (x - 12.5) +
              '" y="' +
              (y - 23) +
              '" width="25" height="46" rx="9" fill="url(#sim-res-v)" stroke="#92400e" stroke-width="1.8"/>'
          );
          out.push(
            '<rect x="' + (x - 11.5) + '" y="' + (y - 16) + '" width="23" height="4.5" fill="' + bands[0] + '"/>' +
            '<rect x="' + (x - 11.5) + '" y="' + (y - 7.5) + '" width="23" height="4.5" fill="' + bands[1] + '"/>' +
            '<rect x="' + (x - 11.5) + '" y="' + (y + 1) + '" width="23" height="4.5" fill="' + bands[2] + '"/>' +
            '<rect x="' + (x - 11.5) + '" y="' + (y + 11.5) + '" width="23" height="4" fill="' + bands[3] + '"/>'
          );
          /* Kilau permukaan silinder */
          out.push(
            '<rect x="' +
              (x - 8.5) +
              '" y="' +
              (y - 20) +
              '" width="4" height="40" rx="2" fill="#ffffff" opacity="0.34"/>'
          );
          if (bright > 0.35) {
            out.push(
              '<rect x="' +
                (x - 14) +
                '" y="' +
                (y - 25) +
                '" width="28" height="50" rx="10" fill="none" stroke="#f59e0b" stroke-width="2.5" opacity="' +
                Math.min(0.9, bright).toFixed(2) +
                '"/>'
            );
          }
        } else {
          out.push(
            '<rect x="' +
              (x - 14) +
              '" y="' +
              (y - 16) +
              '" width="28" height="32" rx="8" fill="#fef2f2" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/>' +
              '<path d="M ' +
              (x - 8) +
              " " +
              (y - 8) +
              " L " +
              (x + 8) +
              " " +
              (y + 8) +
              " M " +
              (x + 8) +
              " " +
              (y - 8) +
              " L " +
              (x - 8) +
              " " +
              (y + 8) +
              '" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
          );
        }
      } else {
        out.push(
          '<line x1="' +
            (x - 29) +
            '" y1="' +
            y +
            '" x2="' +
            (x + 29) +
            '" y2="' +
            y +
            '" stroke="' +
            (active ? "#94a3b8" : "#dc2626") +
            '" stroke-width="4.5" stroke-linecap="round"/>'
        );
        if (active) {
          out.push(
            '<rect x="' +
              (x - 23) +
              '" y="' +
              (y - 12.5) +
              '" width="46" height="25" rx="9" fill="url(#sim-res-h)" stroke="#92400e" stroke-width="1.8"/>'
          );
          out.push(
            '<rect x="' + (x - 16) + '" y="' + (y - 11.5) + '" width="4.5" height="23" fill="' + bands[0] + '"/>' +
            '<rect x="' + (x - 7.5) + '" y="' + (y - 11.5) + '" width="4.5" height="23" fill="' + bands[1] + '"/>' +
            '<rect x="' + (x + 1) + '" y="' + (y - 11.5) + '" width="4.5" height="23" fill="' + bands[2] + '"/>' +
            '<rect x="' + (x + 11.5) + '" y="' + (y - 11.5) + '" width="4" height="23" fill="' + bands[3] + '"/>'
          );
          out.push(
            '<rect x="' +
              (x - 20) +
              '" y="' +
              (y - 8.5) +
              '" width="40" height="4" rx="2" fill="#ffffff" opacity="0.34"/>'
          );
          if (bright > 0.35) {
            out.push(
              '<rect x="' +
                (x - 25) +
                '" y="' +
                (y - 14) +
                '" width="50" height="28" rx="10" fill="none" stroke="#f59e0b" stroke-width="2.5" opacity="' +
                Math.min(0.9, bright).toFixed(2) +
                '"/>'
            );
          }
        } else {
          out.push(
            '<rect x="' +
              (x - 16) +
              '" y="' +
              (y - 14) +
              '" width="32" height="28" rx="8" fill="#fef2f2" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/>' +
              '<path d="M ' +
              (x - 8) +
              " " +
              (y - 8) +
              " L " +
              (x + 8) +
              " " +
              (y + 8) +
              " M " +
              (x + 8) +
              " " +
              (y - 8) +
              " L " +
              (x - 8) +
              " " +
              (y + 8) +
              '" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
          );
        }
      }
    }

    /* Label anti-overlap: posisi horizontal vs vertikal terukur presisi */
    if (!vertical) {
      /* Label nama tepat di atas beban (y-24), jauh di bawah probe V (y-52) */
      out.push(
        '<text x="' +
          x +
          '" y="' +
          (y - 24) +
          '" text-anchor="middle" fill="#0f172a" font-family="system-ui,sans-serif" font-size="12.5" font-weight="800">' +
          (isLamp ? "L" : "R") +
          '<tspan dy="3" font-size="9.5">' +
          sub +
          '</tspan><tspan dy="-3" fill="#0369a1"> ' +
          resistance +
          " Ω</tspan></text>"
      );

      if (active) {
        out.push(
          '<rect x="' +
            (x - 52) +
            '" y="' +
            (y + 22) +
            '" width="104" height="34" rx="7" fill="#ffffff" fill-opacity="0.92" stroke="#e2e8f0" stroke-width="1"/>' +
            '<text x="' +
            x +
            '" y="' +
            (y + 36) +
            '" text-anchor="middle" fill="#0f766e" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11" font-weight="800">' +
            fmt(current, 2) +
            " A · " +
            fmt(power, 1) +
            " W</text>" +
            '<text x="' +
            x +
            '" y="' +
            (y + 50) +
            '" text-anchor="middle" fill="#6d28d9" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10.5" font-weight="800">' +
            (voltage === null ? "V = —" : fmt(voltage, 2) + " V") +
            "</text>"
        );
      } else {
        out.push(
          '<rect x="' +
            (x - 42) +
            '" y="' +
            (y + 24) +
            '" width="84" height="22" rx="6" fill="#fef2f2" stroke="#fca5a5" stroke-width="1"/>' +
            '<text x="' +
            x +
            '" y="' +
            (y + 39) +
            '" text-anchor="middle" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="10.5" font-weight="900">PUTUS</text>'
        );
      }
    } else {
      /* Label vertikal ringkas (lebar max ~62px) di sebelah kanan beban */
      var lx = x + 26;
      out.push(
        '<text x="' +
          lx +
          '" y="' +
          (y - 17) +
          '" text-anchor="start" fill="#0f172a" font-family="system-ui,sans-serif" font-size="12.5" font-weight="800">' +
          (isLamp ? "L" : "R") +
          '<tspan dy="3" font-size="9.5">' +
          sub +
          '</tspan><tspan dy="-3" fill="#0369a1"> ' +
          resistance +
          " Ω</tspan></text>"
      );

      if (active) {
        out.push(
          '<rect x="' +
            (lx - 4) +
            '" y="' +
            (y - 9) +
            '" width="66" height="46" rx="7" fill="#ffffff" fill-opacity="0.93" stroke="#e2e8f0" stroke-width="1"/>' +
            '<text x="' +
            lx +
            '" y="' +
            (y + 5) +
            '" text-anchor="start" fill="#0f766e" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11" font-weight="800">' +
            fmt(current, 2) +
            " A</text>" +
            '<text x="' +
            lx +
            '" y="' +
            (y + 19) +
            '" text-anchor="start" fill="#b45309" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11" font-weight="800">' +
            fmt(power, 1) +
            " W</text>" +
            '<text x="' +
            lx +
            '" y="' +
            (y + 32) +
            '" text-anchor="start" fill="#6d28d9" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10.5" font-weight="800">' +
            (voltage === null ? "V = —" : fmt(voltage, 2) + " V") +
            "</text>"
        );
      } else {
        out.push(
          '<rect x="' +
            (lx - 3) +
            '" y="' +
            (y - 5) +
            '" width="56" height="22" rx="6" fill="#fef2f2" stroke="#fca5a5" stroke-width="1"/>' +
            '<text x="' +
            (lx + 25) +
            '" y="' +
            (y + 10) +
            '" text-anchor="middle" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="10" font-weight="900">PUTUS</text>'
        );
      }
    }

    out.push("</g>");

    /* Tombol Probe Voltmeter (V) — jarak bersih dari label & beban */
    var px = vertical ? x - 34 : x;
    var py = vertical ? y : y - 54;
    out.push(
      '<g class="svg-hotspot" data-sim-probe="' +
        idx +
        '" role="button" tabindex="0" aria-label="Ukur tegangan pada ' +
        esc(code) +
        '" aria-pressed="' +
        (isProbed ? "true" : "false") +
        '">' +
        '<circle class="hotspot-ring" cx="' +
        px +
        '" cy="' +
        py +
        '" r="15" fill="transparent"/>' +
        '<circle cx="' +
        px +
        '" cy="' +
        py +
        '" r="12.5" fill="' +
        (isProbed ? "#7c3aed" : "#ffffff") +
        '" stroke="#7c3aed" stroke-width="2.2"/>' +
        '<text x="' +
        px +
        '" y="' +
        (py + 4) +
        '" text-anchor="middle" fill="' +
        (isProbed ? "#ffffff" : "#6d28d9") +
        '" font-family="system-ui,sans-serif" font-size="11.5" font-weight="900">V</text>' +
        "</g>"
    );

    return out.join("\n");
  }

  function buildTrackDefs(s, m) {
    var tracks = [];
    if (!s.mainSwitch) return tracks;

    if (s.topology === "series") {
      if (m.iTotal > 0) {
        tracks.push({
          pts: [
            [108, 148],
            [108, 92],
            [606, 92],
            [606, 244],
            [108, 244],
            [108, 200]
          ],
          current: m.iTotal,
          count: 15
        });
      }
    } else if (s.topology === "parallel") {
      if (m.iTotal > 0) {
        tracks.push({
          pts: [
            [108, 148],
            [108, 92],
            [248, 92]
          ],
          current: m.iTotal,
          count: 5
        });
        tracks.push({
          pts: [
            [248, 244],
            [108, 244],
            [108, 200]
          ],
          current: m.iTotal,
          count: 5
        });
      }
      if (m.i2 + m.i3 > 0) {
        tracks.push({
          pts: [
            [248, 92],
            [404, 92]
          ],
          current: m.i2 + m.i3,
          count: 4
        });
        tracks.push({
          pts: [
            [404, 244],
            [248, 244]
          ],
          current: m.i2 + m.i3,
          count: 4
        });
      }
      if (m.i3 > 0) {
        tracks.push({
          pts: [
            [404, 92],
            [560, 92],
            [560, 244],
            [404, 244]
          ],
          current: m.i3,
          count: 8
        });
      }
      if (m.i1 > 0) {
        tracks.push({
          pts: [
            [248, 92],
            [248, 244]
          ],
          current: m.i1,
          count: 4
        });
      }
      if (m.i2 > 0) {
        tracks.push({
          pts: [
            [404, 92],
            [404, 244]
          ],
          current: m.i2,
          count: 4
        });
      }
    } else {
      /* Mixed: R1 seri terhadap paralel (R2 || R3) */
      if (m.iTotal > 0) {
        tracks.push({
          pts: [
            [108, 148],
            [108, 92],
            [378, 92]
          ],
          current: m.iTotal,
          count: 7
        });
        tracks.push({
          pts: [
            [378, 244],
            [108, 244],
            [108, 200]
          ],
          current: m.iTotal,
          count: 7
        });
      }
      if (m.i2 > 0) {
        tracks.push({
          pts: [
            [378, 92],
            [378, 244]
          ],
          current: m.i2,
          count: 4
        });
      }
      if (m.i3 > 0) {
        tracks.push({
          pts: [
            [378, 92],
            [538, 92],
            [538, 244],
            [378, 244]
          ],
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

  function buildWireSegmentSvg(d, isActive) {
    var outer = isActive ? "#1e293b" : "#94a3b8";
    var inner = isActive ? "#475569" : "#cbd5e1";
    return (
      '<path d="' +
      d +
      '" fill="none" stroke="' +
      outer +
      '" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round"' +
      (isActive ? "" : ' stroke-dasharray="7 5"') +
      "/>" +
      '<path d="' +
      d +
      '" fill="none" stroke="' +
      inner +
      '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"' +
      (isActive ? "" : ' opacity="0.45"') +
      "/>"
    );
  }

  function buildCircuitDiagram(s, m) {
    var wrap = document.querySelector(".circuit-canvas-wrap");
    if (!wrap) return;

    var focusedSelector = null;
    var activeEl = document.activeElement;
    if (activeEl && wrap.contains(activeEl)) {
      if (activeEl.hasAttribute("data-sim-toggle-switch")) {
        focusedSelector = "[data-sim-toggle-switch]";
      } else if (activeEl.hasAttribute("data-sim-toggle-load")) {
        focusedSelector =
          '[data-sim-toggle-load="' +
          activeEl.getAttribute("data-sim-toggle-load") +
          '"]';
      } else if (activeEl.hasAttribute("data-sim-probe")) {
        focusedSelector =
          '[data-sim-probe="' +
          activeEl.getAttribute("data-sim-probe") +
          '"]';
      }
    }

    var isElectron = s.flowMode === "electron";
    var dotColor = isElectron ? "#8b5cf6" : "#0ea5e9";
    var tracks = buildTrackDefs(s, m);

    var svg = [];
    svg.push(
      '<svg class="sim-board-svg" viewBox="0 0 680 318" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Diagram interaktif rangkaian ' +
        esc(topologyLabel(s.topology)) +
        '">'
    );
    svg.push(
      "<defs>" +
        '<linearGradient id="sim-board-grad" x1="0%" y1="0%" x2="0%" y2="100%">' +
        '<stop offset="0%" stop-color="#f8fafc"/>' +
        '<stop offset="100%" stop-color="#f1f5f9"/>' +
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
        '<pattern id="sim-grid" width="20" height="20" patternUnits="userSpaceOnUse">' +
        '<path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(100,116,139,0.14)" stroke-width="1"/>' +
        "</pattern>" +
        "</defs>"
    );

    /* Papan praktikum (Workbench) dengan 4 baut sudut halus */
    svg.push(
      '<rect x="6" y="6" width="668" height="306" rx="14" fill="url(#sim-board-grad)" stroke="#cbd5e1" stroke-width="1.6"/>' +
        '<rect x="6" y="6" width="668" height="306" rx="14" fill="url(#sim-grid)"/>' +
        '<circle cx="20" cy="20" r="4" fill="#cbd5e1" stroke="#94a3b8" stroke-width="1"/>' +
        '<circle cx="660" cy="20" r="4" fill="#cbd5e1" stroke="#94a3b8" stroke-width="1"/>' +
        '<circle cx="20" cy="298" r="4" fill="#cbd5e1" stroke="#94a3b8" stroke-width="1"/>' +
        '<circle cx="660" cy="298" r="4" fill="#cbd5e1" stroke="#94a3b8" stroke-width="1"/>'
    );

    /* Jalur kabel dasar sesuai topologi + kotak blok paralel di posisi aman */
    var mainEnergized = !m.isOpenCircuit;
    if (s.topology === "series") {
      svg.push(
        buildWireSegmentSvg(
          "M 108 148 L 108 92 L 606 92 L 606 244 L 108 244 L 108 200",
          mainEnergized
        )
      );
    } else if (s.topology === "parallel") {
      svg.push(
        buildWireSegmentSvg(
          "M 108 148 L 108 92 L 560 92 M 560 244 L 108 244 L 108 200",
          mainEnergized
        )
      );
      svg.push(
        buildWireSegmentSvg(
          "M 248 92 L 248 244",
          s.mainSwitch && s.active1
        )
      );
      svg.push(
        buildWireSegmentSvg(
          "M 404 92 L 404 244",
          s.mainSwitch && s.active2
        )
      );
      svg.push(
        buildWireSegmentSvg(
          "M 560 92 L 560 244",
          s.mainSwitch && s.active3
        )
      );
    } else {
      /* Mixed: Kotak pembungkus blok paralel di luar garis kabel & label */
      svg.push(
        '<rect x="314" y="106" width="336" height="124" rx="12" fill="#e0f2fe" fill-opacity="0.34" stroke="#0284c7" stroke-width="1.6" stroke-dasharray="6 4"/>' +
          '<rect x="412" y="59" width="144" height="22" rx="11" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.3"/>' +
          '<text x="484" y="74" text-anchor="middle" fill="#0369a1" font-family="system-ui,sans-serif" font-size="11" font-weight="800">Blok paralel R₂ ∥ R₃</text>'
      );
      svg.push(
        buildWireSegmentSvg(
          "M 108 148 L 108 92 L 538 92 M 538 244 L 108 244 L 108 200",
          mainEnergized
        )
      );
      svg.push(
        buildWireSegmentSvg(
          "M 378 92 L 378 244",
          s.mainSwitch && s.active2 && s.active1
        )
      );
      svg.push(
        buildWireSegmentSvg(
          "M 538 92 L 538 244",
          s.mainSwitch && s.active3 && s.active1
        )
      );
    }

    /* Layer partikel arus listrik (cx/cy dimutasi RAF) */
    svg.push('<g id="sim-particles-layer" aria-hidden="true">');
    var ti, pi;
    for (ti = 0; ti < tracks.length; ti++) {
      var tr = tracks[ti];
      var lengths = [];
      var totalLen = 0;
      for (pi = 0; pi < tr.pts.length - 1; pi++) {
        var dx = tr.pts[pi + 1][0] - tr.pts[pi][0];
        var dy = tr.pts[pi + 1][1] - tr.pts[pi][1];
        var seg = Math.sqrt(dx * dx + dy * dy);
        lengths.push(seg);
        totalLen += seg;
      }
      for (pi = 0; pi < tr.count; pi++) {
        var rawFrac = (pi / tr.count + animPhase * tr.current * 0.14) % 1;
        if (rawFrac < 0) rawFrac += 1;
        var pos = pointOnPolyline(
          tr.pts,
          lengths,
          totalLen,
          isElectron ? 1 - rawFrac : rawFrac
        );
        svg.push(
          '<circle data-track="' +
            ti +
            '" data-offset="' +
            (pi / tr.count).toFixed(4) +
            '" cx="' +
            pos[0].toFixed(1) +
            '" cy="' +
            pos[1].toFixed(1) +
            '" r="4.2" fill="' +
            dotColor +
            '" stroke="#ffffff" stroke-width="1.2"/>'
        );
      }
    }
    svg.push("</g>");

    /* Simpul konektor kuningan pada percabangan paralel / campuran */
    if (s.topology === "parallel") {
      svg.push(
        buildBindingNodeSvg(248, 92) +
          buildBindingNodeSvg(404, 92) +
          buildBindingNodeSvg(248, 244) +
          buildBindingNodeSvg(404, 244)
      );
    } else if (s.topology === "mixed") {
      svg.push(buildBindingNodeSvg(378, 92) + buildBindingNodeSvg(378, 244));
    }

    /* Catu Daya DC realistis dengan layar LED tegangan */
    var srcProbed = s.probeTarget === "source";
    svg.push(
      '<g class="svg-hotspot" data-sim-probe="source" role="button" tabindex="0" aria-label="Sumber tegangan DC ' +
        s.voltage +
        ' Volt. Ketuk untuk mengukur tegangan sumber." aria-pressed="' +
        (srcProbed ? "true" : "false") +
        '">' +
        '<rect class="hotspot-ring" x="14" y="136" width="108" height="76" rx="12" fill="' +
        (srcProbed ? "rgba(124,58,237,0.10)" : "transparent") +
        '" stroke="' +
        (srcProbed ? "#7c3aed" : "transparent") +
        '" stroke-width="2" stroke-dasharray="5 3"/>' +
        /* Bodi modul catu daya */
        '<rect x="18" y="142" width="76" height="64" rx="10" fill="url(#sim-bat-body)" stroke="#475569" stroke-width="1.6"/>' +
        '<text x="56" y="156" text-anchor="middle" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="8.5" font-weight="800" letter-spacing="0.06em">DC POWER</text>' +
        /* Layar LED digital */
        '<rect x="26" y="161" width="60" height="24" rx="5" fill="#0c4a6e" stroke="#38bdf8" stroke-width="1.2"/>' +
        '<text x="56" y="178" text-anchor="middle" fill="#e0f2fe" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" font-weight="900">' +
        s.voltage +
        " V</text>" +
        '<text x="56" y="198" text-anchor="middle" fill="#cbd5e1" font-family="system-ui,sans-serif" font-size="8.5" font-weight="700">r = 0 Ω</text>' +
        /* Kutub + merah & − biru tua */
        '<line x1="94" y1="148" x2="108" y2="148" stroke="#dc2626" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="108" cy="148" r="5" fill="#dc2626" stroke="#ffffff" stroke-width="1.5"/>' +
        '<text x="118" y="152" fill="#dc2626" font-family="system-ui,sans-serif" font-size="14" font-weight="900">+</text>' +
        '<line x1="94" y1="200" x2="108" y2="200" stroke="#334155" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="108" cy="200" r="5" fill="#334155" stroke="#ffffff" stroke-width="1.5"/>' +
        '<text x="118" y="205" fill="#475569" font-family="system-ui,sans-serif" font-size="15" font-weight="900">−</text>' +
        "</g>"
    );

    /* Amperemeter digital di jalur utama */
    svg.push(
      '<g aria-label="Amperemeter arus total ' +
        fmt(m.iTotal, 2) +
        ' Ampere">' +
        '<line x1="82" y1="112" x2="95" y2="112" stroke="#0f766e" stroke-width="2"/>' +
        '<rect x="16" y="97" width="68" height="30" rx="8" fill="#0f766e" stroke="#115e59" stroke-width="1.5"/>' +
        '<text x="50" y="116" text-anchor="middle" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11.5" font-weight="900">' +
        fmt(m.iTotal, 2) +
        " A</text>" +
        '<circle cx="108" cy="112" r="14.5" fill="#ffffff" stroke="#0f766e" stroke-width="2.8"/>' +
        '<text x="108" y="117" text-anchor="middle" fill="#0f766e" font-family="system-ui,sans-serif" font-size="13.5" font-weight="900">A</text>' +
        "</g>"
    );

    /* Sakelar Pisau (Knife Switch) Interaktif */
    var swColor = s.mainSwitch ? "#059669" : "#dc2626";
    var swLabel = s.mainSwitch ? "ON" : "OFF";
    svg.push(
      '<g class="svg-hotspot" data-sim-toggle-switch role="button" tabindex="0" aria-label="Sakelar utama saat ini ' +
        swLabel +
        '. Ketuk untuk mengubah." aria-pressed="' +
        (s.mainSwitch ? "true" : "false") +
        '">' +
        '<rect class="hotspot-ring" x="158" y="216" width="92" height="78" rx="12" fill="transparent"/>' +
        /* Dasar isolator sakelar */
        '<rect x="168" y="236" width="72" height="16" rx="4" fill="#cbd5e1" stroke="#64748b" stroke-width="1.2"/>' +
        /* Terminal logam */
        '<circle cx="176" cy="244" r="5.5" fill="url(#sim-metal-grad)" stroke="#0f172a" stroke-width="1.3"/>' +
        '<circle cx="232" cy="244" r="5.5" fill="url(#sim-metal-grad)" stroke="#0f172a" stroke-width="1.3"/>' +
        /* Bilah tuas sakelar & pegangan */
        (s.mainSwitch
          ? '<line x1="176" y1="244" x2="232" y2="244" stroke="' +
            swColor +
            '" stroke-width="4.5" stroke-linecap="round"/>' +
            '<rect x="200" y="234" width="14" height="8" rx="3" fill="#047857"/>'
          : '<line x1="176" y1="244" x2="224" y2="221" stroke="' +
            swColor +
            '" stroke-width="4.5" stroke-linecap="round"/>' +
            '<circle cx="226" cy="220" r="5" fill="#dc2626" stroke="#ffffff" stroke-width="1.2"/>') +
        /* Lencana ON/OFF besar & jelas */
        '<rect x="164" y="262" width="80" height="24" rx="12" fill="' +
        (s.mainSwitch ? "#dcfce7" : "#fee2e2") +
        '" stroke="' +
        swColor +
        '" stroke-width="1.6"/>' +
        '<text x="204" y="278" text-anchor="middle" fill="' +
        swColor +
        '" font-family="system-ui,sans-serif" font-size="11" font-weight="900">SAKELAR: ' +
        swLabel +
        "</text>" +
        "</g>"
    );

    /* Beban R1, R2, R3 sesuai koordinat bebas overlap */
    if (s.topology === "series") {
      svg.push(
        buildLoadSymbolSvg({
          idx: 1, x: 246, y: 92, vertical: false,
          active: s.active1, power: m.p1, current: m.i1, resistance: s.r1, voltage: m.v1
        }) +
          buildLoadSymbolSvg({
            idx: 2, x: 382, y: 92, vertical: false,
            active: s.active2, power: m.p2, current: m.i2, resistance: s.r2, voltage: m.v2
          }) +
          buildLoadSymbolSvg({
            idx: 3, x: 518, y: 92, vertical: false,
            active: s.active3, power: m.p3, current: m.i3, resistance: s.r3, voltage: m.v3
          })
      );
    } else if (s.topology === "parallel") {
      svg.push(
        buildLoadSymbolSvg({
          idx: 1, x: 248, y: 168, vertical: true,
          active: s.active1, power: m.p1, current: m.i1, resistance: s.r1, voltage: m.v1
        }) +
          buildLoadSymbolSvg({
            idx: 2, x: 404, y: 168, vertical: true,
            active: s.active2, power: m.p2, current: m.i2, resistance: s.r2, voltage: m.v2
          }) +
          buildLoadSymbolSvg({
            idx: 3, x: 560, y: 168, vertical: true,
            active: s.active3, power: m.p3, current: m.i3, resistance: s.r3, voltage: m.v3
          })
      );
    } else {
      svg.push(
        buildLoadSymbolSvg({
          idx: 1, x: 222, y: 92, vertical: false,
          active: s.active1, power: m.p1, current: m.i1, resistance: s.r1, voltage: m.v1
        }) +
          buildLoadSymbolSvg({
            idx: 2, x: 378, y: 168, vertical: true,
            active: s.active2, power: m.p2, current: m.i2, resistance: s.r2, voltage: m.v2
          }) +
          buildLoadSymbolSvg({
            idx: 3, x: 538, y: 168, vertical: true,
            active: s.active3, power: m.p3, current: m.i3, resistance: s.r3, voltage: m.v3
          })
      );
    }

    /* Layar Voltmeter digital kanan bawah (jauh dari lencana sakelar) */
    svg.push(
      '<g aria-label="Pembacaan Voltmeter pada ' +
        esc(m.probeLabel) +
        '">' +
        '<rect x="444" y="260" width="208" height="34" rx="10" fill="#4c1d95" stroke="#7c3aed" stroke-width="1.8"/>' +
        '<text x="458" y="281" fill="#ddd6fe" font-family="system-ui,sans-serif" font-size="11" font-weight="800">V (' +
        esc(m.probeLabel) +
        ")</text>" +
        '<text x="640" y="282" text-anchor="end" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" font-weight="900">' +
        (m.probeVoltage === null ? "—" : fmt(m.probeVoltage, 2) + " V") +
        "</text>" +
        "</g>"
    );

    svg.push("</svg>");
    wrap.innerHTML = svg.join("\n");

    cacheAnimTracks(wrap, tracks);

    if (focusedSelector) {
      var restoreEl = wrap.querySelector(focusedSelector);
      if (restoreEl && typeof restoreEl.focus === "function") {
        try {
          restoreEl.focus();
        } catch (err) {
          /* Tidak kritis */
        }
      }
    }
  }

  /* -------------------------------------------------------------------
     ANIMASI PARTIKEL ARUS RINGAN (requestAnimationFrame)
     ------------------------------------------------------------------- */
  function cacheAnimTracks(wrap, tracks) {
    animTracks = [];
    var ti, i;
    for (ti = 0; ti < tracks.length; ti++) {
      var tr = tracks[ti];
      var lengths = [];
      var totalLen = 0;
      for (i = 0; i < tr.pts.length - 1; i++) {
        var dx = tr.pts[i + 1][0] - tr.pts[i][0];
        var dy = tr.pts[i + 1][1] - tr.pts[i][1];
        var seg = Math.sqrt(dx * dx + dy * dy);
        lengths.push(seg);
        totalLen += seg;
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
    if (
      document.hidden ||
      currentStepId !== "simulasi" ||
      isReducedMotion() ||
      !animTracks.length
    ) {
      animLastTs = 0;
      return;
    }

    if (!animLastTs) animLastTs = ts;
    var dt = (ts - animLastTs) / 1000;
    if (dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    animLastTs = ts;

    animPhase += dt;
    var isElectron = simState.flowMode === "electron";
    var ti, ni;
    for (ti = 0; ti < animTracks.length; ti++) {
      var tr = animTracks[ti];
      var speed = Math.min(2.2, tr.current * 0.14);
      for (ni = 0; ni < tr.nodes.length; ni++) {
        var node = tr.nodes[ni];
        var frac = (node.offset + animPhase * speed) % 1;
        if (frac < 0) frac += 1;
        var pos = pointOnPolyline(
          tr.pts,
          tr.lengths,
          tr.totalLen,
          isElectron ? 1 - frac : frac
        );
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
     RENDER STATUS, METER, GRAFIK BATANG & PANEL KONTROL INLINE
     ------------------------------------------------------------------- */
  function renderStatusAndFeedback(s, m) {
    var topoSlot = document.getElementById("sim-topo-chip-slot");
    if (topoSlot) {
      var formulaHint =
        s.topology === "series"
          ? "Rₛ = R₁ + R₂ + R₃"
          : s.topology === "parallel"
          ? "1/Rₚ = 1/R₁ + 1/R₂ + 1/R₃"
          : "R_tot = R₁ + (R₂ ∥ R₃)";
      topoSlot.innerHTML =
        '<span class="sim-topo-badge is-' +
        s.topology +
        '">' +
        esc(topologyLabel(s.topology)) +
        "</span>" +
        '<span class="sim-formula-hint">' +
        formulaHint +
        "</span>";
    }

    var flowSlot = document.getElementById("sim-flow-legend-slot");
    if (flowSlot) {
      var isElec = s.flowMode === "electron";
      flowSlot.innerHTML =
        '<span class="sim-flow-dot ' +
        (isElec ? "is-electron" : "is-conv") +
        '"></span>' +
        (isElec ? "Aliran elektron (− → +)" : "Arus konvensional (+ → −)");
    }

    var banner = document.getElementById("sim-feedback-banner");
    if (banner) {
      if (m.warnLevel === 2) {
        banner.innerHTML =
          '<div class="sim-banner is-danger">⚠ ' + esc(m.warnText) + "</div>";
      } else if (m.warnLevel === 1) {
        banner.innerHTML =
          '<div class="sim-banner is-warn">⚠ ' + esc(m.warnText) + "</div>";
      } else if (m.openReason) {
        banner.innerHTML =
          '<div class="sim-banner is-open">ℹ ' + esc(m.openReason) + "</div>";
      } else {
        banner.innerHTML =
          '<div class="sim-banner is-info">Paling terang: <strong>' +
          esc(m.brightestText) +
          "</strong> &bull; Probe: <strong>" +
          esc(m.probeLabel) +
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
      '    <span class="sim-meter-lbl">V (' + esc(m.probeLabel) + ")</span>",
      '    <span class="sim-meter-val is-violet">' +
        (m.probeVoltage === null ? "—" : fmt(m.probeVoltage, 2) + " V") +
        "</span>",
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

    var labels = [prefix + "₁", prefix + "₂", prefix + "₃"];
    var bars = [];
    var i;
    for (i = 0; i < 3; i++) {
      var v = vals[i];
      var pct =
        v === null || isNaN(v) ? 0 : Math.max(0, Math.min(100, (v / maxScale) * 100));
      bars.push(
        '<div class="sim-bar-row">' +
          '<span class="sim-bar-name">' + labels[i] + "</span>" +
          '<div class="sim-bar-track">' +
          '<div class="sim-bar-fill" style="width:' +
          pct.toFixed(1) +
          "%; background:" +
          (isLoadActive(i + 1) ? color : "#94a3b8") +
          ';"></div>' +
          "</div>" +
          '<span class="sim-bar-val">' +
          (v === null ? "—" : fmt(v, mode === "power" ? 1 : 2) + " " + unit) +
          "</span>" +
          "</div>"
      );
    }

    slot.innerHTML = [
      '<div class="sim-chart-card">',
      '  <div class="sim-chart-head">',
      '    <span class="sim-chart-title">Perbandingan Tiap Beban</span>',
      '    <div class="sim-chart-tabs" role="group" aria-label="Pilih besaran grafik">',
      '      <button type="button" class="mini-pill' +
        (mode === "power" ? " is-active" : "") +
        '" data-sim-chart="power" aria-pressed="' +
        (mode === "power" ? "true" : "false") +
        '">Daya</button>',
      '      <button type="button" class="mini-pill' +
        (mode === "current" ? " is-active" : "") +
        '" data-sim-chart="current" aria-pressed="' +
        (mode === "current" ? "true" : "false") +
        '">Arus</button>',
      '      <button type="button" class="mini-pill' +
        (mode === "voltage" ? " is-active" : "") +
        '" data-sim-chart="voltage" aria-pressed="' +
        (mode === "voltage" ? "true" : "false") +
        '">Tegangan</button>',
      "    </div>",
      "  </div>",
      '  <div class="sim-chart-bars">' + bars.join("") + "</div>",
      "</div>"
    ].join("\n");
  }

  /* Slider inline 1 baris: hemat tinggi agar tombol aksi bawah 100% tampil */
  function sliderRowHtml(key, shortLabel, value, min, max, unit, ariaName) {
    return [
      '<div class="sim-inline-slider">',
      '  <label for="sim-slider-' + key + '" class="sim-s-label">' +
        '<span>' + shortLabel + "</span>" +
        '<strong id="sim-badge-' + key + '" class="sim-s-badge">' + value + " " + unit + "</strong>" +
        "</label>",
      '  <button type="button" class="btn sim-ui-btn sim-step-btn" data-sim-step="' +
        key + ':-1" aria-label="Kurangi ' + esc(ariaName) + '">−</button>',
      '  <input type="range" id="sim-slider-' + key + '" data-sim-slider="' +
        key + '" min="' + min + '" max="' + max + '" step="1" value="' + value + '">',
      '  <button type="button" class="btn sim-ui-btn sim-step-btn" data-sim-step="' +
        key + ':1" aria-label="Tambah ' + esc(ariaName) + '">+</button>',
      "</div>"
    ].join("\n");
  }

  function renderControls() {
    var slot = document.getElementById("sim-controls-slot");
    if (!slot) return;
    var s = simState;

    slot.innerHTML = [
      '<div class="sim-ctrl-stack">',

      /* Topologi Rangkaian */
      '  <div class="sim-ctrl-group">',
      '    <div class="sim-ctrl-title">Topologi Rangkaian</div>',
      '    <div class="sim-btn-row cols-3" role="group" aria-label="Pilih topologi">',
      '      <button type="button" class="btn sim-ui-btn' +
        (s.topology === "series" ? " is-active" : "") +
        '" data-sim-topo="series" aria-pressed="' +
        (s.topology === "series" ? "true" : "false") +
        '">Seri</button>',
      '      <button type="button" class="btn sim-ui-btn' +
        (s.topology === "parallel" ? " is-active" : "") +
        '" data-sim-topo="parallel" aria-pressed="' +
        (s.topology === "parallel" ? "true" : "false") +
        '">Paralel</button>',
      '      <button type="button" class="btn sim-ui-btn' +
        (s.topology === "mixed" ? " is-active" : "") +
        '" data-sim-topo="mixed" aria-pressed="' +
        (s.topology === "mixed" ? "true" : "false") +
        '">Campuran</button>',
      "    </div>",
      "  </div>",

      /* Jenis Beban & Arah Arus */
      '  <div class="sim-btn-row cols-2">',
      '    <button type="button" class="btn sim-ui-btn is-tinted" data-sim-toggle-type aria-label="Ganti simbol beban">' +
        (s.loadType === "lamp" ? "Beban: Lampu" : "Beban: Resistor") +
        "</button>",
      '    <button type="button" class="btn sim-ui-btn is-tinted" data-sim-toggle-flow aria-label="Ganti arah arus">' +
        (s.flowMode === "conventional" ? "Arus: + → −" : "Elektron: − → +") +
        "</button>",
      "  </div>",

      /* Skenario Cepat */
      '  <div class="sim-ctrl-group">',
      '    <div class="sim-ctrl-title">Skenario Cepat</div>',
      '    <div class="sim-btn-row cols-3">',
      '      <button type="button" class="btn sim-ui-btn sim-preset-btn" data-sim-preset="s1">1. Identik</button>',
      '      <button type="button" class="btn sim-ui-btn sim-preset-btn" data-sim-preset="s2">2. Berbeda</button>',
      '      <button type="button" class="btn sim-ui-btn sim-preset-btn" data-sim-preset="s3">3. Putus R₂</button>',
      "    </div>",
      "  </div>",

      /* 4 Slider Inline 1 Baris (V, R1, R2, R3) */
      '  <div class="sim-ctrl-group sim-sliders-box">',
      '    <div class="sim-ctrl-title">Atur Tegangan &amp; Hambatan</div>',
      sliderRowHtml("voltage", "V", s.voltage, V_MIN, V_MAX, "V", "Tegangan sumber"),
      sliderRowHtml("r1", "R₁", s.r1, R_MIN, R_MAX, "Ω", "Hambatan R1"),
      sliderRowHtml("r2", "R₂", s.r2, R_MIN, R_MAX, "Ω", "Hambatan R2"),
      sliderRowHtml("r3", "R₃", s.r3, R_MIN, R_MAX, "Ω", "Hambatan R3"),
      "  </div>",

      /* Probe Voltmeter */
      '  <div class="sim-ctrl-group">',
      '    <div class="sim-ctrl-title">Probe Voltmeter</div>',
      '    <div class="sim-btn-row cols-4" role="group" aria-label="Pilih titik ukur voltmeter">',
      '      <button type="button" class="btn sim-ui-btn sim-probe-btn' +
        (s.probeTarget === "source" ? " is-active-violet" : "") +
        '" data-sim-probe="source" aria-pressed="' +
        (s.probeTarget === "source" ? "true" : "false") +
        '">V<sub>s</sub></button>',
      '      <button type="button" class="btn sim-ui-btn sim-probe-btn' +
        (s.probeTarget === "1" ? " is-active-violet" : "") +
        '" data-sim-probe="1" aria-pressed="' +
        (s.probeTarget === "1" ? "true" : "false") +
        '">R₁</button>',
      '      <button type="button" class="btn sim-ui-btn sim-probe-btn' +
        (s.probeTarget === "2" ? " is-active-violet" : "") +
        '" data-sim-probe="2" aria-pressed="' +
        (s.probeTarget === "2" ? "true" : "false") +
        '">R₂</button>',
      '      <button type="button" class="btn sim-ui-btn sim-probe-btn' +
        (s.probeTarget === "3" ? " is-active-violet" : "") +
        '" data-sim-probe="3" aria-pressed="' +
        (s.probeTarget === "3" ? "true" : "false") +
        '">R₃</button>',
      "    </div>",
      "  </div>",

      /* Tombol Aksi Utama */
      '  <div class="sim-btn-row sim-actions-bottom">',
      '    <button type="button" class="btn sim-ui-btn is-success" data-sim-action="record">Catat ke LKPD</button>',
      '    <button type="button" class="btn sim-ui-btn is-danger-outline" data-sim-action="reset">Reset</button>',
      "  </div>",

      "</div>"
    ].join("\n");
  }

  function updateVisualsOnly(options) {
    var opts = options || {};
    var m = computeMetrics(simState);

    buildCircuitDiagram(simState, m);
    renderStatusAndFeedback(simState, m);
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
    return {
      id: "obs_" + Date.now() + "_" + snapshotSeq,
      isManual: false,
      manualNote: "",
      recordedAt: new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }),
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
      notify(
        "Skenario 3 aktif: beban R₂ diputus pada topologi " +
          topologyLabel(simState.topology) +
          ".",
        2400
      );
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
      simState.probeTarget = normalizeProbe(
        targetEl.getAttribute("data-sim-probe")
      );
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
      lastWarnLevel = 0;
      saveState();
      renderAll({ silent: true });
      playSfx("reset");
      notify("Simulasi direset ke kondisi awal.", 2000);
    }

    if (
      !skipModal &&
      window.LabApp &&
      typeof window.LabApp.showConfirmModal === "function"
    ) {
      window.LabApp.showConfirmModal({
        title: "Reset Eksperimen?",
        message:
          "Pengaturan topologi, tegangan, hambatan, dan sakelar akan dikembalikan ke awal. Data yang sudah dicatat di LKPD tetap aman.",
        confirmText: "Ya, Reset",
        cancelText: "Batal",
        onConfirm: doReset
      });
    } else {
      doReset();
    }
  }

  /* -------------------------------------------------------------------
     BINDING EVENT
     ------------------------------------------------------------------- */
  function bindEvents() {
    var screen = document.querySelector('[data-screen="simulasi"]');
    if (!screen) return;

    screen.addEventListener("input", function (event) {
      var el = event.target;
      if (!el || !el.hasAttribute || !el.hasAttribute("data-sim-slider")) return;
      var key = el.getAttribute("data-sim-slider");
      if (key === "voltage" || key === "r1" || key === "r2" || key === "r3") {
        setNumericParam(key, el.value);
      }
    });

    screen.addEventListener("click", function (event) {
      if (!event.target || typeof event.target.closest !== "function") return;

      var svgInteractive = event.target.closest(
        "[data-sim-toggle-switch], [data-sim-toggle-load], [data-sim-probe]"
      );
      if (svgInteractive && !svgInteractive.disabled) {
        handleToggleAction(svgInteractive);
        return;
      }

      var topoBtn = event.target.closest("[data-sim-topo]");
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

      if (event.target.closest("[data-sim-toggle-type]")) {
        simState.loadType = simState.loadType === "lamp" ? "resistor" : "lamp";
        saveState();
        playSfx("toggle");
        renderAll();
        return;
      }

      if (event.target.closest("[data-sim-toggle-flow]")) {
        simState.flowMode =
          simState.flowMode === "conventional" ? "electron" : "conventional";
        saveState();
        playSfx("toggle");
        renderAll();
        return;
      }

      var presetBtn = event.target.closest("[data-sim-preset]");
      if (presetBtn && !presetBtn.disabled) {
        applyPreset(presetBtn.getAttribute("data-sim-preset"));
        return;
      }

      var stepBtn = event.target.closest("[data-sim-step]");
      if (stepBtn && !stepBtn.disabled) {
        var parts = String(stepBtn.getAttribute("data-sim-step")).split(":");
        var key = parts[0];
        var delta = parseInt(parts[1], 10);
        if (
          (key === "voltage" || key === "r1" || key === "r2" || key === "r3") &&
          !isNaN(delta)
        ) {
          setNumericParam(key, simState[key] + delta);
          playSfx("click");
        }
        return;
      }

      var chartBtn = event.target.closest("[data-sim-chart]");
      if (chartBtn && !chartBtn.disabled) {
        simState.chartMode = normalizeChartMode(
          chartBtn.getAttribute("data-sim-chart")
        );
        saveState();
        playSfx("click");
        renderBarChart(simState, computeMetrics(simState));
        return;
      }

      var actBtn = event.target.closest("[data-sim-action]");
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
      if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") {
        return;
      }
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
      reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === "function") {
        reducedMotionQuery.addEventListener("change", syncAnimLoop);
      } else if (reducedMotionQuery && typeof reducedMotionQuery.addListener === "function") {
        reducedMotionQuery.addListener(syncAnimLoop);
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
    if (
      window.LabApp &&
      typeof window.LabApp.getState === "function" &&
      window.LabApp.STEPS
    ) {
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
