import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';

import {
  SimulationService,
} from '../../core/services/simulation.service';

interface ChartPoint {
  readonly time: number;
  readonly value: number | null;
}

interface ChartSeries {
  readonly name: string;
  readonly color: string;
  readonly points: readonly ChartPoint[];
}

@Component({
  selector: 'app-readings-chart',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './readings-chart.html',
  styleUrl: './readings-chart.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingsChart {
  readonly simulation = inject(SimulationService);

  readonly title = input('Consumption over time');

  // Leave null for network readings, or provide a meter number.
  readonly meterNumber = input<string | null>(null);

  readonly chart = computed(() => {
    const history = this.simulation.history();
    const meterNumber = this.meterNumber();

    let series: ChartSeries[];

    if (meterNumber) {
      const readings = history.map((snapshot) => ({
        time: snapshot.elapsedSeconds,
        meter: snapshot.readings.find(
          (reading) => reading.meterNumber === meterNumber,
        ),
      }));

      series = [
        {
          name: 'Simulated actual',
          color: '#059669',
          points: readings.map(({ time, meter }) => ({
            time,
            value: meter?.actualPowerKw ?? null,
          })),
        },
        {
          name: 'Reported',
          color: '#3b82f6',
          points: readings.map(({ time, meter }) => ({
            time,
            value: meter?.reportedPowerKw ?? null,
          })),
        },
        {
          name: 'Difference',
          color: '#f59e0b',
          points: readings.map(({ time, meter }) => ({
            time,
            value: meter?.differenceKw ?? null,
          })),
        },
      ];
    } else {
      series = [
        {
          name: 'Transformer supply',
          color: '#059669',
          points: history.map((snapshot) => ({
            time: snapshot.elapsedSeconds,
            value: snapshot.totals.transformerSupplyKw,
          })),
        },
        {
          name: 'Reported',
          color: '#3b82f6',
          points: history.map((snapshot) => ({
            time: snapshot.elapsedSeconds,
            value: snapshot.totals.reportedConsumptionKw,
          })),
        },
        {
          name: 'Unexplained loss',
          color: '#f59e0b',
          points: history.map((snapshot) => ({
            time: snapshot.elapsedSeconds,
            value: snapshot.totals.unexplainedLossKw,
          })),
        },
      ];
    }

    const firstTime = history[0]?.elapsedSeconds ?? 0;
    const lastTime = history[history.length - 1]?.elapsedSeconds ?? 0;
    const timeRange = Math.max(1, lastTime - firstTime);

    const maximumValue = series.reduce(
      (maximum, item) =>
        item.points.reduce(
          (current, point) => Math.max(current, point.value ?? 0),
          maximum,
        ),
      0,
    );

    const yMaximum = Math.max(
      5,
      Math.ceil((maximumValue * 1.15) / 5) * 5,
    );

    const x = (time: number): number =>
      64 + ((time - firstTime) / timeRange) * 796;

    const y = (value: number): number =>
      264 - (value / yMaximum) * 228;

    const renderedSeries = series.map((item) => {
      let path = '';
      let connected = false;

      for (const point of item.points) {
        if (point.value === null) {
          connected = false;
          continue;
        }

        path +=
          `${connected ? ' L' : ' M'} ` +
          `${x(point.time).toFixed(2)} ` +
          `${y(point.value).toFixed(2)}`;

        connected = true;
      }

      const latest = item.points[item.points.length - 1];
      const latestValue = latest?.value ?? null;

      return {
        name: item.name,
        color: item.color,
        path: path.trim(),
        latestValue,
        latestX: latest ? x(latest.time) : 64,
        latestY: latestValue === null ? null : y(latestValue),
      };
    });

    const yTicks = Array.from({ length: 5 }, (_, index) => {
      const value = (yMaximum / 4) * index;

      return {
        value,
        position: y(value),
      };
    });

    const xTicks = lastTime === firstTime
      ? [{
        position: 64,
        label: this.formatTime(firstTime),
      }]
      : Array.from({ length: 5 }, (_, index) => {
        const time = firstTime + ((lastTime - firstTime) / 4) * index;

        return {
          position: x(time),
          label: this.formatTime(time),
        };
      });

    return {
      series: renderedSeries,
      yTicks,
      xTicks,
      sampleCount: history.length,
    };
  });

  private formatTime(value: number): string {
    const seconds = Math.floor(value);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remaining = seconds % 60;

    const shortTime =
      `${minutes.toString().padStart(2, '0')}:` +
      remaining.toString().padStart(2, '0');

    return hours > 0 ? `${hours}:${shortTime}` : shortTime;
  }
}