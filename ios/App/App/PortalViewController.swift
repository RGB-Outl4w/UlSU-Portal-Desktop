import UIKit
import WebKit
import Capacitor

final class PortalViewController: CAPBridgeViewController {
    private let portal = UlPortalPlugin()

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(portal)
        guard let webView else { return }
        // Only the keyboard shortens the viewport. CSS applies the actual system insets.
        let root = UIView()
        view = root
        root.addSubview(webView)
        root.keyboardLayoutGuide.usesBottomSafeArea = false
        webView.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: root.topAnchor),
            webView.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: root.keyboardLayoutGuide.topAnchor)
        ])
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        root.backgroundColor = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 22/255, green: 24/255, blue: 29/255, alpha: 1)
                : UIColor(red: 244/255, green: 246/255, blue: 250/255, alpha: 1)
        }
        applyTheme(UserDefaults.standard.string(forKey: "portalTheme") ?? "system")
        let back = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(goBack(_:)))
        back.edges = .left
        root.addGestureRecognizer(back)
    }

    func applyTheme(_ mode: String) {
        overrideUserInterfaceStyle = mode == "dark" ? .dark : mode == "light" ? .light : .unspecified
        setStatusBarStyle(.default)
    }

    @objc private func goBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
        if gesture.state == .ended && gesture.translation(in: view).x > view.bounds.width * 0.18 {
            portal.notifyListeners("back", data: [:])
        }
    }
}

// Completely separate from Capacitor: no script handlers, no bridge, no form interception.
final class PortalBrowser: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let browser: WKWebView
    private let startURL: URL
    private var login: CAPPluginCall?
    private var closing = false
    private var saveSession: Task<Void, Never>?
    private var attachment: WKDownload?
    private var attachmentURL: URL?

    init(url: URL, store: WKWebsiteDataStore, login: CAPPluginCall?) {
        self.startURL = url
        self.login = login
        let config = WKWebViewConfiguration()
        config.websiteDataStore = store
        PortalLoginStyle.install(on: config)
        browser = WKWebView(frame: .zero, configuration: config)
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        title = "portal.ulsu.ru"
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .close, target: self, action: #selector(close))
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(barButtonSystemItem: .refresh, target: self, action: #selector(refresh)),
            UIBarButtonItem(image: UIImage(systemName: "chevron.backward"), style: .plain, target: self, action: #selector(back))
        ]
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.allowsBackForwardNavigationGestures = true
        browser.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(browser)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            browser.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            browser.topAnchor.constraint(equalTo: safe.topAnchor),
            browser.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
        ])
        Task { @MainActor [weak self] in
            guard let self else { return }
            await PortalSession.restoreOnce(in: browser.configuration.websiteDataStore.httpCookieStore)
            guard !closing else { return }
            if login != nil { PortalSession.forget() }
            browser.load(URLRequest(url: startURL))
        }
    }

    @objc private func refresh() { browser.reload() }
    @objc private func back() { if browser.canGoBack { browser.goBack() } }
    @objc func close() { finish(false) }

    private func finish(_ success: Bool) {
        guard !closing else { return }
        closing = true
        saveSession?.cancel()
        browser.stopLoading()
        attachment?.cancel { _ in }
        clearAttachment()
        let call = login
        login = nil
        dismiss(animated: true) {
            if success { call?.resolve() } else { call?.reject("Вход отменён") }
        }
    }

    func webView(_ view: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let http = response.response as? HTTPURLResponse
        let disposition = http?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased() ?? ""
        guard response.isForMainFrame, !response.canShowMIMEType || disposition.hasPrefix("attachment") else {
            return decisionHandler(.allow)
        }
        guard login == nil, attachment == nil, let url = response.response.url,
              PortalRequest.isPortal(url) else { return decisionHandler(.cancel) }
        decisionHandler(.download)
    }

    func webView(_ view: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        attachment = download
        download.delegate = self
    }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        guard !closing, let url = view.url, PortalRequest.isPortal(url) else { return }
        if url.path.lowercased() == "/login/index.php" { PortalSession.forget() }
        guard !["login", "auth", "mfa"].contains(where: { url.path.lowercased().contains($0) }) else { return }
        view.evaluateJavaScript("!document.body.classList.contains('notloggedin') && (Number(document.body.dataset.userid || window.M?.cfg?.userid) > 0 || !!document.querySelector('a[href*=\"/login/logout.php\"]'))") {
            [weak self] value, _ in
            guard let self, !self.closing, value as? Bool == true, view.url == url else { return }
            self.saveSession?.cancel()
            self.saveSession = Task { @MainActor [weak self] in
                await PortalSession.persistCurrent(in: view.configuration.websiteDataStore.httpCookieStore)
                guard !Task.isCancelled, let self, self.login != nil, view.url == url else { return }
                self.finish(true)
            }
        }
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        guard PortalRequest.isPortal(url) else {
            if action.navigationType == .linkActivated, url.scheme == "https", action.request.httpMethod == "GET" {
                UIApplication.shared.open(url)
            }
            return decisionHandler(.cancel)
        }
        if action.targetFrame == nil {
            view.load(action.request)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    // Moodle uses confirm() before potentially destructive actions. Cancel is always the default.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard presentedViewController == nil else { return completionHandler(false) }
        let alert = UIAlertController(title: frame.securityOrigin.host, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard presentedViewController == nil else { return completionHandler() }
        let alert = UIAlertController(title: frame.securityOrigin.host, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }
}

// A portal page may return an attachment even for a POST. Use the existing response
// instead of repeating the request. The temporary copy lives only through the share sheet.
extension PortalBrowser: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard download === attachment, !closing, let url = response.url, PortalRequest.isPortal(url),
              !suggestedFilename.isEmpty, !suggestedFilename.hasPrefix("."),
              !suggestedFilename.contains("/"), !suggestedFilename.contains("\\"),
              !suggestedFilename.contains("\0") else { return completionHandler(nil) }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false,
                attributes: [.protectionKey: FileProtectionType.complete])
            attachmentURL = folder.appendingPathComponent(suggestedFilename)
            completionHandler(attachmentURL)
        } catch {
            clearAttachment()
            completionHandler(nil)
        }
    }

    func download(_ download: WKDownload, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, decisionHandler: @escaping (WKDownload.RedirectPolicy) -> Void) {
        guard let url = request.url, PortalRequest.isPortal(url) else { return decisionHandler(.cancel) }
        decisionHandler(.allow)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard download === attachment, let url = attachmentURL, !closing,
              presentedViewController == nil else { return clearAttachment() }
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        share.completionWithItemsHandler = { [weak self] _, _, _, _ in self?.clearAttachment() }
        present(share, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if download === attachment { clearAttachment() }
    }

    private func clearAttachment() {
        if let file = attachmentURL { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        attachmentURL = nil
        attachment = nil
    }
}
