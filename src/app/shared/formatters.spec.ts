import { describe, expect, it } from 'vitest';
import {
  capitalizeFirst,
  capitalizeWords,
  formatIdentificationCode,
  formatPhone,
  getIdentificationCodeDigits,
  isDateAfterToday,
  isDateBeforeToday,
  formatStageDate,
  isoNow,
  normalizeRastreio,
  onlyDigits
} from './formatters';

describe('formatters', () => {
  it('extracts digits safely from optional values', () => {
    expect(onlyDigits('(11) 98765-4321')).toBe('11987654321');
    expect(onlyDigits(undefined)).toBe('');
  });

  it('capitalizes text while normalizing spaces and casing', () => {
    expect(capitalizeWords('  aNA   silVA ')).toBe('Ana   Silva');
    expect(capitalizeFirst('  aMOSTRAS ')).toBe('Amostras');
    expect(capitalizeFirst(null)).toBe('');
  });

  it('formats identification codes according to their length', () => {
    expect(formatIdentificationCode('')).toBe('');
    expect(formatIdentificationCode('123')).toBe('123');
    expect(formatIdentificationCode('123456')).toBe('1 23456');
    expect(formatIdentificationCode('12345678901')).toBe('1 234 5678 901');
    expect(formatIdentificationCode('12345678901234')).toBe('1 234 5678 90 - 1234');
    expect(getIdentificationCodeDigits('1 234-567')).toBe('1234567');
  });

  it('formats 10- and 11-digit Brazilian phones and preserves other input', () => {
    expect(formatPhone('11987654321')).toBe('(11) 98765-4321');
    expect(formatPhone('1133334444')).toBe('(11) 3333-4444');
    expect(formatPhone('123')).toBe('123');
  });

  it('normalizes tracking codes by position and maximum length', () => {
    expect(normalizeRastreio('aa123456789br')).toBe('AA123456789BR');
    expect(normalizeRastreio('1a-12b34567890xyz')).toBe('A12345678');
    expect(normalizeRastreio(undefined)).toBe('');
  });

  it('compares dates against today at midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-23T12:00:00'));
    expect(isDateAfterToday('2026-09-24T00:00:00')).toBe(true);
    expect(isDateAfterToday('2026-09-23T00:00:00')).toBe(false);
    expect(isDateBeforeToday('2026-09-22T23:59:59')).toBe(true);
    expect(isDateBeforeToday(undefined)).toBe(false);
    vi.useRealTimers();
  });

  it('formats valid dates and returns empty text for missing input', () => {
    expect(formatStageDate()).toBe('');
    expect(formatStageDate('2026-09-23T12:30:00')).toContain('23/09/2026');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-23T12:30:00Z'));
    expect(isoNow()).toBe('2026-09-23T12:30:00.000Z');
    vi.useRealTimers();
  });
});
