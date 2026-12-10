/* ==========================================================================
   DB SERVICE — Camada de abstração de dados (Multi-Tenant com ISOLAMENTO TOTAL por store_id)
   Versão: 2.1 (Varejo, Moda e Segurança Multi-Tenant Blindada)
   ========================================================================== */

window.DbService = (function () {

  const isReady = () => window.SUPABASE_READY && window.db;

  const getStoreId = () => {
    if (typeof window !== 'undefined' && window.CURRENT_STORE_ID && window.CURRENT_STORE_ID !== 'default') {
      return window.CURRENT_STORE_ID;
    }
    if (typeof CURRENT_STORE_ID !== 'undefined' && CURRENT_STORE_ID && CURRENT_STORE_ID !== 'default') {
      return CURRENT_STORE_ID;
    }
    const active = localStorage.getItem('active_store_id');
    if (active) return active;
    return 'default';
  };

  function getStorageKey(baseKey) {
    return `${baseKey}_${getStoreId()}`;
  }

  function _safeSetStorage(baseKey, value) {
    try {
      localStorage.setItem(getStorageKey(baseKey), typeof value === 'string' ? value : JSON.stringify(value));
    } catch (e) {}
  }

  function _safeGetStorage(baseKey) {
    try {
      const raw = localStorage.getItem(getStorageKey(baseKey));
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  /* -------------------------------------------------------------------------
     BRANDING / IDENTIDADE VISUAL
  ------------------------------------------------------------------------- */
  async function getBranding() {
    const storeId = getStoreId();
    const cached = _safeGetStorage(STORAGE_KEY_BRANDING);

    if (isReady() && storeId && storeId !== 'default') {
      try {
        let { data, error } = await window.db
          .from('store_branding')
          .select('*')
          .eq('store_id', storeId)
          .maybeSingle();

        // Isolamento estrito: NUNCA faz fallback para outra loja
        if (!error && data) {
          const res = {
            storeName:      data.store_name      || cached?.storeName      || (typeof defaultBranding !== 'undefined' ? defaultBranding.storeName : 'Minha Loja'),
            storeSub:       data.store_sub       || cached?.storeSub       || '',
            wppNumber:      data.wpp_number      || cached?.wppNumber      || '',
            frete:          data.frete           !== undefined ? data.frete : (cached?.frete || 5.00),
            primaryColor:   data.primary_color   || cached?.primaryColor   || '#18181B',
            darkColor:      data.dark_color      || cached?.darkColor      || '#09090B',
            btnTextColor:   data.btn_text_color  || cached?.btnTextColor   || '#FFFFFF',
            accentColor:    data.accent_color    || cached?.accentColor    || '#6344F5',
            badgeBgColor:   data.badge_bg_color  || cached?.badgeBgColor   || '#F1EEFE',
            searchBgColor:  data.search_bg_color || cached?.searchBgColor  || '#F3F4F6',
            headerBgColor:  data.header_bg_color || cached?.headerBgColor  || '#FFFFFF',
            useDarkMode:    data.use_dark_mode   || cached?.useDarkMode    || false,
            logoUrl:        data.logo_url        || cached?.logoUrl        || '',
            bannerDeskUrl:  data.banner_desk_url || cached?.bannerDeskUrl  || '',
            bannerMobUrl:   data.banner_mob_url  || cached?.bannerMobUrl   || '',
            coverageCities: data.coverage_cities || cached?.coverageCities || '',
            storeAddress:   data.store_address   || cached?.storeAddress   || '',
            storeHours:     data.store_hours     || cached?.storeHours     || '',
            status:         data.status          || 'active',
            storeType:      data.store_type      || 'varejo',
          };
          _safeSetStorage(STORAGE_KEY_BRANDING, res);
          try { localStorage.setItem('ptd_store_branding', JSON.stringify(res)); } catch(e){}
          return res;
        }
      } catch(e) {
        console.warn('[DbService] Erro ao carregar branding do Supabase:', e);
      }
    }
    return cached || { ...(typeof defaultBranding !== 'undefined' ? defaultBranding : {}) };
  }

  async function saveBranding(branding) {
    const storeId = getStoreId();
    _safeSetStorage(STORAGE_KEY_BRANDING, branding);
    try {
      localStorage.setItem('ptd_store_branding', JSON.stringify(branding));
    } catch(e) {
      console.warn('[DbService] Quota de localStorage excedida.');
    }

    if (!isReady() || !storeId || storeId === 'default') return;

    const payload = {
      store_id:         storeId,
      store_name:       branding.storeName      || '',
      store_sub:        branding.storeSub       || '',
      wpp_number:       branding.wppNumber      || '',
      frete:            branding.frete          !== undefined ? branding.frete : 5.00,
      primary_color:    branding.primaryColor   || '#18181B',
      dark_color:       branding.darkColor      || '#09090B',
      btn_text_color:   branding.btnTextColor   || '#FFFFFF',
      accent_color:     branding.accentColor    || '#6344F5',
      badge_bg_color:   branding.badgeBgColor   || '#F1EEFE',
      search_bg_color:  branding.searchBgColor  || '#F3F4F6',
      header_bg_color:  branding.headerBgColor  || '#FFFFFF',
      use_dark_mode:    branding.useDarkMode    || false,
      logo_url:         branding.logoUrl        || '',
      banner_desk_url:  branding.bannerDeskUrl  || '',
      banner_mob_url:   branding.bannerMobUrl   || '',
      coverage_cities:  branding.coverageCities || '',
      store_address:    branding.storeAddress   || '',
      store_hours:      branding.storeHours     || '',
      status:           branding.status         || 'active',
      store_type:       branding.storeType      || 'varejo',
      updated_at:       new Date().toISOString(),
    };

    let { error } = await window.db.from('store_branding').upsert(payload, { onConflict: 'store_id' });
    if (error) {
      // Fallback defensivo caso colunas novas ainda não existam no schema Supabase
      const legacyPayload = { ...payload };
      delete legacyPayload.btn_text_color;
      delete legacyPayload.accent_color;
      delete legacyPayload.badge_bg_color;
      delete legacyPayload.search_bg_color;
      delete legacyPayload.header_bg_color;
      delete legacyPayload.use_dark_mode;
      delete legacyPayload.status;
      delete legacyPayload.store_type;
      
      await window.db.from('store_branding').upsert(legacyPayload, { onConflict: 'store_id' });
    }
  }

  /* -------------------------------------------------------------------------
     PRODUTOS
  ------------------------------------------------------------------------- */
  function normalizeCategoryValues(value) {
    if (Array.isArray(value)) {
      return value.map(v => String(v || '').trim()).filter(Boolean);
    }
    if (typeof value === 'string') {
      return value.split(',').map(v => v.trim()).filter(Boolean);
    }
    return [];
  }

  function serializeCategoryValue(value) {
    return normalizeCategoryValues(value).join(', ');
  }

  function normalizeProductRecord(product) {
    const categories = normalizeCategoryValues(product.categorias || product.categoria);
    const categoryText = serializeCategoryValue(categories) || 'outros';
    let variants = product.variantes || [];
    if (typeof variants === 'string') {
      try { variants = JSON.parse(variants); } catch (e) { variants = []; }
    }
    let images = product.imagens || [];
    if (typeof images === 'string') {
      try { images = JSON.parse(images); } catch (e) { images = []; }
    }
    const precoPadrao = parseFloat(product.preco !== undefined && product.preco !== null ? product.preco : (product.preco_grande || 0)) || 0;

    return {
      ...product,
      preco: precoPadrao,
      preco_grande: precoPadrao,
      categoria: categoryText,
      categorias: categories,
      variantes: Array.isArray(variants) ? variants : [],
      imagens: Array.isArray(images) ? images : [],
      tamanhos: Array.isArray(product.tamanhos) ? product.tamanhos : (typeof product.tamanhos === 'string' ? product.tamanhos.split(',').map(s => s.trim()).filter(Boolean) : []),
      cores: Array.isArray(product.cores) ? product.cores : (typeof product.cores === 'string' ? product.cores.split(',').map(s => s.trim()).filter(Boolean) : []),
    };
  }

  async function getProducts() {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      try {
        let { data, error } = await window.db
          .from('store_products')
          .select('*')
          .eq('store_id', storeId)
          .order('position', { ascending: true });

        // Isolamento estrito: NUNCA executa retry sem filtro para não vazar produtos de outros
        if (!error && Array.isArray(data)) {
          const normalizedList = data.map(normalizeProductRecord);
          _safeSetStorage(STORAGE_KEY_PRODUCTS, normalizedList);
          try { localStorage.setItem('ptd_store_products', JSON.stringify(normalizedList)); } catch(e){}
          return normalizedList;
        }
      } catch(e) {
        console.warn('[DbService] Erro ao carregar produtos do Supabase:', e);
      }
    }
    const cached = _safeGetStorage(STORAGE_KEY_PRODUCTS);
    return (cached && cached.length > 0) ? cached.map(normalizeProductRecord) : [];
  }

  async function upsertProduct(product) {
    const storeId = getStoreId();
    if (!storeId || storeId === 'default') {
      console.warn('[DbService] Impossível salvar produto sem store_id definido.');
      return;
    }

    if (isReady()) {
      const selectedCategories = normalizeCategoryValues(product.categorias || product.categoria);
      const categoryText = serializeCategoryValue(selectedCategories) || 'outros';
      const precoFinal = parseFloat(product.preco !== undefined && product.preco !== null ? product.preco : (product.preco_grande || 0)) || 0;

      const payload = {
        id:            product.id,
        store_id:      storeId,
        nome:          product.nome           || '',
        categoria:     categoryText,
        descricao:     product.descricao      || '',
        preco:         precoFinal,
        preco_promocional: product.preco_promocional ? parseFloat(product.preco_promocional) : null,
        preco_broto:   product.preco_broto    || 0,
        preco_media:   product.preco_media    || 0,
        preco_grande:  precoFinal,
        preco_gigante: product.preco_gigante  || 0,
        badge:         product.badge          || '',
        img_url:       product.img_url        || '',
        status:        product.status         || 'ativo',
        adicionais:    product.adicionais     || [],
        sku:           product.sku            || '',
        estoque:       Number.isFinite(Number(product.estoque)) ? Math.max(0, parseInt(product.estoque, 10)) : 0,
        tamanhos:      Array.isArray(product.tamanhos) ? product.tamanhos : [],
        cores:         Array.isArray(product.cores) ? product.cores : [],
        variantes:     Array.isArray(product.variantes) ? product.variantes : [],
        imagens:       Array.isArray(product.imagens) ? product.imagens : [],
        position:      product.position || 0,
        updated_at:    new Date().toISOString(),
      };

      // CORREÇÃO CRÍTICA: onConflict é 'id', para permitir múltiplos produtos por loja
      let { error } = await window.db.from('store_products').upsert(payload, { onConflict: 'id' });

      if (error) {
        // Fallback defensivo removendo colunas que podem não estar criadas ainda no SQL
        const fallbackPayload = { ...payload };
        delete fallbackPayload.preco;
        delete fallbackPayload.preco_promocional;
        delete fallbackPayload.sku;
        delete fallbackPayload.estoque;
        delete fallbackPayload.tamanhos;
        delete fallbackPayload.cores;
        delete fallbackPayload.variantes;
        delete fallbackPayload.imagens;
        delete fallbackPayload.adicionais;

        await window.db.from('store_products').upsert(fallbackPayload, { onConflict: 'id' });
      }
    }
    _syncProductsToLocalStorage();
  }

  async function deleteProduct(id) {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      await window.db.from('store_products').delete().eq('id', id).eq('store_id', storeId);
    }
    _syncProductsToLocalStorage();
  }

  function _syncProductsToLocalStorage() {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      window.db.from('store_products').select('*').eq('store_id', storeId).order('position').then(({ data, error }) => {
        if (!error && Array.isArray(data)) {
          _safeSetStorage(STORAGE_KEY_PRODUCTS, data.map(normalizeProductRecord));
        }
      });
    }
  }

  /* -------------------------------------------------------------------------
     CATEGORIAS
  ------------------------------------------------------------------------- */
  async function getCategories() {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      try {
        let { data, error } = await window.db
          .from('store_categories')
          .select('*')
          .eq('store_id', storeId)
          .order('position', { ascending: true });

        // Isolamento estrito: NUNCA executa retry sem filtro
        if (!error && Array.isArray(data)) {
          _safeSetStorage(STORAGE_KEY_CATEGORIES, data);
          try { localStorage.setItem('ptd_store_categories', JSON.stringify(data)); } catch(e){}
          return data;
        }
      } catch(e) {}
    }
    const cached = _safeGetStorage(STORAGE_KEY_CATEGORIES);
    return Array.isArray(cached) ? cached : [];
  }

  async function upsertCategory(cat) {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      try {
        const payload = {
          id:       cat.id || ('cat-' + Date.now()),
          store_id: storeId,
          name:     cat.name || '',
          active:   cat.active !== false,
          position: cat.position || 0,
        };
        // CORREÇÃO CRÍTICA: onConflict é 'id'
        await window.db.from('store_categories').upsert(payload, { onConflict: 'id' });
      } catch(e) {}
    }

    let existing = _safeGetStorage(STORAGE_KEY_CATEGORIES) || [];
    const idx = existing.findIndex(c => String(c.id) === String(cat.id));
    if (idx >= 0) {
      existing[idx] = { ...existing[idx], ...cat };
    } else {
      existing.push(cat);
    }
    _safeSetStorage(STORAGE_KEY_CATEGORIES, existing);
    return existing;
  }

  async function deleteCategory(id) {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      try {
        await window.db.from('store_categories').delete().eq('id', id).eq('store_id', storeId);
      } catch(e) {}
    }
    let existing = _safeGetStorage(STORAGE_KEY_CATEGORIES) || [];
    existing = existing.filter(c => String(c.id) !== String(id));
    _safeSetStorage(STORAGE_KEY_CATEGORIES, existing);
    return existing;
  }

  /* -------------------------------------------------------------------------
     ZONAS DE ENTREGA
  ------------------------------------------------------------------------- */
  async function getDeliveryZones() {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      try {
        let { data, error } = await window.db
          .from('store_delivery_zones')
          .select('*')
          .eq('store_id', storeId)
          .order('position', { ascending: true });

        // Isolamento estrito: SEM retry irrestrito
        if (!error && Array.isArray(data)) {
          _safeSetStorage(STORAGE_KEY_DELIVERY_ZONES, data);
          return data;
        }
      } catch(e) {}
    }
    const cached = _safeGetStorage(STORAGE_KEY_DELIVERY_ZONES);
    return Array.isArray(cached) ? cached : (typeof defaultDeliveryZones !== 'undefined' ? defaultDeliveryZones : []);
  }

  async function upsertDeliveryZone(zone) {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      const payload = {
        id:       zone.id,
        store_id: storeId,
        name:     zone.name  || '',
        price:    zone.price || 0,
        position: zone.position || 0,
      };
      // CORREÇÃO CRÍTICA: onConflict é 'id'
      await window.db.from('store_delivery_zones').upsert(payload, { onConflict: 'id' });
    }
    const zones = await getDeliveryZones();
    _safeSetStorage(STORAGE_KEY_DELIVERY_ZONES, zones);
  }

  async function deleteDeliveryZone(id) {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      await window.db.from('store_delivery_zones').delete().eq('id', id).eq('store_id', storeId);
    }
    const zones = await getDeliveryZones();
    _safeSetStorage(STORAGE_KEY_DELIVERY_ZONES, zones);
  }

  /* -------------------------------------------------------------------------
     CUPONS
  ------------------------------------------------------------------------- */
  async function getCoupons() {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      try {
        let { data, error } = await window.db
          .from('store_coupons')
          .select('*')
          .eq('store_id', storeId)
          .order('created_at', { ascending: false });

        // Isolamento estrito: SEM retry irrestrito
        if (!error && Array.isArray(data)) {
          _safeSetStorage(STORAGE_KEY_COUPONS, data);
          return data;
        }
      } catch(e) {}
    }
    const cached = _safeGetStorage(STORAGE_KEY_COUPONS);
    return Array.isArray(cached) ? cached : [];
  }

  async function upsertCoupon(coupon) {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      const payload = {
        id:         coupon.id,
        store_id:   storeId,
        code:       (coupon.code || '').toUpperCase(),
        type:       coupon.type       || 'fixed',
        value:      coupon.value      || 0,
        min_order:  coupon.minOrder   || coupon.min_order || 0,
        active:     coupon.active !== false,
        expires_at: coupon.expiresAt  || coupon.expires_at || null,
      };
      // CORREÇÃO CRÍTICA: onConflict é 'id'
      await window.db.from('store_coupons').upsert(payload, { onConflict: 'id' });
    }
    const coupons = await getCoupons();
    _safeSetStorage(STORAGE_KEY_COUPONS, coupons);
  }

  async function deleteCoupon(id) {
    const storeId = getStoreId();
    if (isReady() && storeId && storeId !== 'default') {
      await window.db.from('store_coupons').delete().eq('id', id).eq('store_id', storeId);
    }
    const coupons = await getCoupons();
    _safeSetStorage(STORAGE_KEY_COUPONS, coupons);
  }

  return {
    getBranding,
    saveBranding,
    getProducts,
    upsertProduct,
    deleteProduct,
    getCategories,
    upsertCategory,
    deleteCategory,
    getDeliveryZones,
    upsertDeliveryZone,
    deleteDeliveryZone,
    getCoupons,
    upsertCoupon,
    deleteCoupon,
  };

})();
