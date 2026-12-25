import React from 'react'

export interface ChartLegendItem {
  label: string
  color: string
  active?: boolean
  onClick?: () => void
}

export interface ChartFrameProps {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  height?: number
  viewWidth?: number
  viewHeight?: number
  legend?: ChartLegendItem[] | React.ReactNode
  headerRight?: React.ReactNode
  footer?: React.ReactNode
  ariaLabel?: string
  empty?: boolean
  emptyText?: string
  className?: string
  svgRef?: React.Ref<SVGSVGElement>
  overlay?: React.ReactNode
  onSvgPointerMove?: (event: React.PointerEvent<SVGSVGElement>) => void
  onSvgPointerLeave?: (event: React.PointerEvent<SVGSVGElement>) => void
  children?: React.ReactNode
}

function isLegendItemArray(value: ChartFrameProps['legend']): value is ChartLegendItem[] {
  return Array.isArray(value)
}

/**
 * Responsive SVG container card following Editorial Calm surface discipline.
 */
export function ChartFrame({
  title,
  subtitle,
  height = 260,
  viewWidth = 640,
  viewHeight,
  legend,
  headerRight,
  footer,
  ariaLabel,
  empty = false,
  emptyText = '暂无数据',
  className,
  svgRef,
  overlay,
  onSvgPointerMove,
  onSvgPointerLeave,
  children,
}: ChartFrameProps): React.ReactElement {
  const resolvedViewHeight = viewHeight ?? height
  const hasHeader = Boolean(title || subtitle || headerRight)
  const label = ariaLabel ?? (typeof title === 'string' ? title : '图表')

  return (
    <figure className={['dsh-iui-viz-frame', className].filter(Boolean).join(' ')}>
      {hasHeader && (
        <figcaption className="dsh-iui-viz-header">
          <div className="dsh-iui-viz-titles">
            {title && <div className="dsh-iui-viz-title">{title}</div>}
            {subtitle && <div className="dsh-iui-viz-subtitle">{subtitle}</div>}
          </div>
          {headerRight && <div className="dsh-iui-viz-header-right">{headerRight}</div>}
        </figcaption>
      )}

      {legend &&
        (isLegendItemArray(legend) ? (
          legend.length > 0 && (
            <div className="dsh-iui-viz-legend" role="list">
              {legend.map((item, idx) => {
                const inactive = item.active === false
                const content = (
                  <>
                    <span
                      className="dsh-iui-viz-legend-swatch"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="dsh-iui-viz-legend-label">{item.label}</span>
                  </>
                )
                return item.onClick ? (
                  <button
                    key={`${item.label}-${idx}`}
                    type="button"
                    className={`dsh-iui-viz-legend-item is-interactive${inactive ? ' is-inactive' : ''}`}
                    aria-pressed={!inactive}
                    onClick={item.onClick}
                  >
                    {content}
                  </button>
                ) : (
                  <span
                    key={`${item.label}-${idx}`}
                    role="listitem"
                    className={`dsh-iui-viz-legend-item${inactive ? ' is-inactive' : ''}`}
                  >
                    {content}
                  </span>
                )
              })}
            </div>
          )
        ) : (
          <div className="dsh-iui-viz-legend">{legend}</div>
        ))}

      <div className="dsh-iui-viz-stage" style={empty ? undefined : { minHeight: height }}>
        {empty ? (
          <div className="dsh-iui-viz-empty" style={{ minHeight: Math.min(height, 140) }}>
            {emptyText}
          </div>
        ) : (
          <svg
            ref={svgRef}
            className="dsh-iui-viz-svg"
            viewBox={`0 0 ${viewWidth} ${resolvedViewHeight}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={label}
            style={{ maxHeight: height }}
            onPointerMove={onSvgPointerMove}
            onPointerLeave={onSvgPointerLeave}
          >
            {children}
          </svg>
        )}
        {!empty && overlay}
      </div>

      {footer && <div className="dsh-iui-viz-footer">{footer}</div>}
    </figure>
  )
}

/**
 * Estimates SVG text width accounting for CJK / full-width glyphs.
 */
function estimatePillTextWidth(text: string): number {
  let width = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    // CJK Unified Ideographs, punctuation, fullwidth forms, Kana, Hangul
    if (
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      width += 10.6
    } else {
      width += 6.1
    }
  }
  return Math.max(20, Math.ceil(width))
}

export interface ReferenceLineProps {
  orientation: 'horizontal' | 'vertical'
  position: number
  start: number
  end: number
  label?: string
  color?: string
  dashArray?: string
  strokeWidth?: number
  labelAlign?: 'start' | 'middle' | 'end'
  className?: string
}

/**
 * Pure SVG dashed reference line (target, baseline, today, market price)
 * with a CJK-aware pill label background.
 */
export function ReferenceLine({
  orientation,
  position,
  start,
  end,
  label,
  color = 'var(--dsh-iui-text-muted, #64748b)',
  dashArray = '4 3',
  strokeWidth = 1.25,
  labelAlign = 'end',
  className,
}: ReferenceLineProps): React.ReactElement | null {
  if (!Number.isFinite(position) || !Number.isFinite(start) || !Number.isFinite(end)) {
    return null
  }

  const isHorizontal = orientation === 'horizontal'
  const x1 = isHorizontal ? start : position
  const y1 = isHorizontal ? position : start
  const x2 = isHorizontal ? end : position
  const y2 = isHorizontal ? position : end

  let pillX = 0
  let pillY = 0
  let pillW = 0
  const pillH = 18

  if (label) {
    pillW = estimatePillTextWidth(label) + 12
    const minCoord = Math.min(start, end)
    const maxCoord = Math.max(start, end)

    if (isHorizontal) {
      if (labelAlign === 'start') pillX = minCoord + 2
      else if (labelAlign === 'middle') pillX = (minCoord + maxCoord) / 2 - pillW / 2
      else pillX = maxCoord - pillW - 2
      pillY = position - pillH / 2
    } else {
      pillX = position - pillW / 2
      if (labelAlign === 'start') pillY = minCoord + 2
      else if (labelAlign === 'end') pillY = maxCoord - pillH - 2
      else pillY = (minCoord + maxCoord) / 2 - pillH / 2
    }
  }

  return (
    <g className={['dsh-iui-viz-refline', className].filter(Boolean).join(' ')}>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={dashArray}
      />
      {label && (
        <g className="dsh-iui-viz-refline-pill" pointerEvents="none">
          <rect
            x={pillX}
            y={pillY}
            width={pillW}
            height={pillH}
            rx={4}
            ry={4}
            fill="var(--dsh-iui-surface, #ffffff)"
            stroke={color}
            strokeWidth={0.9}
          />
          <text
            x={pillX + pillW / 2}
            y={pillY + pillH / 2}
            dominantBaseline="central"
            textAnchor="middle"
            fontSize={10.5}
            fontWeight={600}
            fill={color}
            className="dsh-iui-viz-refline-text"
          >
            {label}
          </text>
        </g>
      )}
    </g>
  )
}

export interface BandAreaPoint {
  x: number
  low: number
  high: number
}

export interface BandAreaProps {
  points: readonly BandAreaPoint[]
  fill?: string
  stroke?: string
  strokeWidth?: number
  opacity?: number
  className?: string
}

/**
 * Pure SVG shaded polygon band for valuation corridors (P10–P90) or confidence intervals.
 */
export function BandArea({
  points,
  fill = 'rgba(77, 107, 254, 0.14)',
  stroke,
  strokeWidth = 1,
  opacity = 1,
  className,
}: BandAreaProps): React.ReactElement | null {
  const valid = points.filter(
    (p) => Number.isFinite(p.x) && Number.isFinite(p.low) && Number.isFinite(p.high),
  )
  if (valid.length < 2) return null

  const upper = valid.map((p) => `${p.x},${p.high}`)
  const lower = [...valid].reverse().map((p) => `${p.x},${p.low}`)
  const polygonPoints = [...upper, ...lower].join(' ')

  return (
    <polygon
      className={['dsh-iui-viz-band', className].filter(Boolean).join(' ')}
      points={polygonPoints}
      fill={fill}
      fillOpacity={opacity}
      stroke={stroke}
      strokeWidth={stroke ? strokeWidth : 0}
      strokeLinejoin="round"
    />
  )
}

export interface CrosshairProps {
  x?: number | null
  y?: number | null
  xMin?: number
  xMax?: number
  yMin?: number
  yMax?: number
  color?: string
  dashArray?: string
}

/**
 * Lightweight SVG crosshair guide lines rendered during hover inspection.
 */
export function Crosshair({
  x,
  y,
  xMin = 0,
  xMax = 0,
  yMin = 0,
  yMax = 0,
  color = 'var(--dsh-iui-border-strong, rgba(15, 23, 42, 0.25))',
  dashArray = '3 3',
}: CrosshairProps): React.ReactElement | null {
  const showX = typeof x === 'number' && Number.isFinite(x) && yMax !== yMin
  const showY = typeof y === 'number' && Number.isFinite(y) && xMax !== xMin
  if (!showX && !showY) return null

  return (
    <g className="dsh-iui-viz-crosshair" pointerEvents="none">
      {showX && (
        <line
          x1={x}
          y1={yMin}
          x2={x}
          y2={yMax}
          stroke={color}
          strokeWidth={1}
          strokeDasharray={dashArray}
        />
      )}
      {showY && (
        <line
          x1={xMin}
          y1={y}
          x2={xMax}
          y2={y}
          stroke={color}
          strokeWidth={1}
          strokeDasharray={dashArray}
        />
      )}
    </g>
  )
}

export interface ChartTooltipItem {
  label: string
  value: React.ReactNode
  color?: string
}

export interface ChartTooltipProps {
  x: number
  y: number
  visible?: boolean
  title?: React.ReactNode
  items?: ChartTooltipItem[]
  align?: 'auto' | 'left' | 'right'
  containerWidth?: number
  className?: string
  children?: React.ReactNode
}

/**
 * Translucent tabular-nums tooltip positioned inside a ChartFrame stage.
 * Automatically flips left when approaching the right container edge.
 */
export function ChartTooltip({
  x,
  y,
  visible = true,
  title,
  items,
  align = 'auto',
  containerWidth = 640,
  className,
  children,
}: ChartTooltipProps): React.ReactElement | null {
  if (!visible || !Number.isFinite(x) || !Number.isFinite(y)) return null

  const flipLeft = align === 'left' || (align === 'auto' && x > containerWidth * 0.62)
  const style: React.CSSProperties = {
    left: x,
    top: Math.max(8, y - 10),
    transform: flipLeft ? 'translate(calc(-100% - 10px), -12%)' : 'translate(10px, -12%)',
  }

  return (
    <div
      className={['dsh-iui-viz-tooltip', className].filter(Boolean).join(' ')}
      style={style}
      role="tooltip"
    >
      {title && <div className="dsh-iui-viz-tooltip-title">{title}</div>}
      {items && items.length > 0 && (
        <div className="dsh-iui-viz-tooltip-list">
          {items.map((item, idx) => (
            <div key={`${item.label}-${idx}`} className="dsh-iui-viz-tooltip-row">
              <span className="dsh-iui-viz-tooltip-key">
                {item.color && (
                  <span
                    className="dsh-iui-viz-tooltip-dot"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                )}
                {item.label}
              </span>
              <span className="dsh-iui-viz-tooltip-val">{item.value}</span>
            </div>
          ))}
        </div>
      )}
      {children}
    </div>
  )
}
