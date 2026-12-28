/* =====================================================================
   Lab Maya: Rangkaian Listrik Seri dan Paralel
   Modul LKPD & Evaluasi (js/lkpd-evaluasi.js) - Versi Patch IFP & Kurasi
   - Tabel Pengamatan otomatis & manual (draf & scroll terjaga) + 3 Refleksi
   - Ekspor/Salin 100% Lokal (Clipboard + TXT + CSV + Pratinjau Teks)
   - Kuis Evaluasi 5 Soal Studi Kasus + Navigasi Tinjau Pembahasan Utuh
   - Target sentuh IFP (>=44px), subskrip HTML aman-XSS, 100% ES5 offline
   ===================================================================== */

(function () {
  "use strict";

  var STORAGE_KEY_RECORDS = "lab_maya_sp_lkpd_records_v1";
  var STORAGE_KEY_META = "lab_maya_sp_lkpd_meta_v1";
  var STORAGE_KEY_QUIZ = "lab_maya_sp_quiz_v1";
  var MAX_RECORDS = 25;
  var MAX_STUDENT_LEN = 60;
  var MAX_NOTE_LEN = 40;
  var MAX_REFL_LEN = 1500;
  var MAX_MANUAL_NUM = 1000000;

  var FOCUS_ATTRS_LKPD = [
    "data-lkpd-action",
    "data-lkpd-del",
    "data-lkpd-refl"
  ];
  var FOCUS_ATTRS_EVAL = [
    "data-quiz-jump",
    "data-quiz-action",
    "data-quiz-answer",
    "data-nav-target"
  ];

  var REFLECTION_QUESTIONS = [
    {
      id: "q1",
      label:
        "1. Bandingkan nilai R_tot dan I_tot pada Skenario 1 (6 Ω, 6 Ω, 6 Ω; 12 V) antara seri, paralel, dan campuran."
    },
    {
      id: "q2",
      label:
        "2. Pada Skenario 2 (3 Ω, 6 Ω, 12 Ω), lampu mana paling terang di rangkaian seri vs paralel? Jelaskan dengan rumus daya!"
    },
    {
      id: "q3",
      label:
        "3. Berdasarkan Skenario 3 (R2 putus), jelaskan perbedaan seri, paralel, dan campuran, lalu simpulkan instalasi rumah terbaik."
    }
  ];

  var QUIZ_QUESTIONS = [
    {
      id: "s1",
      topic: "Rangkaian Seri",
      stem:
        "Tiga lampu pijar dipasang seri pada catu daya ideal 12 V dengan hambatan R1 = 2 Ω, R2 = 4 Ω, dan R3 = 6 Ω. Berapakah kuat arus (I2) dan beda potensial (V2) pada lampu R2?",
      options: [
        "I2 = 1,00 A dan V2 = 4,00 V",
        "I2 = 1,00 A dan V2 = 12,00 V",
        "I2 = 3,00 A dan V2 = 12,00 V",
        "I2 = 0,33 A dan V2 = 1,33 V"
      ],
      correctIndex: 0,
      explanation:
        "Hambatan seri R_s = 2 + 4 + 6 = 12 Ω, sehingga arus total I = V/R_s = 12/12 = 1,00 A (sama di semua lampu). Tegangan di R2 adalah V2 = I × R2 = 1,00 × 4 = 4,00 V."
    },
    {
      id: "s2",
      topic: "Paralel & Hukum I Kirchhoff",
      stem:
        "Tiga resistor R1 = 3 Ω, R2 = 6 Ω, dan R3 = 12 Ω dirangkai paralel pada baterai ideal 12 V. Berapakah kuat arus cabang I1 dan arus total I_tot dari baterai?",
      options: [
        "I1 = 1,00 A dan I_tot = 7,00 A",
        "I1 = 4,00 A dan I_tot = 7,00 A",
        "I1 = 4,00 A dan I_tot = 12,00 A",
        "I1 = 2,00 A dan I_tot = 4,00 A"
      ],
      correctIndex: 1,
      explanation:
        "Pada rangkaian paralel tiap cabang mendapat 12 V: I1 = 12/3 = 4,00 A, I2 = 12/6 = 2,00 A, dan I3 = 12/12 = 1,00 A. Hukum I Kirchhoff: I_tot = 4 + 2 + 1 = 7,00 A."
    },
    {
      id: "s3",
      topic: "Daya & Kecerahan Lampu",
      stem:
        "Dua lampu memiliki hambatan L1 = 3 Ω dan L2 = 12 Ω lalu diuji pada sumber ideal 12 V. Jika mula-mula disusun seri kemudian diubah paralel, lampu manakah yang paling terang pada tiap susunan?",
      options: [
        "Pada seri L1 paling terang; pada paralel L2 paling terang.",
        "Pada kedua susunan, L1 selalu paling terang karena hambatannya kecil.",
        "Pada seri L2 paling terang (P = I²R); pada paralel L1 paling terang (P = V²/R).",
        "Pada seri dan paralel keduanya menyala sama terang karena sumber tegangannya sama."
      ],
      correctIndex: 2,
      explanation:
        "Saat seri, arus sama (0,8 A): P1 = 1,92 W dan P2 = 7,68 W sehingga L2 paling terang. Saat paralel, tegangan sama (12 V): P1 = 48 W dan P2 = 12 W sehingga L1 paling terang."
    },
    {
      id: "s4",
      topic: "Rangkaian Campuran",
      stem:
        "Pada rangkaian campuran R1 = 6 Ω dipasang seri terhadap paralel (R2 = 6 Ω dan R3 = 6 Ω) dengan sumber 12 V. Apa yang terjadi pada L1 dan L3 saat lampu L2 putus?",
      options: [
        "L1 dan L3 sama-sama padam karena rangkaian berubah menjadi terbuka.",
        "L1 tetap sama terang, sedangkan L3 padam mengikuti L2.",
        "L1 menyala lebih terang, sedangkan L3 meredup karena hambatan total turun.",
        "L1 meredup (daya 10,7 W -> 6,0 W), sedangkan L3 menyala lebih terang (2,7 W -> 6,0 W)."
      ],
      correctIndex: 3,
      explanation:
        "Awalnya R_p = 3 Ω dan R_tot = 9 Ω (I1 = 1,33 A; P1 = 10,67 W; V23 = 4 V; P3 = 2,67 W). Saat L2 putus, L1 dan L3 menjadi seri murni (R_tot = 12 Ω; I = 1,00 A; V1 = V3 = 6 V; P1 = P3 = 6,00 W)."
    },
    {
      id: "s5",
      topic: "Penerapan Instalasi Rumah",
      stem:
        "Dalam ruang kelas terpasang tiga lampu yang masing-masing punya sakelar dan dihubungkan ke sumber listrik PLN. Mengapa instalasi listrik tersebut dirancang secara paralel?",
      options: [
        "Supaya arus listrik total yang ditarik dari sumber menjadi jauh lebih kecil.",
        "Supaya tiap lampu mendapat tegangan penuh sumber dan tetap menyala mandiri meski satu lampu putus.",
        "Supaya hambatan total rangkaian meningkat tajam ketika banyak lampu dinyalakan.",
        "Supaya penggunaan kabel penghubung menjadi lebih sedikit daripada rangkaian seri."
      ],
      correctIndex: 1,
      explanation:
        "Susunan paralel memastikan setiap beban bekerja pada tegangan penuh sumber dan memiliki jalur arus mandiri sehingga dapat dikendalikan terpisah serta tahan bila satu lampu putus."
    }
  ];

  var MANUAL_FIELD_MAP = {
    "man-topo": "topology",
    "man-v": "v",
    "man-r1": "r1",
    "man-r2": "r2",
    "man-r3": "r3",
    "man-rtot": "rTot",
    "man-itot": "iTot",
    "man-ptot": "pTot",
    "man-note": "note"
  };

  function createEmptyManualDraft() {
    return {
      topology: "series",
      v: "12",
      r1: "6",
      r2: "6",
      r3: "6",
      rTot: "",
      iTot: "",
      pTot: "",
      note: ""
    };
  }

  var records = [];
  var meta = {
    studentLabel: "",
    reflections: { q1: "", q2: "", q3: "" }
  };
  var quizState = {
    currentIdx: 0,
    answers: {},
    showSummary: false
  };
  var manualFormOpen = false;
  var manualDraft = createEmptyManualDraft();
  var copyFallbackOpen = false;
  var idSequence = 0;

  /* -------------------------------------------------------------------
     UTILITAS FORMAT, SANITASI, FOKUS & NORMALISASI DATA
     ------------------------------------------------------------------- */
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

  /* Sanitasi XSS terlebih dahulu, lalu format notasi subskrip & panah aman ES5 */
  function formatSubHtml(text) {
    return esc(text)
      .replace(/-&gt;/g, "&rarr;")
      .replace(/(^|[^A-Za-z0-9])([RIPV])_(tot|p|s)(?![0-9A-Za-z])/g, "$1$2<sub>$3</sub>")
      .replace(/(^|[^A-Za-z0-9])([RLIVP])(23|[123])(?![0-9A-Za-z])/g, "$1$2<sub>$3</sub>");
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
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

  function getFocusDescriptor(container, attrs) {
    var activeEl = document.activeElement;
    if (!container || !activeEl || !container.contains(activeEl)) return null;
    if (activeEl.id) return "#" + activeEl.id;
    var i;
    for (i = 0; i < attrs.length; i++) {
      var attr = attrs[i];
      if (activeEl.hasAttribute && activeEl.hasAttribute(attr)) {
        var val = activeEl.getAttribute(attr);
        return val !== null && val !== ""
          ? "[" + attr + '="' + val + '"]'
          : "[" + attr + "]";
      }
    }
    return null;
  }

  function restoreFocusDescriptor(container, selector) {
    if (!container || !selector) return;
    var target = container.querySelector(selector);
    if (target && !target.disabled && typeof target.focus === "function") {
      try {
        target.focus();
      } catch (err) {
        /* Tidak kritis */
      }
    }
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function safeTimeStr() {
    try {
      return new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    } catch (err) {
      var now = new Date();
      return pad2(now.getHours()) + ":" + pad2(now.getMinutes()) + ":" + pad2(now.getSeconds());
    }
  }

  function safeDateTimeStr() {
    try {
      return new Date().toLocaleString("id-ID");
    } catch (err) {
      var now = new Date();
      return (
        pad2(now.getDate()) +
        "/" +
        pad2(now.getMonth() + 1) +
        "/" +
        now.getFullYear() +
        " " +
        safeTimeStr()
      );
    }
  }

  function notify(msg, durationMs) {
    if (window.LabApp && typeof window.LabApp.showToast === "function") {
      window.LabApp.showToast(msg, durationMs);
    }
  }

  function playSfx(name) {
    if (window.LabApp && typeof window.LabApp.playSfx === "function") {
      window.LabApp.playSfx(name);
    }
  }

  function nextUniqueId(prefix) {
    idSequence += 1;
    return prefix + "_" + Date.now() + "_" + idSequence;
  }

  function safeIdToken(val, prefix) {
    var clean = String(val === null || val === undefined ? "" : val).replace(
      /[^a-zA-Z0-9_-]/g,
      ""
    );
    return clean || nextUniqueId(prefix || "obs");
  }

  function toNumOrNull(val) {
    if (val === null || val === undefined || val === "") return null;
    var n = Number(val);
    if (isNaN(n) || !isFinite(n)) return null;
    var rounded = Number(n.toFixed(2));
    return Math.abs(rounded) < 1e-9 ? 0 : rounded;
  }

  function parseOptionalNumber(val) {
    var trimmed = String(val === null || val === undefined ? "" : val).trim();
    if (!trimmed) return { valid: true, value: null };
    var normalized = trimmed.replace(",", ".");
    if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) {
      return { valid: false, value: null };
    }
    var n = parseFloat(normalized);
    if (isNaN(n) || !isFinite(n)) {
      return { valid: false, value: null };
    }
    if (Math.abs(n) > MAX_MANUAL_NUM) {
      return { valid: false, overflow: true, value: null };
    }
    var rounded = Number(n.toFixed(2));
    return { valid: true, value: Math.abs(rounded) < 1e-9 ? 0 : rounded };
  }

  function normalizeTopology(topo) {
    if (topo === "parallel" || topo === "mixed" || topo === "series") {
      return topo;
    }
    return "series";
  }

  function topologyDisplayLabel(topo) {
    if (topo === "parallel") return "Paralel";
    if (topo === "mixed") return "Campuran";
    return "Seri";
  }

  function topologyClass(topo) {
    if (topo === "parallel") return "is-parallel";
    if (topo === "mixed") return "is-mixed";
    return "is-series";
  }

  function fmtNum(val, digits) {
    if (val === null || val === undefined || val === "") return "—";
    var num = Number(val);
    if (isNaN(num)) return "—";
    if (!isFinite(num)) return "∞";
    if (Math.abs(num) < 1e-9) num = 0;
    var d = typeof digits === "number" ? digits : 2;
    return num.toFixed(d).replace(".", ",");
  }

  function fmtWithUnit(val, unit, digits) {
    if (val === null || val === undefined || val === "") return "—";
    var num = Number(val);
    if (isNaN(num)) return "—";
    if (!isFinite(num)) return "∞";
    return fmtNum(num, digits) + " " + unit;
  }

  function formatRTotal(rec, forCsv) {
    if (rec.rTotal === null || rec.rTotal === undefined || rec.rTotal === "") {
      if (rec.isManual) return forCsv ? "" : "—";
      return forCsv ? "Tak hingga" : "∞";
    }
    var num = Number(rec.rTotal);
    if (isNaN(num)) return forCsv ? "" : "—";
    if (!isFinite(num)) return forCsv ? "Tak hingga" : "∞";
    return forCsv ? num : fmtNum(num);
  }

  function formatTriple(a, b, c) {
    var aEmpty = a === null || a === undefined || a === "";
    var bEmpty = b === null || b === undefined || b === "";
    var cEmpty = c === null || c === undefined || c === "";
    if (aEmpty && bEmpty && cEmpty) return "—";
    return fmtNum(a) + " / " + fmtNum(b) + " / " + fmtNum(c);
  }

  function normalizeRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    var topo = normalizeTopology(raw.topology);
    var isManual = Boolean(raw.isManual);
    return {
      id: safeIdToken(raw.id, isManual ? "man" : "obs"),
      isManual: isManual,
      manualNote: isManual
        ? String(raw.manualNote || "Input manual").slice(0, MAX_NOTE_LEN)
        : "",
      recordedAt: String(raw.recordedAt || ""),
      topology: topo,
      topologyLabel: topologyDisplayLabel(topo),
      mainSwitch: raw.mainSwitch !== false,
      voltage: toNumOrNull(raw.voltage),
      r1: toNumOrNull(raw.r1),
      r2: toNumOrNull(raw.r2),
      r3: toNumOrNull(raw.r3),
      active1: raw.active1 !== false,
      active2: raw.active2 !== false,
      active3: raw.active3 !== false,
      rTotal: toNumOrNull(raw.rTotal),
      iTotal: toNumOrNull(raw.iTotal),
      pTotal: toNumOrNull(raw.pTotal),
      i1: toNumOrNull(raw.i1),
      i2: toNumOrNull(raw.i2),
      i3: toNumOrNull(raw.i3),
      v1: toNumOrNull(raw.v1),
      v2: toNumOrNull(raw.v2),
      v3: toNumOrNull(raw.v3)
    };
  }

  function csvCell(val) {
    var str = String(val === null || val === undefined ? "" : val);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    return '"' + str.replace(/"/g, '""') + '"';
  }

  function saveRecords() {
    if (!window.LabApp) return;
    if (typeof window.LabApp.safeSave === "function") {
      window.LabApp.safeSave(STORAGE_KEY_RECORDS, records);
    }
    if (typeof window.LabApp.updateLkpdBadge === "function") {
      window.LabApp.updateLkpdBadge(records.length);
    }
  }

  function saveMeta() {
    if (window.LabApp && typeof window.LabApp.safeSave === "function") {
      window.LabApp.safeSave(STORAGE_KEY_META, meta);
    }
  }

  function saveQuiz() {
    if (window.LabApp && typeof window.LabApp.safeSave === "function") {
      window.LabApp.safeSave(STORAGE_KEY_QUIZ, quizState);
    }
  }

  function loadAll() {
    if (!window.LabApp || typeof window.LabApp.safeLoad !== "function") return;

    var loadedRec = window.LabApp.safeLoad(STORAGE_KEY_RECORDS, []);
    records = [];
    if (Array.isArray(loadedRec)) {
      var i;
      for (i = 0; i < loadedRec.length && records.length < MAX_RECORDS; i++) {
        var norm = normalizeRecord(loadedRec[i]);
        if (norm) records.push(norm);
      }
    }

    var loadedMeta = window.LabApp.safeLoad(STORAGE_KEY_META, null);
    if (loadedMeta && typeof loadedMeta === "object") {
      meta.studentLabel = String(loadedMeta.studentLabel || "").slice(
        0,
        MAX_STUDENT_LEN
      );
      var refl =
        loadedMeta.reflections && typeof loadedMeta.reflections === "object"
          ? loadedMeta.reflections
          : {};
      meta.reflections = {
        q1: String(refl.q1 || "").slice(0, MAX_REFL_LEN),
        q2: String(refl.q2 || "").slice(0, MAX_REFL_LEN),
        q3: String(refl.q3 || "").slice(0, MAX_REFL_LEN)
      };
    }

    var loadedQuiz = window.LabApp.safeLoad(STORAGE_KEY_QUIZ, null);
    if (loadedQuiz && typeof loadedQuiz === "object") {
      var idx = parseInt(loadedQuiz.currentIdx, 10);
      quizState.currentIdx =
        !isNaN(idx) && idx >= 0 && idx < QUIZ_QUESTIONS.length ? idx : 0;

      var cleanAnswers = {};
      var ansCount = 0;
      if (loadedQuiz.answers && typeof loadedQuiz.answers === "object") {
        var qIdx;
        for (qIdx = 0; qIdx < QUIZ_QUESTIONS.length; qIdx++) {
          var q = QUIZ_QUESTIONS[qIdx];
          if (hasOwn(loadedQuiz.answers, q.id)) {
            var ansVal = loadedQuiz.answers[q.id];
            if (
              typeof ansVal === "number" &&
              Math.floor(ansVal) === ansVal &&
              ansVal >= 0 &&
              ansVal < q.options.length
            ) {
              cleanAnswers[q.id] = ansVal;
              ansCount += 1;
            }
          }
        }
      }
      quizState.answers = cleanAnswers;
      quizState.showSummary = ansCount > 0 && Boolean(loadedQuiz.showSummary);
    }

    if (typeof window.LabApp.updateLkpdBadge === "function") {
      window.LabApp.updateLkpdBadge(records.length);
    }
  }

  function statusSummary(rec) {
    if (rec.isManual) return rec.manualNote || "Input manual";
    if (!rec.mainSwitch) return "Sakelar OFF";
    var broken = [];
    if (!rec.active1) broken.push("R1");
    if (!rec.active2) broken.push("R2");
    if (!rec.active3) broken.push("R3");
    return broken.length ? broken.join(", ") + " putus" : "Semua ON";
  }

  /* -------------------------------------------------------------------
     RINGKASAN TEKS, CSV & EKSPOR LOKAL (TANPA SERVER)
     ------------------------------------------------------------------- */
  function buildQuizScore() {
    var answered = 0;
    var correct = 0;
    var i;
    for (i = 0; i < QUIZ_QUESTIONS.length; i++) {
      var q = QUIZ_QUESTIONS[i];
      if (hasOwn(quizState.answers, q.id) && typeof quizState.answers[q.id] === "number") {
        answered += 1;
        if (quizState.answers[q.id] === q.correctIndex) correct += 1;
      }
    }
    var score = Math.round((correct / QUIZ_QUESTIONS.length) * 100);
    return {
      answered: answered,
      correct: correct,
      total: QUIZ_QUESTIONS.length,
      score: score
    };
  }

  function buildTextSummary() {
    var lines = [];
    var nowStr = safeDateTimeStr();
    var qStat = buildQuizScore();

    lines.push("RINGKASAN LKPD — RANGKAIAN LISTRIK SERI DAN PARALEL");
    lines.push("Waktu Ekspor  : " + nowStr);
    lines.push("Kelompok/Nama : " + (meta.studentLabel.trim() || "(tidak diisi)"));
    lines.push("Jumlah Data   : " + records.length + " pengamatan");
    lines.push(
      "Skor Evaluasi : " +
        qStat.score +
        "/100 (" +
        qStat.correct +
        " benar dari " +
        qStat.total +
        " soal; terjawab " +
        qStat.answered +
        ")"
    );
    lines.push("");
    lines.push("=== TABEL DATA PENGAMATAN ===");

    if (!records.length) {
      lines.push("(Belum ada data pengamatan tercatat)");
    } else {
      var i;
      for (i = 0; i < records.length; i++) {
        var r = records[i];
        var rtText = formatRTotal(r, false);
        lines.push(
          i +
            1 +
            ". [" +
            r.topologyLabel +
            "] V=" +
            fmtWithUnit(r.voltage, "V", 2) +
            " | R=(" +
            formatTriple(r.r1, r.r2, r.r3) +
            ") Ω | Status=" +
            statusSummary(r) +
            " | R_tot=" +
            (rtText === "—" || rtText === "∞" ? rtText : rtText + " Ω") +
            " | I_tot=" +
            fmtWithUnit(r.iTotal, "A", 2) +
            " | I=(" +
            formatTriple(r.i1, r.i2, r.i3) +
            ") A | V=(" +
            formatTriple(r.v1, r.v2, r.v3) +
            ") V | P_tot=" +
            fmtWithUnit(r.pTotal, "W", 1)
        );
      }
    }

    lines.push("");
    lines.push("=== ANALISIS & REFLEKSI ===");
    var j;
    for (j = 0; j < REFLECTION_QUESTIONS.length; j++) {
      var rq = REFLECTION_QUESTIONS[j];
      lines.push(rq.label);
      lines.push(
        "Jawaban: " + (meta.reflections[rq.id].trim() || "(belum diisi)")
      );
      lines.push("");
    }

    return lines.join("\n");
  }

  function buildCsvContent() {
    var headers = [
      "No",
      "Waktu",
      "Topologi",
      "V Sumber (V)",
      "R1 (Ohm)",
      "R2 (Ohm)",
      "R3 (Ohm)",
      "Status",
      "R Total (Ohm)",
      "I Total (A)",
      "I1 (A)",
      "I2 (A)",
      "I3 (A)",
      "V1 (V)",
      "V2 (V)",
      "V3 (V)",
      "P Total (W)"
    ];
    var rows = [headers.map(csvCell).join(",")];
    var i;
    for (i = 0; i < records.length; i++) {
      var r = records[i];
      rows.push(
        [
          i + 1,
          r.recordedAt || "",
          r.topologyLabel,
          r.voltage === null ? "" : r.voltage,
          r.r1 === null ? "" : r.r1,
          r.r2 === null ? "" : r.r2,
          r.r3 === null ? "" : r.r3,
          statusSummary(r),
          formatRTotal(r, true),
          r.iTotal === null ? "" : r.iTotal,
          r.i1 === null ? "" : r.i1,
          r.i2 === null ? "" : r.i2,
          r.i3 === null ? "" : r.i3,
          r.v1 === null ? "" : r.v1,
          r.v2 === null ? "" : r.v2,
          r.v3 === null ? "" : r.v3,
          r.pTotal === null ? "" : r.pTotal
        ]
          .map(csvCell)
          .join(",")
      );
    }

    rows.push("");
    rows.push(
      [csvCell("Kelompok/Inisial"), csvCell(meta.studentLabel || "")].join(",")
    );
    var j;
    for (j = 0; j < REFLECTION_QUESTIONS.length; j++) {
      var rq = REFLECTION_QUESTIONS[j];
      rows.push(
        [csvCell(rq.label), csvCell(meta.reflections[rq.id] || "")].join(",")
      );
    }
    return "\uFEFF" + rows.join("\r\n");
  }

  function syncPreviewTextarea() {
    if (!copyFallbackOpen) return;
    var pv = document.getElementById("lkpd-preview-textarea");
    if (pv) {
      pv.value = buildTextSummary();
    }
  }

  function focusPreviewTextarea() {
    var pv = document.getElementById("lkpd-preview-textarea");
    if (!pv) return;
    try {
      pv.focus();
      pv.select();
    } catch (err) {
      /* Tidak kritis */
    }
  }

  function triggerDownload(filename, content, mimeType) {
    if (
      typeof Blob === "undefined" ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      return false;
    }

    try {
      var blob = new Blob([content], { type: mimeType });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.rel = "noopener";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(function () {
        try {
          URL.revokeObjectURL(url);
        } catch (err) {
          /* Abaikan */
        }
      }, 3000);
      return true;
    } catch (err) {
      return false;
    }
  }

  function fallbackExecCopy(text) {
    var ta = null;
    try {
      ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "readonly");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.left = "0";
      ta.style.width = "1px";
      ta.style.height = "1px";
      ta.style.padding = "0";
      ta.style.border = "0";
      ta.style.opacity = "0.01";
      ta.style.pointerEvents = "none";
      document.body.appendChild(ta);
      try {
        ta.focus({ preventScroll: true });
      } catch (focusErr) {
        ta.focus();
      }
      ta.select();
      if (typeof ta.setSelectionRange === "function") {
        ta.setSelectionRange(0, text.length);
      }
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (err) {
      if (ta && ta.parentNode) {
        try {
          ta.parentNode.removeChild(ta);
        } catch (removeErr) {
          /* Abaikan */
        }
      }
      return false;
    }
  }

  function copySummaryToClipboard() {
    var text = buildTextSummary();

    function handleFail() {
      copyFallbackOpen = true;
      renderLkpdPanel();
      focusPreviewTextarea();
      notify(
        "Akses salin otomatis dibatasi browser. Silakan salin dari kotak pratinjau di bawah.",
        3200
      );
    }

    if (
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      navigator.clipboard
        .writeText(text)
        .then(function () {
          playSfx("correct");
          notify("Ringkasan LKPD berhasil disalin ke clipboard.", 2200);
        })
        .catch(function () {
          if (fallbackExecCopy(text)) {
            playSfx("correct");
            notify("Ringkasan LKPD berhasil disalin.", 2200);
          } else {
            handleFail();
          }
        });
      return;
    }

    if (fallbackExecCopy(text)) {
      playSfx("correct");
      notify("Ringkasan LKPD berhasil disalin.", 2200);
    } else {
      handleFail();
    }
  }

  /* -------------------------------------------------------------------
     TAMBAH & HAPUS DATA LKPD
     ------------------------------------------------------------------- */
  function addRecord(rawRecord, options) {
    var opts = options || {};
    var record = normalizeRecord(rawRecord);
    if (!record) {
      notify("Data pengamatan tidak valid dan tidak dapat disimpan.", 2600);
      return false;
    }
    if (records.length >= MAX_RECORDS) {
      notify(
        "Tabel LKPD penuh (maks. " +
          MAX_RECORDS +
          " data). Hapus salah satu baris dulu.",
        3000
      );
      return false;
    }
    records.push(record);
    saveRecords();
    if (!opts.skipRender) {
      renderLkpdPanel();
    }
    playSfx("record");
    notify(
      "Data #" +
        records.length +
        " (" +
        record.topologyLabel +
        ") tercatat ke LKPD.",
      2200
    );
    return true;
  }

  function removeRecordById(id) {
    var next = [];
    var removed = false;
    var i;
    for (i = 0; i < records.length; i++) {
      if (records[i].id === id && !removed) {
        removed = true;
      } else {
        next.push(records[i]);
      }
    }
    if (!removed) return;
    records = next;
    saveRecords();
    renderLkpdPanel();
    playSfx("click");
    notify("Baris data dihapus.", 1600);
  }

  function syncManualDraftFromDom() {
    var id;
    for (id in MANUAL_FIELD_MAP) {
      if (!hasOwn(MANUAL_FIELD_MAP, id)) continue;
      var el = document.getElementById(id);
      if (el) {
        manualDraft[MANUAL_FIELD_MAP[id]] =
          id === "man-topo"
            ? normalizeTopology(el.value)
            : String(el.value || "");
      }
    }
  }

  function handleManualSubmit() {
    syncManualDraftFromDom();

    var topo = normalizeTopology(manualDraft.topology);
    var pv = parseOptionalNumber(manualDraft.v);
    var pr1 = parseOptionalNumber(manualDraft.r1);
    var pr2 = parseOptionalNumber(manualDraft.r2);
    var pr3 = parseOptionalNumber(manualDraft.r3);
    var prTot = parseOptionalNumber(manualDraft.rTot);
    var piTot = parseOptionalNumber(manualDraft.iTot);
    var ppTot = parseOptionalNumber(manualDraft.pTot);
    var note = String(manualDraft.note || "").trim().slice(0, MAX_NOTE_LEN);

    if (
      pv.overflow ||
      pr1.overflow ||
      pr2.overflow ||
      pr3.overflow ||
      prTot.overflow ||
      piTot.overflow ||
      ppTot.overflow
    ) {
      notify("Nilai angka terlalu besar (maks. 1.000.000).", 3000);
      return;
    }

    if (
      !pv.valid ||
      !pr1.valid ||
      !pr2.valid ||
      !pr3.valid ||
      !prTot.valid ||
      !piTot.valid ||
      !ppTot.valid
    ) {
      notify(
        "Pastikan seluruh kolom angka hanya berisi bilangan valid (gunakan titik atau koma desimal).",
        3000
      );
      return;
    }

    var v = pv.value;
    var r1 = pr1.value;
    var r2 = pr2.value;
    var r3 = pr3.value;
    var rTot = prTot.value;
    var iTot = piTot.value;
    var pTot = ppTot.value;

    if (v === null || r1 === null || r2 === null || r3 === null) {
      notify("Isi minimal nilai V, R1, R2, dan R3 dengan angka yang valid.", 2600);
      return;
    }

    if (v <= 0 || r1 <= 0 || r2 <= 0 || r3 <= 0) {
      notify(
        "Nilai tegangan V dan hambatan R1, R2, R3 harus lebih besar dari 0.",
        2800
      );
      return;
    }

    if (
      (rTot !== null && rTot < 0) ||
      (iTot !== null && iTot < 0) ||
      (pTot !== null && pTot < 0)
    ) {
      notify("Nilai R_tot, I_tot, dan P_tot tidak boleh negatif.", 2600);
      return;
    }

    if (records.length >= MAX_RECORDS) {
      notify(
        "Tabel LKPD penuh (maks. " +
          MAX_RECORDS +
          " data). Hapus salah satu baris dulu.",
        3000
      );
      return;
    }

    var savedOk = addRecord(
      {
        id: nextUniqueId("man"),
        isManual: true,
        manualNote: note || "Input manual",
        recordedAt: safeTimeStr(),
        topology: topo,
        topologyLabel: topologyDisplayLabel(topo),
        mainSwitch: true,
        voltage: v,
        r1: r1,
        r2: r2,
        r3: r3,
        active1: true,
        active2: true,
        active3: true,
        rTotal: rTot,
        iTotal: iTot,
        pTotal: pTot,
        i1: null,
        i2: null,
        i3: null,
        v1: null,
        v2: null,
        v3: null
      },
      { skipRender: true }
    );

    if (savedOk) {
      manualFormOpen = false;
      manualDraft = createEmptyManualDraft();
      renderLkpdPanel('[data-lkpd-action="toggle-manual"]');
    }
  }

  /* -------------------------------------------------------------------
     RENDER TAB 1: LKPD PENGAMATAN, REFLEKSI & EKSPOR LOKAL
     ------------------------------------------------------------------- */
  function renderLkpdPanel(explicitFocusSelector) {
    var panel = document.getElementById("panel-lkpd");
    if (!panel) return;

    var prevFocus =
      explicitFocusSelector || getFocusDescriptor(panel, FOCUS_ATTRS_LKPD);
    var oldTableWrap = panel.querySelector(".lkpd-table-wrap");
    var prevScrollLeft = oldTableWrap ? oldTableWrap.scrollLeft : 0;
    var prevScrollTop = oldTableWrap ? oldTableWrap.scrollTop : 0;

    var rowsHtml = "";
    if (!records.length) {
      rowsHtml =
        '<tr><td colspan="11" class="lkpd-empty-state">' +
        'Belum ada data pengamatan tercatat. Atur variabel di layar <strong>Simulasi</strong> lalu tekan <strong>Catat ke LKPD</strong>, atau klik <strong>+ Ambil Data Saat Ini</strong> di atas.' +
        "</td></tr>";
    } else {
      var list = [];
      var i;
      for (i = 0; i < records.length; i++) {
        var rec = records[i];
        list.push(
          "<tr>" +
            '<td class="cell-mono">' +
            (i + 1) +
            "</td>" +
            '<td><span class="topo-tag ' +
            topologyClass(rec.topology) +
            '">' +
            esc(rec.topologyLabel) +
            "</span></td>" +
            '<td class="cell-mono">' +
            fmtNum(rec.voltage) +
            "</td>" +
            '<td class="cell-mono">' +
            formatTriple(rec.r1, rec.r2, rec.r3) +
            "</td>" +
            "<td>" +
            formatSubHtml(statusSummary(rec)) +
            "</td>" +
            '<td class="cell-mono">' +
            formatRTotal(rec, false) +
            "</td>" +
            '<td class="cell-mono">' +
            fmtNum(rec.iTotal) +
            "</td>" +
            '<td class="cell-mono">' +
            formatTriple(rec.i1, rec.i2, rec.i3) +
            "</td>" +
            '<td class="cell-mono">' +
            formatTriple(rec.v1, rec.v2, rec.v3) +
            "</td>" +
            '<td class="cell-mono">' +
            fmtNum(rec.pTotal, 1) +
            "</td>" +
            '<td><button type="button" class="btn-row-del" data-lkpd-del="' +
            esc(rec.id) +
            '" aria-label="Hapus baris ' +
            (i + 1) +
            " " +
            esc(rec.topologyLabel) +
            '">Hapus</button></td>' +
            "</tr>"
        );
      }
      rowsHtml = list.join("\n");
    }

    var manualHtml = "";
    if (manualFormOpen) {
      var d = manualDraft;
      manualHtml = [
        '<div class="manual-entry-card" role="region" aria-label="Formulir tambah baris manual">',
        '  <strong style="font-size: 0.88rem; color: var(--primary-dark);">Tambah Baris Pengamatan Manual</strong>',
        '  <div class="manual-entry-grid">',
        '    <div class="field-group"><label class="field-label" for="man-topo">Topologi</label><select id="man-topo" class="form-input">' +
          '<option value="series"' + (d.topology === "series" ? " selected" : "") + ">Seri</option>" +
          '<option value="parallel"' + (d.topology === "parallel" ? " selected" : "") + ">Paralel</option>" +
          '<option value="mixed"' + (d.topology === "mixed" ? " selected" : "") + ">Campuran</option>" +
          "</select></div>",
        '    <div class="field-group"><label class="field-label" for="man-v">V (V)</label><input type="text" inputmode="decimal" maxlength="12" id="man-v" class="form-input" value="' + esc(d.v) + '"></div>',
        '    <div class="field-group"><label class="field-label" for="man-r1">R<sub>1</sub> (Ω)</label><input type="text" inputmode="decimal" maxlength="12" id="man-r1" class="form-input" value="' + esc(d.r1) + '"></div>',
        '    <div class="field-group"><label class="field-label" for="man-r2">R<sub>2</sub> (Ω)</label><input type="text" inputmode="decimal" maxlength="12" id="man-r2" class="form-input" value="' + esc(d.r2) + '"></div>',
        '    <div class="field-group"><label class="field-label" for="man-r3">R<sub>3</sub> (Ω)</label><input type="text" inputmode="decimal" maxlength="12" id="man-r3" class="form-input" value="' + esc(d.r3) + '"></div>',
        '    <div class="field-group"><label class="field-label" for="man-rtot">R<sub>tot</sub> (Ω)</label><input type="text" inputmode="decimal" maxlength="12" id="man-rtot" class="form-input" placeholder="Opsional" value="' + esc(d.rTot) + '"></div>',
        '    <div class="field-group"><label class="field-label" for="man-itot">I<sub>tot</sub> (A)</label><input type="text" inputmode="decimal" maxlength="12" id="man-itot" class="form-input" placeholder="Opsional" value="' + esc(d.iTot) + '"></div>',
        '    <div class="field-group"><label class="field-label" for="man-ptot">P<sub>tot</sub> (W)</label><input type="text" inputmode="decimal" maxlength="12" id="man-ptot" class="form-input" placeholder="Opsional" value="' + esc(d.pTot) + '"></div>',
        '    <div class="field-group" style="grid-column: 1 / -1;"><label class="field-label" for="man-note">Catatan / Status</label><input type="text" id="man-note" class="form-input" maxlength="' +
          MAX_NOTE_LEN +
          '" placeholder="Misal: Prediksi sebelum uji" value="' + esc(d.note) + '"></div>',
        "  </div>",
        '  <div class="manual-entry-actions">',
        '    <button type="button" class="btn btn-secondary" data-lkpd-action="manual-cancel">Batal</button>',
        '    <button type="button" class="btn btn-success" data-lkpd-action="manual-save">Simpan Baris</button>',
        "  </div>",
        "</div>"
      ].join("\n");
    }

    var reflHtml = [];
    var rIdx;
    for (rIdx = 0; rIdx < REFLECTION_QUESTIONS.length; rIdx++) {
      var rq = REFLECTION_QUESTIONS[rIdx];
      reflHtml.push(
        '<div class="reflection-card">' +
          '<label class="reflection-q" for="refl-' +
          rq.id +
          '">' +
          formatSubHtml(rq.label) +
          "</label>" +
          '<textarea id="refl-' +
          rq.id +
          '" class="form-textarea" maxlength="' +
          MAX_REFL_LEN +
          '" data-lkpd-refl="' +
          rq.id +
          '" placeholder="Tuliskan hasil analisismu berdasarkan data tabel...">' +
          esc(meta.reflections[rq.id] || "") +
          "</textarea>" +
          "</div>"
      );
    }

    var fallbackHtml = "";
    if (copyFallbackOpen) {
      fallbackHtml = [
        '<div class="copy-fallback-box">',
        '  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">',
        '    <strong style="font-size:0.86rem; color:var(--primary-dark);">Pratinjau Teks Ringkasan (Siap Disalin Manual)</strong>',
        '    <div style="display:flex; gap:6px;">',
        '      <button type="button" class="btn btn-primary" style="min-height:44px; padding:6px 14px; font-size:0.82rem;" data-lkpd-action="select-preview">Pilih Semua</button>',
        '      <button type="button" class="btn btn-secondary" style="min-height:44px; padding:6px 14px; font-size:0.82rem;" data-lkpd-action="close-preview">Tutup</button>',
        "    </div>",
        "  </div>",
        '  <textarea id="lkpd-preview-textarea" class="form-textarea" readonly aria-label="Teks ringkasan LKPD">' +
          esc(buildTextSummary()) +
          "</textarea>",
        "</div>"
      ].join("\n");
    }

    panel.innerHTML = [
      '<div class="lkpd-header-grid">',
      '  <div class="field-group">',
      '    <label class="field-label" for="lkpd-student-input">Kelompok / Inisial (Opsional)</label>',
      '    <input type="text" id="lkpd-student-input" class="form-input" maxlength="' +
        MAX_STUDENT_LEN +
        '" placeholder="Contoh: Kelompok 2 (tanpa data sensitif)" value="' +
        esc(meta.studentLabel) +
        '">',
      "  </div>",
      '  <div class="lkpd-toolbar-actions">',
      '    <button type="button" class="btn btn-primary" data-lkpd-action="grab-sim">+ Ambil Data Saat Ini</button>',
      '    <button type="button" class="btn btn-secondary" data-lkpd-action="toggle-manual">' +
        (manualFormOpen ? "Tutup Form" : "+ Baris Manual") +
        "</button>",
      '    <button type="button" class="btn btn-outline-danger" data-lkpd-action="clear-all"' +
        (records.length ? "" : " disabled") +
        ">Hapus Semua</button>",
      "  </div>",
      "</div>",

      manualHtml,

      '<div class="lkpd-table-wrap" role="region" aria-label="Tabel pengamatan LKPD" tabindex="0">',
      '  <table class="lkpd-table">',
      "    <thead>",
      "      <tr>",
      "        <th>#</th>",
      "        <th>Topologi</th>",
      "        <th>V (V)</th>",
      "        <th>R<sub>1</sub>/R<sub>2</sub>/R<sub>3</sub> (Ω)</th>",
      "        <th>Status</th>",
      "        <th>R<sub>tot</sub> (Ω)</th>",
      "        <th>I<sub>tot</sub> (A)</th>",
      "        <th>I<sub>1</sub>/I<sub>2</sub>/I<sub>3</sub> (A)</th>",
      "        <th>V<sub>1</sub>/V<sub>2</sub>/V<sub>3</sub> (V)</th>",
      "        <th>P<sub>tot</sub> (W)</th>",
      "        <th>Aksi</th>",
      "      </tr>",
      "    </thead>",
      "    <tbody>" + rowsHtml + "</tbody>",
      "  </table>",
      "</div>",

      '<div class="reflection-grid">' + reflHtml.join("\n") + "</div>",

      '<div class="lkpd-export-bar">',
      '  <span class="export-note">Disimpan lokal di perangkatmu (tidak dikirim ke server luar).</span>',
      '  <div class="export-btn-group">',
      '    <button type="button" class="btn btn-secondary" data-lkpd-action="toggle-preview">' +
        (copyFallbackOpen ? "Tutup Pratinjau" : "Pratinjau Teks") +
        "</button>",
      '    <button type="button" class="btn btn-primary" data-lkpd-action="copy-summary">Salin Ringkasan</button>',
      '    <button type="button" class="btn btn-success" data-lkpd-action="download-txt">Unduh .txt</button>',
      '    <button type="button" class="btn btn-secondary" data-lkpd-action="download-csv">Unduh .csv</button>',
      "  </div>",
      "</div>",

      fallbackHtml
    ].join("\n");

    var newTableWrap = panel.querySelector(".lkpd-table-wrap");
    if (newTableWrap) {
      newTableWrap.scrollLeft = prevScrollLeft;
      newTableWrap.scrollTop = prevScrollTop;
    }

    restoreFocusDescriptor(panel, prevFocus);
  }

  /* -------------------------------------------------------------------
     RENDER TAB 2: EVALUASI 5 SOAL STUDI KASUS (1 SOAL FOKUS IFP)
     ------------------------------------------------------------------- */
  function renderEvaluasiPanel(explicitFocusSelector) {
    var panel = document.getElementById("panel-evaluasi");
    if (!panel) return;

    var prevFocus =
      explicitFocusSelector || getFocusDescriptor(panel, FOCUS_ATTRS_EVAL);

    var stats = buildQuizScore();
    var pills = [];
    var i;
    for (i = 0; i < QUIZ_QUESTIONS.length; i++) {
      var qq = QUIZ_QUESTIONS[i];
      var hasAns = hasOwn(quizState.answers, qq.id);
      var ans = hasAns ? quizState.answers[qq.id] : null;
      var cls = "quiz-num-pill";
      var mark = "";
      var isCur = !quizState.showSummary && i === quizState.currentIdx;
      if (isCur) cls += " is-current";
      if (hasAns && typeof ans === "number") {
        if (ans === qq.correctIndex) {
          cls += " is-correct";
          mark = " ✓";
        } else {
          cls += " is-wrong";
          mark = " ×";
        }
      }
      pills.push(
        '<button type="button" class="' +
          cls +
          '" data-quiz-jump="' +
          i +
          '"' +
          (isCur ? ' aria-current="true"' : "") +
          ' aria-label="Soal ' +
          (i + 1) +
          (mark
            ? ans === qq.correctIndex
              ? " benar"
              : " salah"
            : " belum dijawab") +
          '">' +
          (i + 1) +
          mark +
          "</button>"
      );
    }

    var topbarHtml = [
      '<div class="quiz-topbar">',
      '  <div class="quiz-pills" role="group" aria-label="Navigasi nomor soal">' +
        pills.join("") +
        "</div>",
      '  <div class="quiz-stats-group">',
      '    <span class="quiz-score-chip">Terjawab: ' +
        stats.answered +
        "/" +
        stats.total +
        " &bull; Skor: " +
        stats.score +
        "</span>",
      '    <button type="button" class="btn btn-outline-danger" style="min-height:44px; padding:6px 14px; font-size:0.84rem;" data-quiz-action="reset"' +
        (stats.answered ? "" : " disabled") +
        ">Ulangi Kuis</button>",
      "  </div>",
      "</div>"
    ].join("\n");

    if (quizState.showSummary) {
      var predicate = "Perlu Latihan Lagi";
      var advice =
        "Coba ulangi simulasi Skenario 1–3 untuk membandingkan langsung data I, V, dan kecerahan lampu.";
      if (stats.answered < stats.total) {
        predicate = "Belum Lengkap";
        advice =
          "Masih ada " +
          (stats.total - stats.answered) +
          ' soal belum dijawab. Ketuk soal bertanda "Belum" untuk melengkapi skormu.';
      } else if (stats.score === 100) {
        predicate = "Sempurna! Sangat Menguasai";
        advice =
          "Seluruh konsep seri, paralel, campuran, daya listrik, dan Hukum I Kirchhoff sudah kamu pahami dengan tepat.";
      } else if (stats.score >= 80) {
        predicate = "Sangat Baik";
        advice =
          "Pemahamanmu sudah kuat! Periksa kembali satu soal yang kurang tepat untuk memantapkan konsep.";
      } else if (stats.score >= 60) {
        predicate = "Baik — Terus Berlatih";
        advice =
          "Konsep dasar sudah terbentuk. Buka kembali soal bertanda × untuk membaca pembahasannya.";
      }

      var reviewChips = [];
      for (i = 0; i < QUIZ_QUESTIONS.length; i++) {
        var rq = QUIZ_QUESTIONS[i];
        var rqHasAns = hasOwn(quizState.answers, rq.id);
        var ua = rqHasAns ? quizState.answers[rq.id] : null;
        var isRight = ua === rq.correctIndex;
        reviewChips.push(
          '<button type="button" class="review-chip ' +
            (rqHasAns ? (isRight ? "is-correct" : "is-wrong") : "") +
            '" data-quiz-jump="' +
            i +
            '">' +
            "Soal " +
            (i + 1) +
            "<br>" +
            (rqHasAns ? (isRight ? "✓ Benar" : "× Salah") : "Belum") +
            "</button>"
        );
      }

      panel.innerHTML = [
        topbarHtml,
        '<section class="quiz-summary-card" aria-label="Ringkasan skor evaluasi">',
        '  <div class="score-circle"><strong>' +
          stats.score +
          "</strong><span>dari 100</span></div>",
        "  <div>",
        '    <h3 style="margin:0 0 4px; font-size:1.25rem; color:var(--text-main);">' +
          esc(predicate) +
          "</h3>",
        '    <p style="margin:0 0 8px; color:var(--text-muted); font-size:0.94rem;">Kamu menjawab benar <strong>' +
          stats.correct +
          "</strong> dari <strong>" +
          stats.total +
          "</strong> soal. " +
          esc(advice) +
          "</p>",
        '    <div class="summary-review-grid">' +
          reviewChips.join("") +
          "</div>",
        '    <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:14px;">',
        '      <button type="button" class="btn btn-primary" data-quiz-jump="0">Tinjau Pembahasan</button>',
        '      <button type="button" class="btn btn-secondary" data-nav-target="simulasi">Kembali ke Simulasi</button>',
        '      <button type="button" class="btn btn-outline-danger" data-quiz-action="reset"' +
          (stats.answered ? "" : " disabled") +
          ">Ulangi Kuis</button>",
        "    </div>",
        "  </div>",
        "</section>"
      ].join("\n");

      restoreFocusDescriptor(panel, prevFocus);
      return;
    }

    var q = QUIZ_QUESTIONS[quizState.currentIdx];
    var isAnswered =
      hasOwn(quizState.answers, q.id) &&
      typeof quizState.answers[q.id] === "number";
    var userAns = isAnswered ? quizState.answers[q.id] : null;
    var optKeys = ["A", "B", "C", "D"];
    var optionsHtml = [];

    for (i = 0; i < q.options.length; i++) {
      var optClass = "quiz-option";
      var marker = "";
      if (isAnswered) {
        if (i === q.correctIndex) {
          optClass += " is-correct";
          marker = '<span class="opt-marker" aria-hidden="true">✓</span>';
        } else if (i === userAns) {
          optClass += " is-wrong";
          marker = '<span class="opt-marker" aria-hidden="true">×</span>';
        }
      }
      optionsHtml.push(
        '<button type="button" class="' +
          optClass +
          '" data-quiz-answer="' +
          i +
          '"' +
          (isAnswered ? " disabled" : "") +
          ">" +
          '<span class="opt-key">' +
          optKeys[i] +
          "</span>" +
          "<span>" +
          formatSubHtml(q.options[i]) +
          "</span>" +
          marker +
          "</button>"
      );
    }

    var feedbackHtml = "";
    if (isAnswered) {
      var correct = userAns === q.correctIndex;
      feedbackHtml =
        '<div class="quiz-feedback-box ' +
        (correct ? "is-correct" : "is-wrong") +
        '" role="status" aria-live="polite">' +
        "<strong>" +
        (correct
          ? "✓ Jawabanmu Benar! "
          : "× Kurang Tepat (Kunci: " + optKeys[q.correctIndex] + "). ") +
        "</strong>" +
        formatSubHtml(q.explanation) +
        "</div>";
    } else {
      feedbackHtml =
        '<div class="quiz-feedback-box" aria-live="polite" style="background:var(--surface-alt); color:var(--text-muted);">' +
        "Pilih satu jawaban paling tepat untuk melihat umpan balik dan pembahasannya secara langsung." +
        "</div>";
    }

    var isFirst = quizState.currentIdx === 0;
    var isLast = quizState.currentIdx === QUIZ_QUESTIONS.length - 1;
    var rightNavHtml = "";
    if (isLast) {
      rightNavHtml =
        '<button type="button" class="btn btn-success" data-quiz-action="summary">Lihat Skor Akhir</button>';
    } else if (stats.answered === stats.total) {
      rightNavHtml =
        '<div style="display:flex; flex-wrap:wrap; gap:8px;">' +
        '<button type="button" class="btn btn-success" data-quiz-action="summary">Lihat Skor Akhir</button>' +
        '<button type="button" class="btn btn-primary" data-quiz-action="next">Soal Berikutnya →</button>' +
        "</div>";
    } else {
      rightNavHtml =
        '<button type="button" class="btn btn-primary" data-quiz-action="next">Soal Berikutnya →</button>';
    }

    panel.innerHTML = [
      topbarHtml,
      '<article class="quiz-card" aria-labelledby="quiz-card-heading">',
      '  <div class="quiz-card-meta">',
      '    <span id="quiz-card-heading" style="font-weight:800; color:var(--primary-dark); font-size:0.9rem;">Soal ' +
        (quizState.currentIdx + 1) +
        " dari " +
        QUIZ_QUESTIONS.length +
        "</span>",
      '    <span class="quiz-topic-tag">' + esc(q.topic) + "</span>",
      "  </div>",
      '  <p class="quiz-stem">' + formatSubHtml(q.stem) + "</p>",
      '  <div class="quiz-options-grid">' + optionsHtml.join("\n") + "</div>",
      feedbackHtml,
      '  <div class="quiz-nav-row">',
      '    <button type="button" class="btn btn-secondary" data-quiz-action="prev"' +
        (isFirst ? " disabled" : "") +
        ">← Soal Sebelumnya</button>",
      rightNavHtml,
      "  </div>",
      "</article>"
    ].join("\n");

    restoreFocusDescriptor(panel, prevFocus);
  }

  /* -------------------------------------------------------------------
     BINDING EVENT LKPD & EVALUASI (DELEGASI AMAN, TANPA INLINE JS)
     ------------------------------------------------------------------- */
  function bindEvents() {
    var lkpdPanel = document.getElementById("panel-lkpd");
    if (lkpdPanel) {
      function handleLkpdFieldUpdate(event) {
        var el = event.target;
        if (!el) return;
        if (el.id === "lkpd-student-input") {
          meta.studentLabel = String(el.value || "").slice(0, MAX_STUDENT_LEN);
          saveMeta();
          syncPreviewTextarea();
        } else if (el.hasAttribute && el.hasAttribute("data-lkpd-refl")) {
          var qid = el.getAttribute("data-lkpd-refl");
          if (hasOwn(meta.reflections, qid)) {
            meta.reflections[qid] = String(el.value || "").slice(
              0,
              MAX_REFL_LEN
            );
            saveMeta();
            syncPreviewTextarea();
          }
        } else if (el.id && hasOwn(MANUAL_FIELD_MAP, el.id)) {
          manualDraft[MANUAL_FIELD_MAP[el.id]] =
            el.id === "man-topo"
              ? normalizeTopology(el.value)
              : String(el.value || "");
        }
      }

      lkpdPanel.addEventListener("input", handleLkpdFieldUpdate);
      lkpdPanel.addEventListener("change", handleLkpdFieldUpdate);

      lkpdPanel.addEventListener("keydown", function (event) {
        if (event.key !== "Enter") return;
        var el = event.target;
        if (!el || !el.tagName || el.tagName.toLowerCase() !== "input") return;
        if (el.id && hasOwn(MANUAL_FIELD_MAP, el.id)) {
          event.preventDefault();
          handleManualSubmit();
        }
      });

      lkpdPanel.addEventListener("click", function (event) {
        var delBtn = findClosest(event.target, "[data-lkpd-del]");
        if (delBtn && !delBtn.disabled) {
          removeRecordById(delBtn.getAttribute("data-lkpd-del"));
          return;
        }

        var actionBtn = findClosest(event.target, "[data-lkpd-action]");
        if (!actionBtn || actionBtn.disabled) return;
        var act = actionBtn.getAttribute("data-lkpd-action");

        if (act === "grab-sim") {
          if (
            window.LabSimulation &&
            typeof window.LabSimulation.getSnapshot === "function"
          ) {
            addRecord(window.LabSimulation.getSnapshot());
          } else {
            notify("Data simulasi belum siap. Buka layar Simulasi terlebih dahulu.", 2400);
          }
        } else if (act === "toggle-manual") {
          if (manualFormOpen) syncManualDraftFromDom();
          manualFormOpen = !manualFormOpen;
          playSfx("click");
          renderLkpdPanel(manualFormOpen ? "#man-v" : '[data-lkpd-action="toggle-manual"]');
        } else if (act === "manual-cancel") {
          manualFormOpen = false;
          manualDraft = createEmptyManualDraft();
          playSfx("click");
          renderLkpdPanel('[data-lkpd-action="toggle-manual"]');
        } else if (act === "manual-save") {
          handleManualSubmit();
        } else if (act === "clear-all") {
          if (!records.length) return;
          if (
            window.LabApp &&
            typeof window.LabApp.showConfirmModal === "function"
          ) {
            window.LabApp.showConfirmModal({
              title: "Hapus Semua Data Tabel?",
              message:
                "Seluruh " +
                records.length +
                " baris pengamatan di tabel LKPD akan dihapus. Jawaban refleksi tetap tersimpan.",
              confirmText: "Ya, Hapus Semua",
              cancelText: "Batal",
              onConfirm: function () {
                records = [];
                saveRecords();
                renderLkpdPanel('[data-lkpd-action="grab-sim"]');
                playSfx("reset");
                notify(
                  "Seluruh baris pengamatan LKPD telah dikosongkan.",
                  2200
                );
              }
            });
          } else {
            notify("Modal konfirmasi belum siap. Muat ulang halaman.", 2400);
          }
        } else if (act === "copy-summary") {
          copySummaryToClipboard();
        } else if (act === "toggle-preview") {
          copyFallbackOpen = !copyFallbackOpen;
          playSfx("click");
          renderLkpdPanel();
          if (copyFallbackOpen) focusPreviewTextarea();
        } else if (act === "select-preview") {
          playSfx("click");
          focusPreviewTextarea();
        } else if (act === "close-preview") {
          copyFallbackOpen = false;
          playSfx("click");
          renderLkpdPanel('[data-lkpd-action="toggle-preview"]');
        } else if (act === "download-txt") {
          var okTxt = triggerDownload(
            "LKPD-Rangkaian-Seri-Paralel.txt",
            buildTextSummary(),
            "text/plain;charset=utf-8"
          );
          if (okTxt) {
            playSfx("correct");
            notify("Ringkasan .txt siap diunduh secara lokal.", 2200);
          } else {
            copyFallbackOpen = true;
            renderLkpdPanel();
            focusPreviewTextarea();
            notify(
              "Unduhan dibatasi browser. Gunakan pratinjau teks untuk menyalin.",
              3000
            );
          }
        } else if (act === "download-csv") {
          var okCsv = triggerDownload(
            "Data-LKPD-Seri-Paralel.csv",
            buildCsvContent(),
            "text/csv;charset=utf-8"
          );
          if (okCsv) {
            playSfx("correct");
            notify("Tabel .csv siap diunduh secara lokal.", 2200);
          } else {
            copyFallbackOpen = true;
            renderLkpdPanel();
            focusPreviewTextarea();
            notify(
              "Unduhan dibatasi browser. Gunakan pratinjau teks untuk menyalin.",
              3000
            );
          }
        }
      });
    }

    var evalPanel = document.getElementById("panel-evaluasi");
    if (evalPanel) {
      evalPanel.addEventListener("click", function (event) {
        var jumpBtn = findClosest(event.target, "[data-quiz-jump]");
        if (jumpBtn && !jumpBtn.disabled) {
          var targetIdx = parseInt(jumpBtn.getAttribute("data-quiz-jump"), 10);
          if (
            !isNaN(targetIdx) &&
            targetIdx >= 0 &&
            targetIdx < QUIZ_QUESTIONS.length
          ) {
            quizState.currentIdx = targetIdx;
            quizState.showSummary = false;
            saveQuiz();
            playSfx("click");
            renderEvaluasiPanel('[data-quiz-jump="' + targetIdx + '"]');
          }
          return;
        }

        var ansBtn = findClosest(event.target, "[data-quiz-answer]");
        if (ansBtn && !ansBtn.disabled) {
          var q = QUIZ_QUESTIONS[quizState.currentIdx];
          if (hasOwn(quizState.answers, q.id)) return;
          var chosen = parseInt(ansBtn.getAttribute("data-quiz-answer"), 10);
          if (isNaN(chosen) || chosen < 0 || chosen >= q.options.length) return;

          var hadKeyboardFocus =
            document.activeElement && evalPanel.contains(document.activeElement);

          quizState.answers[q.id] = chosen;
          saveQuiz();
          var stats = buildQuizScore();
          if (stats.answered === stats.total) {
            playSfx("complete");
          } else if (chosen === q.correctIndex) {
            playSfx("correct");
          } else {
            playSfx("wrong");
          }

          var isLastQ = quizState.currentIdx === QUIZ_QUESTIONS.length - 1;
          var nextFocus = null;
          if (hadKeyboardFocus) {
            nextFocus = isLastQ
              ? '[data-quiz-action="summary"]'
              : '[data-quiz-action="next"]';
          }
          renderEvaluasiPanel(nextFocus);
          return;
        }

        var actBtn = findClosest(event.target, "[data-quiz-action]");
        if (!actBtn || actBtn.disabled) return;
        var act = actBtn.getAttribute("data-quiz-action");

        if (act === "prev" && quizState.currentIdx > 0) {
          quizState.currentIdx -= 1;
          saveQuiz();
          playSfx("click");
          renderEvaluasiPanel(
            quizState.currentIdx === 0
              ? '[data-quiz-jump="0"]'
              : '[data-quiz-action="prev"]'
          );
        } else if (
          act === "next" &&
          quizState.currentIdx < QUIZ_QUESTIONS.length - 1
        ) {
          quizState.currentIdx += 1;
          saveQuiz();
          playSfx("click");
          renderEvaluasiPanel(
            quizState.currentIdx === QUIZ_QUESTIONS.length - 1
              ? '[data-quiz-action="summary"]'
              : '[data-quiz-action="next"]'
          );
        } else if (act === "summary") {
          quizState.showSummary = true;
          saveQuiz();
          var endStats = buildQuizScore();
          playSfx(endStats.answered === endStats.total ? "complete" : "click");
          renderEvaluasiPanel('[data-quiz-jump="0"]');
        } else if (act === "reset") {
          if (
            window.LabApp &&
            typeof window.LabApp.showConfirmModal === "function"
          ) {
            window.LabApp.showConfirmModal({
              title: "Ulangi Evaluasi?",
              message:
                "Seluruh jawaban dan skor kuis saat ini akan direset agar kamu bisa mencoba dari awal. Data tabel LKPD tetap aman.",
              confirmText: "Ya, Ulangi Kuis",
              cancelText: "Batal",
              onConfirm: function () {
                quizState.currentIdx = 0;
                quizState.answers = {};
                quizState.showSummary = false;
                saveQuiz();
                renderEvaluasiPanel('[data-quiz-jump="0"]');
                playSfx("reset");
                notify("Kuis direset. Selamat mencoba kembali!", 2000);
              }
            });
          } else {
            notify("Modal konfirmasi belum siap. Muat ulang halaman.", 2400);
          }
        }
      });
    }
  }

  /* -------------------------------------------------------------------
     API PUBLIK UNTUK MODUL SIMULASI & AUDIT
     ------------------------------------------------------------------- */
  window.LabLkpd = {
    addRecord: addRecord,
    getRecords: function () {
      return records.slice();
    },
    getQuizScore: buildQuizScore,
    buildTextSummary: buildTextSummary,
    render: function () {
      renderLkpdPanel();
      renderEvaluasiPanel();
    }
  };

  function init() {
    loadAll();
    bindEvents();
    renderLkpdPanel();
    renderEvaluasiPanel();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
