"""Additional evidence and prerequisite checks for task drafts."""

import re

from app.schemas.task import Task


# ============================================================
# NORMALIZE TEXT FOR COMPARISON
# ============================================================

def _key(text: str) -> str:

    text = " ".join(
        text.casefold().split()
    ).strip(" .!?")

    return re.sub(
        r"\b(?:my|your|their|the)\s+",
        "",
        text
    )


# ============================================================
# IDENTIFY ORDERING INSTRUCTIONS
# ============================================================

def _ordering(text: str | None) -> bool:

    return bool(

        text and re.fullmatch(

            r"before (?:submitting|submission(?: of)?)"
            r"(?: (?:application|form|claim))?",

            _key(text)
        )
    )


# ============================================================
# REVIEW AI-GENERATED TASKS
# ============================================================

def review_tasks(
    tasks: list[Task],
    source: str
) -> bool:

    """
    Improve source evidence and correct identifiable
    dependency problems.

    Return whether automatic document recovery
    should proceed.
    """


    # --------------------------------------------------------
    # REMOVE NON-DATE ORDERING EXPRESSIONS
    # --------------------------------------------------------

    for task in tasks:

        if _ordering(task.deadline_text):
            task.deadline_text = None

        if _ordering(task.scheduled_text):
            task.scheduled_text = None


    # --------------------------------------------------------
    # HANDLE DOCUMENT HEADINGS
    # --------------------------------------------------------

    body = re.sub(

        r"^[^\n]{1,100}\bNOTICE[ \t]*\r?\n",

        "",

        source.strip(),

        flags=re.I
    )


    # Preserve the original source sentences

    lines = re.split(
        r"(?<=[.!?])\s+|\n\s*\n",
        body
    )


    if any(len(s) > 1200 for s in lines):
        return False


    # --------------------------------------------------------
    # RECOVER REGISTRATION AND SUBMISSION EVIDENCE
    # --------------------------------------------------------

    goals = []

    for line in lines:

        m = re.fullmatch(

            r"(?:(?:all )?(?:eligible )?"
            r"(?:students|applicants|candidates|i|you)"
            r"\s+(?:must|need to|are required to)\s+)?"

            r"((?:complete|renew|submit)\s+"
            r"[^.!?;]{1,120}?)\s+"

            r"((?:by|before)\s+"
            r"(?:today|tomorrow|[a-z]+day|"

            r"(?:January|February|March|April|May|June|"
            r"July|August|September|October|November|"
            r"December)\s+\d{1,2}(?:,?\s+\d{4})?)"

            r"(?:\s+at\s+\d{1,2}(?::\d{2})?"
            r"\s*(?:am|pm)(?:\s+IST)?)?)\.?",

            line,

            re.I
        )


        if not m:
            continue


        action = _key(m[1])


        names = {
            action,
            action.split(" ", 1)[-1]
        }


        matches = [

            t for t in tasks

            if _key(t.title) in names

        ]


        if len(matches) == 1:

            goals.append(
                (matches[0], line, m[2])
            )


    # --------------------------------------------------------
    # ACCEPT ONLY UNAMBIGUOUS SOURCE MATCHES
    # --------------------------------------------------------

    for task, line, cutoff in goals:

        if sum(
            t.id == task.id
            for t, _, _ in goals
        ) != 1:
            continue


        if task.scheduled_text or (

            task.deadline_text

            and _key(task.deadline_text)
            not in _key(cutoff)

        ):
            continue


        task.evidence = line

        task.deadline_text = (
            task.deadline_text or cutoff
        )


    # --------------------------------------------------------
    # PROTECT CONDITIONAL AND OPTIONAL INSTRUCTIONS
    # --------------------------------------------------------

    if re.search(

        r"\b(?:if|unless|optional|either|or|only|"
        r"after|once|first)\b",

        source,

        re.I
    ):

        return False


    # --------------------------------------------------------
    # IDENTIFY EXPLICIT DOCUMENT REQUIREMENTS
    # --------------------------------------------------------

    clauses = [

        s for s in lines

        if re.search(
            r"\b(?:upload|attach)\b",
            s,
            re.I
        )

    ]


    if len(clauses) != 1:
        return False


    quote = clauses[0]


    upload = re.fullmatch(

        r"(?:(?:students|applicants|candidates|"
        r"i|you)\s+must\s+)?"

        r"(upload|attach)\s+"

        r"([^.!?;]{1,180}?)\s+"

        r"before\s+submitting\s+"
        r"(?:the\s+)?application[.!?]?",

        quote,

        re.I
    )


    if not upload:
        return True


    # --------------------------------------------------------
    # IDENTIFY INDIVIDUAL DOCUMENTS
    # --------------------------------------------------------

    docs = re.split(

        r",\s*(?:and\s+)?|\s+and\s+",

        upload[2],

        flags=re.I

    )


    titles = [

        _key(f"{upload[1]} {doc}")

        for doc in docs

    ]


    targets = [

        t for t in tasks

        if _key(t.title) == "submit application"

    ]


    if len(targets) > 1:
        return False


    # --------------------------------------------------------
    # IDENTIFY POSSIBLE REVERSED DEPENDENCIES
    # --------------------------------------------------------

    reverse = {
        t.id for t in targets
    }


    if len(goals) == 1 and all(

        s in (quote, goals[0][1])

        or re.fullmatch(

            r"[\w ]+ "
            r"(?:is scheduled for|will be conducted on) "
            r"[^.!?;]+\.?",

            s,

            re.I
        )

        for s in lines

    ):

        goal = goals[0][0]


        if re.search(

            r"\bregistration$|^renew .+ licen[cs]e$",

            _key(goal.title)

        ):

            reverse.add(goal.id)


    # --------------------------------------------------------
    # RECOVER DOCUMENT EVIDENCE
    # --------------------------------------------------------

    uploads = [

        t for t in tasks

        if _key(t.title) in titles

    ]


    uploads.sort(
        key=lambda t: titles.index(
            _key(t.title)
        )
    )


    for task in uploads:

        if (
            not task.evidence
            or task.evidence not in quote
        ):

            task.evidence = quote


        task.dependencies = [

            i for i in task.dependencies

            if i not in reverse

        ]


    # --------------------------------------------------------
    # PRIORITIZE DOCUMENT ACTIONS
    # --------------------------------------------------------

    if reverse and uploads:

        tasks[:] = uploads + [

            t for t in tasks

            if t not in uploads

        ]


    return True