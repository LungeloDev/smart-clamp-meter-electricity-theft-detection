import {
  ChangeDetectionStrategy,
  Component,
  inject,
} from '@angular/core';

import {
  SimulationScenario,
  SimulationService,
} from '../../core/services/simulation.service';

@Component({
  selector: 'app-simulation-controls',
  standalone: true,
  templateUrl: './simulation-controls.html',
  styleUrl: './simulation-controls.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SimulationControls {
  readonly simulation = inject(SimulationService);
  readonly speeds = [1, 5, 10, 30, 60];

  changeScenario(event: Event): void {
    const select = event.target as HTMLSelectElement;

    this.simulation.selectScenario(
      select.value as SimulationScenario,
    );
  }

  changeSpeed(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.simulation.setSpeed(Number(select.value));
  }
}