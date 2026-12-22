import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  starOutline,
  closeOutline,
  checkmarkOutline,
  arrowForwardOutline,
} from 'ionicons/icons';
import { PromoPopupService } from '../../services/promo-popup.service';

@Component({
  selector: 'app-promo-popup',
  standalone: true,
  imports: [CommonModule, IonIcon],
  templateUrl: './promo-popup.component.html',
})
export class PromoPopupComponent {
  readonly benefits = [
    { text: 'Up to 10 AI designs a day' },
    { text: 'Up to 8 home tours in 3D a month' },
    { text: 'Every design tool and style' },
  ];

  constructor(
    public promo: PromoPopupService,
    private router: Router,
  ) {
    addIcons({ starOutline, closeOutline, checkmarkOutline, arrowForwardOutline });
  }

  goToPricing(): void {
    this.promo.dismiss();
    this.router.navigate(['/tabs/subscription']);
  }

  dismiss(): void {
    this.promo.dismiss();
  }
}
