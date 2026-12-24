const DEFAULT_SUPPORT_MESSAGE = 'សូមអរគុណដល់សមាជិកគ្រប់រូបដែលគាំទ្រ Anajak Donghua 💜  ·  ';

interface SupporterTickerProps {
  /** Title of the current #1 trending show, when known — rendered as a
   *  live "trending now" line ahead of the message so the ticker always
   *  leads with something that actually changes, instead of only ever
   *  showing the same fixed text. Omitted while shows are still loading. */
  trendingTitle?: string;
  trendingPrefix?: string;
  /** Admin-editable replacement for the thank-you line (Admin Panel ->
   *  Announcements -> Ticker text, stored in app_settings). Falls back to
   *  the default Khmer thank-you message when not yet set. */
  staticMessage?: string;
}

// A quiet, always-on marquee — now rendered in normal document flow
// (previously a `fixed` overlay guessing the header's pixel height, which
// is what caused it to visually collide with the header controls). Sitting
// in-flow means it always lands exactly where its parent puts it, with no
// height assumptions to go stale.
export default function SupporterTicker({ trendingTitle, trendingPrefix, staticMessage }: SupporterTickerProps) {
  const base = staticMessage ? `${staticMessage}  ·  ` : DEFAULT_SUPPORT_MESSAGE;
  const message = trendingTitle ? `🔥 ${trendingPrefix ?? 'Trending now'}: ${trendingTitle}  ·  ${base}` : base;
  const repeated = message.repeat(4);
  return (
    // The edge fade belongs on this element, not on the strip inside it.
    // The inner div is the one being translated, so a mask applied there
    // travelled with the text and left both screen edges cutting the
    // letters off square.
    <div className="ticker-fade pointer-events-none relative z-10 w-full overflow-hidden py-1.5">
      <style>{`
        @keyframes nint-ticker-scroll {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
      `}</style>
      <div
        // leading-[1.8] and no tracking: this strip is clipped by its own
        // overflow:hidden, so a Khmer line needs a box taller than the
        // letters or it is cut top and bottom — and widened tracking
        // pulls the marks off the consonants they belong to.
        className="flex w-max whitespace-nowrap text-[11px] font-semibold leading-[1.8] text-white/45"
        style={{ animation: 'nint-ticker-scroll 55s linear infinite' }}
      >
        <span>{repeated}</span>
        <span>{repeated}</span>
      </div>
    </div>
  );
}
