import React, { useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import {
  BrushRange,
  ChartFrame,
  ChartTooltip,
  Crosshair,
  VIZ_PALETTE,
  createLinearScale,
  downsampleIndices,
  formatCompact,
  formatPercent,
  marketColor,
  niceDomain,
  niceTicks,
} from '@dsh-iui/viz'
import { computeMovingAverage } from './utils.js'

const barSchema = z.object({
  date: z.string(),
  open: z.coerce.number(),
  high: z.coerce.number(),
  low: z.coerce.number(),
  close: z.coerce.number(),
  volume: z.coerce.number().optional(),
})

const annotationSchema = z.object({
  date: z.string(),
  label: z.string(),
  tone: z.enum(['info', 'positive', 'danger']).optional(),
})

type Bar = z.infer<typeof barSchema>

interface CandlestickViewProps {
  symbol: string
  title?: string
  currency?: string
  data: Bar[]
  mas: number[]
  showVolume: boolean
  annotations?: z.infer<typeof annotationSchema>[]
  height: number
  colorScheme: 'cn' | 'intl'
  dataAsOf?: string
  source?: string
}

const MA_COLORS = [VIZ_PALETTE[2], VIZ_PALETTE[0], VIZ_PALETTE[3], VIZ_PALETTE[4]]

function CandlestickView({
  symbol,
  title,
  currency,
  data,
  mas,
  showVolume,
  annotations,
  height,
  colorScheme,
  dataAsOf,
  source,
}: CandlestickViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const total = data.length

  const [range, setRange] = useState<[number, number]>(() => [
    Math.max(0, total - 60),
    Math.max(0, total - 1),
  ])
  const [enabledMas, setEnabledMas] = useState<Set<number>>(() => new Set(mas))
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const clampedStart = Math.max(0, Math.min(Math.max(0, total - 1), range[0]))
  const clampedEnd = Math.max(clampedStart, Math.min(Math.max(0, total - 1), range[1]))

  const hasVolumeData = showVolume && data.some((d) => typeof d.volume === 'number' && d.volume > 0)

  const maSeriesMap = useMemo(() => {
    const closes = data.map((d) => d.close)
    const map = new Map<number, (number | null)[]>()
    for (const p of mas) {
      map.set(p, computeMovingAverage(closes, p))
    }
    return map
  }, [data, mas])

  const visibleBars = useMemo(
    () => data.slice(clampedStart, clampedEnd + 1),
    [data, clampedStart, clampedEnd],
  )

  const viewWidth = 640
  const viewHeight = height
  const padLeft = 52
  const padRight = 14
  const padTop = 14
  const padBottom = 26
  const innerW = viewWidth - padLeft - padRight
  const innerH = Math.max(100, viewHeight - padTop - padBottom)
  const priceH = hasVolumeData ? Math.round(innerH * 0.72) : innerH
  const volGap = hasVolumeData ? 12 : 0
  const volTop = padTop + priceH + volGap
  const volH = hasVolumeData ? Math.max(28, innerH - priceH - volGap) : 0

  const [priceMin, priceMax] = useMemo(() => {
    let lo = Infinity
    let hi = -Infinity
    for (let i = clampedStart; i <= clampedEnd; i++) {
      const b = data[i]
      if (!b) continue
      if (b.low < lo) lo = b.low
      if (b.high > hi) hi = b.high
      for (const p of mas) {
        if (!enabledMas.has(p)) continue
        const mv = maSeriesMap.get(p)?.[i]
        if (typeof mv === 'number' && Number.isFinite(mv)) {
          if (mv < lo) lo = mv
          if (mv > hi) hi = mv
        }
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 100]
    return niceDomain(lo, hi, 0.06)
  }, [data, clampedStart, clampedEnd, mas, enabledMas, maSeriesMap])

  const maxVolume = useMemo(() => {
    let max = 0
    for (const b of visibleBars) {
      if (typeof b.volume === 'number' && b.volume > max) max = b.volume
    }
    return max > 0 ? max : 1
  }, [visibleBars])

  const priceScale = useMemo(
    () => createLinearScale([priceMin, priceMax], [padTop + priceH, padTop]),
    [priceMin, priceMax, padTop, priceH],
  )
  const volScale = useMemo(
    () => createLinearScale([0, maxVolume], [volTop + volH, volTop]),
    [maxVolume, volTop, volH],
  )
  const priceTicks = useMemo(() => niceTicks(priceMin, priceMax, 4), [priceMin, priceMax])
  const xTickIndices = useMemo(() => downsampleIndices(visibleBars.length, 6), [visibleBars.length])

  const slotW = visibleBars.length > 0 ? innerW / visibleBars.length : innerW
  const bodyW = Math.max(2, Math.min(18, slotW * 0.62))
  const barCenterX = (visIdx: number) => padLeft + (visIdx + 0.5) * slotW

  const toggleMa = (period: number) => {
    setEnabledMas((prev) => {
      const next = new Set(prev)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (visibleBars.length === 0 || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    if (rect.width <= 0) return
    const svgX = ((e.clientX - rect.left) / rect.width) * viewWidth
    const relIdx = Math.floor((svgX - padLeft) / slotW)
    if (relIdx >= 0 && relIdx < visibleBars.length) {
      setHoverIdx(relIdx)
    } else {
      setHoverIdx(null)
    }
  }

  const activeVisIdx = hoverIdx !== null && hoverIdx < visibleBars.length ? hoverIdx : visibleBars.length - 1
  const activeBar = visibleBars[activeVisIdx]
  const prevGlobalBar = data[clampedStart + activeVisIdx - 1]
  const refClose = prevGlobalBar ? prevGlobalBar.close : activeBar?.open ?? 0
  const changePct = activeBar && refClose > 0 ? ((activeBar.close - refClose) / refClose) * 100 : 0
  const activeDirection: 'up' | 'down' | 'flat' = !activeBar
    ? 'flat'
    : activeBar.close > activeBar.open
      ? 'up'
      : activeBar.close < activeBar.open
        ? 'down'
        : 'flat'

  const annotationMap = useMemo(() => {
    const map = new Map<string, { label: string; tone?: 'info' | 'positive' | 'danger' }>()
    for (const a of annotations ?? []) {
      map.set(a.date, a)
    }
    return map
  }, [annotations])

  const upColor = marketColor('up', colorScheme)
  const downColor = marketColor('down', colorScheme)

  const footerContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {total > 2 && (
        <BrushRange
          labels={data.map((d) => d.date)}
          start={clampedStart}
          end={clampedEnd}
          minSpan={Math.min(2, total)}
          onChange={(s, e) => setRange([s, e])}
          ariaLabel="K线时间区间"
        />
      )}
      {(dataAsOf || source) && (
        <div className="dsh-iui-fin-footmeta">
          <span>{colorScheme === 'cn' ? '红涨绿跌 (CN)' : '绿涨红跌 (INTL)'}</span>
          <span>
            {[dataAsOf ? `截至 ${dataAsOf}` : '', source ? `来源：${source}` : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      )}
    </div>
  )

  return (
    <ChartFrame
      title={title ?? `${symbol} K线图`}
      subtitle={
        activeBar && (
          <div className="dsh-iui-fin-ohlc-bar" data-testid="candlestick-ohlcv">
            <span>{activeBar.date}</span>
            <span>开<strong>{activeBar.open.toFixed(2)}</strong></span>
            <span>高<strong>{activeBar.high.toFixed(2)}</strong></span>
            <span>低<strong>{activeBar.low.toFixed(2)}</strong></span>
            <span>
              收
              <strong style={{ color: marketColor(activeDirection, colorScheme) }}>
                {activeBar.close.toFixed(2)}
              </strong>
            </span>
            <span style={{ color: marketColor(activeDirection, colorScheme), fontWeight: 600 }}>
              {formatPercent(changePct, 2, { showSign: true })}
            </span>
            {typeof activeBar.volume === 'number' && (
              <span>量<strong>{formatCompact(activeBar.volume)}</strong></span>
            )}
            {currency && <span>{currency}</span>}
          </div>
        )
      }
      headerRight={
        <div className="dsh-iui-fin-controls">
          {mas.map((period, idx) => {
            const active = enabledMas.has(period)
            const color = MA_COLORS[idx % MA_COLORS.length]
            return (
              <button
                key={period}
                type="button"
                className={`dsh-iui-fin-pill-btn${active ? ' is-active' : ' is-inactive'}`}
                aria-pressed={active}
                onClick={() => toggleMa(period)}
              >
                <span className="dsh-iui-fin-swatch" style={{ backgroundColor: color }} aria-hidden="true" />
                MA{period}
              </button>
            )
          })}
          <span className="dsh-iui-fin-badge dsh-iui-fin-badge--neutral">
            <span
              className="dsh-iui-fin-swatch"
              style={{ backgroundColor: upColor }}
              aria-hidden="true"
            />
            涨
            <span
              className="dsh-iui-fin-swatch"
              style={{ backgroundColor: downColor, marginLeft: 4 }}
              aria-hidden="true"
            />
            跌
          </span>
        </div>
      }
      height={height}
      viewWidth={viewWidth}
      viewHeight={viewHeight}
      svgRef={svgRef}
      empty={total === 0}
      emptyText="暂无K线数据"
      onSvgPointerMove={handlePointerMove}
      onSvgPointerLeave={() => setHoverIdx(null)}
      footer={footerContent}
      overlay={
        hoverIdx !== null && activeBar ? (
          <ChartTooltip
            x={barCenterX(hoverIdx)}
            y={priceScale(activeBar.close)}
            containerWidth={viewWidth}
            title={`${symbol} · ${activeBar.date}`}
            items={[
              { label: '开 / 收', value: `${activeBar.open.toFixed(2)} / ${activeBar.close.toFixed(2)}` },
              { label: '高 / 低', value: `${activeBar.high.toFixed(2)} / ${activeBar.low.toFixed(2)}` },
              {
                label: '涨跌幅',
                value: formatPercent(changePct, 2, { showSign: true }),
                color: marketColor(activeDirection, colorScheme),
              },
              ...(typeof activeBar.volume === 'number'
                ? [{ label: '成交量', value: formatCompact(activeBar.volume) }]
                : []),
            ]}
          />
        ) : null
      }
    >
      {/* Horizontal grid & Y axis labels */}
      {priceTicks.map((tick) => {
        const y = priceScale(tick)
        if (y < padTop - 1 || y > padTop + priceH + 1) return null
        return (
          <g key={tick}>
            <line
              x1={padLeft}
              y1={y}
              x2={viewWidth - padRight}
              y2={y}
              stroke="var(--dsh-iui-hairline, rgba(15, 23, 42, 0.08))"
              strokeWidth={1}
            />
            <text
              x={padLeft - 6}
              y={y}
              textAnchor="end"
              dominantBaseline="central"
              fontSize={10}
              fill="var(--dsh-iui-text-muted, #64748b)"
              className="dsh-iui-fin-num"
            >
              {tick.toFixed(tick >= 100 ? 0 : 2)}
            </text>
          </g>
        )
      })}

      {/* Candlesticks & Volume bars */}
      {visibleBars.map((bar, visIdx) => {
        const cx = barCenterX(visIdx)
        const dir: 'up' | 'down' | 'flat' =
          bar.close > bar.open ? 'up' : bar.close < bar.open ? 'down' : 'flat'
        const color = marketColor(dir, colorScheme)
        const yHigh = priceScale(bar.high)
        const yLow = priceScale(bar.low)
        const yOpen = priceScale(bar.open)
        const yClose = priceScale(bar.close)
        const bodyTop = Math.min(yOpen, yClose)
        const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen))
        const ann = annotationMap.get(bar.date)

        return (
          <g key={`${bar.date}-${visIdx}`} data-testid="candlestick-bar" data-direction={dir}>
            <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth={1.2} />
            <rect
              x={cx - bodyW / 2}
              y={bodyTop}
              width={bodyW}
              height={bodyHeight}
              fill={color}
              fillOpacity={dir === 'up' && colorScheme === 'cn' ? 0.92 : 0.88}
              rx={0.8}
              data-testid="candlestick-body"
            />
            {hasVolumeData && typeof bar.volume === 'number' && (
              <rect
                x={cx - bodyW / 2}
                y={volScale(bar.volume)}
                width={bodyW}
                height={Math.max(1, volTop + volH - volScale(bar.volume))}
                fill={color}
                fillOpacity={0.34}
                rx={0.5}
              />
            )}
            {ann && (
              <g>
                <circle
                  cx={cx}
                  cy={Math.max(padTop + 5, yHigh - 8)}
                  r={3.2}
                  fill={
                    ann.tone === 'danger'
                      ? '#dc2626'
                      : ann.tone === 'positive'
                        ? '#059669'
                        : VIZ_PALETTE[0]
                  }
                />
                <title>{ann.label}</title>
              </g>
            )}
          </g>
        )
      })}

      {/* MA lines */}
      {mas.map((period, idx) => {
        if (!enabledMas.has(period)) return null
        const series = maSeriesMap.get(period)
        if (!series) return null
        const pts: string[] = []
        for (let visIdx = 0; visIdx < visibleBars.length; visIdx++) {
          const val = series[clampedStart + visIdx]
          if (typeof val === 'number' && Number.isFinite(val)) {
            pts.push(`${barCenterX(visIdx).toFixed(1)},${priceScale(val).toFixed(1)}`)
          }
        }
        if (pts.length < 2) return null
        return (
          <polyline
            key={period}
            data-testid={`candlestick-ma-${period}`}
            fill="none"
            stroke={MA_COLORS[idx % MA_COLORS.length]}
            strokeWidth={1.45}
            strokeLinejoin="round"
            points={pts.join(' ')}
          />
        )
      })}

      {/* Volume baseline label */}
      {hasVolumeData && (
        <text
          x={padLeft - 6}
          y={volTop + 6}
          textAnchor="end"
          dominantBaseline="central"
          fontSize={9.5}
          fill="var(--dsh-iui-text-muted, #64748b)"
        >
          量
        </text>
      )}

      {/* X axis date ticks */}
      {xTickIndices.map((visIdx) => {
        const bar = visibleBars[visIdx]
        if (!bar) return null
        return (
          <text
            key={`${bar.date}-tick`}
            x={barCenterX(visIdx)}
            y={viewHeight - 8}
            textAnchor="middle"
            fontSize={10}
            fill="var(--dsh-iui-text-muted, #64748b)"
            className="dsh-iui-fin-num"
          >
            {bar.date}
          </text>
        )
      })}

      {/* Hover crosshair */}
      {hoverIdx !== null && activeBar && (
        <Crosshair
          x={barCenterX(hoverIdx)}
          y={priceScale(activeBar.close)}
          xMin={padLeft}
          xMax={viewWidth - padRight}
          yMin={padTop}
          yMax={hasVolumeData ? volTop + volH : padTop + priceH}
        />
      )}
    </ChartFrame>
  )
}

export const CandlestickChart = defineComponent({
  name: 'CandlestickChart',
  category: 'domain',
  description:
    'Interactive OHLCV candlestick chart with volume sub-chart, toggleable moving averages (MA5/MA20), BrushRange zoom, cn/intl color schemes, and crosshair readout.',
  acceptsChildren: false,
  props: z.object({
    symbol: z.string(),
    title: z.string().optional(),
    currency: z.string().optional(),
    data: z.array(barSchema).min(1),
    mas: z.array(z.coerce.number()).optional().default([5, 20]),
    showVolume: z.boolean().optional().default(true),
    annotations: z.array(annotationSchema).optional(),
    height: z.coerce.number().min(200).max(520).optional().default(280),
    colorScheme: z.enum(['cn', 'intl']).optional().default('cn'),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props) {
    return (
      <CandlestickView
        symbol={props.symbol}
        title={props.title}
        currency={props.currency}
        data={props.data}
        mas={props.mas}
        showVolume={props.showVolume}
        annotations={props.annotations}
        height={props.height}
        colorScheme={props.colorScheme}
        dataAsOf={props.dataAsOf}
        source={props.source}
      />
    )
  },
})
