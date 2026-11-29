import { openExternal } from './external';

/** Partner link: the referral parameter must survive. */
const PARTNER_URL = 'https://hashhedge.com?fpr=lexx';

/** Opens the partner link outside the app. */
export function openPartner(): void {
  openExternal(PARTNER_URL);
}
