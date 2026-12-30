import { useEffect, useRef, useState } from "react"


function originalLanguage(text) {

  if (/[\u0C00-\u0C7F]/u.test(text)) {
    return "te-IN"
  }

  if (/[\u0900-\u097F]/u.test(text)) {
    return "hi-IN"
  }

  return "en-IN"
}


async function request(path, text, language, signal) {

  const response = await fetch("/api/voice/" + path, {

    method: "POST",

    headers: {
      "Content-Type": "application/json"
    },

    body: JSON.stringify({
      text,
      language
    }),

    signal

  })

  const data = await response.json().catch(() => null)

  if (!response.ok || !data) {

    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "Could not process this action."
    )
  }

  return data
}


export default function ActionVoice({ title }) {

  const original = originalLanguage(title)

  const [language, setLanguage] = useState(original)

  const [translation, setTranslation] = useState("")

  const [busy, setBusy] = useState("")

  const [error, setError] = useState("")

  const player = useRef(null)

  const pending = useRef(null)


  useEffect(() => {

    const audio = player.current

    return () => {

      pending.current?.abort()

      audio.pause()
    }

  }, [])


  function changeLanguage(event) {

    player.current.pause()

    player.current.removeAttribute("src")

    player.current.load()

    setLanguage(event.target.value)

    setTranslation("")

    setError("")
  }


  async function run(listen) {

    const controller = new AbortController()

    pending.current = controller

    const audio = player.current

    setError("")

    try {

      let text = translation || title

      if (language !== original && !translation) {

        setBusy("Translating…")

        const result = await request(
          "translate",
          title,
          language,
          controller.signal
        )

        if (controller.signal.aborted) return

        text = result.text

        setTranslation(text)
      }

      if (!listen) return

      if (!audio.hasAttribute("src")) {

        setBusy("Preparing audio…")

        const result = await request(
          "speak",
          text,
          language,
          controller.signal
        )

        if (controller.signal.aborted) return

        audio.src =
          "data:audio/mpeg;base64," + result.audio
      }

      await audio.play()

    } catch (err) {

      if (controller.signal.aborted) return

      if (err.name === "NotAllowedError") {

        setError("Press Play on the audio controls below.")

      } else {

        audio.removeAttribute("src")

        setError(
          err.message || "Unable to play audio."
        )
      }

    } finally {

      if (!controller.signal.aborted) {
        setBusy("")
      }
    }
  }


  return (

    <div className="action-voice">

      <select
        aria-label="Action language"
        value={language}
        disabled={!!busy}
        onChange={changeLanguage}
      >

        <option value="en-IN">English</option>

        <option value="te-IN">తెలుగు</option>

        <option value="hi-IN">हिन्दी</option>

      </select>


      {language !== original && !translation && (

        <button
          type="button"
          disabled={!!busy}
          onClick={() => run(false)}
        >
          Translate
        </button>

      )}


      <button
        type="button"
        disabled={!!busy}
        onClick={() => run(true)}
      >
        {busy || "🔊 Listen"}
      </button>


      {translation && (

        <p lang={language}>
          {translation}
        </p>

      )}


      {error && (

        <p role="alert">
          {error}
        </p>

      )}


      <audio
        ref={player}
        controls
        aria-label="Next action audio"
      />

    </div>
  )
}