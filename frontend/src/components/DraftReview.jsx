import { useState } from "react"


export default function DraftReview({
  plan,
  setPlan
}) {

  const [error, setError] = useState("")


  const tasks = plan.tasks


  // Identify tasks without verified evidence

  const missing = tasks.filter(
    t => !t.evidence?.trim()
  )


  // ==========================================================
  // UPDATE PREREQUISITES
  // ==========================================================

  function change(
    id,
    dependency,
    checked
  ) {

    const updated = tasks.map(t =>

      t.id !== id

        ? t

        : {

            ...t,

            dependencies: checked

              ? [...t.dependencies, dependency]

              : t.dependencies.filter(
                  d => d !== dependency
                )
          }

    )


    // ========================================================
    // TOPOLOGICAL ORDERING
    // ========================================================

    const ordered = []

    const seen = new Set()


    while (ordered.length < updated.length) {

      const ready = updated.find(t =>

        !seen.has(t.id) &&

        t.dependencies.every(
          d => seen.has(d)
        )

      )


      // Prevent circular dependencies

      if (!ready) {

        setError(
          "That change would create a circular dependency."
        )

        return
      }


      ordered.push(ready)

      seen.add(ready.id)
    }


    setError("")


    // ========================================================
    // RECALCULATE NEXT ACTION
    // ========================================================

    const next = ordered.find(t =>

      t.evidence &&

      !t.scheduled_text &&

      !t.dependencies.length

    )


    setPlan({

      ...plan,

      tasks: ordered,

      next_action: next?.title ?? null

    })
  }


  // ==========================================================
  // REVIEW INTERFACE
  // ==========================================================

  return (

    <div className="draft-review">


      {missing.length > 0 && (

        <p role="status">

          Check these tasks against the notice
          before saving ·{" "}

          {missing.map(t => t.title).join(", ")}

        </p>

      )}


      <details>

        <summary>
          Review prerequisites
        </summary>


        <p>
          Tick only the steps that must happen
          before each task.
        </p>


        {error && (

          <p role="alert">
            {error}
          </p>

        )}


        {tasks.map(task => (

          <details key={task.id}>


            <summary>

              {task.title}
              {" "}
              ({task.dependencies.length})

            </summary>


            <p>

              {task.evidence ||
                "No verified quote available."}

            </p>


            {tasks
              .filter(t => t.id !== task.id)
              .map(t => (

                <label key={t.id}>


                  <input
                    type="checkbox"

                    checked={
                      task.dependencies.includes(t.id)
                    }

                    onChange={e =>

                      change(
                        task.id,
                        t.id,
                        e.target.checked
                      )

                    }
                  />


                  {t.title}

                </label>

              ))}


          </details>

        ))}


      </details>


    </div>
  )
}