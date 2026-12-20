import { AfterViewInit, Component, DestroyRef, ElementRef, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Location } from '@angular/common';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  documentTextOutline,
  personOutline,
  cardOutline,
  imageOutline,
  shieldCheckmarkOutline,
  alertCircleOutline,
  refreshOutline,
  mailOutline,
  banOutline,
} from 'ionicons/icons';
import { I18nService } from '../services/i18n.service';

@Component({
  selector: 'app-terms',
  standalone: true,
  imports: [IonContent, IonIcon],
  templateUrl: './terms.page.html',
  styleUrls: ['./terms.page.scss'],
})
export class TermsPage implements AfterViewInit {
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly prohibitedItems = computed(() => [
    this.i18n.t('terms.prohibited_1'),
    this.i18n.t('terms.prohibited_2'),
    this.i18n.t('terms.prohibited_3'),
    this.i18n.t('terms.prohibited_4'),
    this.i18n.t('terms.prohibited_5'),
    this.i18n.t('terms.prohibited_6'),
    this.i18n.t('terms.prohibited_7'),
    this.i18n.t('terms.prohibited_8'),
  ]);

  constructor(public i18n: I18nService, private location: Location) {
    addIcons({
      chevronBackOutline,
      documentTextOutline,
      personOutline,
      cardOutline,
      imageOutline,
      shieldCheckmarkOutline,
      alertCircleOutline,
      refreshOutline,
      mailOutline,
      banOutline,
    });
  }

  /** Links to one part of the terms, e.g. /tabs/terms#refunds. */
  ngAfterViewInit(): void {
    this.route.fragment.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((id) => {
      if (id !== 'refunds') return;
      setTimeout(() => this.host.nativeElement.querySelector('#refunds')?.scrollIntoView({ block: 'center' }), 350);
    });
  }

  goBack(): void {
    this.location.back();
  }
}
