import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DataService } from '../../core/data.service';
import { AuthService } from '../../core/auth.service';

@Component({
    selector: 'app-monitoring-controls', standalone: true, imports: [DatePipe],
    template: `
        <section class="note monitoring-controls" [class.warning]="data.sampleStale()" aria-label="Shared monitoring data">
            <div aria-live="polite">
                <strong>{{data.dataset()?.source === 'sample' ? 'Shared sample readings' : 'Shared monitoring data'}}</strong>
                @if(data.dataset(); as dataset){
                <p>{{dataset.householdCount}} households · Readings through {{dataset.end | date:'dd MMM yyyy HH:mm':'+0200'}} SAST.
                    @if(dataset.source === 'sample'){Generated pilot data.}</p>
                } @else {
                <p>No dataset is configured. Run analysis to initialise the sample pilot.</p>
                }
                @if(data.analysing()){
                <p role="status">Updating shared readings and analysis…</p>
                } @else if(data.sampleStale()){
                <p>The saved readings are stale. Analysis needs fresh readings before it can assess the network.</p>
                } @else if(data.dataset()?.seed && data.dataset()?.id !== data.run()?.datasetId){
                <p>The sample readings are newer than the saved analysis. Run analysis to update the findings.</p>
                }
            </div>
            @if(auth.isAdmin()){
            <button class="button primary no-print" type="button" [disabled]="data.analysing()" (click)="refresh()">
                {{data.analysing() ? 'Working…' : data.analysisLabel()}}
            </button>
            }
        </section>
        @if(error()){<div class="note warning" role="alert">{{error()}}</div>}
    `,
    styleUrl: '../page.css',
    styles: ['.monitoring-controls{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px}.monitoring-controls p{margin:6px 0 0}.monitoring-controls .button{flex-shrink:0}'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MonitoringControls {
    readonly data = inject(DataService);
    readonly auth = inject(AuthService);
    readonly error = signal('');
    async refresh() {
        this.error.set('');
        try { await this.data.analyse(); }
        catch (error: unknown) { this.error.set(error instanceof Error ? error.message : 'Analysis failed. Please retry.'); }
    }
}
