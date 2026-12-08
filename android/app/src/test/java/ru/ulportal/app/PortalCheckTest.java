package ru.ulportal.app;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class PortalCheckTest {
    @Test
    public void hidesTheBodyWhenMoodleRepeatsTheSubject() {
        String subject = "Вы отправили свой ответ на задание «Задание 3. Lingualeo»";
        assertEquals("", PortalCheck.notificationBody(subject, subject));
        assertEquals("", PortalCheck.notificationBody(subject, "  " + subject.replace(" ", "\u00A0\n")));
        assertEquals("", PortalCheck.notificationBody(subject, "\u00A0"));
    }

    @Test
    public void keepsDistinctBodiesAndTheirExistingLengthLimit() {
        assertEquals("Комментарий преподавателя", PortalCheck.notificationBody("Обновились оценки", "Комментарий преподавателя"));
        assertEquals("x".repeat(200), PortalCheck.notificationBody("New message", "x".repeat(201)));
    }
}
