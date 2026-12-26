import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/supabaseClient';

interface Props {
  episodeId: string;
  url: string | null;
  /** True once the episode has a stored picture: no video needs loading. */
  saved: boolean;
}

/** Admin only. Takes one frame from the episode's video and stores it as the
 *  episode picture, so everyone gets it instantly from then on. */
export default function EpisodeVideoThumb({ episodeId, url, saved }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [seen, setSeen] = useState(false);
  // Reading pixels needs CORS on the video host. Without it, show the frame only.
  const [cors, setCors] = useState(true);
  const [failed, setFailed] = useState(false);
  const [shot, setShot] = useState('');
  const captured = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      setSeen(true);
      io.disconnect();
    }, { rootMargin: '100px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const loading = Boolean(url) && seen && !saved && !shot && !failed;

  // Removing a <video> does not stop its download, so empty it first.
  useEffect(() => {
    const v = videoRef.current;
    if (!loading || !v) return;
    return () => {
      v.removeAttribute('src');
      v.load();
    };
  }, [loading, cors]);

  const capture = () => {
    const v = videoRef.current;
    if (!v || !cors || captured.current || !v.videoWidth || v.readyState < 2) return;
    captured.current = true;
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 270;
    canvas.getContext('2d')?.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const path = `ep-thumb-${episodeId}.jpg`;
      const up = await supabase.storage.from('posters').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (up.error) return console.warn('thumbnail upload failed', up.error.message);
      const publicUrl = supabase.storage.from('posters').getPublicUrl(path).data.publicUrl;
      const { error } = await supabase.from('episodes').update({ thumbnail_url: publicUrl }).eq('id', episodeId);
      if (error) return console.warn('thumbnail save failed', error.message);
      setShot(publicUrl);
    }, 'image/jpeg', 0.75);
  };

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0">
      {shot && <img src={shot} alt="" className="h-full w-full object-cover" />}
      {loading && (
        <video
          key={cors ? 'cors' : 'plain'}
          ref={videoRef}
          crossOrigin={cors ? 'anonymous' : undefined}
          src={`${url}#t=5`}
          muted
          playsInline
          preload="metadata"
          onLoadedData={capture}
          onSeeked={capture}
          onError={() => (cors ? setCors(false) : setFailed(true))}
          className="h-full w-full object-cover"
        />
      )}
      {(!url || failed) && (
        <span className="absolute left-1 top-1 rounded bg-[#E5484D] px-1.5 py-0.5 text-[9px] font-black text-white">
          {url ? 'NO VIDEO' : 'NO LINK'}
        </span>
      )}
    </div>
  );
}
