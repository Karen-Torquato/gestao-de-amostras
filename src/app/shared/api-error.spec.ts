import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { extractApiErrorMessage } from './api-error';

describe('extractApiErrorMessage', () => {
  it('returns a non-empty string response body', () => {
    expect(extractApiErrorMessage(new HttpErrorResponse({ status: 400, error: 'Entrada inválida' }), 'fallback'))
      .toBe('Entrada inválida');
  });

  it('prefers message then error fields from API payloads', () => {
    expect(extractApiErrorMessage(new HttpErrorResponse({ status: 409, error: { message: 'Conflito' } }), 'fallback'))
      .toBe('Conflito');
    expect(extractApiErrorMessage(new HttpErrorResponse({ status: 429, error: { error: 'Limite' } }), 'fallback'))
      .toBe('Limite');
  });

  it('uses Error message or fallback without exposing arbitrary HTTP payloads', () => {
    expect(extractApiErrorMessage(new Error('Falha local'), 'fallback')).toBe('Falha local');
    expect(extractApiErrorMessage(new HttpErrorResponse({ status: 500, error: { trace: 'private' } }), 'Indisponível'))
      .toBe('Indisponível');
    expect(extractApiErrorMessage(null, 'fallback')).toBe('fallback');
    expect(extractApiErrorMessage(new HttpErrorResponse({ status: 0 }), 'Indisponível')).toBe('Indisponível');
    expect(extractApiErrorMessage(new HttpErrorResponse({ status: 500, error: 'stack trace' }), 'Indisponível')).toBe('Indisponível');
  });
});
