export function onlyDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D+/g, '');
}

export function capitalizeWords(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export function capitalizeFirst(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

export function formatIdentificationCode(value: string | null | undefined): string {
  const digits = onlyDigits(value);
  if (digits.length === 0) return '';
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 1)} ${digits.slice(1)}`;
  if (digits.length <= 10) return `${digits.slice(0, 1)} ${digits.slice(1, 4)} ${digits.slice(4)}`;
  if (digits.length <= 12) return `${digits.slice(0, 1)} ${digits.slice(1, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
  return `${digits.slice(0, 1)} ${digits.slice(1, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 10)} - ${digits.slice(10, 14)}`;
}

export function getIdentificationCodeDigits(value: string | null | undefined): string {
  return onlyDigits(value);
}

export function formatPhone(value: string | null | undefined): string {
  const digits = onlyDigits(value);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

export function normalizeRastreio(value: string | null | undefined): string {
  const input = (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (input.length === 0) return '';
  
  let result = '';
  for (let i = 0; i < Math.min(input.length, 13); i++) {
    if (i < 2 || i >= 11) {
      // Posições 0-1 e 11-12 devem ser letras
      if (/[A-Z]/.test(input[i])) {
        result += input[i];
      }
    } else {
      // Posições 2-10 devem ser números
      if (/[0-9]/.test(input[i])) {
        result += input[i];
      }
    }
  }
  
  return result.slice(0, 13);
}

export function formatStageDate(value?: string): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return date.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short'
  });
}

export function isoNow(): string {
  return new Date().toISOString();
}

export function isDateAfterToday(dateStr?: string): boolean {
  if (!dateStr) return false;
  const date = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date > today;
}

export function isDateBeforeToday(dateStr?: string): boolean {
  if (!dateStr) return false;
  const date = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date < today;
}
