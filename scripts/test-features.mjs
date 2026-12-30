// Pruebas de las funciones nuevas: app instalable (PWA), "Encuentra tu perfume", archivo de productos para Google/Instagram,
// resumen de ventas del panel y cupones de descuento. Se ejecutan con `npm test`.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import vm from 'node:vm';
import { Script } from 'node:vm';
import { renderProductPage, SITE_URL, WHATSAPP, INSTAGRAM } from './lib/seo.mjs';
import { merchantFeed, feedTitle } from './lib/feeds.mjs';

const read = path => readFile(path, 'utf8');
const [indexHtml, template, tiendaJs, adminHtml, adminJs, checkoutHtml, customerJs, buildSite, swSource] = await Promise.all([
  read('index.html'), read('src/index.template.html'), read('tienda.js'), read('admin.html'), read('admin.js'), read('checkout.html'), read('customer.js'), read('scripts/build-site-artifact.mjs'), read('sw.js'),
]);
const products = JSON.parse(await read('perfumes.json'));
// 420 perfumes + los nuevos de La Grada (cuando se aplica su script); algunos pueden estar ocultos (data/precios-2026-09.json).
const ocultables = JSON.parse(await read('data/precios-2026-09.json')).ocultos.length;
const tandasNuevos = await Promise.all(['data/perfumes-nuevos-2026-09.json', 'data/perfumes-nuevos-2026-10.json', 'data/perfumes-nuevos-2026-11.json', 'data/perfumes-nuevos-2026-12.json'].map(async f => JSON.parse(await read(f))));
const nuevosTotal = tandasNuevos.reduce((n, t) => n + Object.keys(t.perfumes).length, 0);
assert(products.length >= 420 - ocultables && products.length <= 420 + nuevosTotal, 'Productos visibles fuera de rango: ' + products.length);
const runUmd = async file => { const ctx = { module: { exports: {} } }; vm.runInNewContext(await read(file), ctx, { filename: file }); return ctx.module.exports; };
const plain = value => JSON.parse(JSON.stringify(value)); // los objetos creados dentro de vm tienen otro prototipo
const idsUsed = (source, pattern) => [...new Set([...source.matchAll(pattern)].map(m => m[1]))];

// ---------------------------------------------------------------- App instalable (PWA)
{
  const manifest = JSON.parse(await read('manifest.webmanifest'));
  assert.equal(manifest.name, 'Elite Scents RD'); assert.equal(manifest.display, 'standalone'); assert.equal(manifest.scope, '/');
  assert(manifest.start_url.startsWith('/'), 'start_url debe ser una ruta del propio sitio');
  const purposes = manifest.icons.map(i => i.purpose);
  assert(purposes.includes('any') && purposes.includes('maskable'), 'Debe haber ícono normal y maskable');
  for (const icon of manifest.icons) {
    const path = icon.src.slice(1); assert(existsSync(path), 'Falta el ícono ' + icon.src);
    const png = await readFile(path); assert.equal(png.toString('latin1', 1, 4), 'PNG');
    const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)], [mw, mh] = icon.sizes.split('x').map(Number);
    assert.deepEqual([w, h], [mw, mh], 'El tamaño real de ' + icon.src + ' debe coincidir con el manifiesto');
  }
  assert(manifest.icons.some(i => i.sizes === '192x192') && manifest.icons.some(i => i.sizes === '512x512'));
  assert.deepEqual([...(await readFile('img/app/apple-touch-icon.png')).subarray(16, 24)], [0, 0, 0, 180, 0, 0, 0, 180], 'apple-touch-icon de 180x180');
  for (const html of [template, indexHtml, renderProductPage(products[0], [])]) {
    assert(html.includes('rel="manifest" href="/manifest.webmanifest"') && html.includes('rel="apple-touch-icon"'), 'Cada página pública enlaza el manifiesto y el ícono de iOS');
    assert(html.includes('src="/pwa.js"'), 'Cada página pública carga pwa.js');
  }
  assert(template.includes('data-install-app'), 'Debe existir el botón de instalar');
  // App del panel: manifiesto propio (otro nombre, otro ícono y solo /admin.html), instalable por separado de la tienda.
  const panel = JSON.parse(await read('admin.webmanifest'));
  assert.equal(panel.id, '/admin.html'); assert.equal(panel.start_url, '/admin.html'); assert.equal(panel.scope, '/admin.html');
  assert.equal(panel.display, 'standalone'); assert.notEqual(panel.name, manifest.name, 'El panel se llama distinto que la tienda');
  assert(panel.short_name.length <= 12, 'El nombre corto cabe debajo del ícono');
  assert.notEqual(panel.id, manifest.id || manifest.start_url, 'Panel y tienda son apps distintas (id diferente)');
  assert(panel.icons.some(i => i.purpose === 'maskable') && panel.icons.some(i => i.sizes === '192x192') && panel.icons.some(i => i.sizes === '512x512'));
  for (const icon of panel.icons) {
    assert(icon.src.startsWith('/img/app/panel-'), 'El panel usa sus propios íconos: ' + icon.src);
    const png = await readFile(icon.src.slice(1)), [mw, mh] = icon.sizes.split('x').map(Number);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [mw, mh], 'Tamaño real de ' + icon.src);
  }
  assert.deepEqual([...(await readFile('img/app/panel-apple-touch-icon.png')).subarray(16, 24)], [0, 0, 0, 180, 0, 0, 0, 180], 'ícono de iPhone del panel de 180x180');
  assert(adminHtml.includes('<link rel="manifest" href="/admin.webmanifest">') && adminHtml.includes('rel="apple-touch-icon" href="/img/app/panel-apple-touch-icon.png"'), 'admin.html enlaza el manifiesto y el ícono del panel');
  assert(!adminHtml.includes('/manifest.webmanifest'), 'El panel no usa el manifiesto de la tienda');
  assert(/<button [^>]*data-install-app="el panel"[^>]*hidden/.test(adminHtml) && adminHtml.includes('<script src="/pwa.js"></script>'), 'El panel tiene su botón de instalar y carga pwa.js');
  assert((await read('admin.css')).includes('[data-install-app][hidden]{display:none!important}'), 'El botón de instalar del panel se oculta cuando no se puede instalar');
  assert(buildSite.includes("'admin.webmanifest'"), 'admin.webmanifest se publica');
  for (const file of ['pwa.js', 'sw.js', 'offline.html', 'manifest.webmanifest', 'aroma.js', 'sales.js']) assert(buildSite.includes("'" + file + "'"), file + ' debe publicarse en _site');
  for (const file of ['pwa.js', 'sw.js', 'aroma.js', 'sales.js']) new Script(await read(file), { filename: file });
  assert(swSource.includes("const VERSION = 'elite-v__BUILD_ID__'") && buildSite.includes('replaceAll(') && buildSite.includes('__BUILD_ID__'), 'El build debe versionar el service worker');
  assert.equal(swSource.match(/__BUILD_ID__/g).length, 1, 'El marcador de versión aparece una sola vez en sw.js');
  assert(await read('offline.html').then(t => t.includes('noindex')), 'offline.html no debe indexarse');
  assert(!/checkout|admin/.test(await read('sitemap.xml').then(t => t)), 'El sitemap no incluye páginas privadas');

  // Simulación del service worker con caches y red falsos.
  const build = () => {
    const stores = new Map(), listeners = {};
    const keyOf = request => typeof request === 'string' ? new URL(request, 'https://tienda.test').href : request.url;
    const caches = {
      async open(name) { if (!stores.has(name)) stores.set(name, new Map()); const store = stores.get(name); return {
        async addAll(urls) { for (const u of urls) store.set(keyOf(u), new Response('precargado ' + u)); },
        async put(request, response) { store.set(keyOf(request), response); },
        async keys() { return [...store.keys()].map(url => ({ url })); },
        async delete(request) { return store.delete(keyOf(request)); } }; },
      async keys() { return [...stores.keys()]; },
      async delete(name) { return stores.delete(name); },
      async match(request) { for (const store of stores.values()) if (store.has(keyOf(request))) return store.get(keyOf(request)).clone(); return undefined; },
    };
    const state = { online: true, fetched: [] };
    const sandbox = {
      caches, URL, Response, Promise,
      // Una respuesta del propio sitio (type "basic"): solo esas se guardan en la caché.
      fetch: async request => { state.fetched.push(keyOf(request)); if (!state.online) throw new TypeError('sin red'); const r = new Response('de la red ' + keyOf(request)); Object.defineProperty(r, 'type', { value: 'basic' }); return r; },
      self: { addEventListener: (type, fn) => { listeners[type] = fn; }, skipWaiting: () => Promise.resolve(), location: { origin: 'https://tienda.test' }, clients: { claim: () => Promise.resolve() } },
    };
    vm.runInNewContext(swSource.replaceAll('__BUILD_ID__', 'prueba'), sandbox, { filename: 'sw.js' });
    const dispatch = request => { let handled = null; listeners.fetch({ request, respondWith: promise => { handled = promise; } }); return handled; };
    const lifecycle = async type => { let work = Promise.resolve(); await listeners[type]({ waitUntil: promise => { work = promise; } }); await work; };
    return { stores, state, dispatch, lifecycle, caches };
  };
  const req = (path, extra = {}) => ({ method: 'GET', url: 'https://tienda.test' + path, mode: 'no-cors', ...extra });
  const sw = build();
  await sw.lifecycle('install');
  assert((await sw.caches.keys()).includes('elite-vprueba-static'), 'install precarga la versión actual');
  assert((await sw.caches.match('/offline.html')), 'la página sin conexión queda precargada');
  await sw.caches.open('elite-vantigua-pages'); await sw.caches.open('otra-app-cache');
  await sw.lifecycle('activate');
  assert(!(await sw.caches.keys()).includes('elite-vantigua-pages'), 'activate borra las copias de versiones anteriores');
  assert((await sw.caches.keys()).includes('otra-app-cache'), 'activate no toca cachés ajenas');
  for (const path of ['/admin.js', '/admin.css', '/admin.webmanifest', '/checkout.css', '/customer.js']) assert.equal(sw.dispatch(req(path)), null, path + ' nunca pasa por el service worker');
  // Panel y carrito: siempre desde la red y nunca guardados; sin internet se muestra la página "Sin conexión".
  for (const path of ['/admin.html', '/checkout.html', '/admin.html?source=app']) {
    let page = await sw.dispatch(req(path, { mode: 'navigate' }));
    assert.match(await page.text(), /de la red/, path + ' con internet llega de la red');
    await new Promise(r => setTimeout(r, 10));
    for (const name of await sw.caches.keys()) for (const key of await (await sw.caches.open(name)).keys()) assert(!/\/(admin|checkout)/.test(key.url), path + ' nunca se guarda en el celular (' + key.url + ')');
    sw.state.online = false;
    page = await sw.dispatch(req(path, { mode: 'navigate' }));
    assert.match(await page.text(), /precargado \/offline\.html/, path + ' sin internet muestra "Sin conexión"');
    sw.state.online = true;
  }
  assert.equal(sw.dispatch({ method: 'POST', url: 'https://tienda.test/', mode: 'no-cors' }), null, 'solo se atienden GET');
  assert.equal(sw.dispatch({ method: 'GET', url: 'https://ozowziumksrudrotulll.supabase.co/rest/v1/products', mode: 'cors' }), null, 'Supabase y otras direcciones externas no se tocan');
  // Página: red primero, copia si no hay red, aviso "sin conexión" si nunca se visitó.
  let response = await sw.dispatch(req('/perfumes/x-1.html', { mode: 'navigate' })); assert.match(await response.text(), /de la red/);
  await new Promise(r => setTimeout(r, 10)); sw.state.online = false;
  response = await sw.dispatch(req('/perfumes/x-1.html', { mode: 'navigate' })); assert.match(await response.text(), /de la red/, 'sin red se muestra la copia guardada');
  response = await sw.dispatch(req('/perfumes/nunca-visitada.html', { mode: 'navigate' })); assert.match(await response.text(), /precargado \/offline\.html/, 'sin red y sin copia: página sin conexión');
  // CSS/JS: red primero (evita mezclar HTML nuevo con JavaScript viejo).
  sw.state.online = true; response = await sw.dispatch(req('/tienda.js')); assert.match(await response.text(), /de la red/);
  await new Promise(r => setTimeout(r, 10)); sw.state.online = false;
  response = await sw.dispatch(req('/tienda.js')); assert.match(await response.text(), /de la red/, 'sin red se usa la copia del JavaScript');
  // Imágenes: copia primero.
  sw.state.online = true; await (await sw.dispatch(req('/img/productos/thumbs/0001.webp'))).text(); await new Promise(r => setTimeout(r, 10));
  sw.state.fetched.length = 0; response = await sw.dispatch(req('/img/productos/thumbs/0001.webp')); assert.match(await response.text(), /de la red/); assert(sw.state.fetched.length === 1, 'la imagen se renueva en segundo plano');
  console.log('App instalable: manifiesto, íconos, páginas y service worker (simulado) correctos.');
}

// ---------------------------------------------------------------- Encuentra tu perfume
{
  const A = await runUmd('aroma.js');
  const expected = { 'Pimienta rosa': 'especiado', 'Toronja rosada': 'fresco', 'Water Peony': 'floral', 'Manzana verde': 'frutal', 'Flor de azahar': 'floral', 'Ámbar gris': 'amaderado', 'Haba tonka': 'dulce', 'Notas marinas': 'fresco', 'Musgo de roble': 'amaderado', 'Cuero': 'especiado', 'Coconut Water': 'frutal', 'Té verde': 'fresco', 'Vainilla': 'dulce', 'Bergamota': 'fresco', 'Oud': 'amaderado', 'Jazmín': 'floral', 'Canela': 'especiado', 'Piña': 'frutal', 'Almizcle': null };
  for (const [note, family] of Object.entries(expected)) assert.equal(A.familyOf(note), family, 'Familia de "' + note + '"');
  const withFamily = products.filter(p => A.familiesOf(p).length);
  // Los perfumes nuevos sin notas verificadas todavía (data/perfumes-nuevos-2026-*.json → notas_pendientes) no tienen familia.
  const pendientes = new Set(tandasNuevos.flatMap(t => t.notas_pendientes.map(Number)));
  assert.equal(withFamily.length, products.filter(p => !pendientes.has(Number(p.id))).length, 'Todos los perfumes con notas deben tener al menos una familia de aroma');
  const perFamily = {}; for (const p of products) for (const f of A.familiesOf(p)) perFamily[f] = (perFamily[f] || 0) + 1;
  for (const family of Object.keys(A.FAMILIES)) assert((perFamily[family] || 0) >= 100, 'La familia ' + family + ' debe tener perfumes suficientes (' + (perFamily[family] || 0) + ')');
  const scenario = (answers, check) => { const { items, total } = A.recommend(products, answers, 6); assert(items.length > 0 && total >= items.length); check(items); return items; };
  scenario({ who: 'hombre', occasion: 'noche', families: ['amaderado', 'especiado'], budget: '5000' }, items => {
    assert(items.every(i => ['hombre', 'unisex'].includes(i.product.gender)), 'Para él: hombre o unisex');
    assert(items.every(i => A.minPrice(i.product) <= 5000), 'Respeta el presupuesto');
    assert(items.every(i => i.product.availability !== 'agotado'));
    assert(items.every(i => i.reasons.length && i.reasons.every(r => r.notes.length)), 'Cada resultado explica por qué coincide');
    assert(items.every((i, n) => n === 0 || items[n - 1].score >= i.score), 'Ordenado por afinidad');
  });
  scenario({ who: 'mujer', occasion: 'calor', families: ['floral', 'frutal'], budget: '3000' }, items => assert(items.every(i => ['mujer', 'unisex'].includes(i.product.gender) && A.minPrice(i.product) <= 3000)));
  const brandCount = {}; A.recommend(products, { who: 'todos', occasion: 'cita', families: [], budget: 'sin' }, 6).items.forEach(i => { brandCount[i.product.brand] = (brandCount[i.product.brand] || 0) + 1; });
  assert(Object.values(brandCount).every(n => n <= 2), 'Máximo 2 perfumes por marca en la lista');
  assert.equal(A.recommend(products, {}, 6).items.length, 6, 'Sin respuestas también se sugiere una selección');
  assert.equal(A.recommend(products, { who: 'mujer', families: ['frutal'], budget: '1' }, 6).items.length, 0, 'Un presupuesto imposible no devuelve nada');
  const soldOut = [{ id: 1, name: 'A', brand: 'X', gender: 'unisex', price: 'RD$1,000', availability: 'agotado', notes_top: ['Vainilla'], notes_heart: [], notes_base: [] }];
  assert.equal(A.recommend(soldOut, { families: ['dulce'] }).items.length, 0, 'No se recomiendan perfumes agotados');
  assert.match(A.describeAnswers({ who: 'hombre', occasion: 'noche', families: ['amaderado', 'especiado'], budget: '5000' }), /para él.*noche.*amaderado y ámbar.*especiado e intenso.*RD\$5,000/);
  assert.equal(A.STEPS.length, 4);
  // Pantalla: todos los elementos que usa tienda.js existen en la plantilla y aroma.js carga antes.
  const finderIds = idsUsed(tiendaJs, /\$\('#(finder[A-Za-z]*)'\)/g);
  assert(finderIds.length >= 12); for (const id of finderIds) assert(template.includes('id="' + id + '"'), 'Falta #' + id + ' en la plantilla');
  assert(template.indexOf('/aroma.js') > -1 && template.indexOf('/aroma.js') < template.indexOf('/tienda.js'), 'aroma.js debe cargar antes que tienda.js');
  assert((template.match(/data-open-finder/g) || []).length >= 2, 'El buscador debe tener al menos dos accesos');
  assert(tiendaJs.includes("if(finderDialog&&Aroma)"), 'Sin aroma.js la tienda debe seguir funcionando');
  console.log('Encuentra tu perfume: familias de los ' + products.length + ' perfumes, recomendaciones y pantalla correctas.');
}

// ---------------------------------------------------------------- Archivo de productos para Google / Instagram
{
  const { xml, included, skipped } = merchantFeed(products, new Date('2026-09-21T12:00:00Z'));
  assert.equal(included + skipped.length, products.length); assert(included >= products.length - 10, 'Casi todos los perfumes deben estar en el archivo (' + included + ')');
  assert.equal((xml.match(/<item>/g) || []).length, included); assert.equal((xml.match(/<\/item>/g) || []).length, included);
  assert(!/&(?!amp;|lt;|gt;|quot;|#39;)/.test(xml), 'El XML no puede tener & sin escapar');
  assert(!Array.from(xml).some(ch => { const c = ch.codePointAt(0); return c < 9 || c === 11 || c === 12 || (c > 13 && c < 32); }), 'Sin caracteres de control');
  const items = xml.split('<item>').slice(1);
  for (const item of items) {
    for (const tag of ['g:id', 'title', 'description', 'link', 'g:image_link', 'g:availability', 'g:price', 'g:brand', 'g:condition']) assert(item.includes('<' + tag + '>'), 'Falta ' + tag);
    assert.match(item.match(/<g:price>([^<]*)<\/g:price>/)[1], /^\d+\.\d{2} DOP$/);
    assert.match(item.match(/<g:availability>([^<]*)<\/g:availability>/)[1], /^(in_stock|out_of_stock|backorder)$/);
    assert(item.match(/<link>([^<]*)<\/link>/)[1].startsWith(SITE_URL + '/perfumes/'));
    assert(item.match(/<g:image_link>([^<]*)<\/g:image_link>/)[1].startsWith('https://'), 'La foto debe ser una URL completa');
    assert(item.match(/<title>([^<]*)<\/title>/)[1].length <= 150);
  }
  assert(skipped.every(s => s.reason === 'varias presentaciones' || s.reason === 'sin foto' || s.reason === 'sin precio'));
  const sample = { id: 9999, name: 'Prueba Uno', brand: 'Marca', size: '100 ML', gender: 'mujer', price: 'RD$2,700', original_price: 'RD$3,000', offer_ends_at: '2026-10-01T04:00:00Z', availability: 'encargo', image_url: '/img/productos/9999-x.jpg', description: 'Fragancia & más <b>', notes_top: ['A'], notes_heart: [], notes_base: [] };
  const offer = merchantFeed([sample, { ...sample, id: 10000, image_url: null }, { ...sample, id: 10001, price: 'RD$3,550 / RD$4,150', original_price: null }], new Date('2026-09-21T12:00:00Z'));
  assert.equal(offer.included, 1); assert.deepEqual(offer.skipped.map(s => s.reason), ['sin foto', 'varias presentaciones']);
  assert(offer.xml.includes('<g:price>3000.00 DOP</g:price>') && offer.xml.includes('<g:sale_price>2700.00 DOP</g:sale_price>'), 'La oferta usa price (normal) y sale_price (oferta)');
  assert(offer.xml.includes('<g:sale_price_effective_date>2026-09-21T12:00:00Z/2026-10-01T04:00:00Z</g:sale_price_effective_date>'));
  assert(offer.xml.includes('<g:availability>backorder</g:availability>') && offer.xml.includes('<g:gender>female</g:gender>'));
  assert(offer.xml.includes('Fragancia &amp; más &lt;b&gt;'), 'El texto se escapa');
  assert.equal(feedTitle({ name: 'Lattafa Asad', brand: 'Lattafa', size: '100 ML' }), 'Lattafa Asad 100 ML', 'No repite la marca');
  assert(buildSite.includes("'/feeds/productos.xml'"), 'El build publica /feeds/productos.xml');
  console.log('Archivo de productos: ' + included + ' perfumes válidos (omitidos ' + skipped.length + ').');
}

// ---------------------------------------------------------------- Resumen de ventas
{
  const S = await runUmd('sales.js');
  assert.equal(S.amountOf({ amount: 'RD$7,500' }), 7500); assert.equal(S.amountOf({ amount: 'RD$3,550 / RD$4,150' }), 3550); assert.equal(S.amountOf({ amount: 'Por confirmar' }), 0); assert.equal(S.amountOf({}), 0);
  assert.deepEqual(plain(S.parseItems('2x Dior Sauvage EDP (100 ML)\n1x Lattafa Asad')), [{ name: 'Dior Sauvage EDP', qty: 2 }, { name: 'Lattafa Asad', qty: 1 }]);
  assert.deepEqual(plain(S.parseItems('3 × Armaf Club · 100 ML; Versace Eros')), [{ name: 'Armaf Club', qty: 3 }, { name: 'Versace Eros', qty: 1 }]);
  assert.deepEqual(plain(S.parseItems('')), []);
  const now = new Date(2026, 8, 21, 15, 0), at = (daysAgo, hour = 12) => new Date(2026, 8, 21 - daysAgo, hour).toISOString();
  const order = (id, daysAgo, status, amount, items) => ({ id, created_at: at(daysAgo), status, amount, items });
  const orders = [order(1, 0, 'nuevo', 'RD$3,500', '1x Lattafa Asad (100 ML)'), order(2, 1, 'confirmado', 'RD$7,500', '2x Dior Sauvage EDP (100 ML)\n1x Lattafa Asad (100 ML)'), order(3, 3, 'entregado', 'RD$4,000', '1x Armaf Club de Nuit'),
    order(4, 5, 'cancelado', 'RD$9,999', '1x Perfume cancelado'), order(5, 12, 'enviado', 'RD$5,000', '1x Dior Sauvage EDP'), order(6, 40, 'entregado', 'RD$6,000', '1x Versace Eros'), order(7, 50, 'confirmado', 'RD$3,000', '1x Lattafa Asad'), { id: 8, created_at: 'no es fecha', status: 'entregado', amount: 'RD$1,000', items: '' }];
  const customers = [{ pedidos: 2, origen: { fuente: 'l.instagram.com' } }, { pedidos: 1, origen: { fuente: 'www.google.com' } }, { pedidos: 0, origen: { fuente: 'directo' } }, { pedidos: 1, origen: { fuente: 'x', utm: { source: 'instagram' } } }, { pedidos: 0, origen: { fuente: 'sin consentimiento' } }, { pedidos: 0 }];
  const s30 = S.summarize(orders, customers, { period: '30', now });
  assert.deepEqual([s30.totals.received, s30.totals.soldCount, s30.totals.sales, s30.totals.average, s30.totals.pendingCount, s30.totals.pendingAmount, s30.totals.cancelled], [5, 3, 16500, 5500, 1, 3500, 1]);
  assert.deepEqual([s30.previous.received, s30.previous.sales], [2, 9000]);
  assert.equal(S.change(s30.totals.received, s30.previous.received), 150); assert.equal(S.change(s30.totals.sales, s30.previous.sales), 83); assert.equal(S.change(5, 0), null);
  assert.equal(s30.days.length, 30); assert.equal(s30.days.at(-1).orders, 1, 'hoy: 1 pedido'); assert.equal(s30.days.reduce((n, d) => n + d.orders, 0), 4, 'los cancelados no cuentan en el gráfico');
  assert.equal(s30.days.reduce((n, d) => n + d.sales, 0), 16500);
  assert.deepEqual(plain(s30.top.map(t => [t.name, t.units, t.orders])), [['Dior Sauvage EDP', 3, 2], ['Lattafa Asad', 2, 2], ['Armaf Club de Nuit', 1, 1]], 'Los más pedidos suman unidades y omiten cancelados');
  assert.equal(S.summarize(orders, customers, { period: 'today', now }).totals.received, 1);
  assert.equal(S.summarize(orders, customers, { period: 'today', now }).days.length, 1);
  assert.equal(S.summarize(orders, customers, { period: '7', now }).days.length, 7);
  const all = S.summarize(orders, customers, { period: 'all', now }); assert.equal(all.previous, null); assert.equal(all.totals.received, 7, 'la fecha inválida no se cuenta'); assert.equal(all.days.length, 51);
  assert.equal(S.summarize([], [], { period: 'all', now }).days.length, 1);
  assert.deepEqual(plain(s30.origins.map(o => [o.name, o.accounts, o.buyers, o.orders])), [['Instagram', 2, 2, 3], ['Directo (escribió la dirección o la guardó)', 1, 0, 0], ['Google', 1, 1, 1], ['Sin datos', 1, 0, 0], ['Sin permiso de cookies', 1, 0, 0]].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'es')));
  for (const [source, name] of [['l.facebook.com', 'Facebook'], ['wa.me', 'WhatsApp'], ['www.tiktok.com', 'TikTok'], ['t.co', 'X / Twitter'], ['www.ejemplo.do', 'ejemplo.do']]) assert.equal(S.originName({ fuente: source }), name, source);
  const ids = idsUsed(adminJs, /\$\('#((?:sales|coupon|coupons)-[a-z-]+)'\)/g);
  assert(ids.length >= 10); for (const id of ids) assert(adminHtml.includes('id="' + id + '"'), 'Falta #' + id + ' en admin.html');
  assert(adminHtml.indexOf('/sales.js') > -1 && adminHtml.indexOf('/sales.js') < adminHtml.indexOf('/admin.js'), 'sales.js carga antes que admin.js');
  assert(adminHtml.includes('data-sales-metric="orders"') && adminHtml.includes('data-sales-metric="sales"'));
  assert(!/style="/.test(adminHtml), 'El panel no usa estilos en línea (su política de seguridad los bloquea)');
  console.log('Resumen de ventas: totales, comparación, gráfico, más pedidos y orígenes correctos.');
  // Consulta por mes: meses desde el primer pedido, cifras del mes, comparación con el anterior, días, perfumes vendidos
  // (solo pedidos confirmados) y la lista de pedidos.
  const local = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
  const mo = [
    { id: 11, created_at: local(2026, 8, 30), status: 'entregado', amount: 'RD$3,000', items: '1x Lattafa Asad' },
    { id: 12, created_at: local(2026, 9, 1, 0), status: 'entregado', amount: 'RD$5,500', items: '2x Lattafa Asad (100 ML)' },
    { id: 13, created_at: local(2026, 9, 15), status: 'confirmado', amount: 'RD$4,150', items: '1x Club de Nuit Maleka' },
    { id: 14, created_at: local(2026, 9, 30, 23), status: 'nuevo', amount: 'RD$2,850', items: '1x Nitro Gold' },
    { id: 15, created_at: local(2026, 9, 20), status: 'cancelado', amount: 'RD$9,000', items: '3x Nitro Gold' },
    { id: 16, created_at: local(2026, 10, 2), status: 'enviado', amount: 'RD$2,750', items: '1x Winsome' },
    { id: 17, created_at: 'fecha mala', status: 'entregado', amount: 'RD$1,000', items: '1x X' },
  ];
  const hoy = new Date(2026, 9, 20, 10);
  assert.deepEqual(plain(S.monthOptions(mo, hoy)), ['2026-10', '2026-09', '2026-08'], 'Meses desde el primer pedido');
  assert.deepEqual(plain(S.monthOptions([], hoy)), ['2026-10'], 'Sin pedidos: el mes de hoy');
  assert.equal(S.monthLabel('2026-09'), 'Septiembre de 2026'); assert.throws(() => S.monthRange('2026-13'));
  const sep = S.monthSummary(mo, '2026-09');
  assert.deepEqual([sep.totals.received, sep.totals.soldCount, sep.totals.sales, sep.totals.average, sep.totals.pendingCount, sep.totals.pendingAmount, sep.totals.cancelled], [4, 2, 9650, 4825, 1, 2850, 1], 'Cifras de septiembre (el 1 a medianoche y el 30 a las 11 p. m. cuentan)');
  assert.deepEqual([sep.previous.soldCount, sep.previous.sales], [1, 3000], 'Agosto para comparar');
  assert.equal(sep.days.length, 30); assert.equal(sep.days[0].sales, 5500); assert.equal(sep.days[29].orders, 1); assert.equal(sep.days[19].orders, 0, 'Los cancelados no cuentan en el gráfico');
  assert.deepEqual(plain(sep.products.map(p => [p.name, p.units, p.orders])), [['Lattafa Asad', 2, 1], ['Club de Nuit Maleka', 1, 1]], 'Perfumes vendidos: sin los nuevos ni los cancelados');
  assert.equal(sep.units, 3); assert.deepEqual(plain(sep.orders.map(o => o.id)), [14, 15, 13, 12], 'Pedidos del mes, el más reciente primero');
  const tabla = S.monthsTable(mo, 3, hoy);
  assert.deepEqual(plain(tabla.map(r => [r.month, r.soldCount, r.sales])), [['2026-10', 1, 2750], ['2026-09', 2, 9650], ['2026-08', 1, 3000]], 'Mes por mes');
  assert.equal(S.statusName({ status: 'nuevo' }), 'Por confirmar'); assert.equal(S.statusName({}), 'Por confirmar');
  const mesIds = idsUsed(adminJs, /\$\('#(month-[a-z-]+)'\)/g);
  assert(mesIds.length >= 10); for (const id of mesIds) assert(adminHtml.includes('id="' + id + '"'), 'Falta #' + id + ' en admin.html');
  assert(/id="sales-card" data-view="ventas" data-tab="resumen"/.test(adminHtml) && /id="month-card" data-view="ventas" data-tab="mes" data-tab-label="Consulta por mes"/.test(adminHtml), 'Ventas: «Resumen» y «Consulta por mes»');
  assert(adminJs.includes("'ventas-' + monthSelected + '-elite-scents.csv'") && adminJs.includes('F.toCsv(rows)'), 'El mes se descarga para Excel (con BOM, como los demás archivos)');
  console.log('Ventas por mes: meses, cifras, comparación, días, perfumes, pedidos y tabla correctos.');
}

// ---------------------------------------------------------------- Cupones de descuento
{
  const sql = await read('supabase/migrations/20260921130000_cupones.sql');
  const code = sql.replace(/^--.*$/gm, '');
  assert(!/create or replace function public\.place_customer_order\s*\(/i.test(code), 'La migración NO debe reemplazar la función original place_customer_order');
  assert(/do \$\$[\s\S]*to_regprocedure\('public\.place_customer_order\(jsonb\)'\) is null[\s\S]*raise exception/i.test(code), 'Debe comprobar que existe la función original antes de cambiar nada');
  for (const table of ['coupons', 'coupon_redemptions', 'coupon_attempts']) assert(new RegExp('alter table public\\.' + table + ' enable row level security', 'i').test(code), 'RLS en ' + table);
  assert(/revoke all on public\.coupons, public\.coupon_redemptions, public\.coupon_attempts from anon, authenticated/i.test(code));
  assert(!/grant[^;]*coupon_attempts/i.test(code), 'Nadie lee coupon_attempts');
  assert((code.match(/security definer/gi) || []).length === 3 && (code.match(/set search_path = ''/g) || []).length === 3, 'Las 3 funciones son SECURITY DEFINER con search_path vacío');
  assert(/revoke all on function public\.preview_coupon\(text, bigint\[\], numeric\) from public, anon/i.test(code) && /grant execute on function public\.preview_coupon\(text, bigint\[\], numeric\) to authenticated/i.test(code));
  assert(/revoke all on function public\.place_customer_order_con_cupon\(jsonb, text\) from public, anon/i.test(code) && /grant execute on function public\.place_customer_order_con_cupon\(jsonb, text\) to authenticated/i.test(code));
  assert(/revoke all on function private\.coupon_evaluate\([^)]*\) from public, anon, authenticated/i.test(code), 'coupon_evaluate no es pública');
  assert(/for update/i.test(code), 'El cupón se bloquea para no pasarse del máximo de usos');
  assert(/private\.is_store_admin\(\)/.test(code) && /create policy "Admins gestionan cupones"/i.test(code));
  assert(code.includes("select to_jsonb(public.place_customer_order($1))"), 'El pedido se crea con la función original');
  // Navegador: el descuento nunca viaja desde el cliente y sin código se usa la función de siempre.
  assert(customerJs.includes("code?await authFetch('/rest/v1/rpc/place_customer_order_con_cupon'") && customerJs.includes("await authFetch('/rest/v1/rpc/place_customer_order',{method:'POST',body:JSON.stringify({p_items:payload})})"));
  assert(!/p_discount|p_total|discount_amount\s*:/.test(customerJs), 'El navegador no envía descuentos ni totales');
  assert(customerJs.includes("rpc/preview_coupon") && customerJs.includes('p_coupon:code'));
  for (const id of idsUsed(customerJs, /\$\('#((?:coupon|applyCoupon|removeCoupon|finalRow|finalTotal)[A-Za-z]*)'\)/g)) assert(checkoutHtml.includes('id="' + id + '"'), 'Falta #' + id + ' en checkout.html');
  assert(checkoutHtml.includes('id="couponBox" class="coupon-box hidden"'), 'La caja del cupón empieza oculta hasta comprobar que existe en Supabase');
  for (const id of ['coupon-form', 'coupons-body', 'coupons-notice', 'coupons-clean', 'coupons-refresh']) assert(adminHtml.includes('id="' + id + '"'));
  // Eliminar cupones ya usados: segunda migración (el historial de usos se borra con el cupón; los pedidos no se tocan).
  const removeSql = (await read('supabase/migrations/20260921140000_cupones_eliminar.sql')).replace(/^--.*$/gm, '');
  assert(/on delete cascade/i.test(removeSql) && /foreign key \(coupon_code\) references public\.coupons \(code\)/i.test(removeSql), 'El historial de usos se borra junto con el cupón');
  assert(/raise exception[\s\S]*20260921130000_cupones\.sql/i.test(removeSql), 'Comprueba que la migración de cupones ya esté aplicada');
  assert(!/\b(drop table|truncate|delete from|update public\.orders|alter table public\.orders)\b/i.test(removeSql), 'No toca pedidos ni borra datos');
  assert(adminJs.includes('async function deleteCoupons(') && adminJs.includes('cupones_eliminar') && adminJs.includes("code=in.("), 'El panel elimina uno o varios cupones');
  assert(adminJs.includes('también se borra su historial de usos') && adminJs.includes('los pedidos conservan el cupón'), 'El panel avisa qué se borra antes de eliminar un cupón usado');
  assert(!adminJs.includes('no se puede eliminar. Desactívalo'), 'Ya no se rechaza eliminar un cupón usado');
  assert(adminJs.includes("['Vencido', 'Agotado', 'Inactivo'].includes(couponState(c))"), 'Limpiar solo quita cupones vencidos, agotados o desactivados (nunca activos ni programados)');
  assert(/Prefer:\s*'return=minimal'/.test(adminJs.slice(adminJs.indexOf('// --- Cupones de descuento'))));
  assert(!/e\.currentTarget\.reset\(\)/.test(adminJs), 'currentTarget es null después de un await: el formulario se guarda antes');
  const security = await read('scripts/check-supabase-security.mjs');
  assert(security.includes('preview_coupon'), 'La revisión de seguridad también prueba las funciones de cupones');
  console.log('Cupones: migración segura (RLS, permisos, función original intacta) y pantallas conectadas.');
}

// ---------------------------------------------------------------- Google Search Console
{
  const files = (await readdir('.')).filter(name => /^google[0-9a-f]{16}\.html$/.test(name));
  assert(files.length >= 1, 'Debe existir el archivo de verificación de Search Console en la raíz');
  for (const name of files) assert.equal(await read(name), 'google-site-verification: ' + name, name + ' debe tener exactamente el texto que pide Google (sin saltos de línea ni cambios)');
  assert(buildSite.includes('google[0-9a-f]{16}') && buildSite.includes('OUT + \'/\' + name'), 'El build publica el archivo de verificación en _site');
  console.log('Search Console: archivo de verificación ' + files.join(', ') + ' intacto y publicado por el build.');
}

// ---------------------------------------------------------------- Canales oficiales
{
  const page = await read('canales-oficiales.html');
  const handle = INSTAGRAM.replace('https://www.instagram.com/', '').replace(/\/$/, '');
  const phone = WHATSAPP.replace(/^1(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3');
  assert.equal(handle, 'elite.scentsrd', 'El usuario oficial de Instagram');
  for (const text of [INSTAGRAM, '@' + handle, 'https://wa.me/' + WHATSAPP, phone, SITE_URL + '/', new URL(SITE_URL).host]) assert(page.includes(text), 'La página de canales oficiales debe incluir ' + text);
  // Los datos de contacto de la página son los mismos que usa el resto del sitio (evita errores de tipeo).
  assert(template.includes(INSTAGRAM) && template.includes('https://wa.me/' + WHATSAPP) && template.includes('tel:+' + WHATSAPP));
  const links = [...page.matchAll(/<a [^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)].map(m => m[0]);
  for (const tag of links.filter(t => t.includes('target="_blank"'))) assert(tag.includes('rel="noopener noreferrer"'), 'Los enlaces externos usan rel="noopener noreferrer": ' + tag.slice(0, 60));
  assert(page.includes('content="index,follow"') && page.includes('rel="canonical" href="' + SITE_URL + '/canales-oficiales.html"'), 'La página se puede indexar y tiene su canonical');
  assert(/Content-Security-Policy/.test(page) && (page.match(/<script src=/g) || []).length === 1 && page.includes('<script src="/cookies.js">'), 'Solo carga cookies.js y tiene su política de seguridad');
  const ld = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'WebPage'); assert.equal(ld.about['@id'], SITE_URL + '/#organization'); assert.equal(ld.isPartOf['@id'], SITE_URL + '/#website');
  assert(!/elite\.scents\.rd/i.test(page), 'La página no nombra cuentas de terceros');
  assert(!/(cuenta bancaria|número de cuenta|transferencia a)/i.test(page), 'La página no inventa datos de pago');
  // Se enlaza desde todos los pies de página públicos y se publica.
  for (const [name, html] of [['portada', template], ['página de perfume', renderProductPage(products[0], [])], ['pedidos y envíos', await read('pedidos-envios.html')], ['privacidad', await read('privacidad.html')]]) assert(html.includes('href="/canales-oficiales.html"'), 'El pie de página de ' + name + ' enlaza a los canales oficiales');
  assert(buildSite.includes("'canales-oficiales.html'"), 'El build publica canales-oficiales.html');
  assert((await read('scripts/build-catalog.mjs')).includes("path: 'canales-oficiales.html'") && (await read('sitemap.xml')).includes(SITE_URL + '/canales-oficiales.html'), 'Está en el sitemap');
  console.log('Canales oficiales: página, enlaces y datos de contacto correctos.');
}

// ---------------------------------------------------------------- Encuesta con cupón personal
{
  const S = await runUmd('survey.js'), Q = S.QUESTIONS;
  assert(Q.length >= 5 && Q.length <= 12, 'Entre 5 y 12 preguntas (la base de datos acepta hasta 12)');
  assert.equal(new Set(Q.map(q => q.id)).size, Q.length, 'Cada pregunta tiene un id distinto');
  for (const q of Q) {
    assert.match(q.id, /^[a-z_]{1,40}$/, 'id válido para la base de datos: ' + q.id);
    for (const o of q.options || []) assert(o.length <= 80, 'Opción de hasta 80 letras: ' + o);
    if (q.type === 'multi') assert(q.max && q.max <= 10, q.id + ': máximo de opciones');
    if (q.type === 'text' || q.type === 'longtext') assert(q.max && q.max <= 300, q.id + ': texto de hasta 300 letras');
  }
  assert(Q.filter(q => q.required).length >= 4, 'Al menos 4 preguntas obligatorias (la base de datos exige 4 respondidas)');
  const full = { para_quien: 'Para mí', aromas: ['Dulces', 'Dulces', 'Florales', 'Inventada', 'Frutales', 'Amaderados'], ocasion: 'Siempre', presupuesto: 'Menos de RD$3,000', favorito: '  Lattafa   Khamrah ', como_nos_conociste: 'Instagram', mejorar: '', otra: 'x' };
  const c = S.clean(full);
  assert.deepEqual(plain(c.missing), []);
  assert.deepEqual(plain(c.answers.aromas), ['Dulces', 'Florales', 'Frutales'], 'Varias opciones: sin repetidas, sin opciones inventadas y hasta el máximo');
  assert.equal(c.answers.favorito, 'Lattafa Khamrah', 'Texto recortado y sin espacios de más');
  assert(!('mejorar' in c.answers) && !('otra' in c.answers), 'No guarda respuestas vacías ni preguntas desconocidas');
  assert(JSON.stringify(c.answers).length < 3000, 'Cabe en el límite de la base de datos');
  assert.deepEqual(plain(S.clean({ para_quien: 'Otra cosa' }).missing), plain(Q.filter(q => q.required).map(q => q.id)), 'Detecta las obligatorias sin responder');
  const t = S.tally([{ answers: c.answers, created_at: '2026-09-23T10:00:00Z' }, { answers: { para_quien: 'Para regalar', aromas: ['Dulces'], mejorar: 'Más perfumes árabes' }, created_at: '2026-09-23T11:00:00Z' }]);
  const aromas = t.find(x => x.id === 'aromas'), dulces = aromas.options.find(o => o.label === 'Dulces');
  assert.equal(aromas.answered, 2); assert.equal(dulces.count, 2); assert.equal(dulces.percent, 100);
  assert.deepEqual(plain(t.find(x => x.id === 'mejorar').texts.map(x => x.text)), ['Más perfumes árabes']);
  const csv = S.toCsv([{ created_at: '2026-09-23T10:00:00Z', coupon_code: 'ES-ABCDEF', answers: { ...c.answers, favorito: '=HYPERLINK("http://x")', mejorar: 'Precios, "mejores"' } }]);
  assert(csv.startsWith('﻿'), 'El archivo para Excel lleva BOM (así se ven bien las tildes)');
  assert(csv.includes('"\'=HYPERLINK(""http://x"")"'), 'Un texto que empieza con = no se convierte en fórmula en Excel');
  assert(csv.includes('"Precios, ""mejores"""'), 'Comas y comillas escapadas');
  assert.equal(csv.trim().split('\r\n').length, 2, 'Encabezado y una fila');
  const page = await read('encuesta.html'), pageJs = await read('encuesta.js');
  assert(page.includes('<form method="post" id="surveyForm"') && page.includes('content="noindex,follow"'), 'La encuesta no se indexa en Google');
  assert(page.indexOf('/survey.js') > -1 && page.indexOf('/survey.js') < page.indexOf('/encuesta.js'), 'survey.js carga antes que encuesta.js');
  assert(pageJs.includes("'elite-survey-pending-v1'") && pageJs.includes("'/checkout.html?encuesta=1'") && pageJs.includes('rpc/survey_info'), 'La encuesta guarda las respuestas y lleva a la cuenta');
  assert(customerJs.includes("SURVEY_KEY='elite-survey-pending-v1'") && customerJs.includes('rpc/submit_survey') && customerJs.includes('rpc/my_survey_coupon'), 'Al entrar a la cuenta se envía la encuesta y se muestra el cupón');
  for (const id of ['surveyBox', 'surveyLoginNote']) assert(checkoutHtml.includes('id="' + id + '"'), 'checkout.html tiene #' + id);
  assert(template.includes('id="encuesta-promo" hidden') && template.includes('href="/encuesta.html"') && tiendaJs.includes('rpc/survey_info'), 'La portada muestra la promoción solo si la encuesta está activa');
  for (const id of ['survey-card', 'survey-form', 'survey-kpis', 'survey-results', 'survey-csv', 'survey-copy', 'survey-notice', 'survey-refresh']) assert(adminHtml.includes('id="' + id + '"'), 'El panel tiene #' + id);
  assert(adminHtml.indexOf('/survey.js') < adminHtml.indexOf('/admin.js'), 'survey.js carga antes que admin.js');
  assert(adminJs.includes('source=is.null') && adminJs.includes('/rest/v1/survey_responses?select=*&order=id.asc'), 'Los cupones de la encuesta no llenan la lista de cupones y las respuestas entran en el respaldo');
  for (const f of ['encuesta.html', 'encuesta.js', 'survey.js']) assert(buildSite.includes("'" + f + "'"), f + ' se publica');
  assert(!(await read('sitemap.xml')).includes('encuesta'), 'La encuesta no va al sitemap');
  assert((await read('privacidad.html')).includes('Encuesta de clientes'), 'La política de privacidad explica la encuesta');
  const sql = (await read('supabase/migrations/20260923120000_encuesta.sql')).replace(/^--.*$/gm, '');
  assert(/revoke all on function public\.submit_survey\(jsonb, text\) from public, anon/i.test(sql) && /grant execute on function public\.submit_survey\(jsonb, text\) to authenticated/i.test(sql), 'Solo con sesión se envía la encuesta');
  assert(/drop function if exists public\.submit_survey\(jsonb\);/i.test(sql), 'La versión vieja de submit_survey se borra (evita que haya dos y Supabase no sepa cuál usar)');
  // Uno por persona: dispositivo, cédula o teléfono, y conexión (IP cifrada), también al pagar.
  assert(/'dispositivo'/.test(sql) && /'identidad'/.test(sql) && /'conexion'/.test(sql) && /survey_ip_days/.test(sql), 'Revisa dispositivo, identidad y conexión');
  assert(/encode\(sha256\(/.test(sql) && /ip_pepper/.test(sql) && !/ip_hash\s*text\s*,?\s*--.*texto/i.test(sql), 'La IP se guarda cifrada con una clave secreta propia');
  assert(/cf-connecting-ip/.test(sql) && /split_part\(coalesce\(\w+ ->> 'x-forwarded-for', ''\), ',', 1\)/.test(sql), 'IP según Cloudflare o la primera de x-forwarded-for (lo que recomienda Supabase)');
  assert(/set_masklen\(v_addr, 64\)/.test(sql) && /::ffff:0\.0\.0\.0\/96/.test(sql), 'IPv6: se agrupa por la red de la casa (/64); las IPv4 escritas como IPv6 cuentan como IPv4');
  assert(/when v_c\.source = 'encuesta' and private\.survey_identity_used\(p_uid\)/.test(sql), 'Al pagar se revisa otra vez la cédula y el teléfono');
  assert(/alter table public\.survey_blocks enable row level security/i.test(sql) && /revoke all on public\.survey_blocks from anon, authenticated/i.test(sql), 'La lista de bloqueos solo la ve el administrador');
  assert(/revoke all on private\.app_secrets from public, anon, authenticated/i.test(sql), 'La clave secreta no la lee nadie de afuera');
  assert(customerJs.includes("localStorage.getItem('elite-device-id-v1')") && customerJs.includes('p_device:deviceId()'), 'La cuenta envía el identificador al azar del navegador');
  assert(customerJs.includes('if(r.blocked||'), 'Si se bloquea por repetido, no se vuelve a intentar en cada entrada');
  assert(adminHtml.includes('name="survey_ip_days"') && adminJs.includes('survey_ip_days: Number(') && adminJs.includes("/rest/v1/survey_blocks?select=reason,created_at"), 'El panel ajusta los días de la conexión y muestra los bloqueos');
  assert(adminJs.includes("/^ES-/.test(code)"), 'Los códigos ES- quedan reservados para la encuesta');
  assert(!adminJs.includes("survey_responses?select=*&order=created_at.desc"), 'El panel no descarga las huellas (IP cifrada, dispositivo) para mostrar resultados');
  const privacy = await read('privacidad.html');
  assert(privacy.includes('identificador al azar de tu navegador') && privacy.includes('versión cifrada de tu dirección IP'), 'La privacidad explica cómo se evita el abuso');
  assert(/grant execute on function public\.survey_info\(\) to anon, authenticated/i.test(sql), 'La información pública de la encuesta la ve cualquiera');
  assert(/alter table public\.survey_responses enable row level security/i.test(sql) && /revoke all on public\.survey_responses from anon, authenticated/i.test(sql), 'Respuestas con RLS');
  assert(/v_c\.user_id is not null and v_c\.user_id is distinct from p_uid/.test(sql), 'Un cupón personal solo lo usa su dueño');
  assert(/gen_random_uuid\(\)/.test(sql) && /pg_advisory_xact_lock/.test(sql), 'Código al azar y sin duplicados por envíos simultáneos');
  console.log('Encuesta: preguntas, limpieza, resultados, Excel, página, carrito, panel y migración correctos.');
}
// ---------------------------------------------------------------- Cobros, precios sugeridos, ganancia y compras (finanzas.js)
{
  const F = await runUmd('finanzas.js');
  const eq = (actual, expected, message) => assert.deepEqual(plain(actual), expected, message); // los objetos de vm tienen otro prototipo
  // Parámetros de EJEMPLO (los reales están solo en la base de datos, nunca en GitHub).
  const params = { logistica: 100, ganancia_minima: 500, curva: [[1000, 0.5], [3000, 0.3]], estrategias: { gancho: { factor: 0.8, descuento: 0.1 }, normal: { factor: 1, descuento: 0.05 }, exclusivo: { factor: 1.2, descuento: 0 } } };
  assert.equal(F.validParams({}), null, 'Sin fórmula no hay sugeridos');
  assert.equal(F.suggestPrice(0, 'normal', params), null);
  assert.equal(F.suggestPrice(1900, 'normal', params).price, 2850, 'costo 1,900: margen interpolado 40% → 2,800 → termina en 50');
  assert.equal(F.suggestPrice(1900, 'normal', params, 2600).price, 2550, 'la competencia baja el precio, pero nunca del piso de ganancia');
  assert.equal(F.suggestPrice(400, 'gancho', params).price, 1050, 'costo bajo: manda la ganancia mínima');
  assert.equal(F.suggestPrice(9900, 'exclusivo', params).price, 13650, 'por encima de la curva se usa el último margen');
  for (const c of [300, 1234, 2750, 5000, 14900]) for (const st of ['gancho', 'normal', 'exclusivo']) for (const comp of [null, 1000, 99999]) {
    const r = F.suggestPrice(c, st, params, comp);
    assert(r.price % 100 === 50 && r.price >= c + params.logistica + params.ganancia_minima, 'Siempre termina en 50 y deja la ganancia mínima: ' + c + ' ' + st + ' ' + comp);
  }
  assert.equal(F.suggestText([1900, 2400], 'normal', params, 2600).text, 'RD$2,550 / RD$3,350', 'Un sugerido por presentación');
  eq(plain(F.currentProfit({ price: 'RD$3,000' }, [1900], params)).map(x => x.profit), [1000]);
  // Revisión del precio de hoy: ±RD$50 no cuenta, «a nivel de la competencia», piso y tope de RD$6,950.
  const review = (price, costs, extra = {}) => F.reviewPrice({ price, availability: 'disponible', ...extra }, costs, extra.strategy || 'normal', params, extra.competitor);
  assert.equal(review('RD$2,900', [1900]).differs, false, 'RD$50 sobre el sugerido (2,850) se mantiene');
  eq([review('RD$3,000', [1900]).differs, review('RD$3,000', [1900]).text, review('RD$3,000', [1900]).items[0].state], [true, 'RD$2,850', 'alto']);
  eq([review('RD$2,700', [1900]).text, review('RD$2,700', [1900]).items[0].state], ['RD$2,850', 'bajo'], 'Por debajo del sugerido: puedes subir');
  eq([review('RD$2,450', [1900]).text, review('RD$2,450', [1900]).items[0].state], ['RD$2,850', 'bajo-piso'], 'Bajo el piso de ganancia');
  const market = review('RD$3,000', [1900], { competitor: 3100 });
  eq([market.differs, market.items[0].state, market.text], [false, 'mercado', 'RD$3,000'], 'Entre el sugerido y la competencia: ya está a nivel de la competencia');
  assert.equal(review('RD$3,200', [1900], { competitor: 3100 }).text, 'RD$2,850', 'Más caro que la competencia: se sugiere bajar');
  const cap = review('RD$6,950', [5500]);
  eq([cap.suggestion.text, cap.items[0].capped, cap.differs, cap.text], ['RD$7,250', true, false, 'RD$6,950'], 'Disponible bajo RD$7,000: tope de RD$6,950 para no pasar a «Solo por encargo»');
  assert.equal(review('RD$6,500', [5500]).text, 'RD$6,950', 'Sube solo hasta el tope');
  eq([review('RD$7,500', [5500], { availability: 'encargo' }).text, review('RD$6,500', [5500], { availability: 'encargo' }).items[0].capped], ['RD$7,250', false], 'Por encargo: sin tope');
  assert.equal(review('RD$6,950', [5500], { availability: 'agotado' }).differs, false, 'Agotado bajo RD$7,000: también con tope (al volver queda «Disponible»)');
  eq([review('RD$6,950', [6500]).items[0].capped, review('RD$6,950', [6500]).text], [false, 'RD$8,550'], 'Sin tope si RD$6,950 deja menos de la ganancia mínima');
  const two = review('RD$2,900 / RD$3,000', [1900, 2400]);
  eq([two.differs, two.text, two.items.map(x => x.state)], [true, 'RD$2,900 / RD$3,350', ['igual', 'bajo']], 'Solo cambia la presentación que lo necesita');
  eq([review('RD$2,900 / RD$3,600', [1900]).mismatch, review('RD$2,900 / RD$3,600', [1900]).differs, review('RD$2,900 / RD$3,600', [1900]).text], [true, false, 'RD$2,900 / RD$3,600'], 'Un costo por presentación o no se cambia');
  eq([review('', [1900]).differs, review('', [1900]).text], [true, 'RD$2,850'], 'Perfume nuevo: el sugerido');
  assert.equal(F.reviewPrice({ price: 'RD$2,900' }, [1900], 'normal', {}, null), null, 'Sin fórmula no hay revisión');

  const orders = [
    { id: 1, status: 'entregado', amount: 'RD$3,600', customer_name: 'Gabriel Pérez', phone: '809-555-1234', items: '1x Armaf Odyssey Aqua (100 ML)', created_at: '2026-09-20T10:00:00Z' },
    { id: 2, status: 'confirmado', amount: 'RD$5,000', customer_name: 'Ana', phone: '8295550000', items: '1x Lattafa Asad', created_at: '2026-09-21T10:00:00Z' },
    { id: 3, status: 'nuevo', amount: 'RD$2,000', customer_name: 'Luis', phone: '8490000000', created_at: '2026-09-22T10:00:00Z' },
    { id: 4, status: 'cancelado', amount: 'RD$9,000', customer_name: 'Pedro', phone: '8091111111', created_at: '2026-09-22T10:00:00Z' },
    { id: 5, status: 'enviado', amount: 'RD$2,500', customer_name: 'Rosa', phone: '8092222222', created_at: '2026-09-23T10:00:00Z' },
  ];
  const payments = [{ order_id: 1, amount: 1000, paid_on: '2026-09-21' }, { order_id: 5, amount: 2500, paid_on: '2026-09-25' }, { order_id: 1, amount: '500.50', paid_on: '2026-09-28' }];
  const b = F.balances(orders, payments);
  eq(b.rows.map(r => [r.order.id, r.due, r.state]), [[2, 5000, 'pendiente'], [1, 2099.5, 'abonado'], [5, 0, 'pagado']], 'Saldos: solo pedidos vendidos, ordenados por lo pendiente');
  eq(plain(b.totals), { due: 7099.5, paid: 4000.5, open: 2, customers: 2 });
  assert.equal(b.rows[1].last, '2026-09-28', 'Fecha del último abono');
  const reminder = F.reminderText(b.rows[1]);
  assert(reminder.startsWith('Hola Gabriel,') && reminder.includes('#1') && reminder.includes('Pendiente: RD$2,100') && reminder.includes('Abonado: RD$1,501'), 'Recordatorio amable con el balance');
  assert.equal(F.waLink('809-555-1234', 'x'), 'https://wa.me/18095551234?text=x', 'WhatsApp con el 1 del país');
  assert.equal(F.collected(payments, new Date('2026-09-22'), new Date('2026-09-30')), 3000.5, 'Cobrado en el período');
  assert(F.restockText('Ana María', { id: 7, name: 'Lattafa Asad', size: '100 ML', price: 'RD$2,950' }).startsWith('Hola Ana, te escribe Elite Scents RD: ya tenemos Lattafa Asad (100 ML) a RD$2,950.'), 'Mensaje de «ya llegó»');

  eq(plain(F.parseLines('2x Lattafa Asad (100 ML)\n1x Club de Nuit; 3 × Perfume Raro (50 ML)')), [{ name: 'Lattafa Asad', qty: 2, size: '100 ML' }, { name: 'Club de Nuit', qty: 1, size: '' }, { name: 'Perfume Raro', qty: 3, size: '50 ML' }]);
  const catalog = [{ id: 10, name: 'Lattafa Asad', size: '100 ML', availability: 'encargo' }, { id: 11, name: 'Club de Nuit', size: '105 ML', availability: 'disponible' }, { id: 12, name: 'Duo', size: '50 ML / 100 ML', availability: 'agotado' }, { id: 13, name: 'Agotado Esperado', size: '100 ML', availability: 'agotado' }];
  const pendientes = [{ id: 7, status: 'nuevo', items: '2x Lattafa Asad (100 ML)\n1x Club de Nuit' }, { id: 8, status: 'confirmado', items: '1x Duo (100 ML)\n1x lattafa asad (100 ML)\n1x Algo Que No Existe' }, { id: 9, status: 'entregado', items: '5x Lattafa Asad' }];
  const avisos = [{ product_id: 13, status: 'pendiente' }, { product_id: 13, status: 'pendiente' }, { product_id: 10, status: 'pendiente' }, { product_id: 13, status: 'avisado' }];
  let compra = F.purchaseList(pendientes, catalog, avisos, {});
  eq(compra.rows.map(r => [r.product.id, r.size, r.qty, r.waiting, r.orders]), [[10, '100 ML', 3, 1, [7, 8]], [12, '100 ML', 1, 0, [8]], [13, '100 ML', 0, 2, []]], 'Compra: suma pedidos pendientes, la presentación correcta y los agotados con gente esperando');
  eq(plain(compra.unmatched), [{ order: 8, text: '1x Algo Que No Existe' }], 'Las líneas que no coinciden se muestran aparte');
  compra = F.purchaseList(pendientes, catalog, avisos, { includeAvailable: true, includeWaiting: false });
  eq(compra.rows.map(r => r.product.id), [10, 11, 12], 'Con disponibles y sin los que solo tienen avisos');
  const texto = F.purchaseText(compra.rows.map(r => ({ ...r, buy: r.qty })));
  assert(texto.startsWith('Hola La Grada') && texto.includes('3x Lattafa Asad (100 ML)') && texto.includes('1x Duo (100 ML)'), 'Mensaje para el suplidor');

  const csv = 'id;perfume;costo;estrategia;competencia\n10;Lattafa Asad;"1,750";Gancho;2900\n;Club de Nuit;2 850 / 3 400;;\n99;No existe;100;;\n12;Duo;;;\n13;Agotado Esperado;abc;;';
  const imp = F.parseCostsCsv(csv, catalog);
  eq(imp.rows.map(r => [r.product.id, r.costs, r.strategy, r.competitor]), [[10, [1750], 'gancho', 2900], [11, [2850, 3400], null, null]], 'Lee costos por número o por nombre, con punto y coma o coma');
  eq(imp.errors, ['Fila 4: no se encontró «No existe».', 'Fila 6: costo no válido para Agotado Esperado.']);
  eq(F.parseCostsCsv('nombre,precio\nX,1', catalog).rows, [], 'Sin columna de costo no lee nada');
  const exported = F.costsCsv(catalog, new Map([[10, [1750]]]), new Map([[10, 'gancho']]), new Map([[10, 2900]]));
  assert(exported.startsWith('﻿id,perfume,tamaño,precio,costo,estrategia,competencia'), 'CSV para Excel con acentos (BOM)');
  eq(F.parseCostsCsv(exported, catalog).rows.map(r => [r.product.id, r.costs, r.strategy, r.competitor]), [[10, [1750], 'gancho', 2900]], 'Lo que se descarga se vuelve a subir igual');

  const ventas = [
    { id: 20, status: 'entregado', created_at: '2026-09-15T12:00:00', amount: 'RD$6,000', items: '2x Lattafa Asad (100 ML)' },
    { id: 21, status: 'confirmado', created_at: '2026-09-16T12:00:00', amount: 'RD$2,500', items: '1x Duo (100 ML)' },
    { id: 22, status: 'confirmado', created_at: '2026-09-17T12:00:00', amount: 'RD$3,000', items: '1x Club de Nuit' },
    { id: 23, status: 'nuevo', created_at: '2026-09-18T12:00:00', amount: 'RD$9,000', items: '1x Lattafa Asad' },
  ];
  const ganancia = F.profitSummary(ventas, catalog, new Map([[10, [1750]], [12, [1000, 1800]]]), params, { months: 2, now: new Date(2026, 8, 30) });
  eq(plain(ganancia.months), [{ month: '2026-08', sales: 0, cost: 0, profit: 0, orders: 0, unknown: 0 }, { month: '2026-09', sales: 8500, cost: 5600, profit: 2900, orders: 2, unknown: 1 }], 'Ganancia real por mes (costo + logística por unidad; sin costo aparte)');
  assert.equal(ganancia.perOrder.get('21').cost, 1900, 'Usa el costo de la presentación pedida');

  // Líneas guardadas por la base de datos (order_items): el perfume va por número, así un nombre cambiado no se pierde.
  const renombrado = catalog.map(p => p.id === 10 ? { ...p, name: 'Lattafa Asad (nuevo nombre)' } : p);
  const filas = [{ order_id: 20, position: 1, product_id: 10, name: 'Lattafa Asad', size: '100 ML', size_index: 0, qty: 2, stock_taken: 0 },
    { order_id: 21, position: 1, product_id: 12, name: 'Duo', size: '100 ML', size_index: 1, qty: 1, stock_taken: 0 },
    { order_id: 22, position: 1, product_id: 11, name: 'Club de Nuit', size: null, size_index: 0, qty: 1, stock_taken: 0 }];
  const lineas = F.groupLines(filas);
  eq(plain(lineas.get('20')), [{ name: 'Lattafa Asad', qty: 2, size: '100 ML', product_id: 10, size_index: 0, stock_taken: 0 }], 'Agrupa las líneas por pedido');
  const sinLineas = F.profitSummary(ventas, renombrado, new Map([[10, [1750]], [12, [1000, 1800]]]), params, { months: 1, now: new Date(2026, 8, 30) });
  const conLineas = F.profitSummary(ventas, renombrado, new Map([[10, [1750]], [12, [1000, 1800]]]), params, { months: 1, now: new Date(2026, 8, 30), lines: lineas });
  assert.equal(sinLineas.perOrder.get('20').known, false, 'Leyendo el texto, un perfume renombrado se pierde');
  eq(plain(conLineas.perOrder.get('20')), { sale: 6000, cost: 3700, profit: 2300, known: true }, 'Con las líneas guardadas, no');
  assert.equal(conLineas.perOrder.get('21').cost, 1900, 'y el tamaño también sale de la línea');
  // Cantidad en casa en la lista de compra: lo ya descontado por pedidos confirmados y lo que hay en casa no se compra.
  const casa = [{ id: 30, status: 'confirmado', items: '' }, { id: 31, status: 'nuevo', items: '' }, { id: 32, status: 'nuevo', items: '' }];
  const lineasCasa = F.groupLines([{ order_id: 30, position: 1, product_id: 11, name: 'Club de Nuit', size_index: 0, qty: 2, stock_taken: 2 },
    { order_id: 31, position: 1, product_id: 11, name: 'Club de Nuit', size_index: 0, qty: 3, stock_taken: 0 },
    { order_id: 31, position: 2, product_id: 12, name: 'Duo', size: '50 ML', size_index: 0, qty: 1, stock_taken: 0 },
    { order_id: 32, position: 1, product_id: null, name: 'Escrito a mano', size: null, size_index: null, qty: 1, stock_taken: 0 }]);
  compra = F.purchaseList(casa, catalog, [], { lines: lineasCasa, stock: new Map([[11, [1]], [12, [5, 0]]]) });
  eq(compra.rows.map(r => [r.product.id, r.size, r.qty, r.home, r.need]), [[11, '105 ML', 5, 1, 2]], 'Pide 5 − 2 ya apartados − 1 en casa = 2; el Duo de 50 ML alcanza con lo de casa');
  eq(plain(compra.unmatched), [{ order: 32, text: '1x Escrito a mano' }], 'Las líneas sin perfume se muestran aparte');
  const SV = await runUmd('sales.js'), todas = F.groupLines([...filas, { order_id: 23, position: 1, product_id: 10, name: 'Lattafa Asad', size: null, size_index: 0, qty: 1, stock_taken: 0 }]);
  eq(plain(SV.topProducts(ventas, 10, { lines: todas, products: renombrado })).map(t => [t.name, t.units, t.orders]), [['Lattafa Asad (nuevo nombre)', 3, 2], ['Club de Nuit', 1, 1], ['Duo', 1, 1]], '«Más pedidos» con el nombre de hoy y sin partir en dos un perfume renombrado');
  eq(plain(SV.topProducts(ventas, 10)).map(t => [t.name, t.units]), [['Lattafa Asad', 3], ['Club de Nuit', 1], ['Duo', 1]], 'Sin líneas guardadas, como antes');

  // Panel: cada elemento que usa admin.js existe; finanzas.js carga antes y se publica.
  for (const id of idsUsed(adminJs, /\$\('#([A-Za-z][\w-]*)'\)/g)) assert(adminHtml.includes('id="' + id + '"'), 'Falta #' + id + ' en admin.html');
  assert(adminHtml.indexOf('/finanzas.js') > -1 && adminHtml.indexOf('/finanzas.js') < adminHtml.indexOf('/admin.js'), 'finanzas.js carga antes que admin.js');
  for (const file of ['finanzas.js', 'lista-precios.js', 'lista-precios.css']) assert(buildSite.includes("'" + file + "'"), file + ' debe publicarse');
  for (const table of ['order_payments', 'restock_alerts', 'product_costs']) assert(adminJs.includes("'/rest/v1/" + table + '?select=*'), 'El respaldo y el panel leen ' + table);
  assert(!/style="/.test(adminHtml), 'El panel sigue sin estilos en línea');
  assert(!/\b(0\.55|0\.22|0\.14|1\.15)\b/.test(await read('finanzas.js')) && !/logistica:\s*\d/.test(adminJs), 'La fórmula real no está en el código público');

  // Tienda: «Inspirado en…», «Avísame», secciones de la portada y la lista de precios.
  for (const id of ['specialFilter', 'dialogInspired', 'notifyBox', 'notifyForm', 'notifyStatus', 'destacados']) assert(tiendaJs.includes("$('#" + id + "')") && template.includes('id="' + id + '"'), 'Falta #' + id + ' en la plantilla o en tienda.js');
  assert(/<form method="post" id="notifyForm"/.test(template) && tiendaJs.includes("rpc/request_restock_alert"), 'El formulario «Avísame» usa la función de la base de datos');
  assert(['vendidos', 'ofertas', 'nuevos'].every(k => template.includes('data-shelf="' + k + '"') && template.includes('data-shelf-all="' + k + '"')), 'Tres secciones en la portada con «Ver todos»');
  assert(template.includes('<option value="ofertas">En oferta</option>') && tiendaJs.includes('function specialMatches('), 'Filtro «Mostrar» (oferta, nuevos, más vendidos)');
  assert(tiendaJs.includes('p.inspired_by,...allNotes(p)'), 'El buscador encuentra por el perfume de referencia');
  assert(template.includes('¿Qué significa «Inspirado en…»?') && template.includes('pertenecen a sus dueños'), 'Aclaración de «Inspirado en»');
  const home = JSON.parse(indexHtml.match(/<script type="application\/json" id="homeSections">([\s\S]*?)<\/script>/)[1]);
  const visibles = new Set(products.map(p => Number(p.id)));
  assert(Array.isArray(home.vendidos) && Array.isArray(home.nuevos) && [...home.vendidos, ...home.nuevos].every(id => visibles.has(id)), 'Las secciones de la portada solo usan perfumes visibles');
  assert(home.vendidos.length === 0 || home.vendidos.length >= 4, '«Lo más vendido» aparece con al menos 4 perfumes');
  assert(!/created_at/.test(await read('perfumes.json')) && !/created_at/.test(indexHtml), 'La fecha de creación no se publica');
  const sample = { ...products[0], inspired_by: 'Creed Aventus', availability: 'agotado' };
  const page = renderProductPage(sample, []);
  assert(page.includes('<dt>Inspirado en</dt><dd>Creed Aventus</dd>') && page.includes('no es el perfume original') && page.includes('href="/#avisame-' + sample.id + '"'), 'La página del perfume muestra la referencia y «Avísame»');
  assert(!JSON.stringify([...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1])).includes('Aventus'), 'La referencia no va en los datos estructurados');
  assert(!merchantFeed([{ ...sample, availability: 'disponible', image_url: '/img/productos/0001-x.jpg' }]).xml.includes('Aventus'), 'Ni en el archivo para Google/Instagram');
  const { renderPriceList } = await import('./lib/lista-precios.mjs');
  const lista = renderPriceList([...products.slice(0, 5), sample], new Date('2026-09-30T15:00:00Z'));
  assert.equal((lista.match(/<li class="item"/g) || []).length, 6, 'Un renglón por perfume');
  assert(lista.includes('noindex') && lista.includes('Content-Security-Policy') && lista.includes('Inspirado en Creed Aventus') && lista.includes('30 de septiembre de 2026'), 'Lista imprimible con fecha, CSP y sin indexar');
  assert(!/<script(?![^>]*\bsrc=)[^>]*>[^<]/.test(lista), 'Sin JavaScript en línea');
  new Script(await read('lista-precios.js'), { filename: 'lista-precios.js' }); new Script(await read('finanzas.js'), { filename: 'finanzas.js' });
  console.log('Cobros, precio sugerido, ganancia, compras, «Avísame», «Inspirado en», portada y lista de precios correctos.');
}
// ---------------------------------------------------------------- Lista de 20 puntos para una web profesional
{
  const { existsSync } = await import('node:fs');
  const publicPages = ['privacidad.html', 'pedidos-envios.html', 'canales-oficiales.html', 'aviso-legal.html', 'encuesta.html', '404.html', 'checkout.html'];
  const html = Object.fromEntries(await Promise.all(publicPages.map(async f => [f, await read(f)])));
  const sample = products[0], productPage = renderProductPage(sample, []), { renderDirectory } = await import('./lib/seo.mjs'), directory = renderDirectory(products);
  // 1-3. Aviso legal, privacidad y cookies enlazados desde todas las páginas con pie.
  assert(/Ley 358-05/.test(html['aviso-legal.html']) && /Ley 172-13/.test(html['aviso-legal.html']) && /Inspirado en/.test(html['aviso-legal.html']), 'Aviso legal con derechos del consumidor, datos e «Inspirado en»');
  for (const [name, page] of [...Object.entries(html).filter(([f]) => f !== 'aviso-legal.html'), ['portada', indexHtml], ['página de perfume', productPage], ['lista completa', directory]])
    if (/<footer/.test(page)) assert(page.includes('href="/aviso-legal.html"') && page.includes('href="/privacidad.html"'), 'El pie de ' + name + ' enlaza aviso legal y privacidad');
  assert(html['checkout.html'].includes('aceptas el <a href="/aviso-legal.html">aviso legal</a> y la <a href="/privacidad.html">política de privacidad</a>'), 'El registro informa del aviso legal y la privacidad');
  assert(buildSite.includes("'aviso-legal.html'") && buildSite.includes("'favicon.ico'"), 'Aviso legal y favicon se publican');
  // 5. Títulos y descripciones: únicos, con la marca y de 70 a 160 letras en las páginas que Google muestra.
  const meta = page => ({ title: (page.match(/<title>([^<]*)<\/title>/) || [])[1] || '', description: ((page.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'") });
  for (const [name, page] of [['portada', indexHtml], ['privacidad', html['privacidad.html']], ['envíos', html['pedidos-envios.html']], ['canales', html['canales-oficiales.html']], ['aviso legal', html['aviso-legal.html']], ['lista completa', directory], ...products.slice(0, 40).map(p => [p.name, renderProductPage(p, [])])]) {
    const m = meta(page);
    assert(m.title.includes('Elite Scents RD') && m.title.length <= 80, 'Título con la marca en ' + name + ': ' + m.title);
    assert(m.description.length >= 70 && m.description.length <= 160, 'Descripción de 70 a 160 letras en ' + name + ' (' + m.description.length + ')');
  }
  // 9. Favicon: .ico de 48 px y PNG de 192 px (múltiplos de 48, como pide Google).
  assert(existsSync('favicon.ico') && indexHtml.includes('<link rel="icon" href="/favicon.ico" sizes="48x48">') && indexHtml.includes('<link rel="icon" href="/img/app/icon-192.png" sizes="192x192" type="image/png">'), 'Favicon para Google y navegadores');
  for (const [name, page] of [...Object.entries(html), ['página de perfume', productPage], ['lista completa', directory]]) assert(page.includes('href="/favicon.ico"'), 'Favicon en ' + name);
  // 15. Página 404 útil: no se indexa, buscador y enlaces a la lista completa y a WhatsApp.
  assert(/<meta name="robots" content="noindex">/.test(html['404.html']) && html['404.html'].includes('<form class="error-search" action="/" method="get"') && html['404.html'].includes('href="/perfumes/"') && html['404.html'].includes('wa.me/18094333348'), '404 con buscador y enlaces útiles');
  assert(tiendaJs.includes("new URLSearchParams(location.search).get('q')"), 'La tienda abre la búsqueda que llega desde la 404 (/?q=)');
  // 17. Formularios con campo trampa contra robots (además de los límites en la base de datos).
  assert(template.includes('class="hp-field"') && tiendaJs.includes("form.elements.website?.value"), '«Avísame» con campo trampa');
  assert(html['checkout.html'].includes('class="hp-field"') && customerJs.includes("fd.get('website')"), 'Registro con campo trampa');
  // 18. Botón flotante de WhatsApp con el número oficial y texto para lectores de pantalla.
  for (const [name, page] of [['portada', indexHtml], ...Object.entries(html), ['página de perfume', productPage], ['lista completa', directory]])
    assert(/<a class="wa-float" href="https:\/\/wa\.me\/18094333348\?text=[^"]+" target="_blank" rel="noopener noreferrer" aria-label="Escríbenos por WhatsApp"/.test(page), 'Botón de WhatsApp en ' + name);
  assert((await read('cookies.js')).includes("classList.add('cookie-open')"), 'El botón no tapa el aviso de cookies');
  // 20. Una sola llamada a la acción: en la portada, un botón principal («Explorar colección»); WhatsApp va en el botón flotante.
  const hero = template.slice(template.indexOf('<div class="hero-actions">'), template.indexOf('<div class="hero-note">'));
  assert.equal((hero.match(/class="button /g) || []).length, 1, 'Un solo botón principal en la portada');
  assert(!template.includes('class="nav-cta"') && (template.match(/class="wa-float"/g) || []).length === 1, 'WhatsApp no se repite en la cabecera');
  // 19. Analítica propia (analytics.js): solo con «Aceptar todas»; nunca nombre, teléfono ni correo.
  const analyticsJs = await read('analytics.js');
  const runAnalytics = (choice, productId) => {
    const sent = [], listeners = [];
    const ctx = { window: {}, navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile' }, sessionStorage: { _v: {}, getItem(k) { return this._v[k] || null; }, setItem(k, v) { this._v[k] = v; } },
      document: { readyState: 'complete', body: { dataset: productId ? { productId: String(productId) } : {} }, addEventListener: (t, f) => listeners.push([t, f]), getElementById: () => null },
      fetch: (url, opts) => { sent.push({ url, body: JSON.parse(opts.body), keepalive: opts.keepalive }); return Promise.resolve({}); } };
    ctx.window = ctx; ctx.window.ELITE_SUPABASE = { url: 'https://ozowziumksrudrotulll.supabase.co', publishableKey: 'sb_publishable_x' };
    ctx.window.matchMedia = () => ({ matches: true });
    ctx.window.EliteConsent = { choice: () => choice, firstTouch: () => ({ fuente: 'l.instagram.com', utm: { source: '' } }) };
    vm.runInNewContext(analyticsJs, ctx, { filename: 'analytics.js' });
    return { sent, stats: ctx.window.EliteStats };
  };
  for (const choice of [null, 'necessary']) {
    const r = runAnalytics(choice, 7); r.stats.track('busqueda', { term: 'aventus' });
    assert.equal(r.sent.length, 0, 'Sin «Aceptar todas» no se cuenta nada (' + choice + ')');
  }
  {
    const r = runAnalytics('all', 7); r.stats.track('sin_resultado', { term: 'baccarat 540' }); r.stats.track('inventado');
    assert.deepEqual(r.sent.map(x => x.body.p_kind), ['visita', 'perfume', 'sin_resultado'], 'Con permiso: visita, perfume visto y búsqueda (un tipo inventado no se envía)');
    assert(r.sent.every(x => x.url === 'https://ozowziumksrudrotulll.supabase.co/rest/v1/rpc/track_event' && x.keepalive), 'Se envía a track_event');
    assert.deepEqual([r.sent[0].body.p_source, r.sent[0].body.p_device, r.sent[1].body.p_product_id], ['instagram', 'movil', 7], 'Origen, aparato y perfume');
    assert(r.sent.every(x => Object.keys(x.body).every(k => ['p_kind', 'p_product_id', 'p_term', 'p_source', 'p_device'].includes(k))), 'Solo los datos previstos (sin nombre, teléfono ni correo)');
    const again = runAnalytics('all'); assert.equal(again.sent.filter(x => x.body.p_kind === 'visita').length, 1, 'Una visita por sesión');
  }
  assert(tiendaJs.includes("window.EliteStats?.track('perfume',{product_id:p.id,value:numbers(p.price)[0]})") && tiendaJs.includes("window.EliteStats?.track('carrito',{product_id:p.id,value:unit})") && tiendaJs.includes("matches().length?'busqueda':'sin_resultado'"), 'La tienda cuenta fichas, carrito y búsquedas');
  assert(template.includes('<script defer src="/analytics.js"></script>') && productPage.includes('<script defer src="/supabase-config.js"></script><script defer src="/analytics.js"></script>') && productPage.includes('<body data-product-id="' + sample.id + '">') && directory.includes('/analytics.js'), 'Estadísticas en la portada, la lista y cada página de perfume');
  assert(buildSite.includes("'analytics.js'"), 'analytics.js se publica');
  assert(html['privacidad.html'].includes('id="estadisticas"') && /se borra a los 2 días/.test(html['privacidad.html']) && (await read('cookies.js')).includes('contaremos de forma anónima'), 'La privacidad y el aviso de cookies explican las estadísticas');
  assert(adminHtml.includes('id="stats-card" data-view="estadisticas"') && adminHtml.includes('href="#estadisticas"') && adminJs.includes("'/rest/v1/rpc/admin_site_stats'") && adminHtml.includes('id="stats-missing"'), 'El panel muestra estadísticas y búsquedas sin resultado');
  // 3. Publicación automática: GitHub acepta el aviso de Supabase y espera a juntar cambios.
  const pagesYml = await read('.github/workflows/pages.yml');
  assert(/repository_dispatch:\s*\n\s*types: \[catalogo\]/.test(pagesYml) && /if: github.event_name == 'repository_dispatch'\n\s*run: sleep 60/.test(pagesYml), 'Publicación automática al guardar en el panel');
  assert(pagesYml.includes('npm run test:links'), 'Enlaces rotos revisados en cada publicación');
  console.log('Lista de 20 puntos: aviso legal, privacidad, títulos, favicon, 404, antispam, WhatsApp, estadísticas y publicación automática correctos.');
}
// ---------------------------------------------------------------- Scripts de la base de datos y respaldo desde GitHub
{
  const scriptYml = (await read('.github/workflows/supabase-script.yml')).replace(/\r\n/g, '\n'), backupYml = (await read('.github/workflows/respaldo.yml')).replace(/\r\n/g, '\n');
  // 4. Aplicar un script: solo cuando el dueño lo pide, solo de supabase/migrations, todo o nada y con ensayo que no cambia nada.
  assert(/\non:\n  workflow_dispatch:/.test(scriptYml) && !/\n  (push|pull_request|schedule):/.test(scriptYml), 'Los scripts solo corren cuando el dueño lo pide');
  assert(scriptYml.includes("grep -Eq '^[0-9]{14}_[a-z0-9_]+\\.sql$'") && scriptYml.includes('FILE="supabase/migrations/$ARCHIVO"'), 'Solo archivos de supabase/migrations con nombre válido');
  assert(scriptYml.includes("(begin|commit|rollback)[[:space:]]*;") && scriptYml.includes("echo '\\set ON_ERROR_STOP on'") && scriptYml.includes("echo 'BEGIN;'"), 'Una sola operación que se detiene en el primer error');
  assert(scriptYml.includes("if [ \"$MODO\" = aplicar ]; then FIN='COMMIT;'; else FIN='ROLLBACK;'; fi") && /options: \[ensayar, aplicar\]\n\s*default: ensayar/.test(scriptYml), 'Ensayar (por defecto) deshace todo; aplicar guarda');
  assert(scriptYml.includes('DB_URL: ${{ secrets.SUPABASE_DB_URL }}') && scriptYml.includes('--no-psqlrc'), 'La conexión va en un secreto de GitHub');
  for (const file of (await import('node:fs')).readdirSync('supabase/migrations').filter(f => f.endsWith('.sql') && f >= '20260928'))
    assert(/^[0-9]{14}_[a-z0-9_]+\.sql$/.test(file) && !/^\s*(begin|commit|rollback)\s*;/im.test(await read('supabase/migrations/' + file)), file + ' se puede correr desde GitHub');
  // 8. Respaldo: semanal, cifrado (también los nombres), comprobado y sin dejar nada legible en el repositorio público.
  assert(/schedule:\n\s*- cron: '17 9 \* \* 1'/.test(backupYml) && backupYml.includes('workflow_dispatch:'), 'Respaldo cada lunes y cuando el dueño quiera');
  for (const table of ['products', 'orders', 'order_payments', 'customer_profiles', 'coupons', 'product_costs', 'store_settings', 'site_events', 'order_items', 'product_stock']) assert(new RegExp('for T in [a-z_ ]*\\b' + table + '\\b').test(backupYml), 'El respaldo incluye ' + table);
  assert(backupYml.includes("printf '\\xEF\\xBB\\xBF'") && backupYml.includes('PGTZ=America/Santo_Domingo'), 'CSV para Excel 2013 con la hora de República Dominicana');
  assert(backupYml.includes('7z a -t7z -mhe=on -mx=9 -p"$CLAVE"') && backupYml.includes('[ "${#CLAVE}" -lt 16 ]') && backupYml.includes('7z t -p"contraseña-equivocada"'), 'Cifrado con contraseña larga y comprobado');
  assert(backupYml.includes('|| { echo "No se pudo conectar a Supabase') && backupYml.includes("grep -q '^  products: [1-9]'"), 'Nunca guarda un respaldo vacío');
  assert(backupYml.includes('rm -rf "$DIR"') && /path: \$\{\{ env\.ARCHIVO \}\}\n\s*retention-days: 90/.test(backupYml) && !/git (add|commit|push)/.test(backupYml), 'Solo se guarda el archivo cifrado, 90 días, nunca en el repositorio');
  console.log('Aplicar scripts desde GitHub (ensayar / aplicar) y respaldo semanal cifrado correctos.');
}
// ---------------------------------------------------------------- Dominio propio: una sola dirección y cambio en un paso
{
  const { changeDomain, validHost, currentHost, trackedTextFiles, DEFAULT_HOST } = await import('./cambiar-dominio.mjs');
  const host = new URL(SITE_URL).host;
  assert.equal(currentHost(), host, 'El script lee la dirección actual de seo.mjs');
  for (const ok of ['www.elitescentsrd.com', 'elitescentsrd.com', 'tienda.elitescentsrd.com.do', DEFAULT_HOST]) assert(validHost(ok), ok + ' es un dominio válido');
  for (const bad of ['', 'http://elitescentsrd.com', 'elitescentsrd.com/', 'localhost', 'elite scents.com', '-elite.com', 'elite-.com', 'elite..com', 'otro.github.io', 'elite.c'])
    assert(!validHost(bad), '«' + bad + '» no es un dominio válido');
  // Todas las direcciones del sitio salen de la misma: canónicas, og:url, robots.txt, cuenta de clientes, panel y Opaco.
  const files = trackedTextFiles(), texts = Object.fromEntries(await Promise.all(files.map(async f => [f, await read(f)])));
  for (const [file, text] of Object.entries(texts)) {
    if (file.endsWith('.html')) for (const m of text.matchAll(/<link rel="canonical" href="([^"]+)"/g)) assert(m[1].startsWith(SITE_URL + '/'), file + ': canónica con la dirección de la tienda (' + m[1] + ')');
    if (file.endsWith('.html')) for (const m of text.matchAll(/<meta property="og:url" content="([^"]+)"/g)) assert(m[1].startsWith(SITE_URL + '/'), file + ': og:url con la dirección de la tienda');
    if (host !== DEFAULT_HOST) assert(!text.includes('https://' + DEFAULT_HOST), file + ': quedó la dirección anterior');
  }
  assert(texts['robots.txt'].includes('Sitemap: ' + SITE_URL + '/sitemap.xml') && customerJs.includes("const SITE_URL='" + SITE_URL + "'") && adminJs.includes("const SURVEY_URL = '" + SITE_URL + "/encuesta.html'") &&
    texts['finanzas.js'].includes("'" + SITE_URL + "/#producto-'") && texts['scripts/opaco-paginas.mjs'].includes("export const SITE = '" + SITE_URL + "/opaco'"), 'robots.txt, clientes, panel y Opaco usan la misma dirección');
  // Ensayo en memoria con un dominio de prueba: no queda la dirección actual y al volver todo queda idéntico.
  const trial = host === 'www.ejemplo-de-prueba.com' ? 'www.otro-ejemplo.com' : 'www.ejemplo-de-prueba.com', left = new RegExp('https://' + host.replace(/\./g, '\\.') + '(?![a-z0-9-]|\\.[a-z0-9])');
  let touched = 0;
  for (const [file, text] of Object.entries(texts)) {
    const moved = changeDomain(text, host, trial, file);
    if (moved !== text) touched++;
    assert(!left.test(moved), file + ': no queda la dirección actual después del cambio');
    assert.equal(changeDomain(moved, trial, host, file), text, file + ': al volver queda igual que antes');
  }
  assert(touched >= 20, 'El cambio llega a todas las páginas (' + touched + ' archivos)');
  const canales = changeDomain(texts['canales-oficiales.html'], host, trial, 'canales-oficiales.html');
  assert(canales.includes('<span>' + trial + '</span>') && canales.includes('href="https://' + trial + '/"') && canales.includes('es solo <strong>' + trial + '</strong>') &&
    canales.includes('La dirección anterior, <strong>' + DEFAULT_HOST + '</strong>, también es nuestra'), 'Canales oficiales: dirección nueva y aviso de que la anterior también es nuestra');
  assert(!changeDomain(canales, trial, DEFAULT_HOST, 'canales-oficiales.html').includes('dominio-anterior'), 'Al volver a github.io se quita ese aviso');
  const publishSql = await read('supabase/migrations/20261003120000_estadisticas_y_publicacion.sql');
  assert(publishSql.includes('https://api.github.com/repos/elitescentsrd/elitescentsrd.github.io/dispatches') && changeDomain(publishSql, DEFAULT_HOST, trial) === publishSql, 'La dirección del repositorio en GitHub no cambia con el dominio');
  console.log('Dominio propio: una sola dirección en ' + files.length + ' archivos y cambio de dominio en un paso (' + touched + ' archivos) correctos.');
}
// ---------------------------------------------------------------- Cantidad en casa: «¡Quedan…!» en la tienda y el panel
{
  const { stockText: seoStock } = await import('./lib/seo.mjs');
  const fromSource = (source, pattern) => vm.runInNewContext('(' + source.match(pattern)[1] + ')');
  const tiendaStock = fromSource(tiendaJs, /const stockText=(p=>\{[^}]*\})/), buildStock = fromSource(await read('scripts/build-catalog.mjs'), /const stockText = (p => \{[^}]*\})/);
  const casos = [[{ availability: 'disponible', stock_left: 2 }, '¡Quedan 2!'], [{ availability: 'disponible', stock_left: 1 }, '¡Queda 1!'], [{ availability: 'disponible', stock_left: 3 }, '¡Quedan 3!'],
    [{ availability: 'disponible', stock_left: 0 }, ''], [{ availability: 'disponible', stock_left: 4 }, ''], [{ availability: 'disponible', stock_left: null }, ''], [{ availability: 'disponible' }, ''],
    [{ availability: 'agotado', stock_left: 2 }, ''], [{ availability: 'encargo', stock_left: 1 }, ''], [{ availability: 'disponible', stock_left: '2"><b>' }, '']];
  for (const [p, want] of casos) for (const [name, fn] of [['tienda', tiendaStock], ['portada', buildStock], ['página del perfume', seoStock]]) assert.equal(fn(p), want, name + ': ' + JSON.stringify(p));
  const sample = { ...products.find(p => p.availability === 'disponible'), stock_left: 2 };
  assert(renderProductPage(sample, []).includes('<strong class="stock-low-text">¡Quedan 2!</strong>') && !renderProductPage({ ...sample, stock_left: null }, []).includes('¡Queda'), 'La página del perfume dice «¡Quedan 2!» solo con pocas unidades');
  assert(tiendaJs.includes("+(catalogInfo().stock===true?',stock_left':'')") && tiendaJs.includes('p.availability,p.stock_left].join'), 'La tienda pide stock_left solo si la base de datos ya la tiene, y vuelve a dibujar si cambia');
  assert((await read('tienda.css')).includes('.stock.stock-low{'), 'Estilo de «¡Quedan…!»');
  // Panel: inventario, cantidad en el formulario, elegir perfume en un pedido a mano y respaldo.
  for (const id of ['stock-card', 'stock-body', 'stock-label', 'order-pick', 'order-products', 'order-pick-add']) assert(adminHtml.includes('id="' + id + '"'), 'Falta #' + id + ' en el panel');
  assert(adminHtml.includes('id="stock-card" data-view="inventario"') && adminHtml.includes('href="#inventario"') && adminJs.includes("'/rest/v1/product_stock?on_conflict=product_id,size_index'") && adminJs.includes("resolution=merge-duplicates"), 'Inventario en el menú; guarda con upsert');
  assert(adminJs.includes("'/rest/v1/order_items?select=order_id,position,product_id,name,size,size_index,qty,stock_taken") && adminJs.includes('lines: orderLines'), 'Ganancia, compras y «más pedidos» con las líneas guardadas');
  assert(adminJs.includes("['cantidad_en_casa', '/rest/v1/product_stock?select=*") && adminJs.includes("['lineas_de_pedido', '/rest/v1/order_items?select=*") && adminJs.includes('if (!missing(err)) backup.sin_acceso.push'), 'El respaldo del panel incluye cantidades y líneas (y no se queja si aún no existen)');
  console.log('Cantidad en casa: «¡Quedan…!» en tienda, portada y página del perfume, inventario y pedido a mano correctos.');
}
// ---------------------------------------------------------------- Panel por secciones (una a la vez, con menú lateral)
{
  const links = [...adminHtml.matchAll(/<a href="#([a-z]+)" data-view-link="([a-z]+)"/g)].map(m => { assert.equal(m[1], m[2], 'Cada enlace del menú lleva a su sección'); return m[1]; });
  const views = [...adminHtml.matchAll(/<section class="admin-card[^"]*" id="([a-z-]+)" data-view="([a-z]+)"/g)].map(m => ({ id: m[1], view: m[2] }));
  assert.deepEqual([...new Set(views.map(v => v.view))].sort(), [...links].sort(), 'Cada sección del menú tiene contenido y todo el contenido está en el menú');
  assert.deepEqual(links, ['inicio', 'ventas', 'pedidos', 'cobros', 'avisame', 'perfumes', 'inventario', 'compras', 'costos', 'ofertas', 'cupones', 'clientes', 'mensajes', 'resenas', 'encuesta', 'estadisticas', 'catalogo', 'seguridad'], 'Menú por segmentos: ventas, productos, clientes y tienda');
  // Inicio solo con lo importante («Hoy»); lo que comparte sección va en pestañas (una cosa por pantalla).
  assert.deepEqual(views.filter(v => v.view === 'inicio').map(v => v.id), ['today-card'], 'Inicio muestra solo «Hoy»');
  const tabs = [...adminHtml.matchAll(/id="([a-z-]+)" data-view="([a-z]+)" data-tab="([a-z]+)" data-tab-label="([^"]+)"/g)].map(m => m[2] + '/' + m[3]);
  assert.deepEqual(tabs, ['ventas/resumen', 'ventas/mes', 'pedidos/lista', 'pedidos/nuevo', 'perfumes/buscar', 'perfumes/editar', 'perfumes/fotos', 'clientes/cuentas', 'clientes/recompra'], 'Pestañas en Ventas, Pedidos, Perfumes y Clientes');
  for (const view of new Set(views.map(v => v.view))) {
    const cards = views.filter(v => v.view === view), tabbed = tabs.filter(t => t.startsWith(view + '/')).length;
    assert(cards.length === 1 || cards.length === tabbed, 'La sección «' + view + '» muestra una sola tarjeta a la vez');
  }
  assert(adminJs.includes("location.hash = '#perfumes/editar'") && adminJs.includes("copy.style.clipPath = 'inset(0 '"), 'Editar abre su pestaña; la píldora de la pestaña se desliza con clip-path');
  const area = adminHtml.slice(adminHtml.indexOf('<div class="admin-views" id="admin-views">'), adminHtml.indexOf('<div class="admin-scrim"'));
  assert.equal((area.match(/<section /g) || []).length, views.length, 'Todas las tarjetas del panel están en una sección del menú');
  for (const id of ['orders-card', 'receivables-card', 'costs-card', 'coupons-card', 'offers-card', 'stock-card', 'product-card', 'security-card']) assert(views.some(v => v.id === id), 'Sigue existiendo #' + id + ' (los enlaces de antes abren su sección)');
  assert(adminJs.includes("window.addEventListener('hashchange', () => showView());") && adminJs.includes("old?.closest('#admin-views > [data-view]')"), 'Una sección a la vez según la dirección (#pedidos), y los enlaces viejos siguen sirviendo');
  assert(adminHtml.includes('id="today-card" data-view="inicio"') && adminJs.includes('function renderToday()') && adminJs.includes("setBadge('pedidos', pending"), '«Hoy» y los números del menú');
  const adminCss = await read('admin.css');
  assert(adminHtml.includes('id="admin-menu-toggle" aria-expanded="false" aria-controls="admin-side"') && adminCss.includes('@media(prefers-reduced-motion:reduce)'), 'En el celular el menú se abre con un botón; sin animaciones si el aparato lo pide');
  assert(adminJs.includes("table.classList.add('cards-on-phone')") && adminCss.includes('.admin-table.cards-on-phone td[data-label]::before{content:attr(data-label)'), 'En el celular las tablas grandes se ven como tarjetas con el nombre de cada dato');
  console.log('Panel por secciones: ' + links.length + ' secciones, «Hoy», contadores, menú y tablas del celular correctos.');
}
// ---------------------------------------------------------------- Portada con movimiento (cinta de marcas, destacados, aparecer al bajar)
{
  const [mov, css] = await Promise.all([read('movimiento.js'), read('tienda.css')]);
  assert(template.includes('<ul class="marquee-list"><!-- BRAND_MARQUEE --></ul><ul class="marquee-list" aria-hidden="true" inert><!-- BRAND_MARQUEE_COPY --></ul>'), 'Cinta de marcas en la plantilla (la copia no se lee)');
  assert(template.indexOf('/tienda.js') < template.indexOf('/movimiento.js') && buildSite.includes("'movimiento.js'"), 'movimiento.js carga después de tienda.js y se publica');
  assert(template.includes('id="marqueeToggle" aria-pressed="false"') && template.includes('id="spotPause" aria-pressed="false"'), 'La cinta y los destacados se pueden pausar (lo que se mueve solo debe poder detenerse)');
  // Portada guardada: marcas reales (sin «Sets», que son estuches) y la copia de la cinta sin foco.
  const brands = [...indexHtml.matchAll(/<button type="button" data-brand="([^"]+)">/g)].map(m => m[1]);
  assert(brands.length >= 8 && !brands.some(b => /^sets?$/i.test(b)), 'La portada trae la cinta con las marcas con más perfumes');
  assert.equal([...indexHtml.matchAll(/data-brand="[^"]+" tabindex="-1">/g)].length, brands.length, 'La copia de la cinta no recibe el foco');
  assert(indexHtml.includes('<script defer src="/movimiento.js"></script>') && indexHtml.includes('id="heroSpotlight"'), 'La portada guardada tiene los destacados y movimiento.js');
  // tienda.js: destacados solo con foto y sin agotados; tocar uno abre su ficha; tocar una marca filtra el catálogo.
  assert(tiendaJs.includes("p.availability!=='agotado'&&validImage(p.image_url)") && tiendaJs.includes('.hero-spotlight [data-open-product]') && tiendaJs.includes("e.target.closest('[data-brand]')"), 'Destacados y cinta conectados al catálogo');
  assert(tiendaJs.includes("new Intl.Collator('es',{sensitivity:'base'}).compare") && !tiendaJs.includes("localeCompare(b,'es',{sensitivity:'base'})"), 'Orden alfabético con un solo comparador (rápido en el celular)');
  // Con «reducir movimiento» todo queda quieto, y movimiento.js no lee medidas que obliguen a recalcular la página al abrirla.
  assert(mov.includes("matchMedia?.('(prefers-reduced-motion: reduce)')") && /@media\(prefers-reduced-motion:reduce\)\{\s*\.marquee-track\{animation:none\}/.test(css), 'Con «reducir movimiento» todo queda quieto');
  assert(!/getBoundingClientRect|offsetHeight|offsetWidth|scrollWidth|innerHeight\s*\*/.test(mov), 'movimiento.js no fuerza cálculos de la página');
  assert(/\.reveal\{opacity:0;transform:translateY\(26px\)\}/.test(css) && css.includes('.perfume{transform:translateY(0)}'), 'Aparecer al bajar solo con opacidad y transform');
  console.log('Portada con movimiento: cinta de ' + brands.length + ' marcas, destacados, pausa y modo quieto correctos.');
}
// ---------------------------------------------------------------- Reglas de movimiento de Emil Kowalski (tienda y panel)
{
  const [shop, panel] = await Promise.all([read('tienda.css'), read('admin.css')]);
  // Recorre el CSS y devuelve cada regla con las condiciones @media que la envuelven.
  const rulesOf = css => { const out = [], stack = []; let buf = '';
    for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
      if (ch === '{') { const head = buf.trim(); buf = ''; stack.push(head); }
      else if (ch === '}') { const head = stack.pop(); if (head !== undefined && !head.startsWith('@')) out.push({ selector: head, media: stack.filter(h => h.startsWith('@')).join(' ') }); buf = ''; }
      else if (ch === ';' && !stack.length) buf = ''; else buf += ch;
    }
    return out; };
  for (const [name, css, allowed] of [['tienda.css', shop, ['.marquee:hover .marquee-track', '.suggestions li:hover']], ['admin.css', panel, ['.btn:hover', '.btn.btn-secondary:hover', 'body.admin-light .btn.btn-secondary:hover']]]) {
    const loose = rulesOf(css).flatMap(r => r.selector.split(',').filter(sel => sel.includes(':hover') && !/hover:hover/.test(r.media) && !allowed.includes(sel.trim())).map(sel => sel.trim()));
    assert.deepEqual(loose, [], name + ': todo :hover va con @media(hover:hover) and (pointer:fine) (en el celular un toque deja el hover pegado)');
    const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
    assert(code.includes('--ease-out:cubic-bezier(0.23,1,0.32,1)') && !/cubic-bezier\(\.2,\.7,\.2,1\)|ease-in[,;)\s}]|transition:all/.test(code), name + ': curvas de Emil, nunca ease-in ni transition:all');
    assert(!/scale\(0\)/.test(code), name + ': nada entra desde scale(0)');
  }
  assert(/\.button:active[^{]*\{transform:scale\(\.97\)\}/.test(shop) && /\.btn:active:not\(\[disabled\]\)\{transform:scale\(\.97\)\}/.test(panel), 'Presionar responde con escala .97');
  assert(shop.includes('@media(pointer:coarse){input,select,textarea{font-size:16px}') && panel.includes('@media(pointer:coarse){body.admin-light input,body.admin-light select,body.admin-light textarea{font-size:16px}}'), 'Campos de 16 px en el celular (el iPhone no acerca la página)');
  assert(shop.includes('@starting-style{.product-dialog[open],.finder-dialog[open]{opacity:0;transform:scale(.96)}}') && panel.includes('@starting-style{.admin-dialog[open]{opacity:0;transform:scale(.96)}}'), 'Ventanas centradas que entran con escala .96 y fundido');
  console.log('Reglas de Emil Kowalski: hover solo con ratón, curvas propias, presionar .97, ventanas y campos del celular correctos.');
}
// ---------------------------------------------------------------- Contacto, reseñas verificadas y medición de Google y Meta
{
  const [contactHtml, contactJs, reviewHtml, reviewJs, cookiesJs, medicionJs, analyticsSrc, privacy, buildCatalog, gitignore, respaldo] = await Promise.all(['contacto.html', 'contacto.js', 'resena.html', 'resena.js', 'cookies.js', 'medicion.js', 'analytics.js', 'privacidad.html', 'scripts/build-catalog.mjs', '.gitignore', '.github/workflows/respaldo.yml'].map(read));
  // 1. Contacto: el mensaje llega al panel (sin terceros); si no se puede, se ofrece WhatsApp.
  assert(/<form method="post" id="contactForm"/.test(contactHtml) && ['name="name"', 'name="phone"', 'name="topic"', 'name="message"', 'class="hp-field"'].every(x => contactHtml.includes(x)), 'Contacto: nombre, WhatsApp, tema, mensaje y trampa para robots');
  assert(contactJs.includes("'/rest/v1/rpc/send_contact_message'") && contactJs.includes("'https://wa.me/18094333348?text='"), 'El mensaje va a la base de datos; si falla, se ofrece mandarlo por WhatsApp');
  assert(contactHtml.includes("connect-src 'self' https://ozowziumksrudrotulll.supabase.co;") && contactHtml.includes('<script defer src="/contacto.js"></script>'), 'Contacto se conecta solo a Supabase');
  for (const f of ['contacto.html', 'contacto.js', 'resena.html', 'resena.js', 'medicion.js']) assert(buildSite.includes("'" + f + "'"), f + ' se publica');
  for (const f of ['index.html', 'pedidos-envios.html', 'canales-oficiales.html', 'privacidad.html', 'aviso-legal.html', 'encuesta.html', 'checkout.html', '404.html']) assert((await read(f)).includes('href="/contacto.html"'), f + ' enlaza a Contacto');
  assert(renderProductPage(products[0], []).includes('href="/contacto.html"') && buildCatalog.includes("path: 'contacto.html'"), 'Contacto en las páginas de perfume y en el mapa del sitio');
  // 2. Panel: mensajes, reseñas, «Pedir reseña» en pedidos entregados, «Hoy» y respaldos.
  for (const id of ['messages-card', 'messages-list', 'messages-view', 'badge-mensajes', 'reviews-card', 'reviews-list', 'reviews-view', 'badge-resenas']) assert(adminHtml.includes('id="' + id + '"'), 'El panel tiene #' + id);
  assert(["'/rest/v1/contact_messages?select=*&order=created_at.desc'", "'/rest/v1/rpc/admin_reviews'", "'/rest/v1/rpc/admin_moderate_review'", "'/rest/v1/rpc/admin_review_link'"].every(x => adminJs.includes(x)), 'El panel lee mensajes y reseñas, las revisa y crea enlaces de reseña');
  assert(adminJs.includes("if((o.status||'nuevo')==='entregado'&&reviewsReady!==false)actions.append(reviewAsk(o));") && adminJs.includes("location.origin + '/resena.html#' + out.token"), '«Pedir reseña» solo en pedidos entregados, con la clave después de # (no viaja a ningún servidor)');
  assert(adminJs.includes("setBadge('mensajes', newMessages") && adminJs.includes("setBadge('resenas', toReview") && adminJs.includes("['mensajes', String(newMessages)"), '«Hoy» y el menú cuentan mensajes y reseñas pendientes');
  assert(adminJs.includes("['mensajes', '/rest/v1/contact_messages?select=*&order=id.asc']") && adminJs.includes("['resenas', '/rest/v1/rpc/admin_reviews?order=id.asc']") && / contact_messages product_reviews;/.test(respaldo), 'Los respaldos incluyen mensajes y reseñas');
  assert(adminJs.includes('if(sig!==lastOrdersSig)'), 'La lista de pedidos solo se vuelve a dibujar si algo cambió (no borra lo que estás escribiendo)');
  // 3. Reseñas: página privada, «Mis pedidos», build y Google.
  assert(reviewHtml.includes('<meta name="robots" content="noindex,nofollow">') && reviewHtml.includes('<meta name="referrer" content="no-referrer">') && reviewJs.includes("rpc('review_invite'") && reviewJs.includes("rpc('submit_review'"), 'Página de reseña privada (ni Google ni referrer) que usa las funciones de la base de datos');
  assert(customerJs.includes("'/rest/v1/rpc/my_review_link'") && customerJs.includes("String(o.status)==='entregado'"), '«Mis pedidos» ofrece calificar los pedidos entregados');
  assert(buildCatalog.includes('/rest/v1/product_reviews?select=id,product_id,author_name,rating,comment,created_at') && gitignore.split('\n').includes('data/resenas.json'), 'El build lee solo las columnas públicas y las reseñas no se guardan en Git');
  assert(template.includes('<!-- REVIEWS_HOME_START -->') && template.includes('<!-- REVIEWS_HOME_END -->') && template.includes('id="dialogRating"') && /<!-- REVIEWS_HOME_START -->[\s\S]*<!-- REVIEWS_HOME_END -->/.test(indexHtml), 'La portada y la ficha tienen lugar para las opiniones');
  const fx = [{ product_id: products[0].id, author: 'María P.', rating: 5, comment: 'Excelente\n<b>dura</b>', date: '2026-10-06' }, { product_id: products[0].id, author: 'Luis', rating: 4, comment: '', date: '2026-10-05' }];
  const withReviews = renderProductPage(products[0], [], fx), withoutReviews = renderProductPage(products[0], []);
  const productLd = page => [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(d => d['@type'] === 'Product');
  assert(!('aggregateRating' in productLd(withoutReviews)) && !('review' in productLd(withoutReviews)) && !withoutReviews.includes('id="opiniones"'), 'Sin reseñas publicadas no hay estrellas (ni en la página ni para Google)');
  assert.deepEqual(productLd(withReviews).aggregateRating, { '@type': 'AggregateRating', ratingValue: 4.5, reviewCount: 2, bestRating: 5, worstRating: 1 }, 'Estrellas para Google = las reseñas reales publicadas');
  assert.deepEqual(productLd(withReviews).review.map(r => [r.author.name, r.reviewRating.ratingValue, r.reviewBody, r.datePublished]), [['María P.', 5, 'Excelente\n<b>dura</b>', '2026-10-06'], ['Luis', 4, undefined, '2026-10-05']], 'Cada reseña con su autor, estrellas, texto y fecha');
  assert(withReviews.includes('id="opiniones"') && withReviews.includes('Excelente<br>&lt;b&gt;dura&lt;/b&gt;') && withReviews.includes('4.5 de 5 · 2 opiniones'), 'La página muestra esas mismas reseñas (lo que escribe el cliente nunca se vuelve código)');
  assert(tiendaJs.includes("line.className='card-rating'") && buildCatalog.includes('<p class="card-rating"><span aria-hidden="true"><b>★</b> '), 'Estrellas en las tarjetas (build y tienda)');
  assert(['id="mensajes"', 'id="resenas"', 'id="medicion"'].every(x => privacy.includes(x)), 'La privacidad explica los mensajes, las reseñas y la medición de Google y Meta');
  // 4. Medición de Google y Meta: apagada sin números; con números, solo sus servidores y solo con «Aceptar todas».
  const { measurementFor, cspWithMeasurement, MEDICION } = await import('./lib/seo.mjs');
  assert(!measurementFor({}).active && !measurementFor({ ga4: 'UA-12345-1', metaPixel: 'abc' }).active, 'Sin números válidos la medición está apagada');
  const strictCsp = "default-src 'self'; script-src 'self'; connect-src 'self' https://ozowziumksrudrotulll.supabase.co; img-src 'self'";
  assert.equal(cspWithMeasurement(strictCsp, measurementFor({})), strictCsp, 'Apagada no cambia la política de seguridad');
  assert.equal(cspWithMeasurement(strictCsp, measurementFor({ ga4: 'G-ABC1234' })), "default-src 'self'; script-src 'self' https://www.googletagmanager.com; connect-src 'self' https://ozowziumksrudrotulll.supabase.co https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; img-src 'self'", 'Solo Google: solo sus servidores');
  assert.equal(cspWithMeasurement(strictCsp, measurementFor({ metaPixel: '1234567890' })), "default-src 'self'; script-src 'self' https://connect.facebook.net; connect-src 'self' https://ozowziumksrudrotulll.supabase.co https://www.facebook.com https://connect.facebook.net; img-src 'self'", 'Solo Meta: solo sus servidores');
  for (const page of [indexHtml, renderProductPage(products[0], [])]) assert.equal(page.includes('<script defer src="/analytics.js"></script><script defer src="/medicion.js"></script>'), MEDICION.active, 'medicion.js (después de analytics.js) solo si la medición está activa');
  for (const f of ['checkout.html', 'admin.html', 'encuesta.html', 'contacto.html', 'resena.html']) assert(!(await read(f)).includes('medicion.js'), f + ' nunca carga Google ni Meta');
  assert(analyticsSrc.includes('window.EliteMedicion?.evento(kind, data);'), 'medicion.js recibe los mismos eventos que las estadísticas propias');
  // medicion.js en un navegador simulado.
  const runMedicion = (choice, ids, productId) => {
    const added = [], on = {};
    const ctx = { choice, document: { readyState: 'complete', body: { dataset: productId ? { productId: String(productId) } : {} }, head: { append: el => added.push(el.src) }, createElement: () => ({}), addEventListener() {} } };
    ctx.window = ctx; ctx.addEventListener = (type, fn) => { on[type] = fn; };
    ctx.EliteConsent = { choice: () => ctx.choice, terceros: () => ids };
    vm.runInNewContext(medicionJs, ctx, { filename: 'medicion.js' });
    const ga = () => plain((ctx.dataLayer || []).map(a => Array.from(a))), meta = () => plain((ctx.fbq?.queue || []).map(a => Array.from(a)));
    return { ctx, added, on, ga, meta };
  };
  const ids = { ga4: 'G-ABC1234', metaPixel: '1234567890' };
  for (const choice of [null, 'necessary']) {
    const m = runMedicion(choice, ids, 7);
    assert(!m.added.length && !m.ctx.dataLayer && !m.ctx.fbq, 'Sin «Aceptar todas» no se carga nada de Google ni Meta (' + choice + ')');
    m.ctx.EliteMedicion.evento('carrito', { product_id: 5, value: 2450 });
    assert(!m.ctx.dataLayer && !m.ctx.fbq, 'ni se envía ningún evento');
  }
  assert.equal(runMedicion('all', { ga4: '', metaPixel: '' }).ctx.EliteMedicion, undefined, 'Sin números no hace nada');
  {
    const m = runMedicion('all', ids, 7);
    assert.deepEqual(m.added, ['https://www.googletagmanager.com/gtag/js?id=G-ABC1234', 'https://connect.facebook.net/en_US/fbevents.js'], 'Con permiso se cargan Google Analytics y el píxel de Meta');
    assert.deepEqual(m.ga()[1], ['config', 'G-ABC1234', { allow_google_signals: false, allow_ad_personalization_signals: false }], 'Google sin señales para anuncios');
    assert.deepEqual(m.meta().slice(0, 3), [['set', 'autoConfig', false, '1234567890'], ['init', '1234567890'], ['track', 'PageView']], 'Meta sin configuración automática (no lee formularios)');
    assert.deepEqual(m.ga().at(-1), ['event', 'view_item', { items: [{ item_id: '7' }] }], 'La página del perfume cuenta como perfume visto (Google)');
    assert.deepEqual(m.meta().at(-1), ['track', 'ViewContent', { content_ids: ['7'], content_type: 'product' }], 'y en Meta, con el mismo número del catálogo de productos');
    m.ctx.EliteMedicion.evento('carrito', { product_id: 5, value: 2450 });
    assert.deepEqual([m.ga().at(-1), m.meta().at(-1)], [['event', 'add_to_cart', { items: [{ item_id: '5' }], value: 2450, currency: 'DOP' }], ['track', 'AddToCart', { content_ids: ['5'], content_type: 'product', value: 2450, currency: 'DOP' }]], 'Agregar al carrito, con el precio en pesos');
    const before = [m.ga().length, m.meta().length];
    m.ctx.EliteMedicion.evento('busqueda', { term: 'ana@correo.com' }); m.ctx.EliteMedicion.evento('sin_resultado', { term: '8095551234' });
    assert.deepEqual([m.ga().length, m.meta().length], before, 'Una búsqueda que parece correo o teléfono no se envía');
    m.ctx.EliteMedicion.evento('busqueda', { term: 'aventus' }); m.ctx.EliteMedicion.evento('whatsapp', {});
    assert.deepEqual(m.meta().slice(-2), [['track', 'Search', { search_string: 'aventus' }], ['track', 'Contact', {}]], 'Búsqueda y clic a WhatsApp');
    m.ctx.choice = 'necessary'; m.on['elite-consent']({ detail: { choice: 'necessary' } });
    assert.deepEqual([m.ga().at(-1)[0], m.meta().at(-1)], ['consent', ['consent', 'revoke']], 'Al retirar el permiso, Google y Meta dejan de medir');
    const after = [m.ga().length, m.meta().length];
    m.ctx.EliteMedicion.evento('carrito', { product_id: 5 });
    assert.deepEqual([m.ga().length, m.meta().length], after, 'y ya no se envía nada');
  }
  {
    const m = runMedicion(null, ids);
    assert.equal(m.added.length, 0);
    m.ctx.choice = 'all'; m.on['elite-consent']({ detail: { choice: 'all' } });
    assert.equal(m.added.length, 2, 'Si acepta después, se carga en ese momento');
  }
  // cookies.js: un «Aceptar todas» de antes de Google y Meta no vale para ellos (se pregunta otra vez); un «no», sí.
  const runCookies = (configured, stored) => {
    const source = cookiesJs.replace(/const TERCEROS = \{[^}]*\};/, configured ? "const TERCEROS = { ga4: 'G-TEST1234', metaPixel: '1234567890' };" : "const TERCEROS = { ga4: '', metaPixel: '' };");
    const store = { 'elite-cookie-consent-v1': stored ? JSON.stringify(stored) : null }, texts = [];
    const el = () => ({ append: (...xs) => texts.push(...xs.filter(x => typeof x === 'string')), addEventListener() {}, setAttribute() {}, remove() {}, classList: { add() {}, remove() {} }, dataset: {} });
    const ctx = { localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } }, location: { search: '', pathname: '/', hostname: 'elitescentsrd.github.io' },
      document: { readyState: 'complete', referrer: '', cookie: '', createElement: el, body: { append() {} }, documentElement: { classList: { add() {}, remove() {} } }, querySelectorAll: () => [], addEventListener() {} } };
    ctx.window = ctx;
    vm.runInNewContext(source, ctx, { filename: 'cookies.js' });
    return { choice: ctx.EliteConsent.choice(), ids: plain(ctx.EliteConsent.terceros()), text: texts.join('') };
  };
  assert.deepEqual(runCookies(false, { v: 1, choice: 'all' }).choice, 'all', 'Sin Google ni Meta, el permiso de siempre sigue valiendo');
  const asked = runCookies(true, { v: 1, choice: 'all' });
  assert(asked.choice === null && asked.text.includes('Google Analytics y el píxel de Meta (Facebook e Instagram)'), 'Con Google y Meta se vuelve a preguntar, nombrándolos');
  assert.equal(runCookies(true, { v: 2, choice: 'all' }).choice, 'all', 'El permiso nuevo vale');
  assert.equal(runCookies(true, { v: 1, choice: 'necessary' }).choice, 'necessary', '«Solo necesarias» se respeta siempre');
  assert.deepEqual(runCookies(true, null).ids, { ga4: 'G-TEST1234', metaPixel: '1234567890' });
  assert(cookiesJs.includes("document.cookie = name + '=; Max-Age=0; path=/' + domain") && cookiesJs.includes("window.dispatchEvent(new CustomEvent('elite-consent'"), 'Al elegir «Solo necesarias» se borran las cookies de Google y Meta y se avisa al instante');
  console.log('Contacto, reseñas verificadas (estrellas reales para Google) y medición de Google y Meta con permiso: correctos.');
}
// Ficha del perfume (19-oct): pirámide de notas con iconos por familia, lo que la tienda promete junto al botón de comprar
// (solo lo que ya dicen «Pedidos y envíos» y «Canales oficiales») y fotos con lupa y visor (ficha.js).
{
  const { TRUST_HTML, notePyramidHtml, NOTE_SPRITE } = await import('./lib/seo.mjs');
  const A = await runUmd('aroma.js'), ficha = await read('ficha.js'), buildSite = await read('scripts/build-site-artifact.mjs');
  for (const fam of [...Object.keys(A.FAMILIES), 'otra']) assert(/^<[a-z]/.test(A.ICONS[fam]) && !/[<]script|on[a-z]+=/i.test(A.ICONS[fam]), 'Icono de la familia ' + fam);
  for (const [name, html] of [['plantilla', template], ['portada', indexHtml]]) {
    assert(html.includes(TRUST_HTML), 'La ficha de la ' + name + ' trae el bloque de confianza');
    assert(html.includes(NOTE_SPRITE) && Object.keys(A.ICONS).every(f => html.includes('<symbol id="note-ic-' + f + '"')), 'Los iconos de las notas están en la ' + name);
    assert(/<section class="note-pyramid" id="dialogNotes"[^>]*>/.test(html) && ['dialogTop', 'dialogHeart', 'dialogBase'].every(id => html.includes('<ul class="note-chips" id="' + id + '">')), 'Pirámide de notas en la ficha de la ' + name);
    assert(html.includes('id="dialogZoom"') && html.indexOf('src="/ficha.js"') > 0 && html.indexOf('src="/ficha.js"') < html.indexOf('src="/tienda.js"'), 'Zoom en la ficha de la ' + name + ' (ficha.js antes de tienda.js)');
  }
  assert(!/original garantizad|100% original|aut[eé]ntic/i.test(TRUST_HTML), 'El bloque de confianza no promete lo que la tienda no dice en otra parte');
  assert(TRUST_HTML.includes('809-433-3348') && TRUST_HTML.includes('@elite.scentsrd') && TRUST_HTML.includes('href="/canales-oficiales.html"'), 'Canales oficiales en el bloque de confianza');
  const sample = { ...products.find(p => p.notes_top?.length && p.image_url), gallery_urls: ['/img/productos/0001-x.jpg'] };
  const page = renderProductPage(sample, []);
  assert(page.includes(TRUST_HTML) && page.includes(notePyramidHtml(sample)) && page.includes('<script defer src="/ficha.js"></script>'), 'Página del perfume: confianza, pirámide y ficha.js');
  assert(page.includes('class="zoomable"') && page.includes('class="zoom-open-button"') && (page.match(/<button type="button" aria-label="Ver foto/g) || []).length === 2, 'Página del perfume: lupa, «Ver en grande» y miniaturas de la galería');
  const chips = notePyramidHtml(sample).match(/<li class="note-chip fam-[a-z]+"/g) || [];
  assert.equal(chips.length, sample.notes_top.length + sample.notes_heart.length + sample.notes_base.length, 'Una etiqueta por nota');
  assert.equal(notePyramidHtml({ notes_top: [], notes_heart: [], notes_base: [] }), '', 'Sin notas no hay pirámide');
  assert(!renderProductPage({ ...sample, image_url: null, image_webp: null }, []).includes('detail-thumbs'), 'Sin foto no hay miniaturas');
  assert(buildSite.includes("'ficha.js'"), 'ficha.js se publica en _site');
  new Script(ficha, { filename: 'ficha.js' });
  assert(/prefers-reduced-motion/.test(ficha) && /Escape|close\(\)/.test(ficha) && ficha.includes("showModal()"), 'Visor: respeta menos movimiento y se cierra');
  console.log('Ficha: pirámide de notas, bloque de confianza y zoom de fotos correctos.');
}
// ---------------------------------------------------------------- Precio de contado al público y lista para clientes (pagos.js)
{
  const P = await runUmd('pagos.js'), tienda = await read('tienda.js'), customer = await read('customer.js'), checkout = await read('checkout.html');
  const buildSite = await read('scripts/build-site-artifact.mjs'), buildCatalog = await read('scripts/build-catalog.mjs');
  assert(buildSite.includes("'pagos.js'"), 'pagos.js se publica');
  for (const [name, html, after] of [['plantilla', template, '/tienda.js'], ['portada', indexHtml, '/tienda.js'], ['carrito', checkout, '/customer.js']]) {
    const at = html.indexOf('src="/pagos.js"');
    assert(at > 0 && at < html.indexOf('src="' + after + '"'), 'pagos.js se carga antes de ' + after + ' en la ' + name);
  }
  // Al público: precio de contado (la base guarda el de dos pagos). En oferta: el de oferta, con «Antes» de contado.
  const pub = JSON.parse(JSON.stringify(P.publico({ price: 'RD$4,450' })));
  assert.deepEqual(pub, { price: 'RD$4,050', price_2p: 'RD$4,450' });
  assert.deepEqual(JSON.parse(JSON.stringify(P.publico({ price: 'RD$2,990', original_price: 'RD$3,450' }))), { price: 'RD$2,990', original_price: 'RD$3,150', price_2p: null });
  assert.deepEqual(JSON.parse(JSON.stringify(P.publico(pub))), pub, 'Convertir dos veces no descuenta dos veces');
  assert.equal(P.planes(pub), 'Precio de contado · pagas al recibir'); assert.equal(P.dosPagosTexto(pub), '2 pagos de RD$2,225');
  assert(buildCatalog.includes('return PAGOS.publico(') && tienda.includes('raw.map(publicPrice)') && tienda.includes('products=list.map(publicPrice)'), 'Publicación, catálogo y precios en vivo muestran el de contado');
  for (const html of [template, indexHtml]) assert(html.includes('<small id="dialogPricePlans" class="price-plans" hidden></small>') && !/lista-clientes/.test(html), 'La ficha dice «precio de contado» y la tienda no enlaza la lista de clientes');
  assert(!/payPlan|dos pagos/i.test(checkout) && checkout.includes('<span id="cartTotalLabel">Total de contado</span>'), 'El carrito no ofrece dos pagos: total de contado');
  assert(!/dos pagos|2 pagos/i.test(P.planes(pub)) && !/unitFor\(item\)<selectedPrice/.test(customer), 'La tienda no anuncia los dos pagos');
  assert(customer.includes("p_plan:'contado'") && /PGRST202\|could not find the function/.test(customer) && /dos pagos\/i\.test/.test(customer), 'Pedido de contado (con cupón); sin la función nueva, la de siempre');
  assert(tienda.includes('elite-scents-cart-v4') && customer.includes('elite-scents-cart-v4'), 'Carrito nuevo: los precios guardados son los de contado');
  const page = renderProductPage({ id: 324, name: 'Rasasi Hawas Fire Men', brand: 'Rasasi', ...pub, size: '100 ML', gender: 'hombre', availability: 'disponible', notes_top: [], notes_heart: [], notes_base: [] });
  assert(page.includes('<strong>RD$4,050</strong><small class="price-plans">Precio de contado · pagas al recibir</small>') && !page.includes('4,450'), 'La página del perfume muestra solo el precio de contado');
  const { renderPriceList } = await import('./lib/lista-precios.mjs');
  const item = { id: 324, name: 'Rasasi Hawas Fire Men', brand: 'Rasasi', size: '100 ML', gender: 'hombre', availability: 'disponible', ...pub };
  const publica = renderPriceList([item]), clientes = renderPriceList([item], new Date(), { clientes: true });
  assert(publica.includes('<strong>RD$4,050</strong>') && !/2 pagos|4,450/.test(publica), 'La lista pública: solo contado');
  assert(clientes.includes('<strong>RD$4,050</strong><span class="plan">Contado</span><span class="dos-pagos">2 pagos de RD$2,225</span>') && clientes.includes('content="noindex,nofollow"'), 'La lista de clientes: contado y dos pagos, fuera de Google');
  assert(buildSite.includes("'/lista-clientes.html', renderPriceList(products, new Date(), { clientes: true })") && !/lista-clientes/.test(await read('scripts/build-catalog.mjs')), 'Se publica la lista de clientes y no entra al mapa del sitio');
  console.log('Precio de contado al público (página, fichas, Google y lista) y lista para clientes con dos pagos: correctos.');
}
// ---------------------------------------------------------------- Dinero del mes y clientes para volver a comprar
{
  const F = await runUmd('finanzas.js'), Sales = await runUmd('sales.js'), admin = await read('admin.js');
  const s = F.moneySplit([{ known: true, cost: 2850, profit: 1600 }, { known: true, cost: 2150, profit: 900 }, { known: false, cost: 0, profit: null }], 70);
  assert.deepEqual({ ...s }, { pedidos: 2, sinCosto: 1, reponer: 5000, ganancia: 2500, reinvertir: 1750, paraTi: 750 }, 'Reponer, ganancia y reparto 70/30');
  assert.equal(F.moneySplit([{ known: true, cost: 3000, profit: -200 }], 70).reinvertir, 0, 'Con pérdida no hay nada que repartir');
  const now = new Date('2026-11-10T12:00:00-04:00'), ago = d => new Date(now.getTime() - d * 864e5).toISOString();
  const orders = [
    { id: 1, customer_name: 'Ana Pérez', phone: '809-555-0001', items: '1x Rasasi Hawas Fire Men (100 ML)', amount: 'RD$4,450', status: 'entregado', created_at: ago(70) },
    { id: 2, customer_name: 'Ana Pérez', phone: '18095550001', items: '1x Lattafa Asad', amount: 'RD$2,950', status: 'entregado', created_at: ago(100) },
    { id: 3, customer_name: 'Luis Gómez', phone: '8295550002', items: '1x 9PM Out Night', amount: 'RD$4,950', status: 'entregado', created_at: ago(10) },
    { id: 4, customer_name: 'Rosa Díaz', phone: '8495550003', items: '1x Yara Moi', amount: 'RD$2,850', status: 'cancelado', created_at: ago(80) },
    { id: 5, customer_name: 'Pedro Cruz', phone: '8095550004', items: '2x Game of Spades Royale', amount: 'RD$11,300', status: 'confirmado', created_at: ago(50) },
  ];
  const list = Sales.repurchase(orders, now, { from: 45, to: 120 });
  assert.deepEqual(JSON.parse(JSON.stringify(list.map(c => [c.name, c.days, c.count, c.orderId, c.perfumes[0]]))), [['Pedro Cruz', 50, 1, 5, 'Game of Spades Royale'], ['Ana Pérez', 70, 2, 1, 'Rasasi Hawas Fire Men']],
    'Por teléfono, con su última compra; sin los recientes ni los cancelados');
  assert.match(Sales.repurchaseText(list[1]), /^Hola Ana, .*tu Rasasi Hawas Fire Men\?/);
  assert(admin.includes('renderSplit(profitOf ? results : null)') && admin.includes('renderRepurchase()') && !/REPURCHASE_KEY[^\n]*phone/.test(admin), 'El panel muestra el reparto y la lista (sin guardar teléfonos en el navegador)');
  console.log('Dinero del mes (reponer, reinvertir, para ti) y clientes para volver a comprar: correctos.');
}
console.log('Pruebas de funciones nuevas superadas.');
