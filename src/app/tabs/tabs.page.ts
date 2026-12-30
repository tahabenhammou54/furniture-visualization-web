import { Component, EnvironmentInjector, inject, signal } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  homeOutline, home,
  timeOutline, time,
  personOutline, person,
  settingsOutline, settings,
  cubeOutline, cube,
  layersOutline, statsChartOutline,
} from 'ionicons/icons';
import { filter } from 'rxjs/operators';
import { TranslatePipe } from '../pipes/translate.pipe';
import { AuthService } from '../services/auth.service';
import { AuthModalComponent } from '../components/auth-modal/auth-modal.component';
import { PromoPopupComponent } from '../components/promo-popup/promo-popup.component';

const TAB_ROUTES = ['/tabs/home', '/tabs/history', '/tabs/profile', '/tabs/settings', '/tabs/admin'];

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, TranslatePipe, AuthModalComponent, PromoPopupComponent],
})
export class TabsPage {
  public environmentInjector = inject(EnvironmentInjector);
  public auth = inject(AuthService);

  hideTabBar = signal(false);

  constructor() {
    addIcons({
      homeOutline, home,
      timeOutline, time,
      personOutline, person,
      settingsOutline, settings,
      cubeOutline, cube,
      layersOutline, statsChartOutline,
    });

    const router = inject(Router);
    router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => {
        const url = (e as NavigationEnd).urlAfterRedirects;
        this.hideTabBar.set(!TAB_ROUTES.some((r) => url === r));
      });
  }
}
