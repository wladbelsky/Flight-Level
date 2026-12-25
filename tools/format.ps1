# Format the JavaScript with Prettier (the version pinned in package.json, .prettierrc.json, .prettierignore) in the Playwright Docker image.
#   powershell -ExecutionPolicy Bypass -File tools/format.ps1           # write
#   powershell -ExecutionPolicy Bypass -File tools/format.ps1 --check   # only say which files are not formatted
# tests/repo.spec.js fails on a file that is not formatted.
$ErrorActionPreference = 'Stop'
$image = 'mcr.microsoft.com/playwright:v1.63.0-noble'   # the image tools/test.ps1 uses
$root = Split-Path -Parent $PSScriptRoot
$mode = if ($args -contains '--check') { '--check' } else { '--write' }
$cmd = 'cmp -s package-lock.json node_modules/.lock || { npm ci --no-audit --no-fund --loglevel=error && cp package-lock.json node_modules/.lock; }; npx prettier ' + $mode + ' --no-error-on-unmatched-pattern --log-level=warn ''js/**/*.js'' ''tests/**/*.js'' ''tools/**/*.js'' playwright.config.js sw.js'   # the globs single-quoted: PowerShell drops double quotes on the way to docker
docker run --rm -e NPM_CONFIG_UPDATE_NOTIFIER=false -v "${root}:/work" -v flightlevel-node-modules:/work/node_modules -w /work $image bash -c $cmd
exit $LASTEXITCODE
