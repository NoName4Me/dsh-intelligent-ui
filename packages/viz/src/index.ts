export {
  niceDomain,
  niceTicks,
  createLinearScale,
  createBandScale,
  downsampleIndices,
  type LinearScale,
  type BandScale,
} from './scales.js'

export {
  formatCny,
  formatCurrency,
  formatPercent,
  formatCompact,
  formatBps,
  computeNpv,
  computeIrr,
  type FormatCnyOptions,
  type ComputeIrrOptions,
} from './format.js'

export {
  VIZ_PALETTE,
  VIZ_SEMANTIC,
  vizSeriesColor,
  marketColor,
  heatColor,
  type MarketDirection,
  type MarketColorScheme,
  type HeatTone,
} from './palette.js'

export {
  ChartFrame,
  ReferenceLine,
  BandArea,
  Crosshair,
  ChartTooltip,
  type ChartLegendItem,
  type ChartFrameProps,
  type ReferenceLineProps,
  type BandAreaPoint,
  type BandAreaProps,
  type CrosshairProps,
  type ChartTooltipItem,
  type ChartTooltipProps,
} from './ChartFrame.js'

export {
  BrushRange,
  type BrushRangeProps,
} from './BrushRange.js'

export {
  computeLayeredGraph,
  computeWaterfallSteps,
  type GraphNodeInput,
  type GraphEdgeInput,
  type LayeredGraphOptions,
  type PositionedGraphNode,
  type PositionedGraphEdge,
  type LayeredGraphResult,
  type WaterfallStepKind,
  type WaterfallStepInput,
  type WaterfallStep,
  type WaterfallResult,
} from './layout.js'
