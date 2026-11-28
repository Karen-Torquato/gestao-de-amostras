import { Injectable } from '@angular/core';
import { signal } from '@angular/core';

interface ConfirmState {
  message: string;
  resolve: (value: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ModalService {
  readonly confirmState = signal<ConfirmState | null>(null);

  confirm(message: string): Promise<boolean> {
    const active = this.confirmState();
    if (active) {
      active.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      this.confirmState.set({ message, resolve });
    });
  }

  accept() {
    const state = this.confirmState();
    if (!state) {
      return;
    }

    state.resolve(true);
    this.confirmState.set(null);
  }

  cancel() {
    const state = this.confirmState();
    if (!state) {
      return;
    }

    state.resolve(false);
    this.confirmState.set(null);
  }
}
