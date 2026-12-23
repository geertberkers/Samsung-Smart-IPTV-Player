$ErrorActionPreference = 'Stop'

$envPath = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path $envPath)) {
    throw '.env not found. Copy .env.example to .env and enter the IPTV credentials.'
}

$values = @{}
Get-Content $envPath | Where-Object { $_ -and -not $_.StartsWith('#') } | ForEach-Object {
    $parts = $_.Split('=', 2)
    if ($parts.Count -eq 2) {
        $values[$parts[0].Trim()] = $parts[1].Trim()
    }
}

foreach ($key in @('IPTV_SERVER', 'IPTV_USERNAME', 'IPTV_PASSWORD')) {
    if (-not $values.ContainsKey($key) -or [string]::IsNullOrWhiteSpace($values[$key])) {
        throw "$key is missing from .env"
    }
}

function QuoteJs([string] $value) {
    return "'" + $value.Replace('\', '\\').Replace("'", "\'").Replace("`r", '\r').Replace("`n", '\n') + "'"
}

$config = @"
window.IPTV_CONFIG = {
  server: $(QuoteJs $values['IPTV_SERVER']),
  username: $(QuoteJs $values['IPTV_USERNAME']),
  password: $(QuoteJs $values['IPTV_PASSWORD'])
};
"@

$config | Set-Content (Join-Path $PSScriptRoot 'iptv-config.js') -Encoding UTF8

Copy-Item (Join-Path $PSScriptRoot 'iptv-config.js') `
    (Join-Path $PSScriptRoot 'Debug\projects\iptv-tv\iptv-config.js') `
    -Force
