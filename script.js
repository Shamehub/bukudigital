// Tempelkan URL Web App Google Apps Script Anda di sini jika ingin tertanam permanen di GitHub Pages:
const DEFAULT_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbx8Z7kpybJ593riNUQqUfJ8LHXsmAba2ysJ6ik_-LhWg5nNTiiRnuewl8ZpbobZz_yb/exec";

const DRIVE_CONFIG = {
  FOLDER_ID: "1eXJdxNR61w8vE768LzzM16K4Gdpw6rM1",
  SPREADSHEET_ID: "1NHtLrvWBqZ5gWPWzkfOU9Tf7IHF1JoA0BKDfQoUrj0I"
};

const STORAGE_KEYS = {
  GAS_URL: "pustaka_digital_gas_url_v2",
  PROGRESS: "pustaka_digital_progress_v2",
  BOOKMARKS: "pustaka_digital_bookmarks_v2",
  PREFS: "pustaka_digital_prefs_v2",
  ACCESS_CODE: "pustaka_digital_access_code_v2",
  CATALOG_CACHE: "pustaka_digital_catalog_cache_v2"
};

const COVER_THEME_NAMES = [
  "emerald", "navy", "burgundy", "amber", "teal",
  "crimson", "indigo", "forest", "plum", "chocolate",
  "slate", "sapphire", "olive", "maroon", "bronze",
  "charcoal", "cobalt", "terracotta", "mahogany", "midnight"
];

const ALLOWED_THEME_COLORS = ["#ffffff", "#f2eeb8", "#f2d861", "#bfffc7", "#008f13", "#ad1c1c", "#167324"];
const ALLOWED_FONT_COLORS = ["#ffffff", "#000000", "#ff0000", "#e5ff1f", "#095e00"];
const DARK_BG_COLORS = ["#008f13", "#ad1c1c", "#167324"];

// Faktor skala kepadatan halaman untuk ukuran font statis -5
const FONT_WEIGHT_MULTIPLIERS = {
  "-5": 0.50,
  "-4": 0.58,
  "-3": 0.66,
  "-2": 0.76,
  "-1": 0.88,
  "0": 1.0,
  "1": 1.15,
  "2": 1.32,
  "3": 1.52,
  "4": 1.74,
  "5": 1.98
};

// Ukuran huruf standar & batas pengaturan (-5 s/d +5), sementara paginasi halaman tetap terkunci
const STATIC_FONT_LEVEL = -5;
const MIN_FONT_LEVEL = -5;
const MAX_FONT_LEVEL = 5;

const state = {
  books: [],
  filteredBooks: [],
  selectedCategory: "Semua",
  searchQuery: "",
  gasUrl: "",
  isRemoteData: false,
  sheetAccessCode: "123456",
  gearUnlocked: false,
  gearMenuOpen: false,

  activeBook: null,
  bookContentCache: {},
  pages: [],
  chapters: [],
  currentSpread: 0,
  isMobile: window.innerWidth < 768,
  fontLevel: STATIC_FONT_LEVEL, // Statis -5 tidak dapat diperbesar
  themeColor: "#ffffff",
  fontColor: "#000000",
  mobileSettingsOpen: false,
  isFullscreen: false,
  fullscreenZoom: 1.0, // Digunakan untuk zoom tampilan buku baik normal maupun fullscreen (0.85 s/d 2.50)
  bookmarksMap: {},
  progressMap: {},
  pendingBookId: "",
  initialDeepLinkHandled: false
};

function getQueryParams() {
  const result = { book: "", db: "" };
  try {
    const params = new URLSearchParams(window.location.search);
    result.book = (params.get("book") || "").trim();
    result.db = (params.get("db") || "").trim();
  } catch (e) {}

  if ((!result.book || !result.db) && window.location.hash.length > 1) {
    try {
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      if (!result.book) result.book = (hashParams.get("book") || "").trim();
      if (!result.db) result.db = (hashParams.get("db") || "").trim();
    } catch (e) {}
  }
  return result;
}

function loadPersistedState() {
  const query = getQueryParams();
  state.pendingBookId = query.book;

  try {
    state.progressMap = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROGRESS) || "{}");
    state.bookmarksMap = JSON.parse(localStorage.getItem(STORAGE_KEYS.BOOKMARKS) || "{}");
    const prefs = JSON.parse(localStorage.getItem(STORAGE_KEYS.PREFS) || "{}");
    const cachedCode = localStorage.getItem(STORAGE_KEYS.ACCESS_CODE);
    if (cachedCode) state.sheetAccessCode = cachedCode;

    // Muat level ukuran huruf tersimpan (-5 s/d +5), default ke -5
    if (typeof prefs.fontLevel === "number" && !Number.isNaN(prefs.fontLevel)) {
      state.fontLevel = Math.max(MIN_FONT_LEVEL, Math.min(MAX_FONT_LEVEL, Math.round(prefs.fontLevel)));
    } else {
      state.fontLevel = STATIC_FONT_LEVEL;
    }

    if (prefs.themeColor && ALLOWED_THEME_COLORS.includes(prefs.themeColor.toLowerCase())) {
      state.themeColor = prefs.themeColor.toLowerCase();
    }
    if (prefs.fontColor && ALLOWED_FONT_COLORS.includes(prefs.fontColor.toLowerCase())) {
      state.fontColor = prefs.fontColor.toLowerCase();
    }
  } catch (e) {
    console.warn("Gagal membaca localStorage:", e);
  }

  if (query.db && /^https:\/\/script\.google\.com\//i.test(query.db)) {
    state.gasUrl = query.db;
    try {
      localStorage.setItem(STORAGE_KEYS.GAS_URL, query.db);
    } catch (e) {}
  } else if (DEFAULT_WEB_APP_URL && DEFAULT_WEB_APP_URL.trim() !== "") {
    state.gasUrl = DEFAULT_WEB_APP_URL.trim();
  } else {
    try {
      state.gasUrl = localStorage.getItem(STORAGE_KEYS.GAS_URL) || "";
    } catch (e) {
      state.gasUrl = "";
    }
  }
}

function savePersistedState() {
  try {
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(state.progressMap));
    localStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(state.bookmarksMap));
    localStorage.setItem(
      STORAGE_KEYS.PREFS,
      JSON.stringify({
        fontLevel: state.fontLevel,
        themeColor: state.themeColor,
        fontColor: state.fontColor
      })
    );
  } catch (e) {
    console.warn("Gagal menyimpan localStorage:", e);
  }
}

function saveCatalogCache(url, books) {
  try {
    localStorage.setItem(
      STORAGE_KEYS.CATALOG_CACHE,
      JSON.stringify({ url: url, books: books, savedAt: Date.now() })
    );
  } catch (e) {}
}

function loadCatalogCache(url) {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CATALOG_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.url === url && Array.isArray(parsed.books)) {
      return parsed.books;
    }
  } catch (e) {}
  return null;
}

let toastTimer = null;

function showToast(message) {
  const toastEl = document.getElementById("toast-msg");
  const textEl = document.getElementById("toast-text");
  if (!toastEl || !textEl) return;

  textEl.textContent = message;
  toastEl.classList.remove("opacity-0", "translate-y-2");
  toastEl.classList.add("opacity-100", "translate-y-0");

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("opacity-100", "translate-y-0");
    toastEl.classList.add("opacity-0", "translate-y-2");
  }, 2600);
}

let zoomBadgeTimer = null;
function showZoomBadge() {
  const badge = document.getElementById("book-zoom-badge");
  if (!badge) return;
  badge.textContent = `Zoom: ${Math.round(state.fullscreenZoom * 100)}%`;
  badge.classList.remove("hidden");
  if (zoomBadgeTimer) clearTimeout(zoomBadgeTimer);
  zoomBadgeTimer = setTimeout(() => {
    badge.classList.add("hidden");
  }, 1300);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getCoverThemeClass(colorName) {
  const key = String(colorName || "emerald").toLowerCase().trim();
  if (COVER_THEME_NAMES.includes(key)) {
    return `cover-${key}`;
  }
  return "cover-emerald";
}

function isTranslationText(text, prevBlock) {
  const clean = String(text || "").trim();
  if (!clean) return false;
  if (/^(artinya|terjemahnya|terjemahannya|maksudnya|maknanya)\s*[:\-–—]/i.test(clean)) {
    return true;
  }
  if (prevBlock && prevBlock.type === "arabic") {
    return true;
  }
  return false;
}

function parsePlainTextToBlocks(text) {
  const lines = String(text || "").split(/\r?\n/);
  const blocks = [];
  const arabicRegex = /[\u0600-\u06FF]/;

  lines.forEach((line) => {
    const clean = line.trim();
    if (!clean) return;
    if (clean.startsWith("#### ")) {
      blocks.push({ type: "h4", text: clean.replace(/^####\s+/, "") });
    } else if (clean.startsWith("### ")) {
      blocks.push({ type: "h3", text: clean.replace(/^###\s+/, "") });
    } else if (clean.startsWith("## ")) {
      blocks.push({ type: "h2", text: clean.replace(/^##\s+/, "") });
    } else if (clean.startsWith("# ")) {
      blocks.push({ type: "h1", text: clean.replace(/^#\s+/, "") });
    } else if (arabicRegex.test(clean) && clean.length > 12) {
      blocks.push({ type: "arabic", text: clean });
    } else {
      const prevBlock = blocks.length > 0 ? blocks[blocks.length - 1] : null;
      if (isTranslationText(clean, prevBlock)) {
        blocks.push({ type: "translation", text: clean });
      } else {
        blocks.push({ type: "paragraph", text: clean });
      }
    }
  });

  if (blocks.length === 0) {
    blocks.push({ type: "paragraph", text: "Naskah belum memiliki isi paragraf." });
  }
  return blocks;
}

function enrichBlocksWithTranslations(blocks) {
  return blocks.map((block, index) => {
    if (block.type === "translation" || block.type === "table" || block.type === "image") return block;
    if (block.type === "paragraph") {
      const prevBlock = index > 0 ? blocks[index - 1] : null;
      if (isTranslationText(block.text, prevBlock)) {
        return { ...block, type: "translation" };
      }
    }
    return block;
  });
}

function normalizeRemoteBook(raw, idx) {
  const hasBlocks = Array.isArray(raw.blocks) && raw.blocks.length > 0;
  const cachedBlocks = state.bookContentCache[String(raw.id || "")];
  const blocks = hasBlocks
    ? enrichBlocksWithTranslations(raw.blocks)
    : Array.isArray(cachedBlocks) && cachedBlocks.length > 0
    ? cachedBlocks
    : null;

  return {
    id: String(raw.id || `doc-${idx + 1}`),
    judul: String(raw.judul || raw.title || `Risalah #${idx + 1}`),
    subjudul: String(raw.subjudul || raw.subtitle || ""),
    kategori: String(raw.kategori || raw.category || "Kajian & Risalah"),
    penulis: String(raw.penulis || raw.author || "Tim Kajian Pustaka"),
    tanggal: String(raw.tanggal || raw.date || ""),
    ringkasan: String(raw.ringkasan || raw.summary || raw.subjudul || ""),
    warna_sampul: String(raw.warna_sampul || COVER_THEME_NAMES[idx % COVER_THEME_NAMES.length]),
    status: String(raw.status || "Publish"),
    blocks: blocks,
    contentLoaded: Boolean(blocks)
  };
}

function updateDataSourceBadge() {
  const dot = document.getElementById("source-dot");
  const label = document.getElementById("source-label");
  if (!dot || !label) return;

  if (state.isRemoteData) {
    dot.className = "w-2 h-2 rounded-full bg-emerald-400";
    label.textContent = "Terhubung Sheets + Docs";
  } else {
    dot.className = "w-2 h-2 rounded-full bg-amber-400";
    label.textContent = "Belum Terhubung Database";
  }
}

/* ========================================================================= */
/* PENGELOLAAN IKON GEAR & VERIFIKASI KODE AKSES DARI SPREADSHEET            */
/* ========================================================================= */
function setGearMenuOpen(isOpen) {
  state.gearMenuOpen = Boolean(isOpen);
  const menu = document.getElementById("admin-gear-menu");
  if (!menu) return;
  if (state.gearMenuOpen) {
    menu.classList.remove("hidden");
  } else {
    menu.classList.add("hidden");
  }
}

function openAccessCodeModal() {
  setGearMenuOpen(false);
  const modal = document.getElementById("access-code-modal");
  const input = document.getElementById("input-access-code");
  const errText = document.getElementById("access-code-error");
  if (!modal || !input) return;

  input.value = "";
  if (errText) errText.classList.add("hidden");
  modal.classList.remove("hidden");
  setTimeout(() => input.focus(), 60);
}

function closeAccessCodeModal() {
  const modal = document.getElementById("access-code-modal");
  if (modal) modal.classList.add("hidden");
}

function openAdminGearWithAccess() {
  if (state.gearUnlocked) {
    setGearMenuOpen(!state.gearMenuOpen);
  } else {
    openAccessCodeModal();
  }
}

async function verifyAccessCodeAndUnlock(enteredCode) {
  const cleanInput = String(enteredCode || "").trim();
  const submitBtn = document.getElementById("btn-submit-access-code");
  const errText = document.getElementById("access-code-error");
  if (!cleanInput) return;

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Memeriksa...";
  }
  if (errText) errText.classList.add("hidden");

  let isValid = false;

  if (state.gasUrl) {
    try {
      const verifyUrl = `${state.gasUrl}${state.gasUrl.includes("?") ? "&" : "?"}action=verify&code=${encodeURIComponent(cleanInput)}`;
      const res = await fetch(verifyUrl, { method: "GET" });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.valid === "boolean") {
          isValid = data.valid;
          if (isValid) {
            state.sheetAccessCode = cleanInput;
            try {
              localStorage.setItem(STORAGE_KEYS.ACCESS_CODE, cleanInput);
            } catch (e) {}
          }
        }
      }
    } catch (err) {
      isValid = cleanInput === String(state.sheetAccessCode || "").trim();
    }
  } else {
    isValid = cleanInput === String(state.sheetAccessCode || "").trim();
  }

  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.textContent = "Buka Menu";
  }

  if (isValid) {
    state.gearUnlocked = true;
    closeAccessCodeModal();
    setGearMenuOpen(true);
    showToast("Kode akses diterima. Menu pengaturan terbuka.");
  } else {
    if (errText) errText.classList.remove("hidden");
    const input = document.getElementById("input-access-code");
    if (input) {
      input.focus();
      input.select();
    }
  }
}

async function loadBooksCatalog(forceSync = false) {
  const loadingEl = document.getElementById("catalog-loading");
  const gridEl = document.getElementById("catalog-grid");
  const errBanner = document.getElementById("catalog-error-banner");
  const errDetail = document.getElementById("catalog-error-detail");
  const setupState = document.getElementById("catalog-setup-state");
  const emptyEl = document.getElementById("catalog-empty");
  const syncIcon = document.getElementById("sync-icon");

  errBanner.classList.add("hidden");
  emptyEl.classList.add("hidden");

  if (!state.gasUrl) {
    state.books = [];
    state.isRemoteData = false;
    updateDataSourceBadge();
    renderCatalog();
    setupState.classList.remove("hidden");
    emptyEl.classList.add("hidden");
    if (forceSync) {
      showToast("Silakan masukkan URL Web App Google Apps Script terlebih dahulu.");
    }
    return;
  }

  setupState.classList.add("hidden");

  // Tampilkan cache katalog seketika agar tidak menunggu lama (Stale-While-Revalidate)
  const cachedBooks = !forceSync ? loadCatalogCache(state.gasUrl) : null;
  if (cachedBooks && cachedBooks.length > 0) {
    state.books = cachedBooks.map((item, idx) => normalizeRemoteBook(item, idx));
    state.isRemoteData = true;
    updateDataSourceBadge();
    renderCatalog();
    handleInitialDeepLink();
    loadingEl.classList.add("hidden");
    gridEl.classList.remove("hidden");
  } else {
    loadingEl.classList.remove("hidden");
    gridEl.classList.add("hidden");
  }

  if (syncIcon) syncIcon.classList.add("animate-spin");
  if (forceSync) {
    state.bookContentCache = {};
  }

  try {
    const actionParam = forceSync ? "sync" : "catalog";
    const fetchUrl = `${state.gasUrl}${state.gasUrl.includes("?") ? "&" : "?"}action=${actionParam}`;
    const res = await fetch(fetchUrl, { method: "GET" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (data && data.accessCode) {
      state.sheetAccessCode = String(data.accessCode).trim();
      try {
        localStorage.setItem(STORAGE_KEYS.ACCESS_CODE, state.sheetAccessCode);
      } catch (e) {}
    }

    const rawList = Array.isArray(data) ? data : Array.isArray(data.books) ? data.books : [];
    const published = rawList
      .filter((item) => String(item.status || "Publish").trim().toLowerCase() === "publish")
      .map((item, idx) => normalizeRemoteBook(item, idx));

    state.books = published;
    state.isRemoteData = true;
    saveCatalogCache(state.gasUrl, rawList.filter((item) => String(item.status || "Publish").trim().toLowerCase() === "publish"));
    updateDataSourceBadge();
    renderCatalog();
    handleInitialDeepLink();

    if (forceSync) {
      showToast(
        published.length > 0
          ? `Berhasil memuat ${published.length} buku dari Google Sheets + Docs.`
          : "Terhubung ke database, belum ada buku berstatus Publish."
      );
    }
  } catch (err) {
    console.error("Error fetch GAS:", err);
    if (!cachedBooks || cachedBooks.length === 0) {
      state.books = [];
      state.isRemoteData = false;
      updateDataSourceBadge();
      errDetail.textContent = `Detail: ${err.message}. Pastikan deployment Apps Script disetel ke "Anyone".`;
      errBanner.classList.remove("hidden");
      renderCatalog();
    }
    if (forceSync) showToast("Gagal terhubung ke Google Sheets + Docs.");
  } finally {
    loadingEl.classList.add("hidden");
    gridEl.classList.remove("hidden");
    if (syncIcon) syncIcon.classList.remove("animate-spin");
  }
}

function renderCatalog() {
  const categories = ["Semua", ...new Set(state.books.map((b) => b.kategori).filter(Boolean))];
  if (!categories.includes(state.selectedCategory)) {
    state.selectedCategory = "Semua";
  }

  const tabsEl = document.getElementById("category-tabs");
  tabsEl.innerHTML = categories
    .map((cat) => {
      const isActive = cat === state.selectedCategory;
      return `
        <button type="button" data-cat="${escapeHtml(cat)}"
          class="cat-tab-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
            isActive
              ? "bg-[#157A3C] text-[#FAF6EE] shadow-sm border border-[#C5A059]/50"
              : "bg-[#FAF8F5] hover:bg-[#EFE8D8] text-[#5C5141] border border-[#E5DEC9]"
          }">
          ${escapeHtml(cat)}
        </button>
      `;
    })
    .join("");

  tabsEl.querySelectorAll(".cat-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedCategory = btn.getAttribute("data-cat");
      renderCatalog();
    });
  });

  const q = state.searchQuery.trim().toLowerCase();
  state.filteredBooks = state.books.filter((book) => {
    const matchCat = state.selectedCategory === "Semua" || book.kategori === state.selectedCategory;
    if (!matchCat) return false;
    if (!q) return true;
    return (
      book.judul.toLowerCase().includes(q) ||
      book.subjudul.toLowerCase().includes(q) ||
      book.penulis.toLowerCase().includes(q) ||
      book.kategori.toLowerCase().includes(q) ||
      book.ringkasan.toLowerCase().includes(q)
    );
  });

  document.getElementById("stat-total-books").textContent = `${state.books.length} Buku`;
  document.getElementById("stat-total-categories").textContent = `${Math.max(0, categories.length - 1)} Topik`;
  const readingCount = Object.values(state.progressMap).filter((p) => p && p.percent > 0).length;
  document.getElementById("stat-reading-count").textContent = `${readingCount} Buku`;

  const gridEl = document.getElementById("catalog-grid");
  const emptyEl = document.getElementById("catalog-empty");
  const emptyTitle = document.getElementById("catalog-empty-title");
  const emptyDesc = document.getElementById("catalog-empty-desc");
  const resetFiltersBtn = document.getElementById("btn-reset-filters");

  if (!state.gasUrl) {
    gridEl.innerHTML = "";
    emptyEl.classList.add("hidden");
    return;
  }

  if (state.filteredBooks.length === 0) {
    gridEl.innerHTML = "";
    if (state.books.length === 0) {
      emptyTitle.textContent = "Database masih kosong";
      emptyDesc.textContent = "Tambahkan file Google Docs ke folder Drive Anda dan pastikan kolom Status pada Google Sheets bernilai Publish.";
      resetFiltersBtn.classList.add("hidden");
    } else {
      emptyTitle.textContent = "Buku tidak ditemukan";
      emptyDesc.textContent = "Tidak ada judul yang sesuai dengan kata kunci pencarian atau filter kategori yang dipilih.";
      resetFiltersBtn.classList.remove("hidden");
    }
    emptyEl.classList.remove("hidden");
    return;
  }

  emptyEl.classList.add("hidden");
  gridEl.innerHTML = state.filteredBooks
    .map((book) => {
      const coverClass = getCoverThemeClass(book.warna_sampul);
      const prog = state.progressMap[book.id] || { percent: 0 };

      return `
        <article data-book-id="${escapeHtml(book.id)}"
          class="book-catalog-card group bg-white rounded-2xl border border-[#E5DEC9] hover:border-[#C5A059] p-5 flex flex-col justify-between shadow-sm hover:shadow-xl transition-all duration-300 cursor-pointer">
          <div>
            <div class="flex gap-4 items-start">
              <div class="w-24 sm:w-28 aspect-[2/3] rounded-r-xl rounded-l-sm ${coverClass} book-card-3d shrink-0 p-2.5 flex flex-col justify-between text-[#FAF6EE] relative overflow-hidden border border-[#C5A059]/60">
                <div class="border border-[#C5A059]/45 rounded-md h-full p-2 flex flex-col justify-between">
                  <span class="text-[8px] uppercase tracking-widest text-[#E2C78E] font-semibold line-clamp-1">
                    ${escapeHtml(book.kategori)}
                  </span>
                  <p class="font-serif-display text-[11px] sm:text-xs font-bold leading-snug line-clamp-4 text-[#FAF6EE]">
                    ${escapeHtml(book.judul)}
                  </p>
                  <div class="w-6 h-0.5 bg-[#C5A059]/80 rounded-full"></div>
                </div>
              </div>

              <div class="flex-1 min-w-0">
                <span class="inline-block px-2.5 py-0.5 rounded-full bg-[#F3EDE0] text-[#157A3C] border border-[#D8CEB8] text-[10px] font-semibold mb-2">
                  ${escapeHtml(book.kategori)}
                </span>
                <h3 class="font-serif-display text-base sm:text-lg font-bold text-[#133A2A] group-hover:text-[#8E6B23] transition leading-snug line-clamp-2">
                  ${escapeHtml(book.judul)}
                </h3>
                ${
                  book.subjudul
                    ? `<p class="text-xs text-[#6E6352] mt-1 line-clamp-2 leading-relaxed">${escapeHtml(book.subjudul)}</p>`
                    : ""
                }
                <p class="text-[11px] text-[#8A7D68] mt-2 font-medium">
                  ${escapeHtml(book.penulis)}
                </p>
              </div>
            </div>

            ${
              book.ringkasan
                ? `<p class="mt-4 text-xs text-[#4A4135] leading-relaxed line-clamp-3 font-serif-book text-sm">
                    ${escapeHtml(book.ringkasan)}
                  </p>`
                : ""
            }
          </div>

          <div class="mt-5 pt-3.5 border-t border-[#EFE8D8] flex items-center justify-between gap-2">
            <div class="flex-1 min-w-0">
              ${
                prog.percent > 0
                  ? `<div class="space-y-1">
                      <div class="flex items-center justify-between text-[11px]">
                        <span class="text-[#157A3C] font-semibold">Progres Baca</span>
                        <span class="text-[#8E6B23] font-bold">${prog.percent}%</span>
                      </div>
                      <div class="w-full h-1.5 bg-[#EFE8D8] rounded-full overflow-hidden">
                        <div class="h-full bg-[#C5A059] rounded-full" style="width: ${prog.percent}%"></div>
                      </div>
                    </div>`
                  : `<span class="text-[11px] text-[#8A7D68]">${escapeHtml(book.tanggal || "Siap Dibaca")}</span>`
              }
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-share-book-id="${escapeHtml(book.id)}" title="Bagikan Tautan Buku"
                class="btn-card-share p-2 rounded-xl bg-[#FAF8F5] hover:bg-[#EFE8D8] text-[#157A3C] border border-[#D8CEB8] transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/>
                </svg>
              </button>

              <span class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#157A3C] group-hover:bg-[#C5A059] text-[#FAF6EE] group-hover:text-[#133A2A] text-xs font-semibold transition">
                <span>${prog.percent > 0 && prog.percent < 100 ? "Lanjut Baca" : "Baca Buku"}</span>
                <span>&rarr;</span>
              </span>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  gridEl.querySelectorAll(".btn-card-share").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const shareId = btn.getAttribute("data-share-book-id");
      openShareModal(shareId);
    });
  });

  gridEl.querySelectorAll(".book-catalog-card").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.getAttribute("data-book-id");
      openBookInReader(id);
    });
  });
}

function resetCatalogFilters() {
  state.selectedCategory = "Semua";
  state.searchQuery = "";
  const searchInput = document.getElementById("catalog-search");
  if (searchInput) searchInput.value = "";
  renderCatalog();
}

function getHeadingLevel(block) {
  if (block.type === "h1") return 1;
  if (block.type === "h2") return 2;
  if (block.type === "h3") return 3;
  if (block.type === "h4") return 4;
  return 1;
}

function isHeadingBlock(block) {
  return block.type === "h1" || block.type === "h2" || block.type === "h3" || block.type === "h4";
}

function getEffectiveMaxWeight() {
  const baseWeight = state.isMobile ? 540 : 620;
  const fsBonus = state.isFullscreen ? 1.18 : 1.0;
  const multiplier = FONT_WEIGHT_MULTIPLIERS[String(STATIC_FONT_LEVEL)] || 0.50;
  return Math.round((baseWeight * fsBonus) / multiplier);
}

function paginateBookBlocks(book) {
  const blocks = Array.isArray(book.blocks) ? book.blocks : [];
  const pages = [];
  const chapters = [{ title: "Sampul Depan", pageIndex: 0, level: 1 }];

  pages.push({ type: "cover" });

  let currentBlocks = [];
  let currentWeight = 0;
  const MAX_WEIGHT = getEffectiveMaxWeight();

  function flushPage() {
    if (currentBlocks.length > 0) {
      const fillRatio = Math.min(1, currentWeight / MAX_WEIGHT);
      pages.push({
        type: "content",
        pageNumber: pages.length,
        blocks: currentBlocks,
        fillRatio: fillRatio
      });
      currentBlocks = [];
      currentWeight = 0;
    }
  }

  blocks.forEach((block, blockIdx) => {
    let weight = 110;
    if (isHeadingBlock(block)) weight = 90;
    else if (block.type === "arabic") weight = Math.max(145, (block.text || "").length * 0.85);
    else if (block.type === "list") weight = (block.items || []).length * 60 + 35;
    else if (block.type === "table") weight = Math.max(160, (block.rows || []).length * 65 + 40);
    else if (block.type === "image") weight = 360;
    else if (block.type === "closing") weight = 130;
    else weight = Math.max(90, (block.text || "").length * 0.5);

    if (isHeadingBlock(block) && currentWeight > MAX_WEIGHT * 0.65) {
      flushPage();
    } else if (currentWeight + weight > MAX_WEIGHT && currentBlocks.length > 0) {
      flushPage();
    }

    if (isHeadingBlock(block)) {
      chapters.push({
        title: block.text,
        pageIndex: pages.length,
        level: getHeadingLevel(block)
      });
    }

    currentBlocks.push({ ...block, _blockIndex: blockIdx });
    currentWeight += weight;
  });

  flushPage();

  chapters.push({ title: "Sampul Belakang", pageIndex: pages.length, level: 1 });
  pages.push({ type: "backcover" });

  return { pages, chapters };
}

function getCurrentAnchorBlockIndex() {
  if (state.currentSpread <= 0 || !state.pages.length) return -1;
  const pageIdx = state.isMobile ? state.currentSpread : Math.max(1, state.currentSpread * 2 - 1);
  const page = state.pages[pageIdx];
  if (page && Array.isArray(page.blocks) && page.blocks.length > 0) {
    return page.blocks[0]._blockIndex ?? -1;
  }
  return -1;
}

function repaginatePreservingPosition() {
  if (!state.activeBook || !Array.isArray(state.activeBook.blocks)) return;
  const anchorBlockIdx = getCurrentAnchorBlockIndex();
  const paginated = paginateBookBlocks(state.activeBook);
  state.pages = paginated.pages;
  state.chapters = paginated.chapters;

  if (anchorBlockIdx >= 0) {
    const foundPageIdx = state.pages.findIndex(
      (p) =>
        p.type === "content" &&
        Array.isArray(p.blocks) &&
        p.blocks.some((b) => b._blockIndex >= anchorBlockIdx)
    );
    if (foundPageIdx > 0) {
      state.currentSpread = spreadIndexForPage(foundPageIdx);
    }
  }
}

function renderBookLoadingState(book) {
  const stage = document.getElementById("book-stage");
  if (!stage) return;
  const coverClass = getCoverThemeClass(book.warna_sampul);
  stage.innerHTML = `
    <div class="max-w-md mx-auto">
      <div class="${coverClass} text-[#FAF6EE] rounded-r-3xl rounded-l-lg p-5 sm:p-7 book-shadow border-2 border-[#C5A059]/65 reader-page-box flex flex-col items-center justify-center text-center gap-4">
        <div class="w-10 h-10 border-4 border-[#E2C78E]/30 border-t-[#E2C78E] rounded-full animate-spin"></div>
        <div class="space-y-1 px-2">
          <p class="font-serif-display text-lg font-bold text-[#FAF6EE] line-clamp-2">${escapeHtml(book.judul)}</p>
          <p class="text-xs text-[#E2C78E]/90">Memuat isi dokumen...</p>
        </div>
      </div>
    </div>
  `;
}

async function openBookInReader(bookId) {
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return;

  state.activeBook = book;
  state.fullscreenZoom = 1.0;

  syncBookUrlParam(book.id);

  document.getElementById("reader-book-title").textContent = book.judul;
  document.getElementById("toc-drawer-book-title").textContent = book.judul;
  document.getElementById("toc-author-label").textContent = book.penulis;
  document.getElementById("toc-date-label").textContent = book.tanggal;

  document.getElementById("view-catalog").classList.add("hidden");
  document.getElementById("view-reader").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "instant" });

  applyReaderPrefs(false);
  applyFullscreenZoom();

  // Muat isi buku per judul (on-demand) jika belum ada di memori
  if (!Array.isArray(book.blocks)) {
    const cached = state.bookContentCache[book.id];
    if (Array.isArray(cached) && cached.length > 0) {
      book.blocks = cached;
      book.contentLoaded = true;
    } else if (state.gasUrl) {
      renderBookLoadingState(book);
      try {
        const bookUrl = `${state.gasUrl}${state.gasUrl.includes("?") ? "&" : "?"}action=book&id=${encodeURIComponent(book.id)}`;
        const res = await fetch(bookUrl, { method: "GET" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        // Pastikan pengguna belum berpindah ke buku lain
        if (!state.activeBook || state.activeBook.id !== book.id) return;

        if (data && Array.isArray(data.blocks) && data.blocks.length > 0) {
          const enriched = enrichBlocksWithTranslations(data.blocks);
          book.blocks = enriched;
          book.contentLoaded = true;
          state.bookContentCache[book.id] = enriched;
        } else {
          book.blocks = parsePlainTextToBlocks(book.ringkasan || data.error || "Naskah belum memiliki isi paragraf.");
          book.contentLoaded = true;
        }
      } catch (err) {
        if (!state.activeBook || state.activeBook.id !== book.id) return;
        console.error("Gagal memuat isi buku:", err);
        book.blocks = parsePlainTextToBlocks(book.ringkasan || "Gagal memuat isi dokumen dari server.");
        showToast("Gagal memuat isi dokumen. Menampilkan ringkasan.");
      }
    } else {
      book.blocks = parsePlainTextToBlocks(book.ringkasan || "");
    }
  }

  const paginated = paginateBookBlocks(book);
  state.pages = paginated.pages;
  state.chapters = paginated.chapters;

  const saved = state.progressMap[book.id];
  state.currentSpread = saved && typeof saved.spread === "number" ? saved.spread : 0;

  renderTocDrawer();
  renderBookSpread("none");
}

function closeReaderToCatalog() {
  if (state.isFullscreen) {
    exitFullscreenMode(false);
  }
  state.fullscreenZoom = 1.0;
  applyFullscreenZoom();
  syncBookUrlParam(null);
  setMobileSettingsOpen(false);
  document.getElementById("view-reader").classList.add("hidden");
  document.getElementById("view-catalog").classList.remove("hidden");
  renderCatalog();
}

/* ========================================================================= */
/* FITUR MODE FULL SCREEN & PERBESAR TAMPILAN BUKU (ZOOM MOUSE & 2 JARI)     */
/* ========================================================================= */
function enterFullscreenMode() {
  setMobileSettingsOpen(false);
  state.isFullscreen = true;
  state.fullscreenZoom = 1.0;

  const readerView = document.getElementById("view-reader");
  const topHeader = document.getElementById("reader-top-header");
  const bottomFooter = document.getElementById("reader-bottom-footer");
  const mobileSettings = document.getElementById("mobile-right-settings-wrapper");
  const fsFloatingBar = document.getElementById("fullscreen-floating-bar");

  if (readerView) readerView.classList.add("reader-fullscreen-active");
  if (topHeader) topHeader.classList.add("hidden");
  if (bottomFooter) bottomFooter.classList.add("hidden");
  if (mobileSettings) mobileSettings.classList.add("hidden");
  if (fsFloatingBar) fsFloatingBar.classList.remove("hidden");

  try {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } catch (e) {}

  applyFullscreenZoom();
  repaginatePreservingPosition();
  renderBookSpread("none");
  showToast("Mode Full Screen aktif. Gunakan tombol + / -, Ctrl+Scroll, atau cubit dua jari untuk zoom.");
}

function exitFullscreenMode(shouldRepaginate = true) {
  state.isFullscreen = false;
  state.fullscreenZoom = 1.0;

  const readerView = document.getElementById("view-reader");
  const topHeader = document.getElementById("reader-top-header");
  const bottomFooter = document.getElementById("reader-bottom-footer");
  const mobileSettings = document.getElementById("mobile-right-settings-wrapper");
  const fsFloatingBar = document.getElementById("fullscreen-floating-bar");

  if (readerView) readerView.classList.remove("reader-fullscreen-active");
  if (topHeader) topHeader.classList.remove("hidden");
  if (bottomFooter) bottomFooter.classList.remove("hidden");
  if (mobileSettings) mobileSettings.classList.remove("hidden");
  if (fsFloatingBar) fsFloatingBar.classList.add("hidden");

  applyFullscreenZoom();

  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch (e) {}

  if (shouldRepaginate && state.activeBook) {
    repaginatePreservingPosition();
    renderBookSpread("none");
  }
}

function changeFullscreenZoom(delta) {
  setBookZoom(state.fullscreenZoom + delta, true);
}

function setBookZoom(targetZoom, showBadge = false) {
  const nextZoom = Math.round(Math.max(0.85, Math.min(2.50, targetZoom)) * 100) / 100;
  state.fullscreenZoom = nextZoom;
  applyFullscreenZoom();
  if (showBadge) showZoomBadge();
}

function resetFullscreenZoom() {
  state.fullscreenZoom = 1.0;
  applyFullscreenZoom();
  showZoomBadge();
}

function applyFullscreenZoom() {
  const bookStage = document.getElementById("book-stage");
  const zoomLabel = document.getElementById("btn-fs-zoom-reset");
  if (zoomLabel) {
    zoomLabel.textContent = `${Math.round(state.fullscreenZoom * 100)}%`;
  }
  if (!bookStage) return;

  if (state.fullscreenZoom !== 1.0) {
    bookStage.style.transform = `scale(${state.fullscreenZoom})`;
    bookStage.style.marginBottom = `${Math.max(0, (state.fullscreenZoom - 1) * 52)}vh`;
  } else {
    bookStage.style.transform = "";
    bookStage.style.marginBottom = "";
  }
}

function buildBookShareUrl(bookId) {
  const baseUrl = window.location.href.split("#")[0].split("?")[0];
  const params = new URLSearchParams();
  params.set("book", bookId);
  if (state.gasUrl && (!DEFAULT_WEB_APP_URL || state.gasUrl !== DEFAULT_WEB_APP_URL.trim())) {
    params.set("db", state.gasUrl);
  }
  return `${baseUrl}?${params.toString()}`;
}

function syncBookUrlParam(bookId) {
  try {
    const url = new URL(window.location.href);
    if (bookId) {
      url.searchParams.set("book", bookId);
      if (state.gasUrl && (!DEFAULT_WEB_APP_URL || state.gasUrl !== DEFAULT_WEB_APP_URL.trim())) {
        url.searchParams.set("db", state.gasUrl);
      }
    } else {
      url.searchParams.delete("book");
      url.searchParams.delete("db");
    }
    window.history.replaceState({}, "", url.toString());
  } catch (e) {}
}

function handleInitialDeepLink() {
  if (state.initialDeepLinkHandled) return;
  state.initialDeepLinkHandled = true;

  if (state.pendingBookId) {
    const found = state.books.find((b) => b.id === state.pendingBookId);
    if (found) {
      openBookInReader(found.id);
    }
  }
}

function openShareModal(bookId) {
  const book = state.books.find((b) => b.id === bookId) || state.activeBook;
  if (!book) return;

  const shareUrl = buildBookShareUrl(book.id);
  document.getElementById("share-modal-title").textContent = book.judul;
  document.getElementById("share-url-input").value = shareUrl;

  const waText = encodeURIComponent(`Baca risalah "${book.judul}" di Pustaka Digital:\n${shareUrl}`);
  document.getElementById("btn-share-whatsapp").href = `https://wa.me/?text=${waText}`;

  document.getElementById("share-modal").classList.remove("hidden");
}

function closeShareModal() {
  document.getElementById("share-modal").classList.add("hidden");
}

function getTotalSpreads() {
  if (state.isMobile) {
    return state.pages.length;
  }
  const innerCount = Math.max(0, state.pages.length - 1);
  return 1 + Math.ceil(innerCount / 2);
}

function spreadIndexForPage(pageIndex) {
  if (state.isMobile) return pageIndex;
  if (pageIndex <= 0) return 0;
  return Math.ceil(pageIndex / 2);
}

function renderSingleBlock(block) {
  if (isHeadingBlock(block)) {
    const level = getHeadingLevel(block);
    if (level === 1) {
      return `
        <div class="pt-1 pb-1.5 border-b-2 border-[#C5A059]/60 book-clear-float">
          <h1 class="font-serif-display text-base sm:text-lg font-bold tracking-tight dynamic-text-color leading-snug">
            ${escapeHtml(block.text)}
          </h1>
        </div>
      `;
    }
    if (level === 2) {
      return `
        <div class="pt-0.5 pb-1 ml-3 sm:ml-4 pl-3 border-l-2 border-[#C5A059]/75 book-clear-float">
          <h2 class="font-serif-display text-[15px] sm:text-base font-bold dynamic-text-color leading-snug">
            ${escapeHtml(block.text)}
          </h2>
        </div>
      `;
    }
    if (level === 3) {
      return `
        <div class="pt-0.5 pb-0.5 ml-6 sm:ml-8 pl-2.5 border-l border-[#C5A059]/55 book-clear-float">
          <h3 class="font-serif-display text-sm sm:text-[15px] font-semibold dynamic-text-color leading-snug">
            ${escapeHtml(block.text)}
          </h3>
        </div>
      `;
    }
    return `
      <div class="pt-0.5 pb-0.5 ml-9 sm:ml-12 pl-2.5 border-l border-dotted border-[#C5A059]/50 book-clear-float">
        <h4 class="font-serif-display text-xs sm:text-sm font-semibold italic dynamic-text-color opacity-90 leading-snug">
          ${escapeHtml(block.text)}
        </h4>
      </div>
    `;
  }

  if (block.type === "table") {
    const rows = Array.isArray(block.rows) ? block.rows : [];
    if (rows.length === 0) return "";
    const headerRow = rows[0] || [];
    const bodyRows = rows.slice(1);
    const theadHtml = `
      <thead>
        <tr>
          ${headerRow.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("")}
        </tr>
      </thead>
    `;
    const tbodyHtml = bodyRows.length > 0
      ? `<tbody>
          ${bodyRows
            .map(
              (r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
            )
            .join("")}
        </tbody>`
      : "";
    return `
      <div class="book-table-wrapper selectable-text">
        <table class="book-table book-body-text">
          ${theadHtml}
          ${tbodyHtml}
        </table>
      </div>
    `;
  }

  if (block.type === "image" && block.src) {
    const safeAlt = escapeHtml(block.alt || "Gambar dokumen");
    return `
      <figure class="book-image-figure">
        <img src="${escapeHtml(block.src)}" alt="${safeAlt}" loading="lazy" />
      </figure>
    `;
  }

  if (block.type === "arabic") {
    return `
      <div dir="rtl" lang="ar"
        class="my-1.5 p-3 sm:p-3.5 rounded-xl book-arabic-box border-r-4 border-[#C5A059] font-arabic book-arabic-text text-right dynamic-text-color selectable-text book-clear-float">
        ${escapeHtml(block.text)}
      </div>
    `;
  }

  if (block.type === "translation") {
    return `
      <p class="font-serif-book book-body-text italic arabic-translation-text text-justify leading-relaxed pl-3 border-l-2 border-[#C5A059]/55 selectable-text">
        ${escapeHtml(block.text)}
      </p>
    `;
  }

  if (block.type === "quote") {
    return `
      <blockquote class="pl-3.5 border-l-2 border-[#C5A059] italic font-serif-book book-body-text dynamic-text-color opacity-90 selectable-text">
        ${escapeHtml(block.text)}
      </blockquote>
    `;
  }

  if (block.type === "list") {
    const itemsHtml = (block.items || [])
      .map(
        (item, i) => `
          <li class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-[#133A2A] text-[#E2C78E] text-[10px] font-bold flex items-center justify-center shrink-0 mt-1">
              ${i + 1}
            </span>
            <span class="font-serif-book book-body-text dynamic-text-color selectable-text">${escapeHtml(item)}</span>
          </li>
        `
      )
      .join("");
    return `<ol class="space-y-1.5 my-1">${itemsHtml}</ol>`;
  }

  if (block.type === "closing") {
    return `
      <div class="mt-4 pt-3 border-t border-[#C5A059]/40 text-center space-y-1 book-clear-float">
        <p class="font-serif-display italic font-semibold text-base dynamic-text-color">
          ${escapeHtml(block.text)}
        </p>
        ${
          block.location
            ? `<p class="text-xs opacity-80 font-serif-book dynamic-text-color">${escapeHtml(block.location)}</p>`
            : ""
        }
      </div>
    `;
  }

  return `
    <p class="font-serif-book book-body-text book-paragraph-indent dynamic-text-color text-justify leading-relaxed selectable-text">
      ${escapeHtml(block.text)}
    </p>
  `;
}

function renderPaperPageHtml(pageObj, side) {
  const book = state.activeBook;

  if (!pageObj) {
    return `
      <div class="reader-page-box custom-paper-surface ${
      side === "left" ? "page-left-spine rounded-l-2xl" : "page-right-spine rounded-r-2xl"
    } p-5 sm:p-8 flex flex-col justify-between overflow-hidden">
        <div></div>
        <div class="text-center opacity-50 font-serif-display text-xs tracking-widest uppercase dynamic-text-color">
          — Akhir Risalah —
        </div>
        <div></div>
      </div>
    `;
  }

  if (pageObj.type === "backcover") {
    const coverClass = getCoverThemeClass(book.warna_sampul);
    return `
      <div class="reader-page-box ${coverClass} text-[#FAF6EE] rounded-2xl md:rounded-l-none md:rounded-r-2xl p-4 sm:p-8 flex flex-col justify-between border-2 border-[#C5A059]/60 overflow-hidden">
        <div class="backcover-inner-frame border border-[#C5A059]/45 rounded-xl p-4 sm:p-6 gap-3">
          <div class="space-y-1.5 shrink-0">
            <span class="text-[10px] uppercase tracking-[0.25em] text-[#C5A059] font-semibold">
              Penutup Risalah
            </span>
            <h3 class="font-serif-display text-lg sm:text-2xl font-bold text-[#FAF6EE] leading-snug line-clamp-2">
              ${escapeHtml(book.judul)}
            </h3>
          </div>

          <div class="backcover-scroll-body custom-scroll pr-1.5 my-1">
            <p class="font-serif-book book-body-text book-paragraph-indent text-[#E2C78E]/95 leading-relaxed text-justify selectable-text">
              ${escapeHtml(book.ringkasan || "Semoga risalah ini menjadi ilmu yang bermanfaat dan pemberat timbangan amal saleh.")}
            </p>
          </div>

          <div class="pt-3 border-t border-[#C5A059]/30 flex items-center justify-between gap-2 text-xs text-[#E2C78E]/80 shrink-0">
            <span class="truncate">${escapeHtml(book.penulis)}</span>
            <button type="button" onclick="closeReaderToCatalog()"
              class="px-3.5 py-1.5 rounded-xl bg-[#C5A059] text-[#133A2A] font-bold hover:bg-[#d4b068] transition shrink-0">
              Kembali ke Katalog
            </button>
          </div>
        </div>
      </div>
    `;
  }

  const spineClass =
    side === "left"
      ? "page-left-spine rounded-l-2xl"
      : side === "right"
      ? "page-right-spine rounded-r-2xl"
      : "rounded-2xl";

  const blocks = pageObj.blocks || [];
  const contentHtml = blocks.map(renderSingleBlock).join("");
  const hasImage = blocks.some((b) => b.type === "image");

  const shouldDistribute = !hasImage && blocks.length > 1 && (pageObj.fillRatio || 0) >= 0.58;
  const bodyLayoutClass = hasImage
    ? "flex-1 overflow-y-auto custom-scroll pr-1 book-flow-content"
    : shouldDistribute
    ? "flex-1 flex flex-col justify-between gap-2 overflow-y-auto custom-scroll pr-1"
    : "flex-1 flex flex-col justify-start space-y-3 overflow-y-auto custom-scroll pr-1";

  return `
    <div class="reader-page-box custom-paper-surface ${spineClass} p-5 sm:p-8 flex flex-col justify-between relative overflow-hidden">
      <div class="flex items-center justify-between text-[10px] uppercase tracking-wider opacity-75 pb-2 mb-2.5 border-b border-[#C5A059]/35 dynamic-text-color shrink-0">
        <span class="truncate max-w-[68%] font-semibold">${escapeHtml(book.judul)}</span>
        <span class="truncate max-w-[30%]">${escapeHtml(book.kategori)}</span>
      </div>

      <div class="${bodyLayoutClass}">
        ${contentHtml}
      </div>

      <div class="pt-2 mt-2.5 border-t border-[#C5A059]/35 flex items-center justify-between text-xs opacity-80 font-serif-book dynamic-text-color shrink-0">
        <span>Pustaka Digital</span>
        <span class="font-semibold">Halaman ${pageObj.pageNumber}</span>
      </div>
    </div>
  `;
}

function renderBookSpread(direction = "none") {
  const stage = document.getElementById("book-stage");
  const book = state.activeBook;
  if (!stage || !book) return;

  const totalSpreads = getTotalSpreads();
  state.currentSpread = Math.max(0, Math.min(state.currentSpread, totalSpreads - 1));

  const animClass =
    direction === "next"
      ? "animate-flip-next"
      : direction === "prev"
      ? "animate-flip-prev"
      : "";

  if (state.currentSpread === 0) {
    const coverClass = getCoverThemeClass(book.warna_sampul);
    stage.innerHTML = `
      <div class="max-w-md mx-auto ${animClass}">
        <div class="${coverClass} text-[#FAF6EE] rounded-r-3xl rounded-l-lg p-5 sm:p-7 book-shadow border-2 border-[#C5A059]/65 reader-page-box flex flex-col justify-between relative overflow-hidden">
          <div class="border border-[#C5A059]/50 rounded-2xl p-5 sm:p-7 flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden">
            <div class="flex items-center justify-between gap-2 shrink-0">
              <span class="px-3 py-1 rounded-full bg-black/30 border border-[#C5A059]/40 text-[#E2C78E] text-[11px] font-semibold truncate">
                ${escapeHtml(book.kategori)}
              </span>
              <span class="text-xs text-[#C5A059] font-serif-display shrink-0">❖</span>
            </div>

            <div class="flex-1 min-h-0 overflow-y-auto custom-scroll pr-1 flex flex-col justify-center space-y-3.5 my-1">
              <div class="w-12 h-0.5 bg-[#C5A059] shrink-0"></div>
              <h1 class="font-serif-display text-2xl sm:text-3xl font-bold leading-tight text-[#FAF6EE]">
                ${escapeHtml(book.judul)}
              </h1>
              ${
                book.subjudul
                  ? `<p class="font-serif-book text-sm sm:text-base text-[#E2C78E]/90 leading-relaxed">
                      ${escapeHtml(book.subjudul)}
                    </p>`
                  : ""
              }
            </div>

            <div class="space-y-3.5 pt-3 border-t border-[#C5A059]/30 shrink-0">
              <div class="text-xs text-[#E2C78E]/85 space-y-0.5">
                <p class="font-semibold text-[#FAF6EE]">${escapeHtml(book.penulis)}</p>
                ${book.tanggal ? `<p>${escapeHtml(book.tanggal)}</p>` : ""}
              </div>

              <button type="button" onclick="goNextSpread()"
                class="w-full py-3 rounded-xl bg-[#C5A059] hover:bg-[#d4b068] text-[#133A2A] font-bold text-sm transition shadow-lg">
                Mulai Membaca &rarr;
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (state.isMobile) {
    const pageObj = state.pages[state.currentSpread];
    stage.innerHTML = `
      <div class="max-w-lg mx-auto book-shadow rounded-2xl ${animClass}">
        ${renderPaperPageHtml(pageObj, "single")}
      </div>
    `;
  } else {
    const leftIdx = state.currentSpread * 2 - 1;
    const rightIdx = state.currentSpread * 2;
    const leftPage = state.pages[leftIdx];
    const rightPage = state.pages[rightIdx];

    stage.innerHTML = `
      <div class="grid grid-cols-2 book-shadow rounded-2xl paper-stack-left paper-stack-right ${animClass}">
        <div class="border-r border-black/15">
          ${renderPaperPageHtml(leftPage, "left")}
        </div>
        <div>
          ${renderPaperPageHtml(rightPage, "right")}
        </div>
      </div>
    `;
  }

  updateReaderControls();
  saveReadingProgress();
}

function updateReaderControls() {
  const totalSpreads = getTotalSpreads();
  const prevBtn = document.getElementById("btn-prev");
  const nextBtn = document.getElementById("btn-next");
  const fsPrevBtn = document.getElementById("fs-btn-prev");
  const fsNextBtn = document.getElementById("fs-btn-next");
  const fsIndicator = document.getElementById("fs-page-indicator");
  const nextLabel = document.getElementById("btn-next-label");
  const indicator = document.getElementById("page-indicator");
  const progressFill = document.getElementById("progress-fill");
  const progressPercent = document.getElementById("progress-percent");

  prevBtn.disabled = state.currentSpread <= 0;
  nextBtn.disabled = state.currentSpread >= totalSpreads - 1;
  if (fsPrevBtn) fsPrevBtn.disabled = state.currentSpread <= 0;
  if (fsNextBtn) fsNextBtn.disabled = state.currentSpread >= totalSpreads - 1;

  let indicatorText = "Sampul Depan";
  if (state.currentSpread === 0) {
    nextLabel.textContent = "Buka Buku";
  } else {
    nextLabel.textContent = "Berikutnya";
    if (state.isMobile) {
      indicatorText = `Halaman ${state.currentSpread} / ${totalSpreads - 1}`;
    } else {
      const leftNum = state.currentSpread * 2 - 1;
      const rightNum = Math.min(state.currentSpread * 2, state.pages.length - 1);
      indicatorText = `Hal. ${leftNum}–${rightNum} dari ${state.pages.length - 1}`;
    }
  }

  indicator.textContent = indicatorText;
  if (fsIndicator) fsIndicator.textContent = indicatorText;

  const pct =
    totalSpreads <= 1
      ? 100
      : Math.round((state.currentSpread / (totalSpreads - 1)) * 100);
  progressFill.style.width = `${pct}%`;
  progressPercent.textContent = `${pct}%`;

  updateBookmarkButtonState();
}

function saveReadingProgress() {
  if (!state.activeBook) return;
  const totalSpreads = getTotalSpreads();
  const pct =
    totalSpreads <= 1
      ? 100
      : Math.round((state.currentSpread / (totalSpreads - 1)) * 100);

  state.progressMap[state.activeBook.id] = {
    spread: state.currentSpread,
    percent: pct,
    updatedAt: Date.now()
  };
  savePersistedState();
}

function goNextSpread() {
  const totalSpreads = getTotalSpreads();
  if (state.currentSpread < totalSpreads - 1) {
    state.currentSpread++;
    renderBookSpread("next");
  }
}

function goPrevSpread() {
  if (state.currentSpread > 0) {
    state.currentSpread--;
    renderBookSpread("prev");
  }
}

function goToPageIndex(pageIndex) {
  state.currentSpread = spreadIndexForPage(pageIndex);
  renderBookSpread("next");
  closeTocDrawer();
}

// Ukuran huruf dapat diubah (-5 s/d +5) tanpa mengubah susunan/jumlah halaman
function changeFontLevel(delta) {
  const next = Math.max(MIN_FONT_LEVEL, Math.min(MAX_FONT_LEVEL, state.fontLevel + delta));
  if (next === state.fontLevel) return;
  state.fontLevel = next;
  applyReaderPrefs(false);
}

function resetFontLevel() {
  state.fontLevel = STATIC_FONT_LEVEL;
  applyReaderPrefs(false);
}

function getHarmonizedTranslationColor(bgHex, fgHex) {
  const bg = bgHex.toLowerCase();
  const fg = fgHex.toLowerCase();

  if (DARK_BG_COLORS.includes(bg)) {
    return fg === "#e5ff1f" ? "#FFFFFF" : "#FFF3B0";
  }
  if (bg === "#f2d861") {
    return fg === "#ad1c1c" || fg === "#ff0000" ? "#0C3B2E" : "#7A1C1C";
  }
  if (bg === "#bfffc7") {
    return fg === "#095e00" ? "#7C2D12" : "#0B4F32";
  }
  if (fg === "#095e00") return "#8B261D";
  if (fg === "#ff0000") return "#134E4A";
  return "#145338";
}

function applyReaderPrefs(shouldRepaginate = false) {
  const stage = document.getElementById("book-stage");
  if (!stage) return;

  // Terapkan level huruf saat ini (-5 s/d +5) tanpa mengubah jumlah halaman
  state.fontLevel = Math.max(MIN_FONT_LEVEL, Math.min(MAX_FONT_LEVEL, state.fontLevel));
  for (let lvl = MIN_FONT_LEVEL; lvl <= MAX_FONT_LEVEL; lvl++) {
    stage.classList.remove(`text-level-${lvl}`);
  }
  stage.classList.add(`text-level-${state.fontLevel}`);

  const translationColor = getHarmonizedTranslationColor(state.themeColor, state.fontColor);
  document.documentElement.style.setProperty("--reader-bg-color", state.themeColor);
  document.documentElement.style.setProperty("--reader-font-color", state.fontColor);
  document.documentElement.style.setProperty("--reader-translation-color", translationColor);

  if (DARK_BG_COLORS.includes(state.themeColor.toLowerCase())) {
    stage.classList.add("dark-theme");
  } else {
    stage.classList.remove("dark-theme");
  }

  const levelLabel = state.fontLevel > 0 ? `+${state.fontLevel}` : `${state.fontLevel}`;
  document.querySelectorAll(".btn-font-reset").forEach((btn) => {
    btn.textContent = levelLabel;
    btn.disabled = false;
  });
  const mobileBadge = document.getElementById("mobile-font-level-badge");
  if (mobileBadge) {
    mobileBadge.textContent = `Level ${levelLabel}`;
  }

  document.querySelectorAll(".btn-font-dec").forEach((btn) => {
    const isMin = state.fontLevel <= MIN_FONT_LEVEL;
    btn.disabled = isMin;
    btn.classList.toggle("opacity-40", isMin);
    btn.classList.toggle("cursor-not-allowed", isMin);
  });
  document.querySelectorAll(".btn-font-inc").forEach((btn) => {
    const isMax = state.fontLevel >= MAX_FONT_LEVEL;
    btn.disabled = isMax;
    btn.classList.toggle("opacity-40", isMax);
    btn.classList.toggle("cursor-not-allowed", isMax);
  });

  document.querySelectorAll(".theme-swatch-btn").forEach((btn) => {
    const isActive = (btn.getAttribute("data-bg") || "").toLowerCase() === state.themeColor.toLowerCase();
    if (isActive) {
      btn.classList.add("border-[#C5A059]", "scale-110", "ring-2", "ring-[#C5A059]/60");
      btn.classList.remove("border-transparent");
    } else {
      btn.classList.remove("border-[#C5A059]", "scale-110", "ring-2", "ring-[#C5A059]/60");
      btn.classList.add("border-transparent");
    }
  });

  document.querySelectorAll(".font-swatch-btn").forEach((btn) => {
    const isActive = (btn.getAttribute("data-fg") || "").toLowerCase() === state.fontColor.toLowerCase();
    if (isActive) {
      btn.classList.add("border-[#C5A059]", "scale-110", "ring-2", "ring-[#C5A059]/60");
      btn.classList.remove("border-transparent");
    } else {
      btn.classList.remove("border-[#C5A059]", "scale-110", "ring-2", "ring-[#C5A059]/60");
      btn.classList.add("border-transparent");
    }
  });

  if (shouldRepaginate && state.activeBook) {
    repaginatePreservingPosition();
    renderTocDrawer();
    renderBookSpread("none");
  }

  savePersistedState();
}

function setMobileSettingsOpen(isOpen) {
  state.mobileSettingsOpen = Boolean(isOpen);
  const drawer = document.getElementById("mobile-right-settings-drawer");
  const arrow = document.getElementById("mobile-settings-toggle-arrow");
  if (!drawer || !arrow) return;

  if (state.mobileSettingsOpen) {
    drawer.classList.remove("hidden");
    arrow.textContent = "▶";
  } else {
    drawer.classList.add("hidden");
    arrow.textContent = "◀";
  }
}

function toggleBookmark() {
  if (!state.activeBook) return;
  const bookId = state.activeBook.id;
  const list = state.bookmarksMap[bookId] || [];
  const current = state.currentSpread;

  const idx = list.indexOf(current);
  if (idx >= 0) {
    list.splice(idx, 1);
    showToast("Penanda halaman dihapus.");
  } else {
    list.push(current);
    list.sort((a, b) => a - b);
    showToast("Halaman berhasil ditandai.");
  }

  state.bookmarksMap[bookId] = list;
  savePersistedState();
  updateBookmarkButtonState();
  renderTocDrawer();
}

function updateBookmarkButtonState() {
  if (!state.activeBook) return;
  const list = state.bookmarksMap[state.activeBook.id] || [];
  const isMarked = list.includes(state.currentSpread);

  document.querySelectorAll(".bookmark-icon-svg").forEach((icon) => {
    icon.setAttribute("fill", isMarked ? "currentColor" : "none");
  });
  document.querySelectorAll(".bookmark-label-txt").forEach((label) => {
    label.textContent = isMarked ? "Ditandai" : "Tandai";
  });
}

function renderTocDrawer() {
  if (!state.activeBook) return;

  const tocDrawer = document.getElementById("toc-drawer");
  if (tocDrawer) {
    COVER_THEME_NAMES.forEach((name) => tocDrawer.classList.remove(`cover-${name}`));
    tocDrawer.classList.add(getCoverThemeClass(state.activeBook.warna_sampul));
  }

  const tocList = document.getElementById("toc-list");
  const hasHeadings = state.chapters.length > 2;

  const itemsHtml = state.chapters
    .map((ch) => {
      const level = ch.level || 1;
      let levelClass = "pl-3 text-xs sm:text-sm text-[#FAF6EE] font-semibold";
      if (level === 2) {
        levelClass = "pl-6 ml-1 border-l border-[#C5A059]/45 text-xs sm:text-[13px] text-[#FAF6EE]/95 font-medium";
      } else if (level === 3) {
        levelClass = "pl-9 ml-2 border-l border-[#C5A059]/35 text-[11px] sm:text-xs text-[#FAF6EE]/85 font-normal";
      } else if (level === 4) {
        levelClass = "pl-12 ml-3 border-l border-dotted border-[#C5A059]/30 text-[11px] text-[#FAF6EE]/75 italic font-normal";
      }

      return `
        <button type="button" data-page-idx="${ch.pageIndex}"
          class="toc-item-btn w-full text-left pr-3 py-1.5 rounded-lg ${levelClass} hover:text-[#E2C78E] leading-snug transition flex items-start justify-between gap-2">
          <span class="line-clamp-2">${escapeHtml(ch.title)}</span>
          <span class="text-[10px] text-[#C5A059] shrink-0 pt-0.5">Hal. ${ch.pageIndex}</span>
        </button>
      `;
    })
    .join("");

  const hintHtml = !hasHeadings
    ? `<p class="px-3 py-2.5 mt-1 text-[11px] text-[#E2C78E]/75 italic border-t border-[#C5A059]/20 leading-relaxed">
        Dokumen ini belum memiliki gaya Heading (Judul 1 – Judul 4) di Google Docs.
      </p>`
    : "";

  tocList.innerHTML = itemsHtml + hintHtml;

  tocList.querySelectorAll(".toc-item-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pIdx = parseInt(btn.getAttribute("data-page-idx"), 10) || 0;
      goToPageIndex(pIdx);
    });
  });

  const bookmarks = state.bookmarksMap[state.activeBook.id] || [];
  const bmSec = document.getElementById("toc-bookmarks-section");
  const bmList = document.getElementById("toc-bookmarks-list");

  if (bookmarks.length > 0) {
    bmSec.classList.remove("hidden");
    bmList.innerHTML = bookmarks
      .map(
        (sp) => `
          <button type="button" data-bm-spread="${sp}"
            class="bm-jump-btn px-2.5 py-1 rounded-lg bg-black/30 hover:bg-[#C5A059] text-[#E2C78E] hover:text-[#133A2A] border border-[#C5A059]/40 text-[11px] font-semibold transition">
            Bagian #${sp}
          </button>
        `
      )
      .join("");

    bmList.querySelectorAll(".bm-jump-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.currentSpread = parseInt(btn.getAttribute("data-bm-spread"), 10) || 0;
        renderBookSpread("next");
        closeTocDrawer();
      });
    });
  } else {
    bmSec.classList.add("hidden");
  }
}

function openTocDrawer() {
  renderTocDrawer();
  document.getElementById("toc-overlay").classList.remove("hidden");
}

function closeTocDrawer() {
  document.getElementById("toc-overlay").classList.add("hidden");
}

function openGasModal() {
  setGearMenuOpen(false);
  document.getElementById("input-gas-url").value = state.gasUrl || "";
  const sourceEl = document.getElementById("apps-script-source");
  const textareaEl = document.getElementById("gas-script-textarea");
  if (sourceEl && textareaEl) {
    textareaEl.value = sourceEl.textContent.trim();
  }
  document.getElementById("gas-modal").classList.remove("hidden");
}

function closeGasModal() {
  document.getElementById("gas-modal").classList.add("hidden");
}

function preventMobilePullToRefresh() {
  let startY = 0;

  document.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 1) {
        startY = e.touches[0].clientY;
      }
    },
    { passive: true }
  );

  document.addEventListener(
    "touchmove",
    (e) => {
      if (window.innerWidth >= 768 || e.touches.length !== 1) return;
      const currentY = e.touches[0].clientY;
      const isPullingDown = currentY > startY;
      const scrollableParent = e.target.closest(".overflow-y-auto");
      const scrollTop = scrollableParent ? scrollableParent.scrollTop : (window.scrollY || document.documentElement.scrollTop || 0);

      if (isPullingDown && scrollTop <= 0) {
        e.preventDefault();
      }
    },
    { passive: false }
  );
}

/* ========================================================================= */
/* NAVIGASI SENTUH + ZOOM MOUSE (CTRL+WHEEL) & CUBIT DUA JARI (PINCH ZOOM)   */
/* ========================================================================= */
function getTouchDistance(t1, t2) {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

function initTouchAndEdgeNavigation() {
  const readerMain = document.getElementById("reader-main-area");
  if (!readerMain) return;

  let touchStartX = 0;
  let touchStartY = 0;
  let isPinching = false;
  let pinchStartDist = 0;
  let pinchStartZoom = 1.0;

  readerMain.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 2) {
        isPinching = true;
        pinchStartDist = getTouchDistance(e.touches[0], e.touches[1]);
        pinchStartZoom = state.fullscreenZoom;
      } else if (e.touches.length === 1) {
        isPinching = false;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    },
    { passive: true }
  );

  readerMain.addEventListener(
    "touchmove",
    (e) => {
      if (isPinching && e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const currentDist = getTouchDistance(e.touches[0], e.touches[1]);
        const scaleFactor = currentDist / pinchStartDist;
        setBookZoom(pinchStartZoom * scaleFactor, true);
      }
    },
    { passive: false }
  );

  readerMain.addEventListener(
    "touchend",
    (e) => {
      if (isPinching) {
        if (e.touches.length < 2) {
          isPinching = false;
          pinchStartDist = 0;
        }
        return;
      }

      if (e.changedTouches.length === 1 && state.fullscreenZoom <= 1.05) {
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) goNextSpread();
          else goPrevSpread();
        }
      }
    },
    { passive: true }
  );

  // Perbesar / Perkecil tampilan buku dengan Mouse (Ctrl + Scroll / Pinch Trackpad)
  readerMain.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.10 : -0.10;
        setBookZoom(state.fullscreenZoom + delta, true);
      }
    },
    { passive: false }
  );

  // Klik ganda di area buku (bukan tombol/teks) untuk toggle zoom 100% <-> 135%
  readerMain.addEventListener("dblclick", (e) => {
    if (e.target.closest("button, a, input")) return;
    if (state.fullscreenZoom > 1.05) {
      setBookZoom(1.0, true);
    } else {
      setBookZoom(1.35, true);
    }
  });

  readerMain.addEventListener("click", (e) => {
    if (e.target.closest("button, a, input, .selectable-text")) return;
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) return;

    const rect = readerMain.getBoundingClientRect();
    const clickRatio = (e.clientX - rect.left) / rect.width;
    if (clickRatio < 0.14) {
      goPrevSpread();
    } else if (clickRatio > 0.86) {
      goNextSpread();
    }
  });
}

function initEventListeners() {
  document.getElementById("catalog-search").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderCatalog();
  });

  // Ikon Gear + Kode Akses
  document.getElementById("btn-admin-gear").addEventListener("click", (e) => {
    e.stopPropagation();
    openAdminGearWithAccess();
  });

  document.getElementById("btn-lock-gear").addEventListener("click", (e) => {
    e.stopPropagation();
    state.gearUnlocked = false;
    setGearMenuOpen(false);
    showToast("Menu pengaturan dikunci kembali.");
  });

  document.getElementById("access-code-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = document.getElementById("input-access-code").value;
    verifyAccessCodeAndUnlock(code);
  });

  document.getElementById("btn-close-access-modal").addEventListener("click", closeAccessCodeModal);
  document.getElementById("btn-cancel-access-modal").addEventListener("click", closeAccessCodeModal);
  document.getElementById("access-code-backdrop").addEventListener("click", closeAccessCodeModal);

  document.addEventListener("click", (e) => {
    if (!state.gearMenuOpen) return;
    const gearWrapper = document.getElementById("admin-gear-wrapper");
    if (gearWrapper && !gearWrapper.contains(e.target)) {
      setGearMenuOpen(false);
    }
  });

  document.getElementById("btn-sync-sheets").addEventListener("click", () => {
    setGearMenuOpen(false);
    loadBooksCatalog(true);
  });

  document.getElementById("btn-open-gas-modal").addEventListener("click", openGasModal);
  document.getElementById("btn-close-gas-modal").addEventListener("click", closeGasModal);
  document.getElementById("btn-cancel-gas-modal").addEventListener("click", closeGasModal);
  document.getElementById("gas-modal-backdrop").addEventListener("click", closeGasModal);

  document.getElementById("btn-copy-gas-code").addEventListener("click", () => {
    const textarea = document.getElementById("gas-script-textarea");
    textarea.select();
    textarea.setSelectionRange(0, 99999);
    try {
      document.execCommand("copy");
      showToast("Kode Google Apps Script berhasil disalin!");
    } catch (err) {
      showToast("Silakan salin kode secara manual.");
    }
  });

  document.getElementById("btn-save-gas-url").addEventListener("click", () => {
    const val = document.getElementById("input-gas-url").value.trim();
    state.gasUrl = val;
    try {
      localStorage.setItem(STORAGE_KEYS.GAS_URL, val);
    } catch (e) {}
    closeGasModal();
    loadBooksCatalog(true);
  });

  document.getElementById("btn-reset-gas-url").addEventListener("click", () => {
    state.gasUrl = "";
    try {
      localStorage.removeItem(STORAGE_KEYS.GAS_URL);
      localStorage.removeItem(STORAGE_KEYS.CATALOG_CACHE);
    } catch (e) {}
    document.getElementById("input-gas-url").value = "";
    closeGasModal();
    loadBooksCatalog(true);
  });

  document.getElementById("btn-back-catalog").addEventListener("click", closeReaderToCatalog);
  document.getElementById("btn-go-cover").addEventListener("click", () => {
    state.currentSpread = 0;
    renderBookSpread("prev");
  });
  document.getElementById("btn-prev").addEventListener("click", goPrevSpread);
  document.getElementById("btn-next").addEventListener("click", goNextSpread);

  // Tombol Mode Full Screen & Kendali Zoom saat Full Screen
  document.querySelectorAll(".action-fullscreen-btn").forEach((btn) => {
    btn.addEventListener("click", enterFullscreenMode);
  });
  document.getElementById("btn-exit-fullscreen").addEventListener("click", () => exitFullscreenMode(true));
  document.getElementById("fs-btn-prev").addEventListener("click", goPrevSpread);
  document.getElementById("fs-btn-next").addEventListener("click", goNextSpread);
  document.getElementById("btn-fs-zoom-in").addEventListener("click", () => changeFullscreenZoom(0.15));
  document.getElementById("btn-fs-zoom-out").addEventListener("click", () => changeFullscreenZoom(-0.15));
  document.getElementById("btn-fs-zoom-reset").addEventListener("click", resetFullscreenZoom);

  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && state.isFullscreen) {
      exitFullscreenMode(true);
    }
  });

  document.querySelectorAll(".action-bookmark-btn").forEach((btn) => {
    btn.addEventListener("click", toggleBookmark);
  });

  document.querySelectorAll(".action-share-reader").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.activeBook) openShareModal(state.activeBook.id);
    });
  });

  // Tombol Pengaturan Ukuran Huruf (tanpa mengubah halaman)
  document.querySelectorAll(".btn-font-dec").forEach((btn) => {
    btn.addEventListener("click", () => changeFontLevel(-1));
  });
  document.querySelectorAll(".btn-font-inc").forEach((btn) => {
    btn.addEventListener("click", () => changeFontLevel(1));
  });
  document.querySelectorAll(".btn-font-reset").forEach((btn) => {
    btn.addEventListener("click", resetFontLevel);
  });

  document.getElementById("progress-track").addEventListener("click", (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const total = getTotalSpreads();
    state.currentSpread = Math.round(ratio * (total - 1));
    renderBookSpread("next");
  });

  document.querySelectorAll(".theme-swatch-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const bg = (btn.getAttribute("data-bg") || "#ffffff").toLowerCase();
      state.themeColor = bg;
      if (DARK_BG_COLORS.includes(bg) && state.fontColor === "#000000") {
        state.fontColor = "#ffffff";
      } else if (!DARK_BG_COLORS.includes(bg) && state.fontColor === "#ffffff") {
        state.fontColor = "#000000";
      }
      applyReaderPrefs(false);
    });
  });

  document.querySelectorAll(".font-swatch-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fg = (btn.getAttribute("data-fg") || "#000000").toLowerCase();
      state.fontColor = fg;
      applyReaderPrefs(false);
    });
  });

  const toggleMobileBtn = document.getElementById("btn-toggle-mobile-settings");
  if (toggleMobileBtn) {
    toggleMobileBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setMobileSettingsOpen(!state.mobileSettingsOpen);
    });
  }
  const hideMobileBtn = document.getElementById("btn-hide-mobile-settings");
  if (hideMobileBtn) {
    hideMobileBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setMobileSettingsOpen(false);
    });
  }

  document.addEventListener("click", (e) => {
    if (!state.mobileSettingsOpen) return;
    const settingsWrapper = document.getElementById("mobile-right-settings-wrapper");
    if (settingsWrapper && !settingsWrapper.contains(e.target)) {
      setMobileSettingsOpen(false);
    }
  });

  document.getElementById("btn-close-share-modal").addEventListener("click", closeShareModal);
  document.getElementById("btn-done-share-modal").addEventListener("click", closeShareModal);
  document.getElementById("share-modal-backdrop").addEventListener("click", closeShareModal);
  document.getElementById("btn-copy-share-url").addEventListener("click", () => {
    const input = document.getElementById("share-url-input");
    input.select();
    input.setSelectionRange(0, 99999);
    try {
      document.execCommand("copy");
      showToast("Tautan buku berhasil disalin!");
    } catch (err) {
      showToast("Silakan salin tautan pada kotak teks.");
    }
  });

  document.getElementById("btn-open-toc").addEventListener("click", openTocDrawer);
  document.getElementById("btn-close-toc").addEventListener("click", closeTocDrawer);
  document.getElementById("toc-backdrop").addEventListener("click", closeTocDrawer);

  document.addEventListener("keydown", (e) => {
    const readerVisible = !document.getElementById("view-reader").classList.contains("hidden");
    if (!readerVisible) return;
    if (e.key === "ArrowRight") goNextSpread();
    else if (e.key === "ArrowLeft") goPrevSpread();
    else if (e.key === "Escape" && state.isFullscreen) exitFullscreenMode(true);
  });

  window.addEventListener("resize", () => {
    const mobileNow = window.innerWidth < 768;
    if (mobileNow !== state.isMobile) {
      state.isMobile = mobileNow;
      if (!mobileNow) setMobileSettingsOpen(false);
      if (state.activeBook) {
        repaginatePreservingPosition();
        renderTocDrawer();
        renderBookSpread("none");
      }
    }
  });

  preventMobilePullToRefresh();
  initTouchAndEdgeNavigation();
}

window.addEventListener("DOMContentLoaded", () => {
  const sourceEl = document.getElementById("apps-script-source");
  const textareaEl = document.getElementById("gas-script-textarea");
  if (sourceEl && textareaEl) {
    textareaEl.value = sourceEl.textContent.trim();
  }

  loadPersistedState();
  applyReaderPrefs(false);
  initEventListeners();
  loadBooksCatalog(false);
});
