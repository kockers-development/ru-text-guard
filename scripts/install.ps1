$ErrorActionPreference = "Stop"

$Repo = "kockers-development/ru-text-guard"
$PluginDir = Join-Path $HOME ".gemini\config\plugins\ru-text-guard"
$AgentsSkillsDir = Join-Path $HOME ".agents\skills"
$AgentsToolsDir = Join-Path $HOME ".agents\tools\ru-text"

function Require-Node {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js 20+ не найден в PATH. Установи Node.js и повтори запуск."
  }
  $major = [int]((node -v).TrimStart('v').Split('.')[0])
  if ($major -lt 20) {
    throw "Требуется Node.js 20 или новее (найдена $(node -v))."
  }
}

Require-Node
New-Item -ItemType Directory -Force -Path (Split-Path $PluginDir), $AgentsSkillsDir, $AgentsToolsDir | Out-Null

if ((Get-Command git -ErrorAction SilentlyContinue) -and (Test-Path (Join-Path $PluginDir ".git"))) {
  Write-Host "Обновляю ru-text-guard..."
  git -C $PluginDir pull --ff-only
} elseif ((Get-Command git -ErrorAction SilentlyContinue) -and (-not (Test-Path $PluginDir))) {
  Write-Host "Устанавливаю ru-text-guard из GitHub..."
  git clone --depth 1 "https://github.com/$Repo.git" $PluginDir
} else {
  $zipPath = Join-Path $env:TEMP "ru-text-guard-main.zip"
  $extractDir = Join-Path $env:TEMP "ru-text-guard-extract"
  try {
    Write-Host "Скачиваю архив ru-text-guard..."
    Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/$Repo/archive/refs/heads/main.zip" -OutFile $zipPath
    if (Test-Path $extractDir) { Remove-Item $extractDir -Recurse -Force }
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
    $src = Join-Path $extractDir "ru-text-guard-main"
    New-Item -ItemType Directory -Force -Path "$PluginDir\assets", "$PluginDir\dist", "$PluginDir\skills", "$PluginDir\agents" | Out-Null
    Copy-Item "$src\plugin.json", "$src\hooks.json", "$src\README.md", "$src\LICENSE", "$src\SECURITY.md" "$PluginDir\" -Force
    Copy-Item "$src\assets\logo.svg" "$PluginDir\assets\" -Force
    Copy-Item "$src\dist\*" "$PluginDir\dist\" -Force
    Copy-Item "$src\skills\*" "$PluginDir\skills\" -Recurse -Force
    Copy-Item "$src\agents\*" "$PluginDir\agents\" -Recurse -Force
  } finally {
    Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
    Remove-Item $extractDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Copy-Item "$PluginDir\skills\ru-text" "$AgentsSkillsDir\" -Recurse -Force
Copy-Item "$PluginDir\skills\nickture-text-ru" "$AgentsSkillsDir\" -Recurse -Force
Copy-Item "$PluginDir\dist\check.cjs", "$PluginDir\dist\lib.cjs" "$AgentsToolsDir\" -Force

Write-Host "Готово: $PluginDir"
Write-Host "Скиллы и check.cjs также скопированы в $HOME\.agents\"
Write-Host "Перезапусти Antigravity — хук и скиллы заработают автоматически."
