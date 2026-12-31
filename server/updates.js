import { execFile } from 'node:child_process'
import { lstat, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { check, Problem } from './errors.js'

const execute = promisify(execFile)
const hash = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/

// 只读 Git 命令。禁用交互、可选写锁和部分克隆的隐式下载，不把仓库地址或 Git 错误发给浏览器。
function reader(cwd, signal) {
  const env = {
    ...process.env,
    GIT_ALLOW_PROTOCOL: 'https',
    GIT_TERMINAL_PROMPT: '0',
    GCM_INTERACTIVE: 'never',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_LAZY_FETCH: '1'
  }
  for (const key of [
    'GIT_DIR',
    'GIT_WORK_TREE',
    'GIT_COMMON_DIR',
    'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY'
  ]) {
    delete env[key]
  }
  return async (args, message) => {
    const options = [
      '--git-dir=.git',
      '--work-tree=.',
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'core.fsmonitor=false'
    ]
    try {
      const result = await execute('git', [...options, ...args], {
        cwd,
        env,
        signal,
        windowsHide: true,
        timeout: 15000
      })
      return result.stdout.trimEnd()
    } catch (error) {
      if (error.code === 'ENOENT') throw new Problem(503, '未找到 Git，请检查安装和 PATH')
      if (signal?.aborted) throw new Problem(503, '后台已停用')
      if (error.killed) throw new Problem(504, '检查更新超时，请稍后重试')
      if (message) throw new Problem(502, message)
      return null
    }
  }
}

// 只转发主插件已知的固定提示。Git 和扩展抛出的其他错误可能包含路径、私有地址或凭据。
const updateProblems = new Map([
  ['检测到本地改动或未跟踪文件，请先处理后再更新', 409],
  ['本地与远端分支已分叉，无法快进更新', 409],
  ['本地有独立提交或分支已分叉，无法快进更新', 409],
  ['没有独立的 Git 仓库，已跳过', 409],
  ['拉取期间本地分支发生变化，请重试', 409],
  ['无法快进更新，请检查本地文件冲突', 409],
  ['当前未检出本地分支', 409],
  ['找不到 origin 远程仓库', 409],
  ['请使用不含账号、密码和查询参数的 HTTPS Git 仓库地址', 400],
  ['无法运行 Git，请检查 Git 是否已安装并加入 PATH', 503],
  ['Git 操作超时，请稍后重试', 504],
  ['拉取失败，请检查网络和远程同名分支', 502],
  ['无法比较本地与远端提交', 502]
])

async function compareHistory(git, local, remote) {
  const range = await git(['rev-list', '--left-right', '--count', local + '...' + remote])
  if (!range || !/^\d+\s+\d+$/.test(range)) return { state: 'changed' }
  const [ahead, behind] = range.split(/\s+/).map(Number)
  if (!ahead && !behind) return { state: 'current' }
  return { ahead, behind, state: ahead ? (behind ? 'diverged' : 'ahead') : 'available' }
}

function localAhead(ahead) {
  return { message: '本地领先远端 ' + ahead + ' 个提交，无需更新', state: 'ahead', ahead }
}

export async function updateExtension({ manager, Version }, key, signal) {
  try {
    const result = await manager.updateDlc(key)
    if (result.ahead) return localAhead(result.ahead)
    return { message: result.changed ? '更新扩展成功' : '扩展已经是最新版本', state: 'current' }
  } catch (error) {
    const message = error?.message
    // 旧版主插件对领先和分叉使用同一条错误。复用刚刚拉取的提交，避免额外联网。
    if (message === '本地有独立提交或分支已分叉，无法快进更新') {
      const git = reader(join(Version.pluginPath, 'dlc', key), signal)
      const result = await compareHistory(git, 'HEAD', 'FETCH_HEAD')
      if (result.state === 'ahead') return localAhead(result.ahead)
      if (result.state === 'diverged') throw new Problem(409, '本地与远端分支已分叉，无法快进更新')
    }
    const status = updateProblems.get(message)
    if (status) throw new Problem(status, message)
    const rollback = /^已回退到 ([a-f0-9]{8})，/.exec(message)
    if (rollback) throw new Problem(409, '新版加载失败，已回退到 ' + rollback[1] + '，请检查扩展和依赖')
    throw error
  }
}

export async function checkUpdate({ Version, installTarget }, id, signal) {
  check(typeof id === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(id), '无效的扩展目录')
  const dir = join(Version.pluginPath, 'dlc', id)
  const isDirectory = async (path) => {
    try {
      return (await lstat(path)).isDirectory()
    } catch (error) {
      if (error.code === 'ENOENT') return false
      throw new Problem(403, '无法读取扩展目录')
    }
  }
  if (!(await isDirectory(dir)) || !(await isDirectory(join(dir, '.git')))) return { state: 'manual' }
  const git = reader(dir, signal)
  const info = await git(
    ['rev-parse', '--show-toplevel', 'HEAD', '--symbolic-full-name', 'HEAD'],
    '无法读取当前提交'
  )
  const [root, local, ref] = info.split(/\r?\n/)
  check(root && (await realpath(root)) === (await realpath(dir)), '扩展仓库目录不匹配')
  check(hash.test(local) && ref?.startsWith('refs/heads/'), '请先检出本地分支')
  const origin = await git(['remote', 'get-url', 'origin'], '缺少 origin 远程仓库')
  try {
    // 与主插件的安装和更新使用同一套 HTTPS 地址和目录名检查。
    installTarget(origin, id)
  } catch {
    throw new Problem(400, '只支持不含账号和凭据的 HTTPS 仓库')
  }
  const line = await git(
    ['ls-remote', '--refs', '--exit-code', 'origin', ref],
    '读取远端失败，请检查网络、权限和同名分支'
  )
  const [remote, name] = line.split('\t')
  check(hash.test(remote) && name === ref, '无法确认远端同名分支')
  const status = await git(['status', '--porcelain', '--untracked-files=normal'], '无法检查本地改动')
  const dirty = status.split(/\r?\n/).some((s) => s && s !== '?? node_modules/')
  const result = { local: local.slice(0, 8), remote: remote.slice(0, 8), dirty }
  if (local === remote) return { ...result, state: 'current' }

  // 有远端提交对象时才判断领先、落后或分叉。新提交尚未下载时，快进校验留给真正的更新操作。
  return { ...result, ...(await compareHistory(git, local, remote)) }
}
