import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by the session middleware when the session cookie is valid. */
    userId?: string;
  }
}
