import { useState } from "react"

import { supabase } from "../services/supabase"


// ============================================================
// MONTH NAMES
// ============================================================

const months = (
  "january february march april may june july " +
  "august september october november december"
).split(" ")


// ============================================================
// CONVERT EXPLICIT IST DATES INTO TIMESTAMPS
// ============================================================

function parseIST(value) {

  if (typeof value !== "string") return null

  const text = value
    .trim()
    .replace(/^(?:before|by|on)\s+/i, "")
    .replace(/\.$/, "")
    .replace(/\s+/g, " ")
    .replace(/^(\d{1,2}) ([a-z]+) /i, "$2 $1 ")


  const m = text.match(
    /^([a-z]+) (\d{1,2}),? (\d{4}) (?:at )?(\d{1,2})(?::([0-5]\d))? ?(am|pm) IST$/i
  )

  if (!m) return null


  const month = months.findIndex(name =>
    [name, name.slice(0, 3)].includes(
      m[1].toLowerCase()
    )
  )

  const day = Number(m[2])

  const year = Number(m[3])

  const hour = Number(m[4])

  if (
    month < 0 ||
    hour < 1 ||
    hour > 12
  ) {
    return null
  }


  const h =
    hour % 12 +
    (m[6].toLowerCase() === "pm" ? 12 : 0)


  const local = new Date(
    Date.UTC(
      year,
      month,
      day,
      h,
      Number(m[5] || 0)
    )
  )


  // Reject impossible dates such as February 30

  if (
    local.getUTCMonth() !== month ||
    local.getUTCDate() !== day
  ) {
    return null
  }


  // IST = UTC + 5 hours 30 minutes

  return local.getTime() - 330 * 60000
}


// ============================================================
// NORMALIZE TASK TITLES
// ============================================================

function subject(title) {

  return title
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(
      /^(?:complete|submit|finish) (?:the |your )?/,
      ""
    )
}


// ============================================================
// DETECT A REVISED DEADLINE
// ============================================================

function detect(row, notice) {

  const text = notice
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\.$/, "")


  // Ignore ordinary notices

  if (
    !/\bdeadline\b/i.test(text) ||
    !/\b(?:extended|revised|moved|changed|updated)\b/i.test(text)
  ) {
    return null
  }


  // Supported deadline revision patterns

  const m = text.match(
    /^(?:the )?(?:deadline for (.+?)|(.+?) deadline) (?:has been |is |was )?(extended|revised|moved|changed|updated) (?:from (.+?) )?to (.+)$/i
  )


  if (!m) {

    return {
      error:
        "Paste one deadline change with a task name and a full IST date."
    }
  }


  const name = subject(m[1] || m[2])


  // Match the saved task

  const matches = row.tasks.filter(
    t => subject(t.title) === name
  )


  if (matches.length !== 1) {

    return {
      error: "No unique task match in this plan."
    }
  }


  const task = matches[0]


  // Protect completed tasks and scheduled events

  if (
    row.completed.includes(task.id) ||
    task.scheduled_text ||
    !task.deadline_text
  ) {

    return {
      error:
        "Only unfinished tasks with an existing deadline can be updated."
    }
  }


  const old = parseIST(task.deadline_text)

  const target = parseIST(m[5])


  // Validate both dates

  if (old === null || target === null) {

    return {
      error:
        "Both dates need a month, day, year, time and IST."
    }
  }


  // Verify the previous date if supplied

  if (
    m[4] &&
    parseIST(m[4]) !== old
  ) {

    return {
      error:
        "The old date in the notice differs from the saved deadline."
    }
  }


  // Prevent duplicate updates

  if (old === target) {

    return {
      error: "This deadline is already saved."
    }
  }


  // Reject invalid extensions and past dates

  if (
    target <= Date.now() ||
    (
      m[3].toLowerCase() === "extended" &&
      target < old
    )
  ) {

    return {
      error:
        "Check the proposed date. It is past or contradicts the extension."
    }
  }


  return {
    task,
    old,
    target,
    date: m[5]
  }
}


// ============================================================
// DISPLAY TIME IN IST
// ============================================================

function ist(ms) {

  return new Date(ms).toLocaleString(
    "en-IN",
    {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short"
    }
  ) + " IST"
}


// ============================================================
// MAIN COMPONENT
// ============================================================

export default function DeadlineUpdate({
  row,
  notice,
  locked,
  show,
  setBusy,
  onApplied
}) {

  const [choice, setChoice] = useState("")

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState("")

  const [ignored, setIgnored] = useState(false)


  const change = detect(row, notice)


  if (!change || ignored) {
    return null
  }


  if (change.error) {

    return (
      <p role="status">
        {change.error}
      </p>
    )
  }


  const {
    task,
    old,
    target,
    date
  } = change


  const r = task.reminder

  const options = []


  // ==========================================================
  // REMINDER RESCHEDULING OPTIONS
  // ==========================================================

  if (r) {

    const shifted = target - (old - r.at)


    // Preserve the original lead time

    if (
      r.target === old &&
      !r.snoozes &&
      r.at < old &&
      shifted > Date.now()
    ) {

      options.push([
        "move",
        shifted,
        "Keep the same lead time"
      ])
    }


    // Keep a valid existing reminder

    if (
      r.at > Date.now() &&
      r.at < target
    ) {

      options.push([
        "keep",
        r.at,
        "Keep the original time"
      ])
    }


    // Offer a reminder one hour before the new deadline

    if (
      target - 3600000 > Date.now() &&
      !options.some(
        o => o[1] === target - 3600000
      )
    ) {

      options.push([
        "hour",
        target - 3600000,
        "One hour before"
      ])
    }


    options.push([
      "remove",
      null,
      "Remove this reminder"
    ])
  }


  // ==========================================================
  // APPLY THE APPROVED CHANGE
  // ==========================================================

  async function apply() {

    if (locked || saving) return


    const selected = options.find(
      o => o[0] === choice
    )


    if (r && !selected) return


    const at = selected?.[1]


    if (
      target <= Date.now() ||
      (at != null && at <= Date.now())
    ) {

      setError(
        "That time has passed. Review the deadline and reminder."
      )

      return
    }


    // Preserve the existing task information

    const updated = {

      ...task,

      deadline_text: date,

      deadline_update: {

        previous: task.deadline_text,

        evidence: notice.trim()

      }
    }


    // Update reminder only after user approval

    if (r) {

      updated.reminder = at == null

        ? null

        : {
            ...r,

            at,

            target,

            snoozes: 0,

            snoozedStepId: null
          }
    }


    // Preserve all other tasks

    const tasks = row.tasks.map(
      t => t.id === task.id ? updated : t
    )


    setSaving(true)

    setBusy("Saving deadline…")

    setError("")


    try {

      const {
        data,
        error: dbError
      } = await supabase

        .from("kaarya_plans")

        .update({

          tasks,

          version: row.version + 1

        })

        .eq("id", row.id)

        .eq("version", row.version)

        .select()

        .maybeSingle()


      if (dbError) {
        throw dbError
      }


      // Protect against simultaneous updates

      if (!data) {

        throw new Error(
          "The plan changed. Refresh and check it again."
        )
      }


      show(data)

      onApplied()

    } catch (err) {

      setError(
        err.message ||
        "Could not update the deadline."
      )

    } finally {

      setSaving(false)

      setBusy("")
    }
  }


  // ==========================================================
  // USER INTERFACE
  // ==========================================================

  return (

    <div className="deadline-update">

      <h3>
        Deadline change detected
      </h3>


      <strong>
        {task.title}
      </strong>


      <p>
        Current · {task.deadline_text}
      </p>


      <p>
        Proposed · {date}
      </p>


      {r ? (

        <label>

          Reminder · {ist(r.at)}

          <select
            value={choice}
            disabled={locked || saving}
            onChange={e =>
              setChoice(e.target.value)
            }
          >

            <option value="">
              Choose what to do with the reminder
            </option>


            {options.map(([key, time, label]) => (

              <option key={key} value={key}>

                {label}

                {time ? " · " + ist(time) : ""}

              </option>

            ))}

          </select>

        </label>

      ) : (

        <p>
          No reminder is set for this task.
        </p>

      )}


      <button
        type="button"
        onClick={apply}
        disabled={
          locked ||
          saving ||
          (!!r && !choice)
        }
      >

        {saving
          ? "Saving…"
          : "Approve deadline change"
        }

      </button>


      <button
        type="button"
        disabled={locked || saving}
        onClick={() => setIgnored(true)}
      >

        Keep current deadline

      </button>


      {error && (

        <p role="alert">
          {error}
        </p>

      )}

    </div>
  )
}