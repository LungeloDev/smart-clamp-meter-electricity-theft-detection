import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
@Component({selector:'app-auth',standalone:true,imports:[FormsModule,RouterLink],templateUrl:'./auth.html',changeDetection:ChangeDetectionStrategy.OnPush})
export class Auth {
 readonly auth=inject(AuthService);private readonly router=inject(Router);private readonly route=inject(ActivatedRoute);
 email='';password='';readonly resetMode=signal(false);readonly busy=signal(false);readonly error=signal('');readonly message=signal('');
 async submit(){
  this.busy.set(true);this.error.set('');this.message.set('');
  try{
   if(this.resetMode()){await this.auth.reset(this.email);this.message.set('If this email has an account, password-reset instructions have been requested.');}
   else{await this.auth.login(this.email,this.password);const path=this.route.snapshot.queryParamMap.get('returnUrl')??'/dashboard';await this.router.navigateByUrl(/^\/(dashboard|network|meters|incidents|alerts|analysis|reports|admin)(\/|\?|$)/.test(path)?path:'/dashboard');}
  }catch(e:any){this.error.set(this.resetMode()?'Unable to request a password reset. Check the email address and connection.':'Sign-in failed. Check your credentials and confirm your administrator has provisioned your account.');}
  finally{this.busy.set(false);}
 }
}
