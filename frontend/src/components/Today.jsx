import Stuck from "./Stuck"
import ActionVoice from "./ActionVoice"
import AskPlan from "./AskPlan"
import DeadlineUpdate from "./DeadlineUpdate"
import DraftReview from "./DraftReview"
import { possibleMatch } from "../services/duplicateCheck"
import SemanticReview from "./SemanticReview"

import { useEffect, useState } from "react"
import { supabase } from "../services/supabase"
import {
    ReminderEditor,
    ReminderInbox
} from "./Reminder"
import PushControls from "./PushControls"
// Database table
const table = () => supabase.from("kaarya_plans")

export default function Today({
    plan,
    setPlan,
    busy,
    setBusy,
    notice = "",
    onApplied,
    duplicate,
    onSeparate,
    onCancel
}) {

    const [plans, setPlans] = useState([])
    const [pending, setPending] = useState(true)
    const [error, setError] = useState("")

    // Load saved plans when the application opens

    useEffect(() => {

        let active = true

        async function load() {

            const { data, error } =
                await supabase.auth.getSession()

            if (error) throw error

            if (!data.session) return

            const result = await table()
                .select("*")
                .order("created_at", {
                    ascending: false
                })

            if (result.error) throw result.error

            if (active) {
                setPlans(result.data)
            }
        }

        load()
            .catch(err => {
                if (active) setError(err.message)
            })
            .finally(() => {
                if (active) setPending(false)
            })

        return () => {
            active = false
        }

    }, [])

    // Identify the current plan

    const current = plans[0]

    const tasks =
        plan?.tasks ?? current?.tasks ?? []

    const done =
        plan ? [] : current?.completed ?? []

    const locked = pending || !!busy

    // Find incomplete dependencies

    const missing = task =>
        task.dependencies.filter(
            id => !done.includes(id)
        )

    // Calculate the next available action

    const next = tasks.find(task =>

        !done.includes(task.id) &&

        !task.scheduled_text &&

        !missing(task).length &&

        (!plan || task.evidence)

    )

    // Switch between saved plans

    function show(row) {

        setPlans(old => [
            row,
            ...old.filter(p => p.id !== row.id)
        ])
    }

    // Editable task fields

    function field(task, key, label) {

        if (!plan) {
            return task[key]
        }

        return (
            <input
                type="text"
                aria-label={label}
                value={task[key] ?? ""}
                maxLength={key === "title" ? 250 : 300}
                disabled={locked}

                onChange={e => setPlan({

                    ...plan,

                    tasks: tasks.map(item =>

                        item.id === task.id

                            ? {
                                ...item,
                                [key]: e.target.value
                            }

                            : item
                    )
                })}
            />
        )
    }
    async function updateReminder(
        row,
        task,
        reminder
    ) {

        if (locked) return

        setPending(true)

        setError("")

        try {

            if (row.completed.includes(task.id)) {

                throw new Error(
                    "Task already completed."
                )
            }

            if (
                reminder?.target &&
                reminder.at >= reminder.target
            ) {

                throw new Error(
                    "Choose a time before the deadline or event."
                )
            }

            const { data, error } = await table()

                .update({

                    tasks: row.tasks.map(item =>

                        item.id === task.id

                            ? {
                                ...item,
                                reminder
                            }

                            : item

                    ),

                    version: row.version + 1

                })

                .eq("id", row.id)

                .eq("version", row.version)

                .select()

                .maybeSingle()


            if (error) {

                throw error
            }

            if (!data) {

                throw new Error(
                    "This plan changed. Refresh and try again."
                )
            }

            setPlans(old =>

                old.map(plan =>

                    plan.id === data.id

                        ? data

                        : plan

                )

            )

        } catch (err) {

            setError(err.message)

        } finally {

            setPending(false)
        }
    }
    // Save a new plan or complete an existing task

    async function save(task) {

        if (locked) return

        setPending(true)
        setError("")

        try {

            let query

            // Save a newly confirmed plan

            if (plan) {

                const { data, error } =
                    await supabase.auth.getSession()

                if (error) throw error

                // Authenticate a new visitor

                if (!data.session) {

                    const login =
                        await supabase.auth.signInAnonymously()

                    if (login.error) {
                        throw login.error
                    }
                }

                query = table().insert({

                    notice_hash: plan.notice_hash ?? null,

                    tasks: tasks.map(item => ({

                        ...item,

                        title: item.title.trim(),

                        deadline_text:
                            item.deadline_text?.trim() || null,

                        scheduled_text:
                            item.scheduled_text?.trim() || null

                    }))

                })

            } else {

                // Prevent completion of blocked tasks

                if (
                    missing(task).length ||
                    done.includes(task.id)
                ) {
                    return
                }

                // Update completed task IDs

                query = table()

                    .update({

                        completed: [
                            ...done,
                            task.id
                        ],

                        version: current.version + 1

                    })

                    .eq("id", current.id)

                    .eq("version", current.version)
            }

            const result = await query
                .select()
                .maybeSingle()

            if (result.error) {
                throw result.error
            }

            if (!result.data) {
                throw new Error(
                    "Plan changed. Refresh and try again."
                )
            }

            // Update dashboard

            show(result.data)

            // Clear the confirmed draft

            if (plan) {
                setPlan(old =>
                    old === plan ? null : old
                )
            }

        } catch (err) {

            setError(err.message)

        } finally {

            setPending(false)
        }
    }

    // ========================================================
    // SMART DUPLICATE NOTICE DETECTION
    // ========================================================

    const match =
        duplicate?.row ||
        possibleMatch(plan, plans)

    // ========================================================
    // SEMANTIC DETECTION DIAGNOSTICS
    // ========================================================

    console.log(
        "========== SEMANTIC DEBUG =========="
    )

    console.log(
        "Plan available:",
        !!plan
    )

    console.log(
        "Allow copy:",
        plan?.allowCopy
    )

    console.log(
        "Extracted tasks:",
        plan?.tasks?.length
    )

    console.log(
        "Saved plans:",
        plans.length
    )

    console.log(
        "Pending:",
        pending
    )

    console.log(
        "Existing duplicate match:",
        !!match
    )

    console.log(
        "Should run semantic detection:",

        Boolean(

            plan &&

            !plan.allowCopy &&

            plan.tasks.length > 0 &&

            plans.length > 0 &&

            !pending &&

            !match

        )
    )

    console.log(
        "===================================="
    )


    if (match) {

        return (

            <section
                className="duplicate-notice"
                aria-live="polite"
            >


                <h2>

                    {duplicate

                        ? "Notice already saved"

                        : "Possible duplicate"

                    }

                </h2>


                <p>

                    {duplicate

                        ? "This notice matches a previously saved notice."

                        : "The task titles and dates match an existing plan."

                    }

                </p>


                <p>

                    Saved on{" "}

                    {new Date(
                        match.created_at
                    ).toLocaleString()}

                </p>


                <strong>

                    {match.completed.length}

                    {" "}of{" "}

                    {match.tasks.length}

                    {" "}completed

                </strong>


                <ul>

                    {match.tasks.map(t => (

                        <li key={t.id}>

                            {match.completed.includes(t.id)

                                ? "✓ "

                                : ""

                            }

                            {t.title}

                            {" "}

                            {t.deadline_text ||
                                t.scheduled_text ||
                                ""
                            }

                        </li>

                    ))}

                </ul>


                {/* Open previously saved plan */}

                <button

                    disabled={locked}

                    onClick={() => {

                        show(match)

                        onApplied()

                    }}

                >

                    Open existing plan

                </button>


                {/* Allow an intentional separate plan */}

                <button

                    disabled={locked}

                    onClick={() => {

                        if (duplicate) {

                            onSeparate()

                        } else {

                            setPlan({

                                ...plan,

                                allowCopy: true

                            })
                        }

                    }}

                >

                    Create separate plan

                </button>


                {/* Cancel duplicate detection */}

                <button

                    disabled={locked}

                    onClick={onCancel}

                >

                    Cancel

                </button>


            </section>

        )
    }

    // ========================================================
    // SARVAM SEMANTIC DUPLICATE DETECTION
    // ========================================================

    if (

        plan &&

        !plan.allowCopy &&

        plan.tasks.length > 0 &&

        plans.length > 0 &&

        !pending

    ) {

        return (

            <SemanticReview

                key={plan.notice_hash}

                plan={plan}

                plans={plans}

                setPlan={setPlan}

                show={show}

                onApplied={onApplied}

                onCancel={onCancel}

                notice={notice}

                locked={locked}

                setBusy={setBusy}

            />

        )
    }


    // Dashboard UI

    return (

        <section aria-live="polite">

            <h2>
                {plan ? "Review your plan" : "Today"}
            </h2>

            {!plan && current && (

                <PushControls />

            )}

            {!plan && (

                <ReminderInbox

                    plans={plans}

                    locked={locked}

                    update={updateReminder}

                    show={show}

                />

            )}

            {error && (
                <p role="alert">{error}</p>
            )}

            {pending && (
                <p>Syncing…</p>
            )}

            {/* Previously saved plans */}

            {!plan && plans.length > 1 && (

                <select
                    aria-label="Saved plans"
                    value={current.id}
                    disabled={locked}

                    onChange={e => show(
                        plans.find(
                            p => p.id === e.target.value
                        )
                    )}
                >

                    {plans.map(p => (

                        <option
                            key={p.id}
                            value={p.id}
                        >
                            {p.tasks[0].title}
                            {" · "}
                            {new Date(
                                p.created_at
                            ).toLocaleString()}
                        </option>

                    ))}

                </select>
            )}

            {/* Empty dashboard */}

            {!pending && !tasks.length && (

                <p>
                    {busy || (
                        plan
                            ? "No tasks found."
                            : "Create a plan to get started."
                    )}
                </p>

            )}

            {tasks.length > 0 && (

                <>

                    {/* Recommended action */}
                    {!plan && current && notice.trim() && (

                        <DeadlineUpdate

                            key={JSON.stringify([
                                current.id,
                                current.version,
                                notice
                            ])}

                            row={current}

                            notice={notice}

                            show={show}

                            locked={locked}

                            setBusy={setBusy}

                            onApplied={onApplied}

                        />

                    )}

                    {!plan && current && tasks.length > 0 && (

                        <AskPlan
                            key={`${current.id}-${current.version}-${done.join(",")}`}
                            tasks={tasks}
                            done={done}
                            next={next}
                        />

                    )}

                    {plan && plan.tasks.length > 0 && (

                        <DraftReview
                            plan={plan}
                            setPlan={setPlan}
                        />

                    )}

                    <div className="next">

                        <small>Next action</small>

                        <strong>
                            {next?.title || (
                                done.length === tasks.length
                                    ? "Plan complete"
                                    : "No immediate action"
                            )}
                        </strong>

                        {next && (

                            <ActionVoice
                                key={`${plan ? "draft" : current?.id}-${next.id}-${next.title}`}
                                title={next.title}
                            />

                        )}

                    </div>

                    {/* Progress */}

                    <p>
                        {done.length} of {tasks.length}
                        {" "}completed
                    </p>

                    {/* Task cards */}

                    {tasks.map(task => {

                        const waiting = missing(task)

                        const required = tasks.some(
                            item =>
                                item.dependencies.includes(task.id)
                        )

                        return (

                            <article key={task.id}>

                                <b>
                                    {field(
                                        task,
                                        "title",
                                        "Task title"
                                    )}
                                </b>

                                {/* Deadline */}

                                {task.deadline_text != null && (

                                    <div>

                                        Deadline ·{" "}

                                        {field(
                                            task,
                                            "deadline_text",
                                            "Deadline"
                                        )}

                                    </div>

                                )}

                                {/* Scheduled event */}

                                {task.scheduled_text != null && (

                                    <div>

                                        Scheduled ·{" "}

                                        {field(
                                            task,
                                            "scheduled_text",
                                            "Scheduled"
                                        )}

                                    </div>

                                )}

                                {/* Dependencies */}

                                {waiting.length > 0 && (

                                    <div>

                                        Waiting for{" "}

                                        {waiting.map(id =>

                                            tasks.find(
                                                item => item.id === id
                                            )?.title || "#" + id

                                        ).join(", ")}

                                    </div>

                                )}

                                {/* Source evidence */}

                                {task.evidence ? (

                                    <details>

                                        <summary>
                                            View original evidence
                                        </summary>

                                        {task.evidence}

                                    </details>

                                ) : (

                                    <small>

                                        {task.origin === "unblock"

                                            ? "AI-suggested step · Approved by you"

                                            : "Source needs review"

                                        }

                                    </small>

                                )}
                                {/* AI obstacle resolution */}

                                {!plan &&
                                    current &&
                                    next?.id === task.id &&
                                    !done.includes(task.id) && (

                                        <Stuck

                                            key={`${current.id}-${task.id}`}

                                            row={current}

                                            task={task}

                                            locked={locked}

                                            show={show}

                                        />

                                    )}


                                {/* Reminder scheduling */}

                                {!plan &&
                                    current &&
                                    !done.includes(task.id) && (

                                        <ReminderEditor

                                            key={
                                                `${current.id}-${task.id}-${task.reminder?.at ?? "new"}`
                                            }

                                            task={task}

                                            locked={locked}

                                            update={reminder =>

                                                updateReminder(

                                                    current,

                                                    task,

                                                    reminder

                                                )

                                            }

                                        />

                                    )}

                                {/* Draft review */}

                                {plan ? (

                                    !required && tasks.length > 1 && (

                                        <button

                                            disabled={locked}

                                            onClick={() =>

                                                setPlan({

                                                    ...plan,

                                                    tasks: tasks.filter(
                                                        item =>
                                                            item.id !== task.id
                                                    )

                                                })

                                            }

                                        >
                                            Remove from draft
                                        </button>

                                    )

                                ) : done.includes(task.id) ? (

                                    <strong>
                                        ✓ Completed
                                    </strong>

                                ) : (

                                    <button

                                        disabled={
                                            locked ||
                                            waiting.length > 0
                                        }

                                        onClick={() => save(task)}

                                    >

                                        {waiting.length

                                            ? "Waiting for prerequisites"

                                            : "Mark complete"

                                        }

                                    </button>

                                )}

                            </article>

                        )
                    })}

                    {/* Save confirmed plan */}

                    {plan && (

                        <button

                            disabled={
                                locked ||
                                tasks.some(
                                    task => !task.title.trim()
                                )
                            }

                            onClick={() => save()}

                        >

                            Confirm and save plan

                        </button>

                    )}

                </>

            )}

        </section>

    )
}