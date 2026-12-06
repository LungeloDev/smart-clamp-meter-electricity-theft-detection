export interface DemoCheckpoint {
    id: string;
    householdCount: number;
    supplyKw: number;
    reportedKw: number;
    lossKw: number;
    lossEnergyKwh: number;
    completeIntervals: number;
    expectedIntervals: number;
}

/** A separate display sample: never written to meter, incident or analysis records. */
export function createDashboardDemo() {
    const networks: DemoCheckpoint[] = ['CP-001', 'CP-002', 'CP-003'].map((id, index) => {
        const householdCount = 50;
        const baselineKw = householdCount * (0.4 + Math.random() * 1.4);
        const lossFraction = [0.01, 0.08, 0.03][index] + Math.random() * 0.04;
        const intervals = Array.from({ length: 24 }, () => {
            const supplyKw = baselineKw * (0.85 + Math.random() * 0.3);
            const lossKw = supplyKw * lossFraction;
            return { supplyKw, reportedKw: supplyKw * 0.97 - lossKw, lossKw };
        });

        return {
            id,
            householdCount,
            ...intervals[intervals.length - 1],
            // Integrate all 24 quarter-hour values, rather than extrapolating the last one.
            lossEnergyKwh: intervals.reduce((sum, interval) => sum + interval.lossKw * 0.25, 0),
            completeIntervals: intervals.length,
            expectedIntervals: 24,
        };
    });

    return { generatedAt: Date.now(), networks };
}
