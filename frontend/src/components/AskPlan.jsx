import { useEffect, useRef, useState } from "react"

import ActionVoice from "./ActionVoice"


// ============================================================
// QUICK QUESTIONS
// ============================================================

const shortcuts = [
  ["next", "What’s next?"],
  ["status", "Task status"],
  ["when", "Key dates"],
  ["progress", "Progress"]
]


// ============================================================
// GENERATE ANSWERS FROM SAVED PLAN DATA
// ============================================================

function answer(
  { kind, task_id },
  tasks,
  done,
  next
) {

  const task = tasks.find(
    t => t.id === task_id
  )

  const selected = task ? [task] : tasks

  const count = tasks.filter(
    t => done.includes(t.id)
  ).length


  // Next recommended action

  if (kind === "next") {

    if (next) {
      return "Start with " + next.title + "."
    }

    return count === tasks.length
      ? "You’ve completed this plan."
      : "No immediate action. Check scheduled events and prerequisites."
  }


  // Completion progress

  if (kind === "progress") {

    return (
      count +
      " of " +
      tasks.length +
      " completed. " +
      (tasks.length - count) +
      " remaining."
    )
  }


  // Deadlines and scheduled events

  if (kind === "when") {

    const dates = selected.flatMap(t => [

      t.deadline_text &&
        t.title + " · Deadline · " + t.deadline_text,

      t.scheduled_text &&
        t.title + " · Scheduled · " + t.scheduled_text

    ]).filter(Boolean)

    return dates.join("\n") ||
      "No date recorded for " +
      (task?.title || "this plan") +
      "."
  }


  // Dependencies and completion status

  if (kind === "status") {

    return selected.map(t => {

      if (done.includes(t.id)) {
        return t.title + " · Completed"
      }

      const waiting = t.dependencies

        .filter(id => !done.includes(id))

        .map(id =>
          tasks.find(item => item.id === id)?.title
          || "Missing task"
        )

      if (waiting.length) {

        return (
          t.title +
          " · Waiting for " +
          waiting.join(", ")
        )
      }

      return t.title + (
        t.scheduled_text
          ? " · Scheduled"
          : " · Ready"
      )

    }).join("\n")
  }


  // Original source evidence

  if (kind === "source" && task) {

  const original =
    task.evidence ||
    "No original quote saved."

  const revision =
    task.deadline_update?.evidence

  if (revision) {

    return (
      task.title +
      "\n\nOriginal notice\n" +
      original +
      "\n\nLatest deadline update\n" +
      revision
    )
  }

  return task.title + " · " + original
}


  // Unsupported questions

  return (
    "Please name one task or ask about your " +
    "next action, progress or dates."
  )
}


// ============================================================
// MAIN ASSISTANT COMPONENT
// ============================================================

export default function AskPlan({
  tasks,
  done,
  next
}) {

  const [question, setQuestion] = useState("")

  const [reply, setReply] = useState(null)

  const [busy, setBusy] = useState(false)

  const [error, setError] = useState("")

  const pending = useRef(null)


  // Cancel requests when switching plans

  useEffect(() => {

    return () => {
      pending.current?.abort()
    }

  }, [])


  // Display the verified answer

  function show(label, intent) {

    setError("")

    setReply({

      label,

      text: answer(
        intent,
        tasks,
        done,
        next
      ),

      focus: intent.kind === "next"
        ? next?.id || 0
        : intent.task_id

    })
  }


  // Ask a natural language question

  async function ask() {

    const label = question.trim()

    if (!label || busy) return

    const controller = new AbortController()

    pending.current = controller

    setBusy(true)

    setError("")

    try {

      const response = await fetch(
        "/api/tasks/ask",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json"
          },

          signal: controller.signal,

          body: JSON.stringify({

            question: label,

            focus: reply?.focus || 0,

            tasks: tasks.map(({ id, title }) => ({
              id,
              title
            }))

          })
        }
      )

      const data = await response.json()

      if (!response.ok) {

        throw new Error(

          typeof data.detail === "string"
            ? data.detail
            : "Could not interpret the question."

        )
      }

      if (!controller.signal.aborted) {

        show(label, data)

        setQuestion("")
      }

    } catch (err) {

      if (!controller.signal.aborted) {
        setError(err.message)
      }

    } finally {

      if (!controller.signal.aborted) {
        setBusy(false)
      }
    }
  }


  return (

    <details className="ask-plan">

      <summary>
        💬 Ask Kaarya
      </summary>


      <div className="ask-buttons">

        {shortcuts.map(([kind, label]) => (

          <button
            key={kind}
            type="button"
            disabled={busy}
            onClick={() =>
              show(label, {
                kind,
                task_id: 0
              })
            }
          >
            {label}
          </button>

        ))}

      </div>


      <input
        type="text"
        aria-label="Ask about this plan"
        placeholder="What’s blocking registration?"
        value={question}
        maxLength={400}
        disabled={busy}

        onChange={e =>
          setQuestion(e.target.value)
        }

        onKeyDown={e => {

          if (
            e.key === "Enter" &&
            !e.nativeEvent.isComposing
          ) {

            e.preventDefault()

            ask()
          }
        }}
      />


      <button
        type="button"
        onClick={ask}
        disabled={busy || !question.trim()}
      >
        {busy ? "Checking your plan…" : "Ask"}
      </button>


      {error && (

        <p role="alert">
          {error}
        </p>

      )}


      {reply && (

        <div className="ask-answer">

          <b>{reply.label}</b>

          <p role="status">
            {reply.text}
          </p>


          {reply.text.length <= 1000 && (

            <ActionVoice
              key={reply.text}
              title={reply.text}
            />

          )}

        </div>

      )}

    </details>
  )
}