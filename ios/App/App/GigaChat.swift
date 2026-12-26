import Foundation
import Security
import Capacitor

// Same trust anchor as the Android client, scoped to these two endpoints. Require
// the complete SSL policy (including hostname and dates) before using credentials.
private final class SberTransport: NoRedirect, @unchecked Sendable {
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        let space = challenge.protectionSpace
        guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              ["ngw.devices.sberbank.ru", "api.giga.chat"].contains(space.host),
              let trust = space.serverTrust,
              let file = Bundle.main.url(forResource: "gigachat-root", withExtension: "crt", subdirectory: "public"),
              let pem = try? String(contentsOf: file, encoding: .utf8),
              let bytes = Data(base64Encoded: pem.split(separator: "\n").filter { !$0.hasPrefix("-----") }.joined(),
                               options: .ignoreUnknownCharacters),
              let root = SecCertificateCreateWithData(nil, bytes as CFData),
              SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, space.host as CFString)) == errSecSuccess,
              SecTrustSetAnchorCertificates(trust, [root] as CFArray) == errSecSuccess,
              SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess,
              SecTrustEvaluateWithError(trust, nil) else {
            return completionHandler(.cancelAuthenticationChallenge, nil)
        }
        completionHandler(.useCredential, URLCredential(trust: trust))
    }
}

@MainActor final class GigaChat {
    private typealias Object = [String: Any]
    private typealias Failure = PortalRequest.Failure
    private var work: Task<Void, Never>?
    private let query: Object = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "ru.ulportal.app.gigachat",
        kSecAttrAccount as String: "personal"
    ]

    private func key() throws -> String? {
        var item: CFTypeRef?
        var read = query
        read[kSecReturnData as String] = true
        let result = SecItemCopyMatching(read as CFDictionary, &item)
        if result == errSecItemNotFound { return nil }
        guard result == errSecSuccess, let data = item as? Data,
              let value = String(data: data, encoding: .utf8) else { throw Failure("storage") }
        return value
    }

    private func save(_ value: String) throws {
        let attributes: Object = [kSecValueData as String: Data(value.utf8),
                                  kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let result = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if result == errSecItemNotFound {
            let item = query.merging(attributes) { _, value in value }
            guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw Failure("storage") }
        } else if result != errSecSuccess { throw Failure("storage") }
    }

    func run(_ call: CAPPluginCall) {
        let action = call.getString("action") ?? ""
        if action == "cancel" { work?.cancel(); return call.resolve() }
        guard work == nil else { return call.resolve(["error": "busy"]) }
        work = Task {
            defer { work = nil }
            do {
                let result = try await perform(action, call)
                try Task.checkCancellation()
                call.resolve(result)
            } catch {
                let code = (error as? Failure)?.message ?? "network"
                call.resolve(["error": Task.isCancelled ? "cancelled" : code])
            }
        }
    }

    private func perform(_ action: String, _ call: CAPPluginCall) async throws -> Object {
        switch action {
        case "status": return ["connected": try key() != nil]
        case "disconnect":
            let result = SecItemDelete(query as CFDictionary)
            guard result == errSecSuccess || result == errSecItemNotFound else { throw Failure("storage") }
            return ["connected": false]
        case "connect":
            let value = (call.getString("key") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard value.range(of: #"^[A-Za-z0-9+/]{8,510}={0,2}$"#, options: .regularExpression) != nil,
                  let decoded = Data(base64Encoded: value), decoded.contains(58) else { throw Failure("invalid-key") }
            let token = try await authorize(value)
            let models = try await request("models", authorization: token)
            guard models["data"] is [Any] else { throw Failure("response") }
            try Task.checkCancellation()
            try save(value)
            return ["connected": true]
        case "quiz", "review", "study": break
        default: throw Failure("unsupported")
        }

        guard let file = Bundle.main.url(forResource: "practice-quiz", withExtension: "json", subdirectory: "public"),
              let config = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? Object,
              let localized = config[call.getString("lang") == "en" ? "en" : "ru"] as? Object,
              var pages = localized["pages"] as? [Object],
              let model = config["model"] as? String else { throw Failure("response") }
        // Build both the preview and request from the immutable, bundled fixture.
        // Never accept a question, options or answers supplied by portal content.
        for index in pages.indices {
            guard let question = pages[index]["question"] as? String, let options = pages[index]["options"] as? [String],
                  let answers = pages[index]["answer"] as? [Int] else { throw Failure("invalid-page") }
            let instructions = answers.count == 1 ? ["single"] : ["instruction", "multiple"]
            let numbered = options.enumerated().map { "\($0.offset). \($0.element)" }
            pages[index]["prompt"] = (instructions.compactMap { localized[$0] as? String } + [question] + numbered).joined(separator: "\n")
        }
        if action == "quiz" { return ["pages": pages] }

        var payload: Object = ["model": model, "temperature": 0.1]
        var single = false, optionCount = 0
        let prompt: String
        if action == "study" {
            guard call.getBool("confirmed") == true, let text = call.getString("prompt"),
                  !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, text.utf16.count <= 24000,
                  let pattern = config["studyBlocked"] as? String,
                  let filter = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]),
                  filter.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) == nil else { throw Failure("privacy") }
            prompt = text
            payload["max_tokens"] = config["studyOutputTokens"]
        } else {
            guard let index = call.getInt("page"), pages.indices.contains(index),
                  let preview = pages[index]["prompt"] as? String, let options = pages[index]["options"] as? [String],
                  let answers = pages[index]["answer"] as? [Int] else { throw Failure("invalid-page") }
            single = answers.count == 1
            optionCount = options.count
            prompt = preview
            payload["response_format"] = config[single ? "singleFormat" : "format"]
            payload["max_tokens"] = config["maxStructuredTokens"]
        }
        guard let value = try key() else { throw Failure("disconnected") }
        payload["messages"] = [["role": "user", "content": prompt]]
        let token = try await authorize(value)
        let reply = try await request("chat/completions", authorization: token, body: JSONSerialization.data(withJSONObject: payload))
        guard let choice = (reply["choices"] as? [Object])?.first,
              let message = choice["message"] as? Object else { throw Failure("response") }
        let content = (message["content"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        var result: Object = ["message": content, "incomplete": choice["finish_reason"] as? String == "length",
                              "filtered": choice["finish_reason"] as? String == "blacklist"]
        result["tokens"] = (reply["usage"] as? Object)?["total_tokens"] as? Int
        if action == "review", content.count <= 2000,
           let answer = (try? JSONSerialization.jsonObject(with: Data(content.utf8))) as? Object {
            var picks = answer["choices"] as? [Int]
            if single, let selected = answer["choice"] as? Int { picks = selected == -1 ? [] : [selected] }
            if let picks, picks.count <= (single ? 1 : optionCount), Set(picks).count == picks.count,
               picks.allSatisfy({ (0..<optionCount).contains($0) }) {
                result.removeValue(forKey: "message")
                result["choices"] = picks
                result["explanation"] = answer["explanation"] as? String ?? ""
            }
        }
        return result
    }

    private func authorize(_ value: String) async throws -> String {
        let reply = try await request("oauth", authorization: "Basic " + value, body: Data("scope=GIGACHAT_API_PERS".utf8))
        guard let token = reply["access_token"] as? String,
              token.range(of: "^[A-Za-z0-9_.~-]+$", options: .regularExpression) != nil else { throw Failure("response") }
        return "Bearer " + token
    }

    private func request(_ route: String, authorization: String, body: Data? = nil) async throws -> Object {
        try Task.checkCancellation()
        let auth = route == "oauth"
        let url = auth ? "https://ngw.devices.sberbank.ru:9443/api/v2/oauth" : "https://api.giga.chat/v1/" + route
        var request = URLRequest(url: URL(string: url)!)
        request.setValue(authorization, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if auth { request.setValue(UUID().uuidString, forHTTPHeaderField: "RqUID") }
        if let body {
            request.httpMethod = "POST"
            request.httpBody = body
            request.setValue(auth ? "application/x-www-form-urlencoded" : "application/json", forHTTPHeaderField: "Content-Type")
        }
        let session = NoRedirect.session(delegate: SberTransport())
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw Failure("response") }
        switch http.statusCode {
        case 200: break
        case 401, 403: throw Failure("auth")
        case 402, 429: throw Failure("quota")
        default: throw Failure(auth ? "auth" : "response")
        }
        var data = Data()
        for try await byte in bytes {
            guard data.count < 65536 else { throw Failure("response") }
            data.append(byte)
        }
        guard let reply = try JSONSerialization.jsonObject(with: data) as? Object else { throw Failure("response") }
        return reply
    }
}
