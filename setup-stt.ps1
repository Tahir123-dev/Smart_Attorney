$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$data = Join-Path $root "data"
$venv = Join-Path $data "stt-venv"

if (-not (Test-Path -LiteralPath $data)) {
  New-Item -ItemType Directory -Path $data | Out-Null
}

$pythonExe = (Get-Command python -ErrorAction SilentlyContinue).Source
$pythonArgs = @()
if (-not $pythonExe) {
  $pythonExe = (Get-Command py -ErrorAction SilentlyContinue).Source
  $pythonArgs = @("-3")
}
if (-not $pythonExe) {
  throw "Python was not found. Install Python 3.10+ and run setup-stt.ps1 again."
}

if (-not (Test-Path -LiteralPath $venv)) {
  & $pythonExe @pythonArgs -m venv $venv
}

$venvPython = Join-Path $venv "Scripts\python.exe"
if (-not (Test-Path -LiteralPath $venvPython)) {
  throw "Virtual environment Python was not created at $venvPython"
}

& $venvPython -m pip install --upgrade pip
& $venvPython -m pip install faster-whisper
$env:STT_MODEL_SIZE = "tiny"
$env:STT_DEVICE = "cpu"
$env:STT_COMPUTE_TYPE = "int8"
& $venvPython -c "from faster_whisper import WhisperModel; WhisperModel('tiny', device='cpu', compute_type='int8'); print('Local speech-to-text model ready')"
