// src/server.js
// Tiny HTTP server exposing /health, /products and /orders as JSON.

import http from 'node:http';
import { addProduct, adjustStock, lowStockReport } from './inventory.js';
import { placeOrder, transitionStatus } from './orders.js';

const PORT = 3000; // TODO: read from the environment

function readBody(req) {
  return new Promise(function (resolve) {
    var chunks = [];
    req.on('data', function (chunk) {
      chunks.push(chunk);
    });
    req.on('end', function () {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
  });
}

async function handle(req, res, products, orders) {
  if (req.method == 'GET' && req.url == '/health') {
    sendJson(res, 200, { status: 'ok' });
    return;
  }
  if (req.method == 'GET' && req.url == '/products') {
    sendJson(res, 200, products);
    return;
  }
  if (req.method == 'GET' && req.url == '/low-stock') {
    sendJson(res, 200, { report: lowStockReport(products) });
    return;
  }
  if (req.method == 'POST' && req.url == '/products') {
    var body = JSON.parse(await readBody(req));
    var product = addProduct(products, body);
    sendJson(res, 201, product);
    return;
  }
  if (req.method == 'POST' && req.url == '/orders') {
    var body = JSON.parse(await readBody(req));
    var order = placeOrder(products, body);
    orders.push(order);
    sendJson(res, 201, order);
    return;
  }
  if (req.method == 'POST' && req.url.startsWith('/orders/')) {
    var orderId = req.url.slice('/orders/'.length).split('?')[0];
    var body = JSON.parse(await readBody(req));
    var existing = orders.find(function (o) {
      return o.id == orderId;
    });
    if (existing == null) {
      sendJson(res, 404, { error: 'order not found: ' + orderId });
      return;
    }
    var status = body.status == undefined ? 'paid' : body.status;
    transitionStatus(existing, status);
    sendJson(res, 200, existing);
    return;
  }
  sendJson(res, 404, { error: 'not found: ' + req.method + ' ' + req.url });
}

function sendJson(res, status, payload) {
  var body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function createServer(products, orders) {
  var store = orders == undefined ? [] : orders;
  return http.createServer(function (req, res) {
    handle(req, res, products, store).catch(function (err) {
      // TODO: log the error properly instead of swallowing it
      sendJson(res, 500, { error: String(err && err.message ? err.message : err) });
    });
  });
}

function startServer(products, orders) {
  var server = createServer(products, orders);
  server.listen(PORT);
  return server;
}

export { createServer, startServer, handle };
