import { Component, Injector, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { BaseComponent } from '../../../../base/base.component';
import { EngineStatusService } from '../../../shared-module/services/engine-status.service';

// Amber "engine offline / restart needed" banner. D6: legacy compared the
// engine ?v= build to the frontend build (meaningless in the Angular build);
// here it's a reachability banner — shown when /status is unreachable.
// Dismissible for the session (sessionStorage), like the legacy #cf-engine-banner.
@Component({
  selector: 'app-engine-banner',
  templateUrl: './engine-banner.component.html',
  styleUrls: ['./engine-banner.component.scss'],
  standalone: false,
})
export class EngineBannerComponent
  extends BaseComponent
  implements OnInit, OnDestroy
{
  show = false;
  private sub: Subscription | null = null;
  private engineStatus: EngineStatusService;

  constructor(injector: Injector) {
    super(injector);
    this.engineStatus = injector.get(EngineStatusService);
  }

  ngOnInit(): void {
    let sawReachable = false;
    let misses = 0;
    this.sub = this.engineStatus.status$.subscribe((s) => {
      if (s.reachable) {
        sawReachable = true;
        misses = 0;
      } else {
        misses++;
      }
      // warn when the engine dropped after being reachable, OR never answered
      // at all (2+ consecutive misses — avoids a flash during the first probe).
      const dismissed = this.isDismissed();
      this.show = !dismissed && !s.reachable && (sawReachable || misses >= 2);
      this.cdRef.detectChanges();
    });
  }

  dismiss(): void {
    this.show = false;
    try {
      sessionStorage.setItem('ms_engine_banner_dismissed', '1');
    } catch {
      /* storage unavailable */
    }
  }

  private isDismissed(): boolean {
    try {
      return sessionStorage.getItem('ms_engine_banner_dismissed') === '1';
    } catch {
      return false;
    }
  }

  override ngOnDestroy(): void {
    if (this.sub) this.sub.unsubscribe();
    super.ngOnDestroy();
  }
}
