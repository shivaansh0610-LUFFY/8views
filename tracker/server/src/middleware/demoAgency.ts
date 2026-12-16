import type { RequestHandler } from 'express';
import { findOrCreateAgencyByName } from '../repos/agencies.js';

const DEMO_AGENCY_NAME = 'Demo Agency';

/**
 * TEMPORARY, until login exists (Problem 4, Level 3): every request acts for one demo agency.
 *
 * The rest of the code already takes the agency from req.agencyId and filters every query by
 * it. Level 3 replaces only this middleware with one that reads the agency from the logged-in
 * user's token.
 */
export const actAsDemoAgency: RequestHandler = async (req, _res, next) => {
  req.agencyId = await findOrCreateAgencyByName(DEMO_AGENCY_NAME);
  next();
};
