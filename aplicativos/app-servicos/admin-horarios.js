function setupSchedule(owner, element) {
  const byId = id => document.getElementById(id);
  const notice = byId('hoursNotice');
  const form = byId('blockForm');
  let kind;
  const { first, last, start, end, reason } = form.elements;
  const zone = { timeZone: 'America/Sao_Paulo' };
  const localDay = new Intl.DateTimeFormat('sv-SE', zone);
  const date = new Intl.DateTimeFormat('pt-BR', zone);
  const time = new Intl.DateTimeFormat('pt-BR', { ...zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const instant = (day, hour = '00:00') => new Date(day + 'T' + hour + '-03:00');
  const dayMs = 86400000;
  const table = name => window.db.from(name);
  let busy = false;
  let showingBlocks = false;

  function report(message) {
    notice.textContent = message;
    if (message && notice.getBoundingClientRect().top < 0) notice.scrollIntoView({ block: 'center' });
  }

  async function run(task, success = '') {
    if (busy) return;
    busy = true;
    byId('schedule').inert = true;
    notice.textContent = success ? 'Salvando…' : 'Carregando…';
    let saved = false;
    try {
      if (task) {
        if (await task() === false) return;
        saved = true;
      }
      if (showingBlocks) await loadBlocks();
      else await loadWeek();
      report(success);
    } catch {
      report(saved ? 'Alteração salva. Toque na aba de novo para ver a lista.' :
        task ? 'Não foi possível salvar. Toque na aba de novo e confira.' :
          'Não foi possível carregar. Toque na aba de novo para tentar novamente.');
    } finally {
      busy = false;
      byId('schedule').inert = false;
    }
  }

  function show(blocks) {
    showingBlocks = blocks;
    byId('weekly').hidden = blocks;
    byId('blocks').hidden = !blocks;
    byId('weeklyTab').setAttribute('aria-pressed', String(!blocks));
    byId('blocksTab').setAttribute('aria-pressed', String(blocks));
    run();
  }
  byId('weeklyTab').onclick = () => show(false);
  byId('blocksTab').onclick = () => show(true);
  function openBlock(type) {
    kind = type;
    form.reset();
    form.hidden = !kind;
    for (const option of document.querySelectorAll('[data-kind]')) {
      option.setAttribute('aria-pressed', String(option.dataset.kind === kind));
    }
    fields();
  }
  for (const option of document.querySelectorAll('[data-kind]')) {
    option.onclick = () => openBlock(kind === option.dataset.kind ? null : option.dataset.kind);
  }

  function fields() {
    first.min = localDay.format(new Date());
    last.min = first.value || first.min;
    byId('dateLabel').textContent = kind === 'period' ? 'Primeiro dia de folga' : 'Dia';
    last.parentElement.hidden = last.disabled = kind !== 'period';
    form.querySelector('.pair').hidden = start.disabled = end.disabled = kind !== 'time';
  }
  first.onchange = fields;
  openBlock(null);

  form.onsubmit = event => {
    event.preventDefault();
    const timed = kind === 'time';
    const from = instant(first.value, timed ? start.value : '00:00');
    const until = timed ? instant(first.value, end.value) :
      new Date(instant(kind === 'period' ? last.value : first.value).getTime() + dayMs);
    if (!(until > from)) return report('O fim precisa ser depois do início.');
    if (until.getTime() <= Date.now()) return report('Esse horário já passou.');
    const row = { store_id: owner, inicio: from.toISOString(), fim: until.toISOString(), motivo: reason.value.trim() };
    run(async () => {
      const { error } = await table('store_blocks').insert(row);
      if (error) throw error;
      openBlock(null);
    }, 'Bloqueio salvo.');
  };

  function blockLabel(row) {
    const a = new Date(row.inicio), b = new Date(row.fim);
    if (time.format(a) === '00:00' && time.format(b) === '00:00') {
      const finalDay = new Date(b.getTime() - 1);
      return date.format(a) + (date.format(a) === date.format(finalDay) ? ' · Dia inteiro' : ' a ' + date.format(finalDay));
    }
    const sameDay = date.format(a) === date.format(b);
    return date.format(a) + ' · ' + time.format(a) + ' até ' + (sameDay ? '' : date.format(b) + ' · ') + time.format(b);
  }

  async function remove(tableName, row, label) {
    if (!confirm('Remover ' + label + '?')) return;
    await run(async () => {
      const { error } = await table(tableName).delete().eq('store_id', owner).eq('id', row.id).select('id').single();
      if (error) throw error;
    }, 'Removido com sucesso.');
  }

  async function loadBlocks() {
    fields();
    const { data, error } = await table('store_blocks').select('id,inicio,fim,motivo')
      .eq('store_id', owner).gt('fim', new Date().toISOString()).order('inicio');
    if (error) throw error;
    const list = byId('blockList');
    list.replaceChildren();
    if (!data.length) list.append(element('p', 'Nenhum bloqueio marcado.', 'hint'));
    for (const row of data) {
      const card = element('article');
      const label = blockLabel(row);
      card.append(element('strong', label));
      if (row.motivo) card.append(element('p', row.motivo, 'note'));
      const button = element('button', 'Remover', 'cancel');
      button.onclick = () => remove('store_blocks', row, 'o bloqueio de ' + label);
      card.append(button);
      list.append(card);
    }
  }

  const names = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
  const availability = 'store_availability';
  const copy = byId('copyForm');
  const source = copy.elements.source;
  const choices = copy.querySelector('.choices');
  let week = [];

  const clock = hour => String(hour).padStart(2, '0') + ':00:00';
  function starts(rows) {
    const hours = new Set();
    for (const row of rows) {
      for (let h = Number(row.inicio.slice(0, 2)); h < Number(row.fim.slice(0, 2)); h++) hours.add(h);
    }
    return [...hours].sort((a, b) => a - b);
  }

  function ranges(day, hours) {
    const rows = [];
    for (const hour of hours) {
      const previous = rows[rows.length - 1];
      if (previous && previous.fim === clock(hour)) previous.fim = clock(hour + 1);
      else rows.push({ store_id: owner, dia_semana: day, inicio: clock(hour), fim: clock(hour + 1) });
    }
    return rows;
  }

  const summary = hours => hours.length ? hours.map(h => h + 'h').join(' · ') : 'Não atendo';

  async function getWeek() {
    const { data, error } = await table(availability).select('id,dia_semana,inicio,fim')
      .eq('store_id', owner).order('inicio');
    if (error) throw error;
    return names.map((_, day) => data.filter(row => row.dia_semana === day));
  }

  async function deleteRows(ids) {
    const { error } = await table(availability).delete().eq('store_id', owner).in('id', ids);
    if (error) throw error;
  }

  function save(targets, hours, origin) {
    run(async () => {
      const current = await getWeek();
      const additions = [], obsolete = [];
      for (const day of [...targets, origin].filter(d => d != null)) {
        if (JSON.stringify(current[day]) !== JSON.stringify(week[day])) {
          report('Os horários mudaram. Toque em Meus horários para conferir antes de salvar.');
          return false;
        }
        if (day === origin) continue;
        const remaining = current[day].slice();
        for (const row of ranges(day, hours)) {
          const match = remaining.findIndex(item => item.inicio === row.inicio && item.fim === row.fim);
          if (match < 0) additions.push(row);
          else remaining.splice(match, 1);
        }
        obsolete.push(...remaining.map(row => row.id));
      }
      // Guarde as linhas antigas até a gravação das novas ter sucesso.
      let inserted = [];
      if (additions.length) {
        const { data, error } = await table(availability).insert(additions).select('id');
        if (error) throw error;
        inserted = data;
      }
      if (obsolete.length) {
        try {
          await deleteRows(obsolete);
        } catch (error) {
          if (inserted.length) await deleteRows(inserted.map(row => row.id));
          throw error;
        }
      }
    }, 'Horários salvos.');
  }

  function closeEditor() {
    byId('days').querySelector('.editor')?.remove();
    byId('days').querySelectorAll('[aria-expanded=true]').forEach(button => {
      button.setAttribute('aria-expanded', 'false');
      button.textContent = 'Alterar';
    });
    copy.hidden = true;
    byId('copyHours').setAttribute('aria-expanded', 'false');
  }

  function editDay(card, day, toggle) {
    const opened = toggle.getAttribute('aria-expanded') === 'true';
    closeEditor();
    if (opened) return;
    notice.textContent = '';
    toggle.setAttribute('aria-expanded', 'true');
    toggle.textContent = 'Voltar';
    const hours = new Set(starts(week[day]));
    const editor = element('div', null, 'editor');
    const grid = element('div', null, 'hour-grid');
    const hint = element('p', 'Toque nas horas em que você começa a atender. Cada sessão dura 1 hora.', 'hint');
    const selected = element('p', null, 'hint');
    selected.setAttribute('aria-live', 'polite');
    function update() {
      selected.textContent = hours.size ? 'Em vinho: horários de atendimento.' : 'Não atendo neste dia.';
    }
    // Mantenha visíveis também as horas já cadastradas fora da grade padrão.
    for (const h of [...new Set([...Array.from({ length: 15 }, (_, i) => i + 8), ...hours])].sort((a, b) => a - b)) {
      const button = element('button', h + 'h');
      button.setAttribute('aria-pressed', String(hours.has(h)));
      button.onclick = () => {
        if (hours.has(h)) hours.delete(h);
        else hours.add(h);
        button.setAttribute('aria-pressed', String(hours.has(h)));
        update();
      };
      grid.append(button);
    }
    update();
    const submit = element('button', 'Salvar', 'primary');
    submit.onclick = () => save([day], [...hours].sort((a, b) => a - b));
    editor.append(hint, grid, selected, submit);
    card.append(editor);
    card.scrollIntoView({ block: 'nearest' });
  }

  function chooseTargets() {
    const origin = Number(source.value);
    byId('sourceHours').textContent = summary(starts(week[origin]));
    choices.replaceChildren();
    names.forEach((name, day) => {
      if (day === origin) return;
      const label = element('label');
      const input = element('input');
      input.type = 'checkbox';
      input.value = day;
      label.append(input, name);
      choices.append(label);
    });
  }

  source.onchange = chooseTargets;
  byId('copyHours').onclick = () => {
    const opened = !copy.hidden;
    closeEditor();
    if (opened || !week.length) return;
    notice.textContent = '';
    source.replaceChildren(...names.map((name, day) => new Option(name, day)));
    source.value = String(Math.max(0, week.findIndex(rows => rows.length)));
    chooseTargets();
    copy.hidden = false;
    byId('copyHours').setAttribute('aria-expanded', 'true');
  };
  copy.onsubmit = event => {
    event.preventDefault();
    const origin = Number(source.value);
    const targets = [...choices.querySelectorAll(':checked')].map(input => Number(input.value));
    if (!targets.length) return report('Marque pelo menos um dia.');
    const hours = starts(week[origin]);
    const question = 'Substituir os horários de ' + targets.map(i => names[i]).join(', ') +
      ' pelos de ' + names[origin] + '?\n\n' + summary(hours);
    if (confirm(question)) save(targets, hours, origin);
  };

  async function loadWeek() {
    week = await getWeek();
    closeEditor();
    const days = byId('days');
    days.replaceChildren();
    week.forEach((rows, day) => {
      const card = element('article');
      const header = element('div', null, 'row');
      const toggle = element('button', 'Alterar');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.onclick = () => editDay(card, day, toggle);
      const hours = starts(rows);
      header.append(element('h3', names[day]), toggle);
      const line = element('p', summary(hours), hours.length ? 'times' : 'times muted');
      if (hours.length > 9) line.classList.add('compact');
      card.append(header, line);
      days.append(card);
    });
  }

  return () => show(showingBlocks);
}
