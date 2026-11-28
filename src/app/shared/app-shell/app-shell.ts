import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';

import {
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';

import {
  SimulationService,
} from '../../core/services/simulation.service';

import {
  SimulationControls,
} from '../simulation-controls/simulation-controls';

interface NavigationItem {
  readonly label: string;
  readonly route: string;
  readonly icon: string;
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    SimulationControls,
  ],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'closeMenu()',
  },
})
export class AppShell {
  readonly simulation = inject(SimulationService);
  readonly mobileMenuOpen = signal(false);

  readonly navigation: readonly NavigationItem[] = [
    {
      label: 'Dashboard',
      route: '/dashboard',
      icon:
        'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
    },
    {
      label: 'Network simulation',
      route: '/network',
      icon:
        'M9 3h6v6H9ZM2 16h6v6H2ZM16 16h6v6h-6ZM12 9v4M5 16v-3h14v3',
    },
    {
      label: 'Meters',
      route: '/meters',
      icon:
        'M5 3h14v18H5ZM8 6h8v6H8ZM9 16h6',
    },
    {
      label: 'Alerts',
      route: '/alerts',
      icon:
        'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
    },
    {
      label: 'AI analysis',
      route: '/analysis',
      icon:
        'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
    },
  ];

  toggleMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.mobileMenuOpen.set(false);
  }
}