import { useRef, useState } from 'react';
import { Link2Off, ListPlus, Loader2, SearchCheck, Trash2, Undo2 } from 'lucide-react';
import { supabase } from '@/lib/supabase/supabaseClient';
import type { Episode } from '@/lib/types';
import { checkVideoLink, type LinkStatus } from '@/lib/linkCheck';

interface Props {
  showId: string;
  episodes: Episode[];
  isSuperAdmin: boolean;
  statuses: Record<string, LinkStatus>;
  onStatus: (episodeId: string, status: LinkStatus) => void;
  onChanged: () => Promise<void>;
}

const btn =
  'flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/10 disabled:opacity-40';

export default function EpisodeTools({
  showId,
  episodes,
  isSuperAdmin,
  statuses,
  onStatus,
  onChanged,
}: Props) {
  const [count, setCount] = useState('');
  const [busy, setBusy] = useState<'create' | 'check' | 'clear' | 'delete' | null>(null);
  const [checked, setChecked] = useState(0);
  const [message, setMessage] = useState('');
  const [backup, setBackup] = useState<{ id: string; video_url: string }[]>([]);
  const stop = useRef(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const linked = episodes.filter((e) => e.video_url);
  const nextNumber = episodes.reduce((max, e) => Math.max(max, e.episode_number), 0) + 1;
  const amount = Number(count);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= 500;
  const broken = episodes.filter((e) => statuses[e.id] === 'broken');
  const unknown = episodes.filter((e) => statuses[e.id] === 'unknown');

  // "To" left blank means just the one episode in "from".
  const first = Number(from);
  const last = to ? Number(to) : first;
  const doomed = from
    ? episodes.filter((e) => e.episode_number >= first && e.episode_number <= last)
    : [];

  const deleteEpisodes = async () => {
    const withVideo = doomed.filter((e) => e.video_url).length;
    const warning = withVideo ? ` ក្នុងនោះ ${withVideo} EP មាន video!` : '';
    if (!confirm(`លុប ${doomed.length} EP (EP ${first} ដល់ ${last}) ជាអចិន្ត្រៃយ៍?${warning}`)) return;
    setBusy('delete');
    setMessage('');
    const { data, error } = await supabase
      .from('episodes')
      .delete()
      .eq('show_id', showId)
      .gte('episode_number', first)
      .lte('episode_number', last)
      .select('id');
    if (error) setMessage(error.message);
    else if (!data?.length) setMessage('លុបមិនបាន៖ database មិនអនុញ្ញាត');
    else {
      setFrom('');
      setTo('');
      setBackup((rows) => rows.filter((r) => !data.some((d) => d.id === r.id)));
      setMessage(`បានលុប ${data.length} EP`);
      await onChanged();
    }
    setBusy(null);
  };

  const deleteAllEpisodes = async () => {
    const warning = linked.length ? ` ក្នុងនោះ ${linked.length} EP មាន video!` : '';
    if (!confirm(`លុប EP ទាំងអស់ (${episodes.length}) នៃរឿងនេះជាអចិន្ត្រៃយ៍?${warning}`)) return;
    setBusy('delete');
    setMessage('');
    const { data, error } = await supabase.from('episodes').delete().eq('show_id', showId).select('id');
    if (error) setMessage(error.message);
    else if (!data?.length) setMessage('លុបមិនបាន៖ database មិនអនុញ្ញាត');
    else {
      setBackup([]);
      setMessage(`បានលុប ${data.length} EP`);
      await onChanged();
    }
    setBusy(null);
  };

  const createEpisodes = async () => {
    const last = nextNumber + amount - 1;
    if (!confirm(`បង្កើត EP ${nextNumber} ដល់ ${last} (${amount} EP) ដោយមិនទាន់មាន link?`)) return;
    setBusy('create');
    setMessage('');
    const season = episodes[episodes.length - 1]?.season ?? 1;
    const { error } = await supabase.from('episodes').insert(
      Array.from({ length: amount }, (_, i) => ({
        show_id: showId,
        episode_number: nextNumber + i,
        season,
        title: `Episode ${nextNumber + i}`,
        video_url: null,
      })),
    );
    if (error) setMessage(error.message);
    else {
      setCount('');
      setMessage(`បានបង្កើត ${amount} EP`);
      await onChanged();
    }
    setBusy(null);
  };

  const checkLinks = async () => {
    stop.current = false;
    setBusy('check');
    setChecked(0);
    setMessage('');
    const queue = [...linked];
    // Four at a time: quick enough without choking a phone connection.
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let ep = queue.shift(); ep && !stop.current; ep = queue.shift()) {
          onStatus(ep.id, await checkVideoLink(ep.video_url!));
          setChecked((n) => n + 1);
        }
      }),
    );
    setBusy(null);
  };

  // Writes video_url for many rows; returns the rows that did not save.
  const writeLinks = async (rows: { id: string; video_url: string | null }[]) => {
    const failed: string[] = [];
    for (let i = 0; i < rows.length; i += 10) {
      await Promise.all(
        rows.slice(i, i + 10).map(async (row) => {
          const { error } = await supabase
            .from('episodes')
            .update({ video_url: row.video_url })
            .eq('id', row.id);
          if (error) failed.push(row.id);
        }),
      );
    }
    return failed;
  };

  const clearLinks = async () => {
    if (!confirm(`លុប link ទាំង ${linked.length} EP នៃរឿងនេះ? (EP នៅដដែល)`)) return;
    setBusy('clear');
    setMessage('');
    const old = linked.map((e) => ({ id: e.id, video_url: e.video_url! }));
    const failed = await writeLinks(old.map((r) => ({ id: r.id, video_url: null })));
    setBackup(old.filter((r) => !failed.includes(r.id)));
    old.forEach((r) => onStatus(r.id, 'unchecked'));
    setMessage(
      failed.length
        ? `លុបមិនបាន ${failed.length} EP សូមចុចម្ដងទៀត`
        : `បានលុប ${old.length} link។ ដាក់ link ថ្មីតាម Add EP → Bulk import`,
    );
    await onChanged();
    setBusy(null);
  };

  const undoClear = async () => {
    setBusy('clear');
    const failed = await writeLinks(backup);
    setBackup(backup.filter((r) => failed.includes(r.id)));
    setMessage(failed.length ? `ស្ដារមិនបាន ${failed.length} EP` : 'បានស្ដារ link ចាស់វិញ');
    await onChanged();
    setBusy(null);
  };

  return (
    <div className="mb-4 space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={500}
          value={count}
          onChange={(e) => setCount(e.target.value)}
          placeholder="ចំនួន EP"
          aria-label="ចំនួន EP ដែលត្រូវបង្កើត"
          className="w-24 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-xs text-white outline-none focus:border-[#2FD98C]/50"
        />
        <button className={btn} disabled={!validAmount || busy !== null} onClick={createEpisodes}>
          {busy === 'create' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListPlus className="h-3.5 w-3.5" />}
          បង្កើត EP
        </button>
        {busy === 'check' ? (
          <button className={btn} onClick={() => (stop.current = true)}>
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {checked}/{linked.length} · ឈប់
          </button>
        ) : (
          <button className={btn} disabled={!linked.length || busy !== null} onClick={checkLinks}>
            <SearchCheck className="h-3.5 w-3.5" /> ពិនិត្យ link
          </button>
        )}
        {isSuperAdmin && (
          <button className={`${btn} !text-[#FF6B60]`} disabled={!linked.length || busy !== null} onClick={clearLinks}>
            <Link2Off className="h-3.5 w-3.5" /> លុប link ទាំងអស់
          </button>
        )}
        {backup.length > 0 && (
          <button className={btn} disabled={busy !== null} onClick={undoClear}>
            <Undo2 className="h-3.5 w-3.5" /> ស្ដារវិញ ({backup.length})
          </button>
        )}
      </div>
      {isSuperAdmin && (
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
          {(
            [
              ['ពី EP', from, setFrom],
              ['ដល់ EP', to, setTo],
            ] as const
          ).map(([label, value, set]) => (
            <input
              key={label}
              type="number"
              inputMode="numeric"
              min={1}
              value={value}
              onChange={(e) => set(e.target.value)}
              placeholder={label}
              aria-label={label}
              className="w-24 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-xs text-white outline-none focus:border-[#FF6B60]/50"
            />
          ))}
          <button className={`${btn} !text-[#FF6B60]`} disabled={!doomed.length || busy !== null} onClick={deleteEpisodes}>
            {busy === 'delete' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            លុប EP{doomed.length ? ` (${doomed.length})` : ''}
          </button>
          <button
            className="flex items-center gap-1.5 rounded-lg bg-[#FF6B60] px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
            disabled={!episodes.length || busy !== null}
            onClick={deleteAllEpisodes}
          >
            <Trash2 className="h-3.5 w-3.5" /> លុប EP ទាំងអស់ ({episodes.length})
          </button>
        </div>
      )}
      {message && <p role="status" className="text-xs text-white/60">{message}</p>}
      {broken.length > 0 && (
        <p className="text-xs text-[#FF6B60]">
          ខូច {broken.length}: EP {broken.map((e) => e.episode_number).join(', ')}
        </p>
      )}
      {unknown.length > 0 && (
        <p className="text-xs text-[#F5C563]">
          មិនអាចបញ្ជាក់ {unknown.length}: EP {unknown.map((e) => e.episode_number).join(', ')}
        </p>
      )}
    </div>
  );
}
