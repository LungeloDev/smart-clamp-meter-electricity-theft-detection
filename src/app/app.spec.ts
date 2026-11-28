import {TestBed} from '@angular/core/testing';
import {provideRouter,Router} from '@angular/router';
import {App} from './app';
import {AuthService} from './core/auth.service';
import {authGuard,adminGuard} from './core/guards';
describe('GridWatch entry and access guards',()=>{
 let profile:any=null;
 beforeEach(async()=>{
  profile=null;
  await TestBed.configureTestingModule({imports:[App],providers:[provideRouter([]),{provide:AuthService,useValue:{ready:Promise.resolve(),member:()=>profile,isAdmin:()=>profile?.role==='admin'}}]}).compileComponents();
 });
 it('creates the routed application',()=>{expect(TestBed.createComponent(App).componentInstance).toBeTruthy();});
 it('redirects unauthenticated navigation to login',async()=>{
  const result=await TestBed.runInInjectionContext(()=>authGuard({} as any,{url:'/reports'} as any));
  expect(TestBed.inject(Router).serializeUrl(result as any)).toContain('/login?returnUrl=');
 });
 it('allows provisioned members and blocks technician administration',async()=>{
  profile={role:'technician'};
  expect(await TestBed.runInInjectionContext(()=>authGuard({} as any,{url:'/meters'} as any))).toBe(true);
  const result=await TestBed.runInInjectionContext(()=>adminGuard({} as any,{} as any));
  expect(TestBed.inject(Router).serializeUrl(result as any)).toBe('/dashboard');
 });
 it('allows administrator navigation',async()=>{
  profile={role:'admin'};expect(await TestBed.runInInjectionContext(()=>adminGuard({} as any,{} as any))).toBe(true);
 });
});
