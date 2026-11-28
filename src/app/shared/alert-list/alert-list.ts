import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  SimulationService,
} from '../../core/services/simulation.service';

@Component({
  selector: 'app-alert-list',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './alert-list.html',
  styleUrl: './alert-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertList {
  readonly simulation = inject(SimulationService);

  readonly title = input('Network alerts');
  readonly showAcknowledged = input(true);
  readonly showViewAll = input(false);
  readonly allowAcknowledgement = input(true);

  // Zero displays all matching alerts.
  readonly limit = input(0);

  readonly matchingAlerts = computed(() =>
    this.showAcknowledged()
      ? this.simulation.alerts()
      : this.simulation.activeAlerts(),
  );

  readonly visibleAlerts = computed(() => {
    const alerts = this.matchingAlerts();
    const limit = Math.floor(this.limit());

    return limit > 0 ? alerts.slice(0, limit) : alerts;
  });

  readonly hiddenCount = computed(
    () => this.matchingAlerts().length - this.visibleAlerts().length,
  );
}