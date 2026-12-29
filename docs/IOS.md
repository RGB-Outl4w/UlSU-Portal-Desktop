# UlSU Portal 1.3.5 Beta 2 for iOS · [Русский](#установка-на-ios)

[Download Beta 2](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases/tag/v1.3.5-beta.2) · **Experimental sideloading build for iOS 17 or later, arm64.** The IPA is unsigned. It cannot be installed directly and is not an App Store or TestFlight build. A tester successfully signed the iOS beta with ESign and installed it on a physical iPhone. Live sign-in and session recovery in Beta 2 still need verification.

1. Get `ULSU-Portal-iOS-1.3.5-beta.2-unsigned.ipa` and `SHA256SUMS.txt` from the same trusted build. Unzip any CI artifact wrapper first. Compare the IPA's SHA-256 with its entry **before** signing. Use `shasum -a 256 *.ipa` on macOS or `Get-FileHash *.ipa` in PowerShell.
2. Use your own valid Apple signing certificate and private key, typically a password-protected `.p12`, and a matching `.mobileprovision` covering your device and App ID. The bundle ID is `ru.ulportal.app`. If your profile requires a different ID, use an ID you control and keep the same team and ID for future upgrades. Changing them can isolate earlier app data and Keychain entries.
3. In a trusted local signer such as ESign, import the certificate and profile, then import the IPA from Files into its app library. Select the app, choose Sign, select your identity and matching profile, and sign the app and nested frameworks. Choose Install for the signed result. Menu labels vary. Follow iOS instructions for your signing method. Never send your private key or password to UlSU Portal or a signing website.
4. Open the app and check that sign-in uses the university portal. If installation fails, check device registration, App ID, certificate, profile validity and iOS version. Apple controls expiry and revocation. You may need to sign again with renewed credentials. UlSU Portal supplies no certificates and requires no third-party paid signing service.

## Установка на iOS

[Скачать Бету 2](https://github.com/RGB-Outl4w/UlSU-Portal-Desktop/releases/tag/v1.3.5-beta.2) · **Экспериментальная сборка для самостоятельной установки на iOS 17 и новее, arm64.** IPA без подписи нельзя установить напрямую. Сборка не распространяется через App Store или TestFlight. Во время тестирования бета-версию для iOS успешно подписали в ESign и установили на реальный iPhone. Вход на портал и восстановление сессии в Бете 2 ещё нужно проверить с реальной учётной записью.

1. Скачайте `ULSU-Portal-iOS-1.3.5-beta.2-unsigned.ipa` и `SHA256SUMS.txt` из одной доверенной сборки. Если скачали ZIP-архивы из CI, сначала распакуйте их. **До подписи** сравните SHA-256 файла IPA со строкой в списке. В macOS выполните `shasum -a 256 *.ipa`, в PowerShell — `Get-FileHash *.ipa`.
2. Подготовьте собственный действующий сертификат Apple с закрытым ключом (обычно защищённый паролем файл `.p12`) и соответствующий профиль `.mobileprovision` для вашего устройства и App ID. Идентификатор приложения — `ru.ulportal.app`. Если профиль требует другой ID, используйте свой. При обновлении сохраняйте команду разработчика и ID, иначе приложение может потерять доступ к прежним данным и связке ключей.
3. В доверенном локальном приложении для подписи, например ESign, импортируйте сертификат и профиль. Добавьте IPA из «Файлов» в библиотеку приложений. Выберите приложение, нажмите «Подписать», укажите сертификат и профиль, подпишите приложение и вложенные фреймворки. Выберите «Установить» для подписанной сборки. Названия пунктов могут отличаться. Следуйте указаниям iOS. Никому не передавайте закрытый ключ и пароль, в том числе UlSU Portal и сайтам для подписи.
4. Откройте приложение и убедитесь, что вход проходит на портале университета. Если установка не удалась, проверьте регистрацию устройства, App ID, срок действия сертификата и профиля, а также версию iOS. Срок действия и отзыв регулирует Apple. После продления может потребоваться повторная подпись. UlSU Portal не выдаёт сертификаты и не требует платного сервиса подписи.

[Apple · Ad hoc provisioning profiles](https://developer.apple.com/help/account/provisioning-profiles/create-an-ad-hoc-provisioning-profile/) · [Apple · Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)

## Feature limits / Ограничения

The iOS candidate checks messages while active. It has no Android timetable widget, scheduled background alerts, in-app IPA installer or live quiz suggestion overlay. Open the portal for real attempts and assignment submissions. Practice and study assistance are opt-in. Test multi-page PDF preview on your device or export to Files.

На iOS проверка сообщений работает при активном приложении. Виджет расписания Android, фоновые уведомления по таймеру, установка IPA из приложения и подсказки поверх реального теста недоступны. Проходите тесты и отправляйте задания на самом портале. Помощник для тренировки и учёбы подключается по желанию. Проверьте просмотр многостраничных PDF на своём устройстве или сохраните их в «Файлы».
