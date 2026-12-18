import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { DataService } from '../../core/data.service';
import { MetricCard } from '../../shared/metric-card/metric-card';

@Component({
  selector: 'app-alerts',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MetricCard,
  ],
  templateUrl: './alerts.html',
  styleUrls: [
    '../../shared/page.css',
    './alerts.css',
  ],
  styles: [`
    .alert-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 20px;
    }

    .alert-filters {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .alert-filters button.selected {
      background: #047857;
      border-color: #047857;
      color: white;
    }

    .saved-alert {
      padding: 22px 0;
      border-top: 1px solid #e3eae7;
    }

    .saved-alert:first-child {
      border-top: 0;
    }

    .saved-alert-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .saved-alert h3 {
      margin: 10px 0;
      font-size: 18px;
    }

    .alert-tags,
    .alert-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .alert-tag {
      display: inline-flex;
      padding: 5px 9px;
      border-radius: 7px;
      background: #f0f4f2;
      color: #496154;
      font-size: 12px;
    }

    .alert-tag.critical {
      background: #fff0ed;
      color: #a13326;
    }

    .alert-tag.warning {
      background: #fff8e6;
      color: #8c6110;
    }

    .alert-description {
      margin: 10px 0;
      line-height: 1.7;
    }

    .alert-meta {
      color: #65776d;
      font-size: 13px;
      line-height: 1.8;
      overflow-wrap: anywhere;
    }

    .alert-actions {
      margin-top: 16px;
    }

    .alert-feedback {
      padding: 14px 16px;
      margin: 16px 0;
      border-radius: 10px;
      border: 1px solid #efc7bd;
      background: #fff4f0;
      color: #963b29;
      overflow-wrap: anywhere;
    }

    .alert-feedback.success {
      border-color: #bce2cc;
      background: #effaf3;
      color: #116044;
    }

    .alert-empty {
      padding: 32px 0;
      color: #65776d;
      line-height: 1.7;
    }

    button:disabled {
      opacity: .55;
      cursor: wait;
    }

    @media (max-width: 600px) {
      .saved-alert-header {
        flex-direction: column;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Alerts {
  readonly data = inject(DataService);

  readonly filter = signal<'all' | 'active'>('active');
  readonly pendingId = signal<string | null>(null);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');

  private readonly closedStatuses = new Set([
    'resolved',
    'dismissed',
  ]);

  readonly activeAlerts = computed(() =>
    this.data.incidents().filter(
      incident => !this.closedStatuses.has(incident.status),
    ),
  );

  readonly visibleAlerts = computed(() => {
    const incidents =
      this.filter() === 'active'
        ? this.activeAlerts()
        : this.data.incidents();

    return [...incidents].sort((a, b) => {
      const severityDifference =
        this.severityRank(a.severity) -
        this.severityRank(b.severity);

      return severityDifference ||
        (b.updatedAt ?? b.createdAt) -
        (a.updatedAt ?? a.createdAt);
    });
  });

  readonly criticalCount = computed(() =>
    this.activeAlerts().filter(
      incident => incident.severity === 'critical',
    ).length,
  );

  readonly warningCount = computed(() =>
    this.activeAlerts().filter(
      incident => incident.severity === 'warning',
    ).length,
  );

  readonly acknowledgedCount = computed(() =>
    this.data.incidents().filter(
      incident => incident.acknowledged,
    ).length,
  );

  setFilter(value: 'all' | 'active'): void {
    this.filter.set(value);
  }

  async acknowledge(id: string): Promise<void> {
    if (this.pendingId()) return;

    const incident = this.data.incidents().find(
      item => item.id === id,
    );

    if (!incident || incident.acknowledged) return;

    this.pendingId.set(id);
    this.actionError.set('');
    this.actionSuccess.set('');

    try {
      // Permissions and audit history are enforced by the backend.
      await this.data.call('incident', {
        id,
        operation: 'acknowledge',
      });

      this.actionSuccess.set(
        'Alert acknowledged. The investigation remains open until its status is updated.',
      );
    } catch (error: unknown) {
      const failure = error as {
        code?: string;
        message?: string;
      };

      console.error('[GridWatch] Alert acknowledgement failed', {
        incidentId: id,
        code: failure.code ?? null,
        message: failure.message ?? 'Unknown failure',
      });

      this.actionError.set(
        failure.message ??
        'The alert could not be acknowledged. Please retry.',
      );
    } finally {
      this.pendingId.set(null);
    }
  }

  statusLabel(status: string): string {
    const labels: Record<string, string> = {
      open: 'Open',
      assigned: 'Assigned',
      investigating: 'Under investigation',
      review: 'Awaiting review',
      confirmed: 'Confirmed following human review',
      resolved: 'Resolved',
      dismissed: 'Dismissed',
    };

    return labels[status] ?? status;
  }

  typeLabel(type: string): string {
    const labels: Record<string, string> = {
      consumption_spike: 'Consumption spike',
      communication_failure: 'Communication failure',
      reporting_discrepancy: 'Reporting discrepancy',
      data_quality: 'Data quality',
      reported_suspicion: 'Reported suspicion',
    };

    return labels[type] ?? type.replaceAll('_', ' ');
  }

  sourceLabel(source: string): string {
    const labels: Record<string, string> = {
      sample: 'Generated sample data',
      measured: 'Measured data',
      manual_report: 'Manual report',
    };

    return labels[source] ?? source ?? 'Unavailable';
  }

  private severityRank(severity: string): number {
    const ranks: Record<string, number> = {
      critical: 0,
      warning: 1,
      info: 2,
      informational: 2,
    };

    return ranks[severity] ?? 3;
  }
}