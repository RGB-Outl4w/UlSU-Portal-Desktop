# Third-party notices / Сторонние компоненты

ULSU Portal Desktop includes or is built on the following third-party software.
«УлГУ · Портал студента» включает следующие сторонние компоненты или построено на них.

## Electron

- https://www.electronjs.org · MIT License · Copyright (c) Electron contributors, Copyright (c) 2013-2020 GitHub Inc.
- Electron bundles **Chromium**, **Node.js** and their dependencies, each under its own license. The complete list ships with every build in `LICENSES.chromium.html` (next to the app executable) and in `node_modules/electron/dist/LICENSES.chromium.html` during development.

## Lucide icons

Several interface icons are based on [Lucide](https://lucide.dev) icon paths.

```
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

## Fonts / Шрифты

The interface uses fonts installed with Windows (Segoe UI Variable, Segoe UI).
Интерфейс использует шрифты, установленные в Windows (Segoe UI Variable, Segoe UI).

## AI Study Assistant / ИИ-помощник по учёбе

- [Mozilla PDF.js](https://github.com/mozilla/pdf.js), `pdfjs-dist` 6.5.438, Apache-2.0. The legacy text extraction module and worker are distributed with `study-vendor/PDFJS-LICENSE`. The original notices for bundled Adobe CMaps and PDF standard fonts ship in `study-vendor/cmaps/LICENSE` and `study-vendor/standard_fonts/LICENSE_*`.
- [zip.js](https://github.com/gildas-lormeau/zip.js), 2.25.0, BSD-3-Clause. Used to read the XML parts of DOCX and PPTX. The browser bundle ships with the upstream license and copyright in `study-vendor/ZIPJS-LICENSE`.

Лицензии и уведомления PDF.js, таблиц Adobe CMap, стандартных шрифтов PDF и zip.js входят в сборки приложения по указанным путям.

## Capacitor

The Android app uses [Capacitor](https://capacitorjs.com/) to run the shared interface and connect it to native Android functionality.
Приложение для Android использует Capacitor для общего интерфейса и доступа к функциям Android.

```
MIT License

Copyright (c) 2017-present Drifty Co.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## GigaChat quiz assistant / Помощник по тестам с GigaChat

`gigachat-root.crt` is the public Russian Trusted Root CA certificate [published at the download URL documented by Sber](https://developers.sber.ru/docs/ru/gigachat/certificates). The app uses it only for TLS verification of the two fixed GigaChat API hosts and does not add it to the device's trust store. SHA-256 certificate fingerprint `D26D2D0231B7C39F92CC738512BA54103519E4405D68B5BD703E9788CA8ECF31`.

`gigachat-root.crt` — открытый корневой сертификат НУЦ Минцифры [по ссылке из документации Сбера](https://developers.sber.ru/docs/ru/gigachat/certificates). Приложение использует его только для проверки TLS двух адресов GigaChat API, без добавления в системное хранилище доверенных сертификатов.

## Not bundled / Не входит в состав

Content from portal.ulsu.ru and from e-library websites is loaded at run time with the user's own account and is not part of this software.
Содержимое portal.ulsu.ru и электронных библиотек загружается во время работы под учётной записью пользователя и не является частью программы.
