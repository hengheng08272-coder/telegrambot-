import { supabase } from '@/lib/supabase/supabaseClient';

export type LinkStatus = 'ok' | 'broken' | 'unknown' | 'unchecked';

// Loads only the video's metadata. A timeout is "unknown", not "broken":
// on a slow connection a good file can take longer than this.
function probeVideo(url: string): Promise<LinkStatus> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const done = (status: LinkStatus) => {
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(status);
    };
    const timer = window.setTimeout(() => done('unknown'), 15000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => done('ok');
    video.onerror = () => done('broken');
    video.src = url;
  });
}

export async function checkVideoLink(value: string): Promise<LinkStatus> {
  if (!navigator.onLine) return 'unknown';
  let url = value.trim();
  if (!/^https?:\/\//i.test(url)) {
    // An uploaded file: stored as a path in the private bucket.
    const { data } = await supabase.storage.from('videos').createSignedUrl(url, 60);
    if (!data?.signedUrl) return 'unknown';
    url = data.signedUrl;
  }
  if (/\.m3u8(\?|$)/i.test(url)) {
    // Most browsers cannot open HLS in a plain <video>, so read the playlist.
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) return 'broken';
      return (await res.text()).startsWith('#EXTM3U') ? 'ok' : 'broken';
    } catch {
      return 'unknown';
    }
  }
  return probeVideo(url);
}
