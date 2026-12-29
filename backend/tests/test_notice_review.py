import unittest

from app.schemas.task import Task

from app.services.notice_review import review_tasks


def item(i, title, deps=()):

    return Task(

        id=i,

        title=title,

        dependencies=list(deps),

        evidence="Unverified text",

        deadline_text=None,

        scheduled_text=None

    )


class ReviewTests(unittest.TestCase):

    # ========================================================
    # DRIVING LICENCE DEPENDENCY CORRECTION
    # ========================================================

    def test_licence(self):

        source = (
            "I need to renew my driving licence "
            "before January 5, 2027. "

            "I must upload my identity proof and "
            "address proof before submitting the application. "

            "My driving test is scheduled for "
            "January 8, 2027 at 11 AM."
        )


        a = item(
            1,
            "Renew driving licence"
        )

        b = item(
            2,
            "Upload identity proof",
            [1]
        )

        c = item(
            3,
            "Upload address proof",
            [1]
        )

        d = item(
            4,
            "Submit application",
            [2, 3]
        )


        d.scheduled_text = (
            "before submitting the application"
        )


        tasks = [a, c, b, d]


        self.assertTrue(
            review_tasks(tasks, source)
        )


        self.assertEqual(tasks[0].id, 2)

        self.assertEqual(b.dependencies, [])

        self.assertEqual(c.dependencies, [])

        self.assertEqual(d.dependencies, [2, 3])

        self.assertIsNone(d.scheduled_text)

        self.assertIn(a.evidence, source)

        self.assertIn(c.evidence, source)


    # ========================================================
    # SCHOLARSHIP EVIDENCE RECOVERY
    # ========================================================

    def test_scholarship(self):

        source = (
            "SCHOLARSHIP APPLICATION NOTICE\n"

            "All eligible students must complete "
            "their scholarship\n"

            "registration before December 30, "
            "2026 at 5 PM IST."
        )


        t = item(
            1,
            "Complete scholarship registration"
        )


        review_tasks([t], source)


        self.assertIn(t.evidence, source)

        self.assertEqual(
            t.deadline_text,
            "before December 30, 2026 at 5 PM IST"
        )


    # ========================================================
    # CONDITIONAL DOCUMENT PROTECTION
    # ========================================================

    def test_conditional(self):

        t = item(
            2,
            "Upload proof",
            [1]
        )


        source = (
            "If shortlisted, students must upload "
            "proof before submitting the application."
        )


        self.assertFalse(
            review_tasks([t], source)
        )

        self.assertEqual(
            t.dependencies,
            [1]
        )


    # ========================================================
    # PRESERVE INVALID DATE FOR EXISTING VALIDATION
    # ========================================================

    def test_dont_replace_invalid_date(self):

        t = item(
            1,
            "Submit form"
        )

        t.deadline_text = "Saturday"


        review_tasks(
            [t],
            "Submit form by Friday."
        )


        self.assertEqual(
            t.deadline_text,
            "Saturday"
        )