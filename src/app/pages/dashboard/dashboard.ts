import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { DataService } from '../../core/data.service';
import { MetricCard } from '../../shared/metric-card/metric-card';

interface CheckpointBalance {
  id: string;
  householdCount: number;
  supplyKw: number | null;
  reportedKw: number | null;
  lossKw: number | null;
  lossPercent: number | null;
  completeIntervals: number;
  expectedIntervals: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    MetricCard,
  ],
  templateUrl: './dashboard.html',
  styleUrls: [
    '../../shared/page.css',
    './dashboard.css',
  ],
  styles: [`
    .checkpoint-list {
      display: grid;
      gap: 14px;
    }

    .checkpoint-card {
      padding: 18px;
      border: 1px solid #e0e9e4;
      border-radius: 14px;
      background: #fbfdfc;
    }

    .checkpoint-heading {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 12px;
    }

    .checkpoint-heading h3 {
      margin: 0;
      font-size: 16px;
    }

    .checkpoint-meta {
      color: #65776d;
      font-size: 13px;
      line-height: 1.7;
    }

    .dashboard-alert {
      padding: 16px 0;
      border-top: 1px solid #e0e9e4;
    }

    .dashboard-alert:first-child {
      border-top: 0;
    }

    .dashboard-alert h3 {
      margin: 8px 0;
      font-size: 16px;
    }

    .dashboard-alert p {
      margin: 8px 0;
      color: #65776d;
      font-size: 13px;
      line-height: 1.7;
    }

    .dashboard-source {
      margin-bottom: 20px;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  readonly data = inject(DataService);
  private readonly destroyRef = inject(DestroyRef);

  readonly now = signal(Date.now());

  readonly staleMinutes = computed(() => {
    const configured = Number(this.data.settings()?.staleMinutes);
    return Number.isFinite(configured) && configured > 0
      ? configured
      : 90;
  });

  readonly readingEnd = computed(() => {
    const end = Number(this.data.dataset()?.end);
    return Number.isFinite(end) && end > 0 ? end : null;
  });

  readonly sourceLabel = computed(() => {
    const source = this.data.dataset()?.source ??
      this.data.run()?.source;

    if (source === 'sample') return 'Generated sample data';
    if (source === 'measured') return 'Measured data';

    return source || 'Source unavailable';
  });

  readonly checkpoints = computed<CheckpointBalance[]>(() => {
    const networks = this.data.run()?.networks;

    return Array.isArray(networks)
      ? [...networks].sort((a, b) => a.id.localeCompare(b.id))
      : [];
  });

  readonly analysisAligned = computed(() => {
    const run = this.data.run();
    const end = this.readingEnd();

    if (!run || run.status !== 'complete' || !end) return false;

    if (typeof run.datasetEnd === 'number') {
      return run.datasetEnd === end;
    }

    // Compatibility with reports created before datasetEnd was saved.
    return typeof run.startedAt === 'number' &&
      run.startedAt >= end;
  });

  readonly fresh = computed(() => {
    const end = this.readingEnd();
    const run = this.data.run();

    if (!end || !this.analysisAligned() || run?.fresh !== true) {
      return false;
    }

    const age = this.now() - end;
    return age >= 0 && age <= this.staleMinutes() * 60000;
  });

  readonly reportingCount = computed(() => {
    const end = this.readingEnd();

    return this.data.meters().filter(meter =>
      this.isNumber(meter.powerKw) &&
      typeof meter.lastSeenAt === 'number' &&
      this.now() - meter.lastSeenAt >= 0 &&
      this.now() - meter.lastSeenAt <=
      this.staleMinutes() * 60000 &&
      (end === null || meter.at === end),
    ).length;
  });

  readonly unavailableCount = computed(() =>
    this.data.meters().filter(
      meter => !this.isNumber(meter.powerKw),
    ).length,
  );

  readonly staleCount = computed(() =>
    Math.max(
      0,
      this.data.meters().length -
      this.reportingCount() -
      this.unavailableCount(),
    ),
  );

  readonly activeAlerts = computed(() =>
    this.data.incidents()
      .filter(incident =>
        !['resolved', 'dismissed'].includes(incident.status),
      )
      .sort((a, b) => {
        const rank = (severity: string) =>
          severity === 'critical' ? 0 : severity === 'warning' ? 1 : 2;

        return rank(a.severity) - rank(b.severity) ||
          b.updatedAt - a.updatedAt;
      }),
  );

  readonly unacknowledgedCount = computed(() =>
    this.activeAlerts().filter(
      incident => !incident.acknowledged,
    ).length,
  );

  readonly recentAlerts = computed(() =>
    this.activeAlerts().slice(0, 3),
  );

  readonly totals = computed(() => {
    const rows = this.checkpoints();
    const inventoryCount = this.data.meters().length;

    const representedHouseholds = rows.reduce(
      (total, row) => total + row.householdCount,
      0,
    );

    const supplyAvailable =
      this.fresh() &&
      rows.length > 0 &&
      representedHouseholds === inventoryCount &&
      inventoryCount > 0 &&
      rows.every(row => this.isNumber(row.supplyKw));

    const supplyKw = supplyAvailable
      ? rows.reduce((total, row) => total + row.supplyKw!, 0)
      : null;

    const complete =
      supplyAvailable &&
      this.data.run()?.telemetryComplete === true &&
      rows.every(row =>
        this.isNumber(row.reportedKw) &&
        this.isNumber(row.lossKw),
      );

    return {
      supplyKw,
      // Matches the current backend's 3% technical-loss assumption.
      technicalLossKw: supplyKw === null ? null : supplyKw * 0.03,
      reportedKw: complete
        ? rows.reduce((total, row) => total + row.reportedKw!, 0)
        : null,
      unexplainedKw: complete
        ? rows.reduce((total, row) => total + row.lossKw!, 0)
        : null,
      complete,
    };
  });

  readonly health = computed(() => {
    if (this.data.error()) {
      return { status: 'incomplete', label: 'Data connection requires attention' };
    }

    if (this.data.loading()) {
      return { status: 'incomplete', label: 'Loading readings' };
    }

    if (!this.analysisAligned()) {
      return { status: 'incomplete', label: 'Analysis required' };
    }

    if (!this.fresh()) {
      return { status: 'incomplete', label: 'Readings are stale' };
    }

    if (!this.totals().complete) {
      return { status: 'incomplete', label: 'Telemetry incomplete' };
    }

    const threshold =
      Number(this.data.run()?.thresholds?.minLossKw) || 1;

    if ((this.totals().unexplainedKw ?? 0) >= threshold) {
      return { status: 'warning', label: 'Discrepancy requires review' };
    }

    return { status: 'healthy', label: 'No material balance discrepancy' };
  });

  constructor() {
    const timer = setInterval(() => {
      this.now.set(Date.now());
    }, 30000);

    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  private isNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
  }
}