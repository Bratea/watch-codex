$env:AGENT_CONFIG_PATH = "$PSScriptRoot\agent\config.json"
$env:AGENT_STATE_PATH = "$PSScriptRoot\agent\state.json"

Set-Location -LiteralPath "$PSScriptRoot\agent"
npm start
