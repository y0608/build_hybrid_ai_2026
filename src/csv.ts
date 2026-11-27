import type { SavedReceipt } from './receipts';

// Bulgarian Excel: ';' between fields, ',' as decimal separator, UTF-8 BOM so Cyrillic opens correctly.
const num = (n: number) => n.toFixed(2).replace('.', ',');
const text = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function downloadCsv(filename: string, list: SavedReceipt[]) {
  const rows = [
    ['Date', 'Store', 'EIK', 'Total EUR', 'VAT EUR', 'Net EUR', 'Payment', 'Read', 'Needs review'].join(';'),
    ...[...list]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((r) =>
        [r.date, text(r.storeName), text(r.eik), num(r.total), num(r.vat), num(r.total - r.vat), r.paymentMethod,
          r.source === 'on_device' ? 'on-device' : 'cloud', r.needsReview ? 'yes' : 'no'].join(';'),
      ),
  ];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  a.click();
}
