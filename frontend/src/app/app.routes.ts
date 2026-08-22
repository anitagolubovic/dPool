import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'glasanje/:address',
    loadComponent: () => import('./pages/ballot/ballot').then((m) => m.BallotPage),
  },
  { path: '**', redirectTo: '' },
];
