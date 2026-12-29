import Foundation
import WebKit

enum PortalSession {
    // Match the desktop and Android retention limit. A persistent website data
    // store alone does not turn a session-only cookie into a persistent one.
    static func persistent(_ cookie: HTTPCookie) -> HTTPCookie? {
        guard cookie.name == "MoodleSession", cookie.domain == "portal.ulsu.ru",
              cookie.isSecure, !cookie.value.isEmpty, cookie.isSessionOnly,
              cookie.expiresDate == nil, var properties = cookie.properties,
              properties[.maximumAge] == nil else { return nil }

        properties[.expires] = Date().addingTimeInterval(30 * 24 * 60 * 60)
        properties[.discard] = "FALSE"
        guard let saved = HTTPCookie(properties: properties),
              !saved.isSessionOnly, saved.expiresDate != nil,
              saved.domain == cookie.domain, saved.path == cookie.path,
              saved.isSecure, saved.isHTTPOnly == cookie.isHTTPOnly,
              saved.sameSitePolicy == cookie.sameSitePolicy else { return nil }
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
