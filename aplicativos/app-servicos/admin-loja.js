function setupStore(owner, element) {
  const get = id => document.getElementById(id);
  const form = get('storeForm');
  const fields = form.elements;
  const group = form.querySelector('fieldset');
  const result = get('storeResult');
  const loading = get('storeLoading');
  const images = [];
  const textKeys = ['sobreTitulo', 'sobreTexto', 'storeName', 'storeSub', 'wppNumber',
    'storeAddress', 'storeHours', 'primaryColor', 'accentColor'];
  let timer;
  let busy = false;
  let original;
  const initialText = {};

  function message(text) {
    clearTimeout(timer);
    result.textContent = text;
  }

  function updateCount() {
    get('bioCount').textContent = fields.sobreTexto.value.length + ' / 800';
  }
  fields.sobreTexto.oninput = updateCount;
  fields.wppNumber.oninput = () => {
    fields.wppNumber.value = fields.wppNumber.value.replace(/\D/g, '');
  };

  function picker(container, key, label) {
    const profile = container === 'profileImages';
    const box = element('section');
    box.dataset.image = key;
    const preview = element('img');
    preview.alt = label;
    const file = element('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.hidden = true;
    const actions = element('div', null, 'actions');
    const choose = element('button', 'Enviar imagem');
    const remove = element('button', 'Remover');
    choose.type = remove.type = 'button';
    choose.setAttribute('aria-label', 'Enviar imagem — ' + label);
    remove.setAttribute('aria-label', 'Remover — ' + label);
    actions.append(choose, remove);
    box.append(element('h2', label), preview, file, actions);
    get(container).append(box);

    let pending = '';
    let url = '';
    function show(value) {
      preview.hidden = remove.hidden = !value;
      if (value) preview.src = value;
      else preview.removeAttribute('src');
    }
    function reset(value) {
      url = DbService.imageUrl(value);
      pending = '';
      show(url);
    }
    choose.onclick = () => file.click();
    remove.onclick = () => reset('');
    file.onchange = async () => {
      const selected = file.files[0];
      if (!selected) return;
      file.value = '';
      group.disabled = true;
      message('');
      try {
        pending = await compressImageFile(selected, key === 'sobreFotoUrl' ? 900 : 1400, 0.85, profile ? 'image/jpeg' : undefined);
        show(pending);
      } catch {
        message('Não foi possível abrir a imagem. Escolha outra.');
      } finally {
        group.disabled = false;
      }
    };

    async function upload() {
      if (!pending) return url;
      reset(await uploadAdminImage(pending, key, owner));
      return url;
    }
    images.push({ key, reset, upload });
  }

  picker('profileImages', 'sobreFotoUrl', 'Sua foto');
  picker('profileImages', 'sobreCapaUrl', 'Imagem de capa (opcional)');
  picker('storeImages', 'logoUrl', 'Logo');
  picker('storeImages', 'bannerDeskUrl', 'Banner do computador');
  picker('storeImages', 'bannerMobUrl', 'Banner do celular');

  form.onsubmit = async event => {
    event.preventDefault();
    if (group.disabled || !original) return;
    group.disabled = true;
    message('Salvando…');
    let uploading = true;
    try {
      const changes = {};
      for (const key of textKeys) {
        const value = key === 'sobreTexto' ? fields[key].value : fields[key].value.trim();
        if (value !== initialText[key]) changes[key] = value;
      }
      for (const { key, upload } of images) {
        const url = await upload();
        if (url !== DbService.imageUrl(original[key])) changes[key] = url;
      }
      uploading = false;
      await DbService.saveBranding(changes);
      Object.assign(original, changes);
      for (const key of textKeys) initialText[key] = fields[key].value;
      message('Alterações salvas!');
      timer = setTimeout(() => message(''), 3000);
    } catch (error) {
      message(error instanceof UploadNotice ? error.message : uploading ? photoUploadError
        : 'Não foi possível salvar. Confira sua conexão e tente de novo.');
    } finally {
      group.disabled = false;
    }
  };

  return async function openStore() {
    if (busy || original) return;
    busy = true;
    loading.textContent = 'Carregando…';
    try {
      const data = await DbService.getBranding({ strict: true });
      for (const key of textKeys) {
        fields[key].value = data[key] || defaultBranding[key] || '';
        initialText[key] = fields[key].value;
      }
      for (const image of images) image.reset(data[image.key]);
      original = data;
      updateCount();
      loading.textContent = '';
      form.hidden = false;
    } catch {
      loading.textContent = 'Não foi possível carregar. Toque em Minha loja para tentar de novo.';
    } finally {
      busy = false;
    }
  };
}
