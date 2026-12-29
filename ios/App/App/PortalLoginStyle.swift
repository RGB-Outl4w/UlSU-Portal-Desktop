import WebKit

enum PortalLoginStyle {
    // Use an isolated script world. Style only the portal's top-level sign-in
    // documents, without reading inputs or exposing a Capacitor bridge.
    @MainActor static func install(on configuration: WKWebViewConfiguration) {
        guard let file = Bundle.main.url(forResource: "login", withExtension: "css", subdirectory: "public"),
              let css = try? String(contentsOf: file, encoding: .utf8),
              let json = try? JSONEncoder().encode(css) else { return }
        let source = #"""
        (() => {
          if (location.origin !== 'https://portal.ulsu.ru' ||
              !/^\/(?:login|auth|mfa|local\/loginwait|admin\/tool\/mfa)(?:\/|$)/i.test(location.pathname)) return;
          const style = document.createElement('style');
          style.id = 'ulp-login';
          style.textContent = \#(String(decoding: json, as: UTF8.self));
          const insert = () => {
            if (document.head) {
              observer.disconnect();
              document.head.appendChild(style);
            }
          };
          const observer = new MutationObserver(insert);
          observer.observe(document, { childList: true, subtree: true });
          insert();
          // Move our style after sheets the parser added later.
          document.addEventListener('DOMContentLoaded', insert, { once: true });
        })();
        """#
        configuration.userContentController.addUserScript(WKUserScript(
            source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient
        ))
    }
}
