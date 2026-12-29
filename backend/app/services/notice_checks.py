import logging
import re

from app.schemas.task import Task
from app.services.notice_review import review_tasks


# ============================================================
# GENERATE UNIQUE TASK ID
# ============================================================

def _new_id(tasks: list[Task]) -> int:

    return max(
        (t.id for t in tasks),
        default=0
    ) + 1


# ============================================================
# MERGE DUPLICATE TASKS
# ============================================================

def _merge(
    tasks: list[Task],
    keep: Task,
    other: Task
) -> None:

    # Preserve dependencies

    keep.dependencies += other.dependencies

    # Remove duplicate task

    tasks.remove(other)

    # Redirect references to the retained task

    for t in tasks:

        ids = [

            keep.id if i == other.id else i

            for i in t.dependencies
        ]

        # Remove duplicate and self dependencies

        t.dependencies = list(
            dict.fromkeys(
                i for i in ids
                if i != t.id
            )
        )


# ============================================================
# RECOVER DOCUMENT REQUIREMENTS
# ============================================================

def _uploads(
    tasks: list[Task],
    source: str,
    *,
    merge_submission: bool = True,
) -> None:

    matches = list(
        re.finditer(

            r"\bmust (upload|attach) "
            r"(?:their |your |my |our |the )?"
            r"([^.!?;\n]{1,180}?) "
            r"before (?:submitting|submission)\b"
            r"(?: the application\b)?",

            source,
            re.I
        )
    )

    # Process only unambiguous requirements

    if len(matches) != 1:
        return

    match = matches[0]

    verb, items = match.groups()

    # Avoid treating optional documents as mandatory

    if re.search(
        r"\b(or|optional|if|unless|either)\b",
        items,
        re.I
    ):
        return

    # Identify registration and submission tasks

    targets = [

        t for t in tasks

        if re.search(
            r"\b(register|registration|submit|apply)\b",
            t.title,
            re.I
        )

        and not re.search(
            r"\b(upload|attach)\b",
            t.title,
            re.I
        )
    ]

    # Identify registration tasks

        # Recover explicit renewal requirements

    if not targets and match.group().casefold().endswith(
        "the application"
    ):

        renewal = re.search(

            r"(?:^|[.!?]\s+)"
            r"(?:I|we|you)\s+"
            r"(?:need to|have to|must)\s+"
            r"(?P<quote>renew\s+"
            r"(?:(?:my|our|your|the)\s+)?"
            r"(?P<item>[^.!?;\n]{1,100}?)\s+"
            r"(?P<due>(?:by|before)\s+[^.!?;\n]{1,100}))"
            r"[.!]\s+(?:I|we|you)\s*$",

            source[:match.start()],
            re.I
        )

        if renewal and re.search(
            r"\d|\b(?:today|tomorrow|\w+day)\b",
            renewal["due"],
            re.I
        ):

            targets = [

                t for t in tasks

                if re.search(
                    r"\b(?:renew|renewal)\b",
                    t.title,
                    re.I
                )

                and renewal["item"].casefold()
                in t.title.casefold()
            ]

            # Create missing renewal task

            if not targets:

                target = Task(

                    id=_new_id(tasks),

                    title="Renew " + renewal["item"],

                    evidence=renewal["quote"],

                    deadline_text=renewal["due"],

                    scheduled_text=None,

                    dependencies=[]
                )

                tasks.append(target)

                targets = [target]

            # Restore missing deadline

            elif len(targets) == 1:

                target = targets[0]

                if (
                    not target.deadline_text
                    and not target.scheduled_text
                ):

                    target.deadline_text = renewal["due"]

    regs = [

        t for t in targets

        if re.search(
            r"\bregistration\b",
            t.title,
            re.I
        )
    ]

    # Identify generic submission references
        # Correct event times incorrectly assigned
    # to application submission tasks

    for t in targets:

        if not t.scheduled_text or not re.fullmatch(
            r"submit (?:the )?application",
            t.title,
            re.I
        ):
            continue

        stamp = _time(t.scheduled_text)

        # Preserve dates mentioned multiple times

        if (
            not stamp
            or source.casefold().count(stamp) != 1
        ):
            continue

        # Check whether the date belongs
        # to a separately scheduled event

        event_pattern = (
            r"\b(?:assessment|exam|interview|meeting|test)\s+"
            r"(?:will be held|will be conducted|is scheduled)\s+"
            r"(?:on|for)\s+"
            + re.escape(stamp)
            + r"(?=\s*(?:[.!?;]|$))"
        )

        if re.search(
            event_pattern,
            source,
            re.I
        ):

            t.scheduled_text = None

    subs = [

        t for t in targets

        if re.fullmatch(
            r"submit (?:the )?application",
            t.title,
            re.I
        )

        and not t.deadline_text
        and not t.scheduled_text
    ]

    # Merge registration and submission when the
    # notice describes a single application process

        # Merge only when dependency validation permits it

    if (
        merge_submission

        and len(targets) == 2

        and len(regs) == len(subs) == 1

        and match.group().lower().endswith(
            "before submitting the application"
        )

        and len(
            re.findall(
                r"\bapplication\b",
                source,
                re.I
            )
        ) == 1

        and len(
            re.findall(
                r"\bregistration\b",
                source,
                re.I
            )
        ) == 1

        and not re.search(
            r"\b(?:submit|separately|separate)\b",
            source,
            re.I
        )
    ):

        _merge(
            tasks,
            regs[0],
            subs[0]
        )

        targets = regs

    elif (
        len(targets) == 2
        and len(regs) == len(subs) == 1
        and match.group().lower().endswith(
            "the application"
        )
    ):

        targets = subs

    if len(targets) != 1:
        return

    required = []

    # Split individual document requirements

    parts = re.split(
        r",\s*(?:and\s+)?|\s+and\s+",
        items,
        flags=re.I
    )

    for part in parts:

        part = part.strip()

        if not part:
            continue

                # Identify documents sharing the same last word

        noun = (
            part.split()[-1]
            .casefold()
            .removesuffix("s")
        )

        shared = sum(

            p.split()[-1]
            .casefold()
            .removesuffix("s") == noun

            for p in parts

            if p.strip()

        ) > 1

        # Use the full document name when necessary

        noun = re.escape(
            part if shared else noun
        )

        # Find an existing document task

        item = next(

            (
                t for t in tasks

                if t.id not in required

                and re.search(
                    r"\b(upload|attach)\b",
                    t.title,
                    re.I
                )

                and re.search(
                    rf"\b{noun}s?\b",
                    t.title,
                    re.I
                )
            ),

            None
        )

        # Recover missing document tasks

        if item is None:

            item = Task(
                id=_new_id(tasks),
                title=f"{verb.capitalize()} {part}",
                evidence=match.group(),
                deadline_text=None,
                scheduled_text=None,
                dependencies=[]
            )

            tasks.insert(
                len(required),
                item
            )

        # Split combined document titles

        elif re.search(
            r"\band\b|,",
            item.title,
            re.I
        ):

            item.title = (
                f"{verb.capitalize()} {part}"
            )

        # Preserve exact source evidence

        item.evidence = match.group()

        required.append(item.id)

    # Assign document dependencies

    if len(targets) != 1:
        return

    submission = targets[0]

    submission.dependencies = list(
        dict.fromkeys(
            submission.dependencies + required
        )
    )

    # Handle renewal applications

    goals = [

        t for t in tasks

        if re.match(
            r"^renew\b",
            t.title,
            re.I
        )

        and t.deadline_text
        and not t.scheduled_text
    ]

    if (
        merge_submission

        and submission in subs

        and len(goals) == 1

        and match.group().casefold().endswith(
            "before submitting the application"
        )

        and len(
            re.findall(
                r"\bapplication\b",
                source,
                re.I
            )
        ) == 1

        and not re.search(
            r"\b(after|once|first|separately|submit)\b",
            source,
            re.I
        )

        and re.search(
            r"\brenew\b[^.!?;]+[.!]\s+(?:I|we|you)\s*$",
            source[:match.start()],
            re.I
        )
    ):

        goal = goals[0]

        # Remove reversed dependencies

        for item in tasks:

            if item.id in required:

                item.dependencies = [

                    i for i in item.dependencies

                    if i != goal.id
                ]

        # Merge renewal and submission

        _merge(
            tasks,
            goal,
            submission
        )
# ============================================================
# NORMALIZE EVENT TIMES FOR COMPARISON
# ============================================================

def _time(value: str) -> str:

    value = " ".join(
        value.casefold().split()
    ).rstrip(".!?")

    return re.sub(
        r"^(on|for)\s+",
        "",
        value
    )


# ============================================================
# EVENT RECOVERY AND DUPLICATE PREVENTION
# ============================================================

def _events(
    tasks: list[Task],
    source: str
) -> None:

    for m in re.finditer(

        r"\b((?:online |offline |driving )?"
        r"(?:assessment|exam|interview|meeting|test)) "
        r"(?:will be held|will be conducted|is scheduled) "
        r"(?:on|for) ([^.!?;\n]+)",

        source,
        re.I
    ):

        name, when = m.groups()

        when = when.strip()

        if not when:
            continue

        kind = name.split()[-1].casefold()

        matches = []

        # Identify existing scheduled events

        for t in tasks:

            title = t.title.casefold().strip(" .!?")

            title = re.sub(
                r"^(?:attend|take|join) (?:the )?",
                "",
                title
            )

            if title not in (
                name.casefold(),
                kind
            ):
                continue

            stamp = (
                t.scheduled_text
                or t.deadline_text
            )

            # Compare normalized event times

            if (
                stamp
                and _time(stamp) == _time(when)
            ):

                matches.append(t)

            elif (
                not stamp
                and when.casefold()
                in t.evidence.casefold()
            ):

                matches.append(t)

        # Merge duplicate events

        if matches:

            event = matches[0]

            for duplicate in matches[1:]:

                _merge(
                    tasks,
                    event,
                    duplicate
                )

        else:

            # Recover missing scheduled event

            event = Task(
                id=_new_id(tasks),
                title=name.capitalize(),
                evidence=m.group(),
                deadline_text=None,
                scheduled_text=when,
                dependencies=[]
            )

            tasks.append(event)

        # Restore verified event information

                # Restore descriptive event titles

        if event.title.strip().casefold() == kind:

            event.title = name.capitalize()

        event.scheduled_text = when

        event.deadline_text = None

        # Remove guessed registration dependencies
        # for a standalone scheduled event

        if (
            re.search(
                r"(?:^|[.!?;\n])\s*(?:the )?$",
                source[:m.start()],
                re.I
            )

            and len(
                re.findall(
                    rf"\b{kind}\b",
                    source,
                    re.I
                )
            ) == 1

            and len(
                re.findall(
                    r"\bregistration\b",
                    source,
                    re.I
                )
            ) == 1

            and not re.search(
                r"\b(only|after|once|if|unless|required|"
                r"registered|prerequisite|eligible for)\b",
                source,
                re.I
            )
        ):

            regs = {

                t.id for t in tasks

                if re.search(
                    r"\bregistration\b",
                    t.title,
                    re.I
                )
            }

            event.dependencies = [

                i for i in event.dependencies

                if i not in regs
            ]


# ============================================================
# MAIN TASK RECOVERY AND ORDERING
# ============================================================

# ============================================================
# CUSTOM GRAPH VALIDATION ERROR
# ============================================================

class _GraphError(ValueError):
    pass


# ============================================================
# VALIDATE AND ORDER TASK DEPENDENCIES
# ============================================================

def _ordered(
    tasks: list[Task]
) -> list[Task]:

    ids = {
        t.id for t in tasks
    }

    # Check duplicate IDs

    if len(ids) != len(tasks):

        raise _GraphError(
            "Duplicate task IDs"
        )

    # Validate dependency references

    for t in tasks:

        deps = set(t.dependencies)

        if (
            len(deps) != len(t.dependencies)
            or not deps.issubset(ids)
        ):

            raise _GraphError(
                f"Invalid dependencies for task {t.id}"
            )

    ordered: list[Task] = []

    done: set[int] = set()

    # Topological task ordering

    while len(ordered) < len(tasks):

        ready = [

            t for t in tasks

            if t.id not in done

            and done.issuperset(
                t.dependencies
            )
        ]

        # Identify circular dependencies

        if not ready:

            blocked = {

                t.id: sorted(
                    set(t.dependencies) - done
                )

                for t in tasks

                if t.id not in done
            }

            raise _GraphError(
                f"Blocked task IDs and prerequisites: {blocked}"
            )

        # Prefer available actions over scheduled events

        chosen = min(
            ready,
            key=lambda t: bool(t.scheduled_text)
        )

        ordered.append(chosen)

        done.add(chosen.id)

    return ordered


# ============================================================
# PREVENT DUPLICATE INTERVIEW EVENTS
# ============================================================

def _merge_interviews(
    tasks: list[Task],
    source: str
) -> None:

    text = " ".join(
        source.casefold().split()
    )

    # Avoid merging separate interview requirements

    if len(
        re.findall(
            r"\binterview\b",
            text
        )
    ) != 1:

        return


    # Verify that the source contains
    # a verification interview

    if not re.search(
        r"\bverification interview\b",
        text
    ):

        return


    # Normalize event titles

    def title(task):

        name = " ".join(
            task.title.casefold().split()
        ).rstrip(".!?")

        return re.sub(
            r"^(?:attend |join )?(?:the )?",
            "",
            name
        )


    # Normalize scheduled times

    def slot(task):

        when = " ".join(

            (task.scheduled_text or "")
            .casefold()
            .split()

        )

        return re.sub(
            r"^(?:on|for) ",
            "",
            when.rstrip(".!?")
        )


    # Identify specific interview tasks

    specific = [

        task for task in tasks

        if title(task) == "verification interview"

    ]


    # Identify generic interview tasks

    generic = [

        task for task in tasks

        if title(task) == "interview"

    ]


    if (
        len(specific) != 1
        or len(generic) != 1
    ):

        return


    keep = specific[0]

    other = generic[0]


    # Verify that both tasks have the same time

    when = slot(keep)


    if (
        not when
        or when != slot(other)
        or when not in text
    ):

        return


    # Protect unrelated deadline tasks

    if (
        keep.deadline_text
        or other.deadline_text
        or keep.id == other.id
    ):

        return


    # Avoid introducing circular dependencies

    if (
        keep.id in other.dependencies
        or other.id in keep.dependencies
    ):

        return


    # Reuse existing duplicate merging logic

    _merge(
        tasks,
        keep,
        other
    )


# ============================================================
# SAFE TASK RECOVERY AND ORDERING
# ============================================================

def complete_items(
    tasks: list[Task],
    source: str
) -> list[Task]:

    logger = logging.getLogger(
        "uvicorn.error"
    )

    # Validate original AI-generated dependencies

        # Validate original AI-generated dependencies

    _ordered(tasks)

    # Create independent task copies

    tasks = [
        t.model_copy(deep=True)
        for t in tasks
    ]

    # Remove workflow instructions incorrectly
    # classified as scheduled dates

    for task in tasks:

        stamp = (
            task.scheduled_text or ""
        ).strip().rstrip(".!?")

        if re.fullmatch(
            r"before\s+(?:submission|submitting"
            r"(?:\s+(?:(?:the|your|their)\s+)?"
            r"(?:application|form|claim))?)",
            stamp,
            re.I
        ) and stamp.casefold() in source.casefold():

            task.scheduled_text = None

    # Preserve original valid tasks

    current = tasks

    # Attempt document recovery

    for merge in (True, False):

        # Create independent copies to prevent
        # corruption of the original task graph

        trial = [

            t.model_copy(deep=True)

            for t in tasks
        ]

        # Recover document requirements

            # Review original AI output before document recovery

        allow_uploads = review_tasks(
            tasks,
            source
        )

        # Recover documents only when requirements are clear

        if allow_uploads:

            _uploads(
                tasks,
                source
            )

        # Validate recovered dependencies

        try:

            _ordered(trial)

        except _GraphError as exc:

            logger.warning(
                "Rejected upload recovery merge=%s: %s",
                merge,
                exc
            )

            continue

        # Accept only valid recovery results

        current = trial

        break

    # Create independent copies for event recovery

    trial = [

        t.model_copy(deep=True)

        for t in current
    ]

    # Recover and deduplicate scheduled events

    _events(
        trial,
        source
    )

    _merge_interviews(
    tasks,
    source
    )
    # Validate the final dependency graph

    try:

        return _ordered(trial)

    except _GraphError as exc:

        logger.warning(
            "Rejected event recovery: %s",
            exc
        )

        # Preserve the last valid dependency graph

        return _ordered(current)