# Coding Standards

Judgement-call standards enforced during `/code-review`. Mechanical checks live in `eslint.config.js`, `stylelint.config.mjs`, and `scripts/check-glossary.mjs` - do not duplicate them here.

## Domain vocabulary (review-checked terms)

Follow `GLOSSARY.md` (`docs/agents/domain.md`) in code, comments, tests, and commit messages. `scripts/check-glossary.mjs` intentionally skips `_Avoid_` terms that also have ordinary English uses, so reviewers check these explicitly when they refer to LIBRAS domain concepts:

- **Good standing**: say "not in Good standing" (avoid "blocked", "suspended", or "cleared" when you mean Good standing).
- **Member**: say Member or the specific staff role (avoid "user").
- **Book / Copy**: name Book or Copy specifically (avoid "item", "title", "record").
- **Hold / Loan / Desk session**: use the glossary noun (avoid "request", "checkout", "transaction").
- **Subject / Saved book / Fine**: use the glossary noun (avoid "category", "genre", "bookmark", "wishlist", "favorite", "penalty", "fee").

## Mobile UI copy casing

Code comments and domain docs follow `GLOSSARY.md` capitalization, while user-facing mobile copy uses standard sentence case:

- Keep mid-sentence domain nouns lowercase in user-facing strings (`book`, `loan`, `hold`, `fine`, `copy`, `subject`).
- Keep proper names and owner-locked UI labels capitalized: `LIBRAS`, `Libras.` (logo wordmark), `My Books`, `Digital ID`, `Terms and Conditions`, `Privacy Policy`, `Successfully Borrowed`, `"Borrow"` (My Books segment), and `"SIGN UP"` (Welcome).

## Mobile visual and layout conventions

- **Design precedence**: Tier 3 screens (and any screen modified in Tier 3+) follow the approved Tier 3 preview for layout and UX, using Figma (`docs/design/figma-screen-inventory.md`) as the style source. Leave untouched Tier 2 screens as they are.
- **Typography**: Keep line heights at `>= ~1.25x` font size (use `lineHeightFor()` where appropriate) so text stays readable at `1.3x` system font scaling.
- **Icons and shadows**: Keep existing icons and flat buttons; do not swap icons or add button shadows without owner approval.
- **Tokens and safe areas**: Reuse spacing and button-height tokens from `apps/mobile/src/theme/tokens.ts` (`spacing.*`, `primaryButtonHeight`, `minTouchTarget`) where a token fits instead of ad-hoc numbers. Use `useScreenTop()` and `useScreenBottom()` (`apps/mobile/src/hooks/useScreenTop.ts`) on scrollable screens for safe-area insets.

## Security and data boundaries

Follow `docs/adr/` and the project's CIA security controls:

- Validate every API request body with Zod schemas.
- Keep Member data queries strictly scoped to the signed-in Member and backed by PostgreSQL RLS.
- Never return raw database errors, schema details, or stack traces in API responses.
- Never commit secrets, `.env` credentials, or real library catalog workbooks.

## Prose and commits

- Use plain `-` instead of em dashes in docs, UI copy, PR bodies, and commit messages.
- Never add agent co-author trailers to commit messages.
