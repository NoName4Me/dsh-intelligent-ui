# dsh-intelligent-ui Design Spec — "Editorial Calm"

Aesthetic direction for DeepSeek Harness (`dsh` 0.3.0+): generated UI should feel **typeset inline inside the conversation**, not like a heavy enterprise admin widget stuffed into a chat bubble.

## 1. Surface Hierarchy (Anti-Box-in-Box)

Never stack three bordered containers (`fence border > card border > metric border`). Use three quiet surface levels:

| Level | Token | Usage |
| :--- | :--- | :--- |
| `surface-0` | `transparent` | The `dsh-ui` fence root itself sits flush with the assistant message flow. Zero outer card border, zero permanent header bar. |
| `surface-1` | `--dsh-iui-surface-subtle` | Quiet tinted background for inline metrics, filter bars, SQL blocks, and callouts — **borderless or hairline only**. |
| `surface-2` | `--dsh-iui-surface` | Single crisp card surface for interactive units (calculators, chart cards, comparison options, quiz cards), with hairline border and minimal shadow. |

## 2. Hover-Only Chrome

The `dsh-ui` fence wrapper keeps the chat stream visually serene:
- Default state: **no permanent header bar**, no pack badge spam.
- Hover / keyboard focus / streaming / status toast: a compact translucent pill floats in the top-right corner with:
  - subtle `Streaming` pulse (only while streaming)
  - transient action toast (e.g., `已发送下钻追问`)
  - `预览 / 源码` icon/text toggle
  - `复制` button

## 3. Chat Column Width Discipline (~720px)

`.dsh-iui-root` declares `container-type: inline-size; container-name: dsh-iui;`.
- `>= 560px`: multi-column grids (`Grid`, `KpiGrid`, `Compare`) breathe cleanly side by side.
- `< 560px`: dense 3–4 column grids gracefully reflow to 2 columns; funnel rows tighten.
- `< 400px`: collapse to single column with full-width controls.

## 4. Typography & Numeric Rhythm

- Sans stack inherits cleanly from `dsh` / system UI (`-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", ...`).
- Every KPI, metric, table numeric cell, slider value, and chart tooltip uses `font-variant-numeric: tabular-nums` so numbers never jitter horizontally while streaming or dragging sliders.
- Labels are quiet (`12px`, `--dsh-iui-text-muted`, `500` weight); primary values are confident (`22–24px`, `650–700`, `-0.025em` tracking).

## 5. DeepSeek-Harmonized Palette

All surfaces/text/borders bind directly onto `dsh`'s `--dsw-alias-*` tokens with light/dark fallbacks:
- Primary accent: DeepSeek blue (`--dsw-alias-state-business-primary`, fallback `#4d6bfe`)
- Chart series (calm, high-contrast, colorblind-friendly):
  1. `#4d6bfe` (Cobalt)
  2. `#10b981` (Emerald)
  3. `#f59e0b` (Amber)
  4. `#8b5cf6` (Violet)
  5. `#06b6d4` (Cyan)
  6. `#ec4899` (Rose)

## 6. Motion

Subtle, purposeful micro-transitions only (`120–220ms ease`):
- Floating chrome opacity & slight vertical lift
- Segmented control active surface & toggle thumb
- Accordion panel height / chevron rotation
- Bar / waterfall / funnel / progress width transitions
- Respect `prefers-reduced-motion: reduce`.
