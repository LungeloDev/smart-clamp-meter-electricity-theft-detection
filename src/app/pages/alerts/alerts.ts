import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  SimulationService,
} from '../../core/services/simulation.service';

import {
  MetricCard,
} from '../../shared/metric-card/metric-card';

import {
  AlertList,
} from '../../shared/alert-list/alert-list';

@Component({
  selector: 'app-alerts',
  standalone: true,
  imports: [
    RouterLink,
    MetricCard,
    AlertList,
  ],
  templateUrl: './alerts.html',
  styleUrls: [
    '../../shared/page.css',
    './alerts.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Alerts {
  readonly simulation = inject(SimulationService);

  readonly filter = signal<'all' | 'active'>('active');

  readonly criticalCount = computed(
    () =>
      this.simulation.activeAlerts().filter(
        (alert) => alert.severity === 'critical',
      ).length,
  );

  readonly warningCount = computed(
    () =>
      this.simulation.activeAlerts().filter(
        (alert) => alert.severity === 'warning',
      ).length,
  );

  readonly acknowledgedCount = computed(
    () =>
      this.simulation.alerts().filter(
        (alert) => alert.acknowledged,
      ).length,
  );
}