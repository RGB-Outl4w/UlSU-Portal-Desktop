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
            let phase = ProcessInfo.processInfo.arguments.last!
            let result = await run(phase)
            try! result.write(to: URL.documentsDirectory.appendingPathComponent(phase), atomically: true, encoding: .utf8)
        }
        return true
    }

    func run(_ phase: String) async -> String {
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
            await store.setCookie(sample("first"))
            await PortalSession.persistCurrent(in: store)
        } else {
            guard prior.count == 1, let cookie = prior.first,
                  cookie.value == (phase == "rotate" ? "first" : "second"),
                  cookie.isSecure, cookie.isHTTPOnly, cookie.path == "/", cookie.domain == url.host,
                  cookie.sameSitePolicy == .lax, !cookie.isSessionOnly,
                  let expiry = cookie.expiresDate, abs(expiry.timeIntervalSinceNow - 2592000) < 300
                  else { return "reopened cookie or flags" }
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
}
