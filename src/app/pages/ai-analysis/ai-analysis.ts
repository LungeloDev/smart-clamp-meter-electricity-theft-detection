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
import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

import { firestore, functions } from '../../core/firebase';
import { AuthService } from '../../core/auth.service';
import { DataService, type Meter } from '../../core/data.service';

interface Finding {
  candidateId: string;
  assessment: string;
  priority: string;
  evidenceIds: string[];
  actions: string[];
}

interface Candidate {
  id: string;
  title: string;
  type: string;
  meterId?: string | null;
  checkpointId?: string | null;
}

interface SavedRun {
  id: string;
  status: string;
  startedAt: number;
  completedAt?: number;
  source: string;
  coverage: number;
  fresh: boolean;
  aiStatus: string;
  aiError?: string | null;
  datasetEnd?: number | null;
  thresholds?: { staleMinutes?: number };
  candidates: Candidate[];
  findings: Finding[];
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
    :host { display: block; }
    .analysis-metrics {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
      margin: 20px 0;
    }
    .analysis-metric {
      padding: 20px;
      border: 1px solid #dce7e0;
      border-radius: 14px;
      background: #fff;
    }
    .analysis-metric span {
      display: block;
      color: #61776b;
      font-size: 13px;
      line-height: 1.5;
    }
    .analysis-metric strong {
      display: block;
      margin-top: 12px;
      font-size: 30px;
    }
    .reading-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      padding: 20px;
      margin-bottom: 20px;
      border: 1px solid #dce7e0;
      border-radius: 14px;
      background: #f0faf5;
    }
    .reading-banner p { margin: 8px 0 0; }
    .feedback {
      padding: 16px;
      border-radius: 12px;
      margin: 16px 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .feedback.error {
      color: #943b22;
      border: 1px solid #efc8b7;
      background: #fff5ee;
    }
    .feedback.success {
      color: #116044;
      border: 1px solid #bce2cc;
      background: #effaf3;
    }
    .saved-finding {
      padding: 20px 0;
      border-top: 1px solid #e4ece7;
    }
    .saved-finding h3 { margin: 8px 0; }
    .saved-finding p { line-height: 1.7; }
    .finding-priority {
      color: #61776b;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: .08em;
    }
    .data-chat { margin-top: 24px; }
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
    .chat-sources, .chat-prompts {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .chat-sources a, .chat-prompts button {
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
    .chat-meta, .chat-hint {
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
    button:disabled { opacity: .55; cursor: wait; }
    @media (max-width: 850px) {
      .analysis-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 600px) {
      .reading-banner { flex-direction: column; align-items: stretch; }
      .chat-message { max-width: 100%; }
      .analysis-metrics { gap: 10px; }
      .analysis-metric { padding: 14px; }
    }
    @media print {
      .chat-form, .chat-prompts, .header-actions { display: none; }
      .chat-log { max-height: none; overflow: visible; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiAnalysis {
  readonly auth = inject(AuthService);
  readonly data = inject(DataService);

  readonly analysisPending = signal(false);
  readonly analysisError = signal('');
  readonly analysisSuccess = signal('');
  private readonly loadedRun = signal<SavedRun | null>(null);
  private operationGeneration = 0;

  readonly report = computed<SavedRun | null>(() => {
    const loaded = this.loadedRun();
    const live = this.data.run() as SavedRun | null;

    if (!loaded) return live;
    if (!live) return loaded;

    return (live.completedAt ?? live.startedAt ?? 0) >
      (loaded.completedAt ?? loaded.startedAt ?? 0)
      ? live
      : loaded;
  });

  readonly datasetEnd = computed(
    () => Number(this.data.dataset()?.end ?? 0),
  );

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
    { action: string; message: string; conversationId: string },
    ChatReply
  >(functions, 'api', { timeout: 305000 });

  constructor() {
    effect(() => {
      const uid = this.auth.member()?.uid;
      const role = this.auth.member()?.role;

      // Reset requests and private page state when identity changes.
      void uid;
      void role;
      this.operationGeneration++;
      this.loadedRun.set(null);
      this.analysisPending.set(false);
      this.analysisError.set('');
      this.analysisSuccess.set('');
      this.clearChat();
    });
  }

  async generateAnalysis(): Promise<void> {
    if (this.analysisPending()) return;

    if (this.auth.member()?.role !== 'admin') {
      this.analysisError.set('An administrator must run monitoring.');
      return;
    }

    const generation = this.operationGeneration;
    const requestStartedAt = Date.now();

    this.analysisPending.set(true);
    this.analysisError.set('');
    this.analysisSuccess.set('');

    try {
      // The updated backend refreshes sample readings before analysing.
      const response = await this.data.call('analyse');

      if (generation !== this.operationGeneration) return;

      const id = response?.id;

      if (
        typeof id !== 'string' ||
        !id ||
        id.includes('/')
      ) {
        throw new Error('The backend did not return a valid analysis ID.');
      }

      // Read the exact run from the server, bypassing listener/cache timing.
      const [runSnapshot, datasetSnapshot] = await Promise.all([
        getDocFromServer(doc(firestore, 'analysisRuns', id)),
        getDocFromServer(doc(firestore, 'settings', 'dataset')),
      ]);

      if (generation !== this.operationGeneration) return;

      if (!runSnapshot.exists()) {
        throw new Error('The returned analysis was not saved in Firestore.');
      }

      const saved = {
        ...runSnapshot.data(),
        id: runSnapshot.id,
      } as SavedRun;

      const dataset = datasetSnapshot.data();

      // Show the saved result even if subsequent refresh verification fails.
      this.loadedRun.set(saved);

      if (saved.status !== 'complete') {
        throw new Error('The saved monitoring run did not complete.');
      }

      if (dataset?.['source'] === 'sample') {
        const end = Number(dataset['end']);
        const analysisTime = Number(saved.startedAt);
        const staleMinutes =
          Number(saved.thresholds?.staleMinutes ?? 90);

        if (
          !Number.isFinite(end) ||
          !Number.isFinite(analysisTime) ||
          !Number.isFinite(staleMinutes) ||
          staleMinutes <= 0
        ) {
          throw new Error('Saved dataset freshness metadata is invalid.');
        }

        // Freshness is relative to the saved server run, not the
        // browser clock. The timestamp may remain unchanged within
        // the same 15-minute measurement interval.
        const ageAtAnalysis = analysisTime - end;

        if (
          saved.fresh !== true ||
          ageAtAnalysis < 0 ||
          ageAtAnalysis > staleMinutes * 60000
        ) {
          throw new Error(
            'Monitoring completed, but the saved sample readings are stale. ' +
            'Deploy the updated monitoring backend.',
          );
        }

        if (
          typeof saved.datasetEnd === 'number' &&
          saved.datasetEnd !== end
        ) {
          throw new Error(
            'The saved analysis and dataset refer to different reading windows. ' +
            'Please run analysis again.',
          );
        }

        const meters = await getDocsFromServer(
          collection(firestore, 'meters'),
        );

        if (generation !== this.operationGeneration) return;

        const consistent =
          meters.size === 150 &&
          meters.docs.every(meter => {
            const value = meter.data();
            return value['source'] === 'sample' &&
              value['at'] === end;
          });

        if (!consistent) {
          throw new Error(
            'The saved dataset and the 150 household readings are not aligned. ' +
            'Please inspect the backend refresh logs.',
          );
        }

        this.data.meters.set(
          meters.docs.map(meter => ({
            ...meter.data(),
            id: meter.id,
          })) as Meter[],
        );
      }

      this.data.run.set(saved);

      this.analysisSuccess.set(
        saved.aiStatus === 'complete'
          ? 'Readings verified. Analysis and AI findings loaded successfully.'
          : saved.aiStatus === 'failed'
            ? 'Readings verified and threshold analysis completed. ' +
            'The AI review failed; see the message below.'
            : 'Readings verified. Monitoring results loaded successfully.',
      );

      console.info('[GridWatch] Analysis verified', {
        runId: id,
        cached: response?.cached === true,
        datasetEnd: dataset?.['end'] ?? null,
        coverage: saved.coverage,
        aiStatus: saved.aiStatus,
        elapsedMs: Date.now() - requestStartedAt,
      });
    } catch (error: unknown) {
      if (generation !== this.operationGeneration) return;

      const failure = error as { code?: string; message?: string };

      console.error('[GridWatch] Refresh or verification failed', {
        code: failure.code ?? null,
        message: failure.message ?? 'Unknown failure',
      });

      this.analysisError.set(
        failure.message ??
        'The refresh could not be verified. Please retry.',
      );
    } finally {
      if (generation === this.operationGeneration) {
        this.analysisPending.set(false);
      }
    }
  }

  refreshReadings(): Promise<void> {
    return this.generateAnalysis();
  }

  findingTitle(finding: Finding): string {
    return this.report()?.candidates?.find(
      candidate => candidate.id === finding.candidateId,
    )?.title ?? finding.candidateId;
  }

  actionLabel(action: string): string {
    const labels: Record<string, string> = {
      check_meter: 'Check the meter and its configuration.',
      inspect_checkpoint: 'Inspect the distribution checkpoint.',
      restore_telemetry: 'Restore telemetry and confirm connectivity.',
      compare_intervals: 'Compare measurements from the same intervals.',
      review_baseline: 'Review historical consumption patterns.',
    };

    return labels[action] ?? action;
  }

  clearAnalysis(): void {
    this.analysisError.set('');
    this.analysisSuccess.set('');
    // Persistent saved evidence remains available.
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
    if (!value) return 'Unavailable';

    return new Date(value).toLocaleString('en-ZA', {
      timeZone: 'Africa/Johannesburg',
    }) + ' SAST';
  }

  async sendChat(prompt?: string): Promise<void> {
    const question = (prompt ?? this.chatQuestion).trim();

    if (!question || this.chatPending()) return;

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

      if (generation !== this.chatGeneration) return;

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
      if (generation !== this.chatGeneration) return;

      const failure = error as { code?: string; message?: string };

      console.error('[GridWatch] Chat failed', {
        code: failure.code ?? null,
        message: failure.message ?? 'Unknown failure',
      });

      this.chatError.set(
        failure.message ?? 'The reply could not be received. Please retry.',
      );
      this.chatQuestion = question;
    } finally {
      if (generation === this.chatGeneration) {
        this.chatPending.set(false);
      }
    }
  }
}