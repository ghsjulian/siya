const { spawn } = require('node:child_process')
const path = require('node:path')

const appDir = path.resolve(__dirname, '..')
const devUrl = 'http://127.0.0.1:5000'
const viteCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx'

let viteProcess
let electronProcess
let shuttingDown = false

function stopProcesses(exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true

  if (electronProcess && !electronProcess.killed) electronProcess.kill()
  if (viteProcess && !viteProcess.killed) viteProcess.kill()

  process.exit(exitCode)
}

async function waitForVite() {
  const startedAt = Date.now()

  while (Date.now() - startedAt < 60000) {
    try {
      const response = await fetch(devUrl)
      if (response.ok) return
    } catch {
      // Vite is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  throw new Error('Vite did not become ready within 60 seconds.')
}

async function start() {
  viteProcess = spawn(viteCommand, ['vite', '--host', '127.0.0.1'], {
    cwd: appDir,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  })

  viteProcess.on('exit', (code) => {
    if (!shuttingDown && code !== null) stopProcesses(code)
  })

  await waitForVite()

  const electronBinary = require('electron')
  electronProcess = spawn(electronBinary, ['.'], {
    cwd: appDir,
    env: { ...process.env, SIYA_DEV_SERVER_URL: devUrl },
    stdio: 'inherit'
  })

  electronProcess.on('exit', (code) => stopProcesses(code ?? 0))
}

process.on('SIGINT', () => stopProcesses(0))
process.on('SIGTERM', () => stopProcesses(0))

start().catch((error) => {
  console.error('[Siya desktop]', error)
  stopProcesses(1)
})
