import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { createDashboardDemo } from './dashboard-demo';
import { Operations } from './operations';

describe('Dashboard demo readings', () => {
    it('keeps the 150-household power balance and six-hour energy physically consistent', () => {
        for (let iteration = 0; iteration < 50; iteration++) {
            const demo = createDashboardDemo();
            expect(demo.networks.map(cp => cp.id)).toEqual(['CP-001', 'CP-002', 'CP-003']);
            expect(demo.networks.reduce((sum, cp) => sum + cp.householdCount, 0)).toBe(150);
            for (const cp of demo.networks) {
                expect(cp.reportedKw).toBeGreaterThan(0);
                expect(cp.supplyKw - cp.supplyKw * 0.03 - cp.reportedKw).toBeCloseTo(cp.lossKw, 8);
                expect(cp.completeIntervals).toBe(24);
                expect(cp.lossEnergyKwh).toBeGreaterThan(0);
                // All generated intervals vary by at most 30% around the same baseline.
                expect(cp.lossEnergyKwh / (cp.lossKw * 6)).toBeGreaterThanOrEqual(0.85 / 1.15);
                expect(cp.lossEnergyKwh / (cp.lossKw * 6)).toBeLessThanOrEqual(1.15 / 0.85);
            }
        }
    });

    const savedNetwork = { id: 'CP-001', householdCount: 50, supplyKw: 100, reportedKw: 90, lossKw: 7 };
    let data: any;

    beforeEach(async () => {
        data = {
            settings: signal(null), meters: signal([]), incidents: signal([]), users: signal([]),
            error: signal(''), loading: signal(false), run: signal<any>(null),
            call: vi.fn(),
        };
        const params = convertToParamMap({});
        await TestBed.configureTestingModule({
            imports: [Operations],
            providers: [
                provideRouter([]),
                { provide: AuthService, useValue: { isAdmin: () => true } },
                { provide: DataService, useValue: data },
                { provide: ActivatedRoute, useValue: {
                    data: of({ view: 'dashboard' }), paramMap: of(params), queryParamMap: of(params),
                    snapshot: { data: { view: 'dashboard' }, paramMap: params, queryParamMap: params },
                } },
            ],
        }).compileComponents();
    });

    afterEach(() => vi.restoreAllMocks());

    it('renders numbers and three checkpoints even when saved telemetry is stale or missing', () => {
        const fixture = TestBed.createComponent(Operations);
        fixture.detectChanges();
        const page = fixture.nativeElement as HTMLElement;
        expect(page.textContent).toContain('Demo readings · 150 sample households');
        expect(page.querySelectorAll('.checkpoint').length).toBe(3);
        const totals = fixture.componentInstance.totals();
        expect(totals.supply).toBeGreaterThan(0);
        expect(totals.supply! - totals.technical! - totals.reported!).toBeCloseTo(totals.loss!, 8);
        data.run.set({ fresh: false, networks: [] });
        fixture.detectChanges();
        expect(page.querySelectorAll('.checkpoint').length).toBe(3);
    });

    it('refreshes immediately without backend calls or changes to saved cases', () => {
        const random = vi.spyOn(Math, 'random').mockReturnValue(0.75);
        const fixture = TestBed.createComponent(Operations);
        fixture.detectChanges();
        const before = fixture.componentInstance.totals().supply;
        random.mockReturnValue(0.25);
        const refresh = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
            .find(button => button.textContent?.includes('Refresh demo readings'))!;
        refresh.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.totals().supply).not.toBe(before);
        expect(data.call).not.toHaveBeenCalled();
        expect(data.run()).toBeNull();
        expect(fixture.componentInstance.confirmed()).toBe(0);
        expect(fixture.componentInstance.openIncidents()).toEqual([]);
    });

    it('switches to saved analysis and preserves unavailable values for missing telemetry', () => {
        data.run.set({ source: 'sample', networks: [savedNetwork] });
        const fixture = TestBed.createComponent(Operations);
        fixture.detectChanges();
        const toggle = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
            .find(button => button.textContent?.includes('Use saved analysis'))!;
        toggle.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.totals()).toEqual({ supply: 100, technical: 3, reported: 90, loss: 7 });
        expect(fixture.nativeElement.textContent).toContain('Run analysis now');
        data.run.set({ networks: [{ ...savedNetwork, reportedKw: null, lossKw: null }] });
        expect(fixture.componentInstance.totals().reported).toBeNull();
        expect(fixture.componentInstance.totals().loss).toBeNull();
        data.run.set({ fresh: false, networks: [] });
        expect(fixture.componentInstance.totals().supply).toBeNull();
        toggle.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.networks().length).toBe(3);
        expect(fixture.componentInstance.totals().supply).toBeGreaterThan(0);
    });
});
