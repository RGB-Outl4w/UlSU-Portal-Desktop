import Foundation
import Security
import WebKit

// The named WebKit store may still be empty after a cold launch. Only the
// confirmed portal session is recoverable, once per launch, never on a 401.
@MainActor enum PortalSession {
    private struct Saved: Codable {
        let marker: String
        let value: String
        let httpOnly: Bool
        let sameSite: String?
        let expires: Date
    }

    private static let markerKey = "portal.session.marker"
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "ru.ulportal.app.portal-session",
        kSecAttrAccount as String: "MoodleSession"
    ]
    private static var restoration: Task<Void, Never>?

    private static func valid(_ value: String) -> Bool {
        !value.isEmpty && value.utf8.allSatisfy { (33...126).contains($0) && ![34, 44, 59, 92].contains($0) }
    }

    private static func matches(_ cookie: HTTPCookie) -> Bool {
        cookie.name == "MoodleSession" && cookie.domain == "portal.ulsu.ru" && cookie.path == "/"
    }

    static func forget() {
        // Keychain entries can survive uninstall. The random marker must still
        // exist in this installation, even if deleting a locked item fails.
        UserDefaults.standard.removeObject(forKey: markerKey)
        SecItemDelete(query as CFDictionary)
    }

    private static func readSaved() -> Saved? {
        var read = query
        read[kSecReturnData as String] = true
        var item: CFTypeRef?
        guard SecItemCopyMatching(read as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return try? JSONDecoder().decode(Saved.self, from: data)
    }

    private static func save(_ cookie: HTTPCookie) {
        guard matches(cookie), cookie.isSecure, valid(cookie.value),
              cookie.isSessionOnly, cookie.expiresDate == nil else { return forget() }
        // Browsing another page must not extend the same session's lifetime.
        if let marker = UserDefaults.standard.string(forKey: markerKey),
           let old = readSaved(), old.marker == marker, old.value == cookie.value,
           old.httpOnly == cookie.isHTTPOnly, old.sameSite == cookie.sameSitePolicy?.rawValue { return }
        let marker = UUID().uuidString
        let record = Saved(marker: marker, value: cookie.value, httpOnly: cookie.isHTTPOnly,
                           sameSite: cookie.sameSitePolicy?.rawValue,
                           expires: Date().addingTimeInterval(30 * 24 * 60 * 60))
        guard let data = try? JSONEncoder().encode(record) else { return forget() }
        let attrs: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        var status = SecItemUpdate(query as CFDictionary, attrs as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(attrs) { _, value in value } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { return forget() }
        UserDefaults.standard.set(marker, forKey: markerKey)
    }

    // Only after the browser confirms a signed-in page. Do not retain guest
    // cookies issued before login, a password, or a MAX challenge.
    static func persistCurrent(in store: WKHTTPCookieStore) async {
        let cookies = await store.allCookies()
        guard !Task.isCancelled else { return }
        guard let cookie = cookies.first(where: { matches($0) }) else { return forget() }
        save(cookie)
    }

    static func received(_ cookie: HTTPCookie) {
        guard matches(cookie), UserDefaults.standard.string(forKey: markerKey) != nil else { return }
        save(cookie) // rotate or forget on deletion / explicit server lifetime
    }

    static func restoreOnce(in store: WKHTTPCookieStore) async {
        if let pending = restoration { return await pending.value }
        let pending = Task { @MainActor in
            guard let marker = UserDefaults.standard.string(forKey: markerKey) else { return forget() }
            guard let saved = readSaved(), saved.marker == marker,
                  saved.expires > Date(), valid(saved.value) else { return forget() }
            let cookies = await store.allCookies()
            guard marker == UserDefaults.standard.string(forKey: markerKey) else { return }
            if let current = cookies.first(where: { matches($0) }) {
                if current.value != saved.value || !current.isSessionOnly { forget() }
                return
            }
            // No Domain attribute: never widen a host-only session to subdomains.
            var header = "MoodleSession=\(saved.value); Path=/; Secure"
            if saved.httpOnly { header += "; HttpOnly" }
            if let policy = saved.sameSite {
                guard ["lax", "strict", "none"].contains(policy.lowercased()) else { return forget() }
                header += "; SameSite=\(policy)"
            }
            let url = URL(string: "https://portal.ulsu.ru/")!
            guard let cookie = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": header], for: url).first,
                  cookie.isSecure, cookie.isHTTPOnly == saved.httpOnly,
                  cookie.sameSitePolicy?.rawValue == saved.sameSite else { return forget() }
            await store.setCookie(cookie)
        }
        restoration = pending
        await pending.value
    }
}
