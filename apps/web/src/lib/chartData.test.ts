import { chartData } from './chartData';

describe('chartData', () => {
  it('covers 2010..finalYear and maps by year offset from the first year', () => {
    const values = Array.from({ length: 81 }, (_, i) => i); // 1970..2050
    const rows = chartData({ s1: values }, 1970, 2050);
    expect(rows).toHaveLength(41);
    expect(rows[0]).toEqual({ year: 2010, s1: 40 });
    expect(rows[40]).toEqual({ year: 2050, s1: 80 });
  });
  it('uses null where a value is missing', () => {
    const rows = chartData({ s1: [null] }, 2010, 2011);
    expect(rows[1]).toEqual({ year: 2011, s1: null });
  });
});
