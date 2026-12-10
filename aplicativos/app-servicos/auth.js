const AUTH = {
  async guardAdmin() {
    if (!window.SUPABASE_READY || !window.db?.auth) {
      window.location.replace('../app-alimentacao/admin-login.html');
      return;
    }

    const { data, error } = await window.db.auth.getSession();
    const session = data?.session;
    if (error || !session?.user) {
      window.location.replace('../app-alimentacao/admin-login.html');
      return;
    }

    const storeId = session.user.id;
    localStorage.setItem('active_store_id', storeId);
    if (typeof CURRENT_STORE_ID !== 'undefined' && CURRENT_STORE_ID !== storeId) {
      window.location.reload();
      return;
    }

    this._showAdminContent();
  },

  async login(email, password) {
    if (!window.SUPABASE_READY || !window.db?.auth) {
      return { error: { message: 'Supabase nao configurado.' } };
    }

    const { data, error } = await window.db.auth.signInWithPassword({ email, password });
    if (!error && data?.user) {
      localStorage.setItem('active_store_id', data.user.id);
    }
    return { data, error };
  },

  async logout() {
    if (window.SUPABASE_READY && window.db?.auth) {
      await window.db.auth.signOut();
    }
    localStorage.removeItem('active_store_id');
    window.location.replace('../app-alimentacao/admin-login.html');
  },

  async getUser() {
    if (!window.SUPABASE_READY || !window.db?.auth) return null;
    const { data } = await window.db.auth.getUser();
    return data?.user || null;
  },

  _showAdminContent() {
    const loader = document.getElementById('authLoader');
    const content = document.getElementById('adminContent');
    if (loader) loader.style.display = 'none';
    if (content) content.style.display = 'block';
  }
};

if (window.SUPABASE_READY && window.db?.auth) {
  window.db.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && window.location.pathname.includes('admin.html')) {
      window.location.replace('../app-alimentacao/admin-login.html');
    }
  });
}
