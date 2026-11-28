import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  SimulationScenario,
  SimulationService,
} from '../../core/services/simulation.service';

interface AnalysisFinding {
  readonly title: string;
  readonly description: string;
  readonly tone: 'success' | 'warning' | 'danger' | 'neutral';
}

interface AnalysisReport {
  readonly scenario: SimulationScenario;
  readonly scenarioName: string;
  readonly elapsedSeconds: number;

  readonly status: 'healthy' | 'warning' | 'incomplete';
  readonly headline: string;
  readonly summary: string;

  readonly supplyKw: number;
  readonly reportedKw: number | null;
  readonly technicalLossKw: number;
  readonly unexplainedLossKw: number | null;
  readonly unexplainedLossPercentage: number | null;

  readonly findings: readonly AnalysisFinding[];
  readonly recommendations: readonly string[];
}

@Component({
  selector: 'app-ai-analysis',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
  ],
  templateUrl: './ai-analysis.html',
  styleUrls: [
    '../../shared/page.css',
    './ai-analysis.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiAnalysis {
  readonly simulation = inject(SimulationService);

  readonly report = signal<AnalysisReport | null>(null);

  readonly reportIsOlder = computed(() => {
    const report = this.report();

    if (!report) {
      return false;
    }

    return (
      report.scenario !== this.simulation.scenario() ||
      report.elapsedSeconds !== this.simulation.elapsedSeconds()
    );
  });

  generateAnalysis(): void {
    const snapshot = this.simulation.snapshot();
    const totals = snapshot.totals;

    const findings: AnalysisFinding[] = [];
    const recommendations: string[] = [];

    let status: AnalysisReport['status'] = 'healthy';
    let headline = 'The simulated network is balanced.';
    let summary =
      'All household meters are reporting. After the expected ' +
      'technical loss is removed, there is no material unexplained difference.';

    findings.push({
      title: 'Expected technical losses',
      description:
        `The model allocates ${totals.technicalLossKw.toFixed(2)} kW ` +
        'to technical losses, equal to 3% of transformer supply.',
      tone: 'neutral',
    });

    const offlineMeters = snapshot.readings.filter(
      (meter) => meter.status === 'offline',
    );

    const underReportingMeters = snapshot.readings.filter(
      (meter) =>
        meter.differenceKw !== null &&
        meter.differenceKw > 0.1,
    );

    if (!totals.telemetryComplete) {
      status = 'incomplete';
      headline = 'Restore telemetry before assessing network losses.';
      summary =
        'At least one meter has no current reading. A complete ' +
        'reported-consumption total cannot be established, so the ' +
        'unexplained-loss calculation is unavailable.';

      for (const meter of offlineMeters) {
        findings.push({
          title: `${meter.meterNumber} is offline`,
          description:
            `${meter.location} has no current reported reading. ` +
            'The simulator still includes its actual load in network supply.',
          tone: 'warning',
        });
      }

      recommendations.push(
        'Inspect meter connectivity and the telemetry collection path.',
        'Restore complete, time-aligned readings before calculating the network balance.',
        'Keep missing readings distinct from genuine zero-consumption readings.',
      );
    } else if ((totals.unexplainedLossKw ?? 0) > 0.1) {
      status = 'warning';
      headline = 'An unexplained power difference is present.';
      summary =
        `The network has ${totals.unexplainedLossKw!.toFixed(2)} kW ` +
        `of unexplained difference, representing ` +
        `${totals.unexplainedLossPercentage!.toFixed(2)}% of transformer supply.`;

      for (const meter of underReportingMeters) {
        findings.push({
          title: `${meter.meterNumber} reports below its simulated load`,
          description:
            `Reported consumption is ${meter.reportedPowerKw!.toFixed(2)} kW ` +
            `against ${meter.actualPowerKw.toFixed(2)} kW of simulated actual ` +
            `consumption, a difference of ${meter.differenceKw!.toFixed(2)} kW.`,
          tone: 'danger',
        });
      }

      if (totals.unmeteredPowerKw > 0) {
        findings.push({
          title: 'The scenario contains an unmetered downstream load',
          description:
            `A simulated ${totals.unmeteredPowerKw.toFixed(2)} kW load ` +
            'appears at the distribution checkpoint but is absent from ' +
            'the registered household meter total.',
          tone: 'danger',
        });
      }

      recommendations.push(
        'Confirm checkpoint and meter readings cover the same measurement interval.',
        'Review meter configuration and measurement accuracy before assigning a cause.',
        'Inspect the downstream network for loads missing from the registered meter inventory.',
      );
    } else {
      findings.push({
        title: 'Household readings reconcile',
        description:
          'Registered meters report their simulated actual loads. ' +
          'There is no additional unmetered load in this scenario.',
        tone: 'success',
      });

      recommendations.push(
        'Use this scenario as the baseline when comparing abnormal conditions.',
        'Switch to under-reporting or an unmetered connection to test imbalance detection.',
        'Switch to communication failure to verify that missing telemetry is handled separately.',
      );
    }

    findings.push({
      title: 'Interpretation of simulator evidence',
      description:
        'Actual household load and unmetered-load values are known ' +
        'because this is a simulation. A real deployment would need ' +
        'independent measurements and investigation to establish a cause.',
      tone: 'neutral',
    });

    this.report.set({
      scenario: snapshot.scenario,
      scenarioName: this.simulation.currentScenario().name,
      elapsedSeconds: snapshot.elapsedSeconds,
      status,
      headline,
      summary,
      supplyKw: totals.transformerSupplyKw,
      reportedKw: totals.reportedConsumptionKw,
      technicalLossKw: totals.technicalLossKw,
      unexplainedLossKw: totals.unexplainedLossKw,
      unexplainedLossPercentage: totals.unexplainedLossPercentage,
      findings,
      recommendations,
    });
  }

  clearAnalysis(): void {
    this.report.set(null);
  }

  formatTime(value: number): string {
    const total = Math.floor(value);

    return [
      Math.floor(total / 3600),
      Math.floor((total % 3600) / 60),
      total % 60,
    ]
      .map((part) => part.toString().padStart(2, '0'))
      .join(':');
  }
}