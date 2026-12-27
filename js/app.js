/* =====================================================================
   Lab Maya: Paginasi Zero-Scroll Halaman Teori (js/theory-pagination.js)
   - Desktop / Laptop / IFP 16:9: 2 halaman (Konsep Dasar | Topologi 3 Kolom)
   - Layar sempit (<= 760px) / tablet portrait (<= 900px): 4 halaman (1 kartu/hal)
   - Non-destruktif (memindahkan node asli), bebas loop MutationObserver
   - Aman Iframe Sandbox, ES5 murni (Chrome 64+ / Safari 12+)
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

  /* Diffing class + disconnect observer sementara mencegah loop microtask */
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
    if (h && h.textContent) {
      return h.textContent.replace(/\s+/g, " ").trim();
    }
    return fallbackTitle;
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
    if (currentPage < 0) currentPage = 0;
    if (currentPage > totalPages - 1) currentPage = totalPages - 1;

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

    /* Halaman 1: Konsep Dasar Listrik & Asumsi Model */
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

    /* Halaman 2 (Landscape: 3 kolom sejajar) atau Hal 2-4 (Portrait: 1 kartu/halaman) */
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

    /* Tunda sampai panel terlihat agar tinggi dapat diukur akurat */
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
        var willDisablePrev = currentPage === 1;
        goToPage(currentPage - 1, willDisablePrev);
        return;
      }

      var nextBtn = event.target.closest("[data-theory-next]");
      if (nextBtn && !nextBtn.disabled) {
        var willDisableNext = currentPage + 1 >= totalPages - 1;
        goToPage(currentPage + 1, willDisableNext);
        return;
      }

      var jumpBtn = event.target.closest("[data-theory-jump]");
      if (jumpBtn && !jumpBtn.disabled) {
        var idx = parseInt(jumpBtn.getAttribute("data-theory-jump"), 10);
        if (!isNaN(idx)) goToPage(idx, false);
        return;
      }

      /* Sinkronkan kunci induk saat user berpindah tab atau layar */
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

    /* Navigasi keyboard panah kiri/kanan & Home/End di dalam panel teori */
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

  /* API publik untuk inspeksi & uji audit */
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
