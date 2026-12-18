package ru.ulportal.app;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.util.Arrays;
import java.util.HashSet;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;

@CapacitorPlugin(name = "GigaChatPractice")
public class GigaChatPractice extends Plugin {
    private static final String KEY_ALIAS = "ru.ulportal.app.gigachat";
    private static final String TOKEN_URL = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
    private static final String API = "https://api.giga.chat/v1/";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Object connectionLock = new Object();
    private final Object practiceOwner = new Object();
    private Object requestOwner;
    private volatile boolean cancelled;
    private HttpsURLConnection connection;
    private SSLSocketFactory sockets;
    private String token;
    private long expiresAt;

    @PluginMethod
    public void run(PluginCall call) {
        String action = call.getString("action", "");
        if ("cancel".equals(action)) {
            cancelRequest(practiceOwner);
            call.resolve();
            return;
        }
        runOperation(practiceOwner, () -> perform(action, call), call::resolve);
    }

    @FunctionalInterface
    private interface Operation {
        JSObject perform() throws Exception;
    }

    private void runOperation(Object owner, Operation operation, Consumer<JSObject> done) {
        synchronized (connectionLock) {
            if (requestOwner != null) {
                done.accept(result("error", "busy"));
                return;
            }
            requestOwner = owner;
            cancelled = false;
        }
        worker.execute(() -> {
            JSObject response;
            try {
                response = operation.perform();
            } catch (HttpError error) {
                int status = error.status;
                if (status == 401 || status == 403) token = null;
                response = result("error", status == 401 || status == 403 ? "auth"
                    : status == 402 || status == 429 ? "quota" : status < 500 ? "rejected" : "network");
                if ("rejected".equals(response.getString("error"))) response.put("status", status);
            } catch (SSLException error) {
                response = result("error", "tls");
            } catch (IOException error) {
                response = result("error", "network");
            } catch (JSONException error) {
                response = result("error", "response");
            } catch (Exception error) {
                response = result("error", "storage");
            }
            synchronized (connectionLock) {
                if (cancelled) response = result("error", "cancelled");
                requestOwner = null;
            }
            done.accept(response);
        });
    }

    boolean hasPortalKey() {
        return keyFile().getBaseFile().exists();
    }

    void reviewPortal(Object owner, JSONObject page, Consumer<JSObject> done) {
        runOperation(owner, () -> reviewPage(page), done);
    }

    private JSObject perform(String action, PluginCall call) throws Exception {
        switch (action) {
            case "quiz": return result("pages", pages(call.getString("lang")));
            case "status": return result("connected", keyFile().getBaseFile().exists() && readKey() != null);
            case "disconnect":
                token = null;
                keyFile().delete();
                return keyFile().getBaseFile().exists() ? result("error", "storage") : result("connected", false);
            case "connect": return connect(call.getString("key", "").trim());
            case "review": return review(call);
            case "study": {
                String prompt = call.getString("prompt", "");
                if (!Boolean.TRUE.equals(call.getData().opt("confirmed")) || prompt.trim().isEmpty() || prompt.length() > 24000)
                    return result("error", "privacy");
                JSONObject config = new JSONObject(asset("practice-quiz.json"));
                if (java.util.regex.Pattern.compile(config.getString("studyBlocked"), java.util.regex.Pattern.CASE_INSENSITIVE | java.util.regex.Pattern.UNICODE_CASE)
                        .matcher(prompt).find()) return result("error", "privacy");
                return reviewPage(new JSONObject().put("kind", "study").put("prompt", prompt));
            }
            default: return result("error", "unsupported");
        }
    }

    private JSObject connect(String key) throws Exception {
        if (!key.matches("[A-Za-z0-9+/]{8,510}={0,2}") || key.length() % 4 == 1) {
            return result("error", "invalid-key");
        }
        try {
            if (!new String(Base64.decode(key, Base64.DEFAULT), StandardCharsets.UTF_8).contains(":")) {
                return result("error", "invalid-key");
            }
        } catch (IllegalArgumentException error) { return result("error", "invalid-key"); }
        JSONObject auth = authorize(key);
        String access = accessToken(auth);
        if (request(API + "models", "Bearer " + access, null).optJSONArray("data") == null) {
            return result("error", "response");
        }
        synchronized (connectionLock) {
            if (cancelled) return result("error", "cancelled");
            saveKey(key);
            rememberToken(auth, access);
        }
        return result("connected", true);
    }

    private JSObject review(PluginCall call) throws Exception {
        Object index = call.getData().opt("page");
        JSONArray pages = pages(call.getString("lang"));
        if (!(index instanceof Integer) || pages.optJSONObject((Integer) index) == null) return result("error", "invalid-page");
        return reviewPage(pages.getJSONObject((Integer) index));
    }

    private JSObject reviewPage(JSONObject page) throws Exception {
        String key = readKey();
        if (key == null) return result("error", "disconnected");
        if (token == null || expiresAt <= System.currentTimeMillis() + 30000) {
            JSONObject auth = authorize(key);
            rememberToken(auth, accessToken(auth));
        }
        JSONObject message = new JSONObject().put("role", "user").put("content", page.getString("prompt"));
        JSONObject quiz = new JSONObject(asset("practice-quiz.json"));
        boolean shortAnswer = "short".equals(page.optString("kind"));
        boolean study = "study".equals(page.optString("kind"));
        JSONObject payload = new JSONObject().put("model", quiz.getString("model"))
            .put("max_tokens", quiz.getInt(study ? "studyOutputTokens" : shortAnswer ? "maxOutputTokens" : "maxStructuredTokens"))
            .put("temperature", 0.1)
            .put("messages", new JSONArray().put(message));
        if (!shortAnswer && !study) payload.put("response_format", quiz.getJSONObject(singleChoice(page) ? "singleFormat" : "format"));
        JSONObject reply = request(API + "chat/completions", "Bearer " + token, payload.toString(), study ? 60000 : 12000);
        return reviewResult(reply, page, quiz.getString("completeChoicePrefix"));
    }

    private JSObject reviewResult(JSONObject reply, JSONObject page, String completeChoicePrefix) {
        JSONArray replies = reply.optJSONArray("choices");
        JSONObject choice = replies == null ? null : replies.optJSONObject(0);
        JSONObject message = choice == null ? null : choice.optJSONObject("message");
        Object raw = message == null ? null : message.opt("content");
        String content = raw instanceof String ? ((String) raw).trim() : "";
        JSObject result;
        try {
            result = "study".equals(page.optString("kind")) ? result("message", content)
                : "short".equals(page.optString("kind")) ? result("answerText", content.substring(0, Math.min(2000, content.length())))
                : suggestion(content, page, choice != null && "length".equals(choice.optString("finish_reason"))
                    ? completeChoicePrefix : null);
        }
        catch (JSONException error) { result = result("error", "response"); }
        if (result.has("error")) result = result("message", page.optBoolean("oneBased") ? "" : content);
        JSONObject usage = reply.optJSONObject("usage");
        Object count = usage == null ? null : usage.opt("total_tokens");
        if (count instanceof Integer && (Integer) count >= 0) result.put("tokens", count);
        if (choice != null) {
            String reason = choice.optString("finish_reason");
            if ("length".equals(reason)) result.put("incomplete", true);
            if ("blacklist".equals(reason)) result.put("filtered", true);
        }
        return result;
    }

    private JSObject suggestion(String content, JSONObject page, String recoveryPattern) throws JSONException {
        if (content.length() > 2000) return result("error", "response");
        String json = content.trim().replaceFirst("(?is)^```(?:json)?\\s*(.*?)\\s*```$", "$1");
        JSONObject answer;
        try {
            answer = new JSONObject(json);
        } catch (JSONException error) {
            if (recoveryPattern == null) throw error;
            java.util.regex.Matcher prefix = java.util.regex.Pattern.compile(recoveryPattern).matcher(json);
            if (!prefix.find()) throw error;
            answer = new JSONObject(prefix.group(1) + "}");
        }
        boolean single = singleChoice(page);
        boolean matching = "match".equals(page.optString("kind"));
        int offset = page.optBoolean("oneBased") ? 1 : 0;
        Object raw = answer.opt("choices");
        if (!single && !(raw instanceof JSONArray)) return result("error", "response");
        JSONArray entries = raw instanceof JSONArray ? (JSONArray) raw : new JSONArray().put(raw);
        if (single && answer.has("choice")) {
            Object choice = answer.opt("choice");
            entries = new JSONArray();
            if (!String.valueOf(offset - 1).equals(String.valueOf(choice))) entries.put(choice);
        }
        Object explanation = answer.opt("explanation");
        int optionCount = page.getJSONArray("options").length();
        if ((matching ? entries.length() != page.getJSONArray("rows").length() : entries.length() > (single ? 1 : optionCount))
            || (!answer.isNull("explanation") && !(explanation instanceof String))) {
            return result("error", "response");
        }
        HashSet<Integer> used = new HashSet<>();
        JSONArray choices = new JSONArray();
        for (int i = 0; i < entries.length(); i++) {
            Object value = entries.opt(i);
            int choice = value instanceof Integer ? (Integer) value
                : value instanceof String && ((String) value).matches("[0-9]{1,2}") ? Integer.parseInt((String) value) : -2;
            if (choice < 0) return result("error", "response");
            choice -= offset;
            if (choice < (matching ? -1 : 0) || choice >= optionCount || (!matching && !used.add(choice))) return result("error", "response");
            choices.put(choice);
        }
        String detail = explanation instanceof String ? ((String) explanation).trim() : "";
        if (offset > 0) detail = detail.replaceFirst(
            "(?iu)^((?:the )?(?:correct )?answer\\s*(?:is|[:—–-])\\s*|(?:правильный )?ответ\\s*[:—–-]\\s*)[0-9]{1,2}[.):]\\s+", "$1");
        return result("choices", choices).put("explanation", detail);
    }

    private JSONArray pages(String lang) throws IOException, JSONException {
        JSONObject quiz = new JSONObject(asset("practice-quiz.json"));
        JSONObject localized = quiz.getJSONObject("en".equals(lang) ? "en" : "ru");
        JSONArray pages = localized.getJSONArray("pages");
        for (int i = 0; i < pages.length(); i++) {
            JSONObject page = pages.getJSONObject(i);
            boolean single = page.getJSONArray("answer").length() == 1;
            String instruction = single ? localized.getString("single")
                : localized.getString("instruction") + "\n" + localized.getString("multiple");
            StringBuilder prompt = new StringBuilder(instruction).append('\n').append(page.getString("question"));
            JSONArray options = page.getJSONArray("options");
            for (int j = 0; j < options.length(); j++) prompt.append('\n').append(j).append(". ").append(options.getString(j));
            page.put("prompt", prompt.toString());
        }
        return pages;
    }

    private static boolean singleChoice(JSONObject page) throws JSONException {
        return page.has("single") ? page.getBoolean("single") : page.getJSONArray("answer").length() == 1;
    }

    private JSONObject authorize(String key) throws Exception {
        return request(TOKEN_URL, "Basic " + key, "scope=GIGACHAT_API_PERS");
    }

    private static String accessToken(JSONObject auth) throws JSONException {
        String access = auth.getString("access_token");
        if (!access.matches("[A-Za-z0-9_.~-]+")) throw new JSONException("Invalid access token");
        return access;
    }

    private void rememberToken(JSONObject auth, String access) {
        token = access;
        long expires = auth.optLong("expires_at", 0);
        expiresAt = expires < 1_000_000_000_000L ? expires * 1000 : expires;
    }

    private JSONObject request(String url, String authorization, String body) throws Exception {
        return request(url, authorization, body, 12000);
    }

    private JSONObject request(String url, String authorization, String body, int timeout) throws Exception {
        HttpsURLConnection conn = (HttpsURLConnection) new URL(url).openConnection();
        conn.setSSLSocketFactory(socketFactory());
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(timeout);
        conn.setRequestProperty("Authorization", authorization);
        conn.setRequestProperty("Accept", "application/json");
        synchronized (connectionLock) {
            if (cancelled) throw new IOException("Cancelled");
            connection = conn;
        }
        try {
            if (body != null) {
                boolean auth = TOKEN_URL.equals(url);
                if (auth) conn.setRequestProperty("RqUID", UUID.randomUUID().toString());
                conn.setRequestProperty("Content-Type", auth ? "application/x-www-form-urlencoded" : "application/json");
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(bytes.length);
                try (var output = conn.getOutputStream()) { output.write(bytes); }
            }
            int status = conn.getResponseCode();
            if (status != 200) throw new HttpError(TOKEN_URL.equals(url) && status == 400 ? 401 : status);
            try (InputStream input = conn.getInputStream()) { return new JSONObject(readText(input)); }
        } finally {
            synchronized (connectionLock) { connection = null; }
            conn.disconnect();
        }
    }

    private SSLSocketFactory socketFactory() throws Exception {
        if (sockets == null) {
            KeyStore trust = KeyStore.getInstance(KeyStore.getDefaultType());
            trust.load(null);
            try (InputStream cert = getContext().getAssets().open("public/gigachat-root.crt")) {
                trust.setCertificateEntry("gigachat", CertificateFactory.getInstance("X.509").generateCertificate(cert));
            }
            TrustManagerFactory managers = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            managers.init(trust);
            SSLContext tls = SSLContext.getInstance("TLS");
            tls.init(null, managers.getTrustManagers(), null);
            sockets = tls.getSocketFactory();
        }
        return sockets;
    }

    String asset(String name) throws IOException {
        try (InputStream input = getContext().getAssets().open("public/" + name)) { return readText(input); }
    }

    private static String readText(InputStream input) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (out.size() + count > 65536) throw new IOException("Response limit");
            out.write(buffer, 0, count);
        }
        return out.toString(StandardCharsets.UTF_8.name());
    }

    private AtomicFile keyFile() {
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "gigachat-key"));
    }

    private SecretKey deviceKey(boolean create) throws Exception {
        KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
        keys.load(null);
        if (keys.getKey(KEY_ALIAS, null) instanceof SecretKey) return (SecretKey) keys.getKey(KEY_ALIAS, null);
        if (!create) throw new IllegalStateException("Missing device key");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    private String readKey() throws Exception {
        AtomicFile file = keyFile();
        if (!file.getBaseFile().exists()) return null;
        byte[] data = file.readFully();
        if (data.length < 29 || data.length > 1024) throw new IllegalStateException("Invalid encrypted data");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, deviceKey(false), new GCMParameterSpec(128, Arrays.copyOf(data, 12)));
        return new String(cipher.doFinal(data, 12, data.length - 12), StandardCharsets.UTF_8);
    }

    private void saveKey(String key) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, deviceKey(true));
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(key.getBytes(StandardCharsets.UTF_8));
        if (iv.length != 12) throw new IllegalStateException("Invalid IV size");
        AtomicFile file = keyFile();
        FileOutputStream output = file.startWrite();
        try {
            output.write(iv);
            output.write(encrypted);
            file.finishWrite(output);
        } catch (IOException error) {
            file.failWrite(output);
            throw error;
        }
    }

    void cancelRequest(Object owner) {
        HttpsURLConnection active;
        synchronized (connectionLock) {
            if (owner != null && requestOwner != owner) return;
            cancelled = true;
            active = connection;
        }
        if (active != null) active.disconnect();
    }

    @Override
    protected void handleOnDestroy() {
        cancelRequest(null);
        worker.shutdownNow();
    }

    private static JSObject result(String key, Object value) {
        return new JSObject().put(key, value);
    }

    private static final class HttpError extends IOException {
        final int status;
        HttpError(int status) { this.status = status; }
    }
}
