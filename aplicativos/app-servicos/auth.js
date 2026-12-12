// A loja do painel vem exclusivamente da sessão do Supabase.
const AUTH = (() => {
  const auth = window.db?.auth;
  const notice = document.getElementById('notice');
  const panel = document.getElementById('panel');
  const form = document.getElementById('login');
  const submit = form?.querySelector('button[type="submit"]');
  let owner;

  function leave() {
    if (panel) panel.hidden = true;
    localStorage.removeItem('active_store_id');
    location.replace('admin-login.html');
  }

  async function start() {
    try {
      const { data, error } = await auth.getSession();
      if (error) throw error;
      owner = data.session?.user.id;
      if (owner && window.STOREFRONT_OWNER && owner !== window.STOREFRONT_OWNER) {
        await auth.signOut({ scope: 'local' });
        if (panel) return leave();
        notice.textContent = 'Esta conta não tem acesso a esta loja.';
        submit.disabled = false;
        return;
      }
      if (owner) {
        localStorage.setItem('active_store_id', owner);
        if (form) return location.replace('admin.html');
        notice.textContent = '';
        const storefront = new URL('index.html', location.href);
        if (!window.STOREFRONT_OWNER) storefront.searchParams.set('loja', owner);
        document.getElementById('viewStore').href = storefront.href;
        panel.hidden = false;
        return owner;
      }
      if (panel) return leave();
      notice.textContent = '';
      submit.disabled = false;
    } catch {
      notice.textContent = 'Não foi possível verificar seu acesso. Recarregue a página.';
    }
  }

  if (form) {
    const toggle = document.getElementById('togglePassword');
    const password = form.elements.password;
    toggle.onclick = () => {
      const show = password.type === 'password';
      password.type = show ? 'text' : 'password';
      toggle.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
    };

    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = true;
      notice.classList.remove('login-error');
      notice.textContent = 'Entrando…';
      try {
        const { data, error } = await auth.signInWithPassword({
          email: form.elements.email.value.trim(), password: form.elements.password.value
        });
        if (error || !data?.session) {
          notice.classList.add('login-error');
          notice.textContent = error?.status === 429
            ? 'Muitas tentativas. Aguarde um pouco e tente novamente.'
            : error?.status === 0 || error?.status >= 500
              ? 'Confira a conexão e tente novamente.'
              : 'E-mail ou senha incorretos. Confira e tente de novo.';
          return;
        }
        if (window.STOREFRONT_OWNER && data.session.user.id !== window.STOREFRONT_OWNER) {
          await auth.signOut({ scope: 'local' });
          notice.classList.add('login-error');
          notice.textContent = 'Esta conta não tem acesso a esta loja.';
          return;
        }
        location.replace('admin.html');
      } catch {
        notice.classList.add('login-error');
        notice.textContent = 'Confira a conexão e tente novamente.';
      } finally {
        submit.disabled = false;
      }
    };
    start();
  } else {
    auth?.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') leave();
      else if (owner && session?.user.id && session.user.id !== owner) location.reload();
    });
    document.getElementById('logout').onclick = async () => {
      panel.hidden = true;
      notice.textContent = 'Saindo…';
      try {
        const { error } = await auth.signOut({ scope: 'local' });
        if (error) throw error;
        leave();
      } catch {
        panel.hidden = false;
        notice.textContent = 'Não foi possível sair. Verifique a conexão e tente novamente.';
      }
    };
  }

  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  return { start };
})();
