import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { isAddress } from 'viem';

export function parseList(value: string | null | undefined): string[] {
  return (value ?? '')
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function unique(items: string[]): string[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function duplicates(items: string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();

  for (const item of items) {
    const key = item.toLowerCase();
    if (seen.has(key)) repeated.add(item);
    seen.add(key);
  }

  return [...repeated];
}

export function addressValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = String(control.value ?? '').trim();
    if (value.length === 0) return null;
    return isAddress(value) ? null : { invalidAddress: true };
  };
}

export function listValidator(min: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const items = parseList(control.value);

    if (items.length < min) return { tooFew: { required: min, actual: items.length } };

    const repeated = duplicates(items);
    if (repeated.length > 0) return { duplicates: repeated };

    return null;
  };
}

export function addressListValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const items = parseList(control.value);
    if (items.length === 0) return null;

    const invalid = items.filter((item) => !isAddress(item));
    if (invalid.length > 0) return { invalidAddresses: invalid };

    const repeated = duplicates(items);
    if (repeated.length > 0) return { duplicates: repeated };

    return null;
  };
}
