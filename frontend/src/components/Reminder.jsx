import { useEffect, useState } from "react"
import Stuck from "./Stuck"

const minute = 60000

// Indian Standard Time offset
const offset = 330 * minute


// Convert timestamp into IST date and time

function ist(ms) {

    return new Date(ms + offset)
        .toISOString()
        .slice(0, 16)
}


// Convert IST input into timestamp

function stamp(value) {

    return Date.parse(value + ":00+05:30")
}


// Display readable reminder time

function display(ms) {

    return ist(ms).replace("T", " ") + " IST"
}


// Recognize explicit English dates with IST

function suggest(text) {

    const match = (text || "").trim().match(

        /^(?:(?:by|before|on|for)\s+)?([a-z]+)\s+(\d{1,2}),?\s+(\d{4})\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s+IST\.?$/i

    )

    if (!match) return ""

    const months = [
        "january",
        "february",
        "march",
        "april",
        "may",
        "june",
        "july",
        "august",
        "september",
        "october",
        "november",
        "december"
    ]

    const name = match[1].toLowerCase()

    const month = months.findIndex(

        item =>
            item === name ||
            item.slice(0, 3) === name

    )

    const hour = Number(match[4])

    const mins = Number(match[5] || 0)

    if (
        Number(match[3]) < 1000 ||
        month < 0 ||
        hour < 1 ||
        hour > 12 ||
        mins > 59
    ) {

        return ""
    }

    const h =
        hour % 12 +
        (
            match[6].toLowerCase() === "pm"
                ? 12
                : 0
        )

    const date = new Date(

        Date.UTC(
            Number(match[3]),
            month,
            Number(match[2]),
            h,
            mins
        )
    )

    return date.getUTCMonth() === month

        ? ist(date.getTime() - offset)

        : ""
}


// Find the first unfinished prerequisite

function firstStep(
    plan,
    task,
    seen = new Set()
) {

    if (!task || seen.has(task.id)) {
        return null
    }

    seen.add(task.id)

    const id = task.dependencies.find(

        dependency =>
            !plan.completed.includes(dependency)

    )

    if (id == null) {
        return task
    }

    return firstStep(

        plan,

        plan.tasks.find(item => item.id === id),

        seen

    )
}


// Find all reminders that are due

function dueItems(plans, now) {

    return plans.flatMap(plan =>

        plan.tasks.flatMap(task => {

            const r = task.reminder

            if (
                !r ||
                r.at > now ||
                plan.completed.includes(task.id)
            ) {

                return []
            }

            return [{
                plan,
                task,
                r,
                step: firstStep(plan, task)
            }]

        })

    ).sort((a, b) => a.r.at - b.r.at)
}


// Reminder scheduling component

export function ReminderEditor({
    task,
    locked,
    update
}) {

    const r = task.reminder

    const source =
        task.deadline_text ||
        task.scheduled_text

    const [target, setTarget] = useState(

        () => r?.target

            ? ist(r.target)

            : suggest(source)

    )

    const [when, setWhen] = useState(

        () => r ? ist(r.at) : ""

    )

    const [error, setError] = useState("")


    function schedule() {

        const at = stamp(when)

        const end = target
            ? stamp(target)
            : null

        if (
            !Number.isFinite(at) ||
            at <= Date.now()
        ) {

            setError(
                "Choose a future reminder time."
            )

            return
        }

        if (source && !target) {

            setError(
                "Confirm the date and time first."
            )

            return
        }

        if (
            target &&
            (
                !Number.isFinite(end) ||
                at >= end
            )
        ) {

            setError(
                "Choose a reminder before the deadline or event."
            )

            return
        }

        setError("")

        update({

            at,

            target: end,

            snoozes: 0

        })
    }


    return (

        <details className="reminder-editor">

            <summary>

                {r

                    ? "Reminder · " + display(r.at)

                    : "Set reminder"

                }

            </summary>

            <p>
                All times are in Indian Standard Time.
            </p>

            {source && (

                <label>

                    Confirm{" "}

                    {task.deadline_text

                        ? "deadline"

                        : "event time"

                    }

                    {" · "}

                    {source}

                    <input

                        type="datetime-local"

                        value={target}

                        onChange={e =>
                            setTarget(e.target.value)
                        }

                    />

                </label>
            )}

            <label>

                Remind me at

                <input

                    type="datetime-local"

                    value={when}

                    onChange={e =>
                        setWhen(e.target.value)
                    }

                />

            </label>


            {target && Number.isFinite(stamp(target)) && (

                <button

                    type="button"

                    disabled={locked}

                    onClick={() =>

                        setWhen(

                            ist(stamp(target) - 60 * minute)

                        )

                    }

                >

                    1 hour before

                </button>
            )}


            <button

                type="button"

                disabled={locked}

                onClick={() =>

                    setWhen(

                        ist(Date.now() + 2 * minute)

                    )

                }

            >

                Test in 1–2 minutes

            </button>


            <button

                type="button"

                onClick={schedule}

                disabled={locked}

            >

                Save reminder

            </button>


            {r && (

                <button

                    type="button"

                    disabled={locked}

                    onClick={() => update(null)}

                >

                    Cancel reminder

                </button>

            )}


            {error && (

                <p role="alert">
                    {error}
                </p>

            )}

        </details>

    )
}


// Display due reminders across all saved plans

// ============================================================
// ADAPTIVE FOLLOW-UP SYSTEM
// ============================================================

// Temporary testing duration - 15 seconds

const snoozeMs = 10 * minute


export function ReminderInbox({

    plans,

    locked,

    update,

    show

}) {

    const [now, setNow] = useState(
        () => Date.now()
    )


    // Check reminders every five seconds

    useEffect(() => {

        const tick = () => setNow(Date.now())

        const id = setInterval(tick, 5000)

        window.addEventListener("focus", tick)


        return () => {

            clearInterval(id)

            window.removeEventListener("focus", tick)

        }

    }, [])



    return dueItems(plans, now).map(

        ({ plan, task, step, r }) => {


            // Track postponements for the current action

            const count =

                step && r.snoozedStepId === step.id

                    ? (r.snoozes ?? 0)

                    : 0



            // Reschedule reminder

            function snooze() {

                update(

                    plan,

                    task,

                    {

                        ...r,

                        at: Date.now() + snoozeMs,

                        snoozes: count + 1,

                        snoozedStepId: step?.id ?? null

                    }

                )

            }



            return (

                <article

                    key={plan.id + ":" + task.id}

                    className="reminder"

                >

                    <small>REMINDER</small>

                    <b>{task.title}</b>


                    {/* Deadline or event */}

                    {r.target && (

                        <p>

                            {task.deadline_text

                                ? "Deadline"

                                : "Event"

                            }

                            {" · "}

                            {display(r.target)}

                            {r.target <= now &&

                                " · Time reached"

                            }

                        </p>

                    )}


                    {/* Dynamic next step */}

                    <p>

                        {step

                            ? "Next step · " + step.title

                            : "Review the prerequisites."

                        }

                    </p>



                    {/* First postponement */}

                    {count === 1 && (

                        <p>

                            You postponed this step once.

                        </p>

                    )}



                    {/* Repeated postponement */}

                    {count >= 2 &&

                        step &&

                        !step.scheduled_text && (

                            <>

                                <p>

                                    You've postponed this step
                                    {" "}
                                    {count}
                                    {" "}
                                    times. Would a smaller step help?

                                </p>


                                <Stuck

                                    key={step.id}

                                    row={plan}

                                    task={step}

                                    locked={locked}

                                    show={show}

                                />

                            </>

                        )}



                    {/* Open existing plan */}

                    <button

                        type="button"

                        disabled={locked}

                        onClick={() => show(plan)}

                    >

                        Open plan

                    </button>



                    {/* Snooze reminder */}

                    {(

                        !r.target ||

                        now + snoozeMs < r.target

                    ) && (

                            <button

                                type="button"

                                disabled={locked}

                                onClick={snooze}

                            >

                                Snooze{" "}

                                {snoozeMs / 1000 < 60

                                    ? snoozeMs / 1000 + " seconds"

                                    : snoozeMs / minute + " minutes"

                                }

                            </button>

                        )}



                    {/* Dismiss reminder */}

                    <button

                        type="button"

                        disabled={locked}

                        onClick={() =>

                            update(plan, task, null)

                        }

                    >

                        Dismiss reminder

                    </button>

                </article>

            )

        }

    )

}