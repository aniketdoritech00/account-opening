import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { SessionService } from './session.service';

/** Restores the applicant/invitee session from the refresh cookie after a reload or external redirect. */
export const applicantGuard: CanActivateFn = () => {
  const session = inject(SessionService);
  const router = inject(Router);
  if (session.isApplicant()) return true;
  return session.refresh('applicant').pipe(map(ok => (ok ? true : router.createUrlTree(['/session-expired']))));
};

export const staffGuard: CanActivateFn = () => {
  const session = inject(SessionService);
  const router = inject(Router);
  if (session.isStaff()) return true;
  return session.refresh('staff').pipe(map(ok => (ok ? true : router.createUrlTree(['/admin/login']))));
};

/** Route data { perm: 'X' } hides screens the admin's roles do not allow (the API enforces it regardless). */
export const permissionGuard: CanActivateFn = route => {
  const session = inject(SessionService);
  const perms: string[] = route.data['perms'] ?? [];
  return perms.length === 0 || perms.some(p => session.hasPermission(p)) || inject(Router).createUrlTree(['/admin']);
};
