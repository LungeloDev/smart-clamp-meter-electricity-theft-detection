import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  MeterStatus,
  SimulationService,
} from '../../core/services/simulation.service';

import {
  MetricCard,
} from '../../shared/metric-card/metric-card';

type MeterFilter = 'all' | MeterStatus;

@Component({
  selector: 'app-meters',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
    MetricCard,
  ],
  templateUrl: './meters.html',
  styleUrls: [
    '../../shared/page.css',
    './meters.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Meters {
  readonly simulation = inject(SimulationService);

  readonly search = signal('');
  readonly statusFilter = signal<MeterFilter>('all');

  readonly filteredMeters = computed(() => {
    const query = this.search().trim().toLowerCase();
    const status = this.statusFilter();

    return this.simulation.readings().filter((meter) => {
      const matchesQuery =
        query.length === 0 ||
        meter.meterNumber.toLowerCase().includes(query) ||
        meter.location.toLowerCase().includes(query);

      const matchesStatus =
        status === 'all' || meter.status === status;

      return matchesQuery && matchesStatus;
    });
  });

  readonly warningCount = computed(
    () =>
      this.simulation.readings().filter(
        (meter) => meter.status === 'warning',
      ).length,
  );

  updateSearch(event: Event): void {
    this.search.set(
      (event.target as HTMLInputElement).value,
    );
  }

  updateStatus(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;

    if (
      value === 'all' ||
      value === 'online' ||
      value === 'warning' ||
      value === 'offline'
    ) {
      this.statusFilter.set(value);
    }
  }

  clearFilters(): void {
    this.search.set('');
    this.statusFilter.set('all');
  }
}