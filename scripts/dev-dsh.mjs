import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '..')
const pluginDir = join(repoRoot, 'packages', 'dsh-plugin')
const pluginPkgName = '@jonge/dsh-intelligent-ui'

const rawArgs = process.argv.slice(2)
const extraArgs = rawArgs[0] === '--' ? rawArgs.slice(1) : rawArgs

function isInstalledInWebProfile() {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const profilePkgPath = join(dshHome, 'profiles', 'web', 'package.json')
  if (!existsSync(profilePkgPath)) return false
  try {
    const pkg = JSON.parse(readFileSync(profilePkgPath, 'utf8'))
    const inDeps = Boolean(pkg.dependencies?.[pluginPkgName])
    const inBundles = Array.isArray(pkg.dsh?.profile?.bundles) && pkg.dsh.profile.bundles.includes(pluginPkgName)
    return inDeps && inBundles
  } catch {
    return false
  }
}

console.log('[dev] Building packages...')
const initialBuild = spawnSync('pnpm', ['build:packages'], {
  cwd: repoRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
if (initialBuild.status !== 0) {
  process.exit(initialBuild.status ?? 1)
}

if (!isInstalledInWebProfile()) {
  const linkSpec = `link:${pluginDir}`
  console.log(`[dev] Linking ${pluginPkgName} into dsh web profile: ${linkSpec}`)
  const addResult = spawnSync('dsh', ['plugin', '--profile', 'web', 'add', linkSpec], {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (addResult.status !== 0) {
    console.error(`[dev] Failed to link ${pluginPkgName} into web profile (exit ${addResult.status ?? 'unknown'})`)
    process.exit(addResult.status ?? 1)
  }
} else {
  console.log(`[dev] ${pluginPkgName} is already linked in dsh web profile`)
}

const dshArgs = ['web', ...extraArgs]

const watcher = spawn(process.execPath, [join(pluginDir, 'build.mjs'), '--watch'], {
  cwd: repoRoot,
  stdio: 'inherit',
})

console.log(`[dev] Launching: dsh ${dshArgs.join(' ')}`)
const dshProc = spawn('dsh', dshArgs, {
  cwd: repoRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

let shuttingDown = false
function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  if (!watcher.killed) watcher.kill('SIGTERM')
  if (!dshProc.killed) dshProc.kill('SIGTERM')
  setTimeout(() => process.exit(code), 150).unref()
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

dshProc.on('exit', (code, signal) => {
  if (signal) shutdown(0)
  else shutdown(code ?? 0)
})

watcher.on('exit', (code) => {
  if (!shuttingDown && code && code !== 0) {
    console.error(`[dev] Plugin watcher exited with code ${code}`)
    shutdown(code)
  }
})
