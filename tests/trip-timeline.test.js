const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const cloud = fs.readFileSync(path.resolve(root, '../livre-cloud/app/crm/router.py'), 'utf8');

test('CRM exposes an authenticated trip timeline diagnostic', () => {
  assert.match(cloud, /@router\.get\("\/trips\/\{trip_id\}\/timeline"\)/);
  assert.match(cloud, /livre_trip_audit_events/);
  assert.match(index, /id="trip-timeline-modal"/);
  assert.match(index, /id="travel-test-mode"/);
  assert.match(app, /trips\/\$\{encodeURIComponent\(tripId\)\}\/timeline/);
  assert.match(app, /activity_type: document\.getElementById\('travel-test-mode'\)\?\.checked \? 'test' : 'real'/);
  assert.match(app, /data-timeline-trip/);
});
