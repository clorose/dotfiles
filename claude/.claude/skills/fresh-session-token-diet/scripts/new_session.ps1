# Run one task in a fresh Claude Code session that reads only GUIDE.md.
# Usage:
#   powershell -File new_session.ps1 -Guide .\GUIDE.md -Task "Make video #12 about penguins" [-Model sonnet] [-Dir .]
# Output: .\jobs\<time>_job\ brief.md, status.txt, result.md, usage.json, run.log
param(
    [Parameter(Mandatory = $true)][string]$Guide,
    [Parameter(Mandatory = $true)][string]$Task,
    [string]$Model = "sonnet",
    [string]$Dir = (Get-Location).Path
)
$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding $false
$Guide = (Resolve-Path -LiteralPath $Guide).Path
$Dir = (Resolve-Path -LiteralPath $Dir).Path
$job = Join-Path $Dir ("jobs\" + (Get-Date -Format "yyyyMMdd_HHmmss") + "_job")
New-Item -ItemType Directory -Force -Path $job | Out-Null
$result = Join-Path $job "result.md"
$brief = @"
You are a fresh work session. Do not look for earlier conversations.
1. Read this guide first and follow it exactly: $Guide
2. Do this one task: $Task
3. Work in: $Dir
4. Do not publish, delete files or spend money on paid generation unless the guide or the task says so. If you need a decision from the user, stop and write the question in the report.
5. When done, write a short report to $result : what you made (full paths), checks you ran, problems, questions.
"@
[IO.File]::WriteAllText((Join-Path $job "brief.md"), $brief, $utf8)
[IO.File]::WriteAllText((Join-Path $job "status.txt"), "running", $utf8)
Push-Location -LiteralPath $Dir
try {
    $out = $brief | & claude -p --model $Model --output-format json --permission-mode acceptEdits 2>&1
    $text = ($out | ForEach-Object { "$_" }) -join "`n"
    [IO.File]::WriteAllText((Join-Path $job "run.log"), $text, $utf8)
    try {
        $j = $text.Substring($text.IndexOf("{")) | ConvertFrom-Json
        $u = [ordered]@{ cost_usd = $j.total_cost_usd; turns = $j.num_turns; duration_s = [math]::Round($j.duration_ms / 1000); usage = $j.usage }
        [IO.File]::WriteAllText((Join-Path $job "usage.json"), ($u | ConvertTo-Json -Depth 5), $utf8)
    } catch {}
    [IO.File]::WriteAllText((Join-Path $job "status.txt"), "done", $utf8)
} catch {
    [IO.File]::WriteAllText((Join-Path $job "status.txt"), "failed: $_", $utf8)
} finally { Pop-Location }
Write-Output $job
