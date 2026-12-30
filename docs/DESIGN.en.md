# Local AI Studio — Atelier

[Русский](DESIGN.md) | English

## Purpose and character

This is a personal local workspace, not a promotional website. It should feel like a well-made desktop tool: a calm canvas, expressive but sparing typography, clear navigation, and a short path from request to result. Data and models remain on Studio. The UI describes existing actions and states and does not promise nonexistent features.

## References (reviewed December 23, 2026)

- [Web Tactics services page on Referest](https://referest.ru/screens/web-tactics) and [original website](https://webtactics.org/): large expressive typography, contrast between headline and body text, strict grid, asymmetry and editorial rhythm. Do not copy the futuristic dark aesthetic, cursor or agency logo; adapt visual hierarchy principles to a work application.
- [ChatGPT Projects](https://help.openai.com/en/articles/10169521): project context with chats and files side by side. Use a calm workspace, familiar composer and independently accessible history. Do not copy branding or present Studio as ChatGPT.
- [OpenAI: How we built Intelligent UI](https://openai.com/index/how-we-built-intelligent-ui/): visualization and interactive components where needed, native surfaces and speed instead of decorative effects.

## Color system

A single warm terracotta accent instead of mixed purple, cyan and pink. Green specifically indicates positive status; red represents errors and cancellation. Color is never the sole state indicator.

| Role | Dark | Light |
| --- | --- | --- |
| Background | #211c19 | #f5eee5 |
| Navigation | #29211e | #efe5d9 |
| Surface | #2d2521 | #fff9f1 |
| Secondary surface | #352b26 | #f2e7db |
| Inputs | #271f1c | #f9f3eb |
| Text | #f3e8de | #30241e |
| Muted text | #b9a79a | #756457 |
| Accent/primary button | #d8aa91 | #905c48 |
| Primary button text | #2c201a | #fff9f1 |
| Border | #54463d | #d8c6b6 |
| Done | #a6c4ac | #49735b |
| Error | #f4a49b | #a03539 |

Aim for a minimum 4.5:1 text contrast ratio. Focus has its own 2 px accent outline. Errors and warnings have textual explanations, not just colored icons.

## Typography, grid and shapes

- Primary typeface is the installed local Manrope, with system Segoe UI fallback. Home, sign-in and empty-chat hero headlines use Georgia, normal weight: one editorial accent rather than decorative type everywhere.
- Work-page headings are more compact; the hierarchy continues through size, weight and spacing. Body text 14–16 px, captions 11–12 px (at least 10 px for dense data).
- Spacing scale 4 / 8 / 12 / 16 / 24 / 32 px. Panel radius 16 px, regular button 10 px; rectangular shapes rather than universal pills. Pills are suitable for Send and short status labels.
- No neon button gradients, endless glows, decorative background grid or identical colorful icon cards. Shadows only for raised dialogs and focusable surfaces. Retain the interactive universe with four orbits, particles and irregular satellites, and calm sign-in background as distinctive functional details.

## Work pages

1. **Home:** asymmetric editorial heading with separate real sphere; resources in a compact strip; quick tools as horizontal rows rather than banners.
2. **Chat and Code:** neutral reading canvas, distinct user messages, assistant response without a box, calm history, composer as the main interaction surface; readable code and attachments.
3. **Charts:** data canvas, legend, parameters; no decorative landing page around the graph.
4. **Analytics / Agent:** clear configuration/execution section, visible status and phases, emphasized action.
5. **Files / Projects / Hooks:** compact tables and rows with explicit actions, separate forms and preview areas; no pretend statistics cards.
6. **Images / Photo enhancement / Speech / OCR / Speech to text / Video / Video smoothing:** one shared structure for settings and preview, without oversized headings; visual results get the needed space.
7. **Guide:** readable documentation with section navigation.
8. **Models:** dense descriptive cards, truthful availability/memory indicators and no overlapping badges; tall picker scrolls independently from heading.
9. **Tasks and PC manager:** real metrics and states rather than constant redraw for animation.

## Motion and accessibility

An event is the reason for motion: page changes, new results, opening menus, mode changes, presses or transfer completion. Meaning first, effect second. Response 80–150 ms; transitions 180–320 ms; large appearances up to 440 ms. Do not animate card/row width or replay old task animations on every update. On iPhone and narrow screens, preserve real control size and avoid horizontal page scrolling; tables and lists scroll internally. Respect system prefers-reduced-motion. Fixed sizing of the model list must not affect secrets or project-open dialogs.

## Language

The initial authenticated-owner choice must be clear without depending on the selected language. English and Russian are presented in their own names. The preference is shared across authenticated clients; technical storage paths, identifiers and attachment names remain stable. Localized labels and the read-only language badge should match the existing restrained controls. Keep the dialog responsive, accessible and consistent with both themes and reduced-motion behavior.

## Implementation

- app/public/studio-design.css: common tokens, workspaces and adaptation; loaded after functional styles.
- app/public/studio-motion.css: common event-driven transitions.
- app/public/studio-startup.css: startup and navigation transitions.
- Existing CSS and JS preserve functional selectors and API. The palette is coordinated with the WPF launcher. No external web fonts or new animation library.
- Before release: visually inspect desktop/phone and both themes; verify no horizontal overflow; separately check model list, modal forms, chat/attachments, project, media and status.

## Shared window motion

- Every new modal, confirmation, mini window and menu must animate both opening and closing (190 ms opacity, slight translation and scale). Use `app/public/studio-modal-motion.css` and `window.StudioModalMotion.remove(node)` for temporary DOM nodes; do not introduce independent timers or remove the visible DOM before the exit completes.
- Prefer native `<dialog>` with `showModal()` / `close()`. Closing, aborting requests, stopping camera/microphone/voice previews, clearing secrets, resolving promises and focus restoration are immediate. Only dismounting the visual shell may wait; the closed shell must not accept input. Nonmodal mini panels can use `studio-popover-motion` and `StudioModalMotion.conceal(node, hide)` / `reveal(node, show)` to retain a closing paint box while immediately updating hidden/inert state; use the shared remove helper for transient nodes. Respect system `prefers-reduced-motion` and Studio's motion-off option.
- For every new window test opening AND closing, Escape, appropriate close button/backdrop, rapid reopening, focus, no orphaned overlay, mobile/desktop, both themes and reduced motion. Regression: `node app/tests/studio-modal-motion-browser-smoke.mjs`. Cosmos retains its separate fullscreen geometry animation.
