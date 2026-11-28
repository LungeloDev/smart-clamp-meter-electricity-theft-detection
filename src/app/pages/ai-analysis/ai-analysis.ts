import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { httpsCallable } from 'firebase/functions';

import { functions } from '../../core/firebase';
import { AuthService } from '../../core/auth.service';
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

interface ChatSource {
  id: string;
  label: string;
  route: string;
}

interface ChatReply {
  answer: string;
  sources: ChatSource[];
  coverage: number;
  answeredAt: number;
  historyReset: boolean;
}

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  reply?: ChatReply;
}

@Component({
  selector: 'app-ai-analysis',
  standalone: true,
  imports: [DecimalPipe, FormsModule, RouterLink],
  templateUrl: './ai-analysis.html',
  styleUrls: [
    '../../shared/page.css',
    './ai-analysis.css',
  ],
  styles: [`
    .data-chat {
      margin-top: 24px;
    }

    .chat-log {
      display: grid;
      gap: 16px;
      max-height: 520px;
      overflow: auto;
      padding: 8px 0 20px;
    }

    .chat-message {
      max-width: 92%;
      padding: 16px;
      border: 1px solid #dce7e0;
      border-radius: 14px;
      background: #f4f8f5;
    }

    .chat-message.user {
      justify-self: end;
      background: #0c4835;
      color: white;
      border-color: #0c4835;
    }

    .chat-speaker {
      font-size: 12px;
      font-weight: 700;
      margin: 0 0 8px;
    }

    .chat-text {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font-size: 14px;
      line-height: 1.75;
    }

    .chat-sources,
    .chat-prompts {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }

    .chat-sources a,
    .chat-prompts button {
      padding: 8px 10px;
      border: 1px solid #ccdfd3;
      border-radius: 8px;
      background: white;
      color: #166044;
      font: inherit;
      font-size: 12px;
      text-align: left;
      cursor: pointer;
    }

    .chat-meta,
    .chat-hint {
      color: #61776b;
      font-size: 12px;
      line-height: 1.6;
      margin: 12px 0 0;
    }

    .chat-form {
      display: grid;
      gap: 10px;
      margin-top: 20px;
    }

    .chat-form label {
      font-weight: 650;
      font-size: 13px;
    }

    .chat-form textarea {
      box-sizing: border-box;
      width: 100%;
      min-height: 100px;
      resize: vertical;
      padding: 14px;
      border: 1px solid #bfd4c7;
      border-radius: 10px;
      background: white;
      color: #17372d;
      font: inherit;
      line-height: 1.6;
    }

    .chat-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    .chat-footer .chat-hint {
      margin: 0;
    }

    .chat-error {
      color: #9a3424;
      background: #fff4f0;
      border: 1px solid #f0c7bd;
      border-radius: 10px;
      padding: 12px;
      margin-top: 16px;
      font-size: 13px;
    }

    .chat-thinking {
      color: #047857;
      font-size: 14px;
    }

    .data-chat button:disabled {
      opacity: .5;
      cursor: default;
    }

    @media (max-width: 640px) {
      .chat-footer {
        flex-direction: column;
        align-items: stretch;
      }

      .chat-message {
        max-width: 100%;
      }
    }

    @media print {
      .chat-form,
      .chat-prompts {
        display: none;
      }

      .chat-log {
        max-height: none;
        overflow: visible;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiAnalysis {
  readonly simulation = inject(SimulationService);
  readonly auth = inject(AuthService);

  readonly report = signal<AnalysisReport | null>(null);

  readonly chatMessages = signal<ChatMessage[]>([]);
  readonly chatPending = signal(false);
  readonly chatError = signal('');

  chatQuestion = '';

  readonly chatPrompts = [
    'Summarise the household readings and missing telemetry.',
    'Which households have the highest recent consumption peaks?',
    'What investigation checks do my accessible incidents need?',
  ];

  private conversationId = '';
  private chatGeneration = 0;
  private messageId = 0;

  private readonly chatApi = httpsCallable<
    {
      action: string;
      message: string;
      conversationId: string;
    },
    ChatReply
  >(functions, 'api', { timeout: 305000 });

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

  constructor() {
    effect(() => {
      this.auth.member()?.uid;
      this.auth.member()?.role;
      this.clearChat();
    });
  }

  clearChat(): void {
    this.chatGeneration++;
    this.conversationId = '';
    this.chatMessages.set([]);
    this.chatError.set('');
    this.chatPending.set(false);
    this.chatQuestion = '';
  }

  sourcePath(source: ChatSource): string {
    return source.route.split('?')[0];
  }

  sourceParams(source: ChatSource): Record<string, string> | null {
    const query = source.route.split('?')[1];

    return query
      ? Object.fromEntries(new URLSearchParams(query))
      : null;
  }

  chatTime(value: number): string {
    return new Date(value).toLocaleString('en-ZA', {
      timeZone: 'Africa/Johannesburg',
    }) + ' SAST';
  }

  async sendChat(prompt?: string): Promise<void> {
    const question = (prompt ?? this.chatQuestion).trim();

    if (!question || this.chatPending()) {
      return;
    }

    if (question.length > 2000) {
      this.chatError.set('Keep your question under 2,000 characters.');
      return;
    }

    if (!this.auth.member()) {
      this.chatError.set('Please sign in to use AI chat.');
      return;
    }

    if (!this.conversationId) {
      this.conversationId = crypto.randomUUID();
    }

    const generation = this.chatGeneration;

    const message: ChatMessage = {
      id: ++this.messageId,
      role: 'user',
      text: question,
    };

    this.chatMessages.update(messages => [...messages, message]);
    this.chatPending.set(true);
    this.chatError.set('');
    this.chatQuestion = '';

    try {
      const { data } = await this.chatApi({
        action: 'chat',
        message: question,
        conversationId: this.conversationId,
      });

      if (generation !== this.chatGeneration) {
        return;
      }

      if (data.historyReset) {
        this.chatMessages.set([message]);
      }

      this.chatMessages.update(messages => [
        ...messages,
        {
          id: ++this.messageId,
          role: 'assistant',
          text: data.answer,
          reply: data,
        },
      ]);
    } catch (error: unknown) {
      if (generation !== this.chatGeneration) {
        return;
      }

      const failure = error as {
        code?: string;
        message?: string;
      };

      const knownErrors = [
        'functions/permission-denied',
        'functions/failed-precondition',
        'functions/resource-exhausted',
        'functions/invalid-argument',
        'functions/unavailable',
      ];

      this.chatError.set(
        knownErrors.includes(failure.code ?? '')
          ? failure.message ?? 'AI chat is unavailable.'
          : 'The reply could not be received. Please retry your question.',
      );

      this.chatQuestion = question;
    } finally {
      if (generation === this.chatGeneration) {
        this.chatPending.set(false);
      }
    }
  }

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
      meter => meter.status === 'offline',
    );

    const underReportingMeters = snapshot.readings.filter(
      meter =>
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
      .map(part => part.toString().padStart(2, '0'))
      .join(':');
  }
}