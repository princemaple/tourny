import {inject} from '@angular/core';
import {CanActivateFn, Router, Routes} from '@angular/router';

import {Session} from './session';

const signedIn: CanActivateFn = async (_route, {url}) => {
  const router = inject(Router);
  const session = inject(Session);
  await session.ready;
  return !!session.user() || router.createUrlTree(['/login'], {queryParams: {next: url}});
};

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [signedIn],
    title: 'Your tournaments',
    loadComponent: () => import('./pages/dashboard').then(m => m.Dashboard),
  },
  {
    path: 'guide',
    title: 'Guide',
    loadComponent: () => import('./pages/guide').then(m => m.Guide),
  },
  {
    path: 'login',
    title: 'Sign in',
    loadComponent: () => import('./pages/login').then(m => m.Login),
  },
  {
    path: 'login/verify',
    title: 'Signing in',
    loadComponent: () => import('./pages/verify').then(m => m.Verify),
  },
  {
    path: 'tournaments/new',
    canActivate: [signedIn],
    title: 'New tournament',
    loadComponent: () => import('./pages/tournament-form').then(m => m.TournamentForm),
  },
  {
    path: 'tournaments/:id/edit',
    canActivate: [signedIn],
    title: 'Edit tournament',
    loadComponent: () => import('./pages/tournament-form').then(m => m.TournamentForm),
  },
  // Shared tournaments open without signing in.
  {
    path: 'tournaments/:id',
    loadComponent: () => import('./pages/tournament').then(m => m.TournamentPage),
  },
  // Links from the previous version.
  {path: 'tournaments/:id/setup', redirectTo: 'tournaments/:id'},
  {path: 'dashboard', redirectTo: ''},
  {
    path: '**',
    title: 'Page not found',
    loadComponent: () => import('./pages/not-found').then(m => m.NotFound),
  },
];
