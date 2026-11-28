import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  NetworkNode,
  SimulationService,
} from '../../core/services/simulation.service';

@Component({
  selector: 'app-network-diagram',
  standalone: true,
  imports: [DecimalPipe, RouterLink],
  templateUrl: './network-diagram.html',
  styleUrl: './network-diagram.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkDiagram {
  readonly simulation = inject(SimulationService);

  readonly title = input('Live network');
  readonly showDetails = input(true);
  readonly meterSelected = output<string>();

  readonly nodes = computed(
    () => this.simulation.network().nodes,
  );

  readonly connections = computed(() => {
    const network = this.simulation.network();
    const lookup = new Map(
      network.nodes.map((node) => [node.id, node]),
    );

    return network.connections.flatMap((connection) => {
      const source = lookup.get(connection.sourceId);
      const target = lookup.get(connection.targetId);

      if (!source || !target) {
        return [];
      }

      const startX = source.x * 10;
      const startY = source.y * 6 + 25;
      const endX = target.x * 10;
      const endY = target.y * 6 - 25;
      const middleY = (startY + endY) / 2;

      return [{
        ...connection,
        path:
          `M ${startX} ${startY} ` +
          `V ${middleY} H ${endX} V ${endY}`,
      }];
    });
  });

  selectNode(node: NetworkNode): void {
    if (node.type !== 'meter') {
      return;
    }

    this.simulation.selectMeter(node.id);
    this.meterSelected.emit(node.id);
  }

  nodeTransform(node: NetworkNode): string {
    return `translate(${node.x * 10}, ${node.y * 6})`;
  }

  nodeIcon(node: NetworkNode): string {
    switch (node.type) {
      case 'transformer':
        return 'M2 -15 -9 2H0L-2 16 10 -3H1Z';

      case 'checkpoint':
        return 'M-11 -10H11V10H-11ZM-6 -4H6M-6 3H6';

      case 'unmetered':
        return 'M0 -13 13 11H-13ZM0 -5V2M0 6V7';

      default:
        return 'M-10 -12H10V12H-10ZM-6 -7H6V0H-6ZM-3 6H3';
    }
  }
}