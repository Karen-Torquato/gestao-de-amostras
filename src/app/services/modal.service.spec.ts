import { describe, expect, it } from 'vitest';
import { ModalService } from './modal.service';

describe('ModalService', () => {
  it('resolves accepted confirmation and clears state', async () => {
    const service = new ModalService();
    const confirmation = service.confirm('Prosseguir?');
    expect(service.confirmState()?.message).toBe('Prosseguir?');
    service.accept();
    await expect(confirmation).resolves.toBe(true);
    expect(service.confirmState()).toBeNull();
  });

  it('resolves cancellation and cancels previous active confirmation when replaced', async () => {
    const service = new ModalService();
    const first = service.confirm('Primeira');
    const second = service.confirm('Segunda');
    await expect(first).resolves.toBe(false);
    service.cancel();
    await expect(second).resolves.toBe(false);
    expect(service.confirmState()).toBeNull();
  });

  it('does nothing when accept or cancel is called without an active dialog', () => {
    const service = new ModalService();
    expect(() => service.accept()).not.toThrow();
    expect(() => service.cancel()).not.toThrow();
  });
});
