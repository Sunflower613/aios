<#
.SYNOPSIS
    本地执行 git push 后，自动通过免密 SSH 在服务器上执行 git pull。
.EXAMPLE
    .\deploy\push-and-pull.ps1
    .\deploy\push-and-pull.ps1 -Deploy
    .\deploy\push-and-pull.ps1 -Branch main -Rebase
    .\deploy\push-and-pull.ps1 -DryRun
#>
param(
    [string]$Remote = 'origin',
    [string]$Branch = '',
    [string]$Server = 'ubuntu@124.222.183.43',
    [string]$RemoteDir = '/home/ubuntu/apps/aios-src',
    [switch]$Rebase,
    [switch]$Deploy,
    [switch]$DryRun,
    [string[]]$ExtraPushArgs = @()
)

$ErrorActionPreference = 'Stop'

# 强制使用无 BOM 的 UTF-8 管道与控制台编码，避免 PowerShell 5.1 传中文给 ssh 变问号
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = $utf8NoBom
try { [Console]::OutputEncoding = $utf8NoBom } catch {}

# 定位当前 Git 仓库根目录
$repoRoot = (git -C $PSScriptRoot rev-parse --show-toplevel 2>$null)
if (-not $repoRoot) {
    Write-Error '当前目录不是有效的 Git 仓库，无法执行。'
    exit 1
}
$repoRoot = $repoRoot.Trim()

# 自动识别当前分支
if ([string]::IsNullOrWhiteSpace($Branch)) {
    $Branch = (git -C $repoRoot rev-parse --abbrev-ref HEAD).Trim()
    if (-not $Branch -or $Branch -eq 'HEAD') {
        Write-Error '当前处于游离 HEAD 状态，请使用 -Branch 手动指定分支名。'
        exit 1
    }
}

Write-Host "==> [1/2] 本地推送: git push $Remote $Branch" -ForegroundColor Cyan
$pushArgs = @('-C', $repoRoot, 'push', $Remote, $Branch) + $ExtraPushArgs
if ($DryRun) {
    Write-Host "    [演练模式] 将执行: git $($pushArgs -join ' ')" -ForegroundColor Yellow
} else {
    & git @pushArgs
    if ($LASTEXITCODE -ne 0) {
        Write-Error "本地 git push 失败（退出码 $LASTEXITCODE），已中止服务器拉取。"
        exit $LASTEXITCODE
    }
}

Write-Host "==> [2/2] 服务器同步: $Server ($RemoteDir @ $Branch)" -ForegroundColor Cyan

$pullMode = if ($Rebase) { '--rebase' } else { '--ff-only' }
$runDeploy = if ($Deploy) { '1' } else { '0' }
$isDryRun = if ($DryRun) { '1' } else { '0' }

# 使用 LF 换行拼接远端 bash 脚本，避免 Windows CRLF 传给远端报错
$remoteLines = @(
    'set -euo pipefail',
    "REPO_DIR='$RemoteDir'",
    "BRANCH='$Branch'",
    "PULL_MODE='$pullMode'",
    "RUN_DEPLOY='$runDeploy'",
    "DRY_RUN='$isDryRun'",
    '',
    'cd "$REPO_DIR"',
    'echo "    服务器当前目录: $(pwd)"',
    'echo "    服务器当前状态:"',
    'git status -sb | sed "s/^/      /"',
    '',
    'if [ "$DRY_RUN" = "1" ]; then',
    '  echo "    [演练模式] 将执行: git pull $PULL_MODE origin $BRANCH (失败时尝试 mirror)"',
    '  if [ "$RUN_DEPLOY" = "1" ]; then',
    '    echo "    [演练模式] 随后将执行: sudo -n $REPO_DIR/deploy/deploy-aios.sh"',
    '  fi',
    '  exit 0',
    'fi',
    '',
    'CUR_BRANCH=$(git rev-parse --abbrev-ref HEAD)',
    'if [ "$CUR_BRANCH" != "$BRANCH" ]; then',
    '  echo "    切换服务器分支: $CUR_BRANCH -> $BRANCH"',
    '  git checkout "$BRANCH"',
    'fi',
    '',
    'echo "    正在从 origin 拉取最新代码..."',
    'if ! git pull $PULL_MODE origin "$BRANCH"; then',
    '  if git remote get-url mirror >/dev/null 2>&1; then',
    '    echo "    origin 拉取失败，尝试从 mirror 拉取..."',
    '    git pull $PULL_MODE mirror "$BRANCH"',
    '  else',
    '    echo "!! 服务器 git pull 失败（若服务器存在未推送提交导致分叉，请先合并或加 -Rebase）" >&2',
    '    exit 1',
    '  fi',
    'fi',
    '',
    'echo "    服务器最新提交: $(git log -n 1 --oneline)"',
    '',
    'if [ "$RUN_DEPLOY" = "1" ]; then',
    '  echo "==> [3/3] 触发线上部署: deploy-aios.sh"',
    '  sudo -n "$REPO_DIR/deploy/deploy-aios.sh"',
    'fi'
)
$remoteScript = ($remoteLines -join "`n") + "`n"

$remoteScript | ssh -o BatchMode=yes -o ConnectTimeout=10 $Server "tr -d '\r' | bash -s"
if ($LASTEXITCODE -ne 0) {
    Write-Error "服务器同步失败（退出码 $LASTEXITCODE）。"
    exit $LASTEXITCODE
}

Write-Host '==> 全部完成！' -ForegroundColor Green
