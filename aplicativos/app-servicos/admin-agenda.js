(async () => {
  const owner = await AUTH.start();
  if (!owner) return;

  const byId = id => document.getElementById(id);
  const list = byId('list');
  const feedback = byId('feedback');
  const filters = document.querySelectorAll('.filters button');
  const statusNames = { pendente: 'Pendente', confirmado: 'Confirmado', cancelado: 'Cancelado', concluido: 'Concluído' };
  const formatter = (options, locale = 'pt-BR') => new Intl.DateTimeFormat(locale, {
    timeZone: 'America/Sao_Paulo', ...options
  });
  const dayKey = formatter({ year: 'numeric', month: '2-digit', day: '2-digit' }, 'sv-SE');
  const dayTitle = formatter({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = formatter({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const date = formatter({ day: '2-digit', month: '2-digit', year: 'numeric' });
  const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const pageSize = 30;
  let filter = 'next';
  let offset = 0;
  let lastDay = '';
  let busy = false;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function whatsapp(row, start) {
    let phone = row.customer_phone.replace(/\D/g, '').replace(/^0+/, '');
    if (phone.length === 10 || phone.length === 11) phone = '55' + phone;
    if (!/^55\d{10,11}$/.test(phone)) return element('p', 'Confira o número de WhatsApp.');
    const link = element('a', 'Chamar no WhatsApp', 'whatsapp');
    const message = 'Olá ' + row.customer_name + '! Seu horário de ' + (row.product_name || 'consulta')
      + ' está confirmado para ' + date.format(start) + ' às ' + time.format(start) + '.';
    link.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }

  function card(row, start) {
    const end = new Date(row.fim);
    const article = element('article', null, row.status);
    const top = element('div', null, 'row');
    top.append(element('strong', time.format(start) + ' – ' + time.format(end)),
      element('span', statusNames[row.status], 'badge'));
    const service = element('div', null, 'row service');
    service.append(element('h3', row.product_name || 'Consulta'), element('span', money.format(row.preco)));
    article.append(top, service, element('p', row.customer_name, 'customer'));
    if (row.observacao) article.append(element('p', row.observacao, 'note'));

    const actions = element('div', null, 'actions');
    function action(label, status, style) {
      const button = element('button', label, style);
      button.onclick = () => change(row, status);
      actions.append(button);
    }
    if (row.status === 'pendente') action('Confirmar', 'confirmado', 'primary');
    if (row.status === 'confirmado' && end <= new Date()) action('Concluído', 'concluido', 'primary');
    if (row.status === 'pendente' || row.status === 'confirmado') action('Cancelar', 'cancelado', 'cancel');
    if (row.status !== 'cancelado') actions.append(whatsapp(row, start));
    if (actions.childElementCount) article.append(actions);
    return article;
  }

  function lock(value) {
    busy = value;
    document.querySelectorAll('#appointments button, #agenda').forEach(button => { button.disabled = value; });
  }

  async function change(row, status) {
    if (busy) return;
    if (status === 'cancelado' && !confirm('Cancelar o horário de ' + row.customer_name + ' em '
      + date.format(new Date(row.inicio)) + ' às ' + time.format(new Date(row.inicio)) + '? O horário ficará livre.')) return;
    lock(true);
    feedback.textContent = 'Salvando…';
    try {
      let query = window.db.from('appointments').update({ status })
        .eq('store_id', owner).eq('id', row.id).eq('status', row.status);
      if (status === 'concluido') query = query.lte('fim', new Date().toISOString());
      const { data, error } = await query.select('id');
      if (error) throw error;
      if (data.length !== 1) {
        await load(false, 'O agendamento mudou. Confira a lista atualizada.');
        return;
      }
      await load(false, 'Agendamento ' + statusNames[status].toLowerCase() + '.');
    } catch {
      feedback.textContent = 'Não foi possível salvar. Atualize a lista e tente de novo.';
    } finally {
      lock(false);
    }
  }

  async function load(append = false, message = '') {
    lock(true);
    feedback.textContent = 'Carregando…';
    if (!append) {
      list.replaceChildren();
      offset = 0;
      lastDay = '';
      byId('more').hidden = true;
    }
    try {
      const today = dayKey.format(new Date());
      const midnight = new Date(today + 'T00:00:00-03:00');
      const tomorrow = new Date(midnight.getTime() + 86400000);
      const ascending = filter === 'next' || filter === 'today';
      let query = window.db.from('appointments')
        .select('id,product_name,preco,inicio,fim,customer_name,customer_phone,observacao,status')
        .eq('store_id', owner);
      if (filter === 'cancelled') query = query.eq('status', 'cancelado');
      else {
        query = query.neq('status', 'cancelado');
        if (ascending) query = query.gte('inicio', midnight.toISOString());
        else query = query.lt('inicio', midnight.toISOString());
        if (filter === 'today') query = query.lt('inicio', tomorrow.toISOString());
      }
      const [rows, pending] = await Promise.all([
        query.order('inicio', { ascending }).order('id').range(offset, offset + pageSize),
        window.db.from('appointments').select('id', { count: 'exact', head: true })
          .eq('store_id', owner).eq('status', 'pendente')
      ]);
      if (rows.error || pending.error) throw rows.error || pending.error;
      byId('pending').textContent = pending.count;
      byId('pending').setAttribute('aria-label', pending.count + ' pendentes');
      const page = rows.data.slice(0, pageSize);
      for (const row of page) {
        const start = new Date(row.inicio);
        const key = dayKey.format(start);
        if (lastDay !== key) {
          const title = dayTitle.format(start);
          list.append(element('h2', (key === today ? 'Hoje · ' : '') + title));
          lastDay = key;
        }
        list.append(card(row, start));
      }
      offset += page.length;
      byId('more').hidden = rows.data.length <= pageSize;
      feedback.textContent = [message, offset ? '' : 'Nenhum agendamento neste período.'].filter(Boolean).join(' ');
    } catch {
      byId('pending').textContent = '–';
      feedback.textContent = 'Não foi possível carregar a agenda. Toque em Atualizar para tentar de novo.';
    } finally {
      lock(false);
    }
  }

  for (const button of filters) button.onclick = () => {
    filter = button.value;
    filters.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    load();
  };
  const schedule = setupSchedule(owner, element);
  window.CURRENT_STORE_ID = owner;
  const pages = {
    store: ['branding', setupStore(owner, element)],
    agenda: ['appointments', load],
    services: ['catalog', setupServices(owner, element, money)],
    hours: ['schedule', schedule]
  };
  for (const [tab, [, open]] of Object.entries(pages)) {
    byId(tab).onclick = () => {
      for (const [key, [page]] of Object.entries(pages)) {
        byId(page).hidden = key !== tab;
        byId(key).removeAttribute('aria-current');
      }
      byId(tab).setAttribute('aria-current', 'page');
      open();
    };
  }
  byId('refresh').onclick = () => load();
  byId('more').onclick = () => load(true);
  await load();
})();
