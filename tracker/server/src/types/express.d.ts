import type { Account } from '../repos/users.js';

declare global {
  namespace Express {
    interface Request {
      /** The logged-in user and their agency. Set by middleware/requireAuth.ts. */
      account?: Account;
    }
  }
}

export {};
