package ru.ulportal.app;

import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.StateListAnimator;
import android.animation.ValueAnimator;
import android.content.res.ColorStateList;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.transition.AutoTransition;
import android.transition.TransitionManager;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.ColorUtils;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.HashSet;
import java.util.Locale;
import java.util.function.Consumer;
import java.util.regex.Pattern;

final class PortalQuizOverlay {
    private static final Pattern CREDENTIAL = Pattern.compile(
        "\\b(?:MoodleSession\\w*|PHPSESSID|sesskey|Authorization)\\s*[:=]\\s*\\S+",
        Pattern.CASE_INSENSITIVE);
    private final AppCompatActivity activity;
    private final FrameLayout cover;
    private final WebView web;
    private final GigaChatPractice giga;
    private final Button toggle;
    private final JSONObject copy;
    private final int accent;
    private final String reader;
    private final String errorCheck;
    private boolean checked;
    private int generation;
    private AlertDialog dialog;
    private Object request;
    private String previousPrompt;
    private JSONObject previousReply;

    PortalQuizOverlay(AppCompatActivity activity, FrameLayout cover, WebView web, GigaChatPractice giga)
            throws IOException, JSONException {
        this.activity = activity;
        this.cover = cover;
        this.web = web;
        this.giga = giga;
        String fallback = Locale.getDefault().getLanguage().equals("ru") ? "ru" : "en";
        JSONObject prefs = PortalCheck.webPrefs(activity);
        String language = prefs.optString("lang", fallback).equals("en") ? "en" : "ru";
        copy = new JSONObject(giga.asset("portal-quiz-copy.json")).getJSONObject(language);
        String color = prefs.optString("accent");
        accent = color.matches("#[0-9a-fA-F]{6}") ? Color.parseColor(color) : 0xff0d45ca;
        // A local function reads the DOM. The page has no native interface to the assistant or provider.
        String source = "(() => { const module = {exports:{}};\n" + giga.asset("portal-quiz-source.js");
        reader = source + "\nreturn module.exports.read(document, location.href); })()";
        errorCheck = source + "\nreturn module.exports.databaseError(document); })()";

        toggle = new Button(activity);
        toggle.setText("AI");
        toggle.setTypeface(null, Typeface.BOLD);
        toggle.setTextSize(15);
        toggle.setContentDescription(label("title"));
        toggle.setPadding(0, 0, 0, 0);
        styleLauncher();
        FrameLayout.LayoutParams position = new FrameLayout.LayoutParams(dp(54), dp(54), Gravity.RIGHT | Gravity.BOTTOM);
        position.setMargins(dp(12), dp(12), dp(14), dp(16));
        toggle.setVisibility(View.GONE);
        cover.addView(toggle, position);
        toggle.setOnClickListener(v -> open());
        toggle.setOnTouchListener(new View.OnTouchListener() {
            private float x, y, startX, startY;
            private boolean dragging;
            private final int slop = ViewConfiguration.get(activity).getScaledTouchSlop();

            @Override
            public boolean onTouch(View view, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        x = event.getRawX();
                        y = event.getRawY();
                        startX = view.getTranslationX();
                        startY = view.getTranslationY();
                        dragging = false;
                        view.setPressed(true);
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = event.getRawX() - x;
                        float dy = event.getRawY() - y;
                        if (!dragging && Math.hypot(dx, dy) > slop) {
                            dragging = true;
                            view.setActivated(true);
                        }
                        if (dragging) move(startX + dx, startY + dy);
                        return true;
                    case MotionEvent.ACTION_UP:
                        view.setActivated(false);
                        view.setPressed(false);
                        if (!dragging) view.performClick();
                        return true;
                    case MotionEvent.ACTION_CANCEL:
                        view.setActivated(false);
                        view.setPressed(false);
                        return true;
                    default:
                        return false;
                }
            }
        });
        toggle.addOnLayoutChangeListener((v, l, t, r, b, pl, pt, pr, pb) ->
            move(toggle.getTranslationX(), toggle.getTranslationY()));
    }

    private void styleLauncher() {
        int foreground = ColorUtils.calculateContrast(Color.WHITE, accent) >= ColorUtils.calculateContrast(Color.BLACK, accent)
            ? Color.WHITE : Color.BLACK;
        toggle.setTextColor(foreground);
        toggle.setElevation(dp(6));
        GradientDrawable background = new GradientDrawable();
        background.setShape(GradientDrawable.OVAL);
        background.setColor(accent);
        background.setStroke(dp(1), ColorUtils.setAlphaComponent(foreground, 80));
        toggle.setBackground(new RippleDrawable(ColorStateList.valueOf(ColorUtils.setAlphaComponent(foreground, 40)),
            background, null));
        StateListAnimator motion = new StateListAnimator();
        motion.addState(new int[] { android.R.attr.state_activated }, launcherMotion(1.08f, dp(7)));
        motion.addState(new int[] { android.R.attr.state_pressed }, launcherMotion(0.93f, 0));
        motion.addState(new int[0], launcherMotion(1f, 0));
        toggle.setStateListAnimator(motion);
    }

    private ObjectAnimator launcherMotion(float scale, float lift) {
        ObjectAnimator animator = ObjectAnimator.ofPropertyValuesHolder(toggle,
            PropertyValuesHolder.ofFloat(View.SCALE_X, scale),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, scale),
            PropertyValuesHolder.ofFloat(View.TRANSLATION_Z, lift));
        animator.setDuration(140);
        return animator;
    }

    private void move(float x, float y) {
        toggle.setTranslationX(Math.max(cover.getPaddingLeft() - toggle.getLeft(),
            Math.min(x, cover.getWidth() - cover.getPaddingRight() - toggle.getRight())));
        toggle.setTranslationY(Math.max(cover.getPaddingTop() - toggle.getTop(),
            Math.min(y, cover.getHeight() - cover.getPaddingBottom() - toggle.getBottom())));
    }

    void pageStarted() {
        generation++;
        checked = false;
        toggle.setActivated(false);
        toggle.setPressed(false);
        toggle.setVisibility(View.GONE);
        previousPrompt = null;
        previousReply = null;
        if (dialog != null) dialog.dismiss();
        stop();
    }

    void pageFinished(String url, Runnable close) {
        if (checked || url == null || !url.equals(web.getUrl())) return;
        checked = true;
        String overview = QuizRecovery.overview(url);
        if (overview == null) return;
        int start = generation;
        String target = overview;
        web.evaluateJavascript(errorCheck, value -> {
            if (start != generation || !url.equals(web.getUrl()) || activity.isFinishing()) return;
            if (!"true".equals(value) && !"false".equals(value)) return;
            if (!"true".equals(value)) {
                if (attempt(url)) toggle.setVisibility(View.VISIBLE);
                return;
            }
            dialog = new AlertDialog.Builder(activity)
                .setTitle(label("databaseTitle")).setMessage(label("databaseHelp"))
                .setPositiveButton(label("retry"), (d, which) -> {
                    if (start == generation && url.equals(web.getUrl())) web.loadUrl(target);
                })
                .setNeutralButton(label("browser"), (d, which) -> {
                    try { activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(target))); }
                    catch (ActivityNotFoundException ignored) {
                        android.widget.Toast.makeText(activity, target, android.widget.Toast.LENGTH_LONG).show();
                    }
                })
                .setNegativeButton(label("closeQuiz"), (d, which) -> close.run())
                .show();
        });
    }

    private static boolean attempt(String url) {
        if (url == null) return false;
        Uri page = Uri.parse(url);
        return "https".equals(page.getScheme()) && "portal.ulsu.ru".equals(page.getHost())
            && page.getUserInfo() == null && (page.getPort() == -1 || page.getPort() == 443)
            && "/mod/quiz/attempt.php".equals(page.getEncodedPath())
            && page.getQueryParameter("attempt") != null && page.getQueryParameter("attempt").matches("[0-9]+");
    }

    private void read(Consumer<JSONObject> done) {
        String url = web.getUrl();
        int start = generation;
        if (!attempt(url)) {
            done.accept(null);
            return;
        }
        web.evaluateJavascript(reader, value -> {
            JSONObject page = null;
            if (value != null && start == generation && url.equals(web.getUrl())) {
                try { page = prepare(new JSONObject(value)); }
                catch (JSONException | IllegalArgumentException ignored) { /* Unavailable question. */ }
            }
            done.accept(page);
        });
    }

    private JSONObject prepare(JSONObject snapshot) throws JSONException {
        String question = checkedText(snapshot.opt("question"), 1200);
        if (question == null) return null;
        String kind = snapshot.optString("kind");
        boolean matching = kind.equals("match");
        boolean shortAnswer = kind.equals("short");
        if (!kind.isEmpty() && !matching && !shortAnswer) return null;
        if (!matching && !shortAnswer && !(snapshot.opt("single") instanceof Boolean)) return null;
        boolean single = snapshot.optBoolean("single");
        String instruction = label(shortAnswer ? "shortPrompt" : matching ? "matchPrompt"
            : single ? "singlePrompt" : "multiplePrompt");
        StringBuilder prompt = new StringBuilder(instruction).append('\n').append(label("dataPrompt")).append('\n').append(question);
        JSONObject page = new JSONObject().put("kind", kind).put("oneBased", true).put("single", single);
        if (shortAnswer) return page.put("prompt", prompt.toString());
        JSONArray options = snapshot.optJSONArray("options");
        if (options == null || options.length() < 2 || options.length() > 12) return null;
        int length = question.length();
        if (matching) {
            JSONArray rows = snapshot.optJSONArray("rows");
            if (rows == null || rows.length() < 2 || rows.length() > 10) return null;
            for (int i = 0; i < rows.length(); i++) {
                String row = checkedText(rows.opt(i), 400);
                if (row == null || (length += row.length()) > 3600) return null;
                prompt.append('\n').append((char) ('A' + i)).append(". ").append(row);
            }
            page.put("rows", rows);
        }
        HashSet<String> seen = new HashSet<>();
        for (int i = 0; i < options.length(); i++) {
            String option = checkedText(options.opt(i), 400);
            if (option == null || !seen.add(option) || (length += option.length()) > 3600) return null;
            prompt.append('\n').append(i + 1).append(". ").append(option);
        }
        return page.put("options", options).put("prompt", prompt.toString());
    }


    private static String checkedText(Object value, int limit) {
        if (!(value instanceof String text) || text.trim().isEmpty() || text.length() > limit || CREDENTIAL.matcher(text).find()) return null;
        return text;
    }

    private void open() {
        if (dialog != null || !attempt(web.getUrl())) return;
        LinearLayout body = new LinearLayout(activity);
        body.setPadding(dp(24), dp(12), dp(24), dp(8));
        body.setOrientation(LinearLayout.VERTICAL);
        line(body, label("provider"), Typeface.BOLD).setTextSize(12);
        ScrollView scroll = new ScrollView(activity);
        scroll.addView(body);
        TextView status = line(body, label("checking"), Typeface.NORMAL);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        GradientDrawable scrollThumb = new GradientDrawable();
        scrollThumb.setColor(ColorUtils.setAlphaComponent(status.getCurrentTextColor(), 140));
        scrollThumb.setCornerRadius(dp(2));
        scrollThumb.setSize(dp(4), dp(8));
        scroll.setVerticalScrollBarEnabled(true);
        scroll.setVerticalScrollbarThumbDrawable(scrollThumb);
        scroll.setVerticalScrollbarTrackDrawable(null);
        ProgressBar progress = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(true);
        progress.setIndeterminateTintList(ColorStateList.valueOf(accent));
        progress.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        progress.setVisibility(View.GONE);
        body.addView(progress);
        AlertDialog panel = new AlertDialog.Builder(activity)
            .setTitle(label("title"))
            .setView(scroll)
            .setPositiveButton(label("ask"), null)
            .setNeutralButton(label("stop"), null)
            .setNegativeButton(label("close"), null)
            .create();
        dialog = panel;
        panel.setOnDismissListener(ignored -> {
            if (dialog == panel) {
                dialog = null;
                stop();
            }
        });
        panel.show();
        Button ask = panel.getButton(AlertDialog.BUTTON_POSITIVE);
        Button cancel = panel.getButton(AlertDialog.BUTTON_NEUTRAL);
        ask.setEnabled(false);
        ask.setVisibility(View.GONE);
        cancel.setVisibility(View.GONE);
        cancel.setOnClickListener(v -> {
            stop();
            status.setText(label("stopped"));
            progress.setVisibility(View.GONE);
            cancel.setVisibility(View.GONE);
            ask.setEnabled(true);
        });
        read(page -> {
            if (dialog != panel) return;
            if (page == null) {
                status.setText(label("unsupported"));
                return;
            }
            String prompt = page.optString("prompt");
            status.setText(giga.hasPortalKey() ? "" : label("disconnected"));
            line(body, label("scope"), Typeface.NORMAL);
            Button disclosure = new androidx.appcompat.widget.AppCompatButton(activity);
            disclosure.setAllCaps(false);
            disclosure.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
            disclosure.setText(label("preview") + "  ▾");
            body.addView(disclosure);
            TextView preview = line(body, prompt, Typeface.NORMAL);
            preview.setTypeface(Typeface.MONOSPACE);
            preview.setTextIsSelectable(true);
            preview.setVisibility(View.GONE);
            disclosure.setOnClickListener(v -> {
                boolean expanded = preview.getVisibility() == View.VISIBLE;
                animate(body);
                disclosure.setText(label("preview") + (expanded ? "  ▾" : "  ▴"));
                preview.setVisibility(expanded ? View.GONE : View.VISIBLE);
            });
            LinearLayout result = new LinearLayout(activity);
            result.setOrientation(LinearLayout.VERTICAL);
            body.addView(result);
            if (prompt.equals(previousPrompt) && previousReply != null) {
                render(result, page, previousReply);
                return;
            }
            ask.setEnabled(giga.hasPortalKey());
            if (ask.isEnabled()) ask.setVisibility(View.VISIBLE);
            ask.setOnClickListener(v -> {
                ask.setEnabled(false);
                status.setText(label("checking"));
                read(current -> {
                    if (dialog != panel) return;
                    if (current == null || !prompt.equals(current.optString("prompt"))) {
                        status.setText(label("changed"));
                        return;
                    }
                    Object owner = new Object();
                    request = owner;
                    status.setText(label("working"));
                    progress.setVisibility(View.VISIBLE);
                    cancel.setVisibility(View.VISIBLE);
                    giga.reviewPortal(owner, page, reply -> activity.runOnUiThread(() -> {
                        if (dialog != panel || request != owner) return;
                        request = null;
                        cancel.setVisibility(View.GONE);
                        progress.setVisibility(View.GONE);
                        String error = reply.optString("error");
                        if (!error.isEmpty()) {
                            status.setText(label(copy.has(error) ? error : "failed"));
                            ask.setEnabled(true);
                            return;
                        }
                        previousPrompt = prompt;
                        previousReply = reply;
                        status.setText("");
                        ask.setVisibility(View.GONE);
                        render(result, page, reply);
                    }));
                });
            });
        });
    }

    private void render(LinearLayout body, JSONObject page, JSONObject reply) {
        animate((LinearLayout) body.getParent());
        body.removeAllViews();
        GradientDrawable tile = new GradientDrawable();
        tile.setCornerRadius(dp(12));
        tile.setColor(ColorUtils.setAlphaComponent(accent, 24));
        tile.setStroke(dp(1), ColorUtils.setAlphaComponent(accent, 90));
        body.setPadding(dp(12), dp(8), dp(12), dp(8));
        body.setBackground(tile);
        line(body, label("result"), Typeface.BOLD);
        JSONArray choices = reply.optJSONArray("choices");
        JSONArray options = page.optJSONArray("options");
        JSONArray rows = page.optJSONArray("rows");
        String answer = reply.optString("answerText");
        if (!answer.isEmpty()) {
            line(body, answer, Typeface.BOLD).setTextIsSelectable(true);
        } else if (choices != null && choices.length() > 0 && options != null) {
            for (int i = 0; i < choices.length(); i++) {
                String choice = options.optString(choices.optInt(i, -1), "");
                if (rows != null) choice = rows.optString(i) + " → " + (choice.isEmpty() ? label("noChoice") : choice);
                if (!choice.isEmpty()) line(body, "• " + choice, Typeface.NORMAL);
            }
        } else if (!reply.optBoolean("incomplete")) {
            line(body, label("noChoice"), Typeface.NORMAL);
            if (!reply.optString("message").isEmpty()) line(body, reply.optString("message"), Typeface.NORMAL);
        }
        if (!reply.optString("explanation").isEmpty()) line(body, reply.optString("explanation"), Typeface.ITALIC);
        if (reply.optBoolean("incomplete")) line(body, label("incomplete"), Typeface.NORMAL);
        if (reply.optBoolean("filtered")) line(body, label("filtered"), Typeface.NORMAL);
        if (reply.has("tokens")) line(body, label("tokens") + ": " + reply.optInt("tokens"), Typeface.NORMAL)
            .setTypeface(Typeface.MONOSPACE);
    }

    private void animate(LinearLayout body) {
        if (ValueAnimator.areAnimatorsEnabled()) {
            TransitionManager.beginDelayedTransition(body, new AutoTransition().setDuration(180));
        }
    }

    private void stop() {
        Object owner = request;
        request = null;
        if (owner != null) giga.cancelRequest(owner);
    }

    private TextView line(LinearLayout parent, String text, int style) {
        TextView view = new TextView(activity);
        view.setText(text);
        view.setTypeface(null, style);
        view.setPadding(0, dp(4), 0, dp(8));
        parent.addView(view);
        return view;
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }

    private String label(String key) {
        return copy.optString(key);
    }
}
