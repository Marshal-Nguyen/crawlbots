# DESIGN.md — Commerce Research Hub (CRH)

> Authored using Open Design (`tech-utility` + `modern-minimal` synthesis, `frontend-design`, `ui-animation`, `impeccable-design-polish`).

## 1. Aesthetic Direction: *Obsidian Telemetry & Precision Ivory*

Commerce Research Hub is an internal enterprise e-commerce intelligence & competitor crawling workstation (US, UK, AU, EU). It is opened daily by analysts and operators comparing hundreds of SKUs, margins, ad creatives, and live crawl queues.

- **Brand Posture**: Authoritative, razor-sharp, data-dense yet effortlessly scannable — inspired by Linear, Stripe Dashboard, Datadog, and Vercel.
- **Contrast Architecture**:
  - **Command Chrome** (Sidebar / Auth visual showcase / Hero telemetry strip): Deep Obsidian (`#070B14` / `#0C1220`) with crisp hairline dividers (`rgba(148, 163, 184, 0.14)`) and luminous emerald-teal live telemetry indicators (`#14B8A6` / `#2DD4BF`).
  - **Working Canvas**: Crisp Alabaster (`#F4F6FA`) with pure white (`#FFFFFF`) elevated cards, `1px` structural hairline borders (`#E2E8F0` / `rgba(15, 23, 42, 0.08)`), subtle directional shadows only for elevation, and zero decorative clutter.
- **Anti-AI-Slop Guardrails**:
  - No gratuitous purple-pink gradients, no giant floating blur blobs, no unaligned icon rows, no heavy shadows on static cards.
  - Every badge, number, and surface accent carries semantic meaning (Own Store vs. Competitor, Verified vs. Unverified, Profitable vs. Unviable, Live Worker Online vs. Idle).

## 2. Color System

| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--crh-canvas` | `#F4F6FA` | Main application background |
| Surface | `--crh-surface` | `#FFFFFF` | Cards, tables, drawers, modals |
| Surface Subtle | `--crh-surface-subtle` | `#F8FAFC` | Recessed metric wells, table headers, form fields |
| Obsidian Primary | `--crh-obsidian` | `#070B14` | Command sidebar, hero telemetry banner, auth showcase |
| Obsidian Elevated | `--crh-obsidian-elevated` | `#0F172A` | Sidebar hover/active wells, command badges |
| Ink Primary | `--crh-ink` | `#0F172A` | Headings, primary data values |
| Ink Secondary | `--crh-ink-secondary` | `#475569` | Body text, descriptions, table secondary cells |
| Ink Muted | `--crh-ink-muted` | `#64748B` | Captions, metadata, timestamps |
| Hairline Border | `--crh-border` | `#E2E8F0` | Structural 1px borders |
| Brand Accent | `--crh-accent` | `#0D9488` | Primary CTAs, active indicators, company store baseline |
| Brand Accent Hover | `--crh-accent-hover` | `#0F766E` | Interactive hover on primary actions |
| Telemetry Glow | `--crh-telemetry` | `#2DD4BF` | Live signals on obsidian surfaces |
| Semantic Positive | `--crh-positive` | `#059669` | Profitable, Shopify confirmed, job succeeded |
| Semantic Warning | `--crh-warning` | `#D97706` | Needs verification, partial crawl, missing COGS |
| Semantic Danger | `--crh-danger` | `#E11D48` | Blocked/failed crawl, loss scenario, destructive action |
| Semantic Info | `--crh-info` | `#2563EB` | Running jobs, Meta ads, researching stage |

## 3. Typography

- **UI & Display**: `Plus Jakarta Sans` (via `next/font/google`, full Vietnamese diacritic support, geometric clarity, tight tracking `-0.02em` on headings).
- **Tabular Numerics & Telemetry**: `JetBrains Mono` (via `next/font/google`, `font-variant-numeric: tabular-nums`) for all prices, ROAS, CPA, margins, domains, job counts, and scores.
- **Hierarchy**:
  - Page Title: `20px–22px` (`text-xl font-bold tracking-tight`)
  - Section Title: `14px–15px` (`text-sm font-bold tracking-tight`)
  - KPI Metric: `26px–28px` (`font-mono font-bold tabular-nums tracking-tight`)
  - Body / Table Cells: `12px–13px` with generous breathing room and clear line-height.

## 4. Layout, Spacing & Elevation

- **App Shell**: Sticky frosted light-glass top utility bar (`h-16`) + persistent dark Obsidian left navigation rail (`w-64` on desktop, slide-over drawer on mobile) + max-width `1600px` fluid workspace canvas.
- **Border Radius**: `16px` (`rounded-2xl`) for major panels/cards, `12px` (`rounded-xl`) for controls/inputs/inner wells, `8px`–`9999px` for status pills.
- **Elevation**: Hairline border + ultra-soft `0 1px 2px rgba(15, 23, 42, 0.04)` at rest; crisp hover lift (`border-slate-300/90` + `0 6px 20px -6px rgba(15, 23, 42, 0.08)`) only on interactive cards.

## 5. Motion Discipline (Open Design `ui-animation`)

- **Curves**:
  - Enter: `cubic-bezier(0.22, 1, 0.36, 1)` (`180–240ms`)
  - Move / Drawer: `cubic-bezier(0.25, 1, 0.5, 1)` (`220–280ms`)
  - Press: `scale(0.985)` immediate feedback (`100ms`), `touch-action: manipulation`
- **Rules**: Animate only `transform`, `opacity`, `background-color`, `border-color`, `color`, `box-shadow`. Never `transition: all`. Respect `prefers-reduced-motion: reduce`.

## 6. Visual Assets

- `/images/auth-hero-bg.png` — Split-screen obsidian topographic telemetry artwork for Login & Workspace creation.
- `/images/cockpit-banner-bg.png` — Subtle obsidian-emerald coordinate backdrop for the Overview Command Banner and Unified Crawler Engine header.
- `src/app/icon.svg` & `/images/brand-mark.png` — Crisp geometric radar/prism CRH brand emblem.
