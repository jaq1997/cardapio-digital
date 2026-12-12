/* ==========================================================================
   AGENDA — EVOLUX CATÁLOGO SERVIÇOS
   Carregado depois de loja.js. Renderiza os serviços e os modais.

   Banco (supabase_servicos_migration.sql):
     store_products.modo_atendimento  'agenda' | 'whatsapp'
     store_products.duracao_min
     store_availability               grade semanal
     rpc horarios_ocupados()          só início/fim, sem dados de clientes
     rpc agendar()                    valida e grava o agendamento
   ========================================================================== */

(function () {
  'use strict';

  const TZ_OFFSET = '-03:00';          // Brasil sem horário de verão
  const DIAS_A_FRENTE = 21;            // quantos dias a agenda mostra
  const ANTECEDENCIA_MIN = 60;         // não deixa agendar com menos de 1h
  const PASSO_MIN = 60;                // horários de hora em hora
  const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const DIAS_CURTOS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

  const ERROS = {
    HORARIO_OCUPADO: 'Esse horário acabou de ser reservado por outra pessoa. Escolha outro, por favor.',
    HORARIO_BLOQUEADO: 'Esse horário não está mais disponível. Escolha outro, por favor.',
    FORA_DO_EXPEDIENTE: 'Esse horário está fora do expediente. Escolha outro, por favor.',
    HORARIO_PASSADO: 'Esse horário já passou. Escolha outro, por favor.',
    DADOS_INVALIDOS: 'Confira seu nome e seu WhatsApp com DDD.',
    SERVICO_INVALIDO: 'Esse serviço não está disponível para agendamento online.'
  };

  /* ---------------------------------------------------------------- utils */
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (v) => 'R$ ' + (parseFloat(v) || 0).toFixed(2).replace('.', ',');
  const pad = (n) => String(n).padStart(2, '0');
  const storeId = () => window.CURRENT_STORE_ID || localStorage.getItem('active_store_id') || 'default';
  const dbOk = () => !!(window.SUPABASE_READY && window.db) && storeId() !== 'default';

  function imagem(p, lazy = false) {
    const url = String(p.img_url || '').trim();
    if (url) return `<img src="${esc(url)}" alt="${esc(p.nome)}"${lazy ? ' loading="lazy"' : ''}>`;
    return `<div class="ag-placeholder" aria-hidden="true">
      <svg viewBox="0 0 160 160" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="80" cy="80" r="68" opacity=".4"/>
        <circle cx="80" cy="80" r="60" stroke-dasharray="1 6"/>
        <path fill="currentColor" d="M76 43a38 38 0 1 0 41 49 34 34 0 0 1-41-49Z"/>
        <path fill="currentColor" d="M99 43q1 17 15 18-14 1-15 18-1-17-15-18 14-1 15-18ZM56 23v14m-7-7h14m39 92v12m-6-6h12"/>
      </svg>
    </div>`;
  }

  function modo(p) { return (p && p.modo_atendimento) === 'whatsapp' ? 'whatsapp' : 'agenda'; }
  function duracao(p) { return parseInt(p && p.duracao_min, 10) || 60; }
  function duracaoTxt(min) {
    if (min % 60 === 0) return (min / 60) + 'h';
    if (min > 60) return Math.floor(min / 60) + 'h' + pad(min % 60);
    return min + ' min';
  }

  // Número da loja no formato do wa.me: sempre com 55 quando vier sem código do país
  function wppLoja() {
    let n = String((typeof WPP_NUMERO !== 'undefined' && WPP_NUMERO) || '').replace(/\D/g, '');
    if (n.startsWith('0')) n = n.replace(/^0+/, '');
    if (n.length === 10 || n.length === 11) n = '55' + n;
    return n;
  }
  function linkWpp(msg) { return `https://wa.me/${wppLoja()}?text=${encodeURIComponent(msg)}`; }

  // "Hoje" no fuso de Brasília, como YYYY-MM-DD
  function hojeBR() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  }
  function somaDias(iso, n) {
    const d = new Date(iso + 'T12:00:00' + TZ_OFFSET);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function diaSemana(iso) { return new Date(iso + 'T12:00:00' + TZ_OFFSET).getUTCDay(); }
  function minutos(hhmm) { const [h, m] = String(hhmm).split(':'); return (+h) * 60 + (+m || 0); }
  function hhmm(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }
  function dataBR(iso) { const [, m, d] = iso.split('-'); return `${d}/${m}`; }

  /* ------------------------------------------------- estilos */
  function injetarEstilos() {
    if (document.getElementById('agenda-styles')) return;
    const css = `
      #agModal .modal-card { max-width: 540px; padding: 24px; max-height: 92vh; overflow-y: auto; }
      .ag-hero { width: min(100%, 44vh); aspect-ratio: 4 / 5; margin: auto; border-radius: 12px; overflow: hidden; }
      .ag-hero img { display: block; width: 100%; height: 100%; object-fit: contain; }
      .ag-placeholder { width: 100%; height: 100%; display: grid; place-items: center; color: var(--gold); background: radial-gradient(ellipse at 50% 40%, var(--wine), #270d18 62%, var(--night)); }
      .ag-placeholder svg { width: 55%; max-width: 180px; }
      .ag-title { font-size: 1.3rem; font-weight: 800; color: var(--ph-black); font-family: var(--font-display); margin-top: 14px; }
      .ag-desc { font-size: .88rem; color: var(--muted); margin-top: 6px; line-height: 1.45; }
      .ag-meta { display: flex; gap: 10px; align-items: center; margin-top: 10px; flex-wrap: wrap; }
      .ag-price { font-size: 1.35rem; font-weight: 900; color: var(--gold); }
      .ag-pill { font-size: .75rem; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: var(--raised); color: var(--ph-black); }
      .ag-label { font-size: .74rem; font-weight: 800; color: var(--muted); text-transform: uppercase; letter-spacing: .02em; margin: 18px 0 8px; display: block; }
      .ag-week { display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; text-align: center; margin-bottom: 8px; color: var(--gold); font-size: .94rem; }
      .ag-week button { background: transparent; border: none; color: inherit; height: 44px; font-size: 1.8rem; cursor: pointer; }
      .ag-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
      .ag-day { min-width: 0; padding: 8px 0; border: 1px solid var(--ph-border); border-radius: 10px; background: var(--raised); cursor: pointer; font-family: inherit; }
      .ag-day:disabled, .ag-week button:disabled { opacity: .38; cursor: default; }
      .ag-day:disabled { background: transparent; border-color: var(--line); }
      .ag-day small { display: block; font-size: .66rem; font-weight: 800; color: var(--muted); }
      .ag-day b { display: block; font-size: 1.05rem; color: var(--ph-black); }
      .ag-day.sel { background: var(--ph-red); border-color: var(--gold); }
      .ag-day.sel small, .ag-day.sel b { color: var(--ph-btn-text, #fff); }
      .ag-slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); gap: 8px; }
      .ag-slot { padding: 10px 0; border: 1px solid var(--ph-border); border-radius: 8px; background: var(--raised); font-weight: 700; font-size: .9rem; cursor: pointer; font-family: inherit; color: var(--ph-black); }
      .ag-slot.sel { background: var(--ph-red); border-color: var(--gold); color: var(--ph-btn-text, #fff); }
      .ag-empty { font-size: .85rem; color: var(--muted); padding: 12px; background: var(--raised); border-radius: 8px; text-align: center; }
      .ag-input { background: var(--raised); color: var(--ph-black); width: 100%; padding: 11px 12px; border: 1px solid var(--ph-border); border-radius: 8px; font-size: .92rem; font-family: inherit; box-sizing: border-box; }
      .ag-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      @media (max-width: 480px) { .ag-grid2 { grid-template-columns: 1fr; } }
      .ag-error { color:  #ffcad1; background: #4b101c; border-radius: 8px; padding: 10px 12px; font-size: .85rem; margin-top: 12px; display: none; }
      .ag-btn { width: 100%; margin-top: 16px; }
      .ag-btn[disabled] { background: var(--raised); color: var(--muted); border-color: var(--line); cursor: not-allowed; }
      .ag-note { font-size: .75rem; color: var(--muted); margin-top: 8px; text-align: center; }
      .ag-resumo { background: var(--raised); border: 1px solid var(--ph-border); border-radius: 10px; padding: 14px; font-size: .9rem; line-height: 1.6; margin-top: 14px; }
      .ag-wpp-btn { display: flex; align-items: center; justify-content: center; text-decoration: none; }
    `;
    const style = document.createElement('style');
    style.id = 'agenda-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* -------------------------------------------------------- vitrine (cards) */
  function renderServicos() {
    const container = document.getElementById('productGridContainer');
    if (!container) return;

    const inativas = (categories || []).filter(c => c.active === false).map(c => String(c.name).toLowerCase().trim());

    let lista = catalogData.filter(p => {
      if (String(p.status || 'ativo').toLowerCase() === 'inativo') return false;
      const cats = getProductCategoryNames(p).map(c => String(c).toLowerCase().trim());
      return !(cats.length && cats.some(c => inativas.includes(c)));
    });

    if (activeCategory !== 'todos') {
      lista = lista.filter(p => productMatchesCategory(p, activeCategory));
    }
    if (currentSearchQuery) {
      const q = currentSearchQuery.toLowerCase();
      lista = lista.filter(p => (p.nome || '').toLowerCase().includes(q) || getProductCategoryNames(p).join(' ').toLowerCase().includes(q));
    }

    const cnt = document.getElementById('itemCountDisplay');
    if (cnt) cnt.innerText = `${lista.length} serviço(s)`;

    if (!lista.length) {
      container.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px 20px;background:var(--surface);border:1px solid var(--raised);border-radius:12px;margin:20px 0;">
        <h3 style="font-size:1.1rem;font-weight:700;color:var(--ph-black);margin-bottom:6px;">Nenhum serviço encontrado</h3>
        <p style="font-size:.85rem;color:var(--muted);">Escolha outra categoria ou busque por outro nome.</p></div>`;
      return;
    }

    container.innerHTML = lista.map(p => {
      const preco = parseFloat(p.preco) || 0;
      const precoHTML = preco > 0 ? `<span class="ph-price-val">${brl(preco)}</span>` : `<span class="ph-price-val" style="font-size:.95rem;">Sob consulta</span>`;
      const ehAgenda = modo(p) === 'agenda';
      return `
        <div class="ph-card" onclick="openProductModal('${esc(p.id)}')">
          <div class="ph-card-img-wrap">
            ${p.badge ? `<div class="ph-card-badge">${esc(p.badge)}</div>` : ''}
            ${imagem(p, true)}
          </div>
          <div class="ph-card-body">
            <h3 class="ph-card-title">${esc(p.nome)}</h3>
            <p class="ph-card-desc">${esc(p.descricao || '')}</p>
            <div class="ph-card-footer">
              <div class="ph-price-wrap">${precoHTML}</div>
              <button class="ph-btn-add" onclick="event.stopPropagation(); openProductModal('${esc(p.id)}')">
                <span>${ehAgenda ? 'AGENDAR' : 'CONSULTAR'}</span>
              </button>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  /* ------------------------------------------------------------ modal base */
  let modalEl = null;
  function garantirModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement('div');
    modalEl.className = 'modal-overlay';
    modalEl.id = 'agModal';
    modalEl.innerHTML = `<div class="modal-card"><button class="modal-close-btn" aria-label="Fechar">✕</button><div id="agBody"></div></div>`;
    modalEl.querySelector('.modal-close-btn').onclick = fecharModal;
    modalEl.addEventListener('click', (e) => { if (e.target === modalEl) fecharModal(); });
    document.body.appendChild(modalEl);
    return modalEl;
  }
  function fecharModal() { if (modalEl) modalEl.classList.remove('active'); document.body.style.overflow = ''; }
  function abrirModal(html) {
    garantirModal();
    modalEl.querySelector('#agBody').innerHTML = html;
    modalEl.classList.add('active');
    document.body.style.overflow = 'hidden';
    modalEl.querySelector('.modal-card').scrollTop = 0;
  }
  function cabecalho(p) {
    const preco = parseFloat(p.preco) || 0;
    return `
      <div class="ag-hero">${imagem(p)}</div>
      <h3 class="ag-title">${esc(p.nome)}</h3>
      <p class="ag-desc">${esc(p.descricao || '')}</p>
      <div class="ag-meta">
        <span class="ag-price">${preco > 0 ? brl(preco) : 'Sob consulta'}</span>
        ${modo(p) === 'agenda' ? `<span class="ag-pill">⏱ ${duracaoTxt(duracao(p))}</span><span class="ag-pill">Online</span>` : ''}
      </div>`;
  }

  /* ------------------------------------------------- trabalhos: só WhatsApp */
  function abrirConsulta(p) {
    const preco = parseFloat(p.preco) || 0;
    const msg = `Olá! Vim pelo site e tenho interesse no trabalho *${p.nome}*` +
      (preco > 0 ? ` (${brl(preco)})` : '') + `. Pode me explicar como funciona?`;
    abrirModal(`
      ${cabecalho(p)}
      <a class="ph-btn-red-lg ag-btn ag-wpp-btn" href="${esc(linkWpp(msg))}" target="_blank" rel="noopener">CONSULTAR NO WHATSAPP</a>
      <p class="ag-note">Você vai conversar direto comigo pelo WhatsApp para combinar os detalhes.</p>`);
  }

  /* ------------------------------------------------------ tiragens: agenda */
  let grade = null;            // [{dia_semana, inicio, fim}]
  let estado = null;

  async function carregarGrade() {
    if (grade) return grade;
    const { data, error } = await window.db.from('store_availability')
      .select('dia_semana,inicio,fim').eq('store_id', storeId());
    if (error) throw error;
    grade = data || [];
    return grade;
  }

  async function carregarOcupados(deISO, ateISO) {
    const { data, error } = await window.db.rpc('horarios_ocupados', {
      p_store_id: storeId(), p_de: deISO, p_ate: ateISO
    });
    if (error) throw error;
    return (data || []).map(o => [new Date(o.inicio).getTime(), new Date(o.fim).getTime()]);
  }

  function gerarHorarios(p, ocupados) {
    const dur = duracao(p);
    const limite = Date.now() + ANTECEDENCIA_MIN * 60000;
    const hoje = hojeBR();
    const dias = {};
    for (let i = 0; i < DIAS_A_FRENTE; i++) {
      const iso = somaDias(hoje, i);
      const dow = diaSemana(iso);
      const slots = [];
      grade.filter(g => +g.dia_semana === dow).forEach(g => {
        const ini = minutos(g.inicio), fim = minutos(g.fim);
        for (let m = ini; m + dur <= fim; m += PASSO_MIN) {
          const inicio = new Date(`${iso}T${hhmm(m)}:00${TZ_OFFSET}`).getTime();
          const termino = inicio + dur * 60000;
          if (inicio < limite) continue;
          if (ocupados.some(([a, b]) => inicio < b && termino > a)) continue;
          slots.push({ label: hhmm(m), iso: new Date(inicio).toISOString() });
        }
      });
      slots.sort((a, b) => a.label.localeCompare(b.label));
      if (slots.length) dias[iso] = slots;
    }
    return dias;
  }

  async function abrirAgenda(p) {
    estado = { produto: p, dias: {}, dia: null, slot: null };
    abrirModal(`${cabecalho(p)}<div id="agAgenda"><p class="ag-empty" style="margin-top:16px;">Carregando horários…</p></div>`);

    if (!dbOk()) {
      return renderSemAgenda('A agenda online não está disponível agora.');
    }
    try {
      await carregarGrade();
      const hoje = hojeBR();
      const de = new Date(`${hoje}T00:00:00${TZ_OFFSET}`).toISOString();
      const ate = new Date(`${somaDias(hoje, DIAS_A_FRENTE)}T00:00:00${TZ_OFFSET}`).toISOString();
      const ocupados = await carregarOcupados(de, ate);
      estado.hoje = hoje;
      estado.dias = gerarHorarios(p, ocupados);
      estado.dia = Object.keys(estado.dias)[0] || null;
      renderAgenda();
    } catch (e) {
      console.warn('[Agenda] erro ao carregar horários', e);
      renderSemAgenda('Não consegui carregar os horários agora.');
    }
  }

  function renderSemAgenda(motivo) {
    const p = estado.produto;
    const msg = `Olá! Vim pelo site e quero agendar *${p.nome}*. Quais horários você tem disponíveis?`;
    document.getElementById('agAgenda').innerHTML = `
      <p class="ag-empty" style="margin-top:16px;">${esc(motivo)} Fale comigo pelo WhatsApp que a gente combina o horário.</p>
      <a class="ph-btn-red-lg ag-btn ag-wpp-btn" href="${esc(linkWpp(msg))}" target="_blank" rel="noopener">AGENDAR PELO WHATSAPP</a>`;
  }

  function tituloSemana(inicio, fim) {
    const mes = iso => new Date(iso + 'T12:00:00Z').toLocaleString('pt-BR', { month: 'long', timeZone: 'UTC' })
      .replace(/^./, letra => letra.toUpperCase());
    const ano = inicio.slice(0, 4);
    const anoFim = fim.slice(0, 4);
    if (ano !== anoFim) return `${mes(inicio)} ${ano} – ${mes(fim)} ${anoFim}`;
    if (inicio.slice(5, 7) !== fim.slice(5, 7)) return `${mes(inicio)} – ${mes(fim)} ${ano}`;
    return `${mes(inicio)} ${ano}`;
  }

  function renderAgenda() {
    const box = document.getElementById('agAgenda');
    if (!box) return;
    const diasISO = Object.keys(estado.dias);
    if (!diasISO.length) {
      return renderSemAgenda(`Não tenho horários livres nos próximos ${DIAS_A_FRENTE} dias.`);
    }
    const inicio = estado.dia ? somaDias(estado.dia, -diaSemana(estado.dia)) : estado.semana;
    const semana = DIAS_CURTOS.map((_, i) => somaDias(inicio, i));
    const ultimo = somaDias(estado.hoje, DIAS_A_FRENTE - 1);
    const slots = estado.dias[estado.dia] || [];
    box.innerHTML = `
      <span class="ag-label">1. Escolha o dia</span>
      <div class="ag-week">
        <button type="button" data-semana="-7" aria-label="Semana anterior" ${inicio <= estado.hoje ? 'disabled' : ''}>‹</button>
        <strong aria-live="polite">${tituloSemana(inicio, semana[6])}</strong>
        <button type="button" data-semana="7" aria-label="Próxima semana" ${semana[6] >= ultimo ? 'disabled' : ''}>›</button>
      </div>
      <div class="ag-days">
        ${semana.map((iso, i) => `
          <button type="button" class="ag-day ${iso === estado.dia ? 'sel' : ''}" data-dia="${iso}"
            aria-label="${DIAS_SEMANA[i]}, ${dataBR(iso)}" aria-pressed="${iso === estado.dia}" ${estado.dias[iso]?.length ? '' : 'disabled'}>
            <small>${DIAS_CURTOS[i]}</small><b>${Number(iso.slice(-2))}</b>
          </button>`).join('')}
      </div>
      ${slots.length ? '' : '<p class="ag-empty">Não há horários livres nesta semana.</p>'}
      <span class="ag-label">2. Escolha o horário <span style="text-transform:none;font-weight:600;color:var(--muted);">(horário de Brasília)</span></span>
      <div class="ag-slots">
        ${slots.map(s => `<button type="button" class="ag-slot ${estado.slot && estado.slot.iso === s.iso ? 'sel' : ''}" data-slot="${s.iso}" data-label="${s.label}">${s.label}</button>`).join('')}
      </div>
      <span class="ag-label">3. Seus dados</span>
      <div class="ag-grid2">
        <input class="ag-input" id="agNome" type="text" placeholder="Seu nome" autocomplete="name" maxlength="120">
        <input class="ag-input" id="agWpp" type="tel" placeholder="Seu WhatsApp com DDD" autocomplete="tel" maxlength="20">
      </div>
      <textarea class="ag-input" id="agObs" rows="2" maxlength="500" placeholder="Quer adiantar o tema da consulta? (opcional)" style="margin-top:10px;resize:vertical;"></textarea>
      <div class="ag-error" id="agErro"></div>
      <button class="ph-btn-red-lg ag-btn" id="agConfirmar" ${estado.slot ? '' : 'disabled'}>CONFIRMAR AGENDAMENTO</button>
      <p class="ag-note">Depois de confirmar, o WhatsApp abre com o resumo para combinarmos o pagamento.</p>`;

    // mantém o que a pessoa já digitou ao trocar de dia
    if (estado.form) {
      box.querySelector('#agNome').value = estado.form.nome || '';
      box.querySelector('#agWpp').value = estado.form.wpp || '';
      box.querySelector('#agObs').value = estado.form.obs || '';
    }
    const guardar = () => { estado.form = { nome: box.querySelector('#agNome').value, wpp: box.querySelector('#agWpp').value, obs: box.querySelector('#agObs').value }; };
    box.querySelectorAll('.ag-input').forEach(i => i.addEventListener('input', guardar));

    box.querySelectorAll('[data-semana]').forEach(b => b.onclick = () => {
      guardar();
      estado.semana = somaDias(inicio, Number(b.dataset.semana));
      const proxima = somaDias(estado.semana, 7);
      estado.dia = diasISO.find(iso => iso >= estado.semana && iso < proxima) || null;
      estado.slot = null;
      renderAgenda();
    });
    box.querySelectorAll('.ag-day:enabled').forEach(b => b.onclick = () => { guardar(); estado.dia = b.dataset.dia; estado.slot = null; renderAgenda(); });
    box.querySelectorAll('.ag-slot').forEach(b => b.onclick = () => {
      guardar();
      estado.slot = { iso: b.dataset.slot, label: b.dataset.label, dia: estado.dia };
      box.querySelectorAll('.ag-slot').forEach(x => x.classList.toggle('sel', x === b));
      box.querySelector('#agConfirmar').disabled = false;
    });
    box.querySelector('#agConfirmar').onclick = confirmar;
  }

  function mostrarErro(msg) {
    const e = document.getElementById('agErro');
    if (e) { e.textContent = msg; e.style.display = 'block'; }
  }

  async function confirmar() {
    const btn = document.getElementById('agConfirmar');
    const nome = document.getElementById('agNome').value.trim();
    const wpp = document.getElementById('agWpp').value.trim();
    const obs = document.getElementById('agObs').value.trim();
    const errEl = document.getElementById('agErro');
    if (errEl) errEl.style.display = 'none';

    if (!estado.slot) return mostrarErro('Escolha um horário.');
    if (!nome) return mostrarErro('Digite seu nome.');
    if (wpp.replace(/\D/g, '').length < 10) return mostrarErro('Digite seu WhatsApp com DDD.');

    // Abre a aba já no clique (antes do await) para o navegador não bloquear o pop-up
    const aba = window.open('', '_blank');
    btn.disabled = true;
    btn.textContent = 'AGENDANDO…';

    const p = estado.produto;
    const { error } = await window.db.rpc('agendar', {
      p_store_id: storeId(),
      p_product_id: String(p.id),
      p_inicio: estado.slot.iso,
      p_nome: nome,
      p_whatsapp: wpp,
      p_observacao: obs
    });

    if (error) {
      if (aba) aba.close();
      const codigo = Object.keys(ERROS).find(k => String(error.message || '').includes(k));
      mostrarErro(codigo ? ERROS[codigo] : 'Não consegui agendar agora. Tente de novo em instantes.');
      btn.disabled = false;
      btn.textContent = 'CONFIRMAR AGENDAMENTO';
      if (codigo === 'HORARIO_OCUPADO' || codigo === 'HORARIO_BLOQUEADO') {
        // recarrega os horários livres
        const dia = estado.dia; estado.slot = null;
        await abrirAgenda(p);
        if (estado.dias[dia]) { estado.dia = dia; renderAgenda(); }
        mostrarErro(ERROS[codigo]);
      }
      return;
    }

    const dia = estado.slot.dia;
    const quando = `${DIAS_SEMANA[diaSemana(dia)]}, ${dataBR(dia)} às ${estado.slot.label}`;
    const preco = parseFloat(p.preco) || 0;
    let msg = `Olá! Acabei de agendar pelo site:\n\n` +
      `*Serviço:* ${p.nome}\n` +
      `*Quando:* ${quando} (horário de Brasília)\n` +
      (preco > 0 ? `*Valor:* ${brl(preco)}\n` : '') +
      `*Nome:* ${nome}\n` +
      `*WhatsApp:* ${wpp}\n` +
      (obs ? `*Tema:* ${obs}\n` : '') +
      `\nAguardo as instruções para o pagamento.`;
    const url = linkWpp(msg);

    if (aba) aba.location.href = url; else window.location.href = url;

    document.getElementById('agAgenda').innerHTML = `
      <div class="ag-resumo">
        <b>✓ Horário reservado!</b><br>
        ${esc(p.nome)}<br>
        ${esc(quando)}<br><br>
        Agora é só enviar a mensagem no WhatsApp para confirmar e combinar o pagamento.
      </div>
      <a class="ph-btn-red-lg ag-btn ag-wpp-btn" href="${esc(url)}" target="_blank" rel="noopener">ABRIR WHATSAPP</a>`;
  }

  /* ------------------------------------------------------------ instalação */
  function abrirServico(productId) {
    const p = (catalogData || []).find(x => String(x.id) === String(productId));
    if (!p) return;
    if (modo(p) === 'whatsapp') abrirConsulta(p); else abrirAgenda(p);
  }

  injetarEstilos();
  window.renderCatalog = renderServicos;
  window.openProductModal = abrirServico;
  window.closeProductModal = fecharModal;


})();
