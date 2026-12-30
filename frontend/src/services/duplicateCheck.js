import { supabase } from "./supabase"


// ============================================================
// NORMALIZE NOTICE TEXT
// ============================================================

function normalize(text) {

    return (text ?? "")
        .normalize("NFC")
        .trim()
        .replace(/\s+/gu, " ")
        .toLowerCase()
}


// ============================================================
// CHECK FOR AN EXACT DUPLICATE NOTICE
// ============================================================

export async function checkNotice(text) {

    // Verify browser support

    if (!globalThis.crypto?.subtle) {

        throw new Error(
            "Open Kaarya on localhost or HTTPS to check notices."
        )
    }


    // Generate a fingerprint of the normalized notice

    const bytes = new TextEncoder().encode(
        normalize(text)
    )

    const digest = await crypto.subtle.digest(
        "SHA-256",
        bytes
    )

    const hash = Array.from(
        new Uint8Array(digest)
    )
        .map(b => b.toString(16).padStart(2, "0"))
        .join("")


    // Retrieve the current user

    const { data, error } =
        await supabase.auth.getSession()

    if (error) throw error


    // New visitors have no saved plans to compare

    if (!data.session) {

        return {
            hash,
            row: null
        }
    }


    // Search for a previously saved notice

    const result = await supabase

        .from("kaarya_plans")

        .select("*")

        .eq(
            "user_id",
            data.session.user.id
        )

        .eq("notice_hash", hash)

        .order("created_at", {
            ascending: false
        })

        .limit(1)

        .maybeSingle()


    if (result.error) {
        throw result.error
    }


    return {
        hash,
        row: result.data
    }
}


// ============================================================
// GENERATE A TASK COMPARISON SIGNATURE
// ============================================================

function signature(tasks) {

    return tasks

        // Ignore AI-generated obstacle-resolution steps

        .filter(t => t.origin !== "unblock")

        .map(t =>

            JSON.stringify([

                normalize(t.title),

                normalize(t.deadline_text),

                normalize(t.scheduled_text)

            ])

        )

        .sort()

        .join("\n")
}


// ============================================================
// DETECT MATCHING TASKS IN EXISTING PLANS
// ============================================================

export function possibleMatch(plan, plans) {

    if (!plan || plan.allowCopy) {
        return null
    }


    const key = signature(plan.tasks)


    return key

        ? plans.find(
            p => signature(p.tasks) === key
        )

        : null
}