import { useEffect, useState } from "react"

import DeadlineUpdate from "./DeadlineUpdate"


// ============================================================
// PREPARE TASK SUMMARIES
// ============================================================

function summary(tasks) {

    return tasks

        .filter(t => t.origin !== "unblock")

        .map(t => ({

            title: t.title,

            deadline: t.deadline_text || "",

            event: t.scheduled_text || ""

        }))
}


// ============================================================
// DISPLAY TASKS
// ============================================================

function TaskList({ tasks }) {

    return (

        <ul>

            {summary(tasks).map((t, i) => (

                <li key={i}>

                    {t.title}

                    {t.deadline &&
                        " · Deadline " + t.deadline
                    }

                    {t.event &&
                        " · Scheduled " + t.event
                    }

                </li>

            ))}

        </ul>

    )
}


// ============================================================
// SEMANTIC DUPLICATE DETECTION
// ============================================================

export default function SemanticReview({

    plan,
    plans,
    setPlan,
    show,
    onApplied,
    onCancel,
    notice,
    locked,
    setBusy

}) {

    const [row, setRow] = useState(null)

    const [failed, setFailed] = useState(false)


    useEffect(() => {

        const controller = new AbortController()

        let active = true


        const expiry = setTimeout(

            () => controller.abort(),

            15000

        )


        async function check() {

            try {

                console.log(
                    "Semantic comparison started"
                )


                // Retrieve up to five saved plans

                const candidates = plans

                    .filter(p => summary(p.tasks).length)

                    .slice(0, 5)


                console.log(
                    "Candidate plans:",
                    candidates.length
                )


                let number = 0


                if (candidates.length) {

                    console.log(
                        "Calling /api/tasks/compare"
                    )


                    const response = await fetch(

                        "/api/tasks/compare",

                        {

                            method: "POST",

                            headers: {
                                "Content-Type": "application/json"
                            },

                            signal: controller.signal,

                            body: JSON.stringify({

                                incoming: summary(plan.tasks),

                                saved: candidates.map(
                                    p => summary(p.tasks)
                                )

                            })

                        }

                    )


                    if (!response.ok) {

                        throw new Error(
                            "Comparison failed: HTTP " +
                            response.status
                        )
                    }


                    const result = await response.json()


                    number = result.match


                    console.log(
                        "Semantic match result:",
                        number
                    )


                    if (

                        !Number.isInteger(number) ||

                        number < 0 ||

                        number > candidates.length

                    ) {

                        throw new Error(
                            "Invalid comparison response."
                        )
                    }
                }


                if (!active) return


                // Similar plan found

                if (number) {

                    setRow(
                        candidates[number - 1]
                    )

                } else {

                    // Continue normal plan creation

                    setPlan(old =>

                        old === plan

                            ? {
                                ...old,
                                allowCopy: true
                            }

                            : old

                    )
                }

            } catch (err) {

                if (active) {

                    console.error(
                        "Semantic comparison error:",
                        err.message
                    )

                    setFailed(true)
                }

            } finally {

                clearTimeout(expiry)
            }
        }


        const start = setTimeout(
            check,
            150
        )


        return () => {

            active = false

            clearTimeout(start)

            clearTimeout(expiry)

            controller.abort()
        }

    }, [plan, plans, setPlan])


    // ==========================================================
    // IDENTIFY POTENTIAL DEADLINE CHANGES
    // ==========================================================

    const old = row?.tasks.filter(
        t => t.deadline_text
    ) || []


    const fresh = plan.tasks.filter(
        t => t.deadline_text
    )


    const proposed =

        old.length === 1 &&

            fresh.length === 1 &&

            !fresh[0].scheduled_text

            ? fresh[0].deadline_text

            : null


    // ==========================================================
    // COMPARISON INTERFACE
    // ==========================================================

    return (

        <section
            className="duplicate-notice"
            aria-live="polite"
        >

            {row ? (

                <>

                    <h2>
                        Could this be the same plan?
                    </h2>


                    <p>
                        Kaarya AI found a similar saved plan.
                        Review both before continuing.
                    </p>


                    <h3>

                        Saved · {row.completed.length}

                        {" "}of{" "}

                        {row.tasks.length} completed

                    </h3>


                    <TaskList tasks={row.tasks} />


                    <h3>
                        New notice
                    </h3>


                    <TaskList tasks={plan.tasks} />


                    {/* Deadline revision */}

                    {proposed && (

                        <DeadlineUpdate

                            row={row}

                            notice={notice}

                            locked={locked}

                            show={show}

                            setBusy={setBusy}

                            onApplied={onApplied}

                            proposed={proposed}

                        />

                    )}


                    {/* Open saved plan */}

                    <button

                        disabled={locked}

                        onClick={() => {

                            show(row)

                            onApplied()

                        }}

                    >

                        Open existing plan

                    </button>

                </>

            ) : (

                <p>

                    {failed

                        ? "Comparison unavailable. Your draft is ready."

                        : "Checking for similar plans..."

                    }

                </p>

            )}


            {/* Continue with separate plan */}

            <button

                disabled={locked}

                onClick={() =>

                    setPlan({

                        ...plan,

                        allowCopy: true

                    })

                }

            >

                {row

                    ? "Review as separate plan"

                    : "Continue without comparison"

                }

            </button>


            {/* Cancel comparison */}

            <button

                disabled={locked}

                onClick={onCancel}

            >

                Cancel

            </button>

        </section>

    )
}