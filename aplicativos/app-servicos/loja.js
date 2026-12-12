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
function renderProfile(cfg) {
  const get = id => document.getElementById(id);
  const name = cfg.sobreTitulo?.trim() || cfg.storeName?.trim() || 'Minha loja';
  get('profileName').textContent = name;
  get('profileInitial').textContent = Array.from(name)[0].toLocaleUpperCase('pt-BR');
  get('profileSub').textContent = cfg.storeSub || '';
  for (const [id, value] of [['profileCover', cfg.sobreCapaUrl], ['profilePhoto', cfg.sobreFotoUrl]]) {
    const image = get(id);
    const url = DbService.imageUrl(value);
    image.hidden = true;
    image.onload = () => { image.hidden = false; };
    image.onerror = () => { image.hidden = true; };
    if (url) image.src = url;
    else image.removeAttribute('src');
  }

  const bio = get('profileBio');
  const toggle = get('profileToggle');
  bio.textContent = cfg.sobreTexto || '';
  get('profile').hidden = false;
  function measure() {
    const expanded = bio.classList.contains('expanded');
    bio.classList.remove('expanded');
    toggle.hidden = bio.scrollHeight <= bio.clientHeight + 1;
    bio.classList.toggle('expanded', expanded && !toggle.hidden);
    toggle.setAttribute('aria-expanded', String(bio.classList.contains('expanded')));
    toggle.textContent = bio.classList.contains('expanded') ? 'Ler menos' : 'Ler mais';
  }
  toggle.onclick = () => {
    bio.classList.toggle('expanded');
    measure();
  };
  measure();
  window.addEventListener('resize', measure);
  document.fonts?.ready.then(measure);
}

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
      document.getElementById('drawerStoreTitle').textContent = cfg.storeName?.toUpperCase() || 'MINHA LOJA';
      if (cfg.storeName) {
        const logoText = document.getElementById('headerLogoText');
        if (logoText) {
          logoText.textContent = cfg.storeName;
        }
        const footerTitle = document.getElementById('footerStoreTitle') || document.querySelector('.footer-title');
        if (footerTitle) {
          footerTitle.textContent = cfg.storeName.toUpperCase();
        }
        document.title = `${cfg.storeName}${cfg.storeSub ? ' — ' + cfg.storeSub : ''}`;
      }
      document.getElementById('footerAddressText').textContent = cfg.storeAddress || 'Atendimento online';
      document.getElementById('footerHoursText').textContent = cfg.storeHours || 'Consulte os horários disponíveis na agenda';
      if (cfg.storeSub) {
        const footerSub = document.getElementById('footerStoreSub');
        if (footerSub) {
          footerSub.textContent = cfg.storeSub;
        }
      }

      renderProfile(cfg);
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

  const drawer = document.getElementById('drawerCategoryListContainer') || document.getElementById('drawerCategoriesList');
  const tabs = document.getElementById('categoriesTabContainer');
  const options = [{ name: 'TODOS OS SERVIÇOS', id: 'todos' }, ...categories.filter(cat => cat.active !== false)];
  for (const container of [drawer, tabs]) {
    if (!container) continue;
    container.replaceChildren();
    if (container === drawer) {
      const heading = document.createElement('div');
      heading.className = 'drawer-category-heading';
      heading.textContent = 'SERVIÇOS';
      container.append(heading);
    }
    for (const cat of options) {
      const button = document.createElement('button');
      button.className = container === drawer ? 'drawer-cat-item' : 'ph-cat-card';
      button.classList.toggle('active', activeCategory === cat.name || activeCategory === cat.id);
      button.textContent = cat.name.toUpperCase();
      button.onclick = () => selectDrawerCategory(cat.id === 'todos' ? 'todos' : cat.name);
      container.append(button);
    }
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
    catTitleSpan.textContent = (catId === 'todos') ? 'TODOS OS SERVIÇOS' : catId.toUpperCase();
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
