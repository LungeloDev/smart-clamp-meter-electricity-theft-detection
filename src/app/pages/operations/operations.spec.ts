import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { Operations } from './operations';
import { AiAnalysis } from '../ai-analysis/ai-analysis';
import { MonitoringControls } from '../../shared/monitoring-controls/monitoring-controls';

const report = {
    id: 'run-2', datasetId: 'revision-2', source: 'sample', status: 'complete',
    fresh: true, coverage: 150, inventoryHouseholds: 150, completedAt: Date.now(),
    networks: ['CP-001', 'CP-002', 'CP-003'].map(id => ({
        id, householdCount: 50, supplyKw: 100, reportedKw: 90, lossKw: 7,
        lossEnergyKwh: 42, completeIntervals: 24, expectedIntervals: 24,
    })),
    aiStatus: 'complete', candidates: [{id: 'loss-CP-002', title: 'Unexplained checkpoint imbalance', type: 'reporting_discrepancy', checkpointId: 'CP-002'}],
    findings: [{candidateId: 'loss-CP-002', priority: 'normal', assessment: 'review_recommended',
        evidenceIds: ['intervals/revision-2-1'], actions: ['compare_intervals']}],
};

describe('Shared saved monitoring results', () => {
    let data: any;
    beforeEach(async () => {
        const params = convertToParamMap({});
        data = {
            settings: signal(null), meters: signal([]), incidents: signal([]), users: signal([]),
            error: signal(''), loading: signal(false), run: signal<any>(null), analysing: signal(false),
            dataset: signal({id: 'revision-1', source: 'sample', householdCount: 150}),
            analysisLabel: () => 'Refresh readings & analyse',
            call: vi.fn(), analyse: vi.fn(async () => { data.run.set(report); return report; }),
        };
        await TestBed.configureTestingModule({
            imports: [Operations, AiAnalysis, MonitoringControls], providers: [
                provideRouter([]),
                {provide: AuthService, useValue: {isAdmin: () => true, member: signal({uid: 'admin', role: 'admin'})}},
                {provide: DataService, useValue: data},
                {provide: ActivatedRoute, useValue: {
                    data: of({view: 'dashboard'}), paramMap: of(params), queryParamMap: of(params),
                    snapshot: {data: {view: 'dashboard'}, paramMap: params, queryParamMap: params},
                }},
            ],
        }).compileComponents();
    });

    it('dashboard and AI page react to the same saved report without separate generated totals', () => {
        const dashboard = TestBed.createComponent(Operations);
        const ai = TestBed.createComponent(AiAnalysis);
        dashboard.detectChanges(); ai.detectChanges();
        expect(dashboard.componentInstance.totals().supply).toBeNull();
        data.run.set(report);
        dashboard.detectChanges(); ai.detectChanges();
        expect(dashboard.componentInstance.totals()).toEqual({supply: 300, technical: 9, reported: 270, loss: 21});
        expect(dashboard.nativeElement.querySelectorAll('.checkpoint').length).toBe(3);
        expect(ai.nativeElement.textContent).toContain('Unexplained checkpoint imbalance');
        expect(ai.nativeElement.textContent).toContain('150');
        expect(ai.nativeElement.textContent).not.toContain('current simulation snapshot');
    });

    it('global refresh and both analysis entry points call the shared backend analysis method', async () => {
        const dashboard = TestBed.createComponent(Operations);
        const ai = TestBed.createComponent(AiAnalysis);
        const controls = TestBed.createComponent(MonitoringControls);
        await controls.componentInstance.refresh();
        await ai.componentInstance.generateAnalysis();
        await dashboard.componentInstance.act('analyse');
        expect(data.analyse).toHaveBeenCalledTimes(3);
        expect(data.call).not.toHaveBeenCalled();
        expect(dashboard.componentInstance.analysisResult()).toBe(report);
        ai.detectChanges();
        expect(ai.nativeElement.textContent).toContain('intervals/revision-2-1');
    });

    it('retains unavailable totals for genuinely missing saved telemetry and shows AI failure honestly', () => {
        const dashboard = TestBed.createComponent(Operations);
        const ai = TestBed.createComponent(AiAnalysis);
        data.run.set({...report, networks: [{...report.networks[0], reportedKw: null, lossKw: null}],
            aiStatus: 'failed', aiError: 'Provider unavailable', findings: []});
        dashboard.detectChanges(); ai.detectChanges();
        expect(dashboard.componentInstance.totals().reported).toBeNull();
        expect(dashboard.componentInstance.totals().loss).toBeNull();
        expect(ai.nativeElement.textContent).toContain('Provider unavailable');
        expect(dashboard.componentInstance.confirmed()).toBe(0);
    });
});
