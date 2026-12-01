import { BulkProductImportItem } from '../models/api.models';

export const SAMPLE_PRODUCT_CSV = [
  'Name,Category,SKU,Barcode,HSN,Unit,CostPrice,SellingPrice,TaxRate,OpeningStock,ReorderLevel',
  '"Basmati Rice 5kg","Groceries","GRO-RICE5","890100100001","1006","BAG",360,440,5,25,5',
  '"Fresh Paneer 200g","Dairy","DAI-PAN200","890100100002","0406","PKT",68,90,5,18,6'
].join('\n');

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseProductCsv(csvText: string): BulkProductImportItem[] {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];

  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const firstCols = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCols.some((c) => c === 'name' || c.includes('product'));

  const indexMap = new Map<string, number>();
  if (hasHeader) {
    firstCols.forEach((col, idx) => indexMap.set(col.replace(/[^a-z0-9]/g, ''), idx));
  }

  const getVal = (cols: string[], keys: string[], fallbackIndex: number): string => {
    if (hasHeader) {
      for (const k of keys) {
        const idx = indexMap.get(k);
        if (idx !== undefined && cols[idx] !== undefined) return cols[idx];
      }
      return '';
    }
    return cols[fallbackIndex] ?? '';
  };

  const start = hasHeader ? 1 : 0;
  const items: BulkProductImportItem[] = [];

  for (let i = start; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => !c)) continue;

    const toNum = (raw: string, def = 0): number => {
      const n = Number(raw.replace(/[₹,\s]/g, ''));
      return Number.isFinite(n) ? n : def;
    };

    items.push({
      name: getVal(cols, ['name', 'productname', 'product'], 0),
      categoryName: getVal(cols, ['category', 'categoryname'], 1) || 'General',
      sku: getVal(cols, ['sku', 'code'], 2) || null,
      barcode: getVal(cols, ['barcode', 'ean'], 3) || null,
      hsnSacCode: getVal(cols, ['hsn', 'hsnsac', 'hsnsaccode'], 4) || null,
      unit: getVal(cols, ['unit', 'uom'], 5) || 'PCS',
      costPrice: toNum(getVal(cols, ['costprice', 'cost', 'purchaseprice'], 6), 0),
      sellingPrice: toNum(getVal(cols, ['sellingprice', 'price', 'mrp', 'rate'], 7), 0),
      taxRate: toNum(getVal(cols, ['taxrate', 'tax', 'gst'], 8), 0),
      initialStock: toNum(getVal(cols, ['openingstock', 'initialstock', 'stock', 'qty'], 9), 0),
      reorderLevel: toNum(getVal(cols, ['reorderlevel', 'reorder', 'minstock'], 10), 5)
    });
  }

  return items;
}

