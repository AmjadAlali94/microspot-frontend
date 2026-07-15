import { APP_INITIALIZER, NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { DatePipe } from '@angular/common';
import {
  HTTP_INTERCEPTORS,
  provideHttpClient,
  withInterceptorsFromDi,
} from '@angular/common/http';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateLoader, TranslateModule } from '@ngx-translate/core';
import { MergedVocabLoader } from '../../../../libs/micropolis/src/lib/modules/i18n/merged-vocab.loader';

import { AppComponent } from './app.component';
import { AppRoutingModule } from './app-routing.module';
import { environment } from '../environments/environment';
import {
  AuthService,
  appInitializer,
} from './modules/auth/services/auth.service';
import { ErrorCatchingInterceptorService } from './interceptors/error-catching.interceptor';
import { AuthInterceptor } from './interceptors/auth.interceptor';
import { HttpCancelInterceptor } from './interceptors/http-cancel.interceptor';
import { TrackRequestInterceptor } from './interceptors/track-request.interceptor';
import { API_SERVICE_CONFIG } from '../../../../libs/micropolis/src/lib/modules/shared-module/services/http-services/api-service.service';
import { ConstantVars } from '../../../../libs/micropolis/src/lib/config/constant-vars';
import { NavModule } from '../../../../libs/micropolis/src/lib/modules/nav/nav.module';
import { APP_BOOT_PRELOAD } from '../../../../libs/micropolis/src/lib/config/app-preload.token';
import { FleetService } from '../../../../libs/micropolis/src/lib/modules/map/services/fleet.service';

@NgModule({
  declarations: [AppComponent],
  imports: [
    BrowserModule,
    TranslateModule.forRoot({
      defaultLanguage: 'en',
      loader: { provide: TranslateLoader, useClass: MergedVocabLoader },
    }),
    AppRoutingModule,
    // eager global navigation — must render on every screen, never lazy
    NavModule,
  ],
  providers: [
    {
      provide: APP_INITIALIZER,
      useFactory: appInitializer,
      multi: true,
      deps: [AuthService],
    },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: ErrorCatchingInterceptorService,
      multi: true,
    },
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: HttpCancelInterceptor,
      multi: true,
    },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: TrackRequestInterceptor,
      multi: true,
    },
    {
      provide: API_SERVICE_CONFIG,
      useValue: {
        apiUrl: environment.apiUrl,
        appVersion: environment.appVersion,
        USERDATA_KEY: environment.USERDATA_KEY,
        MapBoxToken: environment.mapbox.accessToken,
        MapBoxStyle: environment.mapbox.styleUrl,
        clientName: environment.clientName,
        webSocketApiUrl: environment.webSocketApiUrl,
        authWebSocketApiUrl: environment.authWebSocketApiUrl,
        streamSocketsUrl: environment.streamSocketsUrl,
        ptzSocket: environment.ptzSocket,
        robotSocket: environment.robotSocket,
        GoogleMapKey: environment.googleMapKey,
      },
    },
    ConstantVars,
    DatePipe,
    NgbActiveModal,
    // the boot loader holds the door until the map's data is ready:
    // fleet.load() pulls buildings + areas + roads index + the DB fleet
    {
      provide: APP_BOOT_PRELOAD,
      useFactory: (fleet: FleetService) => () => fleet.load(),
      deps: [FleetService],
    },
    provideHttpClient(withInterceptorsFromDi()),
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
