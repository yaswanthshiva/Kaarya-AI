import { useState } from "react"
import "./index.css"

async function post(path, body) {

  const upload = body instanceof FormData

  const response = await fetch("/api/" + path, {
    method: "POST",
    headers: upload
      ? {}
      : { "Content-Type": "application/json" },
    body: upload ? body : JSON.stringify(body)
  })

  const data = await response.json().catch(() => null)

  if (!response.ok || !data) {
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "Check the backend connection."
    )
  }

  return data
}

export default function App() {

  const [text, setText] = useState("")
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")

  async function run(file) {

    setPlan(null)
    setError("")

    try {

      let notice = text.trim()

      if (file) {

        if (file.size > 5 * 1024 * 1024) {
          throw new Error("Maximum file size is 5 MB.")
        }

        setBusy("Reading document…")

        const form = new FormData()

        form.append("file", file)

        const result = await post(
          "read-document",
          form
        )

        notice = result.text.trim()

        setText(notice)
      }

      if (!notice || notice.length > 6000) {
        throw new Error("Enter 1 to 6,000 characters.")
      }

      setBusy("Creating your action plan…")

      const result = await post(
        "tasks/extract",
        { text: notice }
      )

      if (!Array.isArray(result.tasks)) {
        throw new Error("Unexpected task response.")
      }

      setPlan(result)

    } catch (err) {

      setError(err.message)

    } finally {

      setBusy("")
    }
  }

  return (

    <main>

      <header>
        <b>Kaarya AI</b>
        <small>Powered by Sarvam AI</small>
      </header>

      <h1>Turn a notice into a plan.</h1>

      <div className="columns">

        <section>

          <h2>Your notice</h2>

          <label>

            Upload a PDF or screenshot

            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              disabled={!!busy}
              onChange={e => {
                const file = e.target.files[0]
                e.target.value = ""
                if (file) run(file)
              }}
            />

          </label>

          <label>

            Or paste your message

            <textarea
              rows={8}
              placeholder="Paste your notice here..."
              value={text}
              disabled={!!busy}
              onChange={e => {
                setText(e.target.value)
                setPlan(null)
                setError("")
              }}
            />

          </label>

          <button
            disabled={!!busy || !text.trim()}
            onClick={() => run()}
          >
            {busy || "Create plan →"}
          </button>

          {error && (
            <p role="alert">{error}</p>
          )}

        </section>

        <section aria-live="polite">

          <h2>Action plan</h2>

          {!plan && (
            <p>
              {busy || "Your tasks and deadlines will appear here."}
            </p>
          )}

          {plan && (

            <>

              <div className="next">

                <small>Next action</small>

                <strong>
                  {plan.next_action || "No immediate action found"}
                </strong>

              </div>

              <p>
                {plan.tasks.length} tasks extracted
              </p>

              {plan.tasks.map(task => (

                <article key={task.id}>

                  <b>{task.title}</b>

                  {task.deadline_text && (
                    <div>
                      Deadline · {task.deadline_text}
                    </div>
                  )}

                  {task.scheduled_text && (
                    <div>
                      Scheduled · {task.scheduled_text}
                    </div>
                  )}

                  {task.dependencies.length > 0 && (
                    <div>
                      Requires · {
                        task.dependencies.map(id =>
                          plan.tasks.find(
                            item => item.id === id
                          )?.title || "#" + id
                        ).join(", ")
                      }
                    </div>
                  )}

                  {task.evidence ? (

                    <details>
                      <summary>View original evidence</summary>
                      {task.evidence}
                    </details>

                  ) : (

                    <small>Source needs review</small>

                  )}

                </article>

              ))}

            </>

          )}

        </section>

      </div>

    </main>
  )
}