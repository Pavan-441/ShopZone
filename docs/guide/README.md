# ShopZone Complete Guide

`shopzone-guide.html` is the source of `../../ShopZone-Complete-Guide-Lessons-1-to-10.pdf`. Update the HTML whenever a
feature changes, add a changelog row, bump the version and date on the cover, then rebuild the PDF.

Only describe what the code does. Label anything not real yet as SIMULATED or PLANNED.

## Rebuild the PDF (Windows, headless Edge)

```bash
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless --disable-gpu --no-pdf-header-footer --print-to-pdf="D:/ShopZone Project/ShopZone-Complete-Guide-Lessons-1-to-10.pdf" "file:///D:/ShopZone%20Project/docs/guide/shopzone-guide.html"
```

The page uses system fonts (Segoe UI, Nirmala UI for Telugu and Hindi), so it builds offline.
