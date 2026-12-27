import { useState } from "react"
import { supabase } from "../services/supabase"

export default function Stuck({
    row,
    task,
    locked,
    show
}) {

    const [reason, setReason] = useState("")
    const [steps, setSteps] = useState([])
    const [selected, setSelected] = useState([])
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")

    const disabled = locked || busy

    const chosen = steps.filter(
        step => selected.includes(step)
    )


    // Clear existing suggestions

    function clearSuggestions() {

        setSteps([])
        setSelected([])
        setError("")

    }


    // Request suggestions from Sarvam AI

    async function suggest() {

        clearSuggestions()

        setBusy(true)

        try {

            const res = await fetch(
                "/api/tasks/unblock",
                {

                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify({

                        title: task.title,

                        reason: reason.trim()

                    })

                }
            )


            const data = await res.json()


            if (
                !res.ok ||
                !Array.isArray(data.steps) ||
                !data.steps.length
            ) {

                throw new Error(

                    typeof data.detail === "string"

                        ? data.detail

                        : "Could not load suggestions."

                )

            }


            setSteps(data.steps)


        } catch (err) {

            setError(err.message)

        } finally {

            setBusy(false)

        }

    }


    // Add approved suggestions to existing plan

    async function apply() {

        if (disabled || !chosen.length) return

        setBusy(true)
        setError("")


        try {

            // Maintain the task limit

            if (row.tasks.length + chosen.length > 15) {

                throw new Error(
                    "This plan can contain up to 15 tasks."
                )

            }


            // Prevent duplicate tasks

            const names = new Set(

                row.tasks.map(
                    t => t.title.trim().toLowerCase()
                )

            )


            if (
                chosen.some(
                    s => names.has(s.trim().toLowerCase())
                )
            ) {

                throw new Error(
                    "Uncheck steps already in your plan."
                )

            }


            // Generate unique task IDs

            const start = Math.max(
                ...row.tasks.map(t => t.id)
            ) + 1


            // Create smaller prerequisite tasks

            const added = chosen.map((title, i) => ({

                id: start + i,

                title,

                origin: "unblock",

                evidence: null,

                deadline_text: null,

                scheduled_text: null,

                dependencies:

                    i === 0

                        ? [...task.dependencies]

                        : [start + i - 1]

            }))


            // Restructure task dependencies

            const tasks = row.tasks.flatMap(t =>

                t.id !== task.id

                    ? [t]

                    : [

                        ...added,

                        {

                            ...t,

                            dependencies: [

                                ...t.dependencies,

                                added.at(-1).id

                            ]

                        }

                    ]

            )


            // Save updated plan in Supabase

            const result = await supabase

                .from("kaarya_plans")

                .update({

                    tasks,

                    version: row.version + 1

                })

                .eq("id", row.id)

                .eq("version", row.version)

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


            // Refresh dashboard

            show(result.data)


        } catch (err) {

            setError(err.message)

        } finally {

            setBusy(false)

        }

    }


    // User interface

    return (

        <details className="reminder-editor stuck-box">

            <summary>

                I'm stuck

            </summary>


            <label>

                What is stopping you?
                Leave out personal details.

                <textarea

                    rows={3}

                    maxLength={500}

                    disabled={disabled}

                    value={reason}

                    placeholder="My certificate hasn't arrived yet."

                    onChange={e => {

                        setReason(e.target.value)

                        clearSuggestions()

                    }}

                />

            </label>


            <button

                type="button"

                disabled={disabled || !reason.trim()}

                onClick={suggest}

            >

                {busy

                    ? "Working…"

                    : "Suggest smaller steps"

                }

            </button>


            {steps.length > 0 && (

                <>

                    <p>

                        Choose only the steps you need.
                        Each checked step will be required
                        before “{task.title}”, in the order shown.

                    </p>


                    {steps.map(step => (

                        <label key={step}>

                            <input

                                type="checkbox"

                                style={{
                                    width: "auto",
                                    marginRight: 8
                                }}

                                checked={selected.includes(step)}

                                disabled={disabled}

                                onChange={e =>

                                    setSelected(

                                        e.target.checked

                                            ? [...selected, step]

                                            : selected.filter(
                                                s => s !== step
                                            )

                                    )

                                }

                            />

                            {step}

                        </label>

                    ))}


                    <button

                        type="button"

                        disabled={disabled || !chosen.length}

                        onClick={apply}

                    >

                        Add steps to plan

                    </button>


                    <button

                        type="button"

                        disabled={disabled}

                        onClick={clearSuggestions}

                    >

                        Discard

                    </button>

                </>

            )}


            {error && (

                <p role="alert">

                    {error}

                </p>

            )}

        </details>

    )

}