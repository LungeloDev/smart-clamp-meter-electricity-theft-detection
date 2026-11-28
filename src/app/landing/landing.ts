import {
  ChangeDetectionStrategy,
  Component,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

interface PlatformFeature {
  readonly title: string;
  readonly description: string;
  readonly route: string;
  readonly icon: string;
  readonly category: string;
}

interface ProjectStep {
  readonly number: string;
  readonly title: string;
  readonly description: string;
}

interface ResearchPoint {
  readonly title: string;
  readonly description: string;
}

interface FrequentlyAskedQuestion {
  readonly question: string;
  readonly answer: string;
}

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Landing {
  readonly currentYear = new Date().getFullYear();
  readonly mobileMenuOpen = signal(false);

  readonly projectHighlights = [
    {
      value: '03',
      label: 'Measurement layers',
      description: 'Transformer, checkpoint and household.',
    },
    {
      value: '04',
      label: 'Network scenarios',
      description: 'Explore balanced and abnormal conditions.',
    },
    {
      value: '06',
      label: 'Workspace views',
      description: 'From network overview to scenario analysis.',
    },
  ] as const;

  readonly steps: readonly ProjectStep[] = [
    {
      number: '01',
      title: 'Understand the network',
      description:
        'Represent the relationship between a transformer, a ' +
        'distribution checkpoint and connected household meters.',
    },
    {
      number: '02',
      title: 'Compare the measurements',
      description:
        'Compare transformer supply with reported consumption, ' +
        'allowing for the model’s expected technical losses.',
    },
    {
      number: '03',
      title: 'Identify what needs attention',
      description:
        'Distinguish reporting differences from missing telemetry, ' +
        'then inspect the affected network or meter.',
    },
    {
      number: '04',
      title: 'Explain the findings',
      description:
        'Bring the evidence together in a scenario summary with ' +
        'suggested checks for further investigation.',
    },
  ];

  readonly features: readonly PlatformFeature[] = [
    {
      title: 'Network dashboard',
      category: 'Overview',
      route: '/dashboard',
      icon:
        'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
      description:
        'See transformer supply, reported consumption, expected ' +
        'technical losses and unexplained differences in one place.',
    },
    {
      title: 'Network exploration',
      category: 'Topology',
      route: '/network',
      icon:
        'M9 3h6v6H9ZM2 16h6v6H2ZM16 16h6v6h-6ZM12 9v4M5 16v-3h14v3',
      description:
        'Follow the connections between the transformer, ' +
        'distribution checkpoint and individual household meters.',
    },
    {
      title: 'Connected meters',
      category: 'Visibility',
      route: '/meters',
      icon:
        'M5 3h14v18H5ZM8 6h8v6H8ZM9 16h6',
      description:
        'Search the meter inventory and compare reporting ' +
        'status, household loads and current readings.',
    },
    {
      title: 'Meter investigation',
      category: 'Detail',
      route: '/meters/EKM-100001',
      icon:
        'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 6 6M7 10h6M10 7v6',
      description:
        'Inspect an individual meter’s reading history, ' +
        'reporting difference, connection details and alerts.',
    },
    {
      title: 'Alerts and review',
      category: 'Monitoring',
      route: '/alerts',
      icon:
        'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
      description:
        'Review calculated anomalies and communication ' +
        'interruptions, and acknowledge conditions you have assessed.',
    },
    {
      title: 'Scenario analysis',
      category: 'Explanation',
      route: '/analysis',
      icon:
        'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
      description:
        'Generate a rule-based explanation of the current ' +
        'snapshot, its supporting evidence and suggested checks.',
    },
  ];

  readonly scenarios = [
    {
      number: '01',
      title: 'Normal consumption',
      description:
        'Establish a baseline where household readings reconcile ' +
        'with supply after expected technical losses.',
      label: 'Balanced network',
    },
    {
      number: '02',
      title: 'Meter under-reporting',
      description:
        'Explore how a meter reporting below its simulated ' +
        'actual load affects the overall network balance.',
      label: 'Reporting discrepancy',
    },
    {
      number: '03',
      title: 'Unmetered connection',
      description:
        'Examine a downstream load that contributes to supply ' +
        'demand but is absent from registered meter readings.',
      label: 'Unaccounted load',
    },
    {
      number: '04',
      title: 'Communication failure',
      description:
        'Observe how an unavailable meter reading affects ' +
        'network visibility and prevents a complete balance calculation.',
      label: 'Telemetry interruption',
    },
  ] as const;

  readonly researchPoints: readonly ResearchPoint[] = [
    {
      title: 'The research question',
      description:
        'Explore how measurements across electricity distribution ' +
        'networks could support the investigation of illegal connections ' +
        'and their implications for municipal revenue.',
    },
    {
      title: 'The proposed measurement approach',
      description:
        'The Smart Clamp Meter model considers measurements at ' +
        'transformers, distribution checkpoints and customer connections ' +
        'to examine where electricity is accounted for.',
    },
    {
      title: 'The role of this prototype',
      description:
        'Provide a controlled environment for demonstrating the ' +
        'measurement relationships, comparing scenarios and explaining ' +
        'findings before connecting physical measurement devices.',
    },
  ];

  readonly faqs: readonly FrequentlyAskedQuestion[] = [
    {
      question: 'What is GridWatch?',
      answer:
        'GridWatch is an electricity monitoring research prototype. ' +
        'It demonstrates how network-level and household measurements ' +
        'can be compared to understand reported consumption, technical ' +
        'losses and unexplained differences.',
    },
    {
      question: 'Does the current platform connect to physical meters?',
      answer:
        'The current version uses software-generated readings. ' +
        'The network, meter identifiers and scenarios provide a ' +
        'controlled environment for testing the proposed approach.',
    },
    {
      question: 'Does a reporting difference prove an illegal connection?',
      answer:
        'No. A difference identifies something that needs investigation. ' +
        'Measurement accuracy, timing, technical losses, meter configuration ' +
        'and communication problems must also be considered. The simulator ' +
        'knows the configured cause because each scenario is controlled.',
    },
    {
      question: 'How does the platform handle missing readings?',
      answer:
        'A missing reading is treated as unavailable telemetry, not zero ' +
        'consumption. When a household meter is offline, the complete ' +
        'reported total and unexplained-loss calculation are unavailable.',
    },
    {
      question: 'Is an external AI model connected?',
      answer:
        'Not in the current testing version. The analysis workspace ' +
        'generates deterministic, rule-based insights. AI-assisted ' +
        'interpretation is a future development direction.',
    },
    {
      question: 'How are technical losses represented?',
      answer:
        'The current simulation assumes technical losses equal to 3% ' +
        'of transformer supply. This is an illustrative model parameter, ' +
        'rather than a measured loss rate for the City of Ekurhuleni.',
    },
  ];

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }
}