import express from "express";
import type { Express, Router } from "express";
import type { AccountAdmin, AuthProvider } from "./auth/auth-provider.ts";
import { AttemptLimiter } from "./auth/attempt-limit.ts";
import type { AttemptLimitOptions } from "./auth/attempt-limit.ts";
import type { Clock } from "./clock.ts";
import { cors } from "./cors.ts";
import { noStore, securityHeaders } from "./security-headers.ts";
import type { Database } from "./db.ts";
import type { EmailSender } from "./email.ts";
import type { FileStore } from "./announcements/storage.ts";
import type { PushSender } from "./push/sender.ts";
import { DEFAULT_APP_DOWNLOAD_URL } from "@libras/shared";
import type { AppVersionResponse } from "@libras/shared";
import { LatestReleaseLookup } from "./app-version/latest-release.ts";
import type { AppVersionConfig } from "./config.ts";
import { appVersionRouter } from "./routes/app-version.ts";
import { pushRouter } from "./routes/push.ts";
import { notificationsRouter } from "./routes/notifications.ts";
import { announcementsRouter } from "./routes/announcements.ts";
import { createErrorHandler, notFoundHandler } from "./errors.ts";
import type { Logger } from "./logger.ts";
import { CatalogSearch } from "./catalog/catalog-search.ts";
import { authRouter } from "./routes/auth.ts";
import { ScannerHub } from "./scanner/hub.ts";
import type { ScannerOptions } from "./scanner/hub.ts";
import { catalogRouter } from "./routes/catalog.ts";
import { digitalIdRouter } from "./routes/digital-id.ts";
import { finesRouter } from "./routes/fines.ts";
import { healthRouter } from "./routes/health.ts";
import { holdsRouter } from "./routes/holds.ts";
import { homeRouter } from "./routes/home.ts";
import { savedBooksRouter } from "./routes/saved-books.ts";
import { loansRouter } from "./routes/loans.ts";
import { membersRouter } from "./routes/members.ts";
import { passwordResetRouter } from "./routes/password-reset.ts";
import type { PasswordResetLimit } from "./members/password-reset.ts";
import { scannerRouter } from "./routes/scanner.ts";
import { staffRouter } from "./routes/staff.ts";
import { sweepsRouter } from "./routes/sweeps.ts";

/** Everything the API reaches outside itself. Tests swap the clock, the email sender and the push sender. */
export interface AppDeps {
  db: Database;
  /** Accounts, passwords and sessions (Supabase Auth). */
  auth: AuthProvider;
  /** Creates accounts and confirms their email: the sign-up flow only. */
  accounts: AccountAdmin;
  clock: Clock;
  email: EmailSender;
  logger: Logger;
  /** Public files: Announcement posters (Supabase Storage, the `announcements` bucket). */
  files: FileStore;
  /** Push notifications to Members' phones (Expo's push service). */
  push: PushSender;
}

export interface AppOptions {
  /** Origins of web pages that may call the API from a browser (exact, e.g. https://desk.example.com). Default: none. */
  corsAllowedOrigins?: readonly string[];
  /** Build the catalog search index at startup instead of on the first search. The real server turns it on. */
  warmCatalog?: boolean;
  /**
   * How many reverse proxies sit between the internet and the API. Express then
   * takes the client address from X-Forwarded-For that many hops from the end
   * (the sign-in limiter counts per client address). 0, the default, ignores
   * the header: use it when clients connect directly. A client can write
   * anything in X-Forwarded-For, so never set this higher than the real number
   * of proxies. See the API README, "Client address and proxies".
   */
  trustProxy?: number;
  /**
   * The shared secret of the calls the database's schedule makes (`POST /internal/sweeps/...`).
   * Unset, those routes do not exist. Default: unset.
   */
  sweepSecret?: string;
  /**
   * What `GET /app/version` answers: the Member app versions the library supports. Default: no
   * version set (no app is told to update), GitHub Release lookup off, and the latest GitHub
   * Release's APK as the download.
   */
  appVersion?: AppVersionResponse & { latestVersionFromGithub?: boolean };
  /** Fetch implementation for the GitHub latest-release lookup. Tests swap this so they never call GitHub. */
  latestReleaseFetch?: typeof fetch;
  /** Sign-in rate limit. Default: 5 failures per 15 minutes per client address. */
  signInLimit?: AttemptLimitOptions;
  /** Forgot password code requests, per client address and per email. Default: `DEFAULT_PASSWORD_RESET_LIMIT`. */
  passwordResetLimit?: PasswordResetLimit;
  /** Pairing-code rate limit. Default: 5 wrong codes per 5 minutes per client address. */
  pairingLimit?: AttemptLimitOptions;
  /** The phone scanner: code life, grace time, stream life, scan rate. The defaults are the product. */
  scanner?: ScannerOptions;
  /**
   * Adds routes after the real ones and before the error handling. For tests
   * that need a route the product does not have, such as one that throws.
   */
  extraRoutes?: (router: Router, deps: AppDeps, services: { catalog: CatalogSearch }) => void;
}

/** A wrong pairing code five times in five minutes blocks the address for the rest of the window. */
const DEFAULT_PAIRING_LIMIT: AttemptLimitOptions = { maxFailures: 5, windowMinutes: 5 };

/** No Member app is told to update until the deployment sets the versions (`APP_LATEST_VERSION`, `APP_MIN_SUPPORTED_VERSION`). */
const NO_APP_VERSION: AppVersionConfig = {
  latestVersion: null,
  minSupportedVersion: null,
  downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
  latestVersionFromGithub: false,
};

/** The API's Express app, and what to call when the server shuts down. */
export interface LibrasApp {
  app: Express;
  /** Stops what the app runs besides answering requests (the scanner hub's timers and streams). Call it when the server closes. */
  stop(): void;
}

export function createApp(deps: AppDeps, options: AppOptions = {}): LibrasApp {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", options.trustProxy ?? 0);
  const signInLimiter = new AttemptLimiter(deps.clock, options.signInLimit);
  const pairingLimiter = new AttemptLimiter(deps.clock, options.pairingLimit ?? DEFAULT_PAIRING_LIMIT, "wrong pairing codes");
  const scannerHub = new ScannerHub(deps.clock, options.scanner);
  app.use(securityHeaders());
  app.use(noStore);
  app.use(cors(options.corsAllowedOrigins ?? []));
  app.use(express.json({ limit: "100kb" }));

  const appVersion: AppVersionConfig = {
    ...(options.appVersion ?? NO_APP_VERSION),
    latestVersionFromGithub: options.appVersion?.latestVersionFromGithub ?? false,
  };
  const latestRelease = new LatestReleaseLookup({
    clock: deps.clock,
    logger: deps.logger,
    fetch: options.latestReleaseFetch,
  });

  // Each feature adds its router here.
  app.use(healthRouter(deps));
  app.use(appVersionRouter(appVersion, latestRelease));
  app.use(authRouter(deps));
  app.use(staffRouter(deps, signInLimiter));
  app.use(membersRouter(deps, signInLimiter));
  app.use(passwordResetRouter(deps, options.passwordResetLimit));
  app.use(digitalIdRouter(deps));
  app.use(holdsRouter(deps));
  app.use(savedBooksRouter(deps));
  app.use(pushRouter(deps));
  app.use(notificationsRouter(deps));
  app.use(loansRouter(deps));
  app.use(finesRouter(deps));
  if (options.sweepSecret) app.use(sweepsRouter(deps, options.sweepSecret));
  const catalog = new CatalogSearch(deps.db, deps.logger, deps.clock);
  app.use(scannerRouter(deps, scannerHub, pairingLimiter));
  app.use(catalogRouter(deps, catalog));
  app.use(homeRouter(deps));
  app.use(announcementsRouter(deps, catalog));
  if (options.warmCatalog) void catalog.warm();

  if (options.extraRoutes) {
    const extra = express.Router();
    options.extraRoutes(extra, deps, { catalog });
    app.use(extra);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));
  return { app, stop: () => scannerHub.stop() };
}
