import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { getDocFromServer } from 'firebase/firestore';
import { AuthService } from './auth.service';
import { DataService } from './data.service';

vi.mock('firebase/firestore', () => ({
    collection: vi.fn(), doc: vi.fn((...args) => args), query: vi.fn(), where: vi.fn(),
    orderBy: vi.fn(), limit: vi.fn(), getDoc: vi.fn(), getDocFromServer: vi.fn(),
    onSnapshot: vi.fn(() => () => {}), getFirestore: vi.fn(),
}));

describe('Shared analysis requests', () => {
    let service: DataService;
    let member: ReturnType<typeof signal<any>>;
    beforeEach(() => {
        member = signal({uid: 'admin', role: 'admin'});
        TestBed.configureTestingModule({providers: [
            {provide: AuthService, useValue: {member, isAdmin: () => member()?.role === 'admin'}},
        ]});
        service = TestBed.inject(DataService);
        TestBed.tick();
        vi.mocked(getDocFromServer).mockReset();
    });

    it('loads the exact backend report and publishes it to all page subscribers', async () => {
        vi.spyOn(service, 'call').mockResolvedValue({id: 'fresh-run',datasetId:'fresh-data',sampleRefreshed:true,monitoringVersion:2});
        vi.mocked(getDocFromServer).mockResolvedValue({
            exists: () => true, id: 'fresh-run', data: () => ({datasetId: 'fresh-data', source:'sample',coverage: 150, inventoryHouseholds:150,fresh: true}),
        } as any);
        const result = await service.analyse();
        expect(service.call).toHaveBeenCalledWith('analyse');
        expect(getDocFromServer).toHaveBeenCalledWith(expect.arrayContaining(['analysisRuns', 'fresh-run']));
        expect(result.coverage).toBe(150);
        expect(service.run()).toBe(result);
        expect(service.analysing()).toBe(false);
    });

    it('blocks duplicate requests and clears busy state on provider failure', async () => {
        let reject!: (error: Error) => void;
        vi.spyOn(service, 'call').mockImplementation(() => new Promise((_, fail) => {reject = fail;}));
        const first = service.analyse();
        expect(service.analysing()).toBe(true);
        await expect(service.analyse()).rejects.toThrow('already running');
        reject(Error('Backend unavailable'));
        await expect(first).rejects.toThrow('Backend unavailable');
        expect(service.analysing()).toBe(false);
        expect(service.run()).toBeNull();
    });

    it('rejects the live regression: a legacy backend returns stale zero-coverage data as a successful refresh', async () => {
        service.dataset.set({source:'sample',id:'sample-old',end:Date.UTC(2026,10,28)});
        const previous={id:'previous-valid-run'};
        service.run.set(previous);
        vi.spyOn(service,'call').mockResolvedValue({id:'stale-run',cached:true});
        vi.mocked(getDocFromServer).mockResolvedValue({
            exists:()=>true,id:'stale-run',data:()=>({source:'unavailable',coverage:0,inventoryHouseholds:150,fresh:false}),
        } as any);
        await expect(service.analyse()).rejects.toThrow('server did not produce fresh household readings');
        expect(service.run()).toBe(previous);
        expect(service.analysing()).toBe(false);
    });

    it('requires usable sample coverage even when the server claims it applied a refresh', async () => {
        vi.spyOn(service,'call').mockResolvedValue({id:'empty-run',datasetId:'new-data',sampleRefreshed:true,monitoringVersion:2});
        vi.mocked(getDocFromServer).mockResolvedValue({
            exists:()=>true,id:'empty-run',data:()=>({datasetId:'new-data',source:'sample',coverage:0,inventoryHouseholds:150,fresh:false}),
        } as any);
        await expect(service.analyse()).rejects.toThrow('Refresh failed');
        expect(service.run()).toBeNull();
    });

    it('preserves measured-data analysis without pretending it generated new readings', async () => {
        service.dataset.set({source:'measured',id:'measured-data'});
        vi.spyOn(service,'call').mockResolvedValue({id:'measured-run',cached:true,sampleRefreshed:false});
        vi.mocked(getDocFromServer).mockResolvedValue({
            exists:()=>true,id:'measured-run',data:()=>({source:'measured',fresh:false,coverage:0}),
        } as any);
        expect((await service.analyse()).cached).toBe(true);
    });

    it('rejects technician refreshes and discards a report if the user signs out', async () => {
        member.set({uid: 'tech', role: 'technician'});
        await expect(service.analyse()).rejects.toThrow('Administrator access');
        member.set({uid: 'admin', role: 'admin'});
        vi.spyOn(service, 'call').mockResolvedValue({id: 'fresh-run'});
        vi.mocked(getDocFromServer).mockImplementation(async () => {
            member.set(null);
            return {exists: () => true, id: 'fresh-run', data: () => ({coverage: 150})} as any;
        });
        await expect(service.analyse()).rejects.toThrow('account changed');
        expect(service.run()).toBeNull();
    });
});
