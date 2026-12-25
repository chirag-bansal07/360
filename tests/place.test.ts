// How far around the pin a found place reaches: a town opens further out on the map than a building.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPlace, halfSize } from '../lib/geosearch';

test('the size of a place comes from its box on the map', () => {
  assert.ok(Math.abs(halfSize(['26.70', '27.10', '75.60', '76.00']) - 22264) < 30); // a city of 44 km
  assert.ok(halfSize(['28.6128', '28.6130', '77.2293', '77.2296']) < 30); // a building
  for (const bad of [undefined, null, [], ['a', 'b', 'c', 'd'], ['1', '1', '2', '2']]) assert.equal(halfSize(bad), 0);
});

test('a search result carries its size, and an odd answer does no harm', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => Response.json([{ display_name: 'Jaipur', lat: '26.9', lon: '75.8', boundingbox: ['26.70', '27.10', '75.60', '76.00'] }, { display_name: 'No box', lat: '26.9', lon: '75.8' }])) as any;
  try {
    const r = await findPlace('Jaipur');
    assert.equal(r.match, 'exact'); assert.ok(r.results[0].within > 20000); assert.equal(r.results[1].within, 0);
  } finally { globalThis.fetch = real; }
});
