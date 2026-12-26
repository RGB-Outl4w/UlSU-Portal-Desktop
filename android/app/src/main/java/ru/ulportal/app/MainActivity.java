package ru.ulportal.app;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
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
            splash.getView().animate().alpha(0f).setDuration(260).withEndAction(() -> {
                splash.remove();
                restoreSystemBars();
            }));
        registerPlugin(UlPortalPlugin.class);
        registerPlugin(GigaChatPractice.class);
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
        if (bridge != null) {
            bridge.getWebView().addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> {
                if (r - l != oldR - oldL || b - t != oldB - oldT) restoreSystemBars();
            });
        }
        PackageInfo webView = WebView.getCurrentWebViewPackage();
        if (bridge != null && webView != null && webView.versionName != null) {
            try {
                if (Integer.parseInt(webView.versionName.split("\\.", 2)[0]) < 140) enableLegacyInsets();
            } catch (NumberFormatException ignored) {
                // Leave unknown WebView providers to Capacitor.
            }
        }
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        if (bridge != null) {
            restoreSystemBars();
            bridge.triggerWindowJSEvent("ulportaltheme", "{\"dark\":" + isDark() + "}");
        }
    }

    // SplashScreen can restore decor fitting on exit. Reassert the window policy
    // after that transition and when focus returns from a system UI or chooser.
    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) restoreSystemBars();
    }

    boolean isDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private GradientDrawable buttonProtection;

    // Some SystemUI builds tint three-button controls from the device theme even
    // when an app requests the opposite appearance. Blend into that theme only
    // within the tappable navigation inset. Gesture navigation needs no overlay.
    private void protectButtons(View decor, WindowInsetsControllerCompat controller) {
        if (buttonProtection != null) {
            decor.getOverlay().remove(buttonProtection);
            buttonProtection = null;
        }
        WindowInsetsCompat root = ViewCompat.getRootWindowInsets(decor);
        if (root == null || root.isVisible(WindowInsetsCompat.Type.ime())) return;
        Insets nav = root.getInsets(WindowInsetsCompat.Type.navigationBars());
        Insets taps = root.getInsets(WindowInsetsCompat.Type.tappableElement());
        int bottom = Math.min(nav.bottom, taps.bottom);
        int right = Math.min(nav.right, taps.right);
        int left = Math.min(nav.left, taps.left);
        if (bottom + right + left == 0) return;
        boolean systemDark = (Resources.getSystem().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        if (systemDark == isDark()) return;
        controller.setAppearanceLightNavigationBars(!systemDark);
        int color = systemDark ? 0xCB192033 : 0xCBD9E3F8;
        int w = decor.getWidth(), h = decor.getHeight();
        GradientDrawable.Orientation direction = bottom > 0 ? GradientDrawable.Orientation.TOP_BOTTOM
                : left > 0 ? GradientDrawable.Orientation.RIGHT_LEFT : GradientDrawable.Orientation.LEFT_RIGHT;
        buttonProtection = new GradientDrawable(direction, new int[] { color & 0xFFFFFF, color, color });
        buttonProtection.setBounds(right > 0 ? w - right : 0, bottom > 0 ? h - bottom : 0, left > 0 ? left : w, h);
        decor.getOverlay().add(buttonProtection);
    }

    private void restoreSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        boolean light = !isDark();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(light);
        controller.setAppearanceLightNavigationBars(light);
        View decor = getWindow().getDecorView();
        decor.post(() -> protectButtons(decor, controller));
        ViewCompat.requestApplyInsets(decor);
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
