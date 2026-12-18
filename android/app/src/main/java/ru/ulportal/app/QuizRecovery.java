package ru.ulportal.app;

import java.net.URI;

final class QuizRecovery {
    private static final String PORTAL = "https://portal.ulsu.ru";

    // Construct a read-only destination. Never forward a form URL, session key or attempt action.
    static String overview(String value, String previous) {
        URI url;
        try { url = URI.create(value); }
        catch (IllegalArgumentException invalid) { return null; }
        if (!"https".equals(url.getScheme()) || !"portal.ulsu.ru".equals(url.getHost())
                || url.getRawUserInfo() != null || (url.getPort() != -1 && url.getPort() != 443)
                || !url.getRawPath().matches("/mod/quiz/(view|attempt|startattempt|processattempt|summary|review)\\.php")) return null;
        boolean view = url.getRawPath().endsWith("/view.php");
        String key = view ? "id=" : "cmid=";
        String id = null;
        if (url.getRawQuery() != null) {
            for (String part : url.getRawQuery().split("&")) {
                if (!part.startsWith(key)) continue;
                if (id != null) return PORTAL + "/my/";
                id = part.substring(key.length());
            }
        }
        if (id != null && id.matches("[1-9][0-9]{0,14}")) return PORTAL + "/mod/quiz/view.php?id=" + id;
        return !view && id == null && previous != null ? previous : PORTAL + "/my/";
    }
}
