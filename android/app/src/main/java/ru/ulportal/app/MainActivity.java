package ru.ulportal.app;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    // Apply the mirrored preference before AppCompat creates the themed context.
    // Otherwise a cold launch paints system colours, then recreates the activity.
    @Override
    protected void attachBaseContext(Context base) {
        String prefs = base.getSharedPreferences("webprefs", MODE_PRIVATE).getString("localStorage", "{}");
        try {
            AppCompatDelegate.setDefaultNightMode(nightMode(new JSONObject(prefs).optString("theme")));
        } catch (JSONException ignored) {
            AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM);
        }
        super.attachBaseContext(base);
    }

    static int nightMode(String mode) {
        return "dark".equals(mode) ? AppCompatDelegate.MODE_NIGHT_YES
            : "light".equals(mode) ? AppCompatDelegate.MODE_NIGHT_NO : AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM;
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The launch theme's splash (logo on the page colour) fades out into the app instead of cutting.
        SplashScreen.installSplashScreen(this).setOnExitAnimationListener((splash) ->
            splash.getView().animate().alpha(0f).setDuration(260).withEndAction(splash::remove));
        registerPlugin(UlPortalPlugin.class);
        registerPlugin(GigaChatPractice.class);
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
        PackageInfo webView = WebView.getCurrentWebViewPackage();
        if (bridge != null && webView != null && webView.versionName != null) {
            try {
                if (Integer.parseInt(webView.versionName.split("\\.", 2)[0]) < 140) enableLegacyInsets();
            } catch (NumberFormatException ignored) {
                // Leave unknown WebView providers to Capacitor.
            }
        }
    }

    // Capacitor 8.5.3 SystemBars pads the whole decor and exports zero CSS insets on
    // WebView <140. Keep its IME resize, but export the actual bar/cutout geometry
    // instead so even the glass gradient reaches both edges. SystemBars requests a
    // fresh dispatch at page commit (including reloads). Leave newer WebViews alone.
    private void enableLegacyInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (view, insets) -> {
            int types = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
            Insets bars = insets.getInsets(types);
            int ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            view.setPadding(0, 0, 0, ime);
            float scale = getResources().getDisplayMetrics().density;
            bridge.getWebView().evaluateJavascript(String.format(Locale.US,
                "['top','right','bottom','left'].forEach((side,i)=>document.documentElement.style" +
                ".setProperty('--safe-area-inset-'+side,[%f,%f,%f,%f][i]+'px'))",
                bars.top / scale, bars.right / scale, ime > 0 ? 0f : bars.bottom / scale, bars.left / scale), null);
            // The separate sign-in/portal overlay also needs the bars, never the IME twice.
            if (ime == 0) return insets;
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(types, Insets.of(bars.left, bars.top, bars.right, 0)).build();
        });
    }
}
