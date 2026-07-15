import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';

export type AppLang = 'en' | 'ar';
const LANG_KEY = 'microspot_lang'; // persisted choice (survives reloads)

/**
 * App language + document direction. The owner is a native Arabic speaker, so
 * Arabic is a first-class RTL locale — switching to 'ar' flips `dir`/`lang` on
 * <html> so the whole UI mirrors. Persisted; applied once at bootstrap.
 */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  readonly lang$ = new BehaviorSubject<AppLang>('en');

  constructor(private translate: TranslateService) {}

  /** Bootstrap: register locales, apply the saved (or default) language. */
  init(): void {
    this.translate.addLangs(['en', 'ar']);
    this.translate.setDefaultLang('en');
    const saved =
      (typeof localStorage !== 'undefined' &&
        (localStorage.getItem(LANG_KEY) as AppLang)) ||
      'en';
    this.set(saved === 'ar' ? 'ar' : 'en');
  }

  get current(): AppLang {
    return this.lang$.value;
  }

  set(lang: AppLang): void {
    this.translate.use(lang);
    this.lang$.next(lang);
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* private mode — the in-memory choice still applies */
    }
    if (typeof document !== 'undefined') {
      const el = document.documentElement;
      el.setAttribute('lang', lang);
      el.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    }
  }

  toggle(): void {
    this.set(this.current === 'ar' ? 'en' : 'ar');
  }
}
