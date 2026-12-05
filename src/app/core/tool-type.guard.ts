import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { getToolRouteRedirect } from './tool/tool-migration';
import { isValidToolType } from './tool/tool-registry';

export const toolTypeGuard: CanActivateFn = (route) => {
  const router = inject(Router);
  const toolType = route.paramMap.get('toolType');

  if (toolType) {
    if (isValidToolType(toolType)) {
      return true;
    }

    const redirect = getToolRouteRedirect(toolType);
    if (redirect && isValidToolType(redirect.targetToolType)) {
      return router.createUrlTree(['/tools', redirect.targetToolType], {
        queryParams: redirect.queryParams,
      });
    }
  }

  return router.parseUrl('/');
};
