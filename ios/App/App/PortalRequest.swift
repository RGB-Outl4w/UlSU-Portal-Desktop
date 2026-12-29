import Foundation
import WebKit
import Capacitor

// Never allow URLSession to forward credentials or replay writes on a redirect.
class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    static func session(delegate: NoRedirect = NoRedirect()) -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.timeoutIntervalForResource = 90
        return URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct PortalRequest {
    struct Failure: Error {
        let message: String
        init(_ value: String) { message = value }
    }

    static let base = "https://portal.ulsu.ru"
    private static let releases = "https://api.github.com/repos/RGB-Outl4w/UlSU-Portal-Desktop/releases"
    static func isPortal(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == "portal.ulsu.ru" && url.port == nil &&
            url.user == nil && url.password == nil && url.absoluteString.hasPrefix(base + "/")
    }

    static func studyAllowed(_ url: URL) -> Bool {
        guard isPortal(url), url.fragment == nil, let parts = URLComponents(url: url, resolvingAgainstBaseURL: true) else { return false }
        let path = parts.percentEncodedPath
        guard path.range(of: #"(?i)%(2f|5c|00|2e)|/(?:\.{1,2})(?:/|$)|//"#, options: .regularExpression) == nil else { return false }
        if path.range(of: #"^/pluginfile\.php/[0-9]+/mod_(resource|folder|page|book|label)/.+"#, options: .regularExpression) != nil {
            return parts.percentEncodedQuery == nil || parts.percentEncodedQuery == "forcedownload=1"
        }
        guard path.range(of: #"^/mod/(page/view|resource/view|book/view|book/tool/print/index)\.php$"#, options: .regularExpression) != nil,
              let query = parts.percentEncodedQuery else { return false }
        let pattern = path == "/mod/book/view.php" ? #"^id=[0-9]+(&chapterid=[0-9]+)?$"# : #"^id=[0-9]+$"#
        return query.range(of: pattern, options: .regularExpression) != nil
    }

    private static func multipart(_ fields: [[String: Any]], boundary: String) throws -> Data {
        var body = Data()
        func append(_ text: String) { body.append(contentsOf: text.utf8) }
        for item in fields {
            guard let key = item["key"] as? String, key.range(of: "^[a-z_]+$", options: .regularExpression) != nil,
                  let value = item["value"] as? String else { throw Failure("Invalid upload") }
            append("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(key)\"")
            if item["type"] as? String == "base64File" {
                guard let name = item["fileName"] as? String,
                      name.range(of: #"[\\/\x00-\x1f"]"#, options: .regularExpression) == nil,
                      let file = Data(base64Encoded: value) else { throw Failure("Invalid file") }
                append("; filename=\"\(name)\"\r\nContent-Type: application/octet-stream\r\n\r\n")
                body.append(file)
            } else {
                append("\r\n\r\n\(value)")
            }
            append("\r\n")
        }
        append("--\(boundary)--\r\n")
        return body
    }

    private static func build(_ call: CAPPluginCall, url: URL) throws -> URLRequest {
        var request = URLRequest(url: url)
        if !isPortal(url) {
            guard [releases + "/latest", releases + "?per_page=20"].contains(url.absoluteString),
                  call.getString("method") == "GET" else { throw Failure("Invalid origin") }
            request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
            request.setValue("UlPortal-iOS", forHTTPHeaderField: "User-Agent")
            return request
        }
        if call.getString("method") == "POST" {
            request.httpMethod = "POST"
            let data = call.options["data"]
            let type = (call.options["headers"] as? [String: String])?["Content-Type"]
            switch type {
            case "application/json":
                guard let data, JSONSerialization.isValidJSONObject(data) else { throw Failure("Invalid JSON") }
                request.httpBody = try JSONSerialization.data(withJSONObject: data)
                request.setValue(type, forHTTPHeaderField: "Content-Type")
            case "multipart/form-data":
                guard let fields = data as? [[String: Any]] else { throw Failure("Invalid fields") }
                let boundary = UUID().uuidString
                request.httpBody = try multipart(fields, boundary: boundary)
                request.setValue("multipart/form-data; boundary=" + boundary, forHTTPHeaderField: "Content-Type")
            case "application/x-www-form-urlencoded":
                guard let fields = data as? [String: Any] else { throw Failure("Invalid fields") }
                let safe = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
                func encode(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: safe) ?? "" }
                let body = fields.map { encode($0.key) + "=" + encode(String(describing: $0.value)) }.joined(separator: "&")
                request.httpBody = Data(body.utf8)
                request.setValue(type, forHTTPHeaderField: "Content-Type")
            default: throw Failure("Invalid content type")
            }
        }
        return request
    }

    @MainActor static func run(_ call: CAPPluginCall, store: WKWebsiteDataStore, study: Bool) async throws -> PluginCallResultData {
        guard let raw = call.getString("url"), let initial = URL(string: raw) else { throw Failure("STUDY_INVALID") }
        var request = try build(call, url: initial)
        let session = NoRedirect.session()
        defer { session.invalidateAndCancel() }
        let deadline = Date().addingTimeInterval(35)
        for _ in 0...5 {
            try Task.checkCancellation()
            guard let url = request.url, !study || studyAllowed(url) else { throw Failure("STUDY_MISSING") }
            if isPortal(url) {
                await PortalSession.restoreOnce(in: store.httpCookieStore)
                // Use an ephemeral jar for the RFC domain/path/expiry selection only.
                let jar = URLSessionConfiguration.ephemeral.httpCookieStorage
                for cookie in await store.httpCookieStore.allCookies() { jar?.setCookie(cookie) }
                if let cookies = jar?.cookies(for: url), !cookies.isEmpty {
                    request.setValue(HTTPCookie.requestHeaderFields(with: cookies)["Cookie"], forHTTPHeaderField: "Cookie")
                }
            }
            if study {
                request.timeoutInterval = max(1, min(15, deadline.timeIntervalSinceNow))
                request.setValue("no-store, no-cache", forHTTPHeaderField: "Cache-Control")
            }
            try Task.checkCancellation()
            let (body, response) = try await read(session, request, study: study, deadline: deadline)
            try Task.checkCancellation()
            let status = response.statusCode
            if isPortal(url) {
                if status == 401 { PortalSession.forget() }
                let headers = response.value(forHTTPHeaderField: "Set-Cookie").map { ["Set-Cookie": $0] } ?? [:]
                for cookie in HTTPCookie.cookies(withResponseHeaderFields: headers, for: url) {
                    try Task.checkCancellation()
                    PortalSession.received(cookie)
                    await store.httpCookieStore.setCookie(cookie)
                }
                if (300...399).contains(status), let location = response.value(forHTTPHeaderField: "Location") {
                    guard let next = URL(string: location, relativeTo: url)?.absoluteURL, isPortal(next),
                          request.httpMethod == "GET" || [301, 302, 303].contains(status) else { throw Failure("STUDY_MISSING") }
                    if next.path.lowercased() == "/login/index.php" { PortalSession.forget() }
                    if study && (next.path.hasPrefix("/login/") || next.path.hasPrefix("/auth/")) { throw Failure("STUDY_EXPIRED") }
                    request = URLRequest(url: next)
                    continue
                }
            }
            if study {
                switch status {
                case 200: return ["url": url.absoluteString, "type": response.mimeType ?? "", "data": body.base64EncodedString()]
                case 401: throw Failure("STUDY_EXPIRED")
                case 403: throw Failure("STUDY_RESTRICTED")
                case 500...599: throw Failure("STUDY_OFFLINE")
                default: throw Failure("STUDY_MISSING")
                }
            }
            let data = call.getString("responseType") == "arraybuffer" ? body.base64EncodedString() : String(decoding: body, as: UTF8.self)
            // Expose only the header the renderer needs. In particular, never return Set-Cookie.
            return ["status": status, "headers": ["content-type": response.mimeType ?? ""], "data": data]
        }
        throw Failure("STUDY_MISSING")
    }

    private static func read(_ session: URLSession, _ request: URLRequest, study: Bool,
                             deadline: Date) async throws -> (Data, HTTPURLResponse) {
        if !study {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else { throw Failure("Invalid response") }
            return (data, http)
        }
        let (stream, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw Failure("STUDY_OFFLINE") }
        let type = http.mimeType ?? ""
        if http.statusCode != 200 || type.hasPrefix("video/") { return (Data(), http) }
        let limit = (type.contains("html") ? 2 : 8) * 1024 * 1024
        guard http.expectedContentLength <= limit else { throw Failure("STUDY_LIMIT") }
        var result = Data()
        for try await byte in stream {
            if result.count % 16384 == 0 {
                try Task.checkCancellation()
                if Date() > deadline { throw Failure("STUDY_OFFLINE") }
            }
            guard result.count < limit else { throw Failure("STUDY_LIMIT") }
            result.append(byte)
        }
        return (result, http)
    }
}
