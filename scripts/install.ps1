# MarkDownMap 설치 도우미: GitHub Releases에서 최신 설치 파일을 받아 실행합니다.
# 최상위 폴더의 MarkDownMap_Install.bat가 이 스크립트를 실행합니다.
# 레포가 private이라 이 PC의 GitHub 로그인 정보(gh 또는 git 자격 증명)를 사용합니다.
param([switch]$DownloadOnly)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$repo = 'Jun-Fwang/102_Git_MarkDownMap'
$releasesPage = "https://github.com/$repo/releases"

function Get-GitHubToken {
  if (Get-Command gh -ErrorAction SilentlyContinue) {
    $t = (& gh auth token 2>$null)
    if ($LASTEXITCODE -eq 0 -and $t) { return $t.Trim() }
  }
  if (Get-Command git -ErrorAction SilentlyContinue) {
    # git이 clone/push에 쓰는 자격 증명을 그대로 사용 (Windows Git Credential Manager)
    # PowerShell에서 git 표준 입력으로 직접 넘기면 입력이 깨지는 경우가 있어서
    # 요청 내용을 파일로 만들고 cmd의 '<' 리디렉션으로 넘깁니다.
    $req = Join-Path $env:TEMP 'markdownmap-credential-request.txt'
    try {
      [IO.File]::WriteAllBytes($req, [Text.Encoding]::ASCII.GetBytes("protocol=https`nhost=github.com`n`n"))
      $out = cmd /c "git credential fill < `"$req`" 2>nul"
      foreach ($line in $out) { if ("$line" -like 'password=*') { return "$line".Substring(9) } }
    } catch { } finally { Remove-Item $req -Force -ErrorAction SilentlyContinue }
  }
  return $null
}

function Open-ReleasesPage($reason) {
  Write-Host ''
  Write-Host "자동으로 받지 못했습니다: $reason" -ForegroundColor Yellow
  Write-Host "브라우저에서 릴리스 페이지를 엽니다. GitHub에 로그인한 뒤 Assets의 .exe를 받아 실행하세요."
  Write-Host $releasesPage
  Start-Process $releasesPage
  exit 1
}

Write-Host 'MarkDownMap 설치 파일을 찾는 중...'
$token = Get-GitHubToken
if (-not $token) { Open-ReleasesPage 'GitHub 로그인 정보를 찾지 못했습니다.' }
$headers = @{ Authorization = "token $token"; 'User-Agent' = 'MarkDownMap-installer'; Accept = 'application/vnd.github+json' }

try {
  $releases = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases?per_page=10" -Headers $headers
} catch { Open-ReleasesPage "릴리스 목록을 가져오지 못했습니다 ($($_.Exception.Message))" }

$asset = $null; $release = $null
foreach ($r in $releases) {
  if ($r.draft) { continue }
  $a = $r.assets | Where-Object { $_.name -like '*-setup.exe' } | Select-Object -First 1
  if ($a) { $release = $r; $asset = $a; break }
}
if (-not $asset) { Open-ReleasesPage '릴리스에 설치 파일(.exe)이 없습니다.' }

$dir = Join-Path $env:TEMP 'MarkDownMap-installer'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$file = Join-Path $dir $asset.name
Write-Host "$($release.tag_name) 내려받는 중: $($asset.name) ($([math]::Round($asset.size / 1MB, 1)) MB)"
$dlHeaders = @{ Authorization = "token $token"; 'User-Agent' = 'MarkDownMap-installer'; Accept = 'application/octet-stream' }
try {
  $ProgressPreference = 'SilentlyContinue'
  Invoke-WebRequest -Uri $asset.url -Headers $dlHeaders -OutFile $file -UseBasicParsing
} catch { Open-ReleasesPage "내려받기 실패 ($($_.Exception.Message))" }

# GitHub가 알려 주는 SHA-256과 비교해서 파일이 온전한지 확인
if ($asset.digest -and $asset.digest -like 'sha256:*') {
  $actual = (Get-FileHash $file -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $asset.digest.Substring(7).ToLower()) {
    Remove-Item $file -Force
    Open-ReleasesPage '내려받은 파일의 SHA-256이 맞지 않습니다.'
  }
  Write-Host 'SHA-256 확인 완료.'
}

if ($DownloadOnly) { Write-Host "내려받기만 했습니다: $file"; exit 0 }

Write-Host '설치 프로그램을 실행합니다. ("Windows의 PC 보호" 경고가 뜨면 추가 정보 -> 실행)'
Start-Process -FilePath $file -Wait
Write-Host '완료.'
