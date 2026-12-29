import UIKit
import WebKit

// Standalone simulator app. No navigation, credentials, real accounts or network.
@main final class SessionProbe: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    let data = WKWebsiteDataStore(forIdentifier: UUID(uuidString: "C82AF3A8-3EAE-4517-B8FF-A8B5778B5396")!)

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = UIViewController()
        window.makeKeyAndVisible()
        self.window = window
        Task { @MainActor in
            let phase = ProcessInfo.processInfo.environment["PORTAL_TEST_PHASE"]!
            let result = await run(phase)
            try! result.write(to: URL.documentsDirectory.appendingPathComponent(phase), atomically: true, encoding: .utf8)
        }
        return true
    }

    func run(_ phase: String) async -> String {
        if phase == "style" { return await checkStyle() }
        let store = data.httpCookieStore
        let url = URL(string: "https://portal.ulsu.ru/")!
        func sample(_ value: String, _ extra: String = "") -> HTTPCookie {
            HTTPCookie.cookies(withResponseHeaderFields: [
                "Set-Cookie": "MoodleSession=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax" + extra
            ], for: url)[0]
        }
        let prior = await store.allCookies()
        if phase == "empty" { return prior.isEmpty ? "ok" : "logout failed" }
        if phase == "login" {
            guard prior.isEmpty, PortalSession.persistent(sample("explicit", "; Max-Age=60")) == nil,
                  PortalSession.persistent(sample("", "; Max-Age=0")) == nil else { return "expiry policy" }
            guard PortalSession.persistent(sample("first")) != nil else { return "source conversion" }
            await store.setCookie(sample("first"))
            guard let stored = await store.allCookies().first else { return "fixture missing" }
            guard stored.domain == "portal.ulsu.ru", stored.path == "/", stored.isSecure else { return "scope" }
            guard stored.isSessionOnly, stored.expiresDate == nil else { return "source expiry" }
            guard PortalSession.persistent(stored) != nil else { return "WebKit conversion" }
            await PortalSession.persistCurrent(in: store)
        } else {
            guard prior.count == 1, let cookie = prior.first else { return "missing after restart" }
            guard cookie.value == (phase == "rotate" ? "first" : "second") else { return "stale session" }
            guard cookie.isSecure, cookie.isHTTPOnly, cookie.path == "/", cookie.domain == url.host,
                  cookie.sameSitePolicy == sample("reference").sameSitePolicy else { return "cookie flags" }
            guard !cookie.isSessionOnly, let expiry = cookie.expiresDate,
                  abs(expiry.timeIntervalSinceNow - 2592000) < 300 else { return "cookie lifetime" }
            if phase == "logout" {
                await data.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
                return "ok"
            }
            guard let rotated = PortalSession.persistent(sample("second")) else { return "rotation" }
            await store.setCookie(rotated)
        }
        guard let saved = await store.allCookies().first, !saved.isSessionOnly else { return "not persistent" }
        return "ok"
    }

    func checkStyle() async -> String {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        PortalLoginStyle.install(on: config)
        let web = WKWebView(frame: UIScreen.main.bounds, configuration: config)
        window?.rootViewController?.view.addSubview(web)
        for (index, path) in ["/login/index.php", "/local/loginwait/index.php", "/my/", "/course/login.php", "/login/index.php"].enumerated() {
            let origin = index == 4 ? "https://example.invalid" : "https://portal.ulsu.ru"
            let url = URL(string: origin + path)!
            let example = index == 1
                ? #"<div id="loginwait-root"><p>MAX</p><input type="tel" placeholder="Code"><p><button class="loginwait-confirm-btn">Confirm</button></p></div>"#
                : #"<input type="text" placeholder="Username"><p><input type="password" placeholder="Password"></p><button type="submit">Sign in</button>"#
            let page = """
            <html><head><title>case\(index)</title><meta name="viewport" content="width=device-width, initial-scale=1">
            <style>* { box-sizing:border-box } input,button { width:100% }</style></head>
            <body class="lang-en"><div class="s-login-box"><div class="login-box"><div class="login-box-block">
            <form id="login" method="post" action="/login/index.php">\(example)</form>
            </div></div></div></body></html>
            """
            web.loadHTMLString(page, baseURL: url)
            for _ in 0..<150 {
                if web.title == "case\(index)" && !web.isLoading { break }
                try? await Task.sleep(nanoseconds: 50_000_000)
            }
            guard web.title == "case\(index)" else { return "fixture navigation" }
            let check = """
            (() => {
              const form = document.getElementById('login');
              if (form.method !== 'post' || form.getAttribute('action') !== '/login/index.php') return false;
              const styled = !!document.getElementById('ulp-login');
              if (\(index) >= 2) return !styled;
              return styled && getComputedStyle(form).borderRadius === '18px' &&
                ['rgb(13, 69, 202)', 'rgb(91, 127, 240)'].includes(
                  getComputedStyle(document.querySelector('button')).backgroundColor);
            })()
            """
            guard (try? await web.evaluateJavaScript(check)) as? Bool == true else { return "style case \(index)" }
            if index < 2 {
                guard let image = try? await web.takeSnapshot(configuration: nil),
                      let png = image.pngData() else { return "snapshot" }
                try! png.write(to: URL.documentsDirectory.appendingPathComponent("fixture-\(index).png"))
            }
        }
        return "ok"
    }
}
