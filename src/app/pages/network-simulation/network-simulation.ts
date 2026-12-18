import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { DataService, Meter } from '../../core/data.service';
import { AuthService } from '../../core/auth.service';
import { MetricCard } from '../../shared/metric-card/metric-card';

type ReadingState = 'reporting' | 'stale' | 'unavailable';

interface Branch {
  key: string;
  id: string;
  transformerId: string;
  label: string;
  meters: Meter[];
}

interface Transformer {
  id: string;
  label: string;
  branches: Branch[];
}

interface SavedBalance {
  supplyKw: number | null;
  reportedKw: number | null;
  lossKw: number | null;
  lossPercent: number | null;
}

@Component({
  selector: 'app-network-simulation',
  standalone: true,
  imports: [DecimalPipe, FormsModule, RouterLink, MetricCard],
  templateUrl: './network-simulation.html',
  styleUrls: [
    '../../shared/page.css',
    './network-simulation.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkSimulation {
  readonly data = inject(DataService);
  readonly auth = inject(AuthService);

  readonly search = signal('');
  readonly transformerFilter = signal('');
  readonly checkpointFilter = signal('');
  readonly stateFilter = signal('');
  readonly selectedId = signal('');
  readonly page = signal(0);

  readonly pageSize = 20;
  private readonly now = signal(Date.now());

  readonly staleMinutes = computed(() => {
    const value = Number(this.data.settings()?.staleMinutes);
    return Number.isFinite(value) && value > 0 ? value : 90;
  });

  readonly meters = computed(() =>
    [...this.data.meters()].sort((a, b) =>
      a.id.localeCompare(b.id, undefined, { numeric: true }),
    ),
  );

  readonly activeIncidents = computed(() =>
    this.data.incidents().filter(
      incident => !['resolved', 'dismissed'].includes(incident.status),
    ),
  );

  readonly meterIncidentCounts = computed(() => {
    const counts = new Map<string, number>();

    for (const incident of this.activeIncidents()) {
      if (incident.meterId) {
        counts.set(
          incident.meterId,
          (counts.get(incident.meterId) ?? 0) + 1,
        );
      }
    }

    return counts;
  });

  readonly groups = computed<Transformer[]>(() => {
    const transformers = new Map<string, Transformer>();

    for (const meter of this.meters()) {
      const transformerId =
        meter.transformerId?.trim() || '__unassigned_transformer__';
      const checkpointId =
        meter.checkpointId?.trim() || '__unassigned_checkpoint__';

      let transformer = transformers.get(transformerId);

      if (!transformer) {
        transformer = {
          id: transformerId,
          label: transformerId === '__unassigned_transformer__'
            ? 'Unassigned transformer'
            : transformerId,
          branches: [],
        };

        transformers.set(transformerId, transformer);
      }

      let branch = transformer.branches.find(
        item => item.id === checkpointId,
      );

      if (!branch) {
        branch = {
          key: JSON.stringify([transformerId, checkpointId]),
          id: checkpointId,
          transformerId,
          label: checkpointId === '__unassigned_checkpoint__'
            ? 'Unassigned checkpoint'
            : checkpointId,
          meters: [],
        };

        transformer.branches.push(branch);
      }

      branch.meters.push(meter);
    }

    return [...transformers.values()]
      .sort((a, b) => a.label.localeCompare(b.label))
      .map(transformer => ({
        ...transformer,
        branches: transformer.branches.sort(
          (a, b) => a.label.localeCompare(b.label),
        ),
      }));
  });

  readonly checkpointOptions = computed(() =>
    this.groups()
      .filter(transformer =>
        !this.transformerFilter() ||
        transformer.id === this.transformerFilter(),
      )
      .flatMap(transformer =>
        transformer.branches.map(branch => ({
          key: branch.key,
          label: `${transformer.label} / ${branch.label}`,
        })),
      ),
  );

  readonly visibleGroups = computed(() => {
    const query = this.search().trim().toLowerCase();

    return this.groups()
      .filter(transformer =>
        !this.transformerFilter() ||
        transformer.id === this.transformerFilter(),
      )
      .map(transformer => ({
        ...transformer,
        branches: transformer.branches
          .filter(branch =>
            !this.checkpointFilter() ||
            branch.key === this.checkpointFilter(),
          )
          .map(branch => ({
            ...branch,
            meters: branch.meters.filter(meter =>
              (
                !this.stateFilter() ||
                this.readingState(meter) === this.stateFilter()
              ) &&
              (
                !query ||
                [
                  meter.id,
                  meter.householdId,
                  meter.location,
                  transformer.label,
                  branch.label,
                ].some(value =>
                  (value ?? '').toLowerCase().includes(query),
                )
              ),
            ),
          }))
          .filter(branch => branch.meters.length > 0),
      }))
      .filter(transformer => transformer.branches.length > 0);
  });

  readonly visibleMeters = computed(() =>
    this.visibleGroups().flatMap(transformer =>
      transformer.branches.flatMap(branch => branch.meters),
    ),
  );

  readonly selectedMeter = computed(() =>
    this.visibleMeters().find(
      meter => meter.id === this.selectedId(),
    ) ?? null,
  );

  readonly selectedBranch = computed(() => {
    const meter = this.selectedMeter();
    if (!meter) return null;

    return this.groups()
      .flatMap(transformer => transformer.branches)
      .find(branch =>
        branch.meters.some(item => item.id === meter.id),
      ) ?? null;
  });

  readonly reportingCount = computed(() =>
    this.meters().filter(
      meter => this.readingState(meter) === 'reporting',
    ).length,
  );

  readonly staleCount = computed(() =>
    this.meters().filter(
      meter => this.readingState(meter) === 'stale',
    ).length,
  );

  readonly unavailableCount = computed(() =>
    this.meters().filter(
      meter => this.readingState(meter) === 'unavailable',
    ).length,
  );

  readonly checkpointCount = computed(() =>
    this.groups().reduce(
      (total, transformer) => total + transformer.branches.length,
      0,
    ),
  );

  readonly unlinkedCount = computed(() =>
    this.meters().filter(
      meter =>
        !meter.transformerId?.trim() ||
        !meter.checkpointId?.trim(),
    ).length,
  );

  readonly expectedCount = computed<number | null>(() =>
    this.number(this.data.dataset()?.householdCount),
  );

  readonly sourceSummary = computed(() =>
    [...new Set(
      this.meters().map(meter => this.sourceLabel(meter.source)),
    )].join(' · '),
  );

  readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.visibleMeters().length / this.pageSize)),
  );

  readonly currentPage = computed(() =>
    Math.max(0, Math.min(this.page(), this.pageCount() - 1)),
  );

  readonly pageMeters = computed(() =>
    this.visibleMeters().slice(
      this.currentPage() * this.pageSize,
      (this.currentPage() + 1) * this.pageSize,
    ),
  );

  readonly selectedBalance = computed<SavedBalance | null>(() => {
    const branch = this.selectedBranch();
    const run = this.data.run();
    const datasetEnd = this.number(this.data.dataset()?.end);

    if (
      !branch ||
      run?.status !== 'complete' ||
      !Array.isArray(run.networks)
    ) {
      return null;
    }

    if (datasetEnd !== null) {
      const aligned = typeof run.datasetEnd === 'number'
        ? run.datasetEnd === datasetEnd
        : typeof run.startedAt === 'number' &&
        run.startedAt >= datasetEnd;

      if (!aligned) return null;
    }

    const matchingBranches = this.groups()
      .flatMap(transformer => transformer.branches)
      .filter(item => item.id === branch.id);

    if (matchingBranches.length !== 1) return null;

    const value = run.networks.find(
      (network: { id: string }) => network.id === branch.id,
    );

    if (!value) return null;

    return {
      supplyKw: this.number(value.supplyKw),
      reportedKw: this.number(value.reportedKw),
      lossKw: this.number(value.lossKw),
      lossPercent: this.number(value.lossPercent),
    };
  });

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const timer = setInterval(
        () => this.now.set(Date.now()),
        30000,
      );

      inject(DestroyRef).onDestroy(() => clearInterval(timer));
    }

    effect(() => {
      const meters = this.visibleMeters();

      if (!meters.some(meter => meter.id === this.selectedId())) {
        this.selectedId.set(meters[0]?.id ?? '');
      }
    });
  }

  number(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value)
      ? value
      : null;
  }

  readingState(meter: Meter): ReadingState {
    if (this.number(meter.powerKw) === null) return 'unavailable';

    const at = this.number(meter.at);
    const seen = this.number(meter.lastSeenAt);
    const end = this.number(this.data.dataset()?.end);

    if (
      at === null ||
      seen === null ||
      at <= 0 ||
      seen <= 0
    ) {
      return 'stale';
    }

    const age = this.now() - Math.min(at, seen);

    return (
      age < 0 ||
      age > this.staleMinutes() * 60000 ||
      (end !== null && end > 0 && at !== end)
    )
      ? 'stale'
      : 'reporting';
  }

  stateLabel(meter: Meter): string {
    return {
      reporting: 'Reporting',
      stale: 'Stale or misaligned',
      unavailable: 'Unavailable',
    }[this.readingState(meter)];
  }

  sourceLabel(source: string): string {
    if (['sample', 'generated', 'simulation'].includes(source)) {
      return 'Generated sample data';
    }

    if (source === 'measured') return 'Measured data';
    return source ? `Source: ${source}` : 'Source unspecified';
  }

  formatTime(value: unknown): string {
    const at = this.number(value);
    if (at === null || at <= 0) return 'Unavailable';

    return new Date(at).toLocaleString('en-ZA', {
      timeZone: 'Africa/Johannesburg',
    }) + ' SAST';
  }

  nodeLabel(meter: Meter): string {
    const value = this.number(meter.powerKw);

    return [
      meter.householdId || meter.id,
      meter.id,
      this.stateLabel(meter),
      value === null
        ? 'reading unavailable'
        : `${value.toFixed(2)} kilowatts`,
      'Select household',
    ].join(', ');
  }

  branchTotal(branch: Branch): number {
    return this.groups()
      .flatMap(transformer => transformer.branches)
      .find(item => item.key === branch.key)
      ?.meters.length ?? 0;
  }

  transformerTotal(transformer: Transformer): number {
    return this.groups()
      .find(item => item.id === transformer.id)
      ?.branches.reduce(
        (total, branch) => total + branch.meters.length,
        0,
      ) ?? 0;
  }

  chooseTransformer(value: string): void {
    this.transformerFilter.set(value);
    this.checkpointFilter.set('');
    this.page.set(0);
  }

  resetFilters(): void {
    this.search.set('');
    this.transformerFilter.set('');
    this.checkpointFilter.set('');
    this.stateFilter.set('');
    this.page.set(0);
  }
}