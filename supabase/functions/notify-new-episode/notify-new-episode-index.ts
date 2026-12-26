import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

// Database Webhook on `episodes` (INSERT and UPDATE) -> posts the show poster,
// a caption and Mini App buttons to the Telegram group.
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_MINIAPP_URL, WEBHOOK_SECRET
// Optional: ANNOUNCE_CHAT_ID (default @anajakdonghua)
// The webhook must send the header  x-webhook-secret: <WEBHOOK_SECRET>

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

Deno.serve(async (req: Request) => {
  try {
    const secret = Deno.env.get("WEBHOOK_SECRET");
    if (!secret || req.headers.get("x-webhook-secret") !== secret) return json({ error: "forbidden" }, 401);

    const { type, record, old_record } = await req.json();
    // Announce only when an episode first gets a video, not on every edit.
    if (!record?.video_url || (type === "UPDATE" && old_record?.video_url)) return json({ skipped: "no_new_video" });

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Only the newest episode is news. This keeps bulk adds and re-linking
    // old episodes from flooding the group.
    const { data: newer } = await db
      .from("episodes")
      .select("id")
      .eq("show_id", record.show_id)
      .gt("episode_number", record.episode_number)
      .limit(1);
    if (newer?.length) return json({ skipped: "not_latest" });

    const { data: show } = await db
      .from("shows")
      .select("title, poster_url, coming_soon")
      .eq("id", record.show_id)
      .maybeSingle();
    if (!show || show.coming_soon) return json({ skipped: "show_not_public" });

    const app = (Deno.env.get("TELEGRAM_MINIAPP_URL") ?? "").trim().split("?")[0].replace(/\/+$/, "");
    const watch = `${app}?startapp=show_${record.show_id}`;
    const caption = [
      `🔥 <b>ភាគថ្មីចេញហើយ!</b>`,
      `🎬 <b>${escapeHtml(show.title)}</b>\n📺 ភាគទី ${record.episode_number}`,
      `▶️ ចុចប៊ូតុងខាងក្រោម ដើម្បីទស្សនា\n${watch}`,
    ].join("\n\n");

    const chat_id = Deno.env.get("ANNOUNCE_CHAT_ID") ?? "@anajakdonghua";
    const reply_markup = {
      inline_keyboard: [
        [{ text: "▶️ ចូលទស្សនា", url: watch }],
        [{ text: "👑 ចូលជាសមាជិក VIP", url: `${app}?startapp=vip` }],
      ],
    };
    const token = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
    const res = await fetch(
      `https://api.telegram.org/bot${token}/${show.poster_url ? "sendPhoto" : "sendMessage"}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          show.poster_url
            ? { chat_id, photo: show.poster_url, caption, parse_mode: "HTML", reply_markup }
            : { chat_id, text: caption, parse_mode: "HTML", reply_markup },
        ),
      },
    );
    const data = await res.json();
    return data.ok ? json({ ok: true }) : json({ error: data.description }, 502);
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
