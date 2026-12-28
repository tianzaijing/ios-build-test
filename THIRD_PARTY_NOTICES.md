# Third-party notices

## Source code used for comparison

The public [`Chadwuo/li-ji-weapp`](https://github.com/Chadwuo/li-ji-weapp) repository is downloaded to `.reference/li-ji-weapp-main/` for local review only. Its README describes GPL-3.0, while its `package.json` declares MIT; the repository also contains a GPL-3.0 `LICENSE`. Because those declarations conflict, this application does not copy its source files, images, copy, or other project assets. The delivered application changes were implemented independently in the existing React/Capacitor project. The comparison checkout and downloaded archive are excluded from GitHub upload packaging.

## Runtime dependencies

Runtime and build dependencies are listed in `package.json` and pinned by `package-lock.json`. Their upstream license texts and notices remain with each installed npm package; `node_modules` is not vendored into the upload archive. This project includes Tesseract.js and Chinese recognition data for local OCR. Generated OCR assets are rebuilt from the corresponding npm packages by `scripts/postbuild.mjs`.
