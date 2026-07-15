// libs/micropolis/src/lib/modules/auth/core/config/auth.client.ts
import { formUrl } from '../../../../utils/helper';

export const AUTH_CLIENT = {
  // The boot + sign-in experience owns the app root (legacy parity: the
  // ignition screen is the first thing an operator sees).
  authBoot: () => formUrl(),
};
