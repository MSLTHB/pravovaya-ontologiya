# Выкладка статического сайта на ваш сервер (Beget VPS 45.90.34.210).
# Запускать в обычном PowerShell (не в песочнице агента):
#     powershell -ExecutionPolicy Bypass -File deploy\upload-to-vps.ps1
# Параметры:
#     -SiteUrl "https://ваш-домен.ru"   адрес, который попадёт в canonical и sitemap
#     -SkipBuild                        не пересобирать сайт, залить текущий build\
#
# Пароль берётся из файла доступов или запрашивается, если файла нет.
param(
  [string]$SiteUrl = "http://45.90.34.210",
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$putty = "C:\My_Programs\PuTTY"
$plink = Join-Path $putty "plink.exe"
$pscp  = Join-Path $putty "pscp.exe"
foreach ($exe in @($plink, $pscp)) {
  if (-not (Test-Path $exe)) { throw "Не найден $exe — установите PuTTY или поправьте путь в скрипте." }
}

$host_ = "45.90.34.210"
$user  = "root"
$webroot = "/var/www/pravoponyatno"

# --- пароль ---
$credFile = Join-Path $root "Доступы к серверу — копия\Доступы к серверу.txt"
if (Test-Path $credFile) {
  $line = Get-Content -LiteralPath $credFile -Encoding UTF8 | Select-String -Pattern "Пароль"
  $password = ($line.Line -split "`t")[-1].Trim()
  Write-Host "Пароль прочитан из файла доступов." -ForegroundColor DarkGray
} else {
  $sec = Read-Host "Введите пароль root@$host_" -AsSecureString
  $password = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

# --- сборка ---
if (-not $SkipBuild) {
  Write-Host "Собираю сайт под адрес $SiteUrl ..." -ForegroundColor Cyan
  $env:SITE_URL = $SiteUrl
  node tools\build\build-node.mjs
  node tools\build\build-index.mjs
}

if (-not (Test-Path "build\index.html")) { throw "Нет build\index.html — сначала соберите сайт." }

# --- каталог и заливка ---
Write-Host "Готовлю каталог $webroot ..." -ForegroundColor Cyan
& $plink -batch -pw $password "$user@$host_" "mkdir -p $webroot && echo ok"
if ($LASTEXITCODE -ne 0) { throw "Не удалось подключиться к серверу. Проверьте пароль и доступность $host_." }

Write-Host "Заливаю файлы ..." -ForegroundColor Cyan
& $pscp -batch -r -pw $password "build\*" "$user@$host_:$webroot/"
if ($LASTEXITCODE -ne 0) { throw "Ошибка заливки файлов." }

# --- nginx ---
Write-Host "Настраиваю nginx ..." -ForegroundColor Cyan
& $pscp -batch -pw $password "deploy\nginx-pravoponyatno.conf" "$user@$host_:/etc/nginx/sites-available/pravoponyatno"
& $plink -batch -pw $password "$user@$host_" @"
ln -sf /etc/nginx/sites-available/pravoponyatno /etc/nginx/sites-enabled/pravoponyatno &&
nginx -t &&
systemctl reload nginx &&
echo '--- содержимое сайта ---' &&
ls -1 $webroot &&
echo '--- проверка с сервера ---' &&
curl -s -o /dev/null -w 'index: %{http_code}\n' http://127.0.0.1/ &&
curl -s -o /dev/null -w 'каталог: %{http_code}\n' http://127.0.0.1/situacii/
"@
if ($LASTEXITCODE -ne 0) { throw "nginx не принял конфигурацию — смотрите вывод выше." }

Write-Host ""
Write-Host "Готово. Сайт отвечает по адресу $SiteUrl" -ForegroundColor Green
Write-Host "Когда купите домен:" -ForegroundColor Cyan
Write-Host "  1) A-запись @ и www -> 45.90.34.210"
Write-Host "  2) на сервере: certbot --nginx -d ВАШ-ДОМЕН.ru -d www.ВАШ-ДОМЕН.ru"
Write-Host "  3) добавить домен в server_name файла /etc/nginx/sites-available/pravoponyatno"
Write-Host "  4) пересобрать и залить заново: -SiteUrl https://ВАШ-ДОМЕН.ru"
