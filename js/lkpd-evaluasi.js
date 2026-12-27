/* ==========================================================================
   LAB MAYA RUANG MURID — js/lkpd-evaluasi.js (Produksi IFP 16:9 & Zero-Scroll)
   Topik         : Rangkaian Listrik Seri, Paralel, dan Campuran
   Kompatibilitas: Chrome 64+, Edge 79+, Firefox 67+, Opera 51+, Safari 12+
   Prinsip       : ES5 murni, tanpa alert/confirm/prompt, bebas scroll internal
                   (paginasi sub-halaman), ekspor LKPD Microsoft Word (.doc),
                   sanitasi XSS & formula injection CSV, safe localStorage.
   ========================================================================== */

window.LabLkpd = (function () {
  var LKPD_STORAGE_KEY = "lab_maya_rangkaian_lkpd_v1";
  var ROWS_PER_PAGE = 4;
  var OVERLOAD_CURRENT_A = 10.0;

  var REFLECTION_QUESTIONS = [
    {
      id: "q1",
      label: "1. Bandingkan hambatan total (Rt) dan arus utama (I) antara rangkaian Seri, Paralel, dan Campuran pada tegangan sumber (V) yang sama. Mengapa nilainya berbeda?"
    },
    {
      id: "q2",
      label: "2. Apa yang terjadi pada arus listrik dan nyala lampu saat saklar dibuka? Bagaimana pula pengaruh menaikkan tegangan (V) terhadap arus (I) jika hambatan tetap?"
    },
    {
      id: "q3",
      label: "3. Menurut data pengamatanmu, mengapa instalasi lampu di rumah umumnya dirangkai secara paralel (atau campuran), bukan seluruhnya seri?"
    }
  ];

  var QUIZ_QUESTIONS = [
    {
      id: "e1",
      prompt: "Tiga resistor dirangkai SERI dengan nilai R1 = 3 \u03A9, R2 = 5 \u03A9, dan R3 = 4 \u03A9 pada sumber tegangan 24 V (saklar tertutup). Berapakah hambatan total (Rt) dan arus utama (I)?",
      options: [
        "1,28 \u03A9 dan 18,8 A",
        "12 \u03A9 dan 2 A",
        "12 \u03A9 dan 0,5 A",
        "6 \u03A9 dan 4 A"
      ],
      correctIndex: 1,
      explanation: "Pada rangkaian seri: Rt = R1 + R2 + R3 = 3 + 5 + 4 = 12 \u03A9. Maka arus utama I = V / Rt = 24 / 12 = 2 A."
    },
    {
      id: "e2",
      prompt: "Tiga resistor identik masing-masing 6 \u03A9 dirangkai PARALEL pada baterai 12 V. Berapakah besar arus listrik total pada amperemeter utama?",
      options: [
        "0,67 A",
        "2 A",
        "6 A",
        "18 A"
      ],
      correctIndex: 2,
      explanation: "Untuk paralel: 1/Rt = 1/6 + 1/6 + 1/6 = 3/6 = 1/2, sehingga Rt = 2 \u03A9. Arus total I = 12 / 2 = 6 A (tiap cabang mengalir 2 A)."
    },
    {
      id: "e3",
      prompt: "Pada rangkaian CAMPURAN R1 seri dengan blok paralel (R2 || R3), diketahui R1 = 4 \u03A9, R2 = 6 \u03A9, R3 = 12 \u03A9, dan V = 12 V. Berapakah hambatan total (Rt) dan daya total (P)?",
      options: [
        "8 \u03A9 dan 18 W",
        "22 \u03A9 dan 6,55 W",
        "2 \u03A9 dan 72 W",
        "10 \u03A9 dan 12 W"
      ],
      correctIndex: 0,
      explanation: "Blok paralel: Rp = (6 \u00D7 12) / (6 + 12) = 4 \u03A9. Total Rt = R1 + Rp = 4 + 4 = 8 \u03A9. Arus I = 12 / 8 = 1,5 A, sehingga daya P = V \u00D7 I = 12 \u00D7 1,5 = 18 W."
    },
    {
      id: "e4",
      prompt: "Dua lampu identik dihubungkan ke baterai yang sama. Dibandingkan susunan seri, pernyataan manakah yang tepat mengenai susunan paralel?",
      options: [
        "Hambatan total susunan seri lebih kecil sehingga arusnya lebih besar",
        "Tegangan tiap lampu sama besar pada susunan seri maupun paralel",
        "Jika satu lampu putus pada susunan seri, lampu lainnya tetap menyala normal",
        "Pada susunan paralel, tiap lampu menerima tegangan penuh sumber sehingga menyala lebih terang"
      ],
      correctIndex: 3,
      explanation: "Pada paralel, setiap cabang menerima tegangan penuh dari sumber (V), sedangkan pada seri tegangan terbagi ke setiap lampu sehingga dayanya lebih kecil."
    },
    {
      id: "e5",
      prompt: "Sebuah lampu meja dan kipas mini dipasang paralel dengan saklar utama di jalur sumber. Apabila saklar utama dibuka, apa yang terjadi pada rangkaian?",
      options: [
        "Arus terbagi dua sama besar ke lampu dan kipas",
        "Arus total menjadi 0 A sehingga kedua alat berhenti bekerja",
        "Tegangan sumber otomatis berubah menjadi 0 V",
        "Hanya alat berhambatan lebih besar yang padam"
      ],
      correctIndex: 1,
      explanation: "Saklar utama yang terbuka memutus jalur aliran muatan dari sumber sehingga rangkaian menjadi terbuka, arus total menjadi 0 A, dan kedua beban padam."
    }
  ];

  var DEFAULT_DATA = {
    studentName: "",
    groupName: "",
    observations: [],
    reflections: { q1: "", q2: "", q3: "" },
    quizAnswers: {},
    lkpdPage: 0,
    quizPage: 0,
    manualDraft: {
      mode: "seri",
      switchClosed: "closed",
      vSource: "12",
      r1: "4",
      r2: "6",
      r3: "12"
    }
  };

  var state = cloneDefaults();
  var initialized = false;
  var listenersBound = false;
  var statusMessage = "";
  var statusIsError = false;

  /* ----------------------------------------------------------------------
     1. HELPER UMUM, SANITASI & SAFE STORAGE
     ---------------------------------------------------------------------- */
  function cloneDefaults() {
    return {
      studentName: "",
      groupName: "",
      observations: [],
      reflections: { q1: "", q2: "", q3: "" },
      quizAnswers: {},
      lkpdPage: 0,
      quizPage: 0,
      manualDraft: {
        mode: "seri",
        switchClosed: "closed",
        vSource: "12",
        r1: "4",
        r2: "6",
        r3: "12"
      }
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

  function trimText(val) {
    return (val == null ? "" : String(val)).replace(/^\s+|\s+$/g, "");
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

  function findClosest(el, selector) {
    if (window.LabUtils && typeof window.LabUtils.findClosest === "function") {
      return window.LabUtils.findClosest(el, selector);
    }
    var node = el;
    while (node && node.nodeType === 1) {
      var m = node.matches || node.msMatchesSelector || node.webkitMatchesSelector;
      if (m && m.call(node, selector)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function safeSave() {
    var payload = {
      studentName: state.studentName,
      groupName: state.groupName,
      observations: state.observations,
      reflections: state.reflections,
      quizAnswers: state.quizAnswers,
      lkpdPage: state.lkpdPage,
      quizPage: state.quizPage
    };
    if (window.LabUtils && typeof window.LabUtils.safeSave === "function") {
      window.LabUtils.safeSave(LKPD_STORAGE_KEY, payload);
      return;
    }
    try {
      window.localStorage.setItem(LKPD_STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {}
  }

  function safeLoad() {
    var saved = null;
    if (window.LabUtils && typeof window.LabUtils.safeLoad === "function") {
      saved = window.LabUtils.safeLoad(LKPD_STORAGE_KEY, null);
    } else {
      try {
        var raw = window.localStorage.getItem(LKPD_STORAGE_KEY);
        saved = raw ? JSON.parse(raw) : null;
      } catch (err) {
        saved = null;
      }
    }
    if (!saved || typeof saved !== "object") return;

    if (typeof saved.studentName === "string") state.studentName = saved.studentName;
    if (typeof saved.groupName === "string") state.groupName = saved.groupName;
    if (Array.isArray(saved.observations)) state.observations = saved.observations;
    if (saved.reflections && typeof saved.reflections === "object") {
      state.reflections = {
        q1: typeof saved.reflections.q1 === "string" ? saved.reflections.q1 : "",
        q2: typeof saved.reflections.q2 === "string" ? saved.reflections.q2 : "",
        q3: typeof saved.reflections.q3 === "string" ? saved.reflections.q3 : ""
      };
    }
    if (saved.quizAnswers && typeof saved.quizAnswers === "object") {
      state.quizAnswers = saved.quizAnswers;
    }
    if (typeof saved.lkpdPage === "number") state.lkpdPage = Math.max(0, Math.floor(saved.lkpdPage));
    if (typeof saved.quizPage === "number") state.quizPage = Math.max(0, Math.floor(saved.quizPage));
  }

  function absorbSimulationFallback() {
    if (!window.LabSimulation || typeof window.LabSimulation.getFallbackObservations !== "function") {
      return;
    }
    var pending = window.LabSimulation.getFallbackObservations();
    if (!Array.isArray(pending) || pending.length === 0) return;

    var existingIds = {};
    for (var i = 0; i < state.observations.length; i++) {
      if (state.observations[i] && state.observations[i].id) {
        existingIds[state.observations[i].id] = true;
      }
    }
    var added = false;
    for (var j = 0; j < pending.length; j++) {
      var rec = pending[j];
      if (!rec) continue;
      if (rec.id && existingIds[rec.id]) continue;
      state.observations.push(rec);
      added = true;
    }
    if (typeof window.LabSimulation.clearFallbackObservations === "function") {
      window.LabSimulation.clearFallbackObservations();
    }
    if (added) safeSave();
  }

  function getModeLabel(mode) {
    if (mode === "paralel") return "Paralel";
    if (mode === "campuran") return "Campuran";
    return "Seri";
  }

  function getCurrentDateText() {
    try {
      return new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric"
      });
    } catch (err) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function setStatus(msg, isError) {
    statusMessage = msg || "";
    statusIsError = Boolean(isError);
    var el = document.getElementById("lkpd-status");
    if (el) {
      el.textContent = statusMessage;
      el.className = "export-status" + (statusIsError ? " is-error" : "");
    }
  }

  function sanitizeFilenamePart(text) {
    var cleaned = trimText(text || "")
      .replace(/[\\/?%*:|"<>]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return cleaned ? cleaned.slice(0, 40) : "Rangkaian-Listrik";
  }

  /* ----------------------------------------------------------------------
     2. KALKULASI FISIKA (Untuk Input Data Manual) & STATISTIK PROGRES
     ---------------------------------------------------------------------- */
  function calculateManualRecord(mode, closed, v, r1, r2, r3) {
    var rParallel = 0;
    var rTotal = 0;
    var iTotal = 0;
    var v1 = 0, v2 = 0, v3 = 0;
    var i1 = 0, i2 = 0, i3 = 0;

    if (mode === "seri") {
      rTotal = r1 + r2 + r3;
      if (closed) {
        iTotal = v / rTotal;
        i1 = iTotal; i2 = iTotal; i3 = iTotal;
        v1 = iTotal * r1; v2 = iTotal * r2; v3 = iTotal * r3;
      }
    } else if (mode === "paralel") {
      rTotal = 1 / ((1 / r1) + (1 / r2) + (1 / r3));
      rParallel = rTotal;
      if (closed) {
        v1 = v; v2 = v; v3 = v;
        i1 = v / r1; i2 = v / r2; i3 = v / r3;
        iTotal = i1 + i2 + i3;
      }
    } else {
      rParallel = (r2 * r3) / (r2 + r3);
      rTotal = r1 + rParallel;
      if (closed) {
        iTotal = v / rTotal;
        i1 = iTotal;
        v1 = iTotal * r1;
        var vBlock = iTotal * rParallel;
        v2 = vBlock; v3 = vBlock;
        i2 = vBlock / r2; i3 = vBlock / r3;
      }
    }

    var pTotal = closed ? v * iTotal : 0;
    var overload = closed && iTotal > OVERLOAD_CURRENT_A;

    return {
      id: "obs_m_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000),
      mode: mode,
      modeLabel: getModeLabel(mode),
      switchClosed: closed,
      vSource: round2(v),
      r1: round2(r1),
      r2: round2(r2),
      r3: round2(r3),
      rTotal: round2(rTotal),
      iTotal: round2(iTotal),
      pTotal: round2(pTotal),
      v1: round2(v1), v2: round2(v2), v3: round2(v3),
      i1: round2(i1), i2: round2(i2), i3: round2(i3),
      p1: round2(v1 * i1), p2: round2(v2 * i2), p3: round2(v3 * i3),
      note: closed ? (overload ? "Manual (arus tinggi)" : "Manual") : "Manual (saklar terbuka)"
    };
  }

  function getQuizSummary() {
    var total = QUIZ_QUESTIONS.length;
    var answered = 0;
    var correct = 0;
    for (var i = 0; i < total; i++) {
      var q = QUIZ_QUESTIONS[i];
      var chosen = state.quizAnswers[q.id];
      if (typeof chosen === "number") {
        answered++;
        if (chosen === q.correctIndex) correct++;
      }
    }
    var score = Math.round((correct / total) * 100);
    return {
      total: total,
      answered: answered,
      correct: correct,
      score: score
    };
  }

  function getReflectionFilledCount() {
    var count = 0;
    for (var i = 0; i < REFLECTION_QUESTIONS.length; i++) {
      if (trimText(state.reflections[REFLECTION_QUESTIONS[i].id]).length > 0) count++;
    }
    return count;
  }

  function getTablePageCount() {
    return Math.max(1, Math.ceil(state.observations.length / ROWS_PER_PAGE));
  }

  /* Total sub-halaman LKPD: Hal 1 (Identitas+Manual) + N hal Tabel + 2 hal Refleksi/Ekspor */
  function getLkpdTotalPages() {
    return 1 + getTablePageCount() + 2;
  }

  /* ----------------------------------------------------------------------
     3. PEMBENTUKAN WADAH #screen-lkpd (Anti-Duplikat)
     ---------------------------------------------------------------------- */
  function ensureShellMarkup() {
    var screen = document.getElementById("screen-lkpd") || document.querySelector('[data-screen="lkpd"]');
    if (!screen) return null;

    var panelLkpd = document.getElementById("panel-lkpd");
    var panelEval = document.getElementById("panel-evaluasi");
    if (!panelLkpd || !panelEval) {
      screen.innerHTML = ''
        + '<div class="tab-bar" role="tablist" aria-label="Menu LKPD dan Evaluasi">'
        + '  <button type="button" class="tab-btn is-active" role="tab" id="tab-btn-lkpd" data-lkpd-tab="lkpd" aria-selected="true" aria-controls="panel-lkpd">LKPD &amp; Pengamatan</button>'
        + '  <button type="button" class="tab-btn" role="tab" id="tab-btn-evaluasi" data-lkpd-tab="evaluasi" aria-selected="false" aria-controls="panel-evaluasi">Evaluasi (5 Soal)</button>'
        + '</div>'
        + '<div id="panel-lkpd" class="tab-panel" role="tabpanel" aria-labelledby="tab-btn-lkpd"></div>'
        + '<div id="panel-evaluasi" class="tab-panel" role="tabpanel" aria-labelledby="tab-btn-evaluasi" hidden></div>';
    }
    return screen;
  }

  /* ----------------------------------------------------------------------
     4. RENDER PANEL LKPD (#panel-lkpd) — TERPAGINASI & BEBAS SCROLL
     ---------------------------------------------------------------------- */
  function buildLkpdIdentityManualPage() {
    var quiz = getQuizSummary();
    var refFilled = getReflectionFilledCount();
    var d = state.manualDraft;

    return ''
      + '<div class="lkpd-identity-grid">'
      + '  <div>'
      + '    <label for="lkpd-student-name">Nama Murid</label>'
      + '    <input type="text" id="lkpd-student-name" data-lkpd-field="studentName" maxlength="80" placeholder="Tulis nama lengkap kamu" value="' + esc(state.studentName) + '">'
      + '  </div>'
      + '  <div>'
      + '    <label for="lkpd-group-name">Kelompok / Tim</label>'
      + '    <input type="text" id="lkpd-group-name" data-lkpd-field="groupName" maxlength="60" placeholder="Contoh: Kelompok A" value="' + esc(state.groupName) + '">'
      + '  </div>'
      + '</div>'
      + '<div class="card" style="box-shadow:none;background:#f8fafc;margin-bottom:0.5em;padding:0.55em 0.75em;">'
      + '  <div class="panel-header" style="margin-bottom:0.35em;">'
      + '    <h3 style="margin:0;font-size:0.95em;">Tambah Data Pengamatan Manual (Opsional)</h3>'
      + '    <span class="badge">Otomatis dari rumus</span>'
      + '  </div>'
      + '  <div class="lkpd-manual-grid" style="margin-bottom:0;">'
      + '    <div>'
      + '      <label for="manual-mode">Mode</label>'
      + '      <select id="manual-mode" data-manual-field="mode">'
      + '        <option value="seri"' + (d.mode === "seri" ? " selected" : "") + '>Seri</option>'
      + '        <option value="paralel"' + (d.mode === "paralel" ? " selected" : "") + '>Paralel</option>'
      + '        <option value="campuran"' + (d.mode === "campuran" ? " selected" : "") + '>Campuran</option>'
      + '      </select>'
      + '    </div>'
      + '    <div>'
      + '      <label for="manual-switch">Saklar</label>'
      + '      <select id="manual-switch" data-manual-field="switchClosed">'
      + '        <option value="closed"' + (d.switchClosed === "closed" ? " selected" : "") + '>Tertutup</option>'
      + '        <option value="open"' + (d.switchClosed === "open" ? " selected" : "") + '>Terbuka</option>'
      + '      </select>'
      + '    </div>'
      + '    <div>'
      + '      <label for="manual-v">V (1-24 V)</label>'
      + '      <input type="number" id="manual-v" data-manual-field="vSource" min="1" max="24" step="1" value="' + esc(d.vSource) + '">'
      + '    </div>'
      + '    <div>'
      + '      <label for="manual-r1">R1 (&Omega;)</label>'
      + '      <input type="number" id="manual-r1" data-manual-field="r1" min="1" max="24" step="1" value="' + esc(d.r1) + '">'
      + '    </div>'
      + '    <div>'
      + '      <label for="manual-r2">R2 (&Omega;)</label>'
      + '      <input type="number" id="manual-r2" data-manual-field="r2" min="1" max="24" step="1" value="' + esc(d.r2) + '">'
      + '    </div>'
      + '    <div>'
      + '      <label for="manual-r3">R3 (&Omega;)</label>'
      + '      <input type="number" id="manual-r3" data-manual-field="r3" min="1" max="24" step="1" value="' + esc(d.r3) + '">'
      + '    </div>'
      + '    <div style="grid-column: span 2;">'
      + '      <button type="button" class="btn btn-accent" style="width:100%;" data-lkpd-action="add-manual">+ Tambah ke Tabel</button>'
      + '    </div>'
      + '  </div>'
      + '</div>'
      + '<div class="panel-header" style="margin-bottom:0;margin-top:auto;">'
      + '  <div class="btn-row">'
      + '    <span class="badge">Data Pengamatan: ' + state.observations.length + ' baris</span>'
      + '    <span class="badge ' + (refFilled === REFLECTION_QUESTIONS.length ? "is-success" : "is-warning") + '">Refleksi: ' + refFilled + '/' + REFLECTION_QUESTIONS.length + '</span>'
      + '    <span class="badge ' + (quiz.answered === quiz.total ? "is-success" : "") + '">Evaluasi: ' + quiz.answered + '/' + quiz.total + ' (Skor ' + quiz.score + ')</span>'
      + '  </div>'
      + '  <button type="button" class="btn btn-secondary" data-go-step="simulasi">Ke Simulasi</button>'
      + '</div>'
      + '<p id="lkpd-status" class="export-status' + (statusIsError ? " is-error" : "") + '" role="status" aria-live="polite">' + esc(statusMessage) + '</p>';
  }

  function buildLkpdTablePage(tableSliceIdx) {
    var tablePages = getTablePageCount();
    var start = tableSliceIdx * ROWS_PER_PAGE;
    var rows = state.observations.slice(start, start + ROWS_PER_PAGE);

    var tbodyHtml = "";
    if (rows.length === 0) {
      tbodyHtml = '<tr><td colspan="7" style="text-align:center;padding:1.6em 0.8em;color:#475569;">'
        + 'Belum ada data pengamatan. Buka <strong>Simulasi</strong> lalu tekan <strong>Catat ke LKPD</strong>, atau tambah manual di halaman 1.'
        + '</td></tr>';
    } else {
      var htmlParts = [];
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var globalIdx = start + i;
        var swBadge = r.switchClosed ? "Tertutup" : "Terbuka";
        var swColor = r.switchClosed ? "#15803d" : "#b91c1c";
        htmlParts.push(
          '<tr>'
          + '<td class="num"><strong>' + (globalIdx + 1) + '</strong></td>'
          + '<td><strong>' + esc(r.modeLabel || getModeLabel(r.mode)) + '</strong><br><span style="font-size:0.8em;font-weight:700;color:' + swColor + ';">' + swBadge + '</span></td>'
          + '<td class="num">' + fmt(r.vSource, 1) + '</td>'
          + '<td>' + fmt(r.r1, 0) + ' / ' + fmt(r.r2, 0) + ' / ' + fmt(r.r3, 0) + '</td>'
          + '<td class="num">' + fmt(r.rTotal, 2) + '</td>'
          + '<td class="num"><strong>' + fmt(r.iTotal, 2) + ' A</strong><br><span style="font-size:0.8em;color:#475569;">' + fmt(r.pTotal, 2) + ' W</span></td>'
          + '<td style="text-align:center;"><button type="button" class="btn-row-del" data-lkpd-action="delete-row" data-row-index="' + globalIdx + '" aria-label="Hapus baris ' + (globalIdx + 1) + '">Hapus</button></td>'
          + '</tr>'
        );
      }
      tbodyHtml = htmlParts.join("");
    }

    return ''
      + '<div class="panel-header" style="margin-bottom:0.4em;">'
      + '  <div style="display:flex;align-items:center;">'
      + '    <h2 style="margin:0;font-size:1.05em;">Tabel Data Pengamatan</h2>'
      + '    <span class="badge" style="margin-left:0.5em;">Bagian ' + (tableSliceIdx + 1) + ' dari ' + tablePages + ' (' + state.observations.length + ' total)</span>'
      + '  </div>'
      + '  <div class="btn-row">'
      + '    <button type="button" class="btn btn-secondary" data-go-step="simulasi">+ Ambil dari Simulasi</button>'
      + '    <button type="button" class="btn btn-outline-danger" data-lkpd-action="clear-rows"' + (state.observations.length === 0 ? " disabled" : "") + '>Hapus Semua</button>'
      + '  </div>'
      + '</div>'
      + '<div class="lkpd-table-wrap">'
      + '  <table class="lkpd-table">'
      + '    <colgroup>'
      + '      <col style="width:6%;">'
      + '      <col style="width:18%;">'
      + '      <col style="width:9%;">'
      + '      <col style="width:18%;">'
      + '      <col style="width:12%;">'
      + '      <col style="width:21%;">'
      + '      <col style="width:16%;">'
      + '    </colgroup>'
      + '    <thead>'
      + '      <tr>'
      + '        <th style="text-align:right;">No</th>'
      + '        <th>Mode</th>'
      + '        <th style="text-align:right;">V</th>'
      + '        <th>R1/R2/R3 (&Omega;)</th>'
      + '        <th style="text-align:right;">Rt (&Omega;)</th>'
      + '        <th style="text-align:right;">I &amp; P</th>'
      + '        <th style="text-align:center;">Aksi</th>'
      + '      </tr>'
      + '    </thead>'
      + '    <tbody>' + tbodyHtml + '</tbody>'
      + '  </table>'
      + '</div>'
      + '<p style="font-size:0.78em;color:#475569;margin:0.35em 0 0 0;">Menampilkan maks. ' + ROWS_PER_PAGE + ' baris per halaman agar bebas scroll. Rincian lengkap V, I, dan P tiap resistor ikut tercetak pada file <strong>.doc</strong>.</p>';
  }

  function buildLkpdReflectionPage1() {
    var q1 = REFLECTION_QUESTIONS[0];
    var q2 = REFLECTION_QUESTIONS[1];
    return ''
      + '<div class="panel-header" style="margin-bottom:0.38em;">'
      + '  <h2 style="margin:0;font-size:1.05em;">Analisis &amp; Refleksi (1 dari 2)</h2>'
      + '  <span class="badge">Tersimpan otomatis</span>'
      + '</div>'
      + '<div class="reflection-grid">'
      + '  <div class="reflection-card">'
      + '    <label for="ref-' + q1.id + '">' + esc(q1.label) + '</label>'
      + '    <textarea id="ref-' + q1.id + '" data-ref-id="' + q1.id + '" rows="3" maxlength="800" placeholder="Tuliskan hasil perbandingan dari tabel pengamatanmu...">' + esc(state.reflections[q1.id]) + '</textarea>'
      + '  </div>'
      + '  <div class="reflection-card">'
      + '    <label for="ref-' + q2.id + '">' + esc(q2.label) + '</label>'
      + '    <textarea id="ref-' + q2.id + '" data-ref-id="' + q2.id + '" rows="3" maxlength="800" placeholder="Jelaskan apa yang kamu amati pada amperemeter dan nyala lampu...">' + esc(state.reflections[q2.id]) + '</textarea>'
      + '  </div>'
      + '</div>';
  }

  function buildLkpdReflectionExportPage() {
    var q3 = REFLECTION_QUESTIONS[2];
    var quiz = getQuizSummary();
    return ''
      + '<div class="panel-header" style="margin-bottom:0.38em;">'
      + '  <h2 style="margin:0;font-size:1.05em;">Analisis &amp; Ekspor Laporan (2 dari 2)</h2>'
      + '  <span class="badge is-success">Siap Unduh .doc</span>'
      + '</div>'
      + '<div class="reflection-card" style="flex:1 1 auto;margin-bottom:0.45em;">'
      + '  <label for="ref-' + q3.id + '">' + esc(q3.label) + '</label>'
      + '  <textarea id="ref-' + q3.id + '" data-ref-id="' + q3.id + '" rows="3" maxlength="800" placeholder="Tuliskan alasan dan kesimpulan berdasarkan bukti dari eksperimen...">' + esc(state.reflections[q3.id]) + '</textarea>'
      + '</div>'
      + '<div class="export-bar">'
      + '  <div style="margin-right:0.6em;">'
      + '    <strong style="font-size:0.88em;color:#0f172a;">Unduh Lembar Kerja (.doc)</strong><br>'
      + '    <span style="font-size:0.78em;color:#475569;">' + state.observations.length + ' data &bull; Refleksi ' + getReflectionFilledCount() + '/3 &bull; Evaluasi ' + quiz.score + '/100</span>'
      + '  </div>'
      + '  <div class="export-btn-group">'
      + '    <button type="button" class="btn btn-primary" data-lkpd-action="export-doc">Unduh LKPD (.doc)</button>'
      + '    <button type="button" class="btn btn-secondary" data-lkpd-action="preview-doc">Pratinjau</button>'
      + '    <button type="button" class="btn btn-accent" data-lkpd-action="export-csv">Data (.csv)</button>'
      + '    <button type="button" class="btn btn-ghost" data-lkpd-action="copy-summary">Salin</button>'
      + '  </div>'
      + '</div>'
      + '<p id="lkpd-status" class="export-status' + (statusIsError ? " is-error" : "") + '" role="status" aria-live="polite">' + esc(statusMessage) + '</p>';
  }

  function renderLkpdPanel() {
    var panel = document.getElementById("panel-lkpd");
    if (!panel) return;

    var tablePages = getTablePageCount();
    var totalPages = 1 + tablePages + 2;
    state.lkpdPage = clamp(state.lkpdPage, 0, totalPages - 1);

    var bodyHtml = "";
    if (state.lkpdPage === 0) {
      bodyHtml = buildLkpdIdentityManualPage();
    } else if (state.lkpdPage >= 1 && state.lkpdPage <= tablePages) {
      bodyHtml = buildLkpdTablePage(state.lkpdPage - 1);
    } else if (state.lkpdPage === tablePages + 1) {
      bodyHtml = buildLkpdReflectionPage1();
    } else {
      bodyHtml = buildLkpdReflectionExportPage();
    }

    var isFirst = state.lkpdPage === 0;
    var isLast = state.lkpdPage === totalPages - 1;

    panel.innerHTML = ''
      + '<div class="subpage-shell">'
      + '  <div class="subpage-body" style="display:flex;flex-direction:column;">' + bodyHtml + '</div>'
      + '  <div class="subpage-nav">'
      + '    <button type="button" class="btn btn-secondary" data-lkpd-page-nav="-1"' + (isFirst ? " disabled" : "") + '>&larr; Halaman Sebelumnya</button>'
      + '    <span class="page-indicator">Halaman ' + (state.lkpdPage + 1) + ' dari ' + totalPages + '</span>'
      + '    <button type="button" class="btn btn-primary" data-lkpd-page-nav="1"' + (isLast ? " disabled" : "") + '>Halaman Selanjutnya &rarr;</button>'
      + '  </div>'
      + '</div>';
  }

  /* ----------------------------------------------------------------------
     5. RENDER PANEL EVALUASI (#panel-evaluasi) — 1 SOAL/HALAMAN + SKOR
     ---------------------------------------------------------------------- */
  function renderEvaluasiPanel() {
    var panel = document.getElementById("panel-evaluasi");
    if (!panel) return;

    var totalQ = QUIZ_QUESTIONS.length;
    var totalPages = totalQ + 1; /* 0..4 soal, 5 ringkasan skor */
    state.quizPage = clamp(state.quizPage, 0, totalPages - 1);

    var summary = getQuizSummary();
    var pills = [];
    for (var i = 0; i < totalQ; i++) {
      var qItem = QUIZ_QUESTIONS[i];
      var chosen = state.quizAnswers[qItem.id];
      var cls = "quiz-num-pill";
      if (state.quizPage === i) cls += " is-active";
      else if (typeof chosen === "number") {
        cls += (chosen === qItem.correctIndex ? " is-correct" : " is-wrong");
      }
      pills.push('<button type="button" class="' + cls + '" data-quiz-jump="' + i + '" aria-label="Soal ' + (i + 1) + '">' + (i + 1) + '</button>');
    }
    pills.push('<button type="button" class="quiz-num-pill' + (state.quizPage === totalQ ? " is-active" : "") + '" data-quiz-jump="' + totalQ + '">Skor</button>');

    var bodyHtml = "";
    if (state.quizPage < totalQ) {
      var q = QUIZ_QUESTIONS[state.quizPage];
      var selected = state.quizAnswers[q.id];
      var answered = typeof selected === "number";
      var letters = ["A", "B", "C", "D"];
      var optHtml = [];

      for (var o = 0; o < q.options.length; o++) {
        var oCls = "quiz-option-btn";
        if (answered) {
          if (o === q.correctIndex) oCls += " is-correct";
          else if (o === selected) oCls += " is-wrong";
        }
        optHtml.push(
          '<button type="button" class="' + oCls + '" data-quiz-answer="' + o + '" data-quiz-id="' + q.id + '"'
          + (answered ? ' aria-disabled="true"' : '') + '>'
          + '<strong style="margin-right:0.45em;">' + letters[o] + '.</strong> ' + esc(q.options[o])
          + '</button>'
        );
      }

      var fbHtml = "";
      if (answered) {
        var isRight = selected === q.correctIndex;
        fbHtml = '<div class="quiz-feedback-box ' + (isRight ? "is-correct" : "is-wrong") + '" role="status">'
          + (isRight ? "Tepat sekali! " : "Belum tepat. Jawaban benar: " + letters[q.correctIndex] + ". ")
          + esc(q.explanation)
          + '</div>';
      } else {
        fbHtml = '<div class="quiz-feedback-box" role="status">Pilih salah satu jawaban di atas untuk melihat umpan balik dan pembahasan langsung.</div>';
      }

      bodyHtml = ''
        + '<div class="quiz-card">'
        + '  <div>'
        + '    <span class="badge" style="margin-bottom:0.45em;">Soal ' + (state.quizPage + 1) + ' dari ' + totalQ + '</span>'
        + '    <div class="quiz-question-text">' + esc(q.prompt) + '</div>'
        + '  </div>'
        + '  <div class="quiz-options">' + optHtml.join("") + '</div>'
        + fbHtml
        + '</div>';
    } else {
      var levelMsg = summary.answered < totalQ
        ? "Kamu telah menjawab " + summary.answered + " dari " + totalQ + " soal. Lengkapi soal yang tersisa untuk hasil maksimal."
        : (summary.score >= 80
            ? "Luar biasa! Pemahamanmu tentang rangkaian seri, paralel, dan campuran sangat kuat."
            : (summary.score >= 60
                ? "Bagus! Coba tinjau kembali pembahasan pada soal yang masih keliru."
                : "Tetap semangat! Ulangi percobaan di simulasi dan coba evaluasi kembali."));
      bodyHtml = ''
        + '<div class="quiz-summary-card">'
        + '  <span class="badge ' + (summary.score >= 80 ? "is-success" : "is-warning") + '">Ringkasan Evaluasi</span>'
        + '  <div class="quiz-score-big">' + summary.score + '</div>'
        + '  <p style="font-size:1em;margin-bottom:0.35em;"><strong>' + summary.correct + ' benar</strong> dari ' + totalQ + ' soal (dijawab: ' + summary.answered + ').</p>'
        + '  <p style="max-width:34em;margin-bottom:0.9em;">' + esc(levelMsg) + '</p>'
        + '  <div class="btn-row">'
        + '    <button type="button" class="btn btn-primary btn-lg" data-lkpd-action="export-doc">Unduh LKPD (.doc)</button>'
        + '    <button type="button" class="btn btn-secondary" data-quiz-action="retry">Ulangi Evaluasi</button>'
        + '    <button type="button" class="btn btn-accent" data-go-step="kreator">Identitas Kreator &rarr;</button>'
        + '  </div>'
        + '</div>';
    }

    panel.innerHTML = ''
      + '<div class="subpage-shell">'
      + '  <div class="quiz-header-bar">'
      + '    <div class="quiz-num-list" role="navigation" aria-label="Nomor Soal Evaluasi">' + pills.join("") + '</div>'
      + '    <span class="badge">Skor: ' + summary.score + '/100</span>'
      + '  </div>'
      + '  <div class="subpage-body" style="display:flex;flex-direction:column;">' + bodyHtml + '</div>'
      + '  <div class="subpage-nav">'
      + '    <button type="button" class="btn btn-secondary" data-quiz-nav="-1"' + (state.quizPage === 0 ? " disabled" : "") + '>&larr; Halaman Sebelumnya</button>'
      + '    <span class="page-indicator">Halaman ' + (state.quizPage + 1) + ' dari ' + totalPages + '</span>'
      + '    <button type="button" class="btn btn-primary" data-quiz-nav="1"' + (state.quizPage === totalPages - 1 ? " disabled" : "") + '>Halaman Selanjutnya &rarr;</button>'
      + '  </div>'
      + '</div>';
  }

  /* ----------------------------------------------------------------------
     6. EKSPOR LKPD KE MICROSOFT WORD (.doc) OFFLINE (BUKAN .txt!)
     ---------------------------------------------------------------------- */
  function formatMultiline(val) {
    return esc(trimText(val) || "-").replace(/\r?\n/g, "<br>");
  }

  function downloadLkpdAsDoc() {
    var labTitle = (window.LAB_CONFIG && window.LAB_CONFIG.title)
      ? "LKPD " + window.LAB_CONFIG.title
      : "Lembar Kerja Peserta Didik (LKPD) - Rangkaian Listrik";
    var studentName = trimText(state.studentName) || "-";
    var groupName = trimText(state.groupName) || "-";
    var dateText = getCurrentDateText();
    var fileBase = sanitizeFilenamePart(state.groupName || state.studentName);
    var safeName = "LKPD-Rangkaian-Listrik-" + fileBase + ".doc";
    var quiz = getQuizSummary();

    var obsHeaders = [
      "No", "Mode", "Saklar", "V (V)", "R1 (\u03A9)", "R2 (\u03A9)",
      "R3 (\u03A9)", "Rt (\u03A9)", "I Total (A)", "P Total (W)", "Catatan"
    ];
    var headerCells = [];
    for (var h = 0; h < obsHeaders.length; h++) {
      headerCells.push("<th>" + esc(obsHeaders[h]) + "</th>");
    }

    var bodyRows = "";
    if (state.observations.length > 0) {
      var rowsOut = [];
      for (var i = 0; i < state.observations.length; i++) {
        var r = state.observations[i];
        rowsOut.push(
          "<tr>"
          + '<td style="text-align:center;">' + (i + 1) + "</td>"
          + "<td>" + esc(r.modeLabel || getModeLabel(r.mode)) + "</td>"
          + "<td>" + esc(r.switchClosed ? "Tertutup" : "Terbuka") + "</td>"
          + '<td style="text-align:right;">' + esc(fmt(r.vSource, 1)) + "</td>"
          + '<td style="text-align:right;">' + esc(fmt(r.r1, 0)) + "</td>"
          + '<td style="text-align:right;">' + esc(fmt(r.r2, 0)) + "</td>"
          + '<td style="text-align:right;">' + esc(fmt(r.r3, 0)) + "</td>"
          + '<td style="text-align:right;">' + esc(fmt(r.rTotal, 2)) + "</td>"
          + '<td style="text-align:right;">' + esc(fmt(r.iTotal, 2)) + "</td>"
          + '<td style="text-align:right;">' + esc(fmt(r.pTotal, 2)) + "</td>"
          + "<td>" + esc(r.note || "-") + "</td>"
          + "</tr>"
        );
      }
      bodyRows = rowsOut.join("");
    } else {
      bodyRows = '<tr><td colspan="' + obsHeaders.length + '" style="text-align:center;color:#64748b;">Belum ada data pengamatan yang dicatat.</td></tr>';
    }

    var reflectionParts = [];
    for (var q = 0; q < REFLECTION_QUESTIONS.length; q++) {
      var rq = REFLECTION_QUESTIONS[q];
      reflectionParts.push(
        '<div class="qa-box">'
        + '<p class="question"><strong>' + esc(rq.label) + "</strong></p>"
        + '<p class="answer">' + formatMultiline(state.reflections[rq.id]) + "</p>"
        + "</div>"
      );
    }

    var letters = ["A", "B", "C", "D"];
    var quizRows = [];
    for (var e = 0; e < QUIZ_QUESTIONS.length; e++) {
      var eq = QUIZ_QUESTIONS[e];
      var chosen = state.quizAnswers[eq.id];
      var chosenText = typeof chosen === "number" ? (letters[chosen] + ". " + eq.options[chosen]) : "(Belum dijawab)";
      var keyText = letters[eq.correctIndex] + ". " + eq.options[eq.correctIndex];
      var statusText = typeof chosen !== "number" ? "Kosong" : (chosen === eq.correctIndex ? "Benar" : "Kurang tepat");
      quizRows.push(
        "<tr>"
        + '<td style="text-align:center;">' + (e + 1) + "</td>"
        + "<td>" + esc(eq.prompt) + "</td>"
        + "<td>" + esc(chosenText) + "</td>"
        + "<td>" + esc(keyText) + "</td>"
        + "<td>" + esc(statusText) + "</td>"
        + "</tr>"
      );
    }

    var docHtml = '<!DOCTYPE html>'
      + '<html xmlns:o="urn:schemas-microsoft-com:office:office"'
      + ' xmlns:w="urn:schemas-microsoft-com:office:word"'
      + ' xmlns="http://www.w3.org/TR/REC-html40">'
      + "<head>"
      + '<meta charset="utf-8">'
      + "<title>" + esc(labTitle) + "</title>"
      + "<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->"
      + "<style>"
      + "@page WordSection1 { size: 21cm 29.7cm; margin: 1.8cm; }"
      + "div.WordSection1 { page: WordSection1; }"
      + "body { font-family: Calibri, Arial, sans-serif; font-size: 10.5pt; color: #0f172a; line-height: 1.4; }"
      + "h1 { font-size: 15.5pt; color: #0369a1; margin: 0 0 6pt 0; border-bottom: 2px solid #0369a1; padding-bottom: 4pt; }"
      + "h2 { font-size: 12pt; color: #0f172a; margin: 13pt 0 5pt 0; }"
      + ".meta-table, .data-table { width: 100%; border-collapse: collapse; margin-bottom: 10pt; }"
      + ".meta-table td { padding: 2.5pt 5pt; border: none; vertical-align: top; font-size: 10.5pt; }"
      + ".data-table th, .data-table td { border: 1px solid #334155; padding: 4pt 5pt; font-size: 9pt; text-align: left; vertical-align: top; }"
      + ".data-table th { background-color: #e0f2fe; font-weight: bold; }"
      + ".qa-box { border: 1px solid #cbd5e1; padding: 6pt 8pt; margin-bottom: 7pt; background-color: #f8fafc; }"
      + ".question { margin: 0 0 3pt 0; font-size: 10pt; }"
      + ".answer { margin: 0; font-size: 10pt; }"
      + ".score-box { border: 1px solid #0369a1; background-color: #e0f2fe; padding: 6pt 8pt; margin-bottom: 8pt; font-size: 10.5pt; }"
      + "</style></head><body><div class=\"WordSection1\">"
      + "<h1>" + esc(labTitle) + "</h1>"
      + '<table class="meta-table">'
      + '<tr><td style="width:130pt;"><strong>Nama Murid</strong></td><td>: ' + esc(studentName) + "</td></tr>"
      + "<tr><td><strong>Kelompok / Tim</strong></td><td>: " + esc(groupName) + "</td></tr>"
      + "<tr><td><strong>Tanggal</strong></td><td>: " + esc(dateText) + "</td></tr>"
      + "</table>"
      + "<h2>A. Tabel Data Pengamatan</h2>"
      + '<table class="data-table"><thead><tr>' + headerCells.join("") + "</tr></thead><tbody>" + bodyRows + "</tbody></table>"
      + "<h2>B. Pertanyaan Analisis &amp; Refleksi</h2>"
      + reflectionParts.join("")
      + "<h2>C. Ringkasan Evaluasi</h2>"
      + '<div class="score-box">Skor diperoleh: <strong>' + esc(quiz.score) + " / 100</strong> ("
      + esc(quiz.correct) + " benar dari " + esc(quiz.total) + " soal; terjawab: " + esc(quiz.answered) + ").</div>"
      + '<table class="data-table"><thead><tr><th>No</th><th>Pertanyaan</th><th>Jawabanmu</th><th>Kunci</th><th>Status</th></tr></thead><tbody>'
      + quizRows.join("")
      + "</tbody></table>"
      + "</div></body></html>";

    try {
      var blob = new Blob(["\uFEFF", docHtml], { type: "application/msword;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = safeName;
      document.body.appendChild(link);
      link.click();
      if (link.parentNode) link.parentNode.removeChild(link);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
      setStatus("Berhasil mengunduh " + safeName + ".", false);
      showToast("File " + safeName + " berhasil diunduh!", "success");
      playSfx("complete");
    } catch (err) {
      setStatus("Unduhan otomatis diblokir oleh peramban/iframe. Pastikan izin unduhan aktif.", true);
      showToast("Unduhan otomatis diblokir peramban.", "danger");
    }
  }

  /* ----------------------------------------------------------------------
     7. EKSPOR CSV (Aman Formula Injection), SALIN RINGKASAN & PRATINJAU
     ---------------------------------------------------------------------- */
  function csvCell(val) {
    var str = val == null ? "" : String(val);
    /* Proteksi spreadsheet formula injection */
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    return '"' + str.replace(/"/g, '""') + '"';
  }

  function exportCsv() {
    if (state.observations.length === 0) {
      setStatus("Belum ada data pengamatan untuk diekspor ke CSV.", true);
      showToast("Catat minimal 1 data pengamatan terlebih dahulu.", "");
      return;
    }
    var lines = [];
    lines.push([
      "No", "Mode", "Saklar", "V_Sumber_V", "R1_Ohm", "R2_Ohm", "R3_Ohm",
      "R_Total_Ohm", "I_Total_A", "P_Total_W", "Catatan"
    ].map(csvCell).join(","));

    for (var i = 0; i < state.observations.length; i++) {
      var r = state.observations[i];
      lines.push([
        i + 1,
        r.modeLabel || getModeLabel(r.mode),
        r.switchClosed ? "Tertutup" : "Terbuka",
        r.vSource, r.r1, r.r2, r.r3, r.rTotal, r.iTotal, r.pTotal,
        r.note || "-"
      ].map(csvCell).join(","));
    }

    var safeName = "Data-Rangkaian-" + sanitizeFilenamePart(state.groupName || state.studentName) + ".csv";
    try {
      var blob = new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = safeName;
      document.body.appendChild(link);
      link.click();
      if (link.parentNode) link.parentNode.removeChild(link);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
      setStatus("Berhasil mengunduh " + safeName + ".", false);
      showToast("File CSV berhasil diunduh!", "success");
    } catch (err) {
      setStatus("Gagal mengunduh CSV pada peramban/iframe ini.", true);
    }
  }

  function buildPlainSummaryText() {
    var quiz = getQuizSummary();
    var lines = [
      "LKPD Rangkaian Listrik (Seri, Paralel, Campuran)",
      "Nama Murid: " + (trimText(state.studentName) || "-"),
      "Kelompok: " + (trimText(state.groupName) || "-"),
      "Tanggal: " + getCurrentDateText(),
      "Jumlah Data Pengamatan: " + state.observations.length + " baris"
    ];
    for (var i = 0; i < state.observations.length; i++) {
      var r = state.observations[i];
      lines.push(
        (i + 1) + ". " + (r.modeLabel || getModeLabel(r.mode))
        + " (" + (r.switchClosed ? "Tertutup" : "Terbuka") + ") | V=" + fmt(r.vSource, 1)
        + " V | R=" + fmt(r.r1, 0) + "/" + fmt(r.r2, 0) + "/" + fmt(r.r3, 0)
        + " Ohm | Rt=" + fmt(r.rTotal, 2) + " Ohm | I=" + fmt(r.iTotal, 2) + " A | P=" + fmt(r.pTotal, 2) + " W"
      );
    }
    lines.push("Refleksi:");
    for (var q = 0; q < REFLECTION_QUESTIONS.length; q++) {
      var rq = REFLECTION_QUESTIONS[q];
      lines.push(rq.label + " -> " + (trimText(state.reflections[rq.id]) || "-"));
    }
    lines.push("Skor Evaluasi: " + quiz.score + "/100 (" + quiz.correct + " benar dari " + quiz.total + " soal).");
    return lines.join("\n");
  }

  function copySummaryToClipboard() {
    var text = buildPlainSummaryText();

    function fallbackCopy() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "readonly");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) {
          setStatus("Ringkasan LKPD berhasil disalin ke papan klip.", false);
          showToast("Ringkasan berhasil disalin!", "success");
        } else {
          setStatus("Salin otomatis tidak didukung. Gunakan tombol Unduh LKPD (.doc).", true);
        }
      } catch (err) {
        setStatus("Salin otomatis tidak didukung. Gunakan tombol Unduh LKPD (.doc).", true);
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(function () {
        setStatus("Ringkasan LKPD berhasil disalin ke papan klip.", false);
        showToast("Ringkasan berhasil disalin!", "success");
      }, fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  function openPreviewModal() {
    if (!window.LabUtils || typeof window.LabUtils.showConfirmModal !== "function") {
      downloadLkpdAsDoc();
      return;
    }

    var quiz = getQuizSummary();
    var sampleRows = state.observations.slice(0, 4);
    var tableHtml = "";
    if (sampleRows.length === 0) {
      tableHtml = '<p style="color:#475569;">Belum ada data pengamatan tercatat.</p>';
    } else {
      var trs = [];
      for (var i = 0; i < sampleRows.length; i++) {
        var r = sampleRows[i];
        trs.push(
          "<tr><td>" + (i + 1) + "</td><td>" + esc(r.modeLabel || getModeLabel(r.mode)) + "</td>"
          + "<td>" + fmt(r.vSource, 1) + " V</td><td>" + fmt(r.rTotal, 2) + " &Omega;</td>"
          + "<td>" + fmt(r.iTotal, 2) + " A</td><td>" + fmt(r.pTotal, 2) + " W</td></tr>"
        );
      }
      tableHtml = '<table class="variable-table" style="font-size:0.84em;">'
        + "<thead><tr><th>No</th><th>Mode</th><th>V</th><th>Rt</th><th>I</th><th>P</th></tr></thead>"
        + "<tbody>" + trs.join("") + "</tbody></table>"
        + (state.observations.length > 4
          ? '<p style="font-size:0.8em;color:#475569;margin-top:0.3em;">Menampilkan 4 dari ' + state.observations.length + " baris. Seluruh baris ikut masuk ke file .doc.</p>"
          : "");
    }

    var refList = [];
    for (var q = 0; q < REFLECTION_QUESTIONS.length; q++) {
      var rq = REFLECTION_QUESTIONS[q];
      var snippet = trimText(state.reflections[rq.id]) || "-";
      if (snippet.length > 160) snippet = snippet.slice(0, 157) + "...";
      refList.push('<p style="margin-bottom:0.38em;font-size:0.84em;"><strong>Refleksi ' + (q + 1) + ':</strong> ' + esc(snippet) + "</p>");
    }

    var html = ''
      + '<div id="lkpd-preview-root">'
      + '  <div class="btn-row" style="margin-bottom:0.45em;">'
      + '    <button type="button" class="btn btn-primary" data-preview-tab="0">1. Identitas &amp; Data</button>'
      + '    <button type="button" class="btn btn-secondary" data-preview-tab="1">2. Refleksi &amp; Skor</button>'
      + '  </div>'
      + '  <div data-preview-page="0">'
      + '    <p style="font-size:0.88em;margin-bottom:0.4em;"><strong>Nama:</strong> ' + esc(trimText(state.studentName) || "-") + ' &nbsp;|&nbsp; <strong>Kelompok:</strong> ' + esc(trimText(state.groupName) || "-") + ' &nbsp;|&nbsp; <strong>Tanggal:</strong> ' + esc(getCurrentDateText()) + '</p>'
      + tableHtml
      + '  </div>'
      + '  <div data-preview-page="1" hidden>'
      + refList.join("")
      + '    <div class="formula-box" style="font-size:0.9em;margin-top:0.4em;">Skor Evaluasi: <strong>' + quiz.score + ' / 100</strong> (' + quiz.correct + ' benar dari ' + quiz.total + ' soal)</div>'
      + '  </div>'
      + '</div>';

    window.LabUtils.showConfirmModal({
      title: "Pratinjau Dokumen LKPD (.doc)",
      htmlContent: html,
      wide: true,
      confirmLabel: "Unduh LKPD (.doc)",
      cancelLabel: "Tutup",
      confirmClass: "btn-primary",
      onConfirm: downloadLkpdAsDoc
    });

    /* Hubungkan tombol ganti halaman pratinjau di dalam modal (tanpa scroll) */
    var root = document.getElementById("lkpd-preview-root");
    if (root) {
      var tabs = root.querySelectorAll("[data-preview-tab]");
      var pages = root.querySelectorAll("[data-preview-page]");
      for (var t = 0; t < tabs.length; t++) {
        (function (btn) {
          btn.addEventListener("click", function () {
            var idx = Number(btn.getAttribute("data-preview-tab")) || 0;
            for (var p = 0; p < pages.length; p++) {
              pages[p].hidden = (p !== idx);
            }
            for (var b = 0; b < tabs.length; b++) {
              tabs[b].className = "btn " + (b === idx ? "btn-primary" : "btn-secondary");
            }
          });
        })(tabs[t]);
      }
    }
  }

  /* ----------------------------------------------------------------------
     8. AKSI MUTASI DATA (Tambah, Hapus Baris, Hapus Semua, Kuis)
     ---------------------------------------------------------------------- */
  function addObservation(rec) {
    if (!rec || typeof rec !== "object") return;
    state.observations.push(rec);
    safeSave();
    var screen = document.getElementById("screen-lkpd") || document.querySelector('[data-screen="lkpd"]');
    if (screen && !screen.hidden) {
      renderLkpdPanel();
    }
  }

  function handleAddManual() {
    var d = state.manualDraft;
    var mode = (d.mode === "paralel" || d.mode === "campuran") ? d.mode : "seri";
    var closed = d.switchClosed !== "open";
    var v = Number(d.vSource);
    var r1 = Number(d.r1);
    var r2 = Number(d.r2);
    var r3 = Number(d.r3);

    if (!isFinite(v) || !isFinite(r1) || !isFinite(r2) || !isFinite(r3)
        || v < 1 || v > 24 || r1 < 1 || r1 > 24 || r2 < 1 || r2 > 24 || r3 < 1 || r3 > 24) {
      setStatus("Masukkan angka valid pada rentang 1 sampai 24 untuk V, R1, R2, dan R3.", true);
      playSfx("wrong");
      return;
    }

    var rec = calculateManualRecord(mode, closed, v, r1, r2, r3);
    state.observations.push(rec);
    safeSave();
    playSfx("correct");
    setStatus("Data " + rec.modeLabel + " (" + fmt(rec.iTotal, 2) + " A) ditambahkan ke tabel.", false);
    showToast("Data manual ditambahkan ke halaman tabel.", "success");
    renderLkpdPanel();
  }

  function confirmDeleteRow(idx) {
    if (idx < 0 || idx >= state.observations.length) return;
    var target = state.observations[idx];
    var doDelete = function () {
      state.observations.splice(idx, 1);
      var maxPage = getLkpdTotalPages() - 1;
      if (state.lkpdPage > maxPage) state.lkpdPage = maxPage;
      safeSave();
      playSfx("click");
      renderLkpdPanel();
      showToast("Baris data #" + (idx + 1) + " dihapus.", "");
    };

    if (window.LabUtils && typeof window.LabUtils.showConfirmModal === "function") {
      window.LabUtils.showConfirmModal({
        title: "Hapus Baris #" + (idx + 1) + "?",
        message: "Data " + (target.modeLabel || getModeLabel(target.mode)) + " (" + fmt(target.iTotal, 2) + " A) akan dihapus dari tabel pengamatan.",
        confirmLabel: "Ya, Hapus",
        cancelLabel: "Batal",
        confirmClass: "btn-danger",
        onConfirm: doDelete
      });
    } else {
      doDelete();
    }
  }

  function confirmClearAllRows() {
    if (state.observations.length === 0) return;
    var doClear = function () {
      state.observations = [];
      state.lkpdPage = 1;
      safeSave();
      playSfx("click");
      renderLkpdPanel();
      showToast("Seluruh data pengamatan telah dikosongkan.", "");
    };

    if (window.LabUtils && typeof window.LabUtils.showConfirmModal === "function") {
      window.LabUtils.showConfirmModal({
        title: "Hapus Semua Data Pengamatan?",
        message: "Seluruh " + state.observations.length + " baris data pada tabel LKPD akan dihapus. Jawaban refleksi dan evaluasi tetap tersimpan.",
        confirmLabel: "Ya, Hapus Semua",
        cancelLabel: "Batal",
        confirmClass: "btn-danger",
        onConfirm: doClear
      });
    } else {
      doClear();
    }
  }

  function confirmRetryQuiz() {
    var doRetry = function () {
      state.quizAnswers = {};
      state.quizPage = 0;
      safeSave();
      playSfx("click");
      renderEvaluasiPanel();
      showToast("Evaluasi direset. Selamat mencoba kembali!", "");
    };

    if (window.LabUtils && typeof window.LabUtils.showConfirmModal === "function") {
      window.LabUtils.showConfirmModal({
        title: "Ulangi Evaluasi?",
        message: "Semua jawaban soal evaluasi akan dikosongkan agar kamu dapat mengerjakan ulang dari Soal 1.",
        confirmLabel: "Ya, Ulangi",
        cancelLabel: "Batal",
        confirmClass: "btn-primary",
        onConfirm: doRetry
      });
    } else {
      doRetry();
    }
  }

  /* ----------------------------------------------------------------------
     9. EVENT DELEGATION (Tanpa Kehilangan Fokus Saat Mengetik)
     ---------------------------------------------------------------------- */
  function bindEvents() {
    if (listenersBound) return;
    listenersBound = true;

    document.addEventListener("input", function (e) {
      var el = e.target;
      if (!el || !el.getAttribute) return;

      var field = el.getAttribute("data-lkpd-field");
      if (field === "studentName" || field === "groupName") {
        state[field] = el.value;
        safeSave();
        return;
      }

      var refId = el.getAttribute("data-ref-id");
      if (refId) {
        state.reflections[refId] = el.value;
        safeSave();
        return;
      }

      var mField = el.getAttribute("data-manual-field");
      if (mField) {
        state.manualDraft[mField] = el.value;
      }
    });

    document.addEventListener("change", function (e) {
      var el = e.target;
      if (!el || !el.getAttribute) return;
      var mField = el.getAttribute("data-manual-field");
      if (mField) {
        state.manualDraft[mField] = el.value;
      }
    });

    document.addEventListener("click", function (e) {
      var screen = document.getElementById("screen-lkpd") || document.querySelector('[data-screen="lkpd"]');
      if (!screen || !findClosest(e.target, '#screen-lkpd, [data-screen="lkpd"]')) return;

      var lkpdNav = findClosest(e.target, "[data-lkpd-page-nav]");
      if (lkpdNav && !lkpdNav.disabled) {
        var delta = Number(lkpdNav.getAttribute("data-lkpd-page-nav")) || 0;
        state.lkpdPage = clamp(state.lkpdPage + delta, 0, getLkpdTotalPages() - 1);
        safeSave();
        playSfx("click");
        renderLkpdPanel();
        return;
      }

      var actionBtn = findClosest(e.target, "[data-lkpd-action]");
      if (actionBtn && !actionBtn.disabled) {
        var action = actionBtn.getAttribute("data-lkpd-action");
        if (action === "add-manual") { handleAddManual(); return; }
        if (action === "delete-row") { confirmDeleteRow(Number(actionBtn.getAttribute("data-row-index"))); return; }
        if (action === "clear-rows") { confirmClearAllRows(); return; }
        if (action === "export-doc") { downloadLkpdAsDoc(); return; }
        if (action === "preview-doc") { openPreviewModal(); return; }
        if (action === "export-csv") { exportCsv(); return; }
        if (action === "copy-summary") { copySummaryToClipboard(); return; }
      }

      var quizJump = findClosest(e.target, "[data-quiz-jump]");
      if (quizJump) {
        state.quizPage = clamp(Number(quizJump.getAttribute("data-quiz-jump")) || 0, 0, QUIZ_QUESTIONS.length);
        safeSave();
        playSfx("click");
        renderEvaluasiPanel();
        return;
      }

      var quizNav = findClosest(e.target, "[data-quiz-nav]");
      if (quizNav && !quizNav.disabled) {
        var qDelta = Number(quizNav.getAttribute("data-quiz-nav")) || 0;
        state.quizPage = clamp(state.quizPage + qDelta, 0, QUIZ_QUESTIONS.length);
        safeSave();
        playSfx("click");
        renderEvaluasiPanel();
        return;
      }

      var quizAns = findClosest(e.target, "[data-quiz-answer]");
      if (quizAns) {
        var qId = quizAns.getAttribute("data-quiz-id");
        if (typeof state.quizAnswers[qId] === "number") return;
        var idx = Number(quizAns.getAttribute("data-quiz-answer"));
        state.quizAnswers[qId] = idx;
        safeSave();

        var qObj = null;
        for (var i = 0; i < QUIZ_QUESTIONS.length; i++) {
          if (QUIZ_QUESTIONS[i].id === qId) { qObj = QUIZ_QUESTIONS[i]; break; }
        }
        if (qObj && idx === qObj.correctIndex) playSfx("correct");
        else playSfx("wrong");

        renderEvaluasiPanel();
        return;
      }

      var quizRetry = findClosest(e.target, '[data-quiz-action="retry"]');
      if (quizRetry) {
        confirmRetryQuiz();
      }
    });
  }

  /* ----------------------------------------------------------------------
     10. SIKLUS HIDUP & API PUBLIK
     ---------------------------------------------------------------------- */
  function render() {
    absorbSimulationFallback();
    renderLkpdPanel();
    renderEvaluasiPanel();
  }

  function init() {
    if (!initialized) {
      initialized = true;
      safeLoad();
      absorbSimulationFallback();
      bindEvents();
    }
    if (!ensureShellMarkup()) return;
    render();
  }

  function onTabChange(tabName) {
    if (tabName === "evaluasi") {
      renderEvaluasiPanel();
    } else {
      absorbSimulationFallback();
      renderLkpdPanel();
    }
  }

  return {
    init: init,
    render: render,
    onTabChange: onTabChange,
    addObservation: addObservation,
    downloadLkpdAsDoc: downloadLkpdAsDoc,
    exportCsv: exportCsv,
    getState: function () { return state; },
    getQuizSummary: getQuizSummary
  };
})();
