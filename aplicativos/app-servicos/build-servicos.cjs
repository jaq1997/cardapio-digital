// Executado pelo Wrangler na branch servicos. O UID da vitrine é público.
const fs = require('node:fs');
const path = require('node:path');
const store = process.env.LIZZY_STORE_ID?.trim();
if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(store || '')) {
  throw new Error('Defina LIZZY_STORE_ID com o UID da Lizzy nas variáveis de build do Cloudflare.');
}

const shared = path.resolve(__dirname, '../app-alimentacao');
const out = path.resolve(__dirname, '../../dist-servicos');
const config = fs.readFileSync(path.join(shared, 'config.js'), 'utf8');
const url = config.match(/const SUPABASE_URL\s*=\s*['"](https:\/\/[^'"]+)['"]/)?.[1];
const key = config.match(/const SUPABASE_ANON_KEY\s*=\s*['"]([^'"]+)['"]/)?.[1];
function isPublicKey(value) {
  if (value?.startsWith('sb_publishable_')) return true;
  try {
    return JSON.parse(Buffer.from(value.split('.')[1], 'base64url')).role === 'anon';
  } catch {
    return false;
  }
}
if (!url || !isPublicKey(key)) throw new Error('Confira a URL e a chave pública do Supabase.');

const files = [
  'index.html', 'admin.html', 'admin-login.html', 'admin-servicos.css', 'style.css',
  'admin-agenda.js', 'admin-horarios.js', 'admin-loja.js', 'admin.js', 'auth.js',
  'agenda.js', 'db-service.js', 'defaults.js', 'dynamic-components.js', 'loja.js'
];
fs.mkdirSync(out, { recursive: true });
const allowed = new Set([...files, 'config.js', 'supabase-client.js']);
if (fs.readdirSync(out).some(file => !allowed.has(file))) {
  throw new Error('A pasta dist-servicos contém arquivos extras. Confira antes de publicar.');
}
for (const file of files) {
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  fs.writeFileSync(path.join(out, file), file.endsWith('.html')
    ? source.replaceAll('../app-alimentacao/', './') : source);
}
fs.copyFileSync(path.join(shared, 'supabase-client.js'), path.join(out, 'supabase-client.js'));
fs.writeFileSync(path.join(out, 'config.js'), [
  'const SUPABASE_URL = ' + JSON.stringify(url) + ';',
  'const SUPABASE_ANON_KEY = ' + JSON.stringify(key) + ';',
  'window.STOREFRONT_OWNER = ' + JSON.stringify(store.toLowerCase()) + ';',
  'window.CURRENT_STORE_ID = window.STOREFRONT_OWNER;'
].join('\n'));
