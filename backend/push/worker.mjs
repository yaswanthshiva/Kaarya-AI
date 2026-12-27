import { createClient } from "@supabase/supabase-js"

import {
    setVapidDetails,
    sendNotification
} from "web-push"


const env = process.env


// Connect to Supabase

const db = createClient(

    env.SUPABASE_URL,

    env.SUPABASE_SECRET_KEY,

    {

        auth: {

            persistSession: false,

            autoRefreshToken: false

        }

    }

)


// Configure Web Push

setVapidDetails(

    env.VAPID_CONTACT,

    env.VAPID_PUBLIC_KEY,

    env.VAPID_PRIVATE_KEY

)


// Check for due reminders

async function poll() {

    const { data, error } = await db.rpc(
        "claim_kaarya_push"
    )

    if (error) {
        throw error
    }


    for (const row of data) {

        // Only allow supported Chrome push endpoints

        const allowedEndpoint =
            /^https:\/\/fcm\.googleapis\.com\/(fcm\/send|wp)\/[A-Za-z0-9_:=+-]+$/

        if (!allowedEndpoint.test(row.endpoint)) {
            continue
        }


        try {

            await sendNotification(

                {

                    endpoint: row.endpoint,

                    keys: row.keys

                },

                JSON.stringify({

                    tag: row.job

                }),

                {

                    TTL: 120,

                    timeout: 10000

                }

            )

        } catch (err) {

            console.warn(

                "Push failed",

                err.statusCode || err.name

            )


            // Remove expired browser subscriptions

            if (
                [404, 410].includes(err.statusCode)
            ) {

                const result = await db

                    .from("push_devices")

                    .delete()

                    .eq("id", row.device)


                if (result.error) {

                    console.warn(result.error.code)

                }

            }

            continue

        }


        // Record successful acceptance

        const result = await db

            .from("push_log")

            .update({

                sent: true

            })

            .eq("job", row.job)


        if (result.error) {

            console.warn(

                "Receipt failed",

                result.error.code

            )

        } else {

            console.log(

                "Push service accepted the reminder"

            )

        }

    }

}


// Background scheduler

console.log("Kaarya worker started")


while (true) {

    try {

        await poll()

    } catch (err) {

        console.warn(

            "Polling failed",

            err.code || err.name,

            err.message

        )

    }


    // Check every 30 seconds

    await new Promise(

        resolve => setTimeout(resolve, 30000)

    )

}