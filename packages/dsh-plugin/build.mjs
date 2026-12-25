import { context } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkgJson = JSON.parse(await readFile(resolve(__dirname, 'package.json'), 'utf8'))
const pluginId = pkgJson.name
const coreCssPath = resolve(__dirname, '../core/src/styles.css')
const vizCssPath = resolve(__dirname, '../viz/src/styles.css')
const biCssPath = resolve(__dirname, '../pack-bi/src/styles.css')
const devopsCssPath = resolve(__dirname, '../pack-devops/src/styles.css')
const financeCssPath = resolve(__dirname, '../pack-finance/src/styles.css')
const productCssPath = resolve(__dirname, '../pack-product/src/styles.css')
const amcCssPath = resolve(__dirname, '../pack-amc/src/styles.css')
const cssPaths = [
  coreCssPath,
  vizCssPath,
  biCssPath,
  devopsCssPath,
  financeCssPath,
  productCssPath,
  amcCssPath,
]
const isWatch = process.argv.includes('--watch')

await mkdir(resolve(__dirname, 'lib'), { recursive: true })

function timestamp() {
  return new Date().toTimeString().slice(0, 8)
}

const wrapClientPlugin = {
  name: 'dsh-wrap-client',
  setup(build) {
    build.onEnd(async (result) => {
      if (result.errors.length > 0) {
        console.error(`[${timestamp()}] ${pluginId} client build failed (${result.errors.length} error(s))`)
        return
      }
      const outFile = result.outputFiles?.[0]
      if (!outFile) return
      const cssParts = await Promise.all(cssPaths.map((p) => readFile(p, 'utf8')))
      const bundledCss = cssParts.join('\n')
      const cssDefine = `var __DSH_IUI_CSS__=${JSON.stringify(bundledCss)};var __DSH_IUI_PLUGIN_ID__=${JSON.stringify(pluginId)};`
      const wrapped = `window.__ModuleLoader__.load({id:${JSON.stringify(pluginId)},factory:require=>{var module={exports:{}};var exports=module.exports;Object.defineProperty(exports,Symbol.toStringTag,{value:"Module"});${cssDefine}${outFile.text}return module.exports}});\n`
      await writeFile(resolve(__dirname, 'lib/client.js'), wrapped, 'utf8')
      console.log(`[${timestamp()}] Built ${pluginId} lib/client.js (${wrapped.length} bytes)`)
    })
  },
}

const watchCssPlugin = {
  name: 'dsh-watch-css',
  setup(build) {
    build.onLoad({ filter: /src[\\/]client[\\/]index\.tsx$/ }, async (args) => {
      const contents = await readFile(args.path, 'utf8')
      return {
        contents,
        loader: 'tsx',
        watchFiles: cssPaths,
      }
    })
  },
}

const logHostPlugin = {
  name: 'dsh-log-host',
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length > 0) {
        console.error(`[${timestamp()}] ${pluginId} host build failed (${result.errors.length} error(s))`)
      } else {
        console.log(`[${timestamp()}] Built ${pluginId} lib/index.js`)
      }
    })
  },
}

const hostCtx = await context({
  entryPoints: [resolve(__dirname, 'src/index.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: resolve(__dirname, 'lib/index.js'),
  sourcemap: true,
  external: ['@deepseek-ai/cordis', '@deepseek-ai/schemastery', 'react', 'react-dom', 'react/jsx-runtime'],
  banner: {
    js: `// ${pluginId} — Host Cordis plugin`,
  },
  plugins: [logHostPlugin],
})

const clientCtx = await context({
  entryPoints: [resolve(__dirname, 'src/client/index.tsx')],
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  write: false,
  minify: true,
  sourcemap: false,
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  external: [
    'react',
    'react/jsx-runtime',
    'react-dom',
    'react-dom/client',
    '@deepseek-ai/cordis',
    '@deepseek-ai/dsh-client-store',
    '@deepseek-ai/dsh-client-ui-slots',
    '@deepseek-ai/dsh-client-ui-primitives',
  ],
  plugins: [watchCssPlugin, wrapClientPlugin],
})

if (isWatch) {
  await Promise.all([hostCtx.rebuild(), clientCtx.rebuild()])
  await Promise.all([hostCtx.watch(), clientCtx.watch()])
  console.log(`[${timestamp()}] Watching ${pluginId} host + client + styles.css ...`)
} else {
  const [hostRes, clientRes] = await Promise.all([hostCtx.rebuild(), clientCtx.rebuild()])
  await Promise.all([hostCtx.dispose(), clientCtx.dispose()])
  if (hostRes.errors.length > 0 || clientRes.errors.length > 0) {
    process.exit(1)
  }
}
