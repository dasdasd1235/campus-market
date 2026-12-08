$ErrorActionPreference = 'Continue'
$log = 'C:\deploy-log.txt'
"=== deploy start $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" | Out-File -FilePath $log -Encoding UTF8

try {
    # 1. 安装 IIS（Web 服务器）
    $f = Get-WindowsFeature -Name Web-Server
    if (-not $f.Installed) {
        "installing IIS ..." | Out-File -FilePath $log -Append -Encoding UTF8
        Install-WindowsFeature -Name Web-Server -IncludeManagementTools | Out-Null
    }
    "IIS installed" | Out-File -FilePath $log -Append -Encoding UTF8

    # 2. 下载站点文件到 IIS 站点目录
    $dest = 'C:\inetpub\wwwroot\assignment4'
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    $base = 'https://dasdasd1235.github.io/campus-market'
    foreach ($file in @('index.html', 'style.css', 'app.js', 'ai-log.html')) {
        try {
            Invoke-WebRequest -Uri "$base/$file" -OutFile (Join-Path $dest $file) -UseBasicParsing -TimeoutSec 60
            "downloaded $file" | Out-File -FilePath $log -Append -Encoding UTF8
        } catch {
            "download failed $file : $($_.Exception.Message)" | Out-File -FilePath $log -Append -Encoding UTF8
        }
    }

    # 3. 权限（IIS 匿名账号需要读权限）
    icacls $dest /grant 'IIS_IUSRS:(OI)(CI)R' | Out-Null
    icacls $dest /grant 'IUSR:(OI)(CI)R' | Out-Null

    # 4. 启动 IIS 并设为自启
    Set-Service -Name W3SVC -StartupType Automatic
    Start-Service -Name W3SVC
    "IIS service: $((Get-Service W3SVC).Status)" | Out-File -FilePath $log -Append -Encoding UTF8

    # 5. Windows 防火墙放行 80
    New-NetFirewallRule -DisplayName 'HTTP-80-Inbound' -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow -ErrorAction SilentlyContinue | Out-Null
    New-NetFirewallRule -DisplayName 'HTTPS-443-Inbound' -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow -ErrorAction SilentlyContinue | Out-Null
    "firewall ok" | Out-File -FilePath $log -Append -Encoding UTF8

    # 6. 本机自测
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1/assignment4/' -UseBasicParsing -TimeoutSec 30
    "self-test http://127.0.0.1/assignment4/ => $($r.StatusCode) length=$($r.RawContentLength)" | Out-File -FilePath $log -Append -Encoding UTF8

    "DONE" | Out-File -FilePath $log -Append -Encoding UTF8
} catch {
    "ERROR: $($_.Exception.Message)" | Out-File -FilePath $log -Append -Encoding UTF8
}
