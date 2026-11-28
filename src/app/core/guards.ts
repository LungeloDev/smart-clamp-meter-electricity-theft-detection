import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
export const authGuard:CanActivateFn=async(_route,state)=>{
 const auth=inject(AuthService),router=inject(Router);await auth.ready;
 return auth.member()?true:router.createUrlTree(['/login'],{queryParams:{returnUrl:state.url}});
};
export const adminGuard:CanActivateFn=async()=>{
 const auth=inject(AuthService),router=inject(Router);await auth.ready;
 return auth.isAdmin()?true:router.createUrlTree(['/dashboard']);
};
