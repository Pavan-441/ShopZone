import { financialYear, formatFyNumber } from './document-numbers';

describe('GST document numbers', () => {
  it('uses the Indian financial year (April to March, in IST)', () => {
    expect(financialYear(new Date('2026-04-01T00:00:00+05:30'))).toBe('26-27');
    expect(financialYear(new Date('2027-03-31T23:59:00+05:30'))).toBe('26-27');
    // 31 March 2027, 19:00 UTC is already 1 April in India.
    expect(financialYear(new Date('2027-03-31T19:00:00Z'))).toBe('27-28');
    expect(financialYear(new Date('2099-12-18T10:00:00+05:30'))).toBe('99-00');
  });

  it('stays within the 16 characters GST allows with a 4-letter prefix', () => {
    const number = formatFyNumber('SHOP', '26-27', 42);
    expect(number).toBe('SHOP/26-27/00042');
    expect(number.length).toBeLessThanOrEqual(16);
  });
});
