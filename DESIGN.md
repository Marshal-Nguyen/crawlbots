# DESIGN.md — Commerce Research Hub (CRH)

> Synthesized from the Dribbble **SaaS Marketing Dashboard Design Concept** reference (`26386815`) and refined with `/dashboard-design` and `/frontend-ui-engineering` principles.

## 1. Aesthetic Direction: *Quiet Precision Bento & Signal Coral*

Commerce Research Hub (CrawlBot) is an internal enterprise e-commerce intelligence & competitor crawling workstation (US, UK, AU, EU, VN). Analysts and operators use it daily to scan Niche Trends (`R` / `TR`), audit competitor catalogs & ads, model 3-tier Unit Economics, score opportunities, and run campaign experiments.

- **Brand Posture**: Calm, airy, high-density precision — inspired by Swiss editorial dashboards and modern minimalist SaaS intelligence workspaces.
- **Surface Hierarchy (Light-Mode-First + Native Dark Mode Toggle)**:
  - **App Shell & Canvas**: Seamless cool pale slate-gray (`#F2F4F7` light / `#0D1117` dark). The sidebar sits directly on the canvas with **no heavy dark wall**; active navigation items lift cleanly as pure-white (`#FFFFFF`) elevated pills (`shadow-crh-pill`).
  - **Elevated Bento Cards**: Pure white (`#FFFFFF` light / `#161B22` dark) with `1px` structural hairline borders (`#E4E7EC` / `#2A313C`) and `18px–20px` rounded geometry.
  - **Tonal Bento Containers**: Subtle cool-tinted panels (`#F7F9FB` light / `#1C2128` dark) that house nested pure-white mini-KPI cards (Right Rail widgets, Google Advertiser Dossier, Google Trends Brief).
- **Anti-AI-Slop Guardrails**:
  - Zero decorative purple/violet gradients, zero dot-grid background clutter, zero redundant text banners pushing data below the fold.
  - Surgical accent discipline: **Signal Coral (`#E24D2E`)** is reserved strictly for primary CTAs, active trend series, focal highlights, and selected states — paired with calm **Cerulean Steel (`#4A85C5`)** as the secondary data series & category accent.

## 2. Color System

| Role | Token | Light Value | Dark Value (`[data-theme="dark"]`) | Usage |
| :--- | :--- | :--- | :--- | :--- |
| Canvas / Shell | `--crh-canvas` | `#F2F4F7` | `#0D1117` | Seamless sidebar + main workspace backdrop |
| Surface | `--crh-surface` | `#FFFFFF` | `#161B22` | Cards, active nav pills, tables, drawers, modals |
| Surface Tonal | `--crh-surface-tonal` | `#F7F9FB` | `#1C2128` | Right-rail bento containers, recessed KPI wells |
| Surface Subtle | `--crh-surface-subtle` | `#F8F9FB` | `#21262D` | Table headers, input fields, segmented tracks |
| Ink Primary | `--crh-ink` | `#171A1F` | `#F0F3F6` | Headings, primary data values, active tab labels |
| Ink Secondary | `--crh-ink-secondary` | `#4B5563` | `#B1BAC4` | Body copy, descriptions, table secondary cells |
| Ink Muted | `--crh-ink-muted` | `#7D8590` | `#8B949E` | Captions, axis labels, timestamps, metadata |
| Hairline Border | `--crh-border` | `#E4E7EC` | `#2A313C` | Structural 1px borders |
| Primary Accent (Signal Coral) | `--crh-accent` | `#E24D2E` | `#F06449` | Primary CTAs, active highlights, Trend series (`TR`), inline expandable highlight |
| Accent Hover | `--crh-accent-hover` | `#CC3F22` | `#E24D2E` | Interactive hover on primary actions |
| Accent Soft | `--crh-accent-soft` | `#FDECE8` | `rgba(240, 100, 73, 0.14)` | Tinted coral CTAs, active chips, coral pill badges |
| Secondary Data (Cerulean) | `--crh-secondary` | `#4A85C5` | `#6BA3DE` | Secondary chart series (`R`), niche tags, Ads counts |
| Semantic Positive | `--crh-positive` | `#159B69` | `#3FB984` | Winning products, profitable margin, worker online |
| Semantic Warning | `--crh-warning` | `#D9941A` | `#E6A93B` | Early trend creative, partial crawl, missing COGS |
| Semantic Danger | `--crh-danger` | `#D92D4B` | `#F85149` | Stop-loss alert, blocked/failed crawl, destructive actions |

## 3. Typography

- **UI & Display**: `Plus Jakarta Sans` (via `next/font/google`, full Vietnamese diacritic support, tight `-0.02em` tracking on headings).
- **Tabular Numerics & Telemetry**: `JetBrains Mono` (`font-variant-numeric: tabular-nums`) for all prices, R/TR ranks, ROAS, CPA, margins, domains, job counters, and radial scores.
- **Scale**:
  - Page Title: `18px–20px` (`text-lg sm:text-xl font-bold tracking-tight`)
  - Section Title: `14px` (`text-sm font-bold`)
  - KPI Hero Metric: `22px–26px` (`font-mono font-extrabold tabular-nums`)
  - Dense Table / Micro-meta: `11px–12px`

## 4. Layout & Signature Components

- **App Shell**:
  - **Seamless Left Sidebar (`w-64`)**: Wireframe globe brand mark with coral signal dot, pure-white elevated active nav pill, **expandable vertical tree-connector sub-navigation** for multi-tab sections (`2. Kho Sản phẩm`, `3. Đối thủ, Crawl & Ads`, `4. Tính lời & Chấm điểm`), Unified Crawler status pill, and **Light / Dark Theme Switcher Pill** (`localStorage` + `data-theme`, zero-flash boot script in `layout.tsx`).
  - **Top Utility Bar (`h-16`)**: Rounded-pill **Global Command Search (`⌘K`)** across Products, Stores, Niches & Ads, Live Crawl Progress indicator, Workspace Switcher pill + quick edit/create triggers, circular **Notification Bell** popover (Worker status + 5 recent jobs), and User Avatar chip.
- **Overview Dashboard (Asymmetric 2-Column Quiet Bento ~68% / ~32%)**:
  - **Unified 6-Metric Horizontal KPI Strip** separated by vertical hairlines.
  - **Interactive Multi-Series SVG Trends Chart** (`14D` / `30D` + `So giá CTY` toggle) with vertical dashed crosshair, Signal Coral active date pill on X-axis, ringed point markers, and floating dark tooltip.
  - **Folder-Tabbed Intelligence Table** (`Tín hiệu R/TR`, `Sản phẩm mới 7d`, `Biến động giá`, `Ngách đang soi`) with **Inline Signal-Coral-Outlined Expandable Detail Row** featuring a **Circular Radial Score Gauge** and direct workflow CTAs.
  - **Right Bento Rail**: *Radar Ngách* widget (nested pure-white mini-KPIs, 3-segment SVG Donut Ring, 4-thumbnail visual product strip) and *Xung nhịp Crawl & Ads (7D)* widget (7-day rounded capsule bar chart + telemetry list).
- **Opportunity Scoring Gauge**: Dribbble-inspired circular SVG radial gauge (`score / 5.0`) inside the right-hand Verdict Card.

## 5. Motion & Accessibility Discipline

- **Curves**: Enter `cubic-bezier(0.22, 1, 0.36, 1)` (`180–240ms`), Move `cubic-bezier(0.25, 1, 0.5, 1)`, Press `scale(0.985)` (`100ms`).
- **Accessibility**: `focus-visible` Signal Coral rings, ARIA roles/tabs/press states, keyboard `⌘K` global search + `Esc` modal/drawer dismissal, WCAG AA contrast in both light and dark modes, zero horizontal overflow at `390px` mobile viewport.
