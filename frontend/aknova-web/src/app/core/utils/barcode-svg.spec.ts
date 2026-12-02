import { encodeCode39Bars } from './barcode-svg';

describe('encodeCode39Bars', () => {
  it('encodes alphanumeric SKU values into valid SVG bars with start and stop sentinels', () => {
    const result = encodeCode39Bars('AKN-101');

    expect(result.bars.length).toBeGreaterThan(20);
    expect(result.totalWidth).toBeGreaterThan(100);
    expect(result.bars.every((b) => b.x >= 4 && (b.width === 2 || b.width === 5))).toBeTrue();
  });

  it('sanitizes unsupported characters and falls back to AKNOVA when empty', () => {
    const emptyFallback = encodeCode39Bars('***@@@###');
    const cleanExpected = encodeCode39Bars('AKNOVA');

    expect(emptyFallback.totalWidth).toBe(cleanExpected.totalWidth);
    expect(emptyFallback.bars.length).toBe(cleanExpected.bars.length);
  });
});
