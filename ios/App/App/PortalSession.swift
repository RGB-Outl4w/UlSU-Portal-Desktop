import Foundation
import WebKit

enum PortalSession {
    // Match the desktop and Android retention limit. A persistent website data
    // store alone does not turn a session-only cookie into a persistent one.
    static func persistent(_ cookie: HTTPCookie) -> HTTPCookie? {
        guard cookie.name == "MoodleSession", cookie.domain == "portal.ulsu.ru",
              cookie.path == "/", cookie.isSecure, cookie.isSessionOnly,
              cookie.expiresDate == nil, !cookie.value.isEmpty,
              cookie.value.utf8.allSatisfy({ (33...126).contains($0) && ![34, 44, 59, 92].contains($0) })
              else { return nil }

        // Parse a fresh, host-only Set-Cookie with an explicit lifetime. Reusing
        // WebKit's session properties can retain its discard-on-exit semantics.
        let origin = URL(string: "https://portal.ulsu.ru/")!
        var header = "MoodleSession=\(cookie.value); Path=/; Secure; Max-Age=2592000"
        if cookie.isHTTPOnly { header += "; HttpOnly" }
        if let policy = cookie.sameSitePolicy {
            guard ["lax", "strict", "none"].contains(policy.rawValue.lowercased()) else { return nil }
            header += "; SameSite=\(policy.rawValue)"
        }
        guard let saved = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": header], for: origin).first,
              saved.value == cookie.value, !saved.isSessionOnly, saved.expiresDate != nil,
              saved.domain == cookie.domain, saved.path == cookie.path, saved.isSecure,
              saved.isHTTPOnly == cookie.isHTTPOnly, saved.sameSitePolicy == cookie.sameSitePolicy else { return nil }
        return saved
    }

    // A portal window can rotate the session independently of native requests.
    @MainActor static func persistCurrent(in store: WKHTTPCookieStore) async {
        for cookie in await store.allCookies() {
            guard !Task.isCancelled else { return }
            if let saved = persistent(cookie) { await store.setCookie(saved) }
        }
    }
}
