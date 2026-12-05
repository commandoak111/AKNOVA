import { parseCopilotCommand, parseIndianAmount } from './voice-command-parser';

describe('parseCopilotCommand', () => {
  it('parses Indian currency shorthands like lakh and k', () => {
    expect(parseIndianAmount('2 lakh')).toBe(200000);
    expect(parseIndianAmount('₹1.5 lac')).toBe(150000);
    expect(parseIndianAmount('50k')).toBe(50000);
    expect(parseIndianAmount('₹750.50')).toBe(750.5);
  });

  it('recognizes report and backup download commands', () => {
    expect(parseCopilotCommand("Download today's sales report")).toEqual(
      jasmine.objectContaining({ kind: 'download', reportKind: 'sales_csv', period: 'today' })
    );
    expect(parseCopilotCommand('Export GSTR-1 JSON for this month')).toEqual(
      jasmine.objectContaining({ kind: 'download', reportKind: 'gstr1_json', period: 'month' })
    );
    expect(parseCopilotCommand('Download Tally XML')).toEqual(
      jasmine.objectContaining({ kind: 'download', reportKind: 'tally_xml' })
    );
    expect(parseCopilotCommand('Download full backup')).toEqual(
      jasmine.objectContaining({ kind: 'download', reportKind: 'backup_json' })
    );
  });

  it('recognizes settings update commands with safe patch payloads', () => {
    expect(parseCopilotCommand('Switch shop type to Textile')).toEqual(
      jasmine.objectContaining({ kind: 'update_settings', patch: { shopType: 'textile' } })
    );
    expect(parseCopilotCommand('Set monthly sales target to 2 lakh')).toEqual(
      jasmine.objectContaining({ kind: 'update_settings', patch: { monthlySalesTarget: 200000 } })
    );
    expect(parseCopilotCommand('Turn on auto round-off')).toEqual(
      jasmine.objectContaining({ kind: 'update_settings', patch: { enableAutoRoundOff: true } })
    );
    expect(parseCopilotCommand('Set UPI ID to myshop@okicici')).toEqual(
      jasmine.objectContaining({ kind: 'update_settings', patch: { upiId: 'myshop@okicici' } })
    );
    expect(parseCopilotCommand('Set invoice prefix to KFM')).toEqual(
      jasmine.objectContaining({ kind: 'update_settings', patch: { invoicePrefix: 'KFM' } })
    );
  });

  it('recognizes expense logging and navigation commands', () => {
    expect(parseCopilotCommand('Add expense 500 cash for shop electricity')).toEqual(
      jasmine.objectContaining({
        kind: 'create_expense',
        amount: 500,
        paymentMethod: 'Cash',
        category: 'Utilities',
        description: 'shop electricity'
      })
    );
    expect(parseCopilotCommand('Open POS billing')).toEqual(
      jasmine.objectContaining({ kind: 'navigate', route: '/app/pos' })
    );
  });

  it('returns null for open-ended Q&A so backend AI answers it', () => {
    expect(parseCopilotCommand("What are today's top selling products?")).toBeNull();
  });
});
