/* Lightweight bilingual toggle, manuscript traceability demo, and docs search/navigation. */
(function () {
  const LANG_KEY = "sematrix_site_lang";

  function applyLang(lang) {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-lang-id][data-lang-en]").forEach((el) => {
      const next = lang === "en" ? el.getAttribute("data-lang-en") : el.getAttribute("data-lang-id");
      if (next !== null) el.textContent = next;
    });
    document.querySelectorAll("[data-placeholder-id][data-placeholder-en]").forEach((el) => {
      const next =
        lang === "en"
          ? el.getAttribute("data-placeholder-en")
          : el.getAttribute("data-placeholder-id");
      if (next !== null) el.setAttribute("placeholder", next);
    });
    const btn = document.getElementById("lang-toggle");
    if (btn) {
      btn.textContent = lang === "en" ? "ID" : "EN";
      btn.setAttribute(
        "aria-label",
        lang === "en" ? "Ganti ke Bahasa Indonesia" : "Switch to English",
      );
    }
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore storage blocks */
    }
  }

  const saved = (() => {
    try {
      return localStorage.getItem(LANG_KEY) || "id";
    } catch {
      return "id";
    }
  })();
  applyLang(saved);

  const langBtn = document.getElementById("lang-toggle");
  if (langBtn) {
    langBtn.addEventListener("click", () => {
      const current = document.documentElement.lang === "en" ? "en" : "id";
      applyLang(current === "en" ? "id" : "en");
    });
  }

  // Interactive Chapter IV traceability preview on landing page
  const traceButtons = document.querySelectorAll(".trace-num");
  const traceTitle = document.getElementById("trace-title");
  const traceDetail = document.getElementById("trace-detail");
  const traceBadge = document.getElementById("trace-badge");

  if (traceButtons.length > 0 && traceTitle && traceDetail && traceBadge) {
    const entries = {
      beta: {
        titleId: "Koefisien Jalur: COMP → CUSA",
        titleEn: "Path Coefficient: COMP → CUSA",
        detail: "pls.bootstrap · paths[COMP -> CUSA, beta] = 0.146, t = 2.521, p = 0.012",
        badgeId: "✓ Signifikan (α = 0,05)",
        badgeEn: "✓ Significant (α = 0.05)",
        cls: "badge badge-pass",
      },
      ave: {
        titleId: "Average Variance Extracted: COMP",
        titleEn: "Average Variance Extracted: COMP",
        detail: "pls.algorithm · reliability[COMP, ave] = 0.684 (ambang Hair et al. ≥ 0.50)",
        badgeId: "✓ Memenuhi (≥ 0,50)",
        badgeEn: "✓ Meets threshold (≥ 0.50)",
        cls: "badge badge-pass",
      },
      htmt: {
        titleId: "Validitas Diskriminan: HTMT (COMP, LIKE)",
        titleEn: "Discriminant Validity: HTMT (COMP, LIKE)",
        detail: "pls.algorithm · htmt[COMP, LIKE] = 0.712 (ambang konservatif < 0.85)",
        badgeId: "✓ Memenuhi (< 0,85)",
        badgeEn: "✓ Meets threshold (< 0.85)",
        cls: "badge badge-pass",
      },
    };

    function selectTrace(key) {
      const item = entries[key];
      if (!item) return;
      const isEn = document.documentElement.lang === "en";
      traceTitle.textContent = isEn ? item.titleEn : item.titleId;
      traceDetail.textContent = item.detail;
      traceBadge.textContent = isEn ? item.badgeEn : item.badgeId;
      traceBadge.className = item.cls;
      traceButtons.forEach((b) => {
        b.setAttribute("aria-pressed", b.getAttribute("data-trace") === key ? "true" : "false");
      });
    }

    traceButtons.forEach((btn) => {
      btn.addEventListener("click", () => selectTrace(btn.getAttribute("data-trace")));
    });
  }

  // Docs client-side search filter
  const searchInput = document.getElementById("docs-search");
  const docSections = document.querySelectorAll(".docs-section");
  if (searchInput && docSections.length > 0) {
    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase();
      docSections.forEach((sec) => {
        if (!q) {
          sec.classList.remove("hidden-by-search");
          return;
        }
        const text = sec.textContent.toLowerCase();
        sec.classList.toggle("hidden-by-search", !text.includes(q));
      });
    });
  }
})();
