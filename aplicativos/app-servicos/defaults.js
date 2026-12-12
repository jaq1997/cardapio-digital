/* Defaults centralizados para admin.js e loja.js */

/* URLs e chaves compartilhadas com a planilha remota */
const DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzB3UaSFxQeE9Wxj6BPuzC00T0k30eiq3EoZfTZgtwXqOCTL9IAuL9YMAytZX3ZyTACzw/exec';
const DEFAULT_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTnWp67Ggx_hVGo4gLXJZtGJZa9ZrmO91sLF3cmzPqLOpgRhY-VdkWk3UyX5-eILluZJNxRIL4RdcRk/pub?output=csv';
const BASE_URL_FOTOS = 'https://pub-67111bf9eee943e3aeaf4b493b4dd034.r2.dev/';

const STORAGE_KEY_BRANDING       = 'ptd_store_branding';
const STORAGE_KEY_PRODUCTS       = 'ptd_store_products';
const STORAGE_KEY_CATEGORIES     = 'ptd_store_categories';
const STORAGE_KEY_DELIVERY_ZONES = 'ptd_delivery_zones';
const STORAGE_KEY_SHEETS_CONFIG  = 'ptd_sheets_config';
const STORAGE_KEY_COUPONS        = 'ptd_store_coupons';

const defaultBranding = {
  storeName: "",
  storeSub: "",
  wppNumber: "",
  frete: 5.00,
  primaryColor: "#18181B",
  btnTextColor: "#FFFFFF",
  accentColor: "#6344F5",
  badgeBgColor: "#F1EEFE",
  darkColor: "#09090B",
  logoUrl: "",
  bannerDeskUrl: "",
  bannerMobUrl: "",
  coverageCities: "",
  storeAddress: "",
  storeHours: ""
};

const defaultDeliveryZones = [
  { id: "z-balcao", name: "Retirada no Balcão (Grátis)", price: 0.00 },
  { id: "z-bairro", name: "Bairros Próximos", price: 5.00 },
  { id: "z-distante", name: "Bairros Mais Distantes", price: 10.00 }
];

const defaultCategories = [
  { id: "novidades", name: "Novidades" },
  { id: "vestuario", name: "Vestuário" },
  { id: "acessorios", name: "Acessórios" }
];

const PLACEHOLDER_PRODUCT_IMG = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 24 24' fill='%23F4F4F6' stroke='%23CCCCCC' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='3' width='18' height='18' rx='3' ry='3'/><circle cx='8.5' cy='8.5' r='1.5'/><polyline points='21 15 16 10 5 21'/></svg>";

const defaultProducts = [];

// Alias usado pelo `loja.js` original
const defaultCatalogData = defaultProducts;

/* Simple Toast + Confirm utilities (available globally)
   showToast(message, type='info', duration=3000)
   showConfirm(message) -> Promise<boolean>
*/
/* Toast + Confirm de Produção (100% fluídos sem bloqueadores nativos de sistema) */
(function(){
  function ensureToastStyle() {
    if (document.getElementById('ptd-toast-styles')) return;
    const style = document.createElement('style');
    style.id = 'ptd-toast-styles';
    style.textContent = `
      .ptd-toast-container {
        position: fixed;
        top: 24px;
        right: 24px;
        z-index: 999999;
        display: flex;
        flex-direction: column;
        gap: 10px;
        pointer-events: none;
      }
      .ptd-toast {
        pointer-events: auto;
        background: #18181B;
        color: #FFFFFF;
        padding: 12px 20px;
        border-radius: 50px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.22);
        font-weight: 600;
        font-size: 0.88rem;
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 260px;
        max-width: 420px;
        transform: translateY(-20px);
        opacity: 0;
        transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        border: 1px solid rgba(255,255,255,0.1);
      }
      .ptd-toast.show {
        transform: translateY(0);
        opacity: 1;
      }
      .ptd-toast.success {
        background: #10B981;
        color: #FFFFFF;
      }
      .ptd-toast.error {
        background: #EF4444;
        color: #FFFFFF;
      }
      .ptd-toast.info {
        background: #6344F5;
        color: #FFFFFF;
      }
    `;
    document.head.appendChild(style);
  }

  function getToastContainer(){
    let c = document.querySelector('.ptd-toast-container');
    if (!c) {
      c = document.createElement('div');
      c.className = 'ptd-toast-container';
      document.body.appendChild(c);
    }
    return c;
  }

  function showToast(message, type='info', duration=3200){
    ensureToastStyle();
    const c = getToastContainer();
    const t = document.createElement('div');
    t.className = `ptd-toast ${type}`;
    
    let icon = 'ℹ️';
    if (type === 'success') icon = '✓';
    if (type === 'error') icon = '✕';

    t.innerHTML = `<span style="font-weight:800; font-size:1rem;">${icon}</span> <span>${message}</span>`;
    c.appendChild(t);

    requestAnimationFrame(() => {
      t.classList.add('show');
    });

    setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => t.remove(), 300);
    }, duration);
    return t;
  }

  function showConfirm(message){
    ensureToastStyle();
    return new Promise(resolve => {
      const backdrop = document.createElement('div'); backdrop.className = 'ptd-confirm-backdrop';
      const card = document.createElement('div'); card.className = 'ptd-confirm-card';
      const text = document.createElement('div'); text.innerText = message;
      const actions = document.createElement('div'); actions.className = 'ptd-confirm-actions';
      const btnCancel = document.createElement('button'); btnCancel.className = 'ptd-confirm-btn ghost'; btnCancel.innerText = 'Cancelar';
      const btnOk = document.createElement('button'); btnOk.className = 'ptd-confirm-btn primary'; btnOk.innerText = 'Confirmar';
      actions.appendChild(btnCancel); actions.appendChild(btnOk);
      card.appendChild(text); card.appendChild(actions); backdrop.appendChild(card); document.body.appendChild(backdrop);

      btnCancel.onclick = () => { backdrop.remove(); resolve(false); };
      btnOk.onclick = () => { backdrop.remove(); resolve(true); };
    });
  }

  window.displaySystemToast = showToast;
  window.showToast = showToast;
  window.showConfirm = showConfirm;

  async function compressImageFile(file, maxWidth = 800, quality = 0.8, format) {
    if (!file?.type.startsWith('image/')) throw new Error('Imagem inválida');
    const image = new Image();
    const source = URL.createObjectURL(file);
    try {
      image.src = source;
      await image.decode();
      const scale = Math.min(1, maxWidth / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d');
      const mime = format || (file.type === 'image/png' ? 'image/png' : 'image/jpeg');
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL(mime, quality);
      if (!result.startsWith('data:image/')) throw new Error('Imagem inválida');
      return result;
    } finally {
      URL.revokeObjectURL(source);
    }
  }

  function cleanupBase64Storage() {
    try {
      const savedProds = localStorage.getItem('ptd_store_products');
      if (savedProds) {
        let prods = JSON.parse(savedProds);
        let modified = false;
        prods = prods.map(p => {
          if (p.img_url && p.img_url.length > 5000 && p.img_url.startsWith('data:image/')) {
            modified = true;
            return { ...p, img_url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80' };
          }
          return p;
        });
        if (modified) {
          localStorage.setItem('ptd_store_products', JSON.stringify(prods));
        }
      }
    } catch(e) {}
  }

  window.compressImageFile = compressImageFile;
  window.cleanupBase64Storage = cleanupBase64Storage;

  try { cleanupBase64Storage(); } catch(e) {}
})();
