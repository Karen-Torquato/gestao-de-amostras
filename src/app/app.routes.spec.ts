import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { routes } from './app.routes';

describe('application routes', () => {
  it('allows direct access to demo routes without login', () => {
    expect(routes.find((route) => route.path === 'login')).toBeUndefined();
    for (const path of ['', 'novo-paciente', 'produtos', 'medicos']) {
      const route = routes.find((route) => route.path === path);
      expect(route?.canActivate).toBeUndefined();
      expect(route?.loadComponent).toBeTypeOf('function');
    }
  });

  it('redirects legacy inventory URL and unknown URLs', () => {
    expect(routes.find((route) => route.path === 'estoque')).toMatchObject({ redirectTo: 'produtos', pathMatch: 'full' });
    expect(routes.find((route) => route.path === '**')).toMatchObject({ redirectTo: '' });
  });
});
