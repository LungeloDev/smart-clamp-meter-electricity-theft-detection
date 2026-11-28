import {
  ChangeDetectionStrategy,
  Component,
  inject,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  SimulationService,
} from '../../core/services/simulation.service';

import {
  NetworkDiagram,
} from '../../shared/network-diagram/network-diagram';

import {
  MetricCard,
} from '../../shared/metric-card/metric-card';

@Component({
  selector: 'app-network-simulation',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
    NetworkDiagram,
    MetricCard,
  ],
  templateUrl: './network-simulation.html',
  styleUrls: [
    '../../shared/page.css',
    './network-simulation.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkSimulation {
  readonly simulation = inject(SimulationService);
}