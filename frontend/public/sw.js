// Receive background push notifications

self.addEventListener("push", event => {

    const { tag } = event.data.json()

    event.waitUntil(

        self.registration.showNotification(

            "Kaarya AI",

            {

                body:
                    "You have a reminder. Open Kaarya to see your next step.",

                tag

            }

        )

    )

})


// Open Kaarya AI when notification is clicked

self.addEventListener(

    "notificationclick",

    event => {

        event.notification.close()

        event.waitUntil(

            self.clients.openWindow("/")

        )

    }

)