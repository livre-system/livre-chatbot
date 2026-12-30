const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('editar guarda sobre la ficha existente en vez de crear otra', () => {
  assert.match(app, /crmSave\(`drivers\/\$\{encodeURIComponent\(editingId\)\}`, 'PUT'/);
  assert.match(app, /crmSave\(`vehicles\/\$\{encodeURIComponent\(editingId\)\}`, 'PUT'/);
  assert.match(app, /editingId \? 'PUT' : 'POST', payload/);
});

test('el formulario del chofer permite elegir vehículo y clave', () => {
  assert.match(html, /id="new-driver-vehicle"/);
  assert.match(html, /id="new-driver-password"/);
});

test('la sección Datos a revisar está en el menú', () => {
  assert.match(html, /data-view="review"/);
  assert.match(app, /view === 'review'/);
});
