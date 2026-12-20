// test/app.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addProduct, adjustStock, lowStockReport, valuation } from '../src/inventory.js';
import { placeOrder, transitionStatus } from '../src/orders.js';
import { formatDailyReport, exportCsv } from '../src/report.js';
import { createServer } from '../src/server.js';

function freshProducts() {
  return [];
}

function sampleCatalog() {
  var products = freshProducts();
  addProduct(products, { id: 'p1', name: 'Widget', price: 10, stock: 20 });
  addProduct(products, { id: 'p2', name: 'Gadget', price: 5, stock: 3 });
  return products;
}

test('addProduct adds a product and rejects duplicates', () => {
  var products = freshProducts();
  addProduct(products, { id: 'p1', name: 'Widget', price: 10, stock: 20 });
  assert.equal(products.length, 1);
  assert.throws(() => addProduct(products, { id: 'p1', name: 'Widget', price: 10, stock: 20 }), /already exists/);
});

test('adjustStock changes stock and clamps at zero', () => {
  var products = sampleCatalog();
  adjustStock(products, 'p1', -5);
  assert.equal(products[0].stock, 15);
  adjustStock(products, 'p1', -100);
  assert.equal(products[0].stock, 0);
  assert.throws(() => adjustStock(products, 'missing', 1), /not found/);
});

test('lowStockReport only lists products at or below the threshold', () => {
  var products = sampleCatalog();
  var report = lowStockReport(products);
  assert.deepEqual(report, ['p2|Gadget|3']);
});

test('valuation sums price times stock', () => {
  var products = sampleCatalog();
  assert.equal(valuation(products), 215);
});

test('placeOrder computes totals, discount and reserves stock', () => {
  var products = sampleCatalog();
  var order = placeOrder(products, {
    id: 'ord-1',
    items: [
      { productId: 'p1', quantity: 10 },
      { productId: 'p2', quantity: 1 },
    ],
  });
  assert.equal(order.subtotal, 105);
  assert.equal(order.total, 94.5);
  assert.equal(order.status, 'pending');
  assert.equal(products[0].stock, 10);
  assert.equal(products[1].stock, 2);
});

test('placeOrder validates items and stock', () => {
  var products = sampleCatalog();
  assert.throws(() => placeOrder(products, { items: [] }), /at least one item/);
  assert.throws(() => placeOrder(products, { items: [{ productId: 'p1', quantity: 100 }] }), /not enough stock/);
  assert.throws(() => placeOrder(products, { items: [{ productId: 'zzz', quantity: 1 }] }), /unknown product/);
});

test('transitionStatus moves orders forward and rejects skips', () => {
  var order = { id: 'ord-2', status: 'pending' };
  transitionStatus(order, 'paid');
  transitionStatus(order, 'shipped');
  assert.equal(order.status, 'shipped');
  assert.throws(() => transitionStatus(order, 'pending'), /cannot move/);
  assert.throws(() => transitionStatus(order, 'bogus'), /unknown status/);
});

test('formatDailyReport aggregates paid orders', () => {
  var orders = [
    { id: 'a', status: 'paid', total: 100 },
    { id: 'b', status: 'pending', total: 50 },
    { id: 'c', status: 'paid', total: 30 },
  ];
  assert.equal(formatDailyReport(orders), 'orders: 3 paid: 2 total: 180.00 avg: 60.00');
  assert.equal(formatDailyReport([]), 'orders: 0 paid: 0 total: 0.00 avg: 0.00');
});

test('exportCsv writes a header and quotes cells that need it', () => {
  var orders = [{ id: 'a,b', status: 'paid', total: 100 }];
  assert.equal(
    exportCsv(orders),
    'orderId,status,total\n"a,b",paid,100'
  );
});

test('HTTP /health, /products, /low-stock and /orders work', async () => {
  var products = sampleCatalog();
  var orders = [];
  var server = createServer(products, orders);
  await new Promise((resolve) => server.listen(0, resolve));
  var port = server.address().port;
  var base = 'http://127.0.0.1:' + port;

  var health = await (await fetch(base + '/health')).json();
  assert.equal(health.status, 'ok');

  var listed = await (await fetch(base + '/products')).json();
  assert.equal(listed.length, 2);

  var low = await (await fetch(base + '/low-stock')).json();
  assert.deepEqual(low.report, ['p2|Gadget|3']);

  var created = await fetch(base + '/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'ord-http', items: [{ productId: 'p1', quantity: 2 }] }),
  });
  assert.equal(created.status, 201);
  var placed = await created.json();
  assert.equal(placed.status, 'pending');
  assert.equal(placed.total, 19);

  var updated = await fetch(base + '/orders/ord-http', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'paid' }),
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).status, 'paid');

  var missing = await fetch(base + '/nope');
  assert.equal(missing.status, 404);

  server.close();
});
