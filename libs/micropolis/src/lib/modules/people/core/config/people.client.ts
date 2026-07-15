import * as SLUGS from '../../../../config/slugs';
import { formUrl } from '../../../../utils/helper';

export const PEOPLE_CLIENT = {
  people: () => formUrl(SLUGS.PEOPLE),
};
