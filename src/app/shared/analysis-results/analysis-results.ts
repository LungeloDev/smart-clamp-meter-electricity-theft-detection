import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MetricCard } from '../metric-card/metric-card';

@Component({
    selector: 'app-analysis-results', standalone: true,
    imports: [CommonModule, RouterLink, MetricCard],
    templateUrl: './analysis-results.html', styleUrl: '../page.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalysisResults {
    readonly run = input.required<any>();
    readonly closable = input(false);
    readonly closed = output<void>();
    analysisCandidate(id: string) { return this.run()?.candidates?.find((c: any) => c.id === id) ?? null; }
    display(value: string) { return value.replaceAll('_', ' ').replaceAll('-', ' '); }
    metrics(values: Record<string, number | null>) {
        return Object.entries(values ?? {}).map(([key, value]) => ({
            label: key.replace(/([A-Z])/g, ' $1'),
            value: value === null ? 'Unavailable' : key.endsWith('At')
                ? new Date(value).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' })
                : Number(value).toFixed(3),
        }));
    }
    aiActionLabel(action: string) {
        return ({
            check_meter: 'Inspect the meter, its configuration and measurement accuracy.',
            inspect_checkpoint: 'Inspect the checkpoint and its downstream network connections.',
            restore_telemetry: 'Restore missing telemetry before drawing conclusions about consumption.',
            compare_intervals: 'Compare checkpoint and household measurements covering the same time intervals.',
            review_baseline: 'Compare the reported consumption with the stored historical baseline.',
        } as Record<string, string>)[action] ?? this.display(action);
    }
}
