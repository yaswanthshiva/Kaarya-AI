# Kaarya AI

**Turn a notice into one thing you can do right now.**

Sarvam AI Year-End Hackathon · Resolution 05 — Stop Procrastinating  
Planned languages · Telugu, Hindi and English

Kaarya AI is a proposed multilingual productivity assistant for people who receive important instructions through PDFs, screenshots, messages and voice notes. It helps them identify what is due, see what is holding them up and take the first step.

> **Project status** — This package contains the design and four-day build plan. The app and live Sarvam integrations still need implementation and testing.

[Main screen](#main-screen) · [Features](#main-features) · [Sarvam products](#sarvam-products) · [Architecture](#system-architecture) · [Demo](#demo-walkthrough)

## The problem

A student saves a placement circular, sees a revised deadline in a group chat and puts off registration because a marksheet is missing. A reminder to “complete registration” leaves the student with the same obstacle.

Kaarya would bring both messages into one plan. With the résumé ready, the first suggestion is **Find your marksheet**. Once the student confirms it is ready, the registration link becomes the next action. The same approach can help a household track a bill or a team follow up on a voice note.

## Main screen

![Hand-drawn Today screen with upload and voice controls, a two-minute start button, a registration checklist and a date change awaiting review.](main-screen.png)

*Concept sketch of the Today screen. The dates and tasks are illustrative.*

The main card answers **“What can I start now?”** The checklist explains what depends on that step. The orange card keeps a possible deadline change visible until the user reviews it.

## Main features

| Feature | What the user can do |
| --- | --- |
| One inbox | Upload a PDF or screenshot, paste a message, or record a voice note. |
| Tasks with source evidence | Review proposed actions, deadlines and required documents alongside the original wording. Edit anything the app misunderstood. |
| Next action | See which prerequisite is holding up a task. Mark it complete to reveal the next available step. |
| Two-minute start | Start a short timer for a small first step. If a task keeps getting postponed, ask Kaarya to suggest a smaller step. |
| Deadline changes | Compare a new message with an existing task. Accept or reject a proposed date change without losing completed steps. |
| Voice assistance | Ask what to do next and hear the answer in Telugu, Hindi or English. |
| Reminders and calendar | Approve a plan, schedule in-app reminders and download an `.ics` file to import into a calendar. |

**If time allows**, add alerts for overlapping events, a spoken morning briefing and draft replies for scheduling conflicts. The user stays responsible for sending messages, submitting forms and making payments.

## Sarvam products

The proposed backend calls the services needed for each request. Pasted text can go straight to planning. A spoken answer also needs speech generation.

| Product and official guide | Planned role in Kaarya | Example |
| --- | --- | --- |
| [Document AI](https://docs.sarvam.ai/api/api-guides-tutorials/document-ai/overview) | Read PDFs and screenshots and retain relevant source text. | Find the line listing required documents. |
| [Saaras](https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras) | Transcribe a voice note or spoken question. | Capture a coordinator’s spoken deadline update. |
| [Sarvam 105B](https://docs.sarvam.ai/api/token-factory/models/sarvam-105b) | Propose tasks, prerequisites and the next action using the source and current task state. | Recognize that the missing marksheet blocks registration. |
| [Mayura](https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura) | Translate short instructions between English and Telugu or Hindi. | Explain an English notice in Telugu while retaining the original excerpt. |
| [Bulbul](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul) | Convert the selected response into speech. | Read the next action aloud in the user’s preferred language. |

## System architecture

![React exchanges inputs and approvals with a Spring Boot backend. The backend calls five Sarvam services, stores task state in MySQL and produces reminders and calendar exports.](system-architecture.png)

| Layer | Proposed technology | Responsibility |
| --- | --- | --- |
| Web app | React, Vite, Tailwind CSS | Capture input, display source evidence, collect approval and play audio. |
| Backend | Java 21, Spring Boot, REST | Call Sarvam, validate the proposed plan and decide which tasks are ready. |
| Storage | MySQL, Spring Data JPA | Keep task status, dependencies, confirmed dates, source excerpts and reminder settings. |
| Scheduling | Spring Scheduler, iCalendar | Trigger in-app reminders and generate calendar downloads. |

### Decision rules

- **Dates need evidence.** If the notice gives a date without a time, show the date and ask before scheduling a timed reminder. Display the time zone when a time is confirmed.
- **Updates need approval.** Show old and new excerpts together. Keep the saved deadline until the user accepts the change. Recalculate in-app reminders after approval. Previously downloaded calendar files require a fresh export.
- **Completion belongs to the user.** Finishing the timer or opening a registration link never marks the application as submitted.
- **Keep sensitive data out of the demo.** Use fictional notices. Keep the Sarvam API key on the server, exclude it from Git and avoid logging raw uploads or transcripts.

## Demo walkthrough

Use these fictional inputs to test the complete flow once the app is implemented.

**1. Upload a placement notice.**

> Campus registration closes on 28 December at 5 PM IST. Upload your updated résumé and semester marksheet before submitting the application.

Approve the suggested checklist and mark the résumé ready. The next action should be **Find your marksheet**. Submission should still be waiting on that document.

**2. Add a follow-up message.**

> The deadline for the same campus registration has moved to 27 December at 5 PM IST.

Review both dates. Accepting the update should change the existing deadline and reminders, preserve the completed résumé step and leave only one registration task.

**3. Ask by voice.**

> **User** — ఇప్పుడు నేను ఏం చేయాలి?  
> *What should I do now?*
>
> **Kaarya** — ముందుగా మీ సెమిస్టర్ మార్కుల మెమో తీసుకోండి. ఆ తర్వాత రిజిస్ట్రేషన్ పూర్తి చేయండి.  
> *First, get your semester marksheet. Then complete registration.*

**4. Take the next step.** Start the two-minute timer, locate the marksheet and mark it ready. Check that registration becomes available and the exported calendar event uses the confirmed date.

## Four-day build plan

| Day | Build | Acceptance check |
| --- | --- | --- |
| 1 | Text and document intake, task extraction and source review | A sample notice produces editable tasks. Missing dates stay blank. |
| 2 | Today screen, MySQL persistence, dependencies, timer and reminders | Completing a prerequisite changes the next action and survives a refresh. |
| 3 | Voice input, translation, playback and deadline comparison | A spoken question receives a relevant answer. A revised notice prompts for approval. |
| 4 | Calendar export, error handling, deployment and demo recording | Run the walkthrough from a clean session and verify both approval and rejection of a changed date. |

## Running the project

Both illustrations are included in the repository root (`main-screen.png` and `system-architecture.png`). The application source is still pending. Before submission, add verified installation commands, database setup, environment variable names, a public demo link and a short walkthrough video.
