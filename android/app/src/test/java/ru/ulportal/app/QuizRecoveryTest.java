package ru.ulportal.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class QuizRecoveryTest {
    private static final String BASE = "https://portal.ulsu.ru";
    private static final String QUIZ = BASE + "/mod/quiz/";

    @Test public void onlyOverviewOrDashboardSurvives() {
        String view = QUIZ + "view.php?id=54";
        assertEquals(view, QuizRecovery.overview(view + "&sesskey=discard", null));
        assertEquals(view, QuizRecovery.overview(QUIZ + "processattempt.php?finishattempt=1", view));
        assertEquals(view, QuizRecovery.overview(QUIZ + "startattempt.php?cmid=54&attempt=9", null));
        for (String query : new String[]{"attempt=3", "cmid=5&cmid=6", "cmid=1%26finishattempt=1"}) {
            assertEquals(BASE + "/my/", QuizRecovery.overview(QUIZ + "attempt.php?" + query, null));
        }
    }

    @Test public void rejectsForeignAndUnrelatedPages() {
        assertNull(QuizRecovery.overview("https://portal.ulsu.ru.evil.example/mod/quiz/view.php?id=54", null));
        assertNull(QuizRecovery.overview(BASE + "/login/index.php", null));
    }
}
