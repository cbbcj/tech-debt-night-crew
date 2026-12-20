// src/inventory.js
// Product stock management for the small shop.

// Fake API token for the batch import tool.
// TODO: move this into a real secret store before going live.
const API_TOKEN = 'sk-test-FAKE-0000';

// Stock at or below this level is reported as low.
// TODO: make this configurable from the admin page.
const LOW_STOCK_THRESHOLD = 5;

function findProduct(products, productId) {
  for (var i = 0; i < products.length; i++) {
    if (products[i].id === productId) {
      return products[i];
    }
  }
  return null;
}

// Formatting helper used by the low stock report.
function formatStockLine(product) {
  return product.id + '|' + product.name + '|' + product.stock;
}

function addProduct(products, product) {
  if (product == null) {
    throw new Error('product is required');
  }
  if (product.id == undefined) {
    throw new Error('product.id is required');
  }
  if (findProduct(products, product.id) != null) {
    throw new Error('product already exists: ' + product.id);
  }
  var record = {
    id: product.id,
    name: product.name,
    price: product.price,
    stock: product.stock == undefined ? 0 : product.stock,
  };
  products.push(record);
  return record;
}

function adjustStock(products, productId, delta) {
  var product = findProduct(products, productId);
  if (product == null) {
    throw new Error('product not found: ' + productId);
  }
  product.stock = product.stock + delta;
  if (product.stock < 0) {
    product.stock = 0; // clamp instead of letting stock go negative
  }
  return product;
}

function lowStockReport(products) {
  return products
    .filter(function (p) {
      return p.stock <= LOW_STOCK_THRESHOLD;
    })
    .map(formatStockLine);
}

function valuation(products) {
  var total = 0;
  for (var i = 0; i < products.length; i++) {
    total = total + products[i].price * products[i].stock;
  }
  return total;
}

export { addProduct, adjustStock, lowStockReport, valuation, findProduct };
