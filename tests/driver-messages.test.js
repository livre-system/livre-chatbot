const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const js = read('js', 'app.js'), messages = read('js', 'messages.js'), html = read('index.html'), sw = read('sw.js');

test('Mensajes está a la vista en el menú, con su contador', () => {
  assert.match(html, /data-view="messages">Mensajes<b id="messages-nav-badge" hidden>/);
  assert.match(js, /view === 'messages'/);
});

test('un aviso nuevo abre ventana, suena y se dice por voz, una sola vez', () => {
  assert.match(messages, /LivreSound\?\.play\('message'\)/);
  assert.match(messages, /sendContextualUpdate\(.*speak: true/);
  assert.match(messages, /ANNOUNCED_KEY/);
  assert.match(html, /id="settings-message-voice"/);
});

test('el texto del chofer nunca entra como HTML y el reintento no duplica', () => {
  assert.match(messages, /<p>\$\{crmEscape\(item\.body\)\}/);
  assert.match(messages, /<p>\$\{crmEscape\(text\)\}/);
  assert.match(messages, /client_message_id/);
});

test('los mapas arrancan mostrando a todos los choferes', () => {
  assert.match(js, /let mapViewerFilter = 'TODOS'/);
  assert.match(js, /let operationalStatusFilter = 'TODOS'/);
});

test('no vuelven los restos viejos de Livi', () => {
  assert.doesNotMatch(js + html, /neural|livi-floating|upgrade-modal|base-handie|LIVI_ACTION_PROPOSAL|\/chat\/voice'|\/chat\/synthesize|MediaRecorder/);
});

test('el panel guardado en el teléfono incluye las mismas versiones que la página', () => {
  for (const file of sw.match(/\.\/(?:js|css)\/[^']+\?v=[^']+/g).map(item => item.slice(2)).filter(item => !item.includes('livi-live'))) assert.ok(html.includes(file), file);
});

test('las conversaciones de los viajes siguen aparte', () => {
  assert.match(html, /id="travel-conversations-button"/);
  assert.match(js, /mobility\/crm\/passenger-messages/);
});
