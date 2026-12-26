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

    init(url: URL, store: WKWebsiteDataStore, login: CAPPluginCall?) {
        self.startURL = url
        self.login = login
        let config = WKWebViewConfiguration()
        config.websiteDataStore = store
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
        browser.load(URLRequest(url: startURL))
    }

    @objc private func refresh() { browser.reload() }
    @objc private func back() { if browser.canGoBack { browser.goBack() } }
    @objc func close() { finish(false) }

    private func finish(_ success: Bool) {
        guard !closing else { return }
        closing = true
        browser.stopLoading()
        let call = login
        login = nil
        dismiss(animated: true) {
            if success { call?.resolve() } else { call?.reject("Вход отменён") }
        }
    }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        guard login != nil, let url = view.url, PortalRequest.isPortal(url),
              !["login", "auth", "mfa"].contains(where: { url.path.lowercased().contains($0) }) else { return }
        view.evaluateJavaScript("!document.body.classList.contains('notloggedin') && (Number(document.body.dataset.userid || window.M?.cfg?.userid) > 0 || !!document.querySelector('a[href*=\"/login/logout.php\"]'))") {
            [weak self] value, _ in
            if value as? Bool == true, view.url == url { self?.finish(true) }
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
