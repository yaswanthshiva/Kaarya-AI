import { useEffect, useRef, useState } from "react"



export default function VoiceInput({

  busy,

  setBusy,

  onText

}) {

  const current = useRef(null)

  const [recording, setRecording] = useState(false)

  const [error, setError] = useState("")


  // Release microphone resources

  function release(job) {

    clearTimeout(job.timer)

    job.stream?.getTracks().forEach(
      track => track.stop()
    )

  }


  // Cleanup when component closes

  useEffect(() => () => {

    const job = current.current

    current.current = null

    if (job) release(job)

  }, [])


  function finish(job, message = "") {

    release(job)

    if (current.current !== job) return

    current.current = null

    setRecording(false)

    setBusy("")

    setError(message)

  }


  // Stop recording

  function stop() {

    const recorder = current.current?.recorder

    if (recorder?.state === "recording") {

      recorder.stop()

    }

  }


  // Start recording

  async function start() {

    if (busy || current.current) return

    const job = {}

    current.current = job

    setError("")

    setBusy("Waiting for microphone…")


    try {

      if (

        !navigator.mediaDevices ||

        !window.MediaRecorder?.isTypeSupported(
          "audio/webm"
        )

      ) {

        throw new Error(
          "Use Chrome on localhost or HTTPS."
        )

      }


      // Request microphone permission

      job.stream =
        await navigator.mediaDevices.getUserMedia({

          audio: true

        })


      if (current.current !== job) {

        return release(job)

      }


      const recorder = new MediaRecorder(

        job.stream,

        {

          mimeType: "audio/webm"

        }

      )


      job.recorder = recorder

      const chunks = []


      recorder.ondataavailable = event => {

        chunks.push(event.data)

      }


      recorder.onerror = () => {

        finish(
          job,
          "Recording failed. Try again."
        )

      }


      // Process recorded audio

      recorder.onstop = async () => {

        if (current.current !== job) return

        release(job)

        setRecording(false)

        setBusy("Transcribing…")


        try {

          const form = new FormData()


          form.append(

            "file",

            new Blob(

              chunks,

              {

                type: "audio/webm"

              }

            ),

            "notice.webm"

          )


          const res = await fetch(

            "/api/voice/transcribe",

            {

              method: "POST",

              body: form

            }

          )


          const data = await res.json()


          if (!res.ok || !data.text) {

            throw new Error(

              typeof data.detail === "string"

                ? data.detail

                : "Try recording again."

            )

          }


          if (current.current === job) {

            onText(data.text)

          }


          finish(job)


        } catch (err) {

          finish(job, err.message)

        }

      }


      recorder.start()

      setRecording(true)

      setBusy("Recording…")


      // Automatically stop after 25 seconds

      job.timer = setTimeout(stop, 25000)


    } catch (err) {

      finish(job, err.message)

    }

  }


  return (

    <div className="voice-input">

      <small>

        Up to 25 seconds. Audio is sent to
        Sarvam when recording stops.

      </small>


      <button

        type="button"

        className={recording ? "recording" : ""}

        disabled={!!busy && !recording}

        onClick={recording ? stop : start}

      >

        {recording

          ? "⏹ Stop and transcribe"

          : "🎙 Record voice notice"

        }

      </button>


      {error && (

        <p role="alert">

          {error}

        </p>

      )}

    </div>

  )

}