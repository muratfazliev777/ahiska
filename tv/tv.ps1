<#
  Аура ТВ: бэкап, установка и откат для телевизора Redmi / Xiaomi по сети.
  Запуск из PowerShell на компьютере в той же сети Wi-Fi, что и телевизор:
    powershell -ExecutionPolicy Bypass -File .\tv.ps1
#>
param(
    [ValidateSet('Menu', 'Backup', 'Install', 'NoAds', 'Dns', 'Restore')]
    [string]$Action = 'Menu',
    [string]$Ip = '192.168.0.103',
    [string]$AdbPath = ''
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$App = 'com.aura.tv'
$HomeActivity = "$App/.HomeActivity"
$Guard = "$App/$App.GuardService"
$DisabledLog = Join-Path $Root 'disabled-packages.txt'
$DnsLog = Join-Path $Root 'dns-before.txt'
$AdGuard = 'dns.adguard-dns.com'
# Только показ рекламы, статистика и рекламные уведомления. Остальное не трогаем.
$AdPackages = @(
    'com.xiaomi.mitv.advertise',
    'com.miui.tv.analytics',
    'com.xiaomi.mitv.tvpush.tvpushservice'
)

function Say([string]$text, [string]$color = 'Gray') { Write-Host $text -ForegroundColor $color }

function Find-Adb {
    if ($AdbPath) { return $AdbPath }
    $inPath = Get-Command adb -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($inPath) { return $inPath.Source }
    $local = Join-Path (Join-Path $Root 'platform-tools') 'adb.exe'
    if (-not (Test-Path $local)) {
        Say 'Скачиваю adb с сайта Google (около 7 МБ)...'
        $zip = Join-Path $Root 'platform-tools.zip'
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip' -OutFile $zip -UseBasicParsing
        Expand-Archive $zip $Root -Force
        Remove-Item $zip
    }
    return $local
}

# Возвращает вывод строками, код завершения кладёт в $script:Code.
function Adb([string[]]$Arguments) {
    $ErrorActionPreference = 'Continue'
    $out = & $script:AdbExe @Arguments 2>&1 | ForEach-Object { "$_".TrimEnd() }
    $script:Code = $LASTEXITCODE
    return @($out)
}
function Tv([string]$Command) { return @(Adb @('-s', $script:Serial, 'shell', $Command)) }

function Connect-Tv {
    $script:Serial = "${Ip}:5555"
    Say "Подключаюсь к телевизору $Ip ..."
    $null = Adb @('connect', $script:Serial)
    for ($i = 0; $i -lt 30; $i++) {
        $state = (Adb @('-s', $script:Serial, 'get-state')) -join ' '
        if ($script:Code -eq 0 -and $state -match '^device') {
            $model = (Tv 'getprop ro.product.model') -join ''
            Say "Подключено: $model" Green
            return
        }
        if ($i -eq 0) { Say 'Если на телевизоре появился вопрос про отладку, нажми «Разрешить» / Allow.' Yellow }
        Start-Sleep -Seconds 2
        if ($state -notmatch 'unauthorized') { $null = Adb @('connect', $script:Serial) }
    }
    throw "Телевизор $Ip не отвечает. Проверь, что включена отладка по ADB, IP-адрес не изменился, а компьютер в той же сети."
}

function Get-Packages([string]$Flags) {
    return @(Tv "pm list packages $Flags" | Where-Object { $_ -match '^package:' } | ForEach-Object { $_.Substring(8) })
}

function Get-Setting([string]$Space, [string]$Name) {
    $value = ((Tv "settings get $Space $Name") -join '').Trim()
    if ($script:Code -ne 0) { throw "Телевизор не отдал настройку $Name. Ничего не меняю. Ответ: $value" }
    return $value
}
function Put-Setting([string]$Space, [string]$Name, [string]$Value) {
    if (-not $Value -or $Value -eq 'null') { $null = Tv "settings delete $Space $Name" }
    else { $null = Tv "settings put $Space $Name $Value" }
}

function Get-StockHome {
    $lines = Tv 'cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME'
    $homes = @($lines | ForEach-Object { $_.Trim() } |
        Where-Object { $_ -match '^[\w.]+/[\w.$]+$' -and $_ -notmatch "^$([regex]::Escape($App))/" -and $_ -notmatch 'FallbackHome$' })
    # Если заводских экранов несколько, нужен тот, что стоял при бэкапе.
    $backup = Get-LatestBackup
    if ($backup) {
        $saved = (@(Get-Content (Join-Path $backup.FullName 'home.txt') -Encoding UTF8) -join '').Trim()
        if ($homes -contains $saved) { return $saved }
    }
    if ($homes.Count) { return $homes[0] }
    return ''
}

function Get-LatestBackup {
    return Get-ChildItem $Root -Directory -Filter 'backup-*' |
        Where-Object { Test-Path (Join-Path $_.FullName 'complete.txt') } |
        Sort-Object Name | Select-Object -Last 1
}

function Backup-Tv {
    $dir = Join-Path $Root ('backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    $null = New-Item -ItemType Directory $dir
    Say "Сохраняю в $dir" Cyan
    Tv 'getprop' | Set-Content (Join-Path $dir 'properties.txt') -Encoding UTF8
    foreach ($ns in 'system', 'secure', 'global') {
        Tv "settings list $ns" | Set-Content (Join-Path $dir "settings-$ns.txt") -Encoding UTF8
    }
    Get-Packages '-d' | Set-Content (Join-Path $dir 'packages-disabled.txt') -Encoding UTF8
    Get-StockHome | Set-Content (Join-Path $dir 'home.txt') -Encoding UTF8

    $packages = @(Get-Packages '')
    if (-not $packages.Count) { throw 'Телевизор не отдал список приложений. Бэкап не сделан.' }
    $packages | Set-Content (Join-Path $dir 'packages.txt') -Encoding UTF8

    $failed = @()
    $n = 0
    foreach ($p in $packages) {
        $n++
        Write-Progress -Activity 'Копирую приложения' -Status $p -PercentComplete (100 * $n / $packages.Count)
        $target = Join-Path (Join-Path $dir 'apk') $p
        $null = New-Item -ItemType Directory $target -Force
        $paths = @(Tv "pm path $p" | Where-Object { $_ -match '^package:' } | ForEach-Object { $_.Substring(8) })
        if (-not $paths.Count) { $failed += $p }
        foreach ($path in $paths) {
            $null = Adb @('-s', $script:Serial, 'pull', $path, $target)
            if ($script:Code -ne 0) { $failed += "$p $path" }
        }
    }
    Write-Progress -Activity 'Копирую приложения' -Completed

    Say 'Копирую личные файлы с телевизора...'
    $null = Adb @('-s', $script:Serial, 'pull', '/sdcard/.', (Join-Path $dir 'files'))
    if ($script:Code -ne 0) { $failed += '/sdcard (скопировано не всё)' }

    if (((Tv 'echo alive') -join '') -ne 'alive') { throw 'Связь с телевизором оборвалась, бэкап неполный. Запусти его ещё раз.' }
    $failed | Set-Content (Join-Path $dir 'failed.txt') -Encoding UTF8
    "packages=$($packages.Count) failed=$($failed.Count)" | Set-Content (Join-Path $dir 'complete.txt') -Encoding UTF8
    Say "Готово: приложений $($packages.Count), не скопировалось: $($failed.Count)." Green
    if ($failed.Count) { Say "Не скопированное обычно - служебные файлы прошивки, закрытые без root. Список: $(Join-Path $dir 'failed.txt')" Yellow }
}

function Set-Guard([bool]$On) {
    $current = Get-Setting 'secure' 'enabled_accessibility_services'
    $list = @($current -split ':' | Where-Object { $_ -match '^[\w.]+/[\w.$]+$' -and $_ -notlike "$App/*" })
    if ($On) { $list += $Guard }
    if ($list.Count) {
        $null = Tv "settings put secure enabled_accessibility_services $($list -join ':')"
        $null = Tv 'settings put secure accessibility_enabled 1'
    } else {
        $null = Tv 'settings delete secure enabled_accessibility_services'
        $null = Tv 'settings put secure accessibility_enabled 0'
    }
}

function Install-Aura {
    if (-not (Get-LatestBackup)) {
        Say 'Сначала делаю бэкап.' Yellow
        Backup-Tv
    }
    $apk = Join-Path $Root 'AuraTV.apk'
    if (-not (Test-Path $apk)) { throw "Рядом со скриптом нет файла AuraTV.apk ($Root)." }
    Say 'Устанавливаю Аура ТВ. Если телевизор спросит разрешение, согласись.'
    $out = (Adb @('-s', $script:Serial, 'install', '-r', '-g', $apk)) -join "`n"
    if ($out -match 'INSTALL_FAILED_UPDATE_INCOMPATIBLE|INSTALL_FAILED_VERSION_DOWNGRADE') {
        Say 'На телевизоре стоит другая сборка Аура ТВ. Снимаю её и ставлю новую.'
        $null = Adb @('-s', $script:Serial, 'uninstall', $App)
        $out = (Adb @('-s', $script:Serial, 'install', '-r', '-g', $apk)) -join "`n"
    }
    if ($script:Code -ne 0 -or $out -match 'Failure') {
        throw "Телевизор отказался ставить приложение. Заводской экран на месте. Ответ телевизора:`n$out"
    }
    # Компилируем приложение заранее, чтобы экран и плеер открывались без раскачки.
    $null = Tv "cmd package compile -m speed -f $App"
    $null = Tv "cmd package set-home-activity --user 0 $HomeActivity"
    Set-Guard $true
    # Именно как домашний экран: обычное приложение Android может выгрузить, пока идёт фильм.
    $null = Tv "am start -a android.intent.action.MAIN -c android.intent.category.HOME -n $HomeActivity"
    Say 'Готово. Нажми на пульте «Домой»: должен открыться Аура ТВ.' Green
    Say 'Заводской экран остался на месте, он есть в Аура ТВ, раздел «Телевизор» справа на полке.'
}

function Disable-Ads {
    if (-not (Get-LatestBackup)) { throw 'Сначала сделай бэкап (пункт 1).' }
    $enabled = @(Get-Packages '-e')
    $count = 0
    foreach ($p in $AdPackages) {
        if ($enabled -notcontains $p) { Say "  нет на телевизоре или уже выключен: $p"; continue }
        # Запись в журнал до отключения: откат сработает, даже если связь оборвётся.
        Add-Content $DisabledLog $p
        $out = (Tv "pm disable-user --user 0 $p") -join ' '
        if ($out -match 'disabled-user') { $count++; Say "  выключен: $p" Green }
        else { Say "  телевизор не дал выключить ${p}: $out" Yellow }
    }
    Say "Выключено рекламных служб: $count. Перезагрузи телевизор, чтобы проверить." Green
}

# Имя, которое телевизор смог превратить в адрес, выглядит так: PING site (1.2.3.4)
function Resolve-OnTv([string]$Name) {
    $out = (Tv "ping -c 1 -W 3 $Name 2>&1") -join ' '
    if ($out -match 'PING \S+ ?\(([0-9a-fA-F.:]+)\)') { return $Matches[1] }
    return ''
}

function Undo-Dns {
    if (-not (Test-Path $DnsLog)) { return }
    $saved = @(Get-Content $DnsLog)
    Put-Setting 'global' 'private_dns_specifier' $saved[1]
    Put-Setting 'global' 'private_dns_mode' $saved[0]
    if ((Get-Setting 'global' 'private_dns_mode') -eq $saved[0]) { Remove-Item $DnsLog }
    else { throw 'Не удалось вернуть прежний DNS. Запусти этот пункт ещё раз.' }
}

function Switch-Dns {
    if (Test-Path $DnsLog) {
        Undo-Dns
        Say 'Фильтр рекламы выключен, DNS как раньше.' Green
        return
    }
    if (-not (Resolve-OnTv 'www.wikipedia.org')) { throw 'На телевизоре нет интернета, фильтр сейчас не проверить. Ничего не изменено.' }
    $mode = Get-Setting 'global' 'private_dns_mode'
    $name = Get-Setting 'global' 'private_dns_specifier'
    @($mode, $name) | Set-Content $DnsLog
    Put-Setting 'global' 'private_dns_specifier' $AdGuard
    Put-Setting 'global' 'private_dns_mode' 'hostname'
    Say 'Проверяю, что интернет работает через фильтр...'
    for ($i = 0; $i -lt 6; $i++) {
        Start-Sleep -Seconds 3
        # Сначала рекламный адрес: фильтр отвечает на него нулями (ping пишет их как 127.0.0.1).
        if ((Resolve-OnTv 'ad.doubleclick.net') -match '^(0\.0\.0\.0|127\.0\.0\.1|::1?)$' -and (Resolve-OnTv 'www.wikipedia.org')) {
            Say 'Фильтр рекламы AdGuard DNS включён и проверен.' Green
            return
        }
    }
    Undo-Dns
    throw 'Через AdGuard DNS телевизор не заработал (провайдер может его блокировать). Вернул как было.'
}

function Restore-Tv {
    Undo-Dns
    if (Test-Path $DisabledLog) {
        foreach ($p in @(Get-Content $DisabledLog | Where-Object { $_ } | Select-Object -Unique)) {
            $null = Tv "pm enable --user 0 $p"
            Say "  включён обратно: $p"
        }
        if (-not @(Get-Packages '').Count) { throw 'Связь с телевизором оборвалась. Запусти возврат ещё раз.' }
        $still = @(Get-Packages '-d')
        $left = @(Get-Content $DisabledLog | Where-Object { $still -contains $_ } | Select-Object -Unique)
        if ($left.Count) { Say "Не включились: $($left -join ', ')" Yellow } else { Remove-Item $DisabledLog }
    }
    Set-Guard $false
    $stock = Get-StockHome
    if (-not $stock) { throw 'Не нашёл заводской экран, поэтому Аура ТВ не удаляю: иначе останешься без главного экрана.' }
    $null = Tv "cmd package set-home-activity --user 0 $stock"
    $null = Tv "am start -n $stock"
    $null = Adb @('-s', $script:Serial, 'uninstall', $App)
    Say 'Всё возвращено как было. Аура ТВ удалён.' Green
}

trap {
    Say "`nОшибка: $($_.Exception.Message)" Red
    exit 1
}

$script:AdbExe = Find-Adb
Connect-Tv

if ($Action -eq 'Menu') {
    Say ''
    Say '1 - Сделать бэкап'
    Say '2 - Установить Аура ТВ'
    Say '3 - Выключить рекламные службы'
    Say '4 - Вернуть всё как было'
    Say '5 - Фильтр рекламы AdGuard DNS: включить или выключить'
    switch (Read-Host 'Номер') {
        '1' { $Action = 'Backup' }
        '2' { $Action = 'Install' }
        '3' { $Action = 'NoAds' }
        '4' { $Action = 'Restore' }
        '5' { $Action = 'Dns' }
        default { Say 'Ничего не выбрано.'; return }
    }
}
switch ($Action) {
    'Backup' { Backup-Tv }
    'Install' { Install-Aura }
    'NoAds' { Disable-Ads }
    'Dns' { Switch-Dns }
    'Restore' { Restore-Tv }
}
