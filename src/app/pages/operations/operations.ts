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
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import {
    doc,
    getDocFromServer,
    onSnapshot,
} from 'firebase/firestore';

import { firestore } from '../../core/firebase';
import { AuthService } from '../../core/auth.service';
import { DataService, Incident } from '../../core/data.service';
import { MetricCard } from '../../shared/metric-card/metric-card';

@Component({
    selector: 'app-operations',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterLink, MetricCard],
    templateUrl: './operations.html',
    styleUrls: [
        '../../shared/page.css',
        './operations.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Operations {
    readonly auth = inject(AuthService);
    readonly data = inject(DataService);
    readonly route = inject(ActivatedRoute);
    readonly router = inject(Router);

    private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
    private readonly destroyRef = inject(DestroyRef);
    private generation = 0;

    readonly now = signal(Date.now());

    readonly routeData = toSignal(this.route.data, {
        initialValue: this.route.snapshot.data,
    });

    readonly params = toSignal(this.route.paramMap, {
        initialValue: this.route.snapshot.paramMap,
    });

    readonly queryParams = toSignal(this.route.queryParamMap, {
        initialValue: this.route.snapshot.queryParamMap,
    });

    readonly view = computed(
        () => this.routeData()['view'] as string,
    );

    readonly title = computed(() => {
        const titles: Record<string, string> = {
            dashboard: 'Network dashboard',
            network: 'Distribution network',
            meters: 'Households and meters',
            detail: 'Meter details',
            alerts: 'Network alerts',
            incidents: 'Investigations',
            analysis: 'AI analysis',
            reports: 'Incident reports',
            admin: 'Administration',
        };

        return titles[this.view()] ?? 'GridWatch';
    });

    readonly search = signal('');
    readonly checkpoint = signal('');
    readonly status = signal('');
    readonly severity = signal('');
    readonly technician = signal('');
    readonly dateFrom = signal('');
    readonly dateTo = signal('');

    readonly pending = signal(false);
    readonly error = signal('');
    readonly message = signal('');
    readonly events = signal<any[]>([]);
    readonly history = signal<{ at: number; powerKw: number | null }[]>([]);
    readonly analysisResult = signal<any | null>(null);

    invite = { displayName: '', email: '', role: 'technician' };
    manual = { title: '', description: '', meterId: '' };
    note = '';

    config: any = {
        lossPercent: 5,
        minLossKw: 1,
        spikeRatio: 2.5,
        sustainedIntervals: 2,
        staleMinutes: 90,
        defaultTechnician: '',
    };

    readonly statuses = [
        'open',
        'assigned',
        'investigating',
        'review',
        'confirmed',
        'dismissed',
        'resolved',
    ];

    readonly activeTechnicians = computed(() =>
        this.data.users().filter(
            user => user.role === 'technician' && user.enabled,
        ),
    );

    readonly meters = computed(() => {
        const query = this.search().trim().toLowerCase();

        return this.data.meters()
            .filter(meter =>
                (!this.checkpoint() || meter.checkpointId === this.checkpoint()) &&
                `${meter.id} ${meter.location} ${meter.householdId}`
                    .toLowerCase().includes(query),
            )
            .sort((a, b) => a.id.localeCompare(b.id));
    });

    readonly meter = computed(() => {
        const id = this.params().get('meterNumber') ??
            this.params().get('id');

        return this.data.meters().find(meter => meter.id === id) ?? null;
    });

    readonly selected = computed(() =>
        this.data.incidents().find(
            incident => incident.id === this.queryParams().get('id'),
        ) ?? null,
    );

    readonly incidents = computed(() => {
        const start = this.dateFrom()
            ? Date.parse(`${this.dateFrom()}T00:00:00+02:00`)
            : 0;

        const end = this.dateTo()
            ? Date.parse(`${this.dateTo()}T23:59:59.999+02:00`)
            : Infinity;

        const query = this.search().trim().toLowerCase();

        return this.data.incidents().filter(incident => {
            if (
                this.view() === 'alerts' &&
                ['resolved', 'dismissed'].includes(incident.status)
            ) {
                return false;
            }

            return (
                (!this.status() || incident.status === this.status()) &&
                (!this.severity() || incident.severity === this.severity()) &&
                (!this.technician() || incident.assignedTo === this.technician()) &&
                incident.createdAt >= start &&
                incident.createdAt <= end &&
                `${incident.title} ${incident.id} ${incident.meterId ?? ''}`
                    .toLowerCase().includes(query)
            );
        }).sort((a, b) => b.updatedAt - a.updatedAt);
    });

    readonly openIncidents = computed(() =>
        this.data.incidents().filter(
            incident => !['resolved', 'dismissed'].includes(incident.status),
        ),
    );

    readonly critical = computed(() =>
        this.openIncidents().filter(
            incident => incident.severity === 'critical',
        ).length,
    );

    readonly confirmed = computed(() =>
        this.data.incidents().filter(
            incident => incident.humanVerified,
        ).length,
    );

    readonly networks = computed<any[]>(() =>
        Array.isArray(this.data.run()?.networks)
            ? this.data.run().networks
            : [],
    );

    readonly totals = computed(() => {
        const run = this.data.run();
        const rows = this.networks();
        const end = Number(this.data.dataset()?.end);
        const staleMinutes = Number(
            this.data.settings()?.staleMinutes ?? 90,
        );

        const aligned =
            typeof run?.datasetEnd === 'number'
                ? run.datasetEnd === end
                : typeof run?.startedAt === 'number' && run.startedAt >= end;

        const age = this.now() - end;

        const usable =
            run?.status === 'complete' &&
            run?.fresh === true &&
            aligned &&
            Number.isFinite(age) &&
            age >= 0 &&
            age <= staleMinutes * 60000 &&
            rows.length > 0 &&
            rows.reduce((sum, row) => sum + Number(row.householdCount ?? 0), 0)
            === this.data.meters().length;

        const supply =
            usable && rows.every(row => this.number(row.supplyKw) !== null)
                ? rows.reduce((sum, row) => sum + row.supplyKw, 0)
                : null;

        const complete =
            supply !== null &&
            run?.telemetryComplete === true &&
            rows.every(row =>
                this.number(row.reportedKw) !== null &&
                this.number(row.lossKw) !== null,
            );

        return {
            supply,
            technical: supply === null ? null : supply * 0.03,
            reported: complete
                ? rows.reduce((sum, row) => sum + row.reportedKw, 0)
                : null,
            loss: complete
                ? rows.reduce((sum, row) => sum + row.lossKw, 0)
                : null,
        };
    });

    readonly chartPath = computed(() => {
        const points = this.history().slice(-48);
        const maximum = Math.max(
            1,
            ...points.map(point => point.powerKw ?? 0),
        );

        let path = '';
        let connected = false;

        points.forEach((point, index) => {
            if (point.powerKw === null) {
                connected = false;
                return;
            }

            const x = 10 + index / Math.max(1, points.length - 1) * 780;
            const y = 145 - point.powerKw / maximum * 130;

            path += `${connected ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
            connected = true;
        });

        return path;
    });

    constructor() {
        if (this.browser) {
            const timer = setInterval(() => this.now.set(Date.now()), 30000);
            this.destroyRef.onDestroy(() => clearInterval(timer));
        }

        effect(() => {
            this.checkpoint.set(this.queryParams().get('checkpoint') ?? '');
        });

        effect(() => {
            const settings = this.data.settings();
            if (settings) this.config = { ...settings };
        });

        effect(() => {
            this.auth.member()?.uid;
            this.auth.member()?.role;

            this.generation++;
            this.analysisResult.set(null);
            this.error.set('');
            this.message.set('');
            this.pending.set(false);
        });

        effect(cleanup => {
            const id = this.meter()?.id;
            const uid = this.auth.member()?.uid;

            this.history.set([]);

            if (!id || !uid) return;

            cleanup(onSnapshot(
                doc(firestore, 'history', id),
                snapshot => {
                    const points = snapshot.data()?.['points'];

                    this.history.set(
                        Array.isArray(points)
                            ? points
                                .filter(point => this.number(point?.at) !== null)
                                .map(point => ({
                                    at: point.at,
                                    powerKw: this.number(point.powerKw),
                                }))
                                .sort((a, b) => a.at - b.at)
                            : [],
                    );
                },
                failure => {
                    this.error.set(failure.message);
                    console.error('[GridWatch] History subscription failed', {
                        meterId: id,
                        code: failure.code,
                        message: failure.message,
                    });
                },
            ));
        });

        effect(cleanup => {
            const id = this.selected()?.id;
            this.events.set([]);

            if (id) {
                cleanup(this.data.watchEvents(
                    id,
                    events => this.events.set(events),
                ));
            }
        });
    }

    async act(
        action: string,
        payload: Record<string, unknown> = {},
        success = 'Saved successfully.',
    ): Promise<any | null> {
        if (this.pending()) return null;

        const generation = this.generation;

        this.pending.set(true);
        this.error.set('');
        this.message.set('');

        try {
            const result = await this.data.call(action, payload);

            if (generation !== this.generation) return null;

            if (action === 'analyse') {
                if (
                    typeof result?.id !== 'string' ||
                    !result.id ||
                    result.id.includes('/')
                ) {
                    throw new Error('Monitoring returned an invalid result reference.');
                }

                const [saved, dataset] = await Promise.all([
                    getDocFromServer(doc(firestore, 'analysisRuns', result.id)),
                    getDocFromServer(doc(firestore, 'settings', 'dataset')),
                ]);

                if (generation !== this.generation) return null;

                if (!saved.exists()) {
                    throw new Error('The saved analysis could not be found.');
                }

                const report = {
                    ...saved.data(),
                    id: saved.id,
                    cached: result.cached === true,
                } as any;

                this.analysisResult.set(report);

                if (report.status !== 'complete') {
                    throw new Error('Monitoring has not completed successfully.');
                }

                this.data.run.set(report);

                if (dataset.exists()) {
                    this.data.dataset.set(dataset.data());
                }

                if (dataset.data()?.['source'] === 'sample') {
                    const end = Number(dataset.data()?.['end']);
                    const at = Number(report.startedAt);
                    const limit = Number(report.thresholds?.staleMinutes ?? 90);
                    const age = at - end;

                    if (
                        report.fresh !== true ||
                        !Number.isFinite(age) ||
                        age < 0 ||
                        age > limit * 60000 ||
                        (
                            typeof report.datasetEnd === 'number' &&
                            report.datasetEnd !== end
                        )
                    ) {
                        throw new Error(
                            'Analysis was saved, but its sample readings are stale or misaligned. ' +
                            'Check the monitoring backend deployment.',
                        );
                    }
                }

                this.message.set(
                    report.aiStatus === 'failed'
                        ? 'Monitoring completed. AI review failed; threshold results remain available.'
                        : result.cached
                            ? 'Fresh saved results loaded for this monitoring window.'
                            : 'Monitoring completed. Saved results are shown below.',
                );

                console.info('[GridWatch] Monitoring result loaded', {
                    runId: report.id,
                    aiStatus: report.aiStatus,
                    datasetEnd: dataset.data()?.['end'] ?? null,
                    cached: result.cached === true,
                });
            } else {
                this.message.set(success);
            }

            return result;
        } catch (failure: unknown) {
            if (generation !== this.generation) return null;

            const value = failure as { code?: string; message?: string };

            this.error.set(value.message ?? 'Operation failed.');

            console.error('[GridWatch] Operation failed', {
                action,
                code: value.code ?? null,
                message: value.message ?? 'Unknown failure',
            });

            return null;
        } finally {
            if (generation === this.generation) this.pending.set(false);
        }
    }

    analysisCandidate(candidateId: string): any {
        return this.analysisResult()?.candidates?.find(
            (candidate: { id: string }) => candidate.id === candidateId,
        ) ?? null;
    }

    aiActionLabel(action: string): string {
        const labels: Record<string, string> = {
            check_meter: 'Inspect the meter, configuration and measurement accuracy.',
            inspect_checkpoint: 'Inspect the checkpoint and downstream connections.',
            restore_telemetry: 'Restore missing telemetry before assessing consumption.',
            compare_intervals: 'Compare measurements covering the same intervals.',
            review_baseline: 'Compare consumption with the saved historical baseline.',
        };

        return labels[action] ?? this.display(action);
    }

    async sendInvite(): Promise<void> {
        const result = await this.act(
            'invite',
            this.invite,
            'Account provisioned; invitation email queued.',
        );

        if (result) {
            this.invite = { displayName: '', email: '', role: 'technician' };
        }
    }

    async createIncident(): Promise<void> {
        const result = await this.act(
            'createIncident',
            this.manual,
            'Incident created.',
        );

        if (result) {
            this.manual = { title: '', description: '', meterId: '' };

            await this.router.navigate(['/incidents'], {
                queryParams: { id: result.id },
            });
        }
    }

    async incidentAction(operation: string, status?: string): Promise<void> {
        const incident = this.selected();
        if (!incident) return;

        const payload: Record<string, unknown> = {
            id: incident.id,
            operation,
            note: this.note,
        };

        if (status) payload['status'] = status;

        const result = await this.act('incident', payload);
        if (result) this.note = '';
    }

    transitions(incident: Incident): string[] {
        const admin: Record<string, string[]> = {
            open: ['investigating', 'dismissed'],
            assigned: ['investigating', 'dismissed'],
            investigating: ['review', 'dismissed'],
            review: ['investigating', 'confirmed', 'dismissed', 'resolved'],
            confirmed: ['resolved'],
            dismissed: ['open'],
            resolved: ['open'],
        };

        const technician: Record<string, string[]> = {
            assigned: ['investigating'],
            investigating: ['review'],
        };

        return (
            (this.auth.isAdmin() ? admin : technician)[incident.status] ?? []
        ).filter(status =>
            status !== 'confirmed' ||
            ['reported_suspicion', 'reporting_discrepancy'].includes(incident.type),
        );
    }

    display(value: string): string {
        return String(value ?? '')
            .replaceAll('_', ' ')
            .replaceAll('-', ' ');
    }

    metrics(values: Record<string, number | null>) {
        return Object.entries(values ?? {}).map(([key, value]) => ({
            label: key.replace(/([A-Z])/g, ' $1'),
            value:
                this.number(value) === null
                    ? 'Unavailable'
                    : key.endsWith('At')
                        ? new Date(value!).toLocaleString('en-ZA', {
                            timeZone: 'Africa/Johannesburg',
                        }) + ' SAST'
                        : Number(value).toFixed(3),
        }));
    }

    async logout(): Promise<void> {
        await this.auth.logout();
        await this.router.navigateByUrl('/login');
    }

    exportCsv(): void {
        if (!this.browser) return;

        const rows = [
            [
                'Incident ID', 'Title', 'Type', 'Status', 'Severity',
                'Meter', 'Checkpoint', 'Technician UID', 'Human verified',
                'Source', 'Created SAST',
            ],
            ...this.incidents().map(incident => [
                incident.id,
                incident.title,
                incident.type,
                incident.status,
                incident.severity,
                incident.meterId ?? '',
                incident.checkpointId ?? '',
                incident.assignedTo ?? '',
                String(incident.humanVerified),
                incident.source,
                new Date(incident.createdAt).toLocaleString('en-ZA', {
                    timeZone: 'Africa/Johannesburg',
                }),
            ]),
        ];

        const csv = rows.map(row =>
            row.map(value => {
                let text = String(value);

                if (/^\s*[=+@\-\t\r]/.test(text)) {
                    text = "'" + text;
                }

                return '"' + text.replaceAll('"', '""') + '"';
            }).join(','),
        ).join('\r\n');

        const url = URL.createObjectURL(
            new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
        );

        const link = document.createElement('a');
        link.href = url;
        link.download = 'gridwatch-incidents.csv';
        link.click();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    print(): void {
        if (this.browser) window.print();
    }

    private number(value: unknown): number | null {
        return typeof value === 'number' && Number.isFinite(value)
            ? value
            : null;
    }
}