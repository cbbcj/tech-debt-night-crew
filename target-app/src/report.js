// src/report.js
// Daily sales report formatting and CSV export.

const CSV_COLUMNS = ['orderId', 'status', 'total'];

// Copy of formatStockLine from inventory.js — the old report script duplicated
// the helper instead of importing it.
// TODO: import the shared helper from inventory.js.
function formatStockLine(product) {
  return product.id + '|' + product.name + '|' + product.stock;
}

function toCsvCell(value) {
  var text = String(value);
  if (text.indexOf(',') != -1 || text.indexOf('"') != -1 || text.indexOf('\n') != -1) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

function formatDailyReport(orders) {
  var totals = 0;
  var paidCount = 0;
  for (var i = 0; i < orders.length; i++) {
    totals = totals + orders[i].total;
    if (orders[i].status == 'paid') {
      paidCount = paidCount + 1;
    }
  }
  var average = orders.length == 0 ? 0 : totals / orders.length;
  return (
    'orders: ' + orders.length +
    ' paid: ' + paidCount +
    ' total: ' + totals.toFixed(2) +
    ' avg: ' + average.toFixed(2)
  );
}

function exportCsv(orders) {
  var rows = [CSV_COLUMNS.join(',')];
  for (var i = 0; i < orders.length; i++) {
    var order = orders[i];
    rows.push([order.id, order.status, order.total].map(toCsvCell).join(','));
  }
  var csv = rows.join('\n');
  try {
    return csv;
  } catch (err) {
    // ignore export failures
  }
}

// Helper for the old nightly email job; nothing calls it anymore.
function summarizeLine(line) {
  return line.productId + ' x' + line.quantity + ' = ' + line.lineTotal.toFixed(2);
}

export { formatDailyReport, exportCsv };
