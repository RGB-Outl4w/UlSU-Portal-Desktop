package ru.ulportal.app;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;

/** Debug-only WebView for the synthetic Moodle instance reached through adb reverse. */
public class MoodleQuizLabActivity extends Activity {
    private static final String ORIGIN = "http://127.0.0.1:39170";
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setTitle("UlPortal · Moodle lab");
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        WebView.setWebContentsDebuggingEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isLocal(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (isLocal(request.getUrl())) return null;
                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        setContentView(web);
        web.loadUrl(ORIGIN + "/ulportal-quiz-lab/start.php");
    }

    private static boolean isLocal(Uri url) {
        return "http".equals(url.getScheme()) && "127.0.0.1".equals(url.getHost()) && url.getPort() == 39170;
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(() => { const root = document.querySelector('#ulportal-quiz-lab')?.shadowRoot;"
            + " if (!root || root.querySelector('#lab-panel').hidden) return false;"
            + " root.querySelector('#lab-close').click(); return true; })()", closed -> {
                if ("true".equals(closed)) return;
                if (web.canGoBack()) web.goBack();
                else finish();
            });
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
