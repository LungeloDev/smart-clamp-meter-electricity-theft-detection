import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import {
  SimulationService,
} from '../../core/services/simulation.service';

import {
  MetricCard,
} from '../../shared/metric-card/metric-card';

import {
  ReadingsChart,
} from '../../shared/readings-chart/readings-chart';

@Component({
  selector: 'app-meter-details',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
    MetricCard,
    ReadingsChart,
  ],
  templateUrl: './meter-details.html',
  styleUrls: [
    '../../shared/page.css',
    './meter-details.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeterDetails {
  readonly simulation = inject(SimulationService);
  private readonly route = inject(ActivatedRoute);

  readonly meterNumber = toSignal(
    this.route.paramMap.pipe(
      map((params) => params.get('meterNumber') ?? ''),
    ),
    {
      initialValue:
        this.route.snapshot.paramMap.get('meterNumber') ?? '',
    },
  );

  readonly meter = computed(
    () => this.simulation.getMeter(this.meterNumber()),
  );

  readonly recentReadings = computed(
    () =>
      this.simulation
        .getMeterHistory(this.meterNumber())
        .slice(-20)
        .reverse(),
  );

  readonly meterAlerts = computed(
    () =>
      this.simulation.alerts().filter(
        (alert) => alert.meterNumber === this.meterNumber(),
      ),
  );

  readonly assessment = computed(() => {
    const meter = this.meter();

    if (!meter) {
      return null;
    }

    if (meter.status === 'offline') {
      return {
        title: 'Communication interrupted',
        message:
          'The meter has no current reported reading. Restore ' +
          'communication before assessing its reporting difference.',
        warning: true,
      };
    }

    if (meter.flagged) {
      return {
        title: 'Reporting difference detected',
        message:
          'The meter reports less than its simulated actual ' +
          'consumption. This scenario deliberately introduces ' +
          'under-reporting for testing.',
        warning: true,
      };
    }

    return {
      title: 'Meter reporting normally',
      message:
        'The reported reading matches this household’s ' +
        'simulated actual consumption.',
      warning: false,
    };
  });

  readonly neighbours = computed(() => {
    const meters = this.simulation.readings();
    const index = meters.findIndex(
      (meter) => meter.meterNumber === this.meterNumber(),
    );

    return {
      previous: index > 0 ? meters[index - 1].meterNumber : null,
      next:
        index >= 0 && index < meters.length - 1
          ? meters[index + 1].meterNumber
          : null,
    };
  });

  formatTime(value: number): string {
    const total = Math.floor(value);

    return [
      Math.floor(total / 3600),
      Math.floor((total % 3600) / 60),
      total % 60,
    ]
      .map((part) => part.toString().padStart(2, '0'))
      .join(':');
  }
}