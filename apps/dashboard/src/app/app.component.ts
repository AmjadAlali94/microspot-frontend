import { Component } from '@angular/core';
import { LanguageService } from '../../../../libs/micropolis/src/lib/modules/i18n/language.service';

@Component({
  selector: 'app-root',
  standalone: false,
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  title = 'dashboard';

  constructor(public language: LanguageService) {
    // apply the saved language + document direction (RTL for Arabic) at boot
    this.language.init();
  }
}
