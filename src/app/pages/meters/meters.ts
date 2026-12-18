import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  DatePipe,
  DecimalPipe,
  isPlatformBrowser,
} from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';

import { DataService, Meter } from '../../core/data.service';
import { MetricCard } from '../../shared/metric-card/metric-card';

type ReadingStatus = 'reporting' | 'stale' | 'unavailable';
type MeterFilter = 'all' | ReadingStatus | 'warning';

@Component({
  selector: 'app-meters',
  standalone: true,
  imports: [DatePipe, DecimalPipe, RouterLink, MetricCard],
  templateUrl: './meters.html',
  styleUrls: [
    '../../shared/page.css',
    './meters.css',
  ],
  styles: [`
    .meter-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: 16px;
      padding: 20px;
    }

    .meter-toolbar label {
      display: grid;
      gap: 8px;
      font-size: 13px;
      color: #52685b;
    }

    .meter-toolbar input,
    .meter-toolbar select {
      padding: 11px 12px;
      border: 1px solid #d7e3db;
      border-radius: 9px;
      background: white;
      color: #17372d;
      font: inherit;
      min-height: 44px;
    }

    .meter-toolbar input {
      min-width: 240px;
    }

    .meter-pagination {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 16px;
      padding: 20px;
      border-top: 1px solid #e2ebe5;
    }

    .meter-pagination div {
      display: flex;
      gap: 8px;
    }

    .meter-secondary {
      display: block;
      margin-top: 5px;
      color: #697e70;
      font-size: 12px;
    }

    .incident-count {
      display: inline-block;
      margin-top: 6px;
      color: #986411;
      font-size: 12px;
    }

    @media (max-width: 600px) {
      .meter-toolbar label,
      .meter-toolbar input,
      .meter-toolbar select {
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Meters {
  readonly data = inject(DataService);

  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  readonly search = signal('');
  readonly statusFilter = signal<MeterFilter>('all');
  readonly checkpointFilter = signal(
    this.route.snapshot.queryParamMap.get('checkpoint') ?? '',
  );
  readonly page = signal(0);
  readonly pageSize = 20;
  readonly now = signal(Date.now());

  readonly staleMinutes = computed(() => {
    const value = Number(this.data.settings()?.staleMinutes);
    return Number.isFinite(value) && value > 0 ? value : 90;
  });

  readonly incidentCounts = computed(() => {
    const counts = new Map<string, number>();

    for (const incident of this.data.incidents()) {
      if (
        incident.meterId &&
        !['resolved', 'dismissed'].includes(incident.status)
      ) {
        counts.set(
          incident.meterId,
          (counts.get(incident.meterId) ?? 0) + 1,
        );
      }
    }

    return counts;
  });

  readonly checkpointOptions = computed(() =>
    [...new Set(
      this.data.meters()
        .map(meter => meter.checkpointId)
        .filter(Boolean),
    )].sort(),
  );

  readonly filteredMeters = computed(() => {
    const query = this.search().trim().toLowerCase();
    const status = this.statusFilter();
    const checkpoint = this.checkpointFilter();

    return this.data.meters()
      .filter(meter => {
        const matchesSearch =
          !query ||
          [
            meter.id,
            meter.householdId,
            meter.location,
            meter.checkpointId,
            meter.transformerId,
          ].some(value =>
            (value ?? '').toLowerCase().includes(query),
          );

        const matchesStatus =
          status === 'all' ||
          (
            status === 'warning'
              ? this.incidentCounts().has(meter.id)
              : this.readingStatus(meter) === status
          );

        return matchesSearch &&
          matchesStatus &&
          (!checkpoint || meter.checkpointId === checkpoint);
      })
      .sort((a, b) =>
        a.id.localeCompare(b.id, undefined, { numeric: true }),
      );
  });

  readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.filteredMeters().length / this.pageSize)),
  );

  readonly currentPage = computed(() =>
    Math.max(0, Math.min(this.page(), this.pageCount() - 1)),
  );

  readonly pageMeters = computed(() =>
    this.filteredMeters().slice(
      this.currentPage() * this.pageSize,
      (this.currentPage() + 1) * this.pageSize,
    ),
  );

  readonly reportingCount = computed(() =>
    this.data.meters().filter(
      meter => this.readingStatus(meter) === 'reporting',
    ).length,
  );

  readonly staleCount = computed(() =>
    this.data.meters().filter(
      meter => this.readingStatus(meter) === 'stale',
    ).length,
  );

  readonly unavailableCount = computed(() =>
    this.data.meters().filter(
      meter => this.readingStatus(meter) === 'unavailable',
    ).length,
  );

  readonly warningCount = computed(() =>
    this.data.meters().filter(
      meter => this.incidentCounts().has(meter.id),
    ).length,
  );

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const timer = setInterval(
        () => this.now.set(Date.now()),
        30000,
      );

      this.destroyRef.onDestroy(() => clearInterval(timer));
    }
  }

  readingStatus(meter: Meter): ReadingStatus {
    if (
      typeof meter.powerKw !== 'number' ||
      !Number.isFinite(meter.powerKw)
    ) {
      return 'unavailable';
    }

    const end = Number(this.data.dataset()?.end);
    const at = Number(meter.at);
    const seen = Number(meter.lastSeenAt);
    const oldest = Math.min(at, seen);
    const age = this.now() - oldest;

    if (
      !Number.isFinite(oldest) ||
      oldest <= 0 ||
      age < 0 ||
      age > this.staleMinutes() * 60000 ||
      (Number.isFinite(end) && end > 0 && at !== end)
    ) {
      return 'stale';
    }

    return 'reporting';
  }

  sourceLabel(source: string): string {
    if (source === 'sample') return 'Generated sample';
    if (source === 'measured') return 'Measured';
    return source || 'Unavailable';
  }

  updateSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.page.set(0);
  }

  updateStatus(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;

    if (
      ['all', 'reporting', 'stale', 'unavailable', 'warning']
        .includes(value)
    ) {
      this.statusFilter.set(value as MeterFilter);
      this.page.set(0);
    }
  }

  updateCheckpoint(event: Event): void {
    this.checkpointFilter.set(
      (event.target as HTMLSelectElement).value,
    );
    this.page.set(0);
  }

  clearFilters(): void {
    this.search.set('');
    this.statusFilter.set('all');
    this.checkpointFilter.set('');
    this.page.set(0);
  }
}