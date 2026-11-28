import { isPlatformBrowser } from '@angular/common';
import {
    Injectable,
    OnDestroy,
    PLATFORM_ID,
    computed,
    inject,
    signal,
} from '@angular/core';

export type SimulationScenario =
    | 'normal'
    | 'suspected-loss'
    | 'unmetered-connection'
    | 'communication-failure';

export type MeterStatus = 'online' | 'warning' | 'offline';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface ScenarioOption {
    readonly id: SimulationScenario;
    readonly name: string;
    readonly description: string;
}

export interface MeterReading {
    readonly meterNumber: string;
    readonly location: string;
    readonly actualPowerKw: number;

    // null means no current telemetry, not zero consumption.
    readonly reportedPowerKw: number | null;

    readonly differenceKw: number | null;
    readonly status: MeterStatus;
    readonly flagged: boolean;
    readonly elapsedSeconds: number;
}

export interface SimulationTotals {
    readonly actualConsumptionKw: number;
    readonly transformerSupplyKw: number;
    readonly checkpointPowerKw: number;
    readonly technicalLossKw: number;
    readonly unmeteredPowerKw: number;

    // Sum of readings that are currently available.
    readonly availableReportedPowerKw: number;

    // Complete network totals are unavailable when a meter is offline.
    readonly reportedConsumptionKw: number | null;
    readonly unexplainedLossKw: number | null;
    readonly unexplainedLossPercentage: number | null;

    readonly onlineMeterCount: number;
    readonly offlineMeterCount: number;
    readonly flaggedMeterCount: number;
    readonly telemetryComplete: boolean;
}

export interface SimulationSnapshot {
    readonly scenario: SimulationScenario;
    readonly elapsedSeconds: number;
    readonly readings: readonly MeterReading[];
    readonly totals: SimulationTotals;
}

export interface SimulationAlert {
    readonly id: string;
    readonly severity: AlertSeverity;
    readonly title: string;
    readonly message: string;
    readonly meterNumber: string | null;
    readonly acknowledged: boolean;
}

export interface NetworkNode {
    readonly id: string;
    readonly label: string;
    readonly type: 'transformer' | 'checkpoint' | 'meter' | 'unmetered';
    readonly status: MeterStatus;
    readonly powerKw: number | null;
    readonly x: number;
    readonly y: number;
}

export interface NetworkConnection {
    readonly id: string;
    readonly sourceId: string;
    readonly targetId: string;
    readonly status: MeterStatus;
}

export interface SimulationNetwork {
    readonly nodes: readonly NetworkNode[];
    readonly connections: readonly NetworkConnection[];
}

interface MeterDefinition {
    readonly meterNumber: string;
    readonly location: string;
    readonly basePowerKw: number;
}

const METER_DEFINITIONS: readonly MeterDefinition[] = [
    {
        meterNumber: 'EKM-100001',
        location: 'Household 1',
        basePowerKw: 3.8,
    },
    {
        meterNumber: 'EKM-100002',
        location: 'Household 2',
        basePowerKw: 5.2,
    },
    {
        meterNumber: 'EKM-100003',
        location: 'Household 3',
        basePowerKw: 4.6,
    },
    {
        meterNumber: 'EKM-100004',
        location: 'Household 4',
        basePowerKw: 3.1,
    },
];

const TECHNICAL_LOSS_RATE = 0.03;
const MAX_HISTORY_LENGTH = 120;
const UPDATE_INTERVAL_MS = 1000;

@Injectable({
    providedIn: 'root',
})
export class SimulationService implements OnDestroy {
    private readonly platformId = inject(PLATFORM_ID);

    private timer: ReturnType<typeof setInterval> | null = null;

    private readonly runningState = signal(false);
    private readonly speedState = signal(1);
    private readonly selectedMeterState = signal<string | null>(null);

    private readonly acknowledgedAlertIds = signal<ReadonlySet<string>>(
        new Set<string>(),
    );

    private readonly snapshotState = signal<SimulationSnapshot>(
        this.buildSnapshot('normal', 0),
    );

    private readonly historyState = signal<
        readonly SimulationSnapshot[]
    >([this.snapshotState()]);

    readonly technicalLossRate = TECHNICAL_LOSS_RATE;

    readonly scenarios: readonly ScenarioOption[] = [
        {
            id: 'normal',
            name: 'Normal consumption',
            description:
                'All meters report their consumption accurately. Only expected technical losses remain.',
        },
        {
            id: 'suspected-loss',
            name: 'Meter under-reporting',
            description:
                'Meter EKM-100003 reports 45% of its simulated actual consumption.',
        },
        {
            id: 'unmetered-connection',
            name: 'Unmetered connection',
            description:
                'An additional load consumes electricity downstream of the checkpoint without a registered meter.',
        },
        {
            id: 'communication-failure',
            name: 'Communication failure',
            description:
                'Meter EKM-100004 continues consuming electricity but stops sending readings.',
        },
    ];

    readonly isRunning = this.runningState.asReadonly();
    readonly speed = this.speedState.asReadonly();
    readonly selectedMeterNumber = this.selectedMeterState.asReadonly();
    readonly snapshot = this.snapshotState.asReadonly();
    readonly history = this.historyState.asReadonly();

    readonly scenario = computed(() => this.snapshot().scenario);
    readonly selectedScenario = this.scenario;

    readonly currentScenario = computed(
        () => this.scenarios.find((item) => item.id === this.scenario())!,
    );

    readonly elapsedSeconds = computed(
        () => this.snapshot().elapsedSeconds,
    );

    readonly simulationClock = computed(() => {
        const total = Math.floor(this.elapsedSeconds());

        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const seconds = total % 60;

        return [
            hours.toString().padStart(2, '0'),
            minutes.toString().padStart(2, '0'),
            seconds.toString().padStart(2, '0'),
        ].join(':');
    });

    readonly readings = computed(() => this.snapshot().readings);
    readonly meters = this.readings;

    readonly totals = computed(() => this.snapshot().totals);

    readonly actualConsumptionKw = computed(
        () => this.totals().actualConsumptionKw,
    );

    readonly transformerSupplyKw = computed(
        () => this.totals().transformerSupplyKw,
    );

    readonly checkpointPowerKw = computed(
        () => this.totals().checkpointPowerKw,
    );

    readonly technicalLossKw = computed(
        () => this.totals().technicalLossKw,
    );

    readonly reportedConsumptionKw = computed(
        () => this.totals().reportedConsumptionKw,
    );

    readonly unexplainedLossKw = computed(
        () => this.totals().unexplainedLossKw,
    );

    readonly unexplainedLossPercentage = computed(
        () => this.totals().unexplainedLossPercentage,
    );

    readonly telemetryComplete = computed(
        () => this.totals().telemetryComplete,
    );

    readonly selectedMeter = computed(() => {
        const meterNumber = this.selectedMeterNumber();

        return (
            this.readings().find(
                (meter) => meter.meterNumber === meterNumber,
            ) ?? null
        );
    });

    readonly alerts = computed<readonly SimulationAlert[]>(() => {
        const alerts: SimulationAlert[] = [];
        const acknowledged = this.acknowledgedAlertIds();

        for (const meter of this.readings()) {
            if (meter.status === 'offline') {
                const id = `communication-${meter.meterNumber}`;

                alerts.push({
                    id,
                    severity: 'warning',
                    title: 'Meter communication failure',
                    message:
                        `${meter.meterNumber} is not sending readings. ` +
                        'The network loss calculation is unavailable until telemetry returns.',
                    meterNumber: meter.meterNumber,
                    acknowledged: acknowledged.has(id),
                });

                continue;
            }

            if (
                meter.differenceKw !== null &&
                meter.differenceKw > 0.1
            ) {
                const id = `under-reporting-${meter.meterNumber}`;

                alerts.push({
                    id,
                    severity: 'critical',
                    title: 'Simulated meter under-reporting',
                    message:
                        `${meter.meterNumber} reports ` +
                        `${meter.reportedPowerKw!.toFixed(2)} kW against ` +
                        `${meter.actualPowerKw.toFixed(2)} kW of simulated actual consumption.`,
                    meterNumber: meter.meterNumber,
                    acknowledged: acknowledged.has(id),
                });
            }
        }

        if (
            this.scenario() === 'unmetered-connection' &&
            this.totals().unmeteredPowerKw > 0
        ) {
            const id = 'unmetered-connection';

            alerts.push({
                id,
                severity: 'critical',
                title: 'Simulated unmetered connection',
                message:
                    `${this.totals().unmeteredPowerKw.toFixed(2)} kW ` +
                    'is consumed downstream of CP-001 without appearing in registered meter readings.',
                meterNumber: null,
                acknowledged: acknowledged.has(id),
            });
        }

        return alerts;
    });

    readonly activeAlerts = computed(
        () => this.alerts().filter((alert) => !alert.acknowledged),
    );

    readonly network = computed<SimulationNetwork>(() => {
        const totals = this.totals();

        const networkStatus: MeterStatus = !totals.telemetryComplete
            ? 'offline'
            : (totals.unexplainedLossKw ?? 0) > 0.1
                ? 'warning'
                : 'online';

        const nodes: NetworkNode[] = [
            {
                id: 'TRF-001',
                label: 'Transformer TRF-001',
                type: 'transformer',
                status: 'online',
                powerKw: totals.transformerSupplyKw,
                x: 50,
                y: 10,
            },
            {
                id: 'CP-001',
                label: 'Distribution checkpoint CP-001',
                type: 'checkpoint',
                status: networkStatus,
                powerKw: totals.checkpointPowerKw,
                x: 50,
                y: 40,
            },
        ];

        const connections: NetworkConnection[] = [
            {
                id: 'TRF-001-CP-001',
                sourceId: 'TRF-001',
                targetId: 'CP-001',
                status: 'online',
            },
        ];

        this.readings().forEach((meter, index) => {
            nodes.push({
                id: meter.meterNumber,
                label: meter.location,
                type: 'meter',
                status: meter.status,
                powerKw: meter.reportedPowerKw,
                x: 12.5 + index * 25,
                y: 75,
            });

            connections.push({
                id: `CP-001-${meter.meterNumber}`,
                sourceId: 'CP-001',
                targetId: meter.meterNumber,
                status: meter.status,
            });
        });

        if (this.scenario() === 'unmetered-connection') {
            nodes.push({
                id: 'UNMETERED-001',
                label: 'Simulated unmetered load',
                type: 'unmetered',
                status: 'warning',
                powerKw: totals.unmeteredPowerKw,
                x: 50,
                y: 95,
            });

            connections.push({
                id: 'CP-001-UNMETERED-001',
                sourceId: 'CP-001',
                targetId: 'UNMETERED-001',
                status: 'warning',
            });
        }

        return { nodes, connections };
    });

    startSimulation(): void {
        if (
            !isPlatformBrowser(this.platformId) ||
            this.timer !== null
        ) {
            return;
        }

        this.runningState.set(true);

        this.timer = setInterval(() => {
            this.advanceSimulation();
        }, UPDATE_INTERVAL_MS);
    }

    pauseSimulation(): void {
        if (this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }

        this.runningState.set(false);
    }

    toggleSimulation(): void {
        if (this.isRunning()) {
            this.pauseSimulation();
        } else {
            this.startSimulation();
        }
    }

    resetSimulation(): void {
        this.pauseSimulation();
        this.resetState(this.scenario());
    }

    selectScenario(
        scenario: SimulationScenario | 'meter-under-reporting',
    ): void {
        const normalized: SimulationScenario =
            scenario === 'meter-under-reporting'
                ? 'suspected-loss'
                : scenario;

        if (!this.scenarios.some((item) => item.id === normalized)) {
            throw new Error(`Unknown simulation scenario: ${scenario}`);
        }

        this.pauseSimulation();
        this.resetState(normalized);
    }

    setSpeed(speed: number): void {
        if (
            !Number.isFinite(speed) ||
            speed < 1 ||
            speed > 60
        ) {
            throw new Error(
                'Simulation speed must be between 1 and 60.',
            );
        }

        this.speedState.set(speed);
    }

    selectMeter(meterNumber: string | null): void {
        if (
            meterNumber !== null &&
            !METER_DEFINITIONS.some(
                (meter) => meter.meterNumber === meterNumber,
            )
        ) {
            throw new Error(`Unknown meter: ${meterNumber}`);
        }

        this.selectedMeterState.set(meterNumber);
    }

    getMeter(meterNumber: string): MeterReading | null {
        return (
            this.readings().find(
                (meter) => meter.meterNumber === meterNumber,
            ) ?? null
        );
    }

    getMeterHistory(
        meterNumber: string,
    ): readonly MeterReading[] {
        return this.history().flatMap((snapshot) => {
            const reading = snapshot.readings.find(
                (meter) => meter.meterNumber === meterNumber,
            );

            return reading ? [reading] : [];
        });
    }

    acknowledgeAlert(alertId: string): void {
        if (!this.alerts().some((alert) => alert.id === alertId)) {
            return;
        }

        this.acknowledgedAlertIds.update((current) => {
            const next = new Set(current);
            next.add(alertId);
            return next;
        });
    }

    acknowledgeAllAlerts(): void {
        this.acknowledgedAlertIds.set(
            new Set(this.alerts().map((alert) => alert.id)),
        );
    }

    stepSimulation(): void {
        if (!this.isRunning()) {
            this.advanceSimulation();
        }
    }

    ngOnDestroy(): void {
        this.pauseSimulation();
    }

    private advanceSimulation(): void {
        const current = this.snapshot();

        const next = this.buildSnapshot(
            current.scenario,
            current.elapsedSeconds + this.speed(),
        );

        this.snapshotState.set(next);

        this.historyState.update((history) =>
            [...history, next].slice(-MAX_HISTORY_LENGTH),
        );
    }

    private resetState(scenario: SimulationScenario): void {
        const initial = this.buildSnapshot(scenario, 0);

        this.acknowledgedAlertIds.set(new Set<string>());
        this.snapshotState.set(initial);
        this.historyState.set([initial]);
    }

    private buildSnapshot(
        scenario: SimulationScenario,
        elapsedSeconds: number,
    ): SimulationSnapshot {
        const readings: MeterReading[] = METER_DEFINITIONS.map(
            (definition, index) => {
                // Smooth, repeatable variation around the baseline load.
                // At time zero, all meters start at their exact baseline.
                const variation =
                    1 +
                    0.08 *
                    Math.sin(elapsedSeconds / 12 + index) *
                    Math.sin(elapsedSeconds / 20);

                const actualPowerKw =
                    definition.basePowerKw * variation;

                const underReporting =
                    scenario === 'suspected-loss' && index === 2;

                const offline =
                    scenario === 'communication-failure' && index === 3;

                const reportedPowerKw = offline
                    ? null
                    : actualPowerKw * (underReporting ? 0.45 : 1);

                const differenceKw =
                    reportedPowerKw === null
                        ? null
                        : Math.max(0, actualPowerKw - reportedPowerKw);

                return {
                    meterNumber: definition.meterNumber,
                    location: definition.location,
                    actualPowerKw,
                    reportedPowerKw,
                    differenceKw,
                    status: offline
                        ? 'offline'
                        : underReporting
                            ? 'warning'
                            : 'online',
                    flagged: underReporting,
                    elapsedSeconds,
                };
            },
        );

        const registeredConsumptionKw = readings.reduce(
            (sum, meter) => sum + meter.actualPowerKw,
            0,
        );

        const unmeteredPowerKw =
            scenario === 'unmetered-connection'
                ? 2.8 * (1 + 0.05 * Math.sin(elapsedSeconds / 15))
                : 0;

        const actualConsumptionKw =
            registeredConsumptionKw + unmeteredPowerKw;

        // Expected technical losses are 3% of transformer supply.
        const transformerSupplyKw =
            actualConsumptionKw / (1 - TECHNICAL_LOSS_RATE);

        const technicalLossKw =
            transformerSupplyKw * TECHNICAL_LOSS_RATE;

        const checkpointPowerKw =
            transformerSupplyKw - technicalLossKw;

        const availableReportedPowerKw = readings.reduce(
            (sum, meter) => sum + (meter.reportedPowerKw ?? 0),
            0,
        );

        const offlineMeterCount = readings.filter(
            (meter) => meter.status === 'offline',
        ).length;

        const telemetryComplete = offlineMeterCount === 0;

        const reportedConsumptionKw = telemetryComplete
            ? availableReportedPowerKw
            : null;

        const rawUnexplainedLossKw =
            reportedConsumptionKw === null
                ? null
                : Math.max(
                    0,
                    transformerSupplyKw -
                    technicalLossKw -
                    reportedConsumptionKw,
                );

        // Remove floating-point residue in the normal scenario.
        const unexplainedLossKw =
            rawUnexplainedLossKw === null
                ? null
                : rawUnexplainedLossKw < 0.000001
                    ? 0
                    : rawUnexplainedLossKw;

        const unexplainedLossPercentage =
            unexplainedLossKw === null
                ? null
                : transformerSupplyKw > 0
                    ? (unexplainedLossKw / transformerSupplyKw) * 100
                    : 0;

        return {
            scenario,
            elapsedSeconds,
            readings,
            totals: {
                actualConsumptionKw,
                transformerSupplyKw,
                checkpointPowerKw,
                technicalLossKw,
                unmeteredPowerKw,
                availableReportedPowerKw,
                reportedConsumptionKw,
                unexplainedLossKw,
                unexplainedLossPercentage,
                onlineMeterCount: readings.length - offlineMeterCount,
                offlineMeterCount,
                flaggedMeterCount: readings.filter(
                    (meter) => meter.flagged,
                ).length,
                telemetryComplete,
            },
        };
    }
}