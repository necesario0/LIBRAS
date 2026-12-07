---
name: LIBRAS Mobile
description: Academic library circulation and catalog discovery system for University of Makati Members.
colors:
  umak-cobalt: "#005DC3"
  midnight-navy: "#111C4E"
  heron-gold: "#FCBF49"
  confirm-gold: "#F9B233"
  archival-amber: "#C78100"
  paper-white: "#FFFFFF"
  ink-black: "#000000"
  ink-charcoal: "#1A1A1F"
  field-surface: "#F0F0F0"
  pill-neutral: "#F1F1F3"
  border-grey: "#D9D9D9"
  muted-ink: "#6B6B6B"
  secondary-ink: "#565656"
  available-green: "#14772D"
  available-surface: "#C7FFD5"
  success-surface: "#E5F6EC"
  danger-crimson: "#B3261E"
  danger-surface: "#FDECEC"
  selected-sky: "#CEF2FF"
  call-number-sky: "#9DCCFF"
  menu-chosen: "#FFF6E0"
typography:
  display:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "40px"
    fontWeight: 400
    lineHeight: 1.25
  headline:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "32px"
    fontWeight: 400
    lineHeight: 1.25
  title:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "26px"
    fontWeight: 400
    lineHeight: 1.25
  subheading:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.25
  label:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.25
  caption:
    fontFamily: "Montserrat, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.25
  mono:
    fontFamily: "Roboto Mono, IBM Plex Mono, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.25
rounded:
  pill: "999px"
  field: "81px"
  search: "65px"
  tab-bar: "35px"
  dialog: "28px"
  sheet: "26px"
  card: "24px"
  option: "16px"
  ticket: "15px"
  panel: "12px"
  cover: "10px"
  cover-small: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  inset: "10px"
  md: "12px"
  lg: "16px"
  home: "18px"
  xl: "24px"
  screen: "25px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.umak-cobalt}"
    textColor: "{colors.paper-white}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
    height: "48px"
  button-accent:
    backgroundColor: "{colors.heron-gold}"
    textColor: "{colors.ink-black}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
    height: "48px"
  button-outline:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink-black}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
    height: "61px"
  cta-borrow:
    backgroundColor: "{colors.heron-gold}"
    textColor: "{colors.ink-black}"
    typography: "{typography.subheading}"
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "57px"
  chip-default:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink-black}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "34px"
  chip-selected:
    backgroundColor: "{colors.heron-gold}"
    textColor: "{colors.ink-black}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "34px"
  input-default:
    backgroundColor: "{colors.field-surface}"
    textColor: "{colors.ink-black}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "0 18px"
    height: "44px"
  input-focused:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink-black}"
    typography: "{typography.label}"
    rounded: "{rounded.field}"
    padding: "0 18px"
    height: "44px"
  status-pill-available:
    backgroundColor: "{colors.available-surface}"
    textColor: "{colors.available-green}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "3px 9px"
  status-pill-danger:
    backgroundColor: "{colors.danger-surface}"
    textColor: "{colors.danger-crimson}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "3px 9px"
---

# Design System: LIBRAS Mobile

## Overview

**Creative North Star: "The Campus Reading Room"**

LIBRAS Mobile is built as a quiet, legible reading room in a University of Makati Member's hand. Crisp white paper (`#FFFFFF`), deep UMak navy ink (`#111C4E`), and warm gold bookmarks (`#FCBF49`) establish institutional trust without visual noise. Every screen prioritizes scannable academic metadata - Book titles, Library of Congress call numbers, Copy availability, and Loan or Clearance status - over decorative flourish.

The system rejects consumer-social clutter (gradients, glassmorphism, promotional banners, dense e-commerce badges) as well as iOS-style chrome and heavy grey drop shadows. Controls use generous pill radii, unhurried 48 dp touch targets, and clear Material-aligned Android navigation so Members can move from catalog search to a 10-minute Desk session without friction.

**Key Characteristics:**
- Crisp white paper canvas with high-contrast black and Midnight Navy ink
- UMak Cobalt (`#005DC3`) for primary actions and Heron Gold (`#FCBF49`) for borrow CTAs and active filter chips
- Flat-by-default content with subtle navy-tinted lift reserved for floating chrome
- Montserrat across all UI copy with IBM Plex Mono / Roboto Mono for call numbers
- Strict 1.25x minimum line-height floor so Android never clips descenders under font scaling

## Colors

A disciplined academic palette anchored in UMak Cobalt, Midnight Navy, and Heron Gold over crisp white paper and neutral grey surfaces.

### Primary
- **UMak Cobalt** (`#005DC3`): Primary filled buttons, focused text field outlines, and active info states.
- **Midnight Navy** (`#111C4E`): Wordmark ink, college list borders, and the tint base for all ambient elevation shadows.

### Secondary
- **Heron Gold** (`#FCBF49`): The Borrow call-to-action, sign-up primary CTA, and selected filter chips.
- **Confirm Gold** (`#F9B233`): Filled save and confirmation actions on password and dialog screens.
- **Archival Amber** (`#C78100`): Highlighted emphasis words in Digital ID headings ("Show this to the librarian").

### Tertiary
- **Available Green** (`#14772D`) on **Available Surface** (`#C7FFD5`) / **Success Surface** (`#E5F6EC`): Available Copy pills and completed/good-standing states.
- **Danger Crimson** (`#B3261E`) on **Danger Surface** (`#FDECEC`): Overdue Loan pills, field errors, required asterisks, and destructive actions.
- **Selected Sky** (`#CEF2FF`) & **Call Number Sky** (`#9DCCFF`): Selected Account Type rows and Book call-number pills.
- **Menu Chosen** (`#FFF6E0`): Active option fill inside popup menus such as Sort.

### Neutral
- **Paper White** (`#FFFFFF`): Screen canvas, bottom sheets, and text on primary buttons.
- **Field Surface** (`#F0F0F0`): Unfocused text fields and card fills.
- **Pill Neutral** (`#F1F1F3`): Neutral status pills when no Copy is available.
- **Border Grey** (`#D9D9D9`): Chip borders, radio outlines, panel borders, and sheet grabbers.
- **Muted Ink** (`#6B6B6B`) & **Secondary Ink** (`#565656`): Placeholders, hints, and secondary copy, tuned to meet at least 4.5:1 contrast on white and grey surfaces.
- **Ink Charcoal** (`#1A1A1F`) & **Ink Black** (`#000000`): Headings, body copy, and outline button borders.

**The Token-Only Rule.** Every screen and component imports colors, radii, spacing, and typography from `apps/mobile/src/theme/tokens.ts`; raw hex values never appear in component files.

**The Contrast Floor Rule.** Secondary and muted text tokens (`#6B6B6B`, `#565656`, `#14772D`) are darkened to clear 4.5:1 contrast on their target surfaces, even when Figma frames used lighter greys.

## Typography

**Display Font:** Montserrat (with system sans-serif fallback)
**Body Font:** Montserrat (with system sans-serif fallback)
**Label/Mono Font:** Roboto Mono / IBM Plex Mono (for Book call numbers and call-number labels)

**Character:** Clean geometric sans-serif clarity paired with monospaced archival precision for Library of Congress call numbers.

### Hierarchy
- **Display** (400, 40px, 1.25): Hero display moments.
- **Headline** (400, 32px, 1.25): Screen titles such as Digital ID ("Show this to the librarian") and password screens.
- **Title** (400, 26px, 1.25): Section and flow titles.
- **Subheading** (600, 20px, 1.25): Prominent CTAs ("Borrow", "View My Books") and card headings.
- **Body** (400, 16px, 1.25): Primary reading copy, input placeholders, and standard button labels.
- **Label** (500, 14px, 1.25): Field labels, filled input text, and list row titles.
- **Caption** (600, 12px, 1.25): Filter chips, status pills, and compact metadata.
- **Mono** (400, 11px, 1.25): Book call numbers and archival identifiers.

**The 11 sp Floor.** No text is smaller than 11 sp (`fontSize.micro`, `fontSize.listLabel`), also where the approved preview drew 10 or 10.5.

**The 1.25x Descender Rule.** Every text style that sets a line height computes `Math.ceil(size * 1.25)` via `lineHeightFor(size)` so Montserrat descenders ("g", "y") are never clipped on Android, including under system `font_scale`.

## Layout

LIBRAS Mobile uses a 4-point spacing scale (`4px`, `8px`, `12px`, `16px`, `24px`, `32px`) with dedicated horizontal gutters: `25px` (`spacing.screen`) on standard screens and `18px` (`spacing.home`) on the Home catalog screen.

Every interactive control honors Android's `48dp` minimum touch target (`minTouchTarget = 48`). Compact visual controls such as `34px`-tall filter chips preserve their drawn height while expanding their pressable hit area to `48px` using negative vertical margin (`CHIP_TOUCH_INSET`). Text links and text-only actions ("Try again", "Resend code", the toast's Undo) use `TextLink`: the label at its own line height, with a `48px` tap that spills over the space around the line the same way, and the press dimming of buttons.

On a window `600dp` and wider (Android 16 ignores the portrait lock there), tab screens, sheets and the tab bar keep a phone's column, `contentMaxWidth` (`600px`) wide and centred (`contentColumn`).

Signed-in screens use a floating bottom tab bar (`70px` high, `14px` inset from left/right edges, `18px` above the bottom safe-area edge) over a soft white fade band (`rgba(255, 255, 255, 0.88)`). All screens respect edge-to-edge safe-area insets for status bars, navigation bars, and keyboards.

## Elevation & Depth

Surfaces are flat by default on crisp white paper. Depth is reserved for floating chrome, interactive rows, and overlay menus, using soft navy-tinted ambient shadows (`rgba(17, 28, 78, ...)`) rather than heavy grey drop shadows.

### Shadow Vocabulary
- **Tab Bar** (`0px 6px 18px rgba(17, 28, 78, 0.10)`): Floating bottom navigation bar.
- **Card / Search Bar** (`0px 2px 10px rgba(17, 28, 78, 0.08)`): Home search bar and receipt cards.
- **Menu Row / Clearance** (`0px 2px 8px rgba(17, 28, 78, 0.06)`): Profile menu rows and Clearance summary card.
- **Segment** (`0px 1px 2px rgba(17, 28, 78, 0.08)`): Active segment inside segmented controls.
- **Popup Menu** (`0px 10px 30px rgba(0, 0, 0, 0.2)`): Floating Sort and filter menus over content.
- **Switch Knob** (`0px 1px 3px rgba(0, 0, 0, 0.3)`): Tactile thumb of on/off toggles.

**The Navy-Tinted Lift Rule.** Resting content stays flat; only floating navigation, search, and overlay surfaces lift with a Midnight Navy-tinted shadow.

## Shapes

LIBRAS Mobile pairs generous pill silhouettes on interactive controls with clean, softly rounded containers on content surfaces:
- **Pills** (`999px`): Primary buttons, outline buttons, Borrow CTAs, filter chips, and status pills.
- **Inputs & Search** (`81px` / `65px`): Full-pill text fields and the Home search bar.
- **Sheets & Dialogs** (`26px` top corners / `28px`): Bottom sheets and confirmation dialogs.
- **Cards & Options** (`24px` / `16px`): Content cards and Account Type selection rows.
- **Digital ID Ticket** (`15px` dashed): Framed ticket container around the rotating 60-second Digital ID.
- **Book Covers** (`10px` / `6px`): Full Book covers on detail sheets and compact covers in search/Loan rows.

## Components

Crisp, approachable controls with clear state feedback and 48 dp touch targets.

### Buttons
- **Shape:** Full pill (`999px` radius), `48px` minimum height.
- **Primary:** UMak Cobalt (`#005DC3`) fill with Paper White (`#FFFFFF`) semi-bold label; `8px 16px` padding.
- **Accent / Borrow CTA:** Heron Gold (`#FCBF49`) fill with Ink Black (`#000000`) label (`57px` height for Borrow CTA); dims to `0.85` opacity and shrinks to `0.98` on press.
- **Outline:** Paper White (`#FFFFFF`) fill, `1px` Ink Black (`#000000`) border, `61px` height for secondary/cancel actions in borrow flows.
- **Disabled / Loading:** `0.5` opacity when disabled; swaps label for `ActivityIndicator` when loading.

### Chips
- **Style:** `34px` drawn height inside a `48px` touch target, `999px` radius, `1px` Border Grey (`#D9D9D9`) stroke on Paper White (`#FFFFFF`).
- **State:** Switches to Heron Gold (`#FCBF49`) fill and border when selected (`on`).
- **Press:** Grows to `1.045` while held; with reduced motion, darkens under a `0.08` black layer instead (see Motion).

### Cards / Containers
- **Corner Style:** `24px` radius (`12px` for message panels, `15px` dashed for Digital ID tickets).
- **Background:** Paper White (`#FFFFFF`) or Field Surface (`#F0F0F0`).
- **Shadow Strategy:** Flat at rest; `cardShadow` or `menuRowShadow` for interactive/floating containers.

### Inputs / Fields
- **Style:** `44px` height, `81px` pill radius, Field Surface (`#F0F0F0`) fill with transparent `1px` border at rest.
- **Focus:** Transitions to Paper White (`#FFFFFF`) fill with `1px` UMak Cobalt (`#005DC3`) border.
- **Error:** `1px` Danger Crimson (`#B3261E`) border with `FieldError` alert text below.

### Navigation
- **Floating Tab Bar:** `70px` high, `35px` radius, Paper White (`#FFFFFF`) with `tabBarShadow` and `hairline` border, hosting Home, My Books, Digital ID, and Profile.

### Signature Components
- **BottomSheet:** `26px` top-rounded Paper White sheet over `rgba(0,0,0,0.55)` scrim, pinned `44x5px` grabber, `280ms` decelerating slide-in and `180ms` accelerating slide-out (`translateY`: the sheet's own measured height `<-> 0`, so no part of it shows before it moves or after it has gone; the slide starts once the sheet's window is on screen) with the scrim fading alongside, scrollable body capped at 86% height, and optional pinned footer.
- **StatusPill:** `999px` pill (`3px 9px` padding) encoding circulation state in one glance (`neutral`, `info`, `available`, `success`, `danger`).

## Motion

Motion explains feedback, state and continuity. Nothing moves for decoration. Durations and curves are defined once in `apps/mobile/src/theme/motionPlan.ts` (plain values the unit tests read) and `motion.ts` (the easing curves). Only `transform` and `opacity` animate, on the native driver.

### Durations and curves
- **Press** (`120ms`, decelerate): a button dims to `0.85` while held; a filled one (Button primary and accent, CallToAction, View My Books, the yellow RowAction, the filled confirm answers of RowConfirmation and ConfirmDialog) also shrinks to `0.98`. Surfaces that open something dim the same way (`DimPressable`): search result, Loan, Hold, Saved, suggestion and recent-search rows, shelf covers, Announcement slides, the Home search bar, the tabs and the back button.
- **Chip press** (`120ms`, decelerate): a Chip or a Filters sheet Subject option grows to `1.045` while held. Dimming does not show on a white chip over a white screen; growing shows on white and yellow chips alike. It is a transform, so the row keeps its layout and the `48dp` tap stays where it was.
- **Tab focus** (`140ms`, decelerate): a tab's icon settles from `0.92` to full size as the tab becomes active, without bounce.
- **State** (`180ms`, decelerate): the switch knob slides `18px` and the track's blue fades with it, on the same value, so colour and knob never drift apart; a toast fades in as it rises `12px`.
- **Toast exit** (`150ms`, accelerate): a toast taken down (its time is up, Undo, or the screen that showed it went away) fades as it drops back `12px`, and can no longer be pressed while it goes. A new toast replaces the last at once.
- **Save** (`240ms`, decelerate) and **unsave** (`150ms`, decelerate): the Book page's Save fills yellow as its bookmark pops to `1.2` and settles, the clearest "it worked" in the app. Removing empties it without a pop, slowing into place like everything that changes on a control that stays put, so the change shows from its first frame. Both run on one value, so a Save turned back mid-fill goes back the way it came.
- **Reveal** (`200ms`, decelerate, opacity only): content fades in where it arrives, never moving, since its loading state already gave it its place. It starts a frame after the content is committed, once its native view exists: started on layout, which the new architecture reports before the view is mounted, the fade ran on nothing and the content popped in at the end. It covers the Home shelves (over the grey shelves, which stay drawn under them until the fade ends, so the screen never dips to white) and Announcements, Search results (after the spinner; a new search keeps the last results up, so they do not fade again), the Book page, an Announcement, Notifications, the borrowed confirmation, the Profile clearance card, the Loans, Holds and Saved lists (after their spinner; a segment chosen with its list already loaded shows it at once, while the highlight, set off by the press itself, glides) and the Digital ID, which also fades in each new code so the change shows.
- **Fill** (`180ms`, decelerate both ways, so the change shows from its first frame): a Chip's yellow and an account type's blue fade in when chosen and out when not, outline included, on a layer under the content. The label keeps its colour, so only the fill moves.
- **Skeleton pulse** (`700ms` each way, ease in and out): the grey Home shelves dim to `0.55` and come back while they wait.
- **Menu enter** (`180ms`, decelerate) and **menu exit** (`150ms`, accelerate): the Sort menu fades in as it drops `8px` into place under its chip, and fades out as it rises back once closed, unpressable while it goes. A choice sends it away in its press, before the new order is rendered.
- **Page dots**: the Announcements carousel's blue pill slides with the swipe, as the next dot steps aside, on the native driver; it has no duration of its own because it follows the finger. The row keeps one width, so nothing around it moves.
- **Dialog enter** (`220ms`, decelerate) and **dialog exit** (`150ms`, accelerate): a ConfirmDialog grows from `0.9` as it and its own scrim fade in, and goes back the same way, faster. The Modal itself does not animate, so its fade cannot hide the growth, and the window stays up until the exit ends.
- **Segment** (`200ms`, decelerate): the My Books highlight, one Heron Gold pill under the segments, glides to the chosen segment. It takes its first place without moving.
- **Tab bar show** (`220ms`, decelerate) and **tab bar hide** (`180ms`, accelerate): the floating tab bar and its backdrop fade as the bar drops `24px` while search mode or the keyboard needs the room, and come back the same way.
- **Spotlight tour** (`280ms`, `cubic-bezier(0.2, 0, 0, 1)`): the onboarding tour's dimmed hole glides from one target to the next, then its Heron Gold ring fades in around the new target (`160ms`) after fading out as the hole left (`120ms`). The coachmark card moves to its new place in `260ms`. Its copy fades out as it slides `6px` (`120ms`), then fades in from the other side (`160ms`). The hole is cut from slabs and corner pieces that only move and scale, so it runs on the native driver like everything else.
- **Sheet enter** (`280ms`, decelerate) and **sheet exit** (`180ms`, accelerate): the BottomSheet, the one focal motion. It exits faster than it enters.
- **Decelerate** is `Easing.out(Easing.cubic)`, for things arriving. **Accelerate** is `Easing.in(Easing.cubic)`, for things leaving.

**The Reduced Motion Rule.** When the system asks for reduced motion (Android "Remove animations"), read through `useReducedMotion()`, nothing travels or scales. Sheets, toasts (in and out), dialogs, the tab bar, the Sort menu the Save's yellow and a chosen Chip or account type crossfade in `150ms`, and revealed content fades in over `150ms`. The Save's bookmark does not pop. The carousel's pill moves to the new page at once when the slide settles. The Book page sheet jumps between its heights and opens and closes without sliding. The switch knob (with its blue) and the My Books highlight jump, and tab icons do not settle. Button presses keep their dimming. A held chip keeps its size and darkens instead: a black layer over it rises to `0.08` opacity, clipped to its corners. The Home shelf skeleton stops pulsing. The spotlight tour's hole, ring and card jump to each step, and only its copy fades, in `120ms`.

**The Interruption Rule.** Each animation runs on one `Animated.Value` per component, so a new target turns it around from where it is. Opening a sheet while it goes down sends it back up, a quick second tap on a switch reverses the knob mid-slide, the Sort chip tapped while its menu fades out brings it back, and a toast taken down while it arrives turns back from where it is.

## Do's and Don'ts

### Do:
- **Do** import every color, font size, radius, and spacing value from `apps/mobile/src/theme/tokens.ts`.
- **Do** use `lineHeightFor(size)` on every text style that sets a line height so Android never clips descenders.
- **Do** keep every touch target at least `48dp` tall/wide, using inset margins for compact visual chips.
- **Do** use `GLOSSARY.md` terms (Member, Book, Copy, Hold, Loan, Digital ID, Clearance) in all UI copy.

### Don't:
- **Don't** add gradients, glassmorphism, promotional banners, or dense consumer-social badges.
- **Don't** use iOS-style controls (Cupertino switches, iOS bottom bars) or heavy grey drop shadows.
- **Don't** invent raw hex colors, ad-hoc font sizes, or one-off corner radii inside screen or component files.
- **Don't** use any term `GLOSSARY.md` lists under _Avoid_ in copy or labels.
