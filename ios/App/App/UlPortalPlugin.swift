import UIKit
import Capacitor
import WebKit

@objc(UlPortalPlugin)
public final class UlPortalPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "UlPortalPlugin"
    public let jsName = "UlPortal"
    public let pluginMethods: [CAPPluginMethod] = [
        "login", "open", "request", "studyRead", "studyCancel", "studyCopy",
        "clearCookies", "save", "info", "theme", "gigaChat"
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    // Only the portal overlay uses this persistent data store. The app WebView retains
    // its own localStorage and IndexedDB through logout, updates and force-quits.
    @MainActor private lazy var store = WKWebsiteDataStore(forIdentifier: UUID(uuidString: "B5F45220-7AEB-4478-A480-A75BF60F2874")!)
    @MainActor private var requests = [UUID: Task<Void, Never>]()
    @MainActor private var study: (id: String, key: UUID)?
    @MainActor private weak var browser: PortalBrowser?
    @MainActor private lazy var assistant = GigaChat()

    @objc func info(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["version": Bundle.main.infoDictionary?["UlPortalReleaseVersion"] as? String ?? "",
                          "ios": UIDevice.current.systemVersion])
        }
    }

    @objc func theme(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let mode = call.getString("mode") ?? "system"
            UserDefaults.standard.set(mode, forKey: "portalTheme")
            (self.bridge?.viewController as? PortalViewController)?.applyTheme(mode)
            call.resolve()
        }
    }

    @objc func login(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.present(URL(string: PortalRequest.base + "/login/index.php")!, call: call, login: true)
        }
    }

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: call.getString("url") ?? ""), url.scheme == "https",
                  url.user == nil, url.password == nil, url.host != nil else { return call.reject("Invalid URL") }
            if PortalRequest.isPortal(url) {
                self.present(url, call: call, login: false)
            } else {
                UIApplication.shared.open(url) { ok in
                    if ok { call.resolve() } else { call.reject("Cannot open URL") }
                }
            }
        }
    }

    @MainActor private func present(_ url: URL, call: CAPPluginCall, login: Bool) {
        guard let host = bridge?.viewController, host.presentedViewController == nil else { return call.reject("Portal already open") }
        let page = PortalBrowser(url: url, store: store, login: login ? call : nil)
        let nav = UINavigationController(rootViewController: page)
        nav.modalPresentationStyle = .fullScreen
        nav.overrideUserInterfaceStyle = host.overrideUserInterfaceStyle
        browser = page
        host.present(nav, animated: true)
        if !login { call.resolve() }
    }

    @objc func request(_ call: CAPPluginCall) { start(call, material: false) }
    @objc func studyRead(_ call: CAPPluginCall) { start(call, material: true) }

    private func start(_ call: CAPPluginCall, material: Bool) {
        DispatchQueue.main.async {
            let key = UUID()
            if material {
                guard self.study == nil, let id = call.getString("id"), !id.isEmpty else { return call.reject("STUDY_INVALID") }
                self.study = (id, key)
            }
            self.requests[key] = Task { @MainActor in
                defer {
                    self.requests.removeValue(forKey: key)
                    if self.study?.key == key { self.study = nil }
                }
                do {
                    let result = try await PortalRequest.run(call, store: self.store, study: material)
                    try Task.checkCancellation()
                    call.resolve(result)
                } catch {
                    if Task.isCancelled { call.reject(material ? "STUDY_CANCELLED" : "SESSION_CHANGED") }
                    else if let failure = error as? PortalRequest.Failure { call.reject(failure.message) }
                    else { call.reject(material ? "STUDY_OFFLINE" : "Network unavailable") }
                }
            }
        }
    }

    @objc func studyCancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let current = self.study, current.id == call.getString("id") {
                self.requests[current.key]?.cancel()
                self.study = nil
            }
            call.resolve()
        }
    }

    @objc func studyCopy(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let text = call.getString("text") else { return call.reject("STUDY_INVALID") }
            UIPasteboard.general.setItems([["public.utf8-plain-text": text]], options: [.localOnly: true])
            call.resolve()
        }
    }

    @objc func clearCookies(_ call: CAPPluginCall) {
        Task { @MainActor in
            self.browser?.close()
            PortalSession.forget()
            let pending = Array(self.requests.values)
            pending.forEach { $0.cancel() }
            for task in pending { await task.value }
            await PortalSession.restoreOnce(in: self.store.httpCookieStore)
            await self.store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
            call.resolve()
        }
    }

    // Documents contains explicitly exported files only. Reject traversal and symbolic
    // links because the user can also edit the directory in the Files app.
    private static func component(_ name: String) -> Bool {
        !name.isEmpty && !name.hasPrefix(".") && !name.contains("/") && !name.contains("\\") && !name.contains("\0")
    }

    private static let exports = DispatchQueue(label: "ru.ulportal.app.exports")
    @objc func save(_ call: CAPPluginCall) {
        Self.exports.async {
            guard let name = call.getString("name"), Self.component(name),
                  let encoded = call.getString("data"), let data = Data(base64Encoded: encoded) else { return call.reject("Invalid file") }
            do {
                let manager = FileManager.default
                var directory = try manager.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                for part in (call.getString("dir") ?? "").components(separatedBy: "/") where !part.isEmpty {
                    guard Self.component(part) else { return call.reject("Invalid folder") }
                    directory.appendPathComponent(part, isDirectory: true)
                    if !manager.fileExists(atPath: directory.path) {
                        try manager.createDirectory(at: directory, withIntermediateDirectories: false)
                    }
                    guard try directory.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink != true else { return call.reject("Invalid folder") }
                }
                let base = directory.appendingPathComponent(name)
                var url = base, index = 1
                while manager.fileExists(atPath: url.path) {
                    let stem = base.deletingPathExtension().lastPathComponent
                    let ext = base.pathExtension.isEmpty ? "" : "." + base.pathExtension
                    url = directory.appendingPathComponent("\(stem) (\(index))\(ext)")
                    index += 1
                }
                try data.write(to: url, options: [.withoutOverwriting, .completeFileProtection])
                let exported = url
                DispatchQueue.main.async {
                    if call.getBool("open") == true, let host = self.bridge?.viewController, host.presentedViewController == nil {
                        let share = UIActivityViewController(activityItems: [exported], applicationActivities: nil)
                        share.popoverPresentationController?.sourceView = host.view
                        share.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
                        host.present(share, animated: true)
                    }
                    call.resolve(["name": exported.lastPathComponent])
                }
            } catch { call.reject("Cannot save file") }
        }
    }

    @objc func gigaChat(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.assistant.run(call) }
    }
}
