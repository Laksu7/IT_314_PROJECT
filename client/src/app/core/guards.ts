import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Session } from './session.service';
import { Role } from './models';

export const authGuard: CanActivateFn = (_route, state) => {
  const session = inject(Session);
  if (session.user()) return true;
  const router = inject(Router);
  return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

export const guestGuard: CanActivateFn = () => {
  const session = inject(Session);
  return session.user() ? inject(Router).createUrlTree(['/dashboard']) : true;
};

export const roleGuard = (...roles: Role[]): CanActivateFn => () => {
  const session = inject(Session);
  const user = session.user();
  if (user && roles.includes(user.role)) return true;
  return inject(Router).createUrlTree(['/dashboard']);
};
