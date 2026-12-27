/* =====================================================================
   Lab Maya: Rangkaian Listrik Seri dan Paralel
   Modul LKPD & Evaluasi (js/lkpd-evaluasi.js)
   Versi Diperbaiki (Hardening Tahap 3E, Validasi Ketat & Guard Lintas OS)
   - Tabel Pengamatan otomatis & manual + 3 Pertanyaan Refleksi
   - Ekspor/Salin 100% Lokal (Clipboard + TXT + CSV + Pratinjau Teks)
   - Kuis Evaluasi 5 Soal Studi Kasus + Umpan Balik Langsung & Skor
   - Aman Iframe Sandbox, Kompatibel Chrome 64+ / Safari 12+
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
        "3. Berdasarkan Skenario 3 (R₂ putus), jelaskan perbedaan seri, paralel, dan campuran, lalu simpulkan instalasi rumah terbaik."
    }
  ];

  var QUIZ_QUESTIONS = [
    {
      id: "s1",
      topic: "Rangkaian Seri",
      stem:
        "Tiga lampu pijar dipasang seri pada catu daya ideal 12 V dengan hambatan R₁ = 2 Ω, R₂ = 4 Ω, dan R₃ = 6 Ω. Berapakah kuat arus (I₂) dan beda potensial (V₂) pada lampu R₂?",
      options: [
        "I₂ = 1,00 A dan V₂ = 4,00 V",
        "I₂ = 1,00 A dan V₂ = 12,00 V",
        "I₂ = 3,00 A dan V₂ = 12,00 V",
        "I₂ = 0,33 A dan V₂ = 1,33 V"
      ],
      correctIndex: 0,
      explanation:
        "Hambatan seri Rₛ = 2 + 4 + 6 = 12 Ω, sehingga arus total I = V/Rₛ = 12/12 = 1,00 A (sama di semua lampu). Tegangan di R₂ adalah V₂ = I × R₂ = 1,00 × 4 = 4,00 V."
    },
    {
      id: "s2",
      topic: "Paralel & Hukum I Kirchhoff",
      stem:
        "Tiga resistor R₁ = 3 Ω, R₂ = 6 Ω, dan R₃ = 12 Ω dirangkai paralel pada baterai ideal 12 V. Berapakah kuat arus cabang I₁ dan arus total I_tot dari baterai?",
      options: [
        "I₁ = 1,00 A dan I_tot = 7,00 A",
        "I₁ = 4,00 A dan I_tot = 7,00 A",
        "I₁ = 4,00 A dan I_tot = 12,00 A",
        "I₁ = 2,00 A dan I_tot = 4,00 A"
      ],
      correctIndex: 1,
      explanation:
        "Pada rangkaian paralel tiap cabang mendapat 12 V: I₁ = 12/3 = 4,00 A, I₂ = 12/6 = 2,00 A, dan I₃ = 12/12 = 1,00 A. Hukum I Kirchhoff: I_tot = 4 + 2 + 1 = 7,00 A."
    },
    {
      id: "s3",
      topic: "Daya & Kecerahan Lampu",
      stem:
        "Dua lampu memiliki hambatan L₁ = 3 Ω dan L₂ = 12 Ω lalu diuji pada sumber ideal 12 V. Jika mula-mula disusun seri kemudian diubah paralel, lampu manakah yang paling terang pada tiap susunan?",
      options: [
        "Pada seri L₁ paling terang; pada paralel L₂ paling terang.",
        "Pada kedua susunan, L₁ selalu paling terang karena hambatannya kecil.",
        "Pada seri L₂ paling terang (P = I²R); pada paralel L₁ paling terang (P = V²/R).",
        "Pada seri dan paralel keduanya menyala sama terang karena sumber tegangannya sama."
      ],
      correctIndex: 2,
      explanation:
        "Saat seri, arus sama (0,8 A): P₁ = 1,92 W dan P₂ = 7,68 W sehingga L₂ paling terang. Saat paralel, tegangan sama (12 V): P₁ = 48 W dan P₂ = 12 W sehingga L₁ paling terang."
    },
    {
      id: "s4",
      topic: "Rangkaian Campuran",
      stem:
        "Pada rangkaian campuran R₁ = 6 Ω dipasang seri terhadap paralel (R₂ = 6 Ω dan R₃ = 6 Ω) dengan sumber 12 V. Apa yang terjadi pada L₁ dan L₃ saat lampu L₂ putus?",
      options: [
        "L₁ dan L₃ sama-sama padam karena rangkaian berubah menjadi terbuka.",
        "L₁ tetap sama terang, sedangkan L₃ padam mengikuti L₂.",
        "L₁ menyala lebih terang, sedangkan L₃ meredup karena hambatan total turun.",
        "L₁ meredup (daya 10,7 W → 6,0 W), sedangkan L₃ menyala lebih terang (2,7 W → 6,0 W)."
      ],
      correctIndex: 3,
      explanation:
        "Awalnya R_p = 3 Ω dan R_tot = 9 Ω (I₁ = 1,33 A; P₁ = 10,67 W; V₂₃ = 4 V; P₃ = 2,67 W). Saat L₂ putus, L₁ dan L₃ menjadi seri murni (R_tot = 12 Ω; I = 1,00 A; V₁ = V₃ = 6 V; P₁ = P₃ = 6,00 W)."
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
  var copyFallbackOpen = false;
  var idSequence = 0;

  /* -------------------------------------------------------------------
     UTILITAS FORMAT, SANITASI & NORMALISASI DATA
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

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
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
    return Number(n.toFixed(2));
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
    return { valid: true, value: Number(n.toFixed(2)) };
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
            }
          }
        }
      }
      quizState.answers = cleanAnswers;
      quizState.showSummary = Boolean(loadedQuiz.showSummary);
    }

    if (typeof window.LabApp.updateLkpdBadge === "function") {
      window.LabApp.updateLkpdBadge(records.length);
    }
  }

  function statusSummary(rec) {
    if (rec.isManual) return rec.manualNote || "Input manual";
    if (!rec.mainSwitch) return "Sakelar OFF";
    var broken = [];
    if (!rec.active1) broken.push("R₁");
    if (!rec.active2) broken.push("R₂");
    if (!rec.active3) broken.push("R₃");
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
    var nowStr = new Date().toLocaleString("id-ID");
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
      ta.style.left = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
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
  function addRecord(rawRecord) {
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
    renderLkpdPanel();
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

  function handleManualSubmit() {
    var topoEl = document.getElementById("man-topo");
    var vEl = document.getElementById("man-v");
    var r1El = document.getElementById("man-r1");
    var r2El = document.getElementById("man-r2");
    var r3El = document.getElementById("man-r3");
    var rtEl = document.getElementById("man-rtot");
    var itEl = document.getElementById("man-itot");
    var ptEl = document.getElementById("man-ptot");
    var noteEl = document.getElementById("man-note");

    var topo = normalizeTopology(topoEl ? topoEl.value : "series");
    var pv = parseOptionalNumber(vEl ? vEl.value : "");
    var pr1 = parseOptionalNumber(r1El ? r1El.value : "");
    var pr2 = parseOptionalNumber(r2El ? r2El.value : "");
    var pr3 = parseOptionalNumber(r3El ? r3El.value : "");
    var prTot = parseOptionalNumber(rtEl ? rtEl.value : "");
    var piTot = parseOptionalNumber(itEl ? itEl.value : "");
    var ppTot = parseOptionalNumber(ptEl ? ptEl.value : "");
    var note = noteEl ? noteEl.value.trim().slice(0, MAX_NOTE_LEN) : "";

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
      notify("Isi minimal nilai V, R₁, R₂, dan R₃ dengan angka yang valid.", 2600);
      return;
    }

    if (v <= 0 || r1 <= 0 || r2 <= 0 || r3 <= 0) {
      notify(
        "Nilai tegangan V dan hambatan R₁, R₂, R₃ harus lebih besar dari 0.",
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

    var savedOk = addRecord({
      id: nextUniqueId("man"),
      isManual: true,
      manualNote: note || "Input manual",
      recordedAt: new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }),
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
    });

    if (savedOk) {
      manualFormOpen = false;
      renderLkpdPanel();
    }
  }

  /* -------------------------------------------------------------------
     RENDER TAB 1: LKPD PENGAMATAN, REFLEKSI & EKSPOR LOKAL
     ------------------------------------------------------------------- */
  function renderLkpdPanel() {
    var panel = document.getElementById("panel-lkpd");
    if (!panel) return;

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
            esc(statusSummary(rec)) +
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
            '">Hapus</button></td>' +
            "</tr>"
        );
      }
      rowsHtml = list.join("\n");
    }

    var manualHtml = "";
    if (manualFormOpen) {
      manualHtml = [
        '<div class="manual-entry-card" aria-label="Formulir tambah baris manual">',
        '  <strong style="font-size: 0.88rem; color: var(--primary-dark);">Tambah Baris Pengamatan Manual</strong>',
        '  <div class="manual-entry-grid">',
        '    <div class="field-group"><label class="field-label" for="man-topo">Topologi</label><select id="man-topo" class="form-input"><option value="series">Seri</option><option value="parallel">Paralel</option><option value="mixed">Campuran</option></select></div>',
        '    <div class="field-group"><label class="field-label" for="man-v">V (V)</label><input type="text" inputmode="decimal" id="man-v" class="form-input" value="12"></div>',
        '    <div class="field-group"><label class="field-label" for="man-r1">R₁ (Ω)</label><input type="text" inputmode="decimal" id="man-r1" class="form-input" value="6"></div>',
        '    <div class="field-group"><label class="field-label" for="man-r2">R₂ (Ω)</label><input type="text" inputmode="decimal" id="man-r2" class="form-input" value="6"></div>',
        '    <div class="field-group"><label class="field-label" for="man-r3">R₃ (Ω)</label><input type="text" inputmode="decimal" id="man-r3" class="form-input" value="6"></div>',
        '    <div class="field-group"><label class="field-label" for="man-rtot">R_tot (Ω)</label><input type="text" inputmode="decimal" id="man-rtot" class="form-input" placeholder="Opsional"></div>',
        '    <div class="field-group"><label class="field-label" for="man-itot">I_tot (A)</label><input type="text" inputmode="decimal" id="man-itot" class="form-input" placeholder="Opsional"></div>',
        '    <div class="field-group"><label class="field-label" for="man-ptot">P_tot (W)</label><input type="text" inputmode="decimal" id="man-ptot" class="form-input" placeholder="Opsional"></div>',
        '    <div class="field-group" style="grid-column: span 4;"><label class="field-label" for="man-note">Catatan / Status</label><input type="text" id="man-note" class="form-input" maxlength="' +
          MAX_NOTE_LEN +
          '" placeholder="Misal: Prediksi sebelum uji"></div>',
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
          esc(rq.label) +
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
        '  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">',
        '    <strong style="font-size:0.86rem; color:var(--primary-dark);">Pratinjau Teks Ringkasan (Siap Disalin Manual)</strong>',
        '    <div style="display:flex; gap:6px;">',
        '      <button type="button" class="btn btn-primary" style="min-height:36px; padding:4px 10px; font-size:0.8rem;" data-lkpd-action="select-preview">Pilih Semua</button>',
        '      <button type="button" class="btn btn-secondary" style="min-height:36px; padding:4px 10px; font-size:0.8rem;" data-lkpd-action="close-preview">Tutup</button>',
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
      "        <th>R₁/R₂/R₃ (Ω)</th>",
      "        <th>Status</th>",
      "        <th>R<sub>tot</sub> (Ω)</th>",
      "        <th>I<sub>tot</sub> (A)</th>",
      "        <th>I₁/I₂/I₃ (A)</th>",
      "        <th>V₁/V₂/V₃ (V)</th>",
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
  }

  /* -------------------------------------------------------------------
     RENDER TAB 2: EVALUASI 5 SOAL STUDI KASUS (1 SOAL FOKUS IFP)
     ------------------------------------------------------------------- */
  function renderEvaluasiPanel() {
    var panel = document.getElementById("panel-evaluasi");
    if (!panel) return;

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
          mark = " ✕";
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
      '    <button type="button" class="btn btn-outline-danger" style="min-height:42px; padding:6px 12px; font-size:0.84rem;" data-quiz-action="reset"' +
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
          "Konsep dasar sudah terbentuk. Buka kembali soal bertanda ✕ untuk membaca pembahasannya.";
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
            (rqHasAns ? (isRight ? "✓ Benar" : "✕ Salah") : "Belum") +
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
          marker = '<span class="opt-marker" aria-hidden="true">✕</span>';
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
          esc(q.options[i]) +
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
          : "✕ Kurang Tepat (Kunci: " + optKeys[q.correctIndex] + "). ") +
        "</strong>" +
        esc(q.explanation) +
        "</div>";
    } else {
      feedbackHtml =
        '<div class="quiz-feedback-box" aria-live="polite" style="background:var(--surface-alt); color:var(--text-muted);">' +
        "Pilih satu jawaban paling tepat untuk melihat umpan balik dan pembahasannya secara langsung." +
        "</div>";
    }

    var isFirst = quizState.currentIdx === 0;
    var isLast = quizState.currentIdx === QUIZ_QUESTIONS.length - 1;

    panel.innerHTML = [
      topbarHtml,
      '<article class="quiz-card">',
      '  <div class="quiz-card-meta">',
      '    <span style="font-weight:800; color:var(--primary-dark); font-size:0.9rem;">Soal ' +
        (quizState.currentIdx + 1) +
        " dari " +
        QUIZ_QUESTIONS.length +
        "</span>",
      '    <span class="quiz-topic-tag">' + esc(q.topic) + "</span>",
      "  </div>",
      '  <p class="quiz-stem">' + esc(q.stem) + "</p>",
      '  <div class="quiz-options-grid">' + optionsHtml.join("\n") + "</div>",
      feedbackHtml,
      '  <div class="quiz-nav-row">',
      '    <button type="button" class="btn btn-secondary" data-quiz-action="prev"' +
        (isFirst ? " disabled" : "") +
        ">← Soal Sebelumnya</button>",
      isLast || stats.answered === stats.total
        ? '<button type="button" class="btn btn-success" data-quiz-action="summary">Lihat Skor Akhir</button>'
        : '<button type="button" class="btn btn-primary" data-quiz-action="next">Soal Berikutnya →</button>',
      "  </div>",
      "</article>"
    ].join("\n");
  }

  /* -------------------------------------------------------------------
     BINDING EVENT LKPD & EVALUASI (DELEGASI AMAN, TANPA INLINE JS)
     ------------------------------------------------------------------- */
  function bindEvents() {
    var lkpdPanel = document.getElementById("panel-lkpd");
    if (lkpdPanel) {
      lkpdPanel.addEventListener("input", function (event) {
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
        }
      });

      lkpdPanel.addEventListener("click", function (event) {
        if (!event.target || typeof event.target.closest !== "function") return;

        var delBtn = event.target.closest("[data-lkpd-del]");
        if (delBtn && !delBtn.disabled) {
          removeRecordById(delBtn.getAttribute("data-lkpd-del"));
          return;
        }

        var actionBtn = event.target.closest("[data-lkpd-action]");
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
          manualFormOpen = !manualFormOpen;
          playSfx("click");
          renderLkpdPanel();
        } else if (act === "manual-cancel") {
          manualFormOpen = false;
          playSfx("click");
          renderLkpdPanel();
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
                renderLkpdPanel();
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
          renderLkpdPanel();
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
        if (!event.target || typeof event.target.closest !== "function") return;

        var jumpBtn = event.target.closest("[data-quiz-jump]");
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
            renderEvaluasiPanel();
          }
          return;
        }

        var ansBtn = event.target.closest("[data-quiz-answer]");
        if (ansBtn && !ansBtn.disabled) {
          var q = QUIZ_QUESTIONS[quizState.currentIdx];
          if (hasOwn(quizState.answers, q.id)) return;
          var chosen = parseInt(ansBtn.getAttribute("data-quiz-answer"), 10);
          if (isNaN(chosen) || chosen < 0 || chosen >= q.options.length) return;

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
          renderEvaluasiPanel();
          return;
        }

        var actBtn = event.target.closest("[data-quiz-action]");
        if (!actBtn || actBtn.disabled) return;
        var act = actBtn.getAttribute("data-quiz-action");

        if (act === "prev" && quizState.currentIdx > 0) {
          quizState.currentIdx -= 1;
          saveQuiz();
          playSfx("click");
          renderEvaluasiPanel();
        } else if (
          act === "next" &&
          quizState.currentIdx < QUIZ_QUESTIONS.length - 1
        ) {
          quizState.currentIdx += 1;
          saveQuiz();
          playSfx("click");
          renderEvaluasiPanel();
        } else if (act === "summary") {
          quizState.showSummary = true;
          saveQuiz();
          var endStats = buildQuizScore();
          playSfx(endStats.answered === endStats.total ? "complete" : "click");
          renderEvaluasiPanel();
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
                renderEvaluasiPanel();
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
