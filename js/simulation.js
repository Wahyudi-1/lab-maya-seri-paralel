/* =====================================================================
   Lab Maya: Rangkaian Listrik Seri dan Paralel
   Modul Simulasi Inti (js/simulation.js)
   - Topologi: Seri, Paralel, Campuran R1 + (R2 || R3)
   - Asumsi: Baterai ideal r = 0 Ohm, kabel ideal
   - 100% Offline, Kompatibel IFP Touch & Peramban Lintas OS
   ===================================================================== */

(function () {
  "use strict";

  var STORAGE_KEY_LKPD = "lab_maya_sp_lkpd_records_v1";
  var MAX_LKPD_RECORDS = 25;
  var SVG_NS = "http://www.w3.org/2000/svg";

  var DEFAULT_STATE = {
    topology: "series",          /* "series" | "parallel" | "mixed" */
    loadMode: "lamp",            /* "lamp" | "resistor" */
    flowDirection: "conventional", /* "conventional" | "electron" */
    mainSwitch: true,
    voltage: 12,                 /* 3 - 24 V */
    resistances: [6, 6, 6],      /* 2 - 20 Ohm untuk R1, R2, R3 */
    active: [true, true, true],  /* true = tersambung, false = putus */
    probeTarget: "source",       /* "source" | "r1" | "r2" | "r3" | "rp" */
    compareMetric: "I"           /* "I" | "V" | "P" */
  };

  var SCENARIOS = [
    {
      id: "identik",
      label: "Skenario 1: Hambatan Identik",
      tag: "6 | 6 | 6 Ω",
      voltage: 12,
      resistances: [6, 6, 6],
      active: [true, true, true],
      mainSwitch: true
    },
    {
      id: "berbeda",
      label: "Skenario 2: Hambatan Berbeda",
      tag: "3 | 6 | 12 Ω",
      voltage: 12,
      resistances: [3, 6, 12],
      active: [true, true, true],
      mainSwitch: true
    },
    {
      id: "putus",
      label: "Skenario 3: Uji Lampu Putus",
      tag: "R₂ Putus",
      voltage: 12,
      resistances: [6, 6, 6],
      active: [true, false, true],
      mainSwitch: true
    }
  ];

  var simState = cloneDefault();
  var lastMetrics = null;
  var lastWarnLevel = 0; /* 0 normal, 1 amber (>4A), 2 danger (>8A) */

  /* State animasi requestAnimationFrame (hanya mutasi cx/cy node SVG) */
  var animRafId = null;
  var animLastTs = 0;
  var animSegments = [];
  var isRunningOnSimScreen = false;
  var reducedMotionQuery = null;

  function cloneDefault() {
    return {
      topology: DEFAULT_STATE.topology,
      loadMode: DEFAULT_STATE.loadMode,
      flowDirection: DEFAULT_STATE.flowDirection,
      mainSwitch: DEFAULT_STATE.mainSwitch,
      voltage: DEFAULT_STATE.voltage,
      resistances: DEFAULT_STATE.resistances.slice(),
      active: DEFAULT_STATE.active.slice(),
      probeTarget: DEFAULT_STATE.probeTarget,
      compareMetric: DEFAULT_STATE.compareMetric
    };
  }

  function isReducedMotion() {
    if (!reducedMotionQuery && typeof window.matchMedia === "function") {
      reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    }
    return reducedMotionQuery ? reducedMotionQuery.matches : false;
  }

  function fmt(num, digits) {
    if (num === null || num === undefined || isNaN(num)) return "—";
    if (!isFinite(num)) return "∞";
    var d = typeof digits === "number" ? digits : 2;
    return Number(num).toFixed(d).replace(".", ",");
  }

  function fmtOhm(num) {
    if (!isFinite(num)) return "∞ (Terbuka)";
    return fmt(num, 2) + " Ω";
  }

  function topologyLabel(topo) {
    if (topo === "parallel") return "Paralel";
    if (topo === "mixed") return "Campuran";
    return "Seri";
  }

  function esc(text) {
    if (window.LabApp && typeof window.LabApp.escapeHtml === "function") {
      return window.LabApp.escapeHtml(text);
    }
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* -------------------------------------------------------------------
     ENGINE PERHITUNGAN FISIKA AKURAT (Asumsi Baterai Ideal r = 0 Ohm)
     ------------------------------------------------------------------- */
  function calculateCircuit(s) {
    var R1 = s.resistances[0];
    var R2 = s.resistances[1];
    var R3 = s.resistances[2];
    var a1 = s.active[0];
    var a2 = s.active[1];
    var a3 = s.active[2];
    var Vs = s.voltage;
    var sw = s.mainSwitch;

    var rTotal = Infinity;
    var rParallel = null;
    var iTotal = 0;
    var currents = [0, 0, 0];
    var voltages = [0, 0, 0];
    var powers = [0, 0, 0];
    var v23 = 0;
    var brokenCount = (!a1 ? 1 : 0) + (!a2 ? 1 : 0) + (!a3 ? 1 : 0);
    var isOpenCircuit = false;

    if (s.topology === "series") {
      if (a1 && a2 && a3) {
        rTotal = R1 + R2 + R3;
        if (sw) {
          iTotal = Vs / rTotal;
          currents = [iTotal, iTotal, iTotal];
          voltages = [iTotal * R1, iTotal * R2, iTotal * R3];
          powers = [
            voltages[0] * currents[0],
            voltages[1] * currents[1],
            voltages[2] * currents[2]
          ];
        }
      } else {
        isOpenCircuit = true;
        rTotal = Infinity;
        if (sw) {
          if (brokenCount === 1) {
            voltages = [!a1 ? Vs : 0, !a2 ? Vs : 0, !a3 ? Vs : 0];
          } else {
            voltages = [!a1 ? null : 0, !a2 ? null : 0, !a3 ? null : 0];
          }
        }
      }
    } else if (s.topology === "parallel") {
      var g = (a1 ? 1 / R1 : 0) + (a2 ? 1 / R2 : 0) + (a3 ? 1 / R3 : 0);
      if (g > 0) {
        rTotal = 1 / g;
        if (sw) {
          currents = [
            a1 ? Vs / R1 : 0,
            a2 ? Vs / R2 : 0,
            a3 ? Vs / R3 : 0
          ];
          voltages = [Vs, Vs, Vs]; /* Beda potensial antarterminal cabang tetap V sumber */
          powers = [
            voltages[0] * currents[0],
            voltages[1] * currents[1],
            voltages[2] * currents[2]
          ];
          iTotal = currents[0] + currents[1] + currents[2];
        }
      } else {
        isOpenCircuit = true;
        rTotal = Infinity;
        if (sw) {
          voltages = [Vs, Vs, Vs];
        }
      }
    } else {
      /* Campuran: R1 seri terhadap (R2 || R3) */
      var gp = (a2 ? 1 / R2 : 0) + (a3 ? 1 / R3 : 0);
      rParallel = gp > 0 ? 1 / gp : Infinity;

      if (a1 && gp > 0) {
        rTotal = R1 + rParallel;
        if (sw) {
          iTotal = Vs / rTotal;
          currents[0] = iTotal;
          voltages[0] = iTotal * R1;
          powers[0] = voltages[0] * currents[0];
          v23 = Vs - voltages[0];

          currents[1] = a2 ? v23 / R2 : 0;
          currents[2] = a3 ? v23 / R3 : 0;
          voltages[1] = v23;
          voltages[2] = v23;
          powers[1] = voltages[1] * currents[1];
          powers[2] = voltages[2] * currents[2];
        }
      } else {
        isOpenCircuit = true;
        rTotal = Infinity;
        if (sw) {
          if (!a1 && gp > 0) {
            /* Putus hanya di jalur utama R1 */
            voltages = [Vs, 0, 0];
            v23 = 0;
          } else if (a1 && gp === 0) {
            /* R1 utuh tetapi kedua cabang paralel putus */
            voltages = [0, Vs, Vs];
            v23 = Vs;
          } else {
            /* Putus di R1 dan kedua cabang paralel */
            voltages = [null, null, null];
            v23 = null;
          }
        }
      }
    }

    var pTotal = powers[0] + powers[1] + powers[2];
    var probeVoltage = sw ? Vs : 0;
    var probeLabel = "Sumber (Vₜₒₜ)";

    if (s.probeTarget === "r1") {
      probeVoltage = voltages[0];
      probeLabel = (s.loadMode === "lamp" ? "Lampu L₁" : "Resistor R₁") + " (V₁)";
    } else if (s.probeTarget === "r2") {
      probeVoltage = voltages[1];
      probeLabel = (s.loadMode === "lamp" ? "Lampu L₂" : "Resistor R₂") + " (V₂)";
    } else if (s.probeTarget === "r3") {
      probeVoltage = voltages[2];
      probeLabel = (s.loadMode === "lamp" ? "Lampu L₃" : "Resistor R₃") + " (V₃)";
    } else if (s.probeTarget === "rp" && s.topology === "mixed") {
      probeVoltage = sw ? v23 : 0;
      probeLabel = "Blok Paralel (V₂₃)";
    }

    var warnLevel = 0;
    if (iTotal > 8) warnLevel = 2;
    else if (iTotal > 4) warnLevel = 1;

    return {
      rTotal: rTotal,
      rParallel: rParallel,
      iTotal: iTotal,
      pTotal: pTotal,
      currents: currents,
      voltages: voltages,
      powers: powers,
      v23: v23,
      probeVoltage: probeVoltage,
      probeLabel: probeLabel,
      isOpenCircuit: isOpenCircuit,
      brokenCount: brokenCount,
      warnLevel: warnLevel
    };
  }

  /* -------------------------------------------------------------------
     BANTUAN VISUAL KECERAHAN LAMPU & TEKS UMPAN BALIK FISIKA
     ------------------------------------------------------------------- */
  function brightnessLevel(powerW) {
    if (!powerW || powerW <= 0.005) return 0;
    /* Kurva akar agar perbedaan 1 W vs 12 W vs 48 W tetap tampak jelas */
    return Math.min(1, Math.pow(powerW / 32, 0.48));
  }

  function buildFeedbackText(s, m) {
    var namaBeban = s.loadMode === "lamp" ? "lampu" : "resistor";
    var kodeBeban = s.loadMode === "lamp" ? "L" : "R";

    if (!s.mainSwitch) {
      return {
        tone: "normal",
        text: "Sakelar utama TERBUKA (OFF): tidak ada arus yang mengalir (I = 0,00 A). Ketuk sakelar utama pada skema untuk menyalakan rangkaian."
      };
    }

    if (m.warnLevel === 2) {
      return {
        tone: "danger",
        text:
          "PERINGATAN ARUS SANGAT TINGGI (" +
          fmt(m.iTotal) +
          " A, daya " +
          fmt(m.pTotal, 1) +
          " W)! Pada praktik nyata, kabel berisiko panas atau sekring putus. Turunkan tegangan V atau naikkan hambatan R."
      };
    }

    var note = "";
    if (s.topology === "series") {
      if (m.isOpenCircuit) {
        note =
          "Rangkaian seri TERPUTUS: begitu satu " +
          namaBeban +
          " putus, seluruh jalur berhenti sehingga semua " +
          namaBeban +
          " padam (I = 0,00 A).";
      } else {
        var r = s.resistances;
        var allSame = r[0] === r[1] && r[1] === r[2];
        if (allSame) {
          note =
            "Seri seimbang: arus sama di semua titik (" +
            fmt(m.iTotal) +
            " A) dan tegangan terbagi rata (" +
            fmt(m.voltages[0]) +
            " V tiap beban), sehingga ketiga " +
            namaBeban +
            " menyala sama terang.";
        } else {
          var idxMax = 0;
          if (m.powers[1] > m.powers[idxMax]) idxMax = 1;
          if (m.powers[2] > m.powers[idxMax]) idxMax = 2;
          note =
            "Seri (arus sama " +
            fmt(m.iTotal) +
            " A): karena P = I²·R, beban berhambatan TERBESAR (" +
            kodeBeban +
            (idxMax + 1) +
            " = " +
            r[idxMax] +
            " Ω) menyerap daya terbesar (" +
            fmt(m.powers[idxMax], 1) +
            " W)" +
            (s.loadMode === "lamp" ? " dan menyala paling terang." : ".");
        }
      }
    } else if (s.topology === "parallel") {
      if (m.isOpenCircuit) {
        note = "Seluruh cabang paralel putus sehingga I_total = 0,00 A.";
      } else {
        var rp = s.resistances;
        var activeIdx = [];
        var i;
        for (i = 0; i < 3; i++) {
          if (s.active[i]) activeIdx.push(i);
        }
        if (m.brokenCount > 0) {
          note =
            "Cabang putus tidak mengganggu cabang lain! Beban yang masih tersambung tetap mendapat tegangan penuh " +
            s.voltage +
            " V. Hukum I Kirchhoff: I₁ + I₂ + I₃ = " +
            fmt(m.iTotal) +
            " A.";
        } else if (rp[0] === rp[1] && rp[1] === rp[2]) {
          note =
            "Paralel seimbang: setiap cabang mendapat tegangan penuh " +
            s.voltage +
            " V dan arus sama (" +
            fmt(m.currents[0]) +
            " A), sehingga total arus I_tot = " +
            fmt(m.iTotal) +
            " A.";
        } else {
          var pMaxIdx = activeIdx[0];
          for (i = 1; i < activeIdx.length; i++) {
            if (m.powers[activeIdx[i]] > m.powers[pMaxIdx]) pMaxIdx = activeIdx[i];
          }
          note =
            "Paralel (V sama " +
            s.voltage +
            " V): karena P = V²/R, beban berhambatan TERKECIL (" +
            kodeBeban +
            (pMaxIdx + 1) +
            " = " +
            rp[pMaxIdx] +
            " Ω) menarik arus & daya terbesar (" +
            fmt(m.powers[pMaxIdx], 1) +
            " W)" +
            (s.loadMode === "lamp" ? " dan menyala paling terang." : ".");
        }
      }
    } else {
      /* Campuran */
      if (!s.active[0]) {
        note =
          "Beban utama " +
          kodeBeban +
          "₁ putus sehingga seluruh jalur terhenti: " +
          kodeBeban +
          "₂ dan " +
          kodeBeban +
          "₃ ikut padam meskipun cabang paralelnya masih utuh.";
      } else if (!s.active[1] && !s.active[2]) {
        note =
          "Kedua cabang paralel (" +
          kodeBeban +
          "₂ dan " +
          kodeBeban +
          "₃) putus sehingga jalur terbuka dan arus turun ke 0,00 A.";
      } else if (!s.active[1] || !s.active[2]) {
        var aliveBranch = s.active[1] ? 2 : 3;
        var deadBranch = s.active[1] ? 3 : 2;
        note =
          "Saat " +
          kodeBeban +
          deadBranch +
          " putus, " +
          kodeBeban +
          "₁ dan " +
          kodeBeban +
          aliveBranch +
          " berubah menjadi rangkaian seri murni: hambatan total naik, sehingga arus utama turun (" +
          kodeBeban +
          "₁ meredup), sedangkan " +
          kodeBeban +
          aliveBranch +
          " mendapat porsi tegangan lebih besar dan menyala lebih terang!";
      } else {
        note =
          "Campuran: V₁ (" +
          fmt(m.voltages[0]) +
          " V) + V₂₃ (" +
          fmt(m.v23) +
          " V) = " +
          s.voltage +
          " V. Pada simpul paralel berlaku I₁ (" +
          fmt(m.currents[0]) +
          " A) = I₂ (" +
          fmt(m.currents[1]) +
          " A) + I₃ (" +
          fmt(m.currents[2]) +
          " A).";
      }
    }

    if (m.warnLevel === 1) {
      return {
        tone: "warning",
        text: "Arus tinggi (" + fmt(m.iTotal) + " A > 4 A) — amati panas beban! " + note
      };
    }

    return { tone: "normal", text: note };
  }

  /* -------------------------------------------------------------------
     RENDER TOOLBAR ATAS (Topologi, Jenis Beban, Arah Arus)
     ------------------------------------------------------------------- */
  function renderToolbar() {
    var box = document.getElementById("sim-toolbar");
    if (!box) return;

    box.innerHTML = [
      '<div class="tool-seg-group" role="group" aria-label="Pilih topologi rangkaian">',
      '  <button type="button" class="seg-btn' + (simState.topology === "series" ? " is-active" : "") + '" data-sim-topo="series" aria-pressed="' + (simState.topology === "series") + '">Seri</button>',
      '  <button type="button" class="seg-btn' + (simState.topology === "parallel" ? " is-active" : "") + '" data-sim-topo="parallel" aria-pressed="' + (simState.topology === "parallel") + '">Paralel</button>',
      '  <button type="button" class="seg-btn' + (simState.topology === "mixed" ? " is-active" : "") + '" data-sim-topo="mixed" aria-pressed="' + (simState.topology === "mixed") + '">Campuran</button>',
      '</div>',

      '<div class="tool-seg-group" role="group" aria-label="Pilih tampilan komponen beban">',
      '  <button type="button" class="seg-btn' + (simState.loadMode === "lamp" ? " is-active" : "") + '" data-sim-load="lamp" aria-pressed="' + (simState.loadMode === "lamp") + '">Lampu</button>',
      '  <button type="button" class="seg-btn' + (simState.loadMode === "resistor" ? " is-active" : "") + '" data-sim-load="resistor" aria-pressed="' + (simState.loadMode === "resistor") + '">Resistor</button>',
      '</div>',

      '<div class="tool-seg-group" role="group" aria-label="Pilih indikator arah arus listrik">',
      '  <button type="button" class="seg-btn' + (simState.flowDirection === "conventional" ? " is-active" : "") + '" data-sim-flow="conventional" aria-pressed="' + (simState.flowDirection === "conventional") + '">Arus (+→−)</button>',
      '  <button type="button" class="seg-btn' + (simState.flowDirection === "electron" ? " is-active" : "") + '" data-sim-flow="electron" aria-pressed="' + (simState.flowDirection === "electron") + '">Elektron (−→+)</button>',
      '</div>'
    ].join("\n");
  }

  /* -------------------------------------------------------------------
     PEMBUAT ELEMEN SVG INTERAKTIF (Baterai, Sakelar, Beban, Amperemeter, Voltmeter)
     ------------------------------------------------------------------- */
  function svgBattery(x, cy, voltage) {
    return [
      '<g aria-label="Sumber tegangan ' + voltage + ' Volt">',
      '  <rect x="' + (x - 20) + '" y="' + (cy - 18) + '" width="40" height="36" fill="#ffffff"/>',
      '  <line x1="' + (x - 20) + '" y1="' + (cy - 14) + '" x2="' + (x + 20) + '" y2="' + (cy - 14) + '" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>',
      '  <line x1="' + (x - 10) + '" y1="' + (cy + 14) + '" x2="' + (x + 10) + '" y2="' + (cy + 14) + '" stroke="#0f172a" stroke-width="6.5" stroke-linecap="round"/>',
      '  <text x="' + (x - 28) + '" y="' + (cy - 11) + '" text-anchor="end" fill="#b91c1c" font-family="system-ui,sans-serif" font-size="16" font-weight="800">+</text>',
      '  <text x="' + (x - 28) + '" y="' + (cy + 19) + '" text-anchor="end" fill="#475569" font-family="system-ui,sans-serif" font-size="18" font-weight="800">−</text>',
      '  <rect x="' + (x - 56) + '" y="' + (cy - 11) + '" width="36" height="22" rx="6" fill="#e0f2fe" stroke="#0369a1" stroke-width="1.5"/>',
      '  <text x="' + (x - 38) + '" y="' + (cy + 4) + '" text-anchor="middle" fill="#075985" font-family="ui-monospace,monospace" font-size="11" font-weight="800">' + voltage + 'V</text>',
      '</g>'
    ].join("");
  }

  function svgMainSwitch(x, y, isClosed) {
    var statusText = isClosed ? "SAKELAR: ON" : "SAKELAR: OFF";
    var badgeFill = isClosed ? "#dcfce7" : "#fee2e2";
    var badgeStroke = isClosed ? "#15803d" : "#b91c1c";
    var textFill = isClosed ? "#14532d" : "#7f1d1d";
    var blade = isClosed
      ? '<line x1="' + (x - 22) + '" y1="' + y + '" x2="' + (x + 22) + '" y2="' + y + '" stroke="#15803d" stroke-width="5" stroke-linecap="round"/>'
      : '<line x1="' + (x - 22) + '" y1="' + y + '" x2="' + (x + 16) + '" y2="' + (y - 20) + '" stroke="#b91c1c" stroke-width="5" stroke-linecap="round"/>';

    return [
      '<g class="svg-hit-target" role="button" tabindex="0" data-sim-toggle-switch="1" aria-label="Sakelar utama, kondisi saat ini ' + (isClosed ? "tertutup menyala" : "terbuka mati") + '. Ketuk untuk mengubah.">',
      '  <rect class="hit-ring" x="' + (x - 42) + '" y="' + (y - 28) + '" width="84" height="62" rx="10" fill="transparent" stroke="transparent" stroke-width="2"/>',
      '  <rect x="' + (x - 26) + '" y="' + (y - 6) + '" width="52" height="12" fill="#ffffff"/>',
      blade,
      '  <circle cx="' + (x - 22) + '" cy="' + y + '" r="5" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>',
      '  <circle cx="' + (x + 22) + '" cy="' + y + '" r="5" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>',
      '  <rect x="' + (x - 44) + '" y="' + (y + 12) + '" width="88" height="20" rx="10" fill="' + badgeFill + '" stroke="' + badgeStroke + '" stroke-width="1.5"/>',
      '  <text x="' + x + '" y="' + (y + 26) + '" text-anchor="middle" fill="' + textFill + '" font-family="system-ui,sans-serif" font-size="9.5" font-weight="800">' + statusText + '</text>',
      '</g>'
    ].join("");
  }

  function svgAmmeter(x, y, currentA) {
    return [
      '<g aria-label="Amperemeter utama ' + fmt(currentA) + ' Ampere">',
      '  <circle cx="' + x + '" cy="' + y + '" r="20" fill="#ecfdf5" stroke="#0f766e" stroke-width="2.8"/>',
      '  <text x="' + x + '" y="' + (y - 2) + '" text-anchor="middle" fill="#0f766e" font-family="system-ui,sans-serif" font-size="13" font-weight="900">A</text>',
      '  <text x="' + x + '" y="' + (y + 11) + '" text-anchor="middle" fill="#134e4a" font-family="ui-monospace,monospace" font-size="8.5" font-weight="800">' + fmt(currentA, 2) + '</text>',
      '</g>'
    ].join("");
  }

  function svgLoadComponent(opts) {
    var idx = opts.index;
    var x = opts.x;
    var y = opts.y;
    var vertical = Boolean(opts.vertical);
    var labelPos = opts.labelPos || "below"; /* "below" | "right" */
    var isActive = simState.active[idx];
    var R = simState.resistances[idx];
    var I = opts.current;
    var V = opts.voltage;
    var P = opts.power;
    var code = (simState.loadMode === "lamp" ? "L" : "R") + (idx + 1);
    var b = isActive ? brightnessLevel(P) : 0;

    var parts = [];
    parts.push(
      '<g class="svg-hit-target" role="button" tabindex="0" data-sim-toggle-load="' +
        idx +
        '" aria-label="' +
        (simState.loadMode === "lamp" ? "Lampu " : "Resistor ") +
        (idx + 1) +
        " hambatan " +
        R +
        " Ohm, status " +
        (isActive ? "tersambung" : "putus") +
        '. Ketuk untuk mengubah.">'
    );

    /* Kotak sentuh lega ramah IFP */
    parts.push(
      '<rect class="hit-ring" x="' +
        (x - 38) +
        '" y="' +
        (y - 38) +
        '" width="76" height="76" rx="12" fill="transparent" stroke="transparent" stroke-width="2"/>'
    );

    /* Kosongkan garis kabel di belakang komponen */
    if (vertical) {
      parts.push('<rect x="' + (x - 16) + '" y="' + (y - 30) + '" width="32" height="60" fill="#ffffff"/>');
    } else {
      parts.push('<rect x="' + (x - 32) + '" y="' + (y - 16) + '" width="64" height="32" fill="#ffffff"/>');
    }

    if (simState.loadMode === "lamp") {
      /* Pendaran daya lampu (tanpa feGaussianBlur agar ringan di IFP/browser lama) */
      if (b > 0.02) {
        var glowR = 26 + b * 24;
        var glowAlpha = (0.22 + b * 0.65).toFixed(2);
        parts.push(
          '<circle cx="' + x + '" cy="' + y + '" r="' + glowR.toFixed(1) + '" fill="url(#sim-bulb-glow)" opacity="' + glowAlpha + '"/>'
        );
      }

      /* Kaca lampu */
      var bulbFill = "#f1f5f9";
      var bulbStroke = "#64748b";
      var filamentColor = "#64748b";

      if (!isActive) {
        bulbFill = "#fee2e2";
        bulbStroke = "#b91c1c";
        filamentColor = "#b91c1c";
      } else if (b > 0.68) {
        bulbFill = "#fef08a";
        bulbStroke = "#ca8a04";
        filamentColor = "#b45309";
      } else if (b > 0.3) {
        bulbFill = "#fef3c7";
        bulbStroke = "#d97706";
        filamentColor = "#92400e";
      } else if (b > 0.02) {
        bulbFill = "#fffbeb";
        bulbStroke = "#d97706";
        filamentColor = "#b45309";
      }

      parts.push(
        '<circle cx="' + x + '" cy="' + y + '" r="22" fill="' + bulbFill + '" stroke="' + bulbStroke + '" stroke-width="3"/>'
      );

      if (isActive) {
        parts.push(
          '<path d="M ' + (x - 11) + " " + y + " L " + (x - 5) + " " + (y - 8) + " L " + (x + 2) + " " + (y + 8) + " L " + (x + 8) + " " + (y - 5) + " L " + (x + 11) + " " + y + '" fill="none" stroke="' + filamentColor + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>'
        );
      } else {
        /* Indikator putus yang sangat jelas (aksesibel buta warna) */
        parts.push(
          '<path d="M ' + (x - 12) + " " + (y - 10) + " L " + (x + 12) + " " + (y + 10) + " M " + (x + 12) + " " + (y - 10) + " L " + (x - 12) + " " + (y + 10) + '" fill="none" stroke="#b91c1c" stroke-width="3.2" stroke-linecap="round"/>'
        );
      }
    } else {
      /* Mode Resistor Zigzag IEC/Buku Teks */
      var strokeCol = !isActive ? "#b91c1c" : b > 0.45 ? "#c2410c" : "#0369a1";
      var bgTint = !isActive ? "#fee2e2" : b > 0.65 ? "#ffedd5" : "#e0f2fe";
      if (vertical) {
        parts.push('<rect x="' + (x - 15) + '" y="' + (y - 28) + '" width="30" height="56" rx="6" fill="' + bgTint + '" opacity="0.7"/>');
        if (isActive) {
          parts.push(
            '<polyline points="' +
              x + "," + (y - 30) + " " +
              x + "," + (y - 24) + " " +
              (x - 10) + "," + (y - 18) + " " +
              (x + 10) + "," + (y - 9) + " " +
              (x - 10) + "," + y + " " +
              (x + 10) + "," + (y + 9) + " " +
              (x - 10) + "," + (y + 18) + " " +
              x + "," + (y + 24) + " " +
              x + "," + (y + 30) +
              '" fill="none" stroke="' + strokeCol + '" stroke-width="3.2" stroke-linejoin="round"/>'
          );
        } else {
          parts.push(
            '<line x1="' + x + '" y1="' + (y - 30) + '" x2="' + x + '" y2="' + (y - 12) + '" stroke="#b91c1c" stroke-width="3"/>' +
            '<line x1="' + x + '" y1="' + (y + 12) + '" x2="' + x + '" y2="' + (y + 30) + '" stroke="#b91c1c" stroke-width="3"/>' +
            '<path d="M ' + (x - 10) + " " + (y - 10) + " L " + (x + 10) + " " + (y + 10) + " M " + (x + 10) + " " + (y - 10) + " L " + (x - 10) + " " + (y + 10) + '" stroke="#b91c1c" stroke-width="3" stroke-linecap="round"/>'
          );
        }
      } else {
        parts.push('<rect x="' + (x - 30) + '" y="' + (y - 15) + '" width="60" height="30" rx="6" fill="' + bgTint + '" opacity="0.7"/>');
        if (isActive) {
          parts.push(
            '<polyline points="' +
              (x - 32) + "," + y + " " +
              (x - 24) + "," + y + " " +
              (x - 18) + "," + (y - 10) + " " +
              (x - 9) + "," + (y + 10) + " " +
              x + "," + (y - 10) + " " +
              (x + 9) + "," + (y + 10) + " " +
              (x + 18) + "," + (y - 10) + " " +
              (x + 24) + "," + y + " " +
              (x + 32) + "," + y +
              '" fill="none" stroke="' + strokeCol + '" stroke-width="3.2" stroke-linejoin="round"/>'
          );
        } else {
          parts.push(
            '<line x1="' + (x - 32) + '" y1="' + y + '" x2="' + (x - 12) + '" y2="' + y + '" stroke="#b91c1c" stroke-width="3"/>' +
            '<line x1="' + (x + 12) + '" y1="' + y + '" x2="' + (x + 32) + '" y2="' + y + '" stroke="#b91c1c" stroke-width="3"/>' +
            '<path d="M ' + (x - 10) + " " + (y - 10) + " L " + (x + 10) + " " + (y + 10) + " M " + (x + 10) + " " + (y - 10) + " L " + (x - 10) + " " + (y + 10) + '" stroke="#b91c1c" stroke-width="3" stroke-linecap="round"/>'
          );
        }
      }
    }

    /* Badge label & data ringkas */
    var lx = labelPos === "right" ? x + 28 : x;
    var anchor = labelPos === "right" ? "start" : "middle";
    var ly = labelPos === "right" ? y - 16 : y + 38;

    parts.push(
      '<text x="' + lx + '" y="' + ly + '" text-anchor="' + anchor + '" fill="#0f172a" font-family="system-ui,sans-serif" font-size="11.5" font-weight="800">' +
        code +
        " = " +
        R +
        " Ω</text>"
    );

    if (!isActive) {
      var bx = labelPos === "right" ? lx : x - 24;
      parts.push(
        '<rect x="' + bx + '" y="' + (ly + 5) + '" width="48" height="16" rx="8" fill="#b91c1c"/>' +
        '<text x="' + (bx + 24) + '" y="' + (ly + 16.5) + '" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="9" font-weight="800">PUTUS</text>'
      );
    } else {
      parts.push(
        '<text x="' + lx + '" y="' + (ly + 15) + '" text-anchor="' + anchor + '" fill="#0f766e" font-family="ui-monospace,monospace" font-size="10.2" font-weight="800">I=' + fmt(I) + "A</text>" +
        '<text x="' + lx + '" y="' + (ly + 28) + '" text-anchor="' + anchor + '" fill="#1d4ed8" font-family="ui-monospace,monospace" font-size="10.2" font-weight="800">V=' + fmt(V) + "V</text>" +
        '<text x="' + lx + '" y="' + (ly + 41) + '" text-anchor="' + anchor + '" fill="#b45309" font-family="ui-monospace,monospace" font-size="10.2" font-weight="800">P=' + fmt(P, 1) + "W</text>"
      );
    }

    parts.push("</g>");
    return parts.join("");
  }

  function svgVoltmeter(x, y, leadPath, voltageVal) {
    return [
      '<g pointer-events="none" aria-label="Voltmeter virtual mengukur ' + fmt(voltageVal) + ' Volt">',
      '  <path d="' + leadPath + '" fill="none" stroke="#2563eb" stroke-width="2.2" stroke-dasharray="5 4"/>',
      '  <circle cx="' + x + '" cy="' + y + '" r="16" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2.6"/>',
      '  <text x="' + x + '" y="' + (y - 1) + '" text-anchor="middle" fill="#1d4ed8" font-family="system-ui,sans-serif" font-size="11.5" font-weight="900">V</text>',
      '  <text x="' + x + '" y="' + (y + 10) + '" text-anchor="middle" fill="#1e3a8a" font-family="ui-monospace,monospace" font-size="7.8" font-weight="800">' + fmt(voltageVal, 1) + '</text>',
      '</g>'
    ].join("");
  }

  /* -------------------------------------------------------------------
     GAMBAR SKEMA UTAMA + KALKULASI SEGMEN PARTIKEL ARUS
     ------------------------------------------------------------------- */
  function buildCircuitDiagram(s, m) {
    var wireColor = s.mainSwitch && !m.isOpenCircuit ? "#334155" : "#64748b";
    var body = [];
    var segments = [];

    if (s.topology === "series") {
      var topY = 114;
      var botY = 268;
      var leftX = 122;
      var rightX = 652;
      var midY = 191;

      /* Kabel Utama */
      body.push(
        '<path d="M ' + leftX + " " + (midY - 14) + " L " + leftX + " " + topY + " L " + rightX + " " + topY + " L " + rightX + " " + botY + " L " + leftX + " " + botY + " L " + leftX + " " + (midY + 14) + '" fill="none" stroke="' + wireColor + '" stroke-width="4.5" stroke-linejoin="round"/>'
      );

      /* Layer partikel arus */
      body.push('<g id="sim-particles-layer" pointer-events="none"></g>');

      /* Komponen */
      body.push(svgBattery(leftX, midY, s.voltage));
      body.push(svgMainSwitch(265, botY, s.mainSwitch));
      body.push(svgAmmeter(505, botY, m.iTotal));

      body.push(svgLoadComponent({ index: 0, x: 232, y: topY, vertical: false, labelPos: "below", current: m.currents[0], voltage: m.voltages[0], power: m.powers[0] }));
      body.push(svgLoadComponent({ index: 1, x: 392, y: topY, vertical: false, labelPos: "below", current: m.currents[1], voltage: m.voltages[1], power: m.powers[1] }));
      body.push(svgLoadComponent({ index: 2, x: 552, y: topY, vertical: false, labelPos: "below", current: m.currents[2], voltage: m.voltages[2], power: m.powers[2] }));

      /* Voltmeter probe */
      if (s.probeTarget === "source") {
        body.push(svgVoltmeter(48, midY, "M " + leftX + " " + (midY - 48) + " L 48 " + (midY - 48) + " L 48 " + (midY + 48) + " L " + leftX + " " + (midY + 48), m.probeVoltage));
      } else if (s.probeTarget === "r1") {
        body.push(svgVoltmeter(232, 34, "M 192 " + topY + " L 192 34 L 272 34 L 272 " + topY, m.probeVoltage));
      } else if (s.probeTarget === "r2") {
        body.push(svgVoltmeter(392, 34, "M 352 " + topY + " L 352 34 L 432 34 L 432 " + topY, m.probeVoltage));
      } else if (s.probeTarget === "r3") {
        body.push(svgVoltmeter(552, 34, "M 512 " + topY + " L 512 34 L 592 34 L 592 " + topY, m.probeVoltage));
      }

      body.push(
        '<text x="387" y="314" text-anchor="middle" fill="#475569" font-family="system-ui,sans-serif" font-size="11.5" font-weight="700">Ketuk langsung lampu/resistor atau sakelar utama pada skema untuk memutus / menyambung.</text>'
      );

      if (s.mainSwitch && m.iTotal > 0.005) {
        segments.push({
          current: m.iTotal,
          points: [
            [leftX, midY - 14],
            [leftX, topY],
            [rightX, topY],
            [rightX, botY],
            [leftX, botY],
            [leftX, midY + 14]
          ]
        });
      }
    } else if (s.topology === "parallel") {
      var pTop = 90;
      var pBot = 266;
      var pLeft = 122;
      var pMid = 178;
      var x1 = 298;
      var x2 = 466;
      var x3 = 634;

      body.push(
        '<path d="M ' + pLeft + " " + (pMid - 14) + " L " + pLeft + " " + pTop + " L " + x3 + " " + pTop + " M " + x3 + " " + pBot + " L " + pLeft + " " + pBot + " L " + pLeft + " " + (pMid + 14) + '" fill="none" stroke="' + wireColor + '" stroke-width="4.5" stroke-linejoin="round"/>'
      );
      body.push('<line x1="' + x1 + '" y1="' + pTop + '" x2="' + x1 + '" y2="' + pBot + '" stroke="' + wireColor + '" stroke-width="4.2"/>');
      body.push('<line x1="' + x2 + '" y1="' + pTop + '" x2="' + x2 + '" y2="' + pBot + '" stroke="' + wireColor + '" stroke-width="4.2"/>');
      body.push('<line x1="' + x3 + '" y1="' + pTop + '" x2="' + x3 + '" y2="' + pBot + '" stroke="' + wireColor + '" stroke-width="4.2"/>');

      /* Layer partikel arus */
      body.push('<g id="sim-particles-layer" pointer-events="none"></g>');

      /* Simpul percabangan */
      body.push('<circle cx="' + x1 + '" cy="' + pTop + '" r="5.5" fill="#0f766e"/>');
      body.push('<circle cx="' + x2 + '" cy="' + pTop + '" r="5.5" fill="#0f766e"/>');
      body.push('<circle cx="' + x1 + '" cy="' + pBot + '" r="5.5" fill="#0f766e"/>');
      body.push('<circle cx="' + x2 + '" cy="' + pBot + '" r="5.5" fill="#0f766e"/>');

      body.push(svgBattery(pLeft, pMid, s.voltage));
      body.push(svgMainSwitch(210, pBot, s.mainSwitch));
      body.push(svgAmmeter(208, pTop, m.iTotal));

      body.push(svgLoadComponent({ index: 0, x: x1, y: pMid, vertical: true, labelPos: "right", current: m.currents[0], voltage: m.voltages[0], power: m.powers[0] }));
      body.push(svgLoadComponent({ index: 1, x: x2, y: pMid, vertical: true, labelPos: "right", current: m.currents[1], voltage: m.voltages[1], power: m.powers[1] }));
      body.push(svgLoadComponent({ index: 2, x: x3, y: pMid, vertical: true, labelPos: "right", current: m.currents[2], voltage: m.voltages[2], power: m.powers[2] }));

      /* Label arus rail atas */
      body.push(
        '<text x="208" y="54" text-anchor="middle" fill="#0f766e" font-family="ui-monospace,monospace" font-size="10.5" font-weight="800">Iₜₒₜ = ' + fmt(m.iTotal) + " A</text>"
      );

      /* Voltmeter probe */
      if (s.probeTarget === "source") {
        body.push(svgVoltmeter(48, pMid, "M " + pLeft + " " + (pMid - 48) + " L 48 " + (pMid - 48) + " L 48 " + (pMid + 48) + " L " + pLeft + " " + (pMid + 48), m.probeVoltage));
      } else if (s.probeTarget === "r1") {
        body.push(svgVoltmeter(x1 - 44, pMid, "M " + x1 + " 124 L " + (x1 - 44) + " 124 L " + (x1 - 44) + " 232 L " + x1 + " 232", m.probeVoltage));
      } else if (s.probeTarget === "r2") {
        body.push(svgVoltmeter(x2 - 44, pMid, "M " + x2 + " 124 L " + (x2 - 44) + " 124 L " + (x2 - 44) + " 232 L " + x2 + " 232", m.probeVoltage));
      } else if (s.probeTarget === "r3") {
        body.push(svgVoltmeter(x3 - 44, pMid, "M " + x3 + " 124 L " + (x3 - 44) + " 124 L " + (x3 - 44) + " 232 L " + x3 + " 232", m.probeVoltage));
      }

      body.push(
        '<text x="450" y="314" text-anchor="middle" fill="#475569" font-family="system-ui,sans-serif" font-size="11.5" font-weight="700">Ketuk langsung lampu/resistor atau sakelar utama pada skema untuk memutus cabang tertentu.</text>'
      );

      if (s.mainSwitch) {
        var i23 = m.currents[1] + m.currents[2];
        if (m.iTotal > 0.005) {
          segments.push({ current: m.iTotal, points: [[pLeft, pMid - 14], [pLeft, pTop], [x1, pTop]] });
          segments.push({ current: m.iTotal, points: [[x1, pBot], [pLeft, pBot], [pLeft, pMid + 14]] });
        }
        if (i23 > 0.005) {
          segments.push({ current: i23, points: [[x1, pTop], [x2, pTop]] });
          segments.push({ current: i23, points: [[x2, pBot], [x1, pBot]] });
        }
        if (m.currents[2] > 0.005) {
          segments.push({ current: m.currents[2], points: [[x2, pTop], [x3, pTop]] });
          segments.push({ current: m.currents[2], points: [[x3, pBot], [x2, pBot]] });
        }
        if (m.currents[0] > 0.005) {
          segments.push({ current: m.currents[0], points: [[x1, pTop], [x1, pBot]] });
        }
        if (m.currents[1] > 0.005) {
          segments.push({ current: m.currents[1], points: [[x2, pTop], [x2, pBot]] });
        }
        if (m.currents[2] > 0.005) {
          segments.push({ current: m.currents[2], points: [[x3, pTop], [x3, pBot]] });
        }
      }
    } else {
      /* CAMPURAN: R1 seri terhadap (R2 || R3) */
      var mTop = 96;
      var mBot = 266;
      var mLeft = 122;
      var mMid = 181;
      var mx2 = 448;
      var mx3 = 600;

      /* Area highlight blok paralel */
      body.push(
        '<rect x="392" y="68" width="298" height="218" rx="12" fill="#e0f2fe" fill-opacity="0.42" stroke="#0284c7" stroke-width="1.8" stroke-dasharray="6 4"/>' +
        '<text x="541" y="305" text-anchor="middle" fill="#075985" font-family="system-ui,sans-serif" font-size="11" font-weight="800">Blok Paralel (Rₚ = ' + fmtOhm(m.rParallel) + ")</text>"
      );

      body.push(
        '<path d="M ' + mLeft + " " + (mMid - 14) + " L " + mLeft + " " + mTop + " L " + mx3 + " " + mTop + " M " + mx3 + " " + mBot + " L " + mLeft + " " + mBot + " L " + mLeft + " " + (mMid + 14) + '" fill="none" stroke="' + wireColor + '" stroke-width="4.5" stroke-linejoin="round"/>'
      );
      body.push('<line x1="' + mx2 + '" y1="' + mTop + '" x2="' + mx2 + '" y2="' + mBot + '" stroke="' + wireColor + '" stroke-width="4.2"/>');
      body.push('<line x1="' + mx3 + '" y1="' + mTop + '" x2="' + mx3 + '" y2="' + mBot + '" stroke="' + wireColor + '" stroke-width="4.2"/>');

      body.push('<g id="sim-particles-layer" pointer-events="none"></g>');

      body.push('<circle cx="' + mx2 + '" cy="' + mTop + '" r="5.5" fill="#0f766e"/>');
      body.push('<circle cx="' + mx2 + '" cy="' + mBot + '" r="5.5" fill="#0f766e"/>');

      body.push(svgBattery(mLeft, mMid, s.voltage));
      body.push(svgMainSwitch(240, mBot, s.mainSwitch));
      body.push(svgAmmeter(194, mTop, m.iTotal));

      body.push(svgLoadComponent({ index: 0, x: 306, y: mTop, vertical: false, labelPos: "below", current: m.currents[0], voltage: m.voltages[0], power: m.powers[0] }));
      body.push(svgLoadComponent({ index: 1, x: mx2, y: mMid, vertical: true, labelPos: "right", current: m.currents[1], voltage: m.voltages[1], power: m.powers[1] }));
      body.push(svgLoadComponent({ index: 2, x: mx3, y: mMid, vertical: true, labelPos: "right", current: m.currents[2], voltage: m.voltages[2], power: m.powers[2] }));

      /* Voltmeter probe */
      if (s.probeTarget === "source") {
        body.push(svgVoltmeter(48, mMid, "M " + mLeft + " " + (mMid - 48) + " L 48 " + (mMid - 48) + " L 48 " + (mMid + 48) + " L " + mLeft + " " + (mMid + 48), m.probeVoltage));
      } else if (s.probeTarget === "r1") {
        body.push(svgVoltmeter(306, 28, "M 268 " + mTop + " L 268 28 L 344 " + 28 + " L 344 " + mTop, m.probeVoltage));
      } else if (s.probeTarget === "r2") {
        body.push(svgVoltmeter(mx2 - 40, mMid, "M " + mx2 + " 126 L " + (mx2 - 40) + " 126 L " + (mx2 - 40) + " 236 L " + mx2 + " 236", m.probeVoltage));
      } else if (s.probeTarget === "r3") {
        body.push(svgVoltmeter(mx3 - 42, mMid, "M " + mx3 + " 126 L " + (mx3 - 42) + " 126 L " + (mx3 - 42) + " 236 L " + mx3 + " 236", m.probeVoltage));
      } else if (s.probeTarget === "rp") {
        body.push(svgVoltmeter(712, mMid, "M " + mx3 + " " + mTop + " L 712 " + mTop + " L 712 " + mBot + " L " + mx3 + " " + mBot, m.probeVoltage));
      }

      if (s.mainSwitch) {
        if (m.iTotal > 0.005) {
          segments.push({ current: m.iTotal, points: [[mLeft, mMid - 14], [mLeft, mTop], [mx2, mTop]] });
          segments.push({ current: m.iTotal, points: [[mx2, mBot], [mLeft, mBot], [mLeft, mMid + 14]] });
        }
        if (m.currents[1] > 0.005) {
          segments.push({ current: m.currents[1], points: [[mx2, mTop], [mx2, mBot]] });
        }
        if (m.currents[2] > 0.005) {
          segments.push({ current: m.currents[2], points: [[mx2, mTop], [mx3, mTop], [mx3, mBot], [mx2, mBot]] });
        }
      }
    }

    var probeOptions = [
      { id: "source", label: "Sumber" },
      { id: "r1", label: (s.loadMode === "lamp" ? "L₁" : "R₁") },
      { id: "r2", label: (s.loadMode === "lamp" ? "L₂" : "R₂") },
      { id: "r3", label: (s.loadMode === "lamp" ? "L₃" : "R₃") }
    ];
    if (s.topology === "mixed") {
      probeOptions.push({ id: "rp", label: "Blok Rₚ" });
    }

    var probeBar = [
      '<div class="probe-strip" role="group" aria-label="Pilih titik ukur Voltmeter virtual">',
      '  <span class="probe-strip-label">Probe Voltmeter (V):</span>'
    ];
    var i;
    for (i = 0; i < probeOptions.length; i++) {
      var po = probeOptions[i];
      probeBar.push(
        '  <button type="button" class="probe-pill' +
          (s.probeTarget === po.id ? " is-active" : "") +
          '" data-sim-probe="' +
          po.id +
          '" aria-pressed="' +
          (s.probeTarget === po.id) +
          '">' +
          po.label +
          "</button>"
      );
    }
    probeBar.push("</div>");

    var wrap = document.getElementById("circuit-canvas-wrap");
    if (wrap) {
      wrap.innerHTML =
        '<svg id="sim-circuit-svg" viewBox="0 0 740 326" role="img" aria-label="Skema interaktif rangkaian ' +
        topologyLabel(s.topology) +
        '">' +
        "<defs>" +
        '  <radialGradient id="sim-bulb-glow" cx="50%" cy="50%" r="50%">' +
        '    <stop offset="0%" stop-color="#fde047" stop-opacity="0.98"/>' +
        '    <stop offset="45%" stop-color="#fbbf24" stop-opacity="0.55"/>' +
        '    <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>' +
        "  </radialGradient>" +
        "</defs>" +
        body.join("\n") +
        "</svg>" +
        probeBar.join("\n");
    }

    setupParticles(segments);
  }

  /* -------------------------------------------------------------------
     ANIMASI PARTIKEL ARUS (requestAnimationFrame, mutasi cx/cy saja)
     ------------------------------------------------------------------- */
  function polylineLength(pts) {
    var total = 0;
    var i;
    for (i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0];
      var dy = pts[i][1] - pts[i - 1][1];
      total += Math.sqrt(dx * dx + dy * dy);
    }
    return total;
  }

  function pointAlongPolyline(pts, dist) {
    var rem = dist;
    var i;
    for (i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0];
      var dy = pts[i][1] - pts[i - 1][1];
      var segLen = Math.sqrt(dx * dx + dy * dy);
      if (rem <= segLen || i === pts.length - 1) {
        var t = segLen > 0 ? rem / segLen : 0;
        return [pts[i - 1][0] + dx * t, pts[i - 1][1] + dy * t];
      }
      rem -= segLen;
    }
    return pts[0];
  }

  function setupParticles(rawSegments) {
    animSegments = [];
    var layer = document.getElementById("sim-particles-layer");
    if (!layer || !rawSegments.length) return;

    var isElectron = simState.flowDirection === "electron";
    var fillCol = isElectron ? "#2563eb" : "#0d9488";
    var strokeCol = isElectron ? "#dbeafe" : "#ccfbf1";

    var i, j;
    for (i = 0; i < rawSegments.length; i++) {
      var seg = rawSegments[i];
      var len = polylineLength(seg.points);
      if (len < 12) continue;
      var count = Math.max(1, Math.min(18, Math.round(len / 46)));
      var dots = [];

      for (j = 0; j < count; j++) {
        var offset = (len / count) * j;
        var pos = pointAlongPolyline(seg.points, offset);
        var circle = document.createElementNS(SVG_NS, "circle");
        circle.setAttribute("cx", pos[0].toFixed(1));
        circle.setAttribute("cy", pos[1].toFixed(1));
        circle.setAttribute("r", seg.current > 3 ? "5.2" : "4.2");
        circle.setAttribute("fill", fillCol);
        circle.setAttribute("stroke", strokeCol);
        circle.setAttribute("stroke-width", "1.6");
        layer.appendChild(circle);
        dots.push({ el: circle, offset: offset });
      }

      animSegments.push({
        points: seg.points,
        len: len,
        current: seg.current,
        dots: dots
      });
    }

    syncAnimLoop();
  }

  function tickParticles(ts) {
    if (!isRunningOnSimScreen || isReducedMotion() || !animSegments.length) {
      animRafId = null;
      animLastTs = 0;
      return;
    }
    if (!animLastTs) animLastTs = ts;
    var dt = Math.min(0.05, (ts - animLastTs) / 1000);
    animLastTs = ts;

    var dir = simState.flowDirection === "electron" ? -1 : 1;
    var i, j;

    for (i = 0; i < animSegments.length; i++) {
      var seg = animSegments[i];
      var speed = Math.min(145, 18 + seg.current * 24);
      for (j = 0; j < seg.dots.length; j++) {
        var d = seg.dots[j];
        var next = d.offset + dir * speed * dt;
        while (next >= seg.len) next -= seg.len;
        while (next < 0) next += seg.len;
        d.offset = next;
        var pos = pointAlongPolyline(seg.points, next);
        d.el.setAttribute("cx", pos[0].toFixed(1));
        d.el.setAttribute("cy", pos[1].toFixed(1));
      }
    }

    animRafId = window.requestAnimationFrame(tickParticles);
  }

  function syncAnimLoop() {
    var shouldRun = isRunningOnSimScreen && !isReducedMotion() && animSegments.length > 0;
    if (shouldRun && animRafId === null) {
      animLastTs = 0;
      animRafId = window.requestAnimationFrame(tickParticles);
    } else if (!shouldRun && animRafId !== null) {
      window.cancelAnimationFrame(animRafId);
      animRafId = null;
      animLastTs = 0;
    }
  }

  /* -------------------------------------------------------------------
     RENDER METER STRIP + GRAFIK BATANG MINI (I / V / P) + UMPAN BALIK
     ------------------------------------------------------------------- */
  function renderMetersAndFeedback(s, m) {
    var meterWrap = document.getElementById("meter-strip");
    if (meterWrap) {
      /* Upgrade struktur container sekali ke 2 kolom (4 meter + mini bar chart) */
      meterWrap.className = "meter-compare-grid";

      var metricKey = s.compareMetric;
      var unit = metricKey === "I" ? " A" : metricKey === "V" ? " V" : " W";
      var rawVals =
        metricKey === "I"
          ? m.currents
          : metricKey === "V"
            ? m.voltages
            : m.powers;
      var maxVal = 0.01;
      var i;
      for (i = 0; i < 3; i++) {
        if (typeof rawVals[i] === "number" && isFinite(rawVals[i]) && rawVals[i] > maxVal) {
          maxVal = rawVals[i];
        }
      }
      if (metricKey === "V" && s.voltage > maxVal) maxVal = s.voltage;

      var barRows = [];
      for (i = 0; i < 3; i++) {
        var val = rawVals[i];
        var broken = !s.active[i];
        var pct =
          typeof val === "number" && isFinite(val) && val > 0
            ? Math.max(3, Math.round((val / maxVal) * 100))
            : 0;
        var valText =
          val === null ? "—" : fmt(val, metricKey === "P" ? 1 : 2) + unit;
        var labelPrefix = (s.loadMode === "lamp" ? "L" : "R") + (i + 1);
        barRows.push(
          '<div class="bar-row">' +
            "<span>" + labelPrefix + "</span>" +
            '<div class="bar-track" aria-hidden="true">' +
            '<div class="bar-fill ' + (broken ? "is-broken" : "is-r" + (i + 1)) + '" style="width:' + pct + '%;"></div>' +
            "</div>" +
            '<span class="bar-val">' + (broken && metricKey !== "V" ? "Putus" : valText) + "</span>" +
          "</div>"
        );
      }

      meterWrap.innerHTML = [
        '<div class="meter-strip">',
        '  <div class="meter-card">',
        '    <span class="meter-label">Hambatan Total (R<sub>tot</sub>)</span>',
        '    <span class="meter-value">' + fmtOhm(m.rTotal) + "</span>",
        "  </div>",
        '  <div class="meter-card">',
        '    <span class="meter-label">Arus Total (A)</span>',
        '    <span class="meter-value">' + fmt(m.iTotal) + " A</span>",
        "  </div>",
        '  <div class="meter-card is-probe">',
        '    <span class="meter-label">Voltmeter (V)</span>',
        '    <span class="meter-value">' + (m.probeVoltage === null ? "—" : fmt(m.probeVoltage) + " V") + "</span>",
        '    <span class="meter-sub">' + esc(m.probeLabel) + "</span>",
        "  </div>",
        '  <div class="meter-card">',
        '    <span class="meter-label">Daya Total (P<sub>tot</sub>)</span>',
        '    <span class="meter-value">' + fmt(m.pTotal, 1) + " W</span>",
        "  </div>",
        "</div>",

        '<div class="compare-card" aria-label="Grafik perbandingan beban">',
        '  <div class="compare-head">',
        '    <span class="compare-title">Perbandingan Beban</span>',
        '    <div class="compare-tabs" role="group" aria-label="Pilih besaran grafik">',
        '      <button type="button" class="mini-pill' + (metricKey === "I" ? " is-active" : "") + '" data-sim-metric="I" aria-pressed="' + (metricKey === "I") + '">I</button>',
        '      <button type="button" class="mini-pill' + (metricKey === "V" ? " is-active" : "") + '" data-sim-metric="V" aria-pressed="' + (metricKey === "V") + '">V</button>',
        '      <button type="button" class="mini-pill' + (metricKey === "P" ? " is-active" : "") + '" data-sim-metric="P" aria-pressed="' + (metricKey === "P") + '">P</button>',
        "    </div>",
        "  </div>",
        '  <div class="compare-bars">' + barRows.join("") + "</div>",
        "</div>"
      ].join("\n");
    }

    var fbEl = document.getElementById("sim-feedback");
    if (fbEl) {
      var fb = buildFeedbackText(s, m);
      fbEl.className = "feedback-banner";
      if (fb.tone === "warning") fbEl.classList.add("is-warning");
      if (fb.tone === "danger") fbEl.classList.add("is-danger");
      fbEl.textContent = fb.text;
    }
  }

  /* -------------------------------------------------------------------
     RENDER PANEL KONTROL VARIABEL, STATUS BEBAN & 3 SKENARIO CEPAT
     ------------------------------------------------------------------- */
  function matchesScenario(sc) {
    return (
      simState.voltage === sc.voltage &&
      simState.mainSwitch === sc.mainSwitch &&
      simState.resistances[0] === sc.resistances[0] &&
      simState.resistances[1] === sc.resistances[1] &&
      simState.resistances[2] === sc.resistances[2] &&
      simState.active[0] === sc.active[0] &&
      simState.active[1] === sc.active[1] &&
      simState.active[2] === sc.active[2]
    );
  }

  function renderControls() {
    var slot = document.getElementById("sim-controls-slot");
    if (!slot) return;
    var prefix = simState.loadMode === "lamp" ? "L" : "R";

    var html = [];
    /* Tegangan Sumber */
    html.push(
      '<div class="control-group">',
      '  <div class="control-header">',
      '    <label for="slider-voltage">Tegangan Sumber (V)</label>',
      '    <span class="control-val-badge" id="val-voltage">' + simState.voltage + " V</span>",
      "  </div>",
      '  <div class="stepper-row">',
      '    <button type="button" class="stepper-btn" data-sim-step="voltage:-1" aria-label="Kurangi tegangan 1 Volt">−</button>',
      '    <input type="range" id="slider-voltage" data-sim-range="voltage" min="3" max="24" step="1" value="' + simState.voltage + '">',
      '    <button type="button" class="stepper-btn" data-sim-step="voltage:1" aria-label="Tambah tegangan 1 Volt">+</button>',
      "  </div>",
      "</div>"
    );

    /* Resistor / Lampu 1..3 */
    var i;
    for (i = 0; i < 3; i++) {
      var val = simState.resistances[i];
      html.push(
        '<div class="control-group">',
        '  <div class="control-header">',
        '    <label for="slider-r' + i + '">Hambatan ' + prefix + (i + 1) + " (Ω)</label>",
        '    <span class="control-val-badge" id="val-r' + i + '">' + val + " Ω</span>",
        "  </div>",
        '  <div class="stepper-row">',
        '    <button type="button" class="stepper-btn" data-sim-step="r' + i + ':-1" aria-label="Kurangi hambatan ' + prefix + (i + 1) + ' 1 Ohm">−</button>',
        '    <input type="range" id="slider-r' + i + '" data-sim-range="r' + i + '" min="2" max="20" step="1" value="' + val + '">',
        '    <button type="button" class="stepper-btn" data-sim-step="r' + i + ':1" aria-label="Tambah hambatan ' + prefix + (i + 1) + ' 1 Ohm">+</button>',
        "  </div>",
        "</div>"
      );
    }

    /* Tombol Status Putus/Tersambung per beban */
    html.push('<div class="panel-sub-label">Status Beban (Ketuk Putus / Sambung)</div>');
    html.push('<div class="break-toggle-row">');
    for (i = 0; i < 3; i++) {
      var active = simState.active[i];
      html.push(
        '  <button type="button" class="break-btn' + (active ? "" : " is-broken") + '" data-sim-toggle-load="' + i + '" aria-pressed="' + (!active) + '">' +
          prefix + (i + 1) + "<br>" + (active ? "Nyala / ✓" : "Putus / ✕") +
        "</button>"
      );
    }
    html.push("</div>");

    /* 3 Skenario Eksplorasi Cepat */
    html.push('<div class="panel-sub-label">Skenario Eksplorasi Cepat</div>');
    html.push('<div class="preset-grid">');
    for (i = 0; i < SCENARIOS.length; i++) {
      var sc = SCENARIOS[i];
      var isMatch = matchesScenario(sc);
      html.push(
        '  <button type="button" class="preset-btn' + (isMatch ? " is-active" : "") + '" data-sim-scenario="' + sc.id + '">' +
          "<span>" + esc(sc.label) + "</span>" +
          '<span class="preset-tag">' + esc(sc.tag) + "</span>" +
        "</button>"
      );
    }
    html.push("</div>");

    slot.innerHTML = html.join("\n");
  }

  /* -------------------------------------------------------------------
     RENDER PENUH SIMULASI & PENCATATAN KE LKPD
     ------------------------------------------------------------------- */
  function refreshSimulation(options) {
    var opts = options || {};
    if (simState.probeTarget === "rp" && simState.topology !== "mixed") {
      simState.probeTarget = "source";
    }

    var metrics = calculateCircuit(simState);
    lastMetrics = metrics;

    if (!opts.skipControls) {
      renderControls();
    } else {
      var vBadge = document.getElementById("val-voltage");
      if (vBadge) vBadge.textContent = simState.voltage + " V";
      var i;
      for (i = 0; i < 3; i++) {
        var rBadge = document.getElementById("val-r" + i);
        if (rBadge) rBadge.textContent = simState.resistances[i] + " Ω";
      }
      var presetBtns = document.querySelectorAll("[data-sim-scenario]");
      for (i = 0; i < presetBtns.length; i++) {
        var sid = presetBtns[i].getAttribute("data-sim-scenario");
        var j;
        for (j = 0; j < SCENARIOS.length; j++) {
          if (SCENARIOS[j].id === sid) {
            presetBtns[i].classList.toggle("is-active", matchesScenario(SCENARIOS[j]));
          }
        }
      }
    }

    renderToolbar();
    buildCircuitDiagram(simState, metrics);
    renderMetersAndFeedback(simState, metrics);

    /* Bunyi peringatan halus hanya saat naik ke level warning/danger */
    if (!opts.silent && metrics.warnLevel > lastWarnLevel) {
      if (window.LabApp) window.LabApp.playSfx("warning");
    }
    lastWarnLevel = metrics.warnLevel;
  }

  function buildObservationSnapshot() {
    var m = lastMetrics || calculateCircuit(simState);
    return {
      id: "obs_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      recordedAt: new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }),
      topology: simState.topology,
      topologyLabel: topologyLabel(simState.topology),
      loadMode: simState.loadMode,
      mainSwitch: simState.mainSwitch,
      voltage: simState.voltage,
      r1: simState.resistances[0],
      r2: simState.resistances[1],
      r3: simState.resistances[2],
      active1: simState.active[0],
      active2: simState.active[1],
      active3: simState.active[2],
      rTotal: isFinite(m.rTotal) ? Number(m.rTotal.toFixed(2)) : null,
      iTotal: Number(m.iTotal.toFixed(2)),
      pTotal: Number(m.pTotal.toFixed(2)),
      i1: Number(m.currents[0].toFixed(2)),
      i2: Number(m.currents[1].toFixed(2)),
      i3: Number(m.currents[2].toFixed(2)),
      v1: m.voltages[0] === null ? null : Number(m.voltages[0].toFixed(2)),
      v2: m.voltages[1] === null ? null : Number(m.voltages[1].toFixed(2)),
      v3: m.voltages[2] === null ? null : Number(m.voltages[2].toFixed(2)),
      p1: Number(m.powers[0].toFixed(2)),
      p2: Number(m.powers[1].toFixed(2)),
      p3: Number(m.powers[2].toFixed(2)),
      note: buildFeedbackText(simState, m).text
    };
  }

  function recordCurrentToLkpd() {
    var snapshot = buildObservationSnapshot();
    if (window.LabLkpd && typeof window.LabLkpd.addRecord === "function") {
      window.LabLkpd.addRecord(snapshot);
      return;
    }

    /* Fallback aman saat LKPD belum dimuat (Tahap 3C) */
    var list = window.LabApp
      ? window.LabApp.safeLoad(STORAGE_KEY_LKPD, [])
      : [];
    if (!Array.isArray(list)) list = [];
    if (list.length >= MAX_LKPD_RECORDS) {
      if (window.LabApp) {
        window.LabApp.showToast("Tabel LKPD penuh (maks. " + MAX_LKPD_RECORDS + " data). Hapus salah satu baris di LKPD.", 3000);
      }
      return;
    }
    list.push(snapshot);
    if (window.LabApp) {
      window.LabApp.safeSave(STORAGE_KEY_LKPD, list);
      window.LabApp.updateLkpdBadge(list.length);
      window.LabApp.playSfx("record");
      window.LabApp.showToast("Data #" + list.length + " (" + snapshot.topologyLabel + ") tercatat ke LKPD.", 2200);
    }
  }

  function applyReset(silent) {
    simState = cloneDefault();
    lastWarnLevel = 0;
    refreshSimulation({ silent: Boolean(silent) });
    if (!silent && window.LabApp) {
      window.LabApp.playSfx("reset");
      window.LabApp.showToast("Simulasi dikembalikan ke pengaturan awal (12 V; 6 Ω, 6 Ω, 6 Ω).", 2400);
    }
  }

  /* -------------------------------------------------------------------
     BINDING EVENT INTERAKTIF (Sentuh, Klik, Slider & Keyboard)
     ------------------------------------------------------------------- */
  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function updateNumericVar(key, newVal, skipControls) {
    if (key === "voltage") {
      simState.voltage = clamp(Math.round(newVal), 3, 24);
    } else if (key === "r0" || key === "r1" || key === "r2") {
      var idx = parseInt(key.charAt(1), 10);
      simState.resistances[idx] = clamp(Math.round(newVal), 2, 20);
    }
    refreshSimulation({ skipControls: Boolean(skipControls) });
  }

  function bindEvents() {
    var screen = document.getElementById("screen-simulasi");
    if (!screen) return;

    screen.addEventListener("click", function (event) {
      var target = event.target;

      var topoBtn = target.closest("[data-sim-topo]");
      if (topoBtn) {
        simState.topology = topoBtn.getAttribute("data-sim-topo");
        if (window.LabApp) window.LabApp.playSfx("toggle");
        refreshSimulation();
        return;
      }

      var loadBtn = target.closest("[data-sim-load]");
      if (loadBtn) {
        simState.loadMode = loadBtn.getAttribute("data-sim-load");
        if (window.LabApp) window.LabApp.playSfx("click");
        refreshSimulation();
        return;
      }

      var flowBtn = target.closest("[data-sim-flow]");
      if (flowBtn) {
        simState.flowDirection = flowBtn.getAttribute("data-sim-flow");
        if (window.LabApp) window.LabApp.playSfx("click");
        refreshSimulation({ skipControls: true });
        return;
      }

      var probeBtn = target.closest("[data-sim-probe]");
      if (probeBtn) {
        simState.probeTarget = probeBtn.getAttribute("data-sim-probe");
        if (window.LabApp) window.LabApp.playSfx("click");
        refreshSimulation({ skipControls: true });
        return;
      }

      var metricBtn = target.closest("[data-sim-metric]");
      if (metricBtn) {
        simState.compareMetric = metricBtn.getAttribute("data-sim-metric");
        if (window.LabApp) window.LabApp.playSfx("click");
        refreshSimulation({ skipControls: true });
        return;
      }

      var swBtn = target.closest("[data-sim-toggle-switch]");
      if (swBtn) {
        simState.mainSwitch = !simState.mainSwitch;
        if (window.LabApp) window.LabApp.playSfx("toggle");
        refreshSimulation();
        return;
      }

      var breakBtn = target.closest("[data-sim-toggle-load]");
      if (breakBtn) {
        var idx = parseInt(breakBtn.getAttribute("data-sim-toggle-load"), 10);
        simState.active[idx] = !simState.active[idx];
        if (window.LabApp) window.LabApp.playSfx("toggle");
        refreshSimulation();
        return;
      }

      var stepBtn = target.closest("[data-sim-step]");
      if (stepBtn) {
        var parts = stepBtn.getAttribute("data-sim-step").split(":");
        var varKey = parts[0];
        var delta = parseInt(parts[1], 10);
        var cur =
          varKey === "voltage"
            ? simState.voltage
            : simState.resistances[parseInt(varKey.charAt(1), 10)];
        if (window.LabApp) window.LabApp.playSfx("click");
        updateNumericVar(varKey, cur + delta, false);
        return;
      }

      var scenBtn = target.closest("[data-sim-scenario]");
      if (scenBtn) {
        var sid = scenBtn.getAttribute("data-sim-scenario");
        var i;
        for (i = 0; i < SCENARIOS.length; i++) {
          if (SCENARIOS[i].id === sid) {
            simState.voltage = SCENARIOS[i].voltage;
            simState.resistances = SCENARIOS[i].resistances.slice();
            simState.active = SCENARIOS[i].active.slice();
            simState.mainSwitch = SCENARIOS[i].mainSwitch;
            if (window.LabApp) {
              window.LabApp.playSfx("toggle");
              window.LabApp.showToast("Skenario aktif: " + SCENARIOS[i].label, 2100);
            }
            refreshSimulation();
            break;
          }
        }
        return;
      }
    });

    /* Dukungan keyboard Enter / Space pada elemen interaktif SVG */
    screen.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      var el = event.target;
      if (!el || !el.closest) return;
      var sw = el.closest("[data-sim-toggle-switch]");
      var ld = el.closest("[data-sim-toggle-load]");
      if (sw) {
        event.preventDefault();
        simState.mainSwitch = !simState.mainSwitch;
        if (window.LabApp) window.LabApp.playSfx("toggle");
        refreshSimulation();
      } else if (ld) {
        event.preventDefault();
        var idx = parseInt(ld.getAttribute("data-sim-toggle-load"), 10);
        simState.active[idx] = !simState.active[idx];
        if (window.LabApp) window.LabApp.playSfx("toggle");
        refreshSimulation();
      }
    });

    /* Slider real-time tanpa kehilangan fokus drag sentuh */
    screen.addEventListener("input", function (event) {
      var input = event.target;
      if (!input || !input.hasAttribute || !input.hasAttribute("data-sim-range")) return;
      var key = input.getAttribute("data-sim-range");
      var num = parseFloat(input.value);
      if (!isNaN(num)) {
        updateNumericVar(key, num, true);
      }
    });

    var recordBtn = document.getElementById("btn-record-lkpd");
    if (recordBtn) {
      recordBtn.addEventListener("click", recordCurrentToLkpd);
    }

    var resetBtn = document.getElementById("btn-reset-sim");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (window.LabApp && typeof window.LabApp.showConfirmModal === "function") {
          window.LabApp.showConfirmModal({
            title: "Reset Eksperimen?",
            message:
              "Pengaturan rangkaian akan dikembalikan ke kondisi awal (Seri, 12 V; 6 Ω, 6 Ω, 6 Ω). Data yang sudah tercatat di LKPD tidak akan terhapus.",
            confirmText: "Ya, Reset",
            cancelText: "Batal",
            onConfirm: function () {
              applyReset(false);
            }
          });
        } else {
          applyReset(false);
        }
      });
    }
  }

  /* -------------------------------------------------------------------
     API PUBLIK UNTUK MODUL LKPD & EVALUASI (Tahap 3D)
     ------------------------------------------------------------------- */
  window.LabSimulation = {
    STORAGE_KEY_LKPD: STORAGE_KEY_LKPD,
    MAX_LKPD_RECORDS: MAX_LKPD_RECORDS,
    getState: function () {
      return simState;
    },
    getMetrics: function () {
      return lastMetrics || calculateCircuit(simState);
    },
    getSnapshot: buildObservationSnapshot,
    reset: applyReset,
    refresh: refreshSimulation
  };

  function init() {
    /* Sinkronkan lencana jumlah data LKPD tersimpan (jika ada) */
    if (window.LabApp) {
      var saved = window.LabApp.safeLoad(STORAGE_KEY_LKPD, []);
      if (Array.isArray(saved)) {
        window.LabApp.updateLkpdBadge(saved.length);
      }
      window.LabApp.onStepChange(function (stepId) {
        isRunningOnSimScreen = stepId === "simulasi";
        syncAnimLoop();
      });
    }

    bindEvents();
    refreshSimulation({ silent: true });

    if (window.LabApp) {
      var st = window.LabApp.getState();
      isRunningOnSimScreen = st.currentStepIndex === 2;
      syncAnimLoop();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
