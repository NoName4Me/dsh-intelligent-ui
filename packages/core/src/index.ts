export {
  defineComponent,
  definePack,
  PackRegistry,
  sanitizeUrl,
  type ActionDefinition,
  type AnyComponentDefinition,
  type ComponentCategory,
  type ComponentDefinition,
  type DomainPack,
  type PackRegistrySnapshot,
  type PackRoutingHints,
  type RegisteredComponentEntry,
  type UiActionEvent,
  type UiActionHandler,
  type UiComponentRenderContext,
} from './catalog.js'

export {
  compileSystemPrompt,
  type CompiledPrompt,
  type CompilePromptOptions,
} from './prompt.js'

export {
  findMatchingBrace,
  parseIntelligentUi,
  type AttrBool,
  type AttrExpr,
  type AttrString,
  type AttrValue,
  type ConstDecl,
  type ElementNode,
  type ExprNode,
  type ParseDiagnostic,
  type ParsedDocument,
  type StateDecl,
  type TextNode,
  type UiNode,
} from './parser.js'

export {
  evaluateSafe,
  exposeSafeFn,
  parseExpression,
  safeAstRuntime,
  unwrapEvalValue,
  type EvalOptions,
  type EvalScope,
  type RuntimeEngine,
} from './evaluator.js'

export {
  IntelligentUiRenderer,
  type IntelligentUiRendererProps,
  type StateController,
} from './renderer.js'

export { extractReadableMarkdown } from './export-markdown.js'

export {
  matchToolPattern,
  resolveActivePacks,
  type PackActivationReason,
  type PackRoutingContext,
  type PackRoutingDecision,
  type PromptDisclosureMode,
} from './routing.js'

export {
  DatasetStore,
  DEFAULT_DATASET_TTL_MS,
  DEFAULT_MAX_DATASET_BYTES,
  DEFAULT_MAX_DATASET_ROWS,
  DEFAULT_MAX_DATASETS_PER_SESSION,
  extractReferencedDatasetIds,
  inferDatasetColumns,
  type DatasetColumn,
  type DatasetColumnType,
  type DatasetEnvelope,
  type DatasetStoreOptions,
  type DatasetSummary,
  type PublishDatasetInput,
} from './dataset.js'
