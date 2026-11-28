import {
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';

export type MetricTone =
  | 'neutral'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

@Component({
  selector: 'app-metric-card',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './metric-card.html',
  styleUrl: './metric-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetricCard {
  readonly label = input.required<string>();
  readonly value = input<number | string | null>(null);
  readonly unit = input('');
  readonly description = input('');
  readonly tone = input<MetricTone>('neutral');
  readonly badge = input('');
  readonly digitsInfo = input('1.2-2');

  // Optional SVG path for the card icon.
  readonly iconPath = input(
    'M4 19V9m8 10V5m8 14v-7',
  );

  isNumber(value: number | string | null): value is number {
    return typeof value === 'number';
  }
}