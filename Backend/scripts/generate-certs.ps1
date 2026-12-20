<#
.SYNOPSIS
    Генерация локального корневого CA и серверного TLS-сертификата
    для HTTPS в локальной сети без выхода в интернет.

.DESCRIPTION
    Создаёт в папке Backend\certs:
      ca.key / ca.crt          — корневой CA (ca.crt раздаётся на клиентские ПК)
      server.key / server.crt  — сертификат сервера (SAN: DNS-имена + IP-адреса)
      server-chain.crt         — цепочка server + CA

    Серверный сертификат перевыпускается при каждом запуске скрипта — этого достаточно
    при смене IP-адреса или имени сервера (клиентам нужен только ca.crt).

    IP-адреса и DNS-имена, если не заданы, определяются автоматически.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\generate-certs.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\generate-certs.ps1 `
        -CommonName monitoring.srv -IpAddresses 10.145.204.75,127.0.0.1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\generate-certs.ps1 -ForceCa
#>
[CmdletBinding()]
param(
    [string]   $CommonName  = 'monitoring.local',
    [string[]] $DnsNames    = @(),
    [string[]] $IpAddresses = @(),
    [string]   $OutDir      = '',
    [int]      $Days        = 3650,
    [int]      $CaDays      = 7300,
    [switch]   $ForceCa
)

$ErrorActionPreference = 'Stop'

function Write-TextFile {
    param([string] $Path, [string] $Content)
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllText($Path, $Content, $utf8NoBom)
}

function Find-OpenSsl {
    $candidates = @()
    $cmd = Get-Command openssl -ErrorAction SilentlyContinue
    if ($cmd) { $candidates += $cmd.Source }
    $pf = $env:ProgramFiles
    $candidates += @(
        (Join-Path $pf 'Git\usr\bin\openssl.exe'),
        (Join-Path $pf 'Git\mingw64\bin\openssl.exe'),
        (Join-Path $pf 'OpenSSL-Win64\bin\openssl.exe')
    )
    $candidates += (Get-ChildItem (Join-Path $pf 'MongoDB\Server\*\bin\openssl.exe') -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty FullName)
    foreach ($path in $candidates) {
        if ($path -and (Test-Path -LiteralPath $path)) { return $path }
    }
    throw 'Не найден openssl. Установите Git for Windows или OpenSSL и повторите запуск.'
}

$openssl = Find-OpenSsl
Write-Host "openssl: $openssl"

if ([string]::IsNullOrWhiteSpace($OutDir)) {
    $OutDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'certs'
}
$OutDir = [IO.Path]::GetFullPath($OutDir)
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

if (-not $DnsNames -or $DnsNames.Count -eq 0) {
    $hostname = [System.Net.Dns]::GetHostName()
    $detected = @($hostname, 'localhost')
    if ($hostname -notmatch '\.') { $detected += "$hostname.local" }
    $DnsNames = @($detected | Select-Object -Unique)
}

if (-not $IpAddresses -or $IpAddresses.Count -eq 0) {
    $detectedIps = @()
    try {
        $detectedIps = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
            Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.IPAddress -notlike '169.254.*' } |
            Select-Object -ExpandProperty IPAddress
    } catch {
        Write-Warning 'Не удалось определить IP-адреса автоматически, используется только 127.0.0.1'
    }
    $IpAddresses = @(@('127.0.0.1') + $detectedIps | Select-Object -Unique)
}

$caKey  = Join-Path $OutDir 'ca.key'
$caCrt  = Join-Path $OutDir 'ca.crt'
$caCnf  = Join-Path $OutDir 'ca.cnf'
$srvKey = Join-Path $OutDir 'server.key'
$srvCsr = Join-Path $OutDir 'server.csr'
$srvCrt = Join-Path $OutDir 'server.crt'
$srvCnf = Join-Path $OutDir 'server.cnf'
$chain  = Join-Path $OutDir 'server-chain.crt'

$caCnfContent = @"
[req]
default_bits       = 4096
default_md         = sha256
prompt             = no
distinguished_name = dn
x509_extensions    = v3_ca

[dn]
C  = RU
O  = Monitoring
CN = Monitoring Local Root CA

[v3_ca]
basicConstraints     = critical,CA:true,pathlen:0
keyUsage             = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
"@
Write-TextFile -Path $caCnf -Content $caCnfContent

$altNames = @()
for ($i = 0; $i -lt $DnsNames.Count; $i++) { $altNames += "DNS.$($i + 1) = $($DnsNames[$i])" }
for ($i = 0; $i -lt $IpAddresses.Count; $i++) { $altNames += "IP.$($i + 1) = $($IpAddresses[$i])" }
$alts = $altNames -join "`n"

$srvCnfContent = @"
[req]
default_bits       = 2048
default_md         = sha256
prompt             = no
distinguished_name = server_dn

[server_dn]
C  = RU
O  = Monitoring
CN = $CommonName

[server_ext]
basicConstraints     = critical,CA:false
keyUsage             = critical,digitalSignature,keyEncipherment
extendedKeyUsage     = serverAuth
subjectAltName       = @alt_names
subjectKeyIdentifier = hash

[alt_names]
$alts
"@
Write-TextFile -Path $srvCnf -Content $srvCnfContent

# Git for Windows поставляет openssl из MSYS, который преобразует пути в аргументах
$env:MSYS_NO_PATHCONV = '1'
$env:MSYS2_ARG_CONV_EXCL = '*'

function Invoke-OpenSsl {
    param([string[]] $Arguments)
    # openssl пишет прогресс генерации ключей в stderr, а $ErrorActionPreference='Stop'
    # превращает это в исключение — на время вызова понижаем строгость и перехватываем вывод
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $result = & $openssl @Arguments 2>&1
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousPreference
    }
    if ($exitCode -ne 0) {
        $result | ForEach-Object { Write-Host $_ }
        throw "openssl завершился с кодом $exitCode"
    }
}

if ((Test-Path -LiteralPath $caCrt) -and (Test-Path -LiteralPath $caKey) -and -not $ForceCa) {
    Write-Host 'Корневой CA уже существует — используется существующий (ca.crt / ca.key).'
} else {
    Write-Host 'Генерация корневого CA (RSA 4096). Клиентам нужно установить новый ca.crt!' -ForegroundColor Yellow
    Invoke-OpenSsl @(
        'req', '-x509', '-new', '-nodes', '-newkey', 'rsa:4096',
        '-config', $caCnf, '-keyout', $caKey, '-out', $caCrt, '-days', "$CaDays"
    )
}

Write-Host 'Генерация ключа и запроса сертификата сервера (RSA 2048)...'
Invoke-OpenSsl @(
    'req', '-new', '-nodes', '-newkey', 'rsa:2048',
    '-config', $srvCnf, '-keyout', $srvKey, '-out', $srvCsr
)

Write-Host 'Подпись серверного сертификата корневым CA...'
Invoke-OpenSsl @(
    'x509', '-req', '-in', $srvCsr,
    '-CA', $caCrt, '-CAkey', $caKey, '-CAcreateserial',
    '-out', $srvCrt, '-days', "$Days",
    '-extfile', $srvCnf, '-extensions', 'server_ext'
)

Write-TextFile -Path $chain -Content ((Get-Content -LiteralPath $srvCrt -Raw) + (Get-Content -LiteralPath $caCrt -Raw))
Remove-Item -LiteralPath $srvCsr, (Join-Path $OutDir 'ca.srl') -ErrorAction SilentlyContinue

Write-Host ''
Write-Host 'Готово. Файлы:' -ForegroundColor Green
Get-ChildItem -LiteralPath $OutDir -File | Select-Object Name, Length | Format-Table -AutoSize

Write-Host 'Серверный сертификат:'
Invoke-OpenSsl @('x509', '-in', $srvCrt, '-noout', '-subject', '-issuer', '-dates', '-ext', 'subjectAltName')

$addresses = @($DnsNames) + @($IpAddresses)
Write-Host ''
Write-Host "Сертификат выпущен для: $($addresses -join ', ')" -ForegroundColor Yellow
Write-Host "Установите $caCrt на клиентские ПК в 'Доверенные корневые центры сертификации'." -ForegroundColor Yellow
