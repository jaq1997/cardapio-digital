/* ==========================================================================
   LOJA ENGINE — VERSÃO OTIMIZADA E COMPLETA (WHITE-LABEL NEUTRO)
   ========================================================================== */

let WPP_NUMERO = '';
let catalogData = [];
let categories = [];
let activeCategory = 'todos';
let currentSearchQuery = '';
function normalizeCategoryNames(value) {
  if (Array.isArray(value)) {
    return value.map(v => String(v || '').trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(',').map(v => v.trim()).filter(Boolean);
  }
  return [];
}

function getProductCategoryNames(product) {
  const values = normalizeCategoryNames(product?.categorias);
  const names = values.length ? values : normalizeCategoryNames(product?.categoria);
  return names.map(value => categories.find(c => String(c.id) === value)?.name || value);
}

function productMatchesCategory(product, targetName) {
  const names = getProductCategoryNames(product).map(name => String(name).toLowerCase().trim());
  const target = String(targetName || '').toLowerCase().trim();
  return names.includes(target);
}

async function initLojaEngine() {
  await applyDynamicBranding();
  await loadCatalogData();
  await loadAndRenderDrawerCategories();
  renderCatalog();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLojaEngine);
} else {
  initLojaEngine();
}

/* -------------------------------------------------------------------------
   1. BRANDING DINÂMICO
------------------------------------------------------------------------- */
async function applyDynamicBranding() {
  try {
    let cfg = null;
    if (window.DbService) {
      cfg = await DbService.getBranding();
    }
    if (!cfg) {
      const saved = localStorage.getItem(STORAGE_KEY_BRANDING);
      if (saved) { try { cfg = JSON.parse(saved); } catch(e) {} }
    }
    if (!cfg && typeof defaultBranding !== 'undefined') {
      cfg = defaultBranding;
    }

    if (cfg) {
      if (cfg.wppNumber) {
        let cleanNum = String(cfg.wppNumber).replace(/\D/g, '');
        if (cleanNum.length >= 10 && cleanNum.length <= 11) {
          cleanNum = '55' + cleanNum;
        }
        WPP_NUMERO = cleanNum;

        const floatBtn = document.getElementById('floatWppBtn') || document.querySelector('.floating-wpp-btn') || document.querySelector('a[href*="wa.me"]');
        if (floatBtn) {
          const textMsg = encodeURIComponent("Olá! Vim pelo site e queria tirar uma dúvida.");
          floatBtn.href = `https://wa.me/${cleanNum}?text=${textMsg}`;
          floatBtn.target = "_blank";
        }
      }
      if (cfg.storeName) {
        const logoText = document.getElementById('headerLogoText');
        if (logoText) {
          logoText.textContent = cfg.storeName;
        }
        const footerTitle = document.getElementById('footerStoreTitle') || document.querySelector('.footer-title');
        if (footerTitle) {
          footerTitle.innerText = cfg.storeName.toUpperCase();
        }
        document.title = `${cfg.storeName}${cfg.storeSub ? ' — ' + cfg.storeSub : ''}`;
      }
      document.getElementById('footerAddressText').textContent = cfg.storeAddress || 'Atendimento online';
      document.getElementById('footerHoursText').textContent = cfg.storeHours || 'Consulte os horários disponíveis na agenda';
      if (cfg.storeSub) {
        const footerSub = document.getElementById('footerStoreSub');
        if (footerSub) {
          footerSub.innerText = cfg.storeSub;
        }
      }

      const banner = document.querySelector('.ph-hero-section');
      const desktop = cfg.bannerDeskUrl?.trim();
      const mobile = cfg.bannerMobUrl?.trim();
      if (banner && (desktop || mobile)) {
        const picture = document.createElement('picture');
        const source = document.createElement('source');
        source.media = '(max-width: 768px)';
        source.srcset = mobile || desktop;
        const image = new Image();
        image.alt = '';
        image.onload = () => { banner.hidden = false; };
        image.onerror = () => { banner.hidden = true; };
        picture.append(source, image);
        banner.replaceChildren(picture);
        image.src = desktop || mobile;
      }
    }
  } catch (e) {
    console.warn('[Loja] Erro ao carregar branding:', e);
  }
}

/* -------------------------------------------------------------------------
   2. CARREGAMENTO DOS SERVIÇOS E CATEGORIAS
------------------------------------------------------------------------- */
async function loadCatalogData() {
  let loadedProducts = [];

  if (window.DbService) {
    try {
      const products = await DbService.getProducts();
      if (products && Array.isArray(products)) {
        loadedProducts = products;
      }
    } catch(e) { console.warn('[Loja] Erro ao carregar produtos do Supabase:', e); }
  }

  catalogData = loadedProducts;
}

async function loadAndRenderDrawerCategories() {
  let dbCats = [];
  if (window.DbService) {
    try {
      const remote = await DbService.getCategories();
      if (remote && Array.isArray(remote)) dbCats = remote;
    } catch(e) {}
  }

  if ((!dbCats || dbCats.length === 0)) {
    const saved = localStorage.getItem(STORAGE_KEY_CATEGORIES);
    if (saved) { try { dbCats = JSON.parse(saved); } catch(e) {} }
  }

  const allCatNamesMap = new Map();

  // 1. Adiciona as categorias cadastradas no Admin (mesmo que estejam sem produtos no momento)
  if (dbCats && dbCats.length > 0) {
    dbCats.forEach(c => {
      if (c && c.name) {
        allCatNamesMap.set(c.name.trim().toLowerCase(), {
          id: c.id || c.name,
          name: c.name.trim(),
          active: c.active !== false
        });
      }
    });
  }

  // Resolva IDs pelas categorias da loja antes de incluir nomes avulsos.
  categories = Array.from(allCatNamesMap.values());
  for (const product of catalogData) {
    for (const name of getProductCategoryNames(product)) {
      const key = name.toLowerCase();
      if (key !== 'outros' && !allCatNamesMap.has(key)) {
        allCatNamesMap.set(key, { id: name, name, active: true });
      }
    }
  }

  categories = Array.from(allCatNamesMap.values());

  // Remove categorias legadas de teste se houver no cache local
  categories = (categories || []).filter(c => c.name && !['Promoções', 'café da manhã', 'Pratos Principais', 'Sobremesas'].includes(c.name));

  const container = document.getElementById('drawerCategoryListContainer') || document.getElementById('drawerCategoriesList');
  if (container) {
    let html = `<div style="font-size: 0.75rem; font-weight: 700; color: var(--gold); margin-bottom: 8px; text-transform: uppercase;">SERVIÇOS</div>`;
    html += `<button class="drawer-cat-item ${activeCategory === 'todos' ? 'active' : ''}" onclick="selectDrawerCategory('todos')">TODOS OS SERVIÇOS</button>`;

    if (categories && categories.length > 0) {
      const activeCats = categories.filter(c => c.active !== false);
      activeCats.forEach(cat => {
        const isAct = (activeCategory === cat.name || activeCategory === cat.id);
        html += `
          <button class="drawer-cat-item ${isAct ? 'active' : ''}" onclick="selectDrawerCategory('${cat.name}')">
            ${cat.name.toUpperCase()}
          </button>
        `;
      });
    }

    container.innerHTML = html;
  }

  // Renderiza a barra de cards visuais de categorias no topo
  const topNavContainer = document.getElementById('categoriesTabContainer');
  if (topNavContainer) {
    let topHtml = `<button class="ph-cat-card ${activeCategory === 'todos' ? 'active' : ''}" onclick="selectDrawerCategory('todos')">TODOS OS SERVIÇOS</button>`;
    if (categories && categories.length > 0) {
      const activeCats = categories.filter(c => c.active !== false);
      activeCats.forEach(cat => {
        const isAct = (activeCategory === cat.name || activeCategory === cat.id);
        topHtml += `<button class="ph-cat-card ${isAct ? 'active' : ''}" onclick="selectDrawerCategory('${cat.name}')">${cat.name.toUpperCase()}</button>`;
      });
    }
    topNavContainer.innerHTML = topHtml;
  }
}

function handleSearch(query) {
  currentSearchQuery = String(query || '').trim();
  renderCatalog();
}

function selectDrawerCategory(catId) {
  activeCategory = catId;
  const catTitleSpan = document.getElementById('catalogCategoryName');
  if (catTitleSpan) {
    catTitleSpan.innerText = (catId === 'todos') ? 'TODOS OS SERVIÇOS' : catId.toUpperCase();
  }
  renderCatalog();
  loadAndRenderDrawerCategories();
  toggleMobileDrawer(false);
}

function toggleMobileDrawer(open) {
  const overlay = document.getElementById('drawerOverlay');
  const card = document.getElementById('drawerCard');
  const legacyDrawer = document.getElementById('mobileDrawer');

  if (open === undefined) {
    if (overlay) open = !overlay.classList.contains('active');
  }

  if (overlay) {
    if (open) overlay.classList.add('active');
    else overlay.classList.remove('active');
  }
  if (card) {
    if (open) card.classList.add('active');
    else card.classList.remove('active');
  }
  if (legacyDrawer) {
    if (open) legacyDrawer.classList.add('active');
    else legacyDrawer.classList.remove('active');
  }
}
