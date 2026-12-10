<?php
// Run with the PHP CLI against a disposable, loopback-only Moodle installation.
define('CLI_SCRIPT', true);

$root = $argv[1] ?? '';
if (PHP_SAPI !== 'cli' || !is_file($root . '/config.php')) {
    fwrite(STDERR, "Usage: php seed.php <Moodle directory>\n");
    exit(1);
}
require $root . '/config.php';

if ($CFG->wwwroot !== 'http://127.0.0.1:39170' || get_site()->shortname !== 'Quiz Lab') {
    fwrite(STDERR, "This fixture requires the disposable localhost Quiz Lab site.\n");
    exit(1);
}

require_once $CFG->dirroot . '/lib/testing/generator/lib.php';
require_once $CFG->dirroot . '/course/lib.php';
require_once $CFG->dirroot . '/mod/quiz/locallib.php';

$studentpassword = getenv('ULPORTAL_LAB_STUDENT_PASSWORD');
$username = $argv[2] ?? 'quizlabstudent';
if (!in_array($username, ['quizlabstudent', 'quizlabpreview'], true)) {
    fwrite(STDERR, "Use quizlabstudent or quizlabpreview on this fixture.\n");
    exit(1);
}
$student = $DB->get_record('user', ['username' => $username, 'deleted' => 0]);
if (!$student && !$studentpassword) {
    fwrite(STDERR, "Set ULPORTAL_LAB_STUDENT_PASSWORD to a password for the synthetic student.\n");
    exit(1);
}

\core\session\manager::set_user(get_admin());
$generator = new testing_data_generator();
$course = $DB->get_record('course', ['shortname' => 'ULPORTAL-QUIZ-LAB']);
if (!$course) {
    $course = $generator->create_course(['shortname' => 'ULPORTAL-QUIZ-LAB', 'fullname' => 'Database practice']);
}
if (!$student) {
    $student = $generator->create_user(['username' => $username, 'password' => $studentpassword,
        'firstname' => 'Practice', 'lastname' => 'Student', 'email' => $username . '@example.invalid']);
}
$generator->enrol_user($student->id, $course->id, 'student');

$quizname = 'Database fundamentals practice';
$quiz = $DB->get_record('quiz', ['course' => $course->id, 'name' => $quizname]);
$fixtures = json_decode(file_get_contents(__DIR__ . '/../../practice-quiz.json'), true, 512, JSON_THROW_ON_ERROR);
$extra = json_decode(file_get_contents(__DIR__ . '/extra-questions.json'), true, 512, JSON_THROW_ON_ERROR);
$pages = array_merge($fixtures['en']['pages'], $extra);
if (!$quiz) {
    $quiz = $generator->create_module('quiz', ['course' => $course->id, 'name' => $quizname,
        'intro' => 'Synthetic practice questions for the UlPortal quiz lab.', 'questionsperpage' => 1, 'shuffleanswers' => 1]);
}
if ($DB->count_records('quiz_slots', ['quizid' => $quiz->id]) < count($pages)) {
    $bank = $generator->get_plugin_generator('core_question');
    $contextid = context_course::instance($course->id)->id;
    $category = $DB->get_record('question_categories', ['contextid' => $contextid, 'name' => 'UlPortal synthetic questions'])
        ?: $bank->create_question_category(['contextid' => $contextid, 'name' => 'UlPortal synthetic questions']);
    foreach ($pages as $index => $fixture) {
        if ($DB->record_exists('quiz_slots', ['quizid' => $quiz->id, 'slot' => $index + 1])) {
            continue;
        }
        $type = $fixture['type'] ?? 'multichoice';
        $empty = ['text' => '', 'format' => FORMAT_PLAIN, 'itemid' => 0];
        $form = (object) [
            'category' => $category->id,
            'name' => 'UlPortal synthetic ' . ($index + 1),
            'questiontext' => ['text' => $fixture['question'], 'format' => FORMAT_PLAIN, 'itemid' => 0],
            'defaultmark' => 1,
            'generalfeedback' => $empty,
            'showstandardinstruction' => 1,
        ];
        if ($type === 'truefalse') {
            $form->correctanswer = (int)($fixture['answer'][0] === 0);
            $form->feedbacktrue = $form->feedbackfalse = $empty;
            $question = question_bank::get_qtype($type)->save_question((object) ['qtype' => $type], $form);
            quiz_add_quiz_question($question->id, $quiz, $index + 1);
            continue;
        }
        $answers = [];
        $feedback = [];
        $fractions = [];
        foreach ($fixture['options'] as $number => $option) {
            $answers[] = ['text' => $option, 'format' => FORMAT_PLAIN, 'itemid' => 0];
            $feedback[] = ['text' => '', 'format' => FORMAT_PLAIN, 'itemid' => 0];
            $fractions[] = in_array($number, $fixture['answer'], true) ? 1 / count($fixture['answer']) : 0;
        }
        $form = (object) ((array) $form + [
            'correctfeedback' => $empty,
            'partiallycorrectfeedback' => $empty,
            'incorrectfeedback' => $empty,
            'single' => (int)(count($fixture['answer']) === 1),
            'shuffleanswers' => 1,
            'answernumbering' => 'abc',
            'answer' => $answers,
            'fraction' => $fractions,
            'feedback' => $feedback,
        ]);
        $question = question_bank::get_qtype($type)->save_question((object) ['qtype' => $type], $form);
        quiz_add_quiz_question($question->id, $quiz, $index + 1);
    }
}
\mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
$cm = get_coursemodule_from_instance('quiz', $quiz->id, $course->id, false, MUST_EXIST);

// Earlier versions of the fixture seeded a second, two-question quiz in this lab course.
$legacyquiz = $DB->get_record('quiz', ['course' => $course->id, 'name' => 'Database fundamentals']);
if ($legacyquiz) {
    $legacycm = get_coursemodule_from_instance('quiz', $legacyquiz->id, $course->id);
    if ($legacycm && $legacycm->visible) {
        set_coursemodule_visible($legacycm->id, 0);
    }
}

$assetdir = $CFG->dirroot . '/ulportal-quiz-lab';
if (!is_dir($assetdir)) {
    mkdir($assetdir);
}
foreach (['overlay.js' => 'overlay.js', '../../portal-quiz-overlay.css' => 'overlay.css'] as $source => $asset) {
    if (!copy(__DIR__ . '/' . $source, $assetdir . '/' . $asset)) {
        throw new RuntimeException('Could not copy the overlay asset.');
    }
}
$fixture = ['courseModule' => (int)$cm->id, 'pages' => $pages];
file_put_contents($assetdir . '/fixture.js', 'window.ulportalQuizFixture = ' . json_encode($fixture, JSON_THROW_ON_ERROR) . ';');
file_put_contents($assetdir . '/start.php', "<?php\nheader('Location: /mod/quiz/view.php?id=" . (int)$cm->id . "');\n");
set_config('additionalhtmlfooter', '<script defer src="/ulportal-quiz-lab/fixture.js"></script>' .
    '<script defer src="/ulportal-quiz-lab/overlay.js"></script>');

echo $CFG->wwwroot . '/mod/quiz/view.php?id=' . $cm->id . PHP_EOL;
