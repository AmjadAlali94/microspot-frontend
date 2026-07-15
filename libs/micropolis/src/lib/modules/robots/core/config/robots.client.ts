import * as SLUGS from '../../../../config/slugs';
import { formUrl } from '../../../../utils/helper';

export const ROBOTS_CLIENT = {
  robots: () => formUrl(SLUGS.ROBOTS),
};
