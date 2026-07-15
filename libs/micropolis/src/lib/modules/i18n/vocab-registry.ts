// Merged en/ar registry (§14.3): each feature's vocab is a top-level-scoped map
// ({ SCOPE: {...} }) so merging is a shallow assign of disjoint scopes. Add one
// import + one spread per feature as it is translated.
import * as common from './vocabs/common.vocab';
import * as recordings from '../recordings/core/vocabs/recordings.vocab';
import * as cameraWizard from '../camera-wizard/core/vocabs/camera-wizard.vocab';
import * as people from '../people/core/vocabs/people.vocab';
import * as detectionLog from '../detection-log/core/vocabs/detection-log.vocab';
import * as robots from '../robots/core/vocabs/robots.vocab';
import * as map from '../map/core/vocabs/map.vocab';
import * as auth from '../auth/core/vocabs/auth.vocab';
import * as nav from '../nav/core/vocabs/nav.vocab';
import * as dashboard from '../dashboard/core/vocabs/dashboard.vocab';
import * as camerasTable from '../cameras-table/core/vocabs/cameras-table.vocab';

type Vocab = Record<string, unknown>;

export const EN: Vocab = {
  ...common.en,
  ...recordings.en,
  ...cameraWizard.en,
  ...people.en,
  ...detectionLog.en,
  ...robots.en,
  ...map.en,
  ...auth.en,
  ...nav.en,
  ...dashboard.en,
  ...camerasTable.en,
};

export const AR: Vocab = {
  ...common.ar,
  ...recordings.ar,
  ...cameraWizard.ar,
  ...people.ar,
  ...detectionLog.ar,
  ...robots.ar,
  ...map.ar,
  ...auth.ar,
  ...nav.ar,
  ...dashboard.ar,
  ...camerasTable.ar,
};

export const LOCALES: Record<string, Vocab> = { en: EN, ar: AR };
