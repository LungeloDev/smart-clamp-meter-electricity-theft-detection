import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
@Component({selector:'app-landing',standalone:true,imports:[RouterLink],templateUrl:'./landing.html',changeDetection:ChangeDetectionStrategy.OnPush})
export class Landing {
 readonly currentYear=new Date().getFullYear();readonly menuOpen=signal(false);
 readonly features=[
  {title:'Network visibility',text:'Review transformer and checkpoint supply alongside reported household consumption.'},
  {title:'150-household pilot',text:'Explore a persistent sample dataset with historical readings and clearly identified data sources.'},
  {title:'Incident investigations',text:'Assign technicians, collect findings and maintain an accountable investigation history.'},
  {title:'Threshold monitoring',text:'Review sustained discrepancies, consumption spikes and gaps in telemetry.'},
  {title:'AI-assisted analysis',text:'Use application evidence to prioritise findings and recommend investigation checks.'},
  {title:'Reports and notifications',text:'Keep teams informed through email, filtered incident registers and printable reports.'}
 ];
 readonly steps=[
  {number:'01',title:'Observe',text:'Bring checkpoint and household measurements into a connected operational view.'},
  {number:'02',title:'Assess',text:'Compare aligned readings, expected technical losses and data completeness.'},
  {number:'03',title:'Investigate',text:'Assign a technician and record the evidence behind each suspected incident.'},
  {number:'04',title:'Account',text:'Capture human review, track outcomes and export a clear incident report.'}
 ];
 readonly questions=[
  {q:'Who can access the platform?',a:'Administrators provision accounts and invite administrators or technicians. There is no public account registration.'},
  {q:'Where do the current readings come from?',a:'The current 150-household pilot uses generated sample measurements. Source labels remain visible in the workspace. Physical meter telemetry has not yet been connected.'},
  {q:'Does a consumption spike prove electricity theft?',a:'No. Spikes, reporting discrepancies and communication interruptions are separate conditions. Suspected theft requires investigation and a recorded human review before confirmation.'},
  {q:'How does the AI use the data?',a:'The backend supplies measurement summaries, threshold candidates and incident context. Returned findings must reference supplied evidence. Numerical calculations and access permissions are enforced by the application.'},
  {q:'How often does background monitoring run?',a:'The monitoring job is configured for 00:00, 06:00, 12:00 and 18:00 South African time after the Firebase backend is deployed. Administrators can also run an analysis on demand.'}
 ];
}
