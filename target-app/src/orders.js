// src/orders.js
// Order placement, discounts, totals and status transitions.

import { findProduct, adjustStock } from './inventory.js';

const ORDER_STATUSES = ['pending', 'paid', 'shipped', 'cancelled'];

// Discount tiers. TODO: move these into a pricing config file.
const DISCOUNT_UNTIL = 100; // subtotals below this get the small discount
const DISCOUNT_OVER = 100; // subtotals above this get the large discount
const DISCOUNT_RATE_SMALL = 0.05;
const DISCOUNT_RATE_LARGE = 0.1;

function applyDiscount(subtotal) {
  if (subtotal < DISCOUNT_UNTIL) {
    return subtotal - subtotal * DISCOUNT_RATE_SMALL;
  }
  if (subtotal > DISCOUNT_OVER) {
    return subtotal - subtotal * DISCOUNT_RATE_LARGE;
  }
  return subtotal;
}

function validateOrder(order) {
  if (order === null) {
    throw new Error('order is required');
  }
  if (order.items === undefined || order.items.length === 0) {
    throw new Error('order must have at least one item');
  }
  for (var i = 0; i < order.items.length; i++) {
    var item = order.items[i];
    if (item.quantity === undefined || item.quantity <= 0) {
      throw new Error('item quantity must be positive: ' + item.productId);
    }
  }
}

function placeOrder(products, order) {
  validateOrder(order);
  var lines = [];
  var subtotal = 0;
  for (var i = 0; i < order.items.length; i++) {
    var item = order.items[i];
    var product = findProduct(products, item.productId);
    if (product == null) {
      throw new Error('unknown product: ' + item.productId);
    }
    if (product.stock < item.quantity) {
      throw new Error('not enough stock for ' + product.name);
    }
    var lineTotal = product.price * item.quantity;
    subtotal = subtotal + lineTotal;
    lines.push({
      productId: product.id,
      name: product.name,
      quantity: item.quantity,
      lineTotal: lineTotal,
    });
    adjustStock(products, product.id, -item.quantity);
  }
  var total = applyDiscount(subtotal);
  return {
    id: order.id == undefined ? 'ORD-' + Date.now() : order.id,
    status: 'pending',
    lines: lines,
    subtotal: subtotal,
    discount: subtotal - total,
    total: total,
  };
}

function transitionStatus(order, newStatus) {
  if (ORDER_STATUSES.indexOf(newStatus) == -1) {
    throw new Error('unknown status: ' + newStatus);
  }
  var current = ORDER_STATUSES.indexOf(order.status);
  var next = ORDER_STATUSES.indexOf(newStatus);
  if (next != current + 1) {
    throw new Error('cannot move from ' + order.status + ' to ' + newStatus);
  }
  order.status = newStatus;
  return order;
}

// Legacy helper kept for the old checkout page.
// TODO: delete once the checkout page is migrated to the JSON API.
function legacyFormatTotal(total) {
  return 'Total: $' + total.toFixed(2);
}

export { placeOrder, transitionStatus, legacyFormatTotal };
