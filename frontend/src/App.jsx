import { useState } from "react"

import "./index.css"

import Today from "./components/Today"

import VoiceInput from "./components/VoiceInput"

import { checkNotice } from "./services/duplicateCheck"


// ============================================================
// COMMON API REQUEST
// ============================================================

async function post(path, body) {

  const upload = body instanceof FormData

  const response = await fetch("/api/" + path, {

    method: "POST",

    headers: upload
      ? {}
      : { "Content-Type": "application/json" },

    body: upload
      ? body
      : JSON.stringify(body)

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


// ============================================================
// MAIN APPLICATION
// ============================================================

export default function App() {

  const [text, setText] = useState("")

  const [plan, setPlan] = useState(null)

  const [busy, setBusy] = useState("")

  const [error, setError] = useState("")

  const [duplicate, setDuplicate] = useState(null)


  // ==========================================================
  // UPDATE NOTICE AND CLEAR PREVIOUS RESULTS
  // ==========================================================

  function edit(value) {

    setText(value)

    setPlan(null)

    setDuplicate(null)

    setError("")
  }


  // ==========================================================
  // PROCESS NOTICE
  // ==========================================================

  // ==========================================================
  // PROCESS NOTICE AND INTENTIONAL DUPLICATES
  // ==========================================================

  async function run(file, copy = null) {

    if (busy) return


    // --------------------------------------------------------
    // CREATE AN INDEPENDENT COPY OF AN EXISTING PLAN
    // --------------------------------------------------------

    if (copy) {

      const saved = copy.row?.tasks


      if (
        !Array.isArray(saved) ||
        saved.length === 0
      ) {

        setError(
          "This saved plan has no tasks to copy."
        )

        return
      }


      // Create an independent copy

      const tasks = structuredClone(saved)


      // Remove existing reminders

      for (const task of tasks) {

        task.reminder = null

      }


      // Recalculate the next available action

      const next = tasks.find(task =>

        task.evidence &&

        !task.scheduled_text &&

        task.dependencies.length === 0

      )


      // Create a fresh draft

      setPlan({

        tasks,

        notice_hash: copy.hash,

        allowCopy: true,

        needs_review: true,

        next_action: next?.title ?? null

      })


      setError("")

      setDuplicate(null)

      return
    }


    // --------------------------------------------------------
    // NORMAL NOTICE PROCESSING
    // --------------------------------------------------------

    setPlan(null)

    setDuplicate(null)

    setError("")


    try {

      let notice = text.trim()


      // ------------------------------------------------------
      // DOCUMENT EXTRACTION
      // ------------------------------------------------------

      if (file) {

        if (file.size > 5 * 1024 * 1024) {

          throw new Error(
            "Maximum file size is 5 MB."
          )
        }


        setBusy("Reading document...")


        const form = new FormData()

        form.append("file", file)


        const result = await post(

          "read-document",

          form

        )


        notice = result.text?.trim() || ""


        setText(notice)
      }


      // ------------------------------------------------------
      // INPUT VALIDATION
      // ------------------------------------------------------

      if (!notice || notice.length > 6000) {

        throw new Error(
          "Enter 1 to 6,000 characters."
        )
      }


      // ------------------------------------------------------
      // EXACT DUPLICATE DETECTION
      // ------------------------------------------------------

      setBusy("Checking saved notices...")


      const match = await checkNotice(notice)


      if (match.row) {

        setDuplicate({

          ...match,

          notice

        })

        return
      }


      // ------------------------------------------------------
      // SARVAM TASK EXTRACTION
      // ------------------------------------------------------

      setBusy("Creating your action plan...")


      const result = await post(

        "tasks/extract",

        { text: notice }

      )


      if (!Array.isArray(result.tasks)) {

        throw new Error(
          "Unexpected task response."
        )
      }


      // Handle empty extraction results

      if (result.tasks.length === 0) {

        throw new Error(
          "No actionable tasks were extracted. " +
          "Please review your notice and try again."
        )
      }


      // Create a new draft

      setPlan({

        ...result,

        notice_hash: match.hash,

        allowCopy: false

      })


    } catch (err) {

      setError(err.message)

    } finally {

      setBusy("")
    }
  }


  // ==========================================================
  // APPLICATION INTERFACE
  // ==========================================================

  return (

    <main>


      <header>

        <b>Kaarya AI</b>

        <small>Powered by Sarvam AI</small>

      </header>


      <h1>
        Turn a notice into a plan.
      </h1>


      <div className="columns">


        <section>


          <h2>Your notice</h2>


          {/* Voice input */}

          <VoiceInput

            busy={busy}

            setBusy={setBusy}

            onText={transcript =>

              edit(

                text.trim()

                  ? text.trim() + "\n" + transcript

                  : transcript

              )

            }

          />


          {/* Document upload */}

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


          {/* Text input */}

          <label>

            Or paste your message

            <textarea

              rows={8}

              placeholder="Paste your notice here..."

              value={text}

              disabled={!!busy}

              onChange={e =>
                edit(e.target.value)
              }

            />

          </label>


          {/* Create action plan */}

          <button

            disabled={
              !!busy ||
              !text.trim() ||
              !!duplicate
            }

            onClick={() => run()}

          >

            {busy || "Create plan →"}

          </button>


          {error && (

            <p role="alert">
              {error}
            </p>

          )}


        </section>


        {/* Saved plans and task management */}

        <Today

          plan={plan}

          setPlan={setPlan}

          busy={busy}

          setBusy={setBusy}

          notice={text}

          onApplied={() => edit("")}

          duplicate={duplicate}

          onSeparate={() =>
            run(null, duplicate)
          }

          onCancel={() =>
            edit(text)
          }

        />


      </div>


    </main>

  )
}