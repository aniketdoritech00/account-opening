import { DurationPipe, IndianDatePipe, IndianDateTimePipe, InrPipe, LabelPipe } from './ui';

describe('Indian formatting pipes', () => {
  it('formats dates as DD-MM-YYYY in IST', () => {
    expect(new IndianDatePipe().transform('1992-08-14')).toBe('14-08-1992');
    // 20:00 UTC is already the next day in IST
    expect(new IndianDatePipe().transform('2026-10-21T20:00:00Z')).toBe('22-10-2026');
    expect(new IndianDatePipe().transform(null)).toBe('—');
  });

  it('formats date-times in IST with AM/PM', () => {
    expect(new IndianDateTimePipe().transform('2026-10-21T06:28:00Z')).toBe('21-10-2026, 11:58 AM');
  });

  it('formats rupees with Indian digit grouping', () => {
    expect(new InrPipe().transform(1250000)).toBe('₹12,50,000');
  });

  it('formats durations for timers', () => {
    expect(new DurationPipe().transform(462)).toBe('07:42');
    expect(new DurationPipe().transform(3700)).toBe('1h 01m');
    expect(new DurationPipe().transform(90000)).toBe('1d 1h');
  });

  it('labels enum codes', () => {
    expect(new LabelPipe().transform('5L_10L')).toBe('₹5 L – 10 L');
    expect(new LabelPipe().transform('UNDER_REVIEW')).toBe('Under review');
  });
});
