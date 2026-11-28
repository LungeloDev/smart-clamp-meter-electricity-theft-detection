import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  SimulationService,
} from '../../core/services/simulation.service';

import {
  MetricCard,
} from '../../shared/metric-card/metric-card';

import {
  NetworkDiagram,
} from '../../shared/network-diagram/network-diagram';

import {
  ReadingsChart,
} from '../../shared/readings-chart/readings-chart';

import {
  AlertList,
} from '../../shared/alert-list/alert-list';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
    MetricCard,
    NetworkDiagram,
    ReadingsChart,
    AlertList,
  ],
  templateUrl: './dashboard.html',
  styleUrls: [
    '../../shared/page.css',
    './dashboard.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  readonly simulation = inject(SimulationService);

  readonly health = computed(() => {
    const totals = this.simulation.totals();

    if (!totals.telemetryComplete) {
      return {
        status: 'incomplete',
        label: 'Telemetry incomplete',
      };
    }

    if ((totals.unexplainedLossKw ?? 0) > 0.1) {
      return {
        status: 'warning',
        label: 'Anomaly detected',
      };
    }

    return {
      status: 'healthy',
      label: 'Network balanced',
    };
  });
}