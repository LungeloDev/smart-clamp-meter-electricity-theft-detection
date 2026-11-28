import { Routes } from '@angular/router';

export const routes: Routes = [
    {
        path: '',
        pathMatch: 'full',
        title: 'GridWatch | Energy Intelligence',
        loadComponent: () =>
            import('./landing/landing').then((m) => m.Landing),
    },
    {
        path: '',
        loadComponent: () =>
            import('./shared/app-shell/app-shell').then((m) => m.AppShell),
        children: [
            {
                path: 'dashboard',
                title: 'Dashboard | GridWatch',
                loadComponent: () =>
                    import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
            },
            {
                path: 'network',
                title: 'Network Simulation | GridWatch',
                loadComponent: () =>
                    import('./pages/network-simulation/network-simulation').then(
                        (m) => m.NetworkSimulation,
                    ),
            },
            {
                path: 'meters/:meterNumber',
                title: 'Meter Details | GridWatch',
                loadComponent: () =>
                    import('./pages/meter-details/meter-details').then(
                        (m) => m.MeterDetails,
                    ),
            },
            {
                path: 'meters',
                title: 'Meters | GridWatch',
                loadComponent: () =>
                    import('./pages/meters/meters').then((m) => m.Meters),
            },
            {
                path: 'alerts',
                title: 'Alerts | GridWatch',
                loadComponent: () =>
                    import('./pages/alerts/alerts').then((m) => m.Alerts),
            },
            {
                path: 'analysis',
                title: 'AI Analysis | GridWatch',
                loadComponent: () =>
                    import('./pages/ai-analysis/ai-analysis').then(
                        (m) => m.AiAnalysis,
                    ),
            },
        ],
    },
    {
        path: '**',
        redirectTo: '',
    },
];