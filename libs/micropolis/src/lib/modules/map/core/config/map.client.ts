// libs/micropolis/src/lib/modules/map/core/config/map.client.ts
import * as SLUGS from '../../../../config/slugs';
import { formUrl } from '../../../../utils/helper';

export const MAP_CLIENT = {
  map: () => formUrl(SLUGS.MAP),
  planEditor: (gId: string | number) => formUrl(SLUGS.MAP, SLUGS.PLAN_EDITOR, gId),
};
