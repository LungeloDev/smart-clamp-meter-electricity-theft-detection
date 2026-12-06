import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { MonitoringControls } from '../monitoring-controls/monitoring-controls';
@Component({selector:'app-shell',standalone:true,imports:[RouterLink,RouterLinkActive,RouterOutlet,MonitoringControls],templateUrl:'./app-shell.html',styleUrl:'./app-shell.css',changeDetection:ChangeDetectionStrategy.OnPush,host:{'(document:keydown.escape)':'closeMenu()'}})
export class AppShell {
 readonly auth=inject(AuthService);readonly data=inject(DataService);private readonly router=inject(Router);
 readonly mobileMenuOpen=signal(false);
 readonly navigation=[{label:'Dashboard',route:'/dashboard'},{label:'Network',route:'/network'},{label:'Households & meters',route:'/meters'},{label:'Alerts',route:'/alerts'},{label:'Investigations',route:'/incidents'},{label:'AI analysis',route:'/analysis'},{label:'Reports',route:'/reports'}];
 constructor(){effect(()=>{if(!this.auth.member())void this.router.navigateByUrl('/login');});}
 toggleMenu(){this.mobileMenuOpen.update(v=>!v);}
 closeMenu(){this.mobileMenuOpen.set(false);}
 async logout(){await this.auth.logout();await this.router.navigateByUrl('/login');}
}
