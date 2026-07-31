$env:SERVER_UPLOAD_TOKEN = "dev-upload"
$env:WATCH_READ_TOKEN = "dev-read"
$env:DATABASE_PATH = "../data/quota.sqlite"
$env:HOST = "0.0.0.0"
$env:PORT = "3000"

Set-Location -LiteralPath "$PSScriptRoot\server"
npm start
