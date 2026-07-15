// libs/micropolis/src/lib/config/app-preload.token.ts
// Boot-screen data warm-up (Amjad's loader contract: the home screen is
// entered only after its data is ready). Each standalone app overrides this
// with whatever "everything is loaded" means for it — the map product
// preloads the fleet + geo datasets; the default is a no-op so the shared
// boot screen never couples to app-specific services.
import { InjectionToken } from '@angular/core';

export const APP_BOOT_PRELOAD = new InjectionToken<() => Promise<unknown>>(
  'APP_BOOT_PRELOAD',
  { providedIn: 'root', factory: () => () => Promise.resolve() }
);
