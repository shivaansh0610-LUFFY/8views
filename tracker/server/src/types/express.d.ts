declare global {
  namespace Express {
    interface Request {
      /** Set by the middleware that decides which agency the request acts for. */
      agencyId?: number;
    }
  }
}

export {};
