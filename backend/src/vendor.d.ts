declare module 'passport-42' {
  import type { Strategy as OAuth2Strategy, StrategyOptions, VerifyFunction } from 'passport-oauth2';
  export default class FortyTwoStrategy extends OAuth2Strategy {
    constructor(options: Omit<StrategyOptions, 'authorizationURL' | 'tokenURL'> & { profileFields?: Record<string, string> }, verify: VerifyFunction);
  }
}
