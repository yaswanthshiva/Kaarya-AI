import { useState } from "react"

import { supabase } from "../services/supabase"


export default function PushControls() {

    const [message, setMessage] = useState("")

    const [busy, setBusy] = useState(false)


    async function toggle(enable) {

        setBusy(true)

        try {

            // Check browser compatibility

            if (

                !("serviceWorker" in navigator) ||

                !("PushManager" in window) ||

                !("Notification" in window) ||

                !window.isSecureContext

            ) {

                throw new Error(

                    "Use Chrome on localhost or HTTPS."

                )

            }


            // Request browser permission

            if (

                enable &&

                await Notification.requestPermission()
                !== "granted"

            ) {

                throw new Error(

                    "Allow notifications in Chrome site settings."

                )

            }


            // Register service worker

            await navigator.serviceWorker.register(
                "/sw.js"
            )


            const reg =
                await navigator.serviceWorker.ready


            let sub =
                await reg.pushManager.getSubscription()


            // Disable notifications

            if (!enable) {

                if (sub) {

                    await sub.unsubscribe()

                }


                const id = localStorage.getItem(
                    "kaarya-device"
                )


                if (id) {

                    const { error } = await supabase

                        .from("push_devices")

                        .delete()

                        .eq("id", id)


                    if (error) throw error


                    localStorage.removeItem(
                        "kaarya-device"
                    )

                }


                setMessage(

                    "Notifications disabled on this browser."

                )

                return

            }


            // Read public VAPID key

            const key =
                import.meta.env.VITE_VAPID_PUBLIC_KEY


            if (!key) {

                throw new Error(

                    "Missing VITE_VAPID_PUBLIC_KEY"

                )

            }


            // Subscribe browser

            sub = sub || await reg.pushManager.subscribe({

                userVisibleOnly: true,

                applicationServerKey: key

            })


            const {

                endpoint,

                keys

            } = sub.toJSON()


            // Store browser subscription

            const { data, error } = await supabase

                .from("push_devices")

                .upsert(

                    {

                        endpoint,

                        keys

                    },

                    {

                        onConflict: "endpoint"

                    }

                )

                .select("id")

                .single()


            if (error) {

                throw error

            }


            localStorage.setItem(

                "kaarya-device",

                data.id

            )


            setMessage(

                "Notifications enabled on this browser."

            )

        } catch (err) {

            setMessage(err.message)

        } finally {

            setBusy(false)

        }

    }


    return (

        <details className="push-controls">

            <summary>

                Background reminders

            </summary>


            <button

                disabled={busy}

                onClick={() => toggle(true)}

            >

                Enable notifications

            </button>


            <button

                disabled={busy}

                onClick={() => toggle(false)}

            >

                Disable notifications

            </button>


            <p role="status">

                {message}

            </p>

        </details>

    )

}