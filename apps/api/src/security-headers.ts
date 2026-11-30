import helmet from "helmet";
import type { RequestHandler } from "express";

/**
 * The security headers of every API response (helmet), set for a JSON API.
 *
 * The API returns JSON and a scanner event stream, never a page, so the content
 * security policy allows nothing to load, run or frame a response. The desk and
 * phone scanner pages are a separate static site: they call the API with fetch
 * and EventSource, which are CORS requests, so the same-origin resource policy
 * does not get in their way (see `cors.ts` for which origins may read a response).
 *
 * HSTS only counts over HTTPS, so it does nothing on a local http:// address.
 */
export function securityHeaders(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: "same-origin" },
    crossOriginOpenerPolicy: { policy: "same-origin" },
    referrerPolicy: { policy: "no-referrer" },
    strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true },
    xFrameOptions: { action: "deny" },
  });
}

/**
 * No cache, in the browser or on the way, may keep an API response. Most of them
 * belong to one signed-in Member or Librarian (profiles, Loans, Digital ID codes,
 * session tokens), and the rest show live availability. A route may still set
 * its own Cache-Control after this runs.
 */
export const noStore: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
};
