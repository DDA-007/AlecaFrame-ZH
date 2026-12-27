[CmdletBinding()]
param(
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

. (Join-Path $PSScriptRoot 'AlecaFrame-ZH-Compatibility.ps1')
# The runtime belongs to this Windows user. Updating a checkout never replaces it.
$toolsRoot = Get-AlecaFrameOcrRuntimeRoot -ProjectRoot $PSScriptRoot -ForInstall
$pythonRoot = Join-Path $toolsRoot "python311-portable"
$pythonExe = Join-Path $pythonRoot "python.exe"
$nodeRoot = Join-Path $toolsRoot "node"
$nodeExe = Join-Path $nodeRoot "node.exe"
$cacheRoot = Join-Path $toolsRoot "paddleocr-home"
$downloadRoot = Join-Path $toolsRoot "downloads"
$pythonVersion = "3.11.9"
$nodeVersion = "20.18.0"

# Pin the Windows x64 artifacts, independent of a mirror's package index.
$pythonZipUrl = @("https://mirrors.huaweicloud.com/python/$pythonVersion/python-$pythonVersion-embed-amd64.zip",
    "https://www.python.org/ftp/python/$pythonVersion/python-$pythonVersion-embed-amd64.zip")
$nodeZipUrl = @("https://npmmirror.com/mirrors/node/v$nodeVersion/node-v$nodeVersion-win-x64.zip",
    "https://nodejs.org/dist/v$nodeVersion/node-v$nodeVersion-win-x64.zip")
$packageHosts = @('https://mirrors.aliyun.com/pypi', 'https://pypi.tuna.tsinghua.edu.cn', 'https://files.pythonhosted.org')
$packageIndexes = @('https://mirrors.aliyun.com/pypi/simple', 'https://pypi.tuna.tsinghua.edu.cn/simple', 'https://pypi.org/simple')

function Write-Step {
    param([string]$Text)
    Write-Host "[OCR 前置安装] $Text" -ForegroundColor Cyan
}

function Assert-ToolsChildPath {
    param([string]$Path)
    $base = [IO.Path]::GetFullPath($toolsRoot).TrimEnd('\')
    $resolved = [IO.Path]::GetFullPath($Path).TrimEnd('\')
    if (-not $resolved.StartsWith(($base + '\'), [StringComparison]::OrdinalIgnoreCase)) {
        throw "目标目录不属于 OCR 安装目录：$Path"
    }
    for ($current = $resolved; $current.Length -ge $base.Length; $current = Split-Path -Parent $current) {
        $item = Get-Item -LiteralPath $current -Force -ErrorAction SilentlyContinue
        if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "OCR 安装目录包含链接，无法安全替换：$current"
        }
    }
}

function Test-DownloadFile {
    param([string]$Path, [string]$Sha256)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf) -or (Get-Item -LiteralPath $Path).Length -eq 0) {
        return $false
    }
    if (-not $Sha256) { return $true }
    # cmd launched from PowerShell 7 can pass a module path where Windows
    # PowerShell cannot resolve Get-FileHash. Always verify the same bytes.
    $hash = [Security.Cryptography.SHA256]::Create()
    $stream = $null
    try {
        $stream = [IO.File]::OpenRead($Path)
        return [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-', '') -eq $Sha256
    }
    finally {
        if ($stream) { $stream.Dispose() }
        $hash.Dispose()
    }
}

function Get-DownloadFile {
    param([string[]]$Url, [string]$Destination, [string]$Sha256)
    Assert-ToolsChildPath $Destination
    $name = Split-Path -Leaf $Destination
    if (Test-DownloadFile $Destination $Sha256) {
        Write-Step "复用已下载文件：$name"
        return
    }
    $partialPath = "$Destination.partial"
    Assert-ToolsChildPath $partialPath
    foreach ($address in $Url) {
        Write-Step "从 $(([uri]$address).Host) 下载 $name"
        try {
            Invoke-WebRequest -Uri $address -OutFile $partialPath -UseBasicParsing -TimeoutSec 180
            if (-not (Test-DownloadFile $partialPath $Sha256)) {
                throw "下载不完整或 SHA256 不符：$name"
            }
            Move-Item -LiteralPath $partialPath -Destination $Destination -Force
            return
        } catch {
            if ($address -eq $Url[-1]) { throw }
            Write-Step "下载失败或校验不通过，正在切换来源。"
        } finally {
            if (Test-Path -LiteralPath $partialPath) { Remove-Item -LiteralPath $partialPath -Force }
        }
    }
    throw "没有可用的下载来源：$name"
}

function Install-OcrPackages {
    # Bootstrap from a pinned wheel even when the bundled Python lacks pip.
    $pipName = 'pip-25.3-py3-none-any.whl'
    $pipWheel = Join-Path $downloadRoot $pipName
    $pipUrls = @($packageHosts | ForEach-Object { "$_/packages/44/3c/d717024885424591d5376220b5e836c2d5293ce2011523c9de23ff7bf068/$pipName" })
    Get-DownloadFile $pipUrls $pipWheel '9655943313a94722b7774661c21049070f6bbb0a1516bf02f7c8d5d9201514cd'
    $bootstrap = "import sys,runpy; sys.path.insert(0,sys.argv.pop(1)); runpy.run_module('pip',run_name='__main__')"
    $pipOptions = @('--isolated', '--disable-pip-version-check', '--no-cache-dir', 'install', '--no-warn-script-location')
    & $pythonExe -B -c $bootstrap $pipWheel @pipOptions --no-index --upgrade $pipWheel
    if ($LASTEXITCODE -ne 0) { throw "便携 pip 初始化失败。" }

    Write-Step "准备 PaddlePaddle CPU 2.6.2（Python 3.11，Windows x64）"
    $name = 'paddlepaddle-2.6.2-cp311-cp311-win_amd64.whl'
    $wheel = Join-Path $downloadRoot $name
    $urls = @("https://paddle-whl.cdn.bcebos.com/stable/cpu/paddlepaddle/$name")
    $urls += @($packageHosts | ForEach-Object { "$_/packages/ee/bb/60a64e4530d909997b950b1d1a24f57966d6e05a9fc45e596a1dacd300f6/$name" })
    try {
        Get-DownloadFile $urls $wheel 'c83b7d3e8c9856ea458533ce1f4ebef928637b4287969576698b52dbad93bd15'
    } catch {
        throw "无法下载或校验 PaddlePaddle CPU 2.6.2，已尝试官方源、国内镜像和 PyPI。$($_.Exception.Message)"
    }

    # Resolve Paddle and OCR together so OpenCV cannot pull in NumPy 2.x.
    # Never ask the Paddle-only repository to resolve generic dependencies.
    $packages = @($wheel, 'paddleocr==2.9.1', 'numpy==1.26.4', 'pillow==12.3.0', 'setuptools==80.9.0',
        'opencv-python==4.11.0.86', 'opencv-contrib-python==4.11.0.86', 'opencv-python-headless==4.11.0.86')
    foreach ($index in $packageIndexes) {
        Write-Step "安装 PaddleOCR 及依赖：$(([uri]$index).Host)"
        & $pythonExe -B -m pip @pipOptions --only-binary=:all: --retries 1 --timeout 25 --index-url $index @packages
        if ($LASTEXITCODE -eq 0) { return }
        if ($index -ne $packageIndexes[-1]) { Write-Step "当前依赖源安装失败，自动切换到下一来源。" }
    }
    throw "PaddleOCR 依赖安装失败，已尝试所有依赖源。请检查网络和磁盘空间后重新运行。"
}

function Expand-ArchiveReplace {
    param([string]$ZipPath, [string]$Destination)
    Assert-ToolsChildPath $Destination
    if (Test-Path -LiteralPath $Destination) {
        Remove-Item -LiteralPath $Destination -Recurse -Force
    }
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $Destination)
}

function Test-PythonPackages {
    if (-not (Test-Path -LiteralPath $pythonExe)) { return $false }
    # Windows PowerShell 5.1 strips double quotes from native -c arguments.
    # Keep Python string literals single-quoted so version checks survive.
    $versionCheck = @'
import paddle, paddleocr, numpy, PIL
assert paddle.__version__ == '2.6.2', paddle.__version__
assert paddleocr.__version__ == '2.9.1', paddleocr.__version__
assert numpy.__version__ == '1.26.4', numpy.__version__
assert PIL.__version__ == '12.3.0', PIL.__version__
'@
    # Missing/broken packages are expected here. In Windows PowerShell 5.1,
    # redirected native stderr can otherwise terminate the installer under Stop.
    # This preference is local to the probe; installation errors still stop.
    $ErrorActionPreference = 'SilentlyContinue'
    & $pythonExe -B -c $versionCheck *> $null
    return $LASTEXITCODE -eq 0
}

function Get-ProgramVersion {
    param([string]$Executable)
    $ErrorActionPreference = 'SilentlyContinue'
    try {
        $output = (& $Executable --version 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -eq 0) { return $output }
    }
    catch { }
    return ''
}

function Ensure-PortablePython {
    $pythonReady = $false
    if (Test-Path -LiteralPath $pythonExe) {
        $installedVersion = Get-ProgramVersion $pythonExe
        $pythonReady = $installedVersion -eq "Python $pythonVersion"
        if ($pythonReady -and -not $Force) {
            Write-Step "便携 Python $pythonVersion 已存在，跳过下载和解压。"
            return
        }
        if (-not $pythonReady) {
            Write-Step "现有便携 Python 不可用或版本不符（$installedVersion），将重新安装。"
        }
    }
    $zipPath = Join-Path $downloadRoot "python-$pythonVersion-embed-amd64.zip"
    Get-DownloadFile -Url $pythonZipUrl -Destination $zipPath -Sha256 '009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b'
    Expand-ArchiveReplace -ZipPath $zipPath -Destination $pythonRoot
    $pthPath = Join-Path $pythonRoot "python311._pth"
    $pth = @("python311.zip", ".", "Lib\site-packages", "", "import site")
    $pth | Set-Content -LiteralPath $pthPath -Encoding ASCII
    if (-not (Test-Path -LiteralPath $pythonExe)) {
        throw "便携 Python 解压后缺少 python.exe。"
    }
}

function Ensure-PortableNode {
    $nodeReady = $false
    if (Test-Path -LiteralPath $nodeExe) {
        $installedVersion = Get-ProgramVersion $nodeExe
        $nodeReady = $installedVersion -eq "v$nodeVersion"
        if ($nodeReady -and -not $Force) {
            Write-Step "便携 Node.js v$nodeVersion 已存在，跳过下载和解压。"
            return
        }
        if (-not $nodeReady) {
            Write-Step "现有便携 Node.js 不可用或版本不符（$installedVersion），将重新安装。"
        }
    }
    $zipPath = Join-Path $downloadRoot "node-v$nodeVersion-win-x64.zip"
    $extractRoot = Join-Path $downloadRoot "node-v$nodeVersion-win-x64"
    Get-DownloadFile -Url $nodeZipUrl -Destination $zipPath -Sha256 'f5cea43414cc33024bbe5867f208d1c9c915d6a38e92abeee07ed9e563662297'
    Assert-ToolsChildPath $extractRoot
    Assert-ToolsChildPath $nodeRoot
    if (Test-Path -LiteralPath $extractRoot) { Remove-Item -LiteralPath $extractRoot -Recurse -Force }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $downloadRoot)
    if (-not (Test-Path -LiteralPath (Join-Path $extractRoot "node.exe"))) {
        throw "Node.js 解压后缺少 node.exe。"
    }
    if (Test-Path -LiteralPath $nodeRoot) { Remove-Item -LiteralPath $nodeRoot -Recurse -Force }
    Move-Item -LiteralPath $extractRoot -Destination $nodeRoot
}

if (-not [Environment]::Is64BitOperatingSystem) { throw "OCR 前置组件需要 64 位 Windows。" }
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'alecaframe-paddle-reward-worker.py') -PathType Leaf)) {
    throw "缺少 OCR 识别程序，请完整解压 AlecaFrame-ZH 后再安装。"
}
foreach ($folder in @($downloadRoot,$cacheRoot,$pythonRoot,$nodeRoot)) { Assert-ToolsChildPath $folder }
New-Item -ItemType Directory -Path $toolsRoot,$downloadRoot,$cacheRoot -Force | Out-Null
$env:PADDLE_HOME = $cacheRoot
$env:XDG_CACHE_HOME = $cacheRoot

Write-Step "准备便携 Python $pythonVersion"
Ensure-PortablePython

if (-not (Test-PythonPackages) -or $Force) {
    Install-OcrPackages
} else {
    Write-Step "Python OCR 依赖及版本已符合要求，跳过安装。"
}

Write-Step "准备便携 Node.js $nodeVersion"
Ensure-PortableNode

if (Test-AlecaFramePaddleModels -CacheRoot $cacheRoot) {
    Write-Step "中文模型已存在，正在验证加载。"
} else {
    Write-Step "正在下载并初始化中文模型。"
}
# Verify with the same paths, loader and CPU options used by the resident worker.
$worker = Join-Path $PSScriptRoot 'alecaframe-paddle-reward-worker.py'
& $pythonExe -B $worker --prepare-models
if ($LASTEXITCODE -ne 0 -or -not (Test-AlecaFramePaddleModels -CacheRoot $cacheRoot)) {
    throw "PaddleOCR 模型加载失败。请查看上方错误并重新运行前置安装器。"
}

& $nodeExe --version
if ($LASTEXITCODE -ne 0) { throw "Node.js 验证失败。" }
if (-not (Test-PythonPackages)) { throw "OCR 依赖最终验证失败，请保留安装输出进行诊断。" }

Write-Host ""
Write-Host "OCR 前置组件已准备完成。需要 OCR 时运行 启用中文遗物OCR.cmd，下次中文启动生效。" -ForegroundColor Green
Write-Host "尚未创建桌面快捷方式时，运行 Install.cmd。"
Write-Host "缓存位置：$cacheRoot"
