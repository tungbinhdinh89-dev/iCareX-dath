$ErrorActionPreference = 'Stop'

$slidesDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$reportDir = Split-Path -Parent $slidesDir
$buildDir = Join-Path $slidesDir 'build'
$pngDir = Join-Path $slidesDir 'rendered'
$toolCache = Join-Path $reportDir 'build\tool-cache'

New-Item -ItemType Directory -Force -Path $buildDir, $pngDir, $toolCache | Out-Null
Get-ChildItem $pngDir -Filter '*.png' -ErrorAction SilentlyContinue | Remove-Item -Force

$env:TEXMFCACHE = $toolCache
$env:TEXMFVAR = $toolCache

Push-Location $slidesDir
try {
    & lualatex -interaction=nonstopmode -file-line-error -halt-on-error -output-directory=build slides.tex
    if ($LASTEXITCODE -ne 0) { throw "lualatex pass 1 failed ($LASTEXITCODE)" }
    & lualatex -interaction=nonstopmode -file-line-error -halt-on-error -output-directory=build slides.tex
    if ($LASTEXITCODE -ne 0) { throw "lualatex pass 2 failed ($LASTEXITCODE)" }

    $pdfBuilt = Join-Path $buildDir 'slides.pdf'
    $pdfSlide = Join-Path $slidesDir 'iCareX-presentation.pdf'
    $pdfTop = Join-Path $reportDir 'iCareX-presentation.pdf'
    Copy-Item $pdfBuilt $pdfSlide -Force
    Copy-Item $pdfBuilt $pdfTop -Force

    # 16cm x 9cm @ 305 DPI -> 1921 x 1081 px (crisp HD 16:9)
    & pdftoppm -png -r 305 $pdfBuilt (Join-Path $pngDir 'slide')
    if ($LASTEXITCODE -ne 0) { throw "pdftoppm failed ($LASTEXITCODE)" }

    $pptxSlide = Join-Path $slidesDir 'iCareX-presentation.pptx'
    $pptxTop = Join-Path $reportDir 'iCareX-presentation.pptx'
    & python -X utf8 (Join-Path $slidesDir 'export_pptx.py') $pngDir $pptxSlide
    if ($LASTEXITCODE -ne 0) { throw "export_pptx.py failed ($LASTEXITCODE)" }
    Copy-Item $pptxSlide $pptxTop -Force

    Write-Host "PDF:  $pdfTop"
    Write-Host "PPTX: $pptxTop"
}
finally {
    Pop-Location
}
