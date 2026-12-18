import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { doc, onSnapshot } from 'firebase/firestore';

import { firestore } from '../../core/firebase';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { MetricCard } from '../../shared/metric-card/metric-card';

interface HistoryPoint {
  at: number;
  powerKw: number | null;
}

@Component({
  selector: 'app-meter-details',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    MetricCard,
  ],
  templateUrl: './meter-details.html',
  styleUrls: [
    '../../shared/page.css',
    './meter-details.css',
  ],
  styles: [`
    .meter-alert {
      padding: 18px 0;
      border-top: 1px solid #e0e9e4;
    }

    .meter-alert:first-child {
      border-top: 0;
    }

    .meter-alert h3 {
      margin: 10px 0;
      font-size: 17px;
    }

    .meter-alert p {
      line-height: 1.7;
    }

    .meter-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      margin-top: 14px;
    }

    .meter-meta {
      color: #65776d;
      font-size: 13px;
      line-height: 1.7;
    }

    .meter-feedback {
      margin: 16px 0;
      padding: 16px;
      border: 1px solid #efc7bd;
      border-radius: 12px;
      background: #fff4f0;
      color: #963b29;
      overflow-wrap: anywhere;
    }

    button:disabled {
      opacity: .55;
      cursor: wait;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeterDetails {
  readonly data = inject(DataService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly now = signal(Date.now());
  readonly history = signal<HistoryPoint[]>([]);
  readonly historySource = signal('unavailable');
  readonly historyLoading = signal(true);
  readonly historyError = signal('');
  readonly actionError = signal('');
  readonly pendingId = signal<string | null>(null);

  readonly meterNumber = toSignal(
    this.route.paramMap.pipe(
      map(params =>
        params.get('meterNumber') ??
        params.get('id') ??
        '',
      ),
    ),
    {
      initialValue:
        this.route.snapshot.paramMap.get('meterNumber') ??
        this.route.snapshot.paramMap.get('id') ??
        '',
    },
  );

  readonly meter = computed(() =>
    this.data.meters().find(
      meter => meter.id === this.meterNumber(),
    ) ?? null,
  );

  readonly staleMinutes = computed(() => {
    const value = Number(this.data.settings()?.staleMinutes);

    return Number.isFinite(value) && value > 0 ? value : 90;
  });

  readonly readingStatus = computed(() => {
    const meter = this.meter();

    if (!meter || !this.isNumber(meter.powerKw)) {
      return 'unavailable';
    }

    const age = this.now() - meter.lastSeenAt;
    const datasetEnd = Number(this.data.dataset()?.end);

    if (
      !this.isNumber(meter.lastSeenAt) ||
      meter.lastSeenAt <= 0 ||
      age < 0 ||
      age > this.staleMinutes() * 60000 ||
      (
        Number.isFinite(datasetEnd) &&
        datasetEnd > 0 &&
        meter.at !== datasetEnd
      )
    ) {
      return 'stale';
    }

    return 'reporting';
  });

  readonly recentReadings = computed(() =>
    this.history().slice(-20).reverse(),
  );

  readonly historySummary = computed(() => {
    const points = this.history();
    const values = points
      .map(point => point.powerKw)
      .filter((value): value is number => this.isNumber(value));

    return {
      meanKw: values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : null,
      peakKw: values.length ? Math.max(...values) : null,
      received: values.length,
      total: points.length,
      start: points[0]?.at ?? null,
      end: points.at(-1)?.at ?? null,
    };
  });

  readonly meterAlerts = computed(() =>
    this.data.incidents()
      .filter(incident =>
        incident.meterId === this.meterNumber() &&
        !['resolved', 'dismissed'].includes(incident.status),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt),
  );

  readonly assessment = computed(() => {
    if (!this.meter()) return null;

    if (this.readingStatus() === 'unavailable') {
      return {
        title: 'Reading unavailable',
        message:
          'No consumption value is available for the current saved interval. ' +
          'This is not treated as zero consumption or proof of theft.',
        warning: true,
      };
    }

    if (this.readingStatus() === 'stale') {
      return {
        title: 'Reading requires refresh or alignment',
        message:
          'The saved value is stale or does not match the current dataset window. ' +
          'Review monitoring and connectivity before assessing consumption.',
        warning: true,
      };
    }

    if (this.meterAlerts().length) {
      return {
        title: 'Current reading available; investigation pending',
        message:
          'This meter has active incidents accessible to your account. ' +
          'Review their evidence and investigation history.',
        warning: true,
      };
    }

    return {
      title: 'Current reading available',
      message:
        'A recent reported value is available. This alone does not establish ' +
        'measurement accuracy or rule out a reporting discrepancy.',
      warning: false,
    };
  });

  readonly neighbours = computed(() => {
    const meters = [...this.data.meters()].sort(
      (a, b) => a.id.localeCompare(b.id),
    );

    const index = meters.findIndex(
      meter => meter.id === this.meterNumber(),
    );

    return {
      previous: index > 0 ? meters[index - 1].id : null,
      next:
        index >= 0 && index < meters.length - 1
          ? meters[index + 1].id
          : null,
    };
  });

  constructor() {
    const timer = setInterval(() => {
      this.now.set(Date.now());
    }, 30000);

    this.destroyRef.onDestroy(() => clearInterval(timer));

    effect(onCleanup => {
      const id = this.meterNumber();
      const uid = this.auth.member()?.uid;

      this.history.set([]);
      this.historySource.set('unavailable');
      this.historyError.set('');
      this.historyLoading.set(true);
      this.actionError.set('');

      if (!uid || !id || id.includes('/')) {
        this.historyLoading.set(false);
        return;
      }

      const stop = onSnapshot(
        doc(firestore, 'history', id),
        snapshot => {
          const value = snapshot.data();

          const points: HistoryPoint[] =
            Array.isArray(value?.['points'])
              ? value['points']
                .filter((point: HistoryPoint) =>
                  this.isNumber(point?.at),
                )
                .map((point: HistoryPoint) => ({
                  at: point.at,
                  powerKw: this.isNumber(point.powerKw)
                    ? point.powerKw
                    : null,
                }))
                .sort(
                  (a: HistoryPoint, b: HistoryPoint) => a.at - b.at,
                )
              : [];

          this.history.set(points);
          this.historySource.set(value?.['source'] ?? 'unavailable');
          this.historyError.set('');
          this.historyLoading.set(false);
        },
        error => {
          this.history.set([]);
          this.historyError.set(error.message);
          this.historyLoading.set(false);

          console.error('[GridWatch] Meter history failed', {
            meterId: id,
            code: error.code,
            message: error.message,
          });
        },
      );

      onCleanup(stop);
    });
  }

  async acknowledge(id: string): Promise<void> {
    if (this.pendingId()) return;

    this.pendingId.set(id);
    this.actionError.set('');

    try {
      await this.data.call('incident', {
        id,
        operation: 'acknowledge',
      });
    } catch (error: unknown) {
      const failure = error as { code?: string; message?: string };

      this.actionError.set(
        failure.message ?? 'The incident could not be acknowledged.',
      );

      console.error('[GridWatch] Meter acknowledgement failed', {
        incidentId: id,
        code: failure.code ?? null,
        message: failure.message ?? 'Unknown failure',
      });
    } finally {
      this.pendingId.set(null);
    }
  }

  sourceLabel(source: string): string {
    if (source === 'sample') return 'Generated sample data';
    if (source === 'measured') return 'Measured data';
    if (source === 'manual_report') return 'Manual report';

    return source || 'Unavailable';
  }

  private isNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
  }
}