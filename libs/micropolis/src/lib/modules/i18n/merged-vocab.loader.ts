import { TranslateLoader, TranslationObject } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { LOCALES } from './vocab-registry';

// Static TranslateLoader over the in-repo merged vocabs (§14.3). No HTTP: the
// en/ar maps are bundled TS, so a language switch is synchronous and offline —
// exactly what the local-first app needs.
export class MergedVocabLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    return of((LOCALES[lang] || LOCALES['en']) as TranslationObject);
  }
}
