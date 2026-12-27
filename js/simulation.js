/* =====================================================================
   Lab Maya: Rangkaian Listrik Seri dan Paralel
   Engine Simulasi Inti (js/simulation.js)
   Versi Diperbaiki (Hardening Tahap 3E, Fokus SVG & Drag IFP Mulus)
   - Perhitungan akurat: Hukum Ohm, Hukum I Kirchhoff, Daya (r = 0 Ω)
   - Visualisasi SVG interaktif + animasi partikel arus ringan CPU/RAM
   - 100% Offline, Aman Iframe Sandbox, Kompatibel Chrome 64+ / Safari 12+
   ===================================================================== */

(function () {
  "use strict";

  var STORAGE_KEY_SIM = "lab_maya_sp_sim_state_v1";
  var V_MIN = 3;
  var V_MAX = 24;
  var R_MIN = 2;
  var R_MAX = 20;
  var POWER_BRIGHT_REF = 48; /* Skala tetap agar seri vs paralel sebanding */
  var WARN_HIGH = 4;
  var WARN_VERY_HIGH = 8;

  var DEFAULT_STATE = {
    topology: "series",        /* "series" | "parallel" | "mixed" */
    loadType: "lamp",          /* "lamp" | "resistor" */
    flowMode: "conventional",  /* "conventional" | "electron" */
    mainSwitch: true,
    voltage: 12,
    r1: 6,
    r2: 6,
    r3: 6,
    active1: true,
    active2: true,
    active3: true,
    probeTarget: "source",     /* "source" | "1" | "2" | "3" */
    chartMode: "power"         /* "power" | "current" | "voltage" */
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
     UTILITAS UMUM, SANITASI & KOMPATIBILITAS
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
    if (!reducedMotionQuery) return false;
    return Boolean(reducedMotionQuery.matches);
  }

  function isLoadActive(idx) {
    if (idx === 1) return simState.active1;
    if (idx === 2) return simState.active2;
    return simState.active3;
  }

  function getLoadResistance(idx) {
    if (idx === 1) return simState.r1;
    if (idx === 2) return simState.r2;
    return simState.r3;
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
      probeLabel: "Sumber V",
      probeVoltage: V,
      warnLevel: 0,
      warnText: "",
      brightestText: "—"
    };

    if (!s.mainSwitch) {
      m.isOpenCircuit = true;
      m.openReason =
        "Sakelar utama OFF. Tidak ada arus mengalir ke beban.";
      m.v1 = 0;
      m.v2 = 0;
      m.v3 = 0;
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
          " putus). Arus berhenti (0 A) sehingga semua lampu padam.";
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
      var gSum =
        (a1 ? 1 / r1 : 0) + (a2 ? 1 / r2 : 0) + (a3 ? 1 / r3 : 0);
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
            " putus, tetapi cabang aktif lain tetap bekerja pada tegangan penuh " +
            fmt(V, 0) +
            " V.";
        }
      }
    } else {
      /* Campuran: R1 seri terhadap paralel (R2 || R3) */
      if (!a1) {
        m.isOpenCircuit = true;
        m.openReason =
          "R₁ berada di jalur utama dan sedang putus, sehingga seluruh rangkaian terbuka.";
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
            "Kedua cabang paralel (R₂ dan R₃) putus, sehingga arus di jalur utama berhenti.";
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
              "R₂ putus: R₁ dan R₃ kini tersusun seri murni (R_tot = " +
              fmt(m.rTotal, 2) +
              " Ω).";
          } else if (a2 && !a3) {
            m.openReason =
              "R₃ putus: R₁ dan R₂ kini tersusun seri murni (R_tot = " +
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
        "Peringatan arus sangat tinggi (" +
        fmt(m.iTotal, 2) +
        " A ≥ 8 A). Pada instalasi nyata, arus sebesar ini berisiko memutus sekering atau memanaskan kabel.";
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
    var norm = Math.min(1, power / POWER_BRIGHT_REF);
    return Math.pow(norm, 0.52);
  }

  /* -------------------------------------------------------------------
     PENYIAPAN KONTAINER DOM AMAN (SELARAS TAHAP 3A / 3E)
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
        '<div id="sim-status-bar" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px; margin-bottom:6px;">',
        '  <div id="sim-topo-chip-slot" style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;"></div>',
        '  <div id="sim-flow-legend-slot" style="font-size:0.78rem; font-weight:700; color:var(--text-muted);"></div>',
        "</div>",
        '<div class="circuit-canvas-wrap" role="region" aria-label="Papan simulasi rangkaian listrik interaktif"></div>',
        '<div id="sim-feedback-banner" role="status" aria-live="polite" style="margin-top:6px;"></div>',
        '<div id="sim-meters-slot" style="margin-top:6px;"></div>',
        '<div id="sim-chart-slot" style="margin-top:6px;"></div>'
      ].join("\n");
    }

    return true;
  }

  /* -------------------------------------------------------------------
     GENERATOR KOMPONEN SVG (BEBAN, SAKELAR, VOLTMETER, PARTIKEL)
     ------------------------------------------------------------------- */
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
      '<g data-sim-toggle-load="' +
        idx +
        '" role="button" tabindex="0" aria-label="' +
        esc(ariaText) +
        '" aria-pressed="' +
        (active ? "false" : "true") +
        '" style="cursor:pointer;">'
    );

    /* Area ketuk lebar untuk jari/stylus IFP */
    out.push(
      '<rect x="' +
        (x - 36) +
        '" y="' +
        (y - 34) +
        '" width="72" height="68" rx="12" fill="transparent"/>'
    );

    if (isProbed) {
      out.push(
        '<rect x="' +
          (x - 32) +
          '" y="' +
          (y - 30) +
          '" width="64" height="60" rx="12" fill="rgba(124,58,237,0.08)" stroke="#7c3aed" stroke-width="2" stroke-dasharray="5 3"/>'
      );
    }

    if (isLamp) {
      if (bright > 0.02) {
        var glowR = Math.round(24 + bright * 28);
        var glowOpacity = (0.28 + bright * 0.65).toFixed(2);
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
        if (bright >= 0.25) {
          var rayCount = 8;
          var rInner = 20;
          var rOuter = Math.round(24 + bright * 12);
          var rayAlpha = Math.min(0.95, 0.35 + bright * 0.6).toFixed(2);
          var ri;
          for (ri = 0; ri < rayCount; ri++) {
            var ang = (ri * Math.PI * 2) / rayCount;
            var x1 = (x + Math.cos(ang) * rInner).toFixed(1);
            var y1 = (y + Math.sin(ang) * rInner).toFixed(1);
            var x2 = (x + Math.cos(ang) * rOuter).toFixed(1);
            var y2 = (y + Math.sin(ang) * rOuter).toFixed(1);
            out.push(
              '<line x1="' +
                x1 +
                '" y1="' +
                y1 +
                '" x2="' +
                x2 +
                '" y2="' +
                y2 +
                '" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round" opacity="' +
                rayAlpha +
                '"/>'
            );
          }
        }
      }

      var bulbFill = "#e2e8f0";
      var bulbStroke = active ? "#64748b" : "#dc2626";
      var filStroke = active ? "#475569" : "#dc2626";
      if (bright > 0.72) {
        bulbFill = "#fef08a";
        bulbStroke = "#ca8a04";
        filStroke = "#b45309";
      } else if (bright > 0.32) {
        bulbFill = "#fef3c7";
        bulbStroke = "#d97706";
        filStroke = "#b45309";
      } else if (bright > 0.02) {
        bulbFill = "#ffedd5";
        bulbStroke = "#c2410c";
        filStroke = "#9a3412";
      }

      out.push(
        '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="17" fill="' +
          bulbFill +
          '" stroke="' +
          bulbStroke +
          '" stroke-width="2.8"/>'
      );

      if (active) {
        out.push(
          '<path d="M ' +
            (x - 8) +
            " " +
            y +
            " L " +
            (x - 4) +
            " " +
            (y - 7) +
            " L " +
            (x + 4) +
            " " +
            (y + 7) +
            " L " +
            (x + 8) +
            " " +
            y +
            '" fill="none" stroke="' +
            filStroke +
            '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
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
            '" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
        );
      }
    } else {
      /* Simbol Resistor zigzag */
      var resStroke = active ? (bright > 0.45 ? "#b45309" : "#0369a1") : "#dc2626";
      var resBg = active ? "#ffffff" : "#fef2f2";
      if (vertical) {
        out.push(
          '<rect x="' +
            (x - 16) +
            '" y="' +
            (y - 24) +
            '" width="32" height="48" rx="6" fill="' +
            resBg +
            '"/>'
        );
        if (active) {
          out.push(
            '<polyline points="' +
              x +
              "," +
              (y - 26) +
              " " +
              x +
              "," +
              (y - 20) +
              " " +
              (x - 11) +
              "," +
              (y - 14) +
              " " +
              (x + 11) +
              "," +
              (y - 6) +
              " " +
              (x - 11) +
              "," +
              (y + 2) +
              " " +
              (x + 11) +
              "," +
              (y + 10) +
              " " +
              (x - 11) +
              "," +
              (y + 18) +
              " " +
              x +
              "," +
              (y + 22) +
              " " +
              x +
              "," +
              (y + 26) +
              '" fill="none" stroke="' +
              resStroke +
              '" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>'
          );
        } else {
          out.push(
            '<line x1="' +
              x +
              '" y1="' +
              (y - 26) +
              '" x2="' +
              x +
              '" y2="' +
              (y - 10) +
              '" stroke="#dc2626" stroke-width="3"/>' +
              '<line x1="' +
              x +
              '" y1="' +
              (y + 10) +
              '" x2="' +
              x +
              '" y2="' +
              (y + 26) +
              '" stroke="#dc2626" stroke-width="3"/>' +
              '<path d="M ' +
              (x - 9) +
              " " +
              (y - 8) +
              " L " +
              (x + 9) +
              " " +
              (y + 8) +
              " M " +
              (x + 9) +
              " " +
              (y - 8) +
              " L " +
              (x - 9) +
              " " +
              (y + 8) +
              '" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
          );
        }
      } else {
        out.push(
          '<rect x="' +
            (x - 24) +
            '" y="' +
            (y - 16) +
            '" width="48" height="32" rx="6" fill="' +
            resBg +
            '"/>'
        );
        if (active) {
          out.push(
            '<polyline points="' +
              (x - 26) +
              "," +
              y +
              " " +
              (x - 20) +
              "," +
              y +
              " " +
              (x - 14) +
              "," +
              (y - 11) +
              " " +
              (x - 6) +
              "," +
              (y + 11) +
              " " +
              (x + 2) +
              "," +
              (y - 11) +
              " " +
              (x + 10) +
              "," +
              (y + 11) +
              " " +
              (x + 18) +
              "," +
              (y - 11) +
              " " +
              (x + 22) +
              "," +
              y +
              " " +
              (x + 26) +
              "," +
              y +
              '" fill="none" stroke="' +
              resStroke +
              '" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>'
          );
        } else {
          out.push(
            '<line x1="' +
              (x - 26) +
              '" y1="' +
              y +
              '" x2="' +
              (x - 10) +
              '" y2="' +
              y +
              '" stroke="#dc2626" stroke-width="3"/>' +
              '<line x1="' +
              (x + 10) +
              '" y1="' +
              y +
              '" x2="' +
              (x + 26) +
              '" y2="' +
              y +
              '" stroke="#dc2626" stroke-width="3"/>' +
              '<path d="M ' +
              (x - 8) +
              " " +
              (y - 9) +
              " L " +
              (x + 8) +
              " " +
              (y + 9) +
              " M " +
              (x + 8) +
              " " +
              (y - 9) +
              " L " +
              (x - 8) +
              " " +
              (y + 9) +
              '" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
          );
        }
      }
    }

    /* Label nama, Ω, dan status singkat */
    var lx = vertical ? x + 26 : x;
    var ly = vertical ? y - 8 : y - 28;
    var anchor = vertical ? "start" : "middle";

    out.push(
      '<text x="' +
        lx +
        '" y="' +
        ly +
        '" text-anchor="' +
        anchor +
        '" fill="#0f172a" font-family="system-ui,sans-serif" font-size="13" font-weight="800">' +
        (isLamp ? "L" : "R") +
        '<tspan dy="3" font-size="10">' +
        sub +
        '</tspan><tspan dy="-3" fill="#0369a1"> ' +
        resistance +
        " Ω</tspan></text>"
    );

    var metricY = vertical ? y + 10 : y + 34;
    var metricLine = active
      ? fmt(current, 2) + " A · " + fmt(power, 1) + " W"
      : "PUTUS";
    var metricColor = active ? "#0f766e" : "#dc2626";
    out.push(
      '<text x="' +
        lx +
        '" y="' +
        metricY +
        '" text-anchor="' +
        anchor +
        '" fill="' +
        metricColor +
        '" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11.5" font-weight="800">' +
        metricLine +
        "</text>"
    );

    if (!vertical && active) {
      out.push(
        '<text x="' +
          x +
          '" y="' +
          (y + 49) +
          '" text-anchor="middle" fill="#6d28d9" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10.5" font-weight="700">' +
          (voltage === null ? "V = —" : fmt(voltage, 2) + " V") +
          "</text>"
      );
    } else if (vertical && active) {
      out.push(
        '<text x="' +
          lx +
          '" y="' +
          (y + 25) +
          '" text-anchor="' +
          anchor +
          '" fill="#6d28d9" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10.5" font-weight="700">' +
          (voltage === null ? "V = —" : fmt(voltage, 2) + " V") +
          "</text>"
      );
    } else if (!active) {
      out.push(
        '<text x="' +
          lx +
          '" y="' +
          (vertical ? y + 25 : y + 49) +
          '" text-anchor="' +
          anchor +
          '" fill="#991b1b" font-family="system-ui,sans-serif" font-size="10" font-weight="700">(ketuk: sambung)</text>'
      );
    }

    out.push("</g>");

    /* Tombol kecil probe voltmeter pada masing-masing beban */
    var px = vertical ? x - 28 : x;
    var py = vertical ? y - 2 : y - 47;
    out.push(
      '<g data-sim-probe="' +
        idx +
        '" role="button" tabindex="0" aria-label="Ukur tegangan pada ' +
        esc(code) +
        '" aria-pressed="' +
        (isProbed ? "true" : "false") +
        '" style="cursor:pointer;">' +
        '<circle cx="' +
        px +
        '" cy="' +
        py +
        '" r="12" fill="' +
        (isProbed ? "#7c3aed" : "#f5f3ff") +
        '" stroke="#7c3aed" stroke-width="1.8"/>' +
        '<text x="' +
        px +
        '" y="' +
        (py + 4) +
        '" text-anchor="middle" fill="' +
        (isProbed ? "#ffffff" : "#6d28d9") +
        '" font-family="system-ui,sans-serif" font-size="11" font-weight="900">V</text>' +
        "</g>"
    );

    return out.join("\n");
  }

  function buildTrackDefs(s, m) {
    /* Daftar jalur arus konvensional (+ ke −) dan besar arus tiap segmen */
    var tracks = [];
    if (!s.mainSwitch) return tracks;

    if (s.topology === "series") {
      if (m.iTotal > 0) {
        tracks.push({
          pts: [
            [98, 128],
            [98, 58],
            [562, 58],
            [562, 222],
            [98, 222],
            [98, 152]
          ],
          current: m.iTotal,
          count: 14
        });
      }
    } else if (s.topology === "parallel") {
      if (m.iTotal > 0) {
        tracks.push({
          pts: [
            [98, 128],
            [98, 58],
            [236, 58]
          ],
          current: m.iTotal,
          count: 5
        });
        tracks.push({
          pts: [
            [236, 222],
            [98, 222],
            [98, 152]
          ],
          current: m.iTotal,
          count: 5
        });
      }
      if (m.i2 + m.i3 > 0) {
        tracks.push({
          pts: [
            [236, 58],
            [396, 58]
          ],
          current: m.i2 + m.i3,
          count: 4
        });
        tracks.push({
          pts: [
            [396, 222],
            [236, 222]
          ],
          current: m.i2 + m.i3,
          count: 4
        });
      }
      if (m.i3 > 0) {
        tracks.push({
          pts: [
            [396, 58],
            [556, 58],
            [556, 222],
            [396, 222]
          ],
          current: m.i3,
          count: 8
        });
      }
      if (m.i1 > 0) {
        tracks.push({
          pts: [
            [236, 58],
            [236, 222]
          ],
          current: m.i1,
          count: 4
        });
      }
      if (m.i2 > 0) {
        tracks.push({
          pts: [
            [396, 58],
            [396, 222]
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
            [98, 128],
            [98, 58],
            [356, 58]
          ],
          current: m.iTotal,
          count: 6
        });
        tracks.push({
          pts: [
            [356, 222],
            [98, 222],
            [98, 152]
          ],
          current: m.iTotal,
          count: 6
        });
      }
      if (m.i2 > 0) {
        tracks.push({
          pts: [
            [356, 58],
            [356, 222]
          ],
          current: m.i2,
          count: 4
        });
      }
      if (m.i3 > 0) {
        tracks.push({
          pts: [
            [356, 58],
            [536, 58],
            [536, 222],
            [356, 222]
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

  function buildCircuitDiagram(s, m) {
    var wrap = document.querySelector(".circuit-canvas-wrap");
    if (!wrap) return;

    /* Simpan fokus SVG sebelum render ulang (Hardening Tahap 3E) */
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
    var wireColor = m.isOpenCircuit ? "#94a3b8" : "#334155";
    var dotColor = isElectron ? "#8b5cf6" : "#0ea5e9";
    var tracks = buildTrackDefs(s, m);

    var svg = [];
    svg.push(
      '<svg viewBox="0 0 640 278" width="100%" role="img" aria-label="Diagram interaktif rangkaian ' +
        esc(topologyLabel(s.topology)) +
        '">'
    );
    svg.push(
      "<defs>" +
        '<radialGradient id="sim-bulb-glow" cx="50%" cy="50%" r="50%">' +
        '<stop offset="0%" stop-color="#fef08a" stop-opacity="0.98"/>' +
        '<stop offset="55%" stop-color="#fbbf24" stop-opacity="0.48"/>' +
        '<stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>' +
        "</radialGradient>" +
        '<pattern id="sim-grid" width="20" height="20" patternUnits="userSpaceOnUse">' +
        '<path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="1"/>' +
        "</pattern>" +
        "</defs>"
    );

    svg.push('<rect x="0" y="0" width="640" height="278" rx="12" fill="#f8fafc"/>');
    svg.push('<rect x="0" y="0" width="640" height="278" rx="12" fill="url(#sim-grid)"/>');

    /* Jalur kabel dasar sesuai topologi */
    if (s.topology === "series") {
      svg.push(
        '<path d="M 98 128 L 98 58 L 562 58 L 562 222 L 98 222 L 98 152" fill="none" stroke="' +
          wireColor +
          '" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>'
      );
    } else if (s.topology === "parallel") {
      svg.push(
        '<path d="M 98 128 L 98 58 L 556 58 L 556 222 L 98 222 L 98 152" fill="none" stroke="' +
          wireColor +
          '" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>'
      );
      svg.push(
        '<line x1="236" y1="58" x2="236" y2="222" stroke="' +
          (s.active1 && s.mainSwitch ? "#334155" : "#94a3b8") +
          '" stroke-width="4"/>'
      );
      svg.push(
        '<line x1="396" y1="58" x2="396" y2="222" stroke="' +
          (s.active2 && s.mainSwitch ? "#334155" : "#94a3b8") +
          '" stroke-width="4"/>'
      );
      svg.push('<circle cx="236" cy="58" r="5" fill="#0f766e"/>');
      svg.push('<circle cx="396" cy="58" r="5" fill="#0f766e"/>');
      svg.push('<circle cx="236" cy="222" r="5" fill="#0f766e"/>');
      svg.push('<circle cx="396" cy="222" r="5" fill="#0f766e"/>');
    } else {
      /* Mixed */
      svg.push(
        '<rect x="314" y="88" width="298" height="106" rx="12" fill="#e0f2fe" fill-opacity="0.34" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="5 4"/>'
      );
      svg.push(
        '<text x="604" y="206" text-anchor="end" fill="#0369a1" font-family="system-ui,sans-serif" font-size="10.5" font-weight="800">Blok paralel R₂ ∥ R₃</text>'
      );
      svg.push(
        '<path d="M 98 128 L 98 58 L 536 58 L 536 222 L 98 222 L 98 152" fill="none" stroke="' +
          wireColor +
          '" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>'
      );
      svg.push(
        '<line x1="356" y1="58" x2="356" y2="222" stroke="' +
          (s.active2 && s.mainSwitch ? "#334155" : "#94a3b8") +
          '" stroke-width="4"/>'
      );
      svg.push('<circle cx="356" cy="58" r="5" fill="#0f766e"/>');
      svg.push('<circle cx="356" cy="222" r="5" fill="#0f766e"/>');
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
            '" stroke="#ffffff" stroke-width="1"/>'
        );
      }
    }
    svg.push("</g>");

    /* Catu daya / baterai ideal (kutub + di atas, − di bawah) */
    var srcProbed = s.probeTarget === "source";
    svg.push(
      '<g data-sim-probe="source" role="button" tabindex="0" aria-label="Sumber tegangan DC ' +
        s.voltage +
        ' Volt. Ketuk untuk mengukur tegangan sumber." aria-pressed="' +
        (srcProbed ? "true" : "false") +
        '" style="cursor:pointer;">' +
        '<rect x="10" y="114" width="112" height="58" rx="10" fill="' +
        (srcProbed ? "rgba(124,58,237,0.1)" : "transparent") +
        '" stroke="' +
        (srcProbed ? "#7c3aed" : "none") +
        '" stroke-width="2" stroke-dasharray="5 3"/>' +
        '<rect x="84" y="128" width="28" height="26" fill="#f8fafc"/>' +
        '<line x1="78" y1="131" x2="118" y2="131" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>' +
        '<line x1="87" y1="147" x2="109" y2="147" stroke="#0f172a" stroke-width="6" stroke-linecap="round"/>' +
        '<text x="72" y="131" text-anchor="end" fill="#dc2626" font-family="system-ui,sans-serif" font-size="14" font-weight="900">+</text>' +
        '<text x="72" y="159" text-anchor="end" fill="#475569" font-family="system-ui,sans-serif" font-size="15" font-weight="900">−</text>' +
        '<text x="64" y="145" text-anchor="end" fill="#0f172a" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" font-weight="800">' +
        s.voltage +
        " V</text>" +
        "</g>"
    );

    /* Amperemeter utama (I_tot) */
    svg.push(
      '<g aria-label="Amperemeter arus total ' +
        fmt(m.iTotal, 2) +
        ' Ampere">' +
        '<circle cx="98" cy="86" r="14" fill="#ffffff" stroke="#0f766e" stroke-width="2.5"/>' +
        '<text x="98" y="91" text-anchor="middle" fill="#0f766e" font-family="system-ui,sans-serif" font-size="13" font-weight="900">A</text>' +
        '<rect x="8" y="72" width="70" height="26" rx="8" fill="#ccfbf1" stroke="#0f766e" stroke-width="1.5"/>' +
        '<text x="43" y="89" text-anchor="middle" fill="#115e59" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11.5" font-weight="800">' +
        fmt(m.iTotal, 2) +
        " A</text>" +
        "</g>"
    );

    /* Sakelar Utama interaktif pada jalur bawah */
    var swColor = s.mainSwitch ? "#059669" : "#dc2626";
    var swLabel = s.mainSwitch ? "ON" : "OFF";
    svg.push(
      '<g data-sim-toggle-switch role="button" tabindex="0" aria-label="Sakelar utama saat ini ' +
        swLabel +
        '. Ketuk untuk mengubah." aria-pressed="' +
        (s.mainSwitch ? "true" : "false") +
        '" style="cursor:pointer;">' +
        '<rect x="118" y="196" width="84" height="58" rx="10" fill="transparent"/>' +
        '<rect x="132" y="210" width="56" height="24" fill="#f8fafc"/>' +
        '<circle cx="136" cy="222" r="4.8" fill="' +
        swColor +
        '"/>' +
        '<circle cx="184" cy="222" r="4.8" fill="' +
        swColor +
        '"/>' +
        (s.mainSwitch
          ? '<line x1="136" y1="222" x2="184" y2="222" stroke="' +
            swColor +
            '" stroke-width="4.2" stroke-linecap="round"/>'
          : '<line x1="136" y1="222" x2="178" y2="202" stroke="' +
            swColor +
            '" stroke-width="4.2" stroke-linecap="round"/>') +
        '<rect x="134" y="236" width="52" height="20" rx="10" fill="' +
        (s.mainSwitch ? "#dcfce7" : "#fee2e2") +
        '" stroke="' +
        swColor +
        '" stroke-width="1.3"/>' +
        '<text x="160" y="250" text-anchor="middle" fill="' +
        swColor +
        '" font-family="system-ui,sans-serif" font-size="10.5" font-weight="900">S: ' +
        swLabel +
        "</text>" +
        "</g>"
    );

    /* Posisi Beban R1, R2, R3 sesuai topologi */
    if (s.topology === "series") {
      svg.push(
        buildLoadSymbolSvg({
          idx: 1,
          x: 222,
          y: 58,
          vertical: false,
          active: s.active1,
          power: m.p1,
          current: m.i1,
          resistance: s.r1,
          voltage: m.v1
        })
      );
      svg.push(
        buildLoadSymbolSvg({
          idx: 2,
          x: 344,
          y: 58,
          vertical: false,
          active: s.active2,
          power: m.p2,
          current: m.i2,
          resistance: s.r2,
          voltage: m.v2
        })
      );
      svg.push(
        buildLoadSymbolSvg({
          idx: 3,
          x: 466,
          y: 58,
          vertical: false,
          active: s.active3,
          power: m.p3,
          current: m.i3,
          resistance: s.r3,
          voltage: m.v3
        })
      );
    } else if (s.topology === "parallel") {
      svg.push(
        buildLoadSymbolSvg({
          idx: 1,
          x: 236,
          y: 140,
          vertical: true,
          active: s.active1,
          power: m.p1,
          current: m.i1,
          resistance: s.r1,
          voltage: m.v1
        })
      );
      svg.push(
        buildLoadSymbolSvg({
          idx: 2,
          x: 396,
          y: 140,
          vertical: true,
          active: s.active2,
          power: m.p2,
          current: m.i2,
          resistance: s.r2,
          voltage: m.v2
        })
      );
      svg.push(
        buildLoadSymbolSvg({
          idx: 3,
          x: 556,
          y: 140,
          vertical: true,
          active: s.active3,
          power: m.p3,
          current: m.i3,
          resistance: s.r3,
          voltage: m.v3
        })
      );
    } else {
      svg.push(
        buildLoadSymbolSvg({
          idx: 1,
          x: 222,
          y: 58,
          vertical: false,
          active: s.active1,
          power: m.p1,
          current: m.i1,
          resistance: s.r1,
          voltage: m.v1
        })
      );
      svg.push(
        buildLoadSymbolSvg({
          idx: 2,
          x: 356,
          y: 140,
          vertical: true,
          active: s.active2,
          power: m.p2,
          current: m.i2,
          resistance: s.r2,
          voltage: m.v2
        })
      );
      svg.push(
        buildLoadSymbolSvg({
          idx: 3,
          x: 536,
          y: 140,
          vertical: true,
          active: s.active3,
          power: m.p3,
          current: m.i3,
          resistance: s.r3,
          voltage: m.v3
        })
      );
    }

    /* Ringkasan pembacaan Voltmeter di sudut kanan atas */
    svg.push(
      '<g aria-label="Pembacaan Voltmeter pada ' +
        esc(m.probeLabel) +
        '">' +
        '<rect x="462" y="238" width="166" height="30" rx="10" fill="#f5f3ff" stroke="#7c3aed" stroke-width="1.6"/>' +
        '<text x="476" y="257" fill="#6d28d9" font-family="system-ui,sans-serif" font-size="11" font-weight="800">V (' +
        esc(m.probeLabel) +
        "):</text>" +
        '<text x="618" y="257" text-anchor="end" fill="#4c1d95" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" font-weight="900">' +
        (m.probeVoltage === null ? "—" : fmt(m.probeVoltage, 2) + " V") +
        "</text>" +
        "</g>"
    );

    svg.push(
      '<text x="12" y="258" fill="#64748b" font-family="system-ui,sans-serif" font-size="10.5" font-weight="700">Ketuk sakelar, beban, atau lingkaran V untuk interaksi langsung</text>'
    );

    svg.push("</svg>");
    wrap.innerHTML = svg.join("\n");

    /* Simpan cache partikel untuk RAF */
    cacheAnimTracks(wrap, tracks);

    /* Pulihkan fokus keyboard SVG jika sebelumnya berada di dalam diagram */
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
     ANIMASI PARTIKEL ARUS RINGAN (requestAnimationFrame, cx/cy SAJA)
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

    if (!animLastTs) {
      animLastTs = ts;
    }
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
     RENDER STATUS, METER, GRAFIK BATANG & PANEL KONTROL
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
        '<span class="topo-tag ' +
        (s.topology === "parallel"
          ? "is-parallel"
          : s.topology === "mixed"
          ? "is-mixed"
          : "is-series") +
        '">' +
        esc(topologyLabel(s.topology)) +
        "</span>" +
        '<span style="font-size:0.78rem; font-weight:700; color:var(--text-muted);">' +
        formulaHint +
        "</span>";
    }

    var flowSlot = document.getElementById("sim-flow-legend-slot");
    if (flowSlot) {
      var isElec = s.flowMode === "electron";
      flowSlot.innerHTML =
        '<span style="display:inline-flex; align-items:center; gap:5px;">' +
        '<span style="display:inline-block; width:10px; height:10px; border-radius:50%; background:' +
        (isElec ? "#8b5cf6" : "#0ea5e9") +
        ';"></span>' +
        (isElec ? "Aliran elektron (− → +)" : "Arus konvensional (+ → −)") +
        "</span>";
    }

    var banner = document.getElementById("sim-feedback-banner");
    if (banner) {
      if (m.warnLevel === 2) {
        banner.innerHTML =
          '<div style="padding:7px 10px; border-radius:8px; background:#fef2f2; border:1.5px solid #dc2626; color:#7f1d1d; font-size:0.8rem; font-weight:700;">⚠ ' +
          esc(m.warnText) +
          "</div>";
      } else if (m.warnLevel === 1) {
        banner.innerHTML =
          '<div style="padding:7px 10px; border-radius:8px; background:#fffbeb; border:1.5px solid #d97706; color:#78350f; font-size:0.8rem; font-weight:700;">⚠ ' +
          esc(m.warnText) +
          "</div>";
      } else if (m.openReason) {
        banner.innerHTML =
          '<div style="padding:7px 10px; border-radius:8px; background:#f1f5f9; border:1.5px solid #94a3b8; color:#334155; font-size:0.8rem; font-weight:700;">ℹ ' +
          esc(m.openReason) +
          "</div>";
      } else {
        banner.innerHTML =
          '<div style="padding:7px 10px; border-radius:8px; background:#f0f9ff; border:1.5px solid #bae6fd; color:#0c4a6e; font-size:0.8rem; font-weight:700;">' +
          "Paling terang: <strong>" +
          esc(m.brightestText) +
          "</strong> &bull; Probe Voltmeter: <strong>" +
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
      '<div style="display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:6px;">',
      '  <div style="background:#ffffff; border:1.5px solid var(--border); border-radius:10px; padding:6px 8px; text-align:center;">',
      '    <div style="font-size:0.7rem; font-weight:800; color:var(--text-muted);">R<sub>total</sub></div>',
      '    <div class="meter-value" style="font-size:0.96rem; font-weight:900; color:var(--primary-dark);">' +
        fmtOhm(m.rTotal) +
        "</div>",
      "  </div>",
      '  <div style="background:#ffffff; border:1.5px solid var(--border); border-radius:10px; padding:6px 8px; text-align:center;">',
      '    <div style="font-size:0.7rem; font-weight:800; color:var(--text-muted);">I<sub>total</sub></div>',
      '    <div class="meter-value" style="font-size:0.96rem; font-weight:900; color:#0f766e;">' +
        fmt(m.iTotal, 2) +
        " A</div>",
      "  </div>",
      '  <div style="background:#ffffff; border:1.5px solid var(--border); border-radius:10px; padding:6px 8px; text-align:center;">',
      '    <div style="font-size:0.7rem; font-weight:800; color:var(--text-muted);">V (' +
        esc(m.probeLabel) +
        ")</div>",
      '    <div class="meter-value" style="font-size:0.96rem; font-weight:900; color:#6d28d9;">' +
        (m.probeVoltage === null ? "—" : fmt(m.probeVoltage, 2) + " V") +
        "</div>",
      "  </div>",
      '  <div style="background:#ffffff; border:1.5px solid var(--border); border-radius:10px; padding:6px 8px; text-align:center;">',
      '    <div style="font-size:0.7rem; font-weight:800; color:var(--text-muted);">P<sub>total</sub></div>',
      '    <div class="meter-value" style="font-size:0.96rem; font-weight:900; color:#b45309;">' +
        fmt(m.pTotal, 1) +
        " W</div>",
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
        '<div style="display:grid; grid-template-columns:34px minmax(0,1fr) 68px; gap:6px; align-items:center;">' +
          '<span style="font-size:0.78rem; font-weight:800; color:var(--text-main);">' +
          labels[i] +
          "</span>" +
          '<div style="height:12px; border-radius:999px; background:#e2e8f0; overflow:hidden;">' +
          '<div style="height:100%; width:' +
          pct.toFixed(1) +
          "%; background:" +
          (isLoadActive(i + 1) ? color : "#94a3b8") +
          '; border-radius:999px; transition:width 0.16s ease;"></div>' +
          "</div>" +
          '<span class="bar-val" style="font-size:0.76rem; font-weight:800; text-align:right; color:var(--text-main);">' +
          (v === null ? "—" : fmt(v, mode === "power" ? 1 : 2) + " " + unit) +
          "</span>" +
          "</div>"
      );
    }

    slot.innerHTML = [
      '<div style="background:#ffffff; border:1.5px solid var(--border); border-radius:10px; padding:7px 10px;">',
      '  <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px; margin-bottom:6px;">',
      '    <span style="font-size:0.76rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;">Perbandingan Tiap Beban</span>',
      '    <div style="display:flex; gap:4px;" role="group" aria-label="Pilih besaran grafik">',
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
      '  <div style="display:flex; flex-direction:column; gap:5px;">' +
        bars.join("") +
        "</div>",
      "</div>"
    ].join("\n");
  }

  function sliderRowHtml(key, label, value, min, max, unit) {
    return [
      '<div style="display:flex; flex-direction:column; gap:2px;">',
      '  <div style="display:flex; justify-content:space-between; align-items:center;">',
      '    <label for="sim-slider-' +
        key +
        '" style="font-size:0.78rem; font-weight:800; color:var(--text-main);">' +
        label +
        "</label>",
      '    <span id="sim-badge-' +
        key +
        '" class="control-val-badge" style="font-size:0.78rem; font-weight:900; color:var(--primary-dark);">' +
        value +
        " " +
        unit +
        "</span>",
      "  </div>",
      '  <div class="stepper-row" style="display:grid; grid-template-columns:44px minmax(0,1fr) 44px; gap:6px; align-items:center;">',
      '    <button type="button" class="stepper-btn btn btn-secondary" data-sim-step="' +
        key +
        ':-1" aria-label="Kurangi ' +
        esc(label) +
        '">−</button>',
      '    <input type="range" id="sim-slider-' +
        key +
        '" data-sim-slider="' +
        key +
        '" min="' +
        min +
        '" max="' +
        max +
        '" step="1" value="' +
        value +
        '" style="width:100%;">',
      '    <button type="button" class="stepper-btn btn btn-secondary" data-sim-step="' +
        key +
        ':1" aria-label="Tambah ' +
        esc(label) +
        '">+</button>',
      "  </div>",
      "</div>"
    ].join("\n");
  }

  function renderControls() {
    var slot = document.getElementById("sim-controls-slot");
    if (!slot) return;
    var s = simState;

    slot.innerHTML = [
      '<div style="display:flex; flex-direction:column; gap:7px;">',

      /* Topologi */
      '  <div>',
      '    <div style="font-size:0.72rem; font-weight:800; color:var(--text-muted); text-transform:uppercase; margin-bottom:4px;">Topologi Rangkaian</div>',
      '    <div style="display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:4px;" role="group" aria-label="Pilih topologi">',
      '      <button type="button" class="seg-btn btn' +
        (s.topology === "series" ? " btn-primary" : " btn-secondary") +
        '" data-sim-topo="series" aria-pressed="' +
        (s.topology === "series" ? "true" : "false") +
        '">Seri</button>',
      '      <button type="button" class="seg-btn btn' +
        (s.topology === "parallel" ? " btn-primary" : " btn-secondary") +
        '" data-sim-topo="parallel" aria-pressed="' +
        (s.topology === "parallel" ? "true" : "false") +
        '">Paralel</button>',
      '      <button type="button" class="seg-btn btn' +
        (s.topology === "mixed" ? " btn-primary" : " btn-secondary") +
        '" data-sim-topo="mixed" aria-pressed="' +
        (s.topology === "mixed" ? "true" : "false") +
        '">Campuran</button>',
      "    </div>",
      "  </div>",

      /* Beban & Arah arus */
      '  <div style="display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:6px;">',
      '    <button type="button" class="seg-btn btn btn-secondary" data-sim-toggle-type aria-label="Ganti simbol beban">' +
        (s.loadType === "lamp" ? "Beban: Lampu" : "Beban: Resistor") +
        "</button>",
      '    <button type="button" class="seg-btn btn btn-secondary" data-sim-toggle-flow aria-label="Ganti arah arus">' +
        (s.flowMode === "conventional" ? "Arus: + → −" : "Elektron: − → +") +
        "</button>",
      "  </div>",

      /* Skenario cepat 1-3 */
      '  <div>',
      '    <div style="font-size:0.72rem; font-weight:800; color:var(--text-muted); text-transform:uppercase; margin-bottom:4px;">Skenario Cepat</div>',
      '    <div style="display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:4px;">',
      '      <button type="button" class="preset-btn btn btn-secondary" data-sim-preset="s1">1. Identik</button>',
      '      <button type="button" class="preset-btn btn btn-secondary" data-sim-preset="s2">2. Berbeda</button>',
      '      <button type="button" class="preset-btn btn btn-secondary" data-sim-preset="s3">3. Putus R₂</button>',
      "    </div>",
      "  </div>",

      /* Slider V, R1, R2, R3 */
      sliderRowHtml("voltage", "Tegangan Sumber (V)", s.voltage, V_MIN, V_MAX, "V"),
      sliderRowHtml("r1", "Hambatan R₁", s.r1, R_MIN, R_MAX, "Ω"),
      sliderRowHtml("r2", "Hambatan R₂", s.r2, R_MIN, R_MAX, "Ω"),
      sliderRowHtml("r3", "Hambatan R₃", s.r3, R_MIN, R_MAX, "Ω"),

      /* Probe Voltmeter */
      '  <div>',
      '    <div style="font-size:0.72rem; font-weight:800; color:var(--text-muted); text-transform:uppercase; margin-bottom:4px;">Probe Voltmeter</div>',
      '    <div style="display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:4px;" role="group" aria-label="Pilih titik ukur voltmeter">',
      '      <button type="button" class="probe-pill btn' +
        (s.probeTarget === "source" ? " btn-primary" : " btn-secondary") +
        '" data-sim-probe="source" aria-pressed="' +
        (s.probeTarget === "source" ? "true" : "false") +
        '">V<sub>s</sub></button>',
      '      <button type="button" class="probe-pill btn' +
        (s.probeTarget === "1" ? " btn-primary" : " btn-secondary") +
        '" data-sim-probe="1" aria-pressed="' +
        (s.probeTarget === "1" ? "true" : "false") +
        '">R₁</button>',
      '      <button type="button" class="probe-pill btn' +
        (s.probeTarget === "2" ? " btn-primary" : " btn-secondary") +
        '" data-sim-probe="2" aria-pressed="' +
        (s.probeTarget === "2" ? "true" : "false") +
        '">R₂</button>',
      '      <button type="button" class="probe-pill btn' +
        (s.probeTarget === "3" ? " btn-primary" : " btn-secondary") +
        '" data-sim-probe="3" aria-pressed="' +
        (s.probeTarget === "3" ? "true" : "false") +
        '">R₃</button>',
      "    </div>",
      "  </div>",

      /* Tombol Aksi Utama */
      '  <div style="display:grid; grid-template-columns:1.2fr 1fr; gap:6px; margin-top:2px;">',
      '    <button type="button" class="btn btn-success" data-sim-action="record">Catat ke LKPD</button>',
      '    <button type="button" class="btn btn-outline-danger" data-sim-action="reset">Reset Eksperimen</button>',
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
     SNAPSHOT UNTUK MODUL LKPD & AKSI PRESET / RESET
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
     BINDING EVENT (DELEGASI AMAN, KEYBOARD SVG & VISIBILITYCHANGE)
     ------------------------------------------------------------------- */
  function bindEvents() {
    var screen = document.querySelector('[data-screen="simulasi"]');
    if (!screen) return;

    /* Input slider (tidak merender ulang kontrol agar drag tidak putus) */
    screen.addEventListener("input", function (event) {
      var el = event.target;
      if (!el || !el.hasAttribute || !el.hasAttribute("data-sim-slider")) return;
      var key = el.getAttribute("data-sim-slider");
      if (key === "voltage" || key === "r1" || key === "r2" || key === "r3") {
        setNumericParam(key, el.value);
      }
    });

    /* Klik kontrol & SVG interaktif */
    screen.addEventListener("click", function (event) {
      if (!event.target || typeof event.target.closest !== "function") return;

      var svgInteractive = event.target.closest(
        "[data-sim-toggle-switch], [data-sim-toggle-load], [data-sim-probe]"
      );
      if (svgInteractive && !svgInteractive.disabled) {
        /* Bedakan tombol probe di panel kontrol vs di dalam SVG */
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
          if (
            window.LabLkpd &&
            typeof window.LabLkpd.addRecord === "function"
          ) {
            window.LabLkpd.addRecord(buildSnapshot());
          } else {
            notify("Modul LKPD belum siap. Coba muat ulang halaman.", 2400);
          }
        } else if (act === "reset") {
          resetExperiment(false);
        }
      }
    });

    /* Aktivasi Enter / Space pada elemen <g role="button"> di dalam SVG */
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

    /* Hemat CPU/RAM saat tab disembunyikan (Hardening Tahap 3E) */
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        stopAnimLoop();
      } else {
        syncAnimLoop();
      }
    });

    /* Hormati prefers-reduced-motion secara dinamis */
    if (typeof window.matchMedia === "function") {
      reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (
        reducedMotionQuery &&
        typeof reducedMotionQuery.addEventListener === "function"
      ) {
        reducedMotionQuery.addEventListener("change", syncAnimLoop);
      } else if (
        reducedMotionQuery &&
        typeof reducedMotionQuery.addListener === "function"
      ) {
        reducedMotionQuery.addListener(syncAnimLoop);
      }
    }

    /* Sinkronisasi animasi ketika pindah layar SPA */
    if (window.LabApp && typeof window.LabApp.onStepChange === "function") {
      window.LabApp.onStepChange(function (stepId) {
        currentStepId = stepId;
        if (stepId === "simulasi") {
          updateVisualsOnly({ silent: true });
        } else {
          stopAnimLoop();
        }
      });
    }
  }

  /* -------------------------------------------------------------------
     API PUBLIK UNTUK MODUL LKPD & AUDIT
     ------------------------------------------------------------------- */
  window.LabSimulation = {
    getSnapshot: buildSnapshot,
    getState: function () {
      return cloneState(simState);
    },
    getMetrics: function () {
      return computeMetrics(simState);
    },
    applyPreset: applyPreset,
    reset: function () {
      resetExperiment(true);
    },
    render: function () {
      renderAll({ silent: true });
    }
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

    var initMetrics = computeMetrics(simState);
    lastWarnLevel = initMetrics.warnLevel;

    renderAll({ silent: true });
    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
