import { useEffect, useRef, useState } from 'react';

/** Admin check: shows a real frame from the episode's video, or says it has none.
 *  The video only loads while the card is near the screen, to save data. */
export default function EpisodeVideoThumb({ url }: { url: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '100px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => setState('loading'), [url]);

  // Removing a <video> does not stop its download. Empty it first, so these
  // checks don't compete with the episode the viewer just opened.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    return () => {
      v.removeAttribute('src');
      v.load();
    };
  }, [near, url]);

  const label = !url ? 'NO LINK' : state === 'ok' ? 'VIDEO ✓' : state === 'error' ? 'NO VIDEO' : '…';
  const tone = state === 'ok' && url ? 'bg-[#2FD98C] text-black' : !url || state === 'error' ? 'bg-[#E5484D] text-white' : 'bg-black/70 text-white';

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0">
      {url && near && (
        <video
          ref={videoRef}
          src={`${url}#t=5`}
          muted
          playsInline
          preload="metadata"
          onLoadedData={() => setState('ok')}
          onLoadedMetadata={() => setState('ok')}
          onError={() => setState('error')}
          className={`h-full w-full object-cover ${state === 'ok' ? '' : 'opacity-0'}`}
        />
      )}
      <span className={`absolute left-1 top-1 rounded px-1.5 py-0.5 text-[9px] font-black ${tone}`}>{label}</span>
    </div>
  );
}
