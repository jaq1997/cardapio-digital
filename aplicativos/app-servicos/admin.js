class UploadNotice extends Error {}

const photoUploadError = 'Não consegui enviar a foto, tente de novo';

// Apenas neste app. Deixe vazio para usar o envio antigo pelo Apps Script.
const serviceImageBucket = 'app-servicos-fotos';

async function uploadAdminImage(base64, key, owner) {
  const folder = ['sobreFotoUrl', 'sobreCapaUrl', 'servico'].includes(key) ? 'lizzy' : owner;
  const type = /^data:image\/(jpeg|png);base64,/.exec(base64)?.[1];
  if (!type || !/^[a-z0-9_-]+$/.test(folder)) throw new Error(photoUploadError);
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const fileName = key + '-' + id + (type === 'png' ? '.png' : '.jpg');
  if (serviceImageBucket) {
    const bucket = window.db.storage.from(serviceImageBucket);
    const path = owner + '/' + (folder === owner ? 'loja' : folder) + '/' + fileName;
    const bytes = Uint8Array.from(atob(base64.split(',')[1]), char => char.charCodeAt(0));
    const { error } = await bucket.upload(path, bytes, {
      contentType: 'image/' + type, upsert: false
    });
    if (error) {
      if (error.code === 'NoSuchBucket' || /bucket not found/i.test(error.message)) {
        throw new UploadNotice('O espaço para fotos ainda não foi criado no Supabase.');
      }
      throw new Error(photoUploadError);
    }
    const url = DbService.imageUrl(bucket.getPublicUrl(path).data.publicUrl);
    if (!url) throw new Error(photoUploadError);
    return url;
  }

  const local = ['http://127.0.0.1:5500', 'http://localhost:5500'].includes(location.origin);
  const endpoint = local ? 'http://127.0.0.1:5517/upload' : DEFAULT_APPS_SCRIPT_URL;
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      body: JSON.stringify({
        action: 'uploadR2', folder, base64,
        fileName,
        mimeType: 'image/' + type
      })
    });
  } catch (error) {
    if (local) throw new UploadNotice('Abra iniciar-envio.cmd na pasta app-servicos e tente de novo.');
    throw error;
  }
  const data = await response.json();
  if (local && !response.ok) {
    const reasons = {
      LOGIN: 'O Google pediu login. Confira o acesso da implantação do Apps Script.',
      DEPLOYMENT: 'O Google não retornou os dados da imagem. Confira o endereço da implantação.',
      SCRIPT: 'O Apps Script não retornou a foto. Confira a função uploadR2 na versão publicada.',
      NETWORK: 'Não foi possível conectar ao Google. Confira a conexão.',
      SIZE: 'Escolha uma imagem menor.'
    };
    if (Object.hasOwn(reasons, data.code)) throw new UploadNotice(reasons[data.code]);
  }
  if (!response.ok || data.ok !== true || !DbService.imageUrl(data.url)) throw new Error(photoUploadError);
  return data.url;
}

function setupServices(owner, element, money) {
  const get = id => document.getElementById(id);
  const form = get('serviceForm');
  const fields = form.elements;
  const group = form.querySelector('fieldset');
  const list = get('serviceList');
  const notice = get('catalogNotice');
  const errorText = get('serviceError');
  const add = get('newService');
  const file = get('photoFile');
  const preview = get('servicePhoto');
  let rows = [];
  let editing;
  let photo;
  let busy = false;

  function category(row) {
    const name = row?.categoria || 'Tiragens';
    if (name === owner + '-trabalhos' || name === owner + '-trabalhos-espirituais') return 'Trabalhos espirituais';
    if (['Tarot clássico', 'Exu & Pomba Gira', owner + '-tarot', owner + '-exu-pomba', owner + '-tiragens'].includes(name)) return 'Tiragens';
    return name;
  }

  function card(row) {
    const article = element('article');
    const top = element('div', null, 'row');
    if (row.img_url) {
      const image = new Image();
      image.alt = '';
      image.loading = 'lazy';
      image.src = row.img_url;
      top.append(image);
    }
    const active = row.status === 'ativo';
    top.append(element('h3', row.nome), element('span', active ? 'Ativo' : 'Inativo', active ? 'badge ativo' : 'badge'));
    const price = row.preco_grande || 0;
    const request = row.modo_atendimento === 'whatsapp' ? 'Conversa no WhatsApp'
      : 'Escolhe horário no site · ' + (row.duracao_min || 60) + ' min';
    const edit = element('button', 'Editar serviço');
    edit.onclick = () => openForm(row);
    article.append(top, element('p', category(row) + ' · ' + (Number(price) ? money.format(price) : 'Sob consulta')),
      element('p', request, 'muted'), edit);
    return article;
  }

  async function load(message = '') {
    if (busy || !form.hidden) return;
    busy = add.disabled = true;
    list.replaceChildren();
    notice.textContent = 'Carregando…';
    try {
      const { data, error } = await window.db.from('store_products')
        .select('id,nome,descricao,preco_grande,categoria,modo_atendimento,duracao_min,status,img_url,position')
        .eq('store_id', owner).order('position').order('nome');
      if (error) throw error;
      rows = data;
      list.append(...rows.map(card));
      notice.textContent = rows.length ? message : 'Você ainda não cadastrou serviços.';
      add.disabled = false;
    } catch {
      notice.textContent = 'Não foi possível carregar. Toque em Serviços para tentar de novo.';
    } finally {
      busy = false;
    }
  }

  function showPhoto(value) {
    photo = value || '';
    preview.hidden = get('removePhoto').hidden = !photo;
    if (photo) preview.src = photo;
    else preview.removeAttribute('src');
    get('choosePhoto').textContent = photo ? 'Trocar foto' : 'Escolher foto';
  }

  get('choosePhoto').onclick = () => file.click();
  get('removePhoto').onclick = () => showPhoto('');
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.value = '';
    group.disabled = true;
    errorText.textContent = 'Preparando foto…';
    try {
      showPhoto(await compressImageFile(selected, 1200, 0.85, 'image/jpeg'));
      errorText.textContent = '';
    } catch {
      errorText.textContent = 'Não foi possível abrir a foto. Escolha outra.';
    } finally {
      group.disabled = false;
    }
  };

  fields.pedido.onchange = () => {
    fields.minutos.disabled = fields.minutos.parentElement.hidden = fields.pedido.value === 'whatsapp';
  };

  function openForm(row) {
    editing = row;
    form.reset();
    fields.nome.value = row?.nome || '';
    fields.descricao.value = row?.descricao || '';
    fields.categoria.value = category(row);
    fields.pedido.value = row?.modo_atendimento || 'agenda';
    fields.minutos.value = row?.duracao_min || 60;
    fields.pedido.onchange();
    fields.preco.value = row ? Number(row.preco_grande || 0).toFixed(2).replace('.', ',') : '';
    fields.situacao.value = row?.status || 'ativo';
    fields.ordem.value = row?.position ?? Math.max(0, ...rows.map(item => item.position || 0)) + 1;
    showPhoto(row?.img_url);
    notice.textContent = errorText.textContent = '';
    get('catalogTitle').textContent = row ? 'Editar serviço' : 'Novo serviço';
    list.hidden = add.hidden = true;
    form.hidden = false;
    get('catalogTitle').scrollIntoView();
  }

  function closeForm() {
    form.hidden = true;
    list.hidden = add.hidden = false;
    get('catalogTitle').textContent = 'Serviços';
    showPhoto('');
    get('catalogTitle').scrollIntoView();
  }

  add.onclick = () => openForm();
  get('cancelService').onclick = closeForm;
  form.onsubmit = async event => {
    event.preventDefault();
    if (group.disabled) return;
    const nome = fields.nome.value.trim();
    const slug = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!editing && !slug) {
      errorText.textContent = 'Inclua letras ou números no nome.';
      return;
    }
    const values = {
      nome, descricao: fields.descricao.value.trim(), categoria: fields.categoria.value,
      preco_grande: Number(fields.preco.value.replace(',', '.')),
      duracao_min: fields.minutos.disabled ? (editing?.duracao_min || 60) : fields.minutos.valueAsNumber,
      modo_atendimento: fields.pedido.value, status: fields.situacao.value,
      position: fields.ordem.valueAsNumber
    };
    group.disabled = true;
    errorText.textContent = 'Salvando…';
    let uploading = true;
    try {
      if (photo && !DbService.imageUrl(photo)) {
        // Fotos antigas em Base64 são convertidas ao editar o serviço.
        if (photo === editing?.img_url && photo.startsWith('data:image/')) {
          const blob = await (await fetch(photo)).blob();
          photo = await compressImageFile(blob, 1200, 0.85, 'image/jpeg');
        }
        showPhoto(await uploadAdminImage(photo, 'servico', owner));
      }
      values.img_url = photo;
      uploading = false;
      const save = payload => {
        const table = window.db.from('store_products');
        const query = editing
          ? table.update(payload).eq('store_id', owner).eq('id', editing.id)
          : table.insert({ ...payload, store_id: owner, id: owner + '-' + slug });
        return query.select('id').single();
      };
      // Algumas lojas também têm a coluna de preço usada pela vitrine.
      let result = await save({ ...values, preco: values.preco_grande });
      if (result.error?.code === 'PGRST204' && /\bpreco\b/.test(result.error.message)) {
        result = await save(values);
      }
      if (result.error) throw result.error;
      closeForm();
      await load('Serviço salvo.');
    } catch (error) {
      if (uploading) {
        errorText.textContent = error instanceof UploadNotice ? error.message : photoUploadError;
        return;
      }
      errorText.textContent = error.code === '23505' ? 'Já existe um serviço com esse nome. Escolha outro.'
        : 'Não foi possível salvar. Confira os dados e tente de novo.';
    } finally {
      group.disabled = false;
    }
  };
  return load;
}
