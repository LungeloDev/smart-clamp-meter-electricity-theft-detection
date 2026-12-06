import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { firestore } from '../../core/firebase';
import { AuthService } from '../../core/auth.service';
import { DataService, Incident } from '../../core/data.service';
import { MetricCard } from '../../shared/metric-card/metric-card';
import { createDashboardDemo } from './dashboard-demo';
@Component({ selector: 'app-operations', standalone: true, imports: [CommonModule, FormsModule, RouterLink, MetricCard], templateUrl: './operations.html', styleUrls: ['../../shared/page.css', './operations.css'], changeDetection: ChangeDetectionStrategy.OnPush })
export class Operations {
    readonly auth = inject(AuthService); readonly data = inject(DataService); readonly route = inject(ActivatedRoute); readonly router = inject(Router);
    readonly routeData = toSignal(this.route.data, { initialValue: this.route.snapshot.data });
    readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
    readonly queryParams = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
    readonly view = computed(() => this.routeData()['view'] as string);
    readonly title = computed(() => ({ dashboard: 'Network dashboard', network: 'Distribution network', meters: 'Households and meters', detail: 'Meter details', alerts: 'Network alerts', incidents: 'Investigations', analysis: 'AI analysis', reports: 'Incident reports', admin: 'Administration' }[this.view()] ?? 'GridWatch'));
    readonly search = signal(''); readonly checkpoint = signal(''); readonly status = signal(''); readonly severity = signal(''); readonly technician = signal(''); readonly dateFrom = signal(''); readonly dateTo = signal('');
    readonly pending = signal(false); readonly error = signal(''); readonly message = signal(''); readonly events = signal<any[]>([]); readonly history = signal<{ at: number; powerKw: number | null }[]>([]);
    invite = { displayName: '', email: '', role: 'technician' }; manual = { title: '', description: '', meterId: '' }; note = '';
    config: any = { lossPercent: 5, minLossKw: 1, spikeRatio: 2.5, sustainedIntervals: 2, staleMinutes: 90, defaultTechnician: '' };
    readonly activeTechnicians = computed(() => this.data.users().filter(u => u.role === 'technician' && u.enabled));
    readonly meters = computed(() => this.data.meters().filter(m => (!this.checkpoint() || m.checkpointId === this.checkpoint()) && `${m.id} ${m.location} ${m.householdId}`.toLowerCase().includes(this.search().toLowerCase())));
    readonly meter = computed(() => this.data.meters().find(m => m.id === this.params().get('meterNumber')) ?? null);
    readonly selected = computed(() => this.data.incidents().find(i => i.id === this.queryParams().get('id')) ?? null);
    readonly incidents = computed(() => this.data.incidents().filter(i => {
        if (this.view() === 'alerts' && ['resolved', 'dismissed'].includes(i.status)) return false;
        const start = this.dateFrom() ? Date.parse(this.dateFrom() + 'T00:00:00+02:00') : 0, end = this.dateTo() ? Date.parse(this.dateTo() + 'T23:59:59.999+02:00') : Infinity;
        return (!this.status() || i.status === this.status()) && (!this.severity() || i.severity === this.severity()) && (!this.technician() || i.assignedTo === this.technician()) && i.createdAt >= start && i.createdAt <= end && `${i.title} ${i.id} ${i.meterId ?? ''}`.toLowerCase().includes(this.search().toLowerCase());
    }).sort((a, b) => b.updatedAt - a.updatedAt));
    readonly openIncidents = computed(() => this.data.incidents().filter(i => !['resolved', 'dismissed'].includes(i.status)));
    readonly critical = computed(() => this.openIncidents().filter(i => i.severity === 'critical').length);
    readonly confirmed = computed(() => this.data.incidents().filter(i => i.humanVerified).length);
    readonly demoMode = signal(true);
    readonly demoReadings = signal(createDashboardDemo());
    readonly showingDemo = computed(() => this.view() === 'dashboard' && this.demoMode());
    readonly networks = computed(() => this.showingDemo() ? this.demoReadings().networks : this.data.run()?.networks ?? []);
    readonly totals = computed(() => {
        const n = this.networks(), complete = n.length > 0 && n.every((x: any) => x.reportedKw !== null);
        const supply = n.length ? n.reduce((s: number, x: any) => s + (x.supplyKw ?? 0), 0) : null;
        return { supply, technical: supply === null ? null : supply * .03, reported: complete ? n.reduce((s: number, x: any) => s + x.reportedKw, 0) : null, loss: complete ? n.reduce((s: number, x: any) => s + x.lossKw, 0) : null };
    });
    readonly chartPath = computed(() => {
        const points = this.history().slice(-48), max = Math.max(1, ...points.map(p => p.powerKw ?? 0)); let path = '', connected = false;
        points.forEach((p, i) => { if (p.powerKw === null) { connected = false; return; } path += `${connected ? 'L' : 'M'}${(10 + i / Math.max(1, points.length - 1) * 780).toFixed(1)},${(145 - p.powerKw / max * 130).toFixed(1)} `; connected = true; }); return path;
    });
    readonly statuses = ['open', 'assigned', 'investigating', 'review', 'confirmed', 'dismissed', 'resolved'];
    refreshDemo() {
        this.demoReadings.set(createDashboardDemo());
    }
    constructor() {
        this.checkpoint.set(this.route.snapshot.queryParamMap.get('checkpoint') ?? '');
        effect(() => { const settings = this.data.settings(); if (settings) this.config = { ...settings }; });
        effect(cleanup => { const id = this.meter()?.id; this.history.set([]); if (id) cleanup(onSnapshot(doc(firestore, 'history', id), s => this.history.set(s.data()?.['points'] ?? []), e => this.error.set(e.message))); });
        effect(cleanup => { const id = this.selected()?.id; this.events.set([]); if (id) cleanup(this.data.watchEvents(id, events => this.events.set(events))); });
    }
    async act(
        action: string,
        payload: Record<string, unknown> = {},
        success = 'Saved successfully.',
    ) {
        if (this.pending()) {
            return;
        }

        this.pending.set(true);
        this.error.set('');
        this.message.set('');

        if (action === 'analyse') {
            this.analysisResult.set(null);
        }

        try {
            const result = await this.data.call(action, payload);

            if (action === 'analyse') {
                if (
                    typeof result?.id !== 'string' ||
                    !result.id ||
                    result.id.includes('/')
                ) {
                    throw new Error(
                        'Monitoring finished without a valid result reference.',
                    );
                }

                // Read the exact report returned by this request.
                // This also handles a previously cached monitoring run.
                const saved = await getDoc(
                    doc(firestore, 'analysisRuns', result.id),
                );

                if (!saved.exists()) {
                    throw new Error(
                        'The completed analysis report could not be found.',
                    );
                }

                this.analysisResult.set({
                    ...saved.data(),
                    id: saved.id,
                    cached: result.cached === true,
                });

                this.message.set(
                    result.cached
                        ? 'Showing the saved analysis for this monitoring window.'
                        : 'Analysis completed. The saved findings are shown below.',
                );
            } else {
                this.message.set(success);
            }

            return result;
        } catch (error: unknown) {
            this.error.set(
                error instanceof Error
                    ? error.message
                    : 'Operation failed.',
            );

            return null;
        } finally {
            this.pending.set(false);
        }
    }
    readonly analysisResult = signal<any | null>(null);

    analysisCandidate(candidateId: string) {
        return this.analysisResult()?.candidates?.find(
            (candidate: { id: string }) => candidate.id === candidateId,
        ) ?? null;
    }

    aiActionLabel(action: string): string {
        const labels: Record<string, string> = {
            check_meter:
                'Inspect the meter, its configuration and measurement accuracy.',
            inspect_checkpoint:
                'Inspect the checkpoint and its downstream network connections.',
            restore_telemetry:
                'Restore missing telemetry before drawing conclusions about consumption.',
            compare_intervals:
                'Compare checkpoint and household measurements covering the same time intervals.',
            review_baseline:
                'Compare the reported consumption with the stored historical baseline.',
        };

        return labels[action] ?? this.display(action);
    }
    async sendInvite() { const result = await this.act('invite', this.invite, 'Account provisioned; invitation email queued.'); if (result) this.invite = { displayName: '', email: '', role: 'technician' }; }
    async createIncident() { const result = await this.act('createIncident', this.manual, 'Incident created.'); if (result) { this.manual = { title: '', description: '', meterId: '' }; await this.router.navigate(['/incidents'], { queryParams: { id: result.id } }); } }
    async incidentAction(operation: string, status?: string) { const incident = this.selected(); if (!incident) return; const result = await this.act('incident', { id: incident.id, operation, status, note: this.note }); if (result) this.note = ''; }
    transitions(i: Incident) {
        const admin: Record<string, string[]> = { open: ['investigating', 'dismissed'], assigned: ['investigating', 'dismissed'], investigating: ['review', 'dismissed'], review: ['investigating', 'confirmed', 'dismissed', 'resolved'], confirmed: ['resolved'], dismissed: ['open'], resolved: ['open'] };
        const tech: Record<string, string[]> = { assigned: ['investigating'], investigating: ['review'] };
        return ((this.auth.isAdmin() ? admin : tech)[i.status] ?? []).filter(s => s !== 'confirmed' || ['reported_suspicion', 'reporting_discrepancy'].includes(i.type));
    }
    display(value: string) { return value.replaceAll('_', ' ').replaceAll('-', ' '); }
    metrics(values: Record<string, number | null>) { return Object.entries(values ?? {}).map(([key, value]) => ({ label: key.replace(/([A-Z])/g, ' $1'), value: value === null ? 'Unavailable' : key.endsWith('At') ? new Date(value).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' }) : Number(value).toFixed(3) })); }
    async logout() { await this.auth.logout(); await this.router.navigateByUrl('/login'); }
    exportCsv() {
        const rows = [['Incident ID', 'Title', 'Type', 'Status', 'Severity', 'Meter', 'Checkpoint', 'Technician UID', 'Human verified', 'Source', 'Created SAST'], ...this.incidents().map(i => [i.id, i.title, i.type, i.status, i.severity, i.meterId ?? '', i.checkpointId ?? '', i.assignedTo ?? '', String(i.humanVerified), i.source, new Date(i.createdAt).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' })])];
        const csv = rows.map(row => row.map(v => { let s = String(v); if (/^[=+@\-\t\r]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; }).join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = 'gridwatch-incidents.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    print() { window.print(); }
}
