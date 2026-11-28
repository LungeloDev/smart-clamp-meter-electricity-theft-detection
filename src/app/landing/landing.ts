import {
    ChangeDetectionStrategy,
    Component,
    signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
    selector: 'app-landing',
    standalone: true,
    imports: [RouterLink],
    templateUrl: './landing.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Landing {
    readonly currentYear = new Date().getFullYear();
    readonly menuOpen = signal(false);

    readonly features = [
        {
            title: 'Network visibility',
            text:
                'Review transformer and checkpoint supply alongside reported ' +
                'household consumption in one connected workspace.',
        },
        {
            title: 'Household management',
            text:
                'Organise household and meter records, review consumption ' +
                'history and inspect individual connections.',
        },
        {
            title: 'Incident investigations',
            text:
                'Assign technicians, record investigation findings and ' +
                'maintain an accountable history for every incident.',
        },
        {
            title: 'Threshold monitoring',
            text:
                'Identify sustained reporting discrepancies, consumption ' +
                'spikes and gaps in meter communication.',
        },
        {
            title: 'AI-assisted analysis',
            text:
                'Analyse information available within the platform to ' +
                'prioritise findings and recommend investigation checks.',
        },
        {
            title: 'Reports and notifications',
            text:
                'Keep teams informed through email notifications, filtered ' +
                'incident registers and printable investigation reports.',
        },
    ];

    readonly steps = [
        {
            number: '01',
            title: 'Observe',
            text:
                'Bring checkpoint and household readings into a connected ' +
                'operational view.',
        },
        {
            number: '02',
            title: 'Assess',
            text:
                'Compare aligned readings, expected technical losses and ' +
                'data completeness to identify conditions requiring attention.',
        },
        {
            number: '03',
            title: 'Investigate',
            text:
                'Assign a technician and record the inspection findings ' +
                'and supporting evidence for each suspected incident.',
        },
        {
            number: '04',
            title: 'Resolve',
            text:
                'Record review decisions, track investigation outcomes ' +
                'and share a clear incident report.',
        },
    ];

    readonly questions = [
        {
            q: 'Who can access the platform?',
            a:
                'Administrators manage access and invite administrators or ' +
                'technicians. Each user signs in with an account provided ' +
                'by an administrator.',
        },
        {
            q: 'What information can teams review?',
            a:
                'Teams can review household and meter records, reported ' +
                'consumption, checkpoint balances, reading history, alerts ' +
                'and investigation records within their access permissions.',
        },
        {
            q: 'Does a consumption spike prove electricity theft?',
            a:
                'No. Consumption spikes, reporting discrepancies and ' +
                'communication interruptions require different checks. ' +
                'Suspected theft requires investigation and a recorded ' +
                'human review before confirmation.',
        },
        {
            q: 'How does the AI use the data?',
            a:
                'AI reviews the measurement summaries, network balances ' +
                'and incident context available within the platform. ' +
                'It helps prioritise findings and recommend checks, ' +
                'with evidence references supporting the review process.',
        },
        {
            q: 'How often does background monitoring run?',
            a:
                'Background monitoring is scheduled for 00:00, 06:00, ' +
                '12:00 and 18:00 South African time. Administrators ' +
                'can also run an analysis on demand.',
        },
        {
            q: 'How are investigations managed?',
            a:
                'Administrators assign incidents to technicians. ' +
                'Technicians record their findings and submit investigations ' +
                'for review. Administrators assess the evidence, record ' +
                'the outcome and manage case closure.',
        },
    ];
}