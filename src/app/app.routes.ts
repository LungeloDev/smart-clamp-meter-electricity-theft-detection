import { Routes } from '@angular/router';
import { authGuard, adminGuard } from './core/guards';
const operations = () => import('./pages/operations/operations').then(m => m.Operations);
export const routes: Routes = [
    { path: '', pathMatch: 'full', loadComponent: () => import('./landing/landing').then(m => m.Landing), title: 'GridWatch | Municipal electricity intelligence' },
    { path: 'login', loadComponent: () => import('./pages/auth/auth').then(m => m.Auth), title: 'Sign in | GridWatch' },
    {
        path: '', canActivate: [authGuard], canActivateChild: [authGuard], loadComponent: () => import('./shared/app-shell/app-shell').then(m => m.AppShell), children: [
            { path: 'dashboard', loadComponent: operations, data: { view: 'dashboard' }, title: 'Dashboard | GridWatch' },
            {
                path: 'network',
                loadComponent: () =>
                    import('./pages/network-simulation/network-simulation')
                        .then(m => m.NetworkSimulation),
                title: 'Network topology | GridWatch',
            },
            // { path: 'network', loadComponent: operations, data: { view: 'network' }, title: 'Network | GridWatch' },
            { path: 'meters/:meterNumber', loadComponent: operations, data: { view: 'detail' }, title: 'Meter details | GridWatch' },
            { path: 'meters', loadComponent: operations, data: { view: 'meters' }, title: 'Households | GridWatch' },
            { path: 'alerts', loadComponent: operations, data: { view: 'alerts' }, title: 'Alerts | GridWatch' },
            { path: 'incidents', loadComponent: operations, data: { view: 'incidents' }, title: 'Investigations | GridWatch' },
            //   {path:'analysis',loadComponent:operations,data:{view:'analysis'},title:'AI analysis | GridWatch'},
            {
                path: 'analysis',
                loadComponent: () =>
                    import('./pages/ai-analysis/ai-analysis').then(m => m.AiAnalysis),
                data: { view: 'analysis' },
                title: 'AI analysis | GridWatch',
            },
            { path: 'reports', loadComponent: operations, data: { view: 'reports' }, title: 'Reports | GridWatch' },
            { path: 'admin', canActivate: [adminGuard], loadComponent: operations, data: { view: 'admin' }, title: 'Administration | GridWatch' }
        ]
    },
    { path: '**', redirectTo: '' }
];
