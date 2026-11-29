import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = path.resolve(import.meta.dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const cloud = fs.readFileSync(path.resolve(root, '../livre-cloud/app/crm/router.py'), 'utf8');

test('CRM exposes an authenticated trip timeline diagnostic', () => {
  assert.match(cloud, /@router\.get\("\/trips\/\{trip_id\}\/timeline"\)/);
  assert.match(cloud, /livre_trip_audit_events/);
  assert.match(index, /id="trip-timeline-modal"/);
  assert.match(app, /trips\/\$\{encodeURIComponent\(tripId\)\}\/timeline/);
  assert.match(app, /data-timeline-trip/);
});
