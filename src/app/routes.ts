import {inject} from '@angular/core';
import {CanActivateFn, Router, Routes} from '@angular/router';

import type {Key} from './i18n/en';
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
    title: 'yourTournaments' satisfies Key,
    loadComponent: () => import('./pages/dashboard').then(m => m.Dashboard),
  },
  {
    path: 'guide',
    title: 'app.guide' satisfies Key,
    loadComponent: () => import('./pages/guide').then(m => m.Guide),
  },
  {
    path: 'login',
    title: 'login.tab' satisfies Key,
    loadComponent: () => import('./pages/login').then(m => m.Login),
  },
  {
    path: 'login/verify',
    title: 'verify.tab' satisfies Key,
    loadComponent: () => import('./pages/verify').then(m => m.Verify),
  },
  {
    path: 'tournaments/new',
    canActivate: [signedIn],
    title: 'newTournament' satisfies Key,
    loadComponent: () => import('./pages/tournament-form').then(m => m.TournamentForm),
  },
  {
    path: 'tournaments/:id/edit',
    canActivate: [signedIn],
    title: 'form.edit' satisfies Key,
    loadComponent: () => import('./pages/tournament-form').then(m => m.TournamentForm),
  },
  {
    path: 'tournaments/:id/matches/:matchId/score',
    canActivate: [signedIn],
    title: 'score.title' satisfies Key,
    loadComponent: () => import('./pages/scoring').then(m => m.Scoring),
  },
  {
    path: 'tournaments/:id/screen',
    title: 'screen.open' satisfies Key,
    loadComponent: () => import('./pages/screen').then(m => m.Screen),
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
    title: 'missing.title' satisfies Key,
    loadComponent: () => import('./pages/not-found').then(m => m.NotFound),
  },
];
