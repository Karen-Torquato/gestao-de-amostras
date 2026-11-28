import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/dashboard/dashboard.component').then((module) => module.DashboardComponent) },
  { path: 'novo-paciente', loadComponent: () => import('./pages/novo-paciente/novo-paciente.component').then((module) => module.NovoPacienteComponent) },
  { path: 'pacientes/novo', redirectTo: 'novo-paciente' },
  { path: 'estoque', redirectTo: 'produtos', pathMatch: 'full' },
  { path: 'produtos', loadComponent: () => import('./pages/produtos/produtos.component').then((module) => module.ProdutosComponent) },
  { path: 'medicos', loadComponent: () => import('./pages/medicos/medicos.component').then((module) => module.MedicosComponent) },
  { path: '**', redirectTo: '' }
];
