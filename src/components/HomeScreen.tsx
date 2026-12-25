import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Star,
  ChevronLeft,
  ChevronRight,
  Search,
  Flame,
  User,
  Crown,
  Gift,
  X,
  Home,
  Tv,
  Film,
  Bookmark,
  Plus,
  Check,
  Play,
  Clock,
  Layers,
  ListVideo,
  Radio,
  Headset,
  ShieldCheck,
} from 'lucide-react';
import type { Show, ShowWithGenres, Genre } from '@/lib/types';
import { fetchAllShows, fetchGenres, fetchTickerMessage, fetchShowEpisodeInfo, errorMessage, type ShowEpisodeInfo } from '@/lib/api';
import ShowCard from '@/components/ShowCard';
import Snowfall from '@/components/Snowfall';
import BrandLogo from '@/components/BrandLogo';
import Badge, { type BadgeTone } from '@/components/Badge';
import MovieCard from '@/components/MovieCard';
import { FALLBACK_PRICING, fetchMoviePricing, type MoviePricing } from '@/lib/moviePurchase';
import SupporterTicker from '@/components/SupporterTicker';
import CreatorCredit from '@/components/CreatorCredit';
import NotificationBell from '@/components/NotificationBell';
import { getAdminUsername, openAdminChat } from '@/lib/telegram';
import { useLang } from '@/lib/useLang';
import { appText } from '@/lib/appTranslations';
import { getCurrentTelegramProfile } from '@/lib/telegram';
import { toggleWatchlist, isInWatchlist, getContinueWatching, type ContinueItem } from '@/lib/watchlist';
import { seasonFranchises, nextPaidSeason, parseSeason } from '@/lib/seasons';
import { ROW_ACCENT, tint, type RowRole } from '@/lib/rowAccent';

interface HomeScreenProps {
  onSelectShow: (show: Show) => void;
  onOpenProfile: () => void;
  onOpenSubscription: () => void;
  onOpenWatchlist: () => void;
  onOpenRewards: () => void;
  avatarUrl: string | null;
  subscribed: boolean;
  /** Whether a lucky-draw reward is still up for grabs — controls the
   *  glowing gift badge next to Subscribe. `null` hides the badge. */
  rewardsAvailable: 'guest' | 'spin-ready' | null;
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  onOpenLegal?: () => void;
  /** Resume a "continue watching" item straight into the player — same
   *  handler App.tsx already gives WatchlistScreen, reused here so the
   *  home-row cards behave identically. */
  onResumeEpisode: (show: Show, episodeId: string) => void;
  /**
   * Opens the admin panel. Passed only for an administrator, which is
   * what keeps the button off everyone else's screen — the session it
   * opens was granted server-side from verified Telegram initData, so
   * hiding the button is presentation, not the access control.
   */
  onOpenAdmin?: () => void;
}

export type Tab = 'home' | 'search' | 'watchlist' | 'account';

const HERO_AUTO_MS = 6000;

// Small, purely-cosmetic emoji lookup for genre rail headers — gives each
// row a bit of personality at a glance without needing extra icon assets.
// Falls back to a generic clapperboard for anything unmapped.
const GENRE_EMOJI: Record<string, string> = {
  action: '⚔️',
  adventure: '🧭',
  comedy: '😂',
  drama: '🎭',
  fantasy: '🧙',
  horror: '👻',
  mystery: '🔍',
  romance: '💕',
  'sci-fi': '🚀',
  scifi: '🚀',
  'slice-of-life': '🍃',
  sliceoflife: '🍃',
  sports: '⚽',
  supernatural: '🌙',
  thriller: '🔪',
  psychological: '🧠',
  mecha: '🤖',
  isekai: '🌀',
  magic: '✨',
  school: '🎒',
  music: '🎵',
  historical: '🏯',
  martial_arts: '🥋',
  'martial-arts': '🥋',
};
const genreEmoji = (slug: string) => GENRE_EMOJI[slug.toLowerCase()] ?? '🎬';

export default function HomeScreen({
  onSelectShow,
  onOpenProfile,
  onOpenSubscription,
  onOpenWatchlist,
  onOpenRewards,
  avatarUrl,
  subscribed,
  rewardsAvailable,
  activeTab,
  setActiveTab,
  searchOpen,
  setSearchOpen,
  onOpenLegal,
  onResumeEpisode,
  onOpenAdmin,
}: HomeScreenProps) {
  const { lang, setLang } = useLang();
  const t = appText[lang];
  const telegramProfile = getCurrentTelegramProfile();
  const [bannerShows, setBannerShows] = useState<Show[]>([]);
  const [shows, setShows] = useState<ShowWithGenres[]>([]);
  const [genres, setGenres] = useState<Genre[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroIndex, setHeroIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [interacting, setInteracting] = useState(false);
  // `movies: true` switches the drill-down to the wide film cards. There
  // are only ever a handful of standalone movies, so they get a shelf
  // built for a handful rather than a grid built for hundreds.
  const [viewAll, setViewAll] = useState<{
    title: string;
    shows: Show[];
    movies?: boolean;
  } | null>(null);
  const [tickerMessage, setTickerMessage] = useState<string | undefined>(undefined);
  // Read once per mount so every price tag on the page agrees. Only ever
  // what viewers are SHOWN — the charge itself is priced server-side when
  // the ticket is opened (see create_movie_purchase).
  const [moviePricing, setMoviePricing] = useState<MoviePricing>(FALLBACK_PRICING);
  const [episodeInfo, setEpisodeInfo] = useState<Record<string, ShowEpisodeInfo>>({});

  const touchStartX = useRef(0);
  const autoTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // "Continue Watching" — read once per mount (this screen fully
  // unmounts/remounts on navigation, so a fresh read here already stays
  // current without needing a storage listener).
  const [continueItems] = useState<ContinueItem[]>(() => getContinueWatching());
  // The header is see-through over the hero and picks up its dark blur as
  // soon as the page moves — without this it stayed transparent all the way
  // down, so poster art and row titles scrolled straight under the logo and
  // the VIP button. Throttled to one read per frame and registered passive,
  // so it never fights the scroll itself.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        setScrolled(window.scrollY > 40);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [s, g] = await Promise.all([fetchAllShows(), fetchGenres()]);
        if (!active) return;
        // Hero is now literally the Top 10 (by real view count) carousel —
        // no separate "featured" pool, so what's promoted at the top is
        // always exactly what the Top 10 Viewer row/rank shows elsewhere.
        const top10 = [...s].sort((a, b) => (b.view_count ?? 0) - (a.view_count ?? 0)).slice(0, 10);
        setBannerShows(top10);
        setShows(s);
        setGenres(g);
        fetchShowEpisodeInfo().then((info) => {
          if (active) setEpisodeInfo(info);
        });
      } catch (e: unknown) {
        if (!active) return;
        setError(errorMessage(e, 'Failed to load content'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchTickerMessage().then((msg) => {
      if (active && msg) setTickerMessage(msg);
    });
    return () => {
      active = false;
    };
  }, []);

  // show id -> highest published episode number, for the cards' EP badge.
  const episodeNumbers = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [id, info] of Object.entries(episodeInfo)) map[id] = info.latestEpisode;
    return map;
  }, [episodeInfo]);

  const wrap = useCallback(
    (i: number) => (bannerShows.length + i) % bannerShows.length,
    [bannerShows.length],
  );

  const goToSlide = useCallback(
    (i: number) => setHeroIndex(wrap(i)),
    [wrap],
  );

  const nextSlide = useCallback(() => goToSlide(heroIndex + 1), [heroIndex, goToSlide]);
  const prevSlide = useCallback(() => goToSlide(heroIndex - 1), [heroIndex, goToSlide]);

  const pauseThenResume = useCallback(() => {
    setInteracting(true);
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => setInteracting(false), 3500);
  }, []);

  useEffect(() => {
    let active = true;
    fetchMoviePricing().then((p) => {
      if (active) setMoviePricing(p);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-advance the centered card every ~5.5s, pause while interacting
  useEffect(() => {
    if (bannerShows.length <= 1 || interacting) {
      if (autoTimer.current) clearInterval(autoTimer.current);
      return;
    }
    autoTimer.current = setInterval(() => goToSlide(heroIndex + 1), HERO_AUTO_MS);
    return () => {
      if (autoTimer.current) clearInterval(autoTimer.current);
    };
  }, [bannerShows.length, interacting, heroIndex, goToSlide]);

  const hero = bannerShows[heroIndex];

  const filteredShows = query.trim()
    ? shows.filter((s) => s.title.toLowerCase().includes(query.toLowerCase()))
    : shows;

  // Top 10 now reflects real audience behavior — actual play counts
  // (see increment_show_view_count) — instead of an admin-typed rating
  // number, so it genuinely shows which shows viewers watch the most.
  const trending = [...shows].sort((a, b) => (b.view_count ?? 0) - (a.view_count ?? 0)).slice(0, 10);
  const comingSoon = shows.filter((s) => s.coming_soon);
  const freeShows = shows.filter((s) => s.is_free && !s.coming_soon);
  const oneOffMovies = shows.filter((s) => s.type === 'movie' && !s.coming_soon);

  // One group per series that actually has several seasons in the
  // catalog. The season lives in the title text rather than a column, so
  // this is parsed — see lib/seasons.ts for the five spellings the data
  // uses. Each franchise gets its own row below, rather than all of them
  // sharing one rail: in a shared rail the two seasons of a show sat
  // under the same truncated title and read as a duplicate card.
  // A free show that continues into a paid season is the whole point of
  // the free row — the card says so rather than leaving the viewer to
  // discover it after finishing the last free episode.
  const continuesAt = useMemo(() => {
    const out: Record<string, number> = {};
    for (const show of freeShows) {
      const next = nextPaidSeason(show, shows);
      if (next) out[show.id] = parseSeason(next.title).season ?? 1;
    }
    return out;
  }, [freeShows, shows]);

  const franchises = useMemo(
    () => seasonFranchises(shows.filter((s) => !s.coming_soon)),
    [shows],
  );

  // The long ones. A viewer with an evening free wants the shows they can
  // actually sink into, and episode count is the honest signal for that —
  // it needs no admin curation and cannot go stale.
  const bingeShows = useMemo(
    () =>
      shows
        .filter((s) => !s.coming_soon && (episodeNumbers[s.id] ?? 0) >= 20)
        .sort((a, b) => (episodeNumbers[b.id] ?? 0) - (episodeNumbers[a.id] ?? 0))
        .slice(0, 14),
    [shows, episodeNumbers],
  );

  // Still releasing, as opposed to a finished series — that finished/still
  // going distinction no longer gets its own row (a completed show now
  // just carries a "ចប់ / Complete" tag on its card, wherever it turns up),
  // but this row still answers "what do I follow" on its own terms.
  const ongoingShows = shows.filter(
    (s) => s.type === 'series' && s.status !== 'completed' && !s.coming_soon,
  );
  // bannerShows come from fetchFeaturedShows (a plain Show, no genres
  // joined) — this looks the hero's genre + Top 10 rank up against the
  // already-loaded `shows` list (ShowWithGenres) instead of a second query.
  const showsById = new Map(shows.map((s) => [s.id, s]));
  const trendingRank = new Map(trending.map((s, i) => [s.id, i + 1]));

  const showsByGenre = useCallback(
    (slug: string) => shows.filter((s) => s.genres?.some((g) => g.slug === slug)),
    [shows],
  );

  // "Recommended for You" — a light personalization pass using only what
  // we already have on hand: the genre(s) of whatever's in Continue
  // Watching. No separate taste-profile query, no cold-start UI to design
  // — shows with no history simply don't get the row (handled below), and
  // it recomputes for free every time continueItems does since it's a
  // plain derived value, not its own effect.
  const recommended = useMemo(() => {
    if (continueItems.length === 0) return [];
    const watchedIds = new Set(continueItems.map((c) => c.show.id));
    const genreCounts = new Map<string, number>();
    for (const item of continueItems) {
      for (const g of showsById.get(item.show.id)?.genres ?? []) {
        genreCounts.set(g.slug, (genreCounts.get(g.slug) ?? 0) + 1);
      }
    }
    const topGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).map(([slug]) => slug);
    if (topGenres.length === 0) return [];
    const seen = new Set<string>();
    const picks: ShowWithGenres[] = [];
    for (const slug of topGenres) {
      for (const s of showsByGenre(slug)) {
        if (watchedIds.has(s.id) || seen.has(s.id)) continue;
        seen.add(s.id);
        picks.push(s);
        if (picks.length >= 10) break;
      }
      if (picks.length >= 10) break;
    }
    return picks;
  }, [continueItems, showsById, showsByGenre]);

  // Every show belongs to exactly one row.
  //
  // Before this a single series could sit in Popular AND Binge AND
  // Ongoing AND two genre rails — the same cover five times down one
  // page, which made the catalog look far smaller than it is while
  // titles further down never got a slot at all. Rows claim shows in
  // the order they appear on screen: the first row that wants a show
  // takes it, and every row below sees only what is left. Rows that end
  // up empty hide themselves, exactly as they already did.
  //
  // The seasons section below is deliberately exempt — a franchise row
  // exists precisely to gather seasons that are scattered across the
  // page, so it re-shows them on purpose.
  const claimed = new Set<string>();
  const claim = (list: ShowWithGenres[], limit?: number) => {
    const out: ShowWithGenres[] = [];
    for (const s of list) {
      if (claimed.has(s.id)) continue;
      out.push(s);
      claimed.add(s.id);
      if (limit && out.length >= limit) break;
    }
    return out;
  };
  const freeRow = claim(freeShows);
  // Most-watched first, so the single card the Movies panel spends its
  // height on is the one the most people already want.
  const movieRow = claim(
    [...oneOffMovies].sort((a, b) => (b.view_count ?? 0) - (a.view_count ?? 0)),
  );
  const recommendedRow = claim(recommended, 10);
  const popularRow = claim(trending, 10);
  const bingeRow = claim(bingeShows, 14);
  const ongoingRow = claim(ongoingShows);
  const genreRows = genres.map((g) => ({ genre: g, list: claim(showsByGenre(g.slug)) }));
  const hasMovieRow = movieRow.length > 0;

  if (loading) {
    return (
      <div className="min-h-screen bg-app text-white">
        {/* Header skeleton */}
        <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-4 py-3 sm:px-8 sm:py-3.5">
          <div className="h-9 w-9 animate-pulse rounded-full bg-white/10" />
          <div className="flex flex-col gap-1.5">
            <div className="h-3.5 w-24 animate-pulse rounded bg-white/10" />
            <div className="hidden h-2 w-16 animate-pulse rounded bg-white/5 sm:block" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden h-8 w-32 animate-pulse rounded-full bg-white/5 sm:block" />
            <div className="h-8 w-24 animate-pulse rounded-full bg-white/5" />
          </div>
        </div>

        {/* Hero skeleton */}
        <div className="relative w-full overflow-hidden" style={{ height: 'min(28vh, 250px)' }}>
          <div className="skeleton-shimmer absolute inset-0 bg-white/[0.03]" />
          <div className="relative flex h-full items-center justify-center gap-3">
            <div className="h-[58%] w-[22%] max-w-[124px] animate-pulse rounded-xl bg-white/5" />
            <div className="h-[74%] w-[38%] max-w-[164px] animate-pulse rounded-xl bg-white/10" />
            <div className="h-[58%] w-[22%] max-w-[124px] animate-pulse rounded-xl bg-white/5" />
          </div>
        </div>

        {/* Rail skeletons */}
        <div className="mx-auto max-w-[1400px] px-4 pt-8 sm:px-8">
          {[0, 1, 2].map((row) => (
            <div key={row} className="mb-9">
              <div className="mb-3 h-4 w-32 animate-pulse rounded bg-white/10" />
              <div className="flex gap-4 overflow-hidden">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="aspect-[2/3] w-28 shrink-0 animate-pulse rounded-xl bg-white/5 sm:w-36"
                    style={{ animationDelay: `${(row * 6 + i) * 60}ms` }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app px-6">
        <div className="max-w-md text-center">
          <p className="text-lg font-semibold text-[#E6231F]">{t.somethingWrong}</p>
          <p className="mt-2 text-sm text-[#9AA4BD]">{error}</p>
        </div>
      </div>
    );
  }

  const heroVisible = hero && !query.trim();


  return (
    <div
      className="relative min-h-screen text-white"
      style={{ background: 'linear-gradient(180deg, #0A1226 0%, #070B18 45%, #05080F 100%)' }}
    >
      <Snowfall />
      {/* No page-wide artwork or ambient wash: the background is flat
          black, and the only light on the screen comes from the hero's own
          blurred poster below. Keeping it a plain colour (rather than a
          fixed image or a fixed-attachment gradient) is also what keeps
          scrolling smooth on phones — fixed backdrops force a repaint of
          the whole viewport on every frame of a scroll. */}

      {/* Header v5 — three loose zones instead of five separate bordered
          pills. Identity (avatar + live count) and utility (search / bell
          / VIP) now read as clusters separated by whitespace and one
          hairline divider, not individually boxed — the "glass pill"
          treatment is reserved for the one place status actually needs to
          be seen: the avatar's own ring/glow. VIP status no longer says
          itself twice, either: a subscriber already wears the crown on
          their avatar, so the header button quiets to a plain icon once
          subscribed instead of repeating "Premium" a second time — the
          gold CTA stays loud only for the person it's still trying to
          convert. */}
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
          heroVisible && !scrolled ? 'bg-transparent' : 'bar-blur'
        }`}
      >
        {/* Signature edge — a thin red broadcast line instead of the
            generic neutral hairline most app headers default to. Only
            appears once the bar goes solid, so it never competes with the
            hero art underneath. */}
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#F6D365]/50 to-transparent transition-opacity duration-300 ${
            heroVisible && !scrolled ? 'opacity-0' : 'opacity-100'
          }`}
          aria-hidden
        />
        <div className="no-scrollbar mx-auto flex max-w-[1400px] flex-nowrap items-center gap-3 overflow-x-auto px-2.5 py-2.5 sm:gap-5 sm:px-8 sm:py-3">
          {/* Brand mark — Anajak Donghua. Compact, never crowds the avatar. */}
          <BrandLogo size={26} showWordmark className="hidden shrink-0 sm:flex" />
          <BrandLogo size={24} className="shrink-0 sm:hidden" />
          {/* Identity — avatar + username, borderless at rest. The
              Telegram app-icon button that used to sit here was removed
              earlier: Telegram already prints "Anajak Donghua mini app" above,
              so it was a third piece of branding pushing the person's own
              name off-screen on narrow phones. */}
          <button
            onClick={onOpenProfile}
            aria-label={t.navAccount}
            className="flex shrink-0 items-center gap-1.5 rounded-full py-1 pr-1 transition hover:bg-[#F5F1E8]/[0.04] sm:gap-2"
          >
            <div className={`relative h-7 w-7 shrink-0 rounded-full sm:h-8 sm:w-8 ${subscribed ? 'shadow-glow-gold' : ''}`}>
              <div
                className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full ring-2 ${
                  subscribed ? 'ring-[#F5C563]' : 'ring-[#E5B84B]/30'
                }`}
              >
                {telegramProfile?.photoUrl ? (
                  <img
                    src={telegramProfile.photoUrl}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <img
                    src="/assets/images/icon-192.png"
                    alt=""
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              {subscribed && (
                <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-vip-gradient ring-2 ring-[#070707]">
                  <Crown className="h-2 w-2 text-black" />
                </span>
              )}
              {rewardsAvailable === 'spin-ready' && (
                <span
                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-glow-pulse rounded-full bg-[#FF6B60] ring-2 ring-[#070707]"
                  aria-hidden
                />
              )}
            </div>
            {(telegramProfile?.username || telegramProfile?.fullName) && (
              <span className="max-w-[64px] truncate text-xs font-bold text-white xs:max-w-[92px] sm:max-w-[130px]">
                {telegramProfile.username ? `@${telegramProfile.username}` : telegramProfile.fullName}
              </span>
            )}
          </button>

          {/* Divider — marks where "browse" ends and personal/account
              utility begins. One hairline does this instead of boxing
              every control that follows it. */}
          <span className="hidden h-5 w-px shrink-0 bg-white/10 sm:block" aria-hidden />

          {/* Nav links — scrolls horizontally instead of wrapping/breaking
              on the narrowest phones, but fits on one line on anything
              typical. */}
          <nav className="no-scrollbar hidden min-w-0 flex-1 items-center gap-5 overflow-x-auto sm:flex">
            <NavLink
              label={t.navHome}
              active={!viewAll && !query.trim()}
              onClick={() => {
                setActiveTab('home');
                setQuery('');
                setViewAll(null);
              }}
            />
            <NavLink
              label={t.navSeries}
              active={viewAll?.title === t.navSeries}
              onClick={() => {
                setQuery('');
                setViewAll({ title: t.navSeries, shows: shows.filter((s) => s.type === 'series') });
              }}
            />
            <NavLink
              label={t.navMovies}
              active={viewAll?.title === t.navMovies}
              onClick={() => {
                setQuery('');
                setViewAll({ title: t.navMovies, shows: shows.filter((s) => s.type === 'movie'), movies: true });
              }}
            />
            <NavLink label={t.navMyList} active={false} onClick={onOpenWatchlist} highlight={continueItems.length > 0} />
          </nav>

          {/* Search — icon button opens the full-screen overlay below
              `sm:`; an inline expanding box from `sm:` up. */}
          <button
            onClick={() => setSearchOpen(true)}
            aria-label={t.navSearch}
            className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#A8A29E] transition hover:bg-white/5 hover:text-[#F5F1E8] sm:hidden"
          >
            <Search className="h-4 w-4" />
          </button>
          <div className="relative hidden shrink-0 sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A8A29E]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-44 rounded-full border border-white/10 bg-[#F5F1E8]/[0.04] py-2 pl-9 pr-4 text-sm text-white placeholder-white/40 outline-none transition focus:w-60 focus:border-[#E8A33D]/50 focus:bg-white/[0.07]"
            />
          </div>

          {/* Bell + VIP — per the requested header layout (logo · bell ·
              VIP), kept visible on every screen size and every scroll
              position, not just the bottom utility bar. */}
          <NotificationBell title={t.notifications ?? 'Notifications'} emptyLabel={t.noNotifications ?? ''} />

          {/* Talk to a person. Payments are the one thing here that can
              go wrong in a way no screen can fix by itself — a transfer
              that never confirmed, a title still locked — and until now
              the only route to the admin was buried inside the subscribe
              sheet, which is exactly where somebody who has already paid
              is least likely to look again. A headset rather than a
              speech bubble: a chat icon next to a bell reads as "app
              messages", not as "a human will answer you". */}
          <button
            onClick={openAdminChat}
            aria-label={`${t.supportLabel ?? 'Support'} @${getAdminUsername()}`}
            title={`${t.supportLabel ?? 'Support'} · @${getAdminUsername()}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#A8A29E] transition hover:bg-[#4E86FF]/10 hover:text-[#8FB4FF] active:scale-90"
          >
            <Headset className="h-[18px] w-[18px]" />
          </button>

          {/* The way into the admin panel from a phone. The only door
              used to be the desktop password screen, so an
              administrator signed in from Telegram held the rights with
              no way to reach them. */}
          {onOpenAdmin && (
            <button
              onClick={onOpenAdmin}
              aria-label={t.adminPanel ?? 'Admin'}
              title={t.adminPanel ?? 'Admin'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#2FD98C] transition hover:bg-[#2FD98C]/10 active:scale-90"
            >
              <ShieldCheck className="h-[18px] w-[18px]" />
            </button>
          )}

          <button
            onClick={onOpenSubscription}
            aria-label={t.premium}
            className={
              subscribed
                ? 'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#F5C563] transition hover:bg-[#F5C563]/10'
                : 'flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-black text-white transition active:scale-95 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs'
            }
            // Gold still marks VIP status (the crown, once they have it);
            // red marks the action that takes money, here and inside the
            // checkout this button opens.
            style={
              subscribed
                ? undefined
                : { backgroundImage: 'linear-gradient(135deg, var(--co-brand) 0%, var(--co-brand-deep) 100%)' }
            }
          >
            <Crown className={subscribed ? 'h-4 w-4' : 'h-3 w-3 sm:h-3.5 sm:w-3.5'} />
            {!subscribed && (t.vipBadge ?? 'VIP')}
          </button>
        </div>
      </header>

      {/* Everything below the fixed header sits in one padded flow —
          ticker directly under it, hero right after. The ticker used to
          be a `fixed` overlay guessing the header's pixel height, which is
          what made it visually collide with the header controls; being
          in-flow here means it can never land on top of them. */}
      <div className="relative z-10 pt-[52px] sm:pt-[60px]">
        <SupporterTicker
          staticMessage={tickerMessage}
        />

        {/* Coverflow hero carousel */}
        {heroVisible && (
          <CoverflowHero
            shows={bannerShows}
            index={heroIndex}
            hero={hero}
            heroGenre={showsById.get(hero.id)?.genres?.[0]?.name}
            heroRank={trendingRank.get(hero.id)}
            heroIsFree={showsById.get(hero.id)?.is_free ?? hero.is_free ?? false}
            heroIsMovie={(showsById.get(hero.id)?.type ?? hero.type) === 'movie'}
            onSelectShow={onSelectShow}
            onPrev={prevSlide}
            onNext={nextSlide}
            onGoTo={goToSlide}
            onTouchStart={(x) => {
              touchStartX.current = x;
              pauseThenResume();
            }}
            onTouchEnd={(x) => {
              const dx = x - touchStartX.current;
              if (dx < -40) nextSlide();
              else if (dx > 40) prevSlide();
            }}
            t={t}
          />
        )}
      </div>

      {/* Content — default browse state is a single-screen layout (Top 10
          hero row + a tab switcher for New Release / Popular / each genre,
          one row visible at a time) so home never needs a vertical drag to
          see everything. Search results and "View All" stay as normal
          scrollable grids since those are explicit drill-down views, not
          the main browse screen. */}
      <main className="relative z-10 mx-auto max-w-[1400px] px-4 pb-28 sm:px-8 sm:pb-14">
        {viewAll ? (
          <section className="pt-4">
            <div className="mb-5 flex items-center gap-3">
              <button
                onClick={() => setViewAll(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 transition hover:bg-white/10"
                aria-label="Back"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2 className="text-xl font-bold">{viewAll.title}</h2>
            </div>
            {viewAll.shows.length === 0 ? (
              <p className="py-20 text-center text-[#A8A29E]">{t.noResults}</p>
            ) : viewAll.movies ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {viewAll.shows.map((s) => (
                  <MovieCard key={s.id} show={s} onClick={onSelectShow} />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
                {viewAll.shows.map((s) => (
                  <ShowCard key={s.id} show={s} onClick={onSelectShow} latestEpisode={episodeNumbers[s.id]} />
                ))}
              </div>
            )}
          </section>
        ) : query.trim() ? (
          <section className="pt-4">
            <h2 className="mb-5 text-xl font-bold">
              {t.resultsFor} &ldquo;{query}&rdquo;{' '}
              <span className="text-[#A8A29E]">({filteredShows.length})</span>
            </h2>
            {filteredShows.length === 0 ? (
              <p className="py-20 text-center text-[#A8A29E]">{t.noResults}</p>
            ) : (
              <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
                {filteredShows.map((s) => (
                  <ShowCard key={s.id} show={s} onClick={onSelectShow} latestEpisode={episodeNumbers[s.id]} />
                ))}
              </div>
            )}
          </section>
        ) : (
          <div className="pt-3">
            {/* Continue Watching leads the page now, per request — a
                returning viewer with something mid-episode sees it before
                anything else. Uses `guide` (blue) — this row is about
                *how the catalogue relates to you*, the same reason
                "Recommended for You" is guide, not a fact about a show
                (mark) or a money state (free/vip). Only exists once
                localStorage actually has something in it, so a
                first-time viewer never sees an empty rail. */}
            {continueItems.length > 0 && (
              <ContinueWatchingRail items={continueItems} onResumeEpisode={onResumeEpisode} />
            )}
            {/* Free-to-watch next. Everything below it needs a
                membership, so the one row a signed-out viewer can act on
                immediately still leads the paid catalogue. Plain
                divider-row treatment like every other rail below it now
                (no boxed panel background) — the FREE tag next to the
                title already says what this row is without framing it.
                Empty until shows are marked "unlock all" (shows.is_free)
                in Admin -> Shows; the row hides itself until then. */}
            {freeRow.length > 0 && (
              <RailRow
                episodeNumbers={episodeNumbers}
                role="free"
                icon={<Gift className="h-5 w-5" />}
                title={t.freeRowLabel ?? 'Free to Watch'}
                shows={freeRow}
                onSelectShow={onSelectShow}
                continuesAt={continuesAt}
                onViewAll={() => setViewAll({ title: t.freeRowLabel ?? 'Free to Watch', shows: freeRow })}
                viewAllLabel={t.viewAll}
              />
            )}
            {/* The ranked/numeral "Top 10" rail was removed per request —
                the featured carousel above already surfaces what's trending
                without repeating it as a second ranked row underneath. */}
            {/* Down to a single card — the most-watched movie — instead of
                a whole rail or grid, so the panel stays short enough that
                the row underneath is still on screen without scrolling.
                The rest of the catalog is one tap away behind "View All"
                whenever there's more than one. */}
            {hasMovieRow && (
              <section
                className="rail-section mt-8 overflow-hidden rounded-2xl border px-3 pb-3 pt-4 sm:px-4"
                style={{
                  borderColor: tint(ROW_ACCENT.vip, 0.15),
                  background: `linear-gradient(135deg, ${tint(ROW_ACCENT.vip, 0.12)} 0%, rgba(21,25,38,0.4) 45%, transparent 100%)`,
                }}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-4 w-[3px] shrink-0 rounded-sm"
                      style={{ background: ROW_ACCENT.vip, boxShadow: `0 0 10px ${tint(ROW_ACCENT.vip, 0.5)}` }}
                      aria-hidden
                    />
                    <Film className="h-5 w-5 shrink-0" style={{ color: ROW_ACCENT.vip }} />
                    <h2 className="truncate text-[15px] font-bold leading-[1.55] sm:text-lg">{t.navMovies}</h2>
                  </div>
                  {movieRow.length > 1 && (
                    <button
                      onClick={() => setViewAll({ title: t.navMovies, shows: movieRow, movies: true })}
                      aria-label={t.viewAll}
                      title={t.viewAll}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#9AA4BD] transition hover:bg-white/5 hover:text-[#F5F1E8]"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* One line saying what makes these different from
                    everything else on the page. Films are the only thing
                    here somebody can own outright, and that — not the
                    price — is the reason to look. */}
                <p className="-mt-1 mb-3 text-[11px] leading-relaxed text-white/45">
                  {t.moviesRowSubtitle}
                </p>

                {/* A shelf, not a single pick. One card said "here is a
                    film"; a row of them says "films are a section", which
                    is what a growing pay-per-title catalog needs before
                    anyone will think to swipe. Cards are just under full
                    width so the next one always peeks in — the cheapest
                    way to show there IS a next one. */}
                {movieRow.length === 1 ? (
                  <MovieCard
                    show={movieRow[0]}
                    onClick={onSelectShow}
                    pricing={moviePricing}
                  />
                ) : (
                  <div className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-pl-1 px-1 pb-1">
                    {movieRow.map((movie) => (
                      <div
                        key={movie.id}
                        className="w-[86%] shrink-0 snap-start sm:w-[48%] lg:w-[32%]"
                      >
                        <MovieCard show={movie} onClick={onSelectShow} pricing={moviePricing} />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
            {recommendedRow.length > 0 && (
              <RailRow
                episodeNumbers={episodeNumbers}
                role="guide"
                icon={<Star className="h-5 w-5" />}
                title={t.recommendedForYou ?? 'Recommended for You'}
                shows={recommendedRow}
                onSelectShow={onSelectShow}
              />
            )}
            {popularRow.length > 0 && (
              <RailRow
                episodeNumbers={episodeNumbers}
                role="mark"
                icon={<Flame className="h-5 w-5" />}
                title={t.popularSeason}
                shows={popularRow}
                onSelectShow={onSelectShow}
                onViewAll={() => setViewAll({ title: t.allShowsTitle, shows })}
                viewAllLabel={t.viewAll}
              />
            )}

            {bingeRow.length > 0 && (
              <RailRow
                episodeNumbers={episodeNumbers}
                role="guide"
                icon={<ListVideo className="h-5 w-5" />}
                title={t.bingeRowLabel}
                shows={bingeRow}
                onSelectShow={onSelectShow}
                onViewAll={() => setViewAll({ title: t.bingeRowLabel, shows: bingeRow })}
                viewAllLabel={t.viewAll}
              />
            )}
            {ongoingRow.length > 0 && (
              <RailRow
                episodeNumbers={episodeNumbers}
                role="mark"
                icon={<Radio className="h-5 w-5" />}
                title={t.ongoingRowLabel}
                shows={ongoingRow}
                onSelectShow={onSelectShow}
                onViewAll={() => setViewAll({ title: t.ongoingRowLabel, shows: ongoingRow })}
                viewAllLabel={t.viewAll}
              />
            )}

            {genreRows.map(({ genre: g, list }) => {
              if (list.length === 0) return null;
              return (
                <RailRow
                  key={g.id}
                  episodeNumbers={episodeNumbers}
                  emoji={genreEmoji(g.slug)}
                  title={g.name}
                  shows={list}
                  onSelectShow={onSelectShow}
                  onViewAll={() => setViewAll({ title: g.name, shows: showsByGenre(g.slug) })}
                  viewAllLabel={t.viewAll}
                />
              );
            })}

            {/* One row per multi-season series, under a single section
                heading. A shared rail put "ប្រហារព្រះ រដូវកាល 1" and
                "រដូវកាល 2" next to each other under the same truncated
                title, which read as the same card twice; giving each
                series its own row makes the seasons obviously belong to
                one show and puts them in watch order. */}
            {franchises.length > 0 && (
              <section className="rail-section mt-8" style={{ '--row-accent': ROW_ACCENT.guide } as React.CSSProperties}>
                <div
                  className="mb-4 h-px w-full"
                  style={{
                    background: `linear-gradient(90deg, ${tint(ROW_ACCENT.guide, 0.55)} 0%, ${tint(ROW_ACCENT.guide, 0.14)} 22%, rgba(255,255,255,0.05) 55%, transparent 100%)`,
                  }}
                  aria-hidden
                />
                <div className="mb-1 flex items-center gap-2">
                  <span
                    className="h-4 w-[3px] shrink-0 rounded-sm"
                    style={{ background: ROW_ACCENT.guide, boxShadow: `0 0 10px ${tint(ROW_ACCENT.guide, 0.5)}` }}
                    aria-hidden
                  />
                  <Layers className="h-5 w-5 shrink-0" style={{ color: ROW_ACCENT.guide }} />
                  <h2 className="truncate text-[15px] font-bold leading-[1.55] sm:text-lg">{t.seasonsRowLabel}</h2>
                </div>
                {franchises.map((f) => (
                  <RailRow
                    key={f.base}
                    subRow
                    episodeNumbers={episodeNumbers}
                    title={f.base}
                    tag={{ label: `${f.entries.length} ${t.seasonsCountLabel}`, tone: 'info' }}
                    shows={f.entries.map((e) => e.show)}
                    seasons={Object.fromEntries(
                      f.entries.map((e) => [e.show.id, { season: e.season, base: f.base }]),
                    )}
                    onSelectShow={onSelectShow}
                  />
                ))}
              </section>
            )}

            {/* Coming Soon moved to the bottom of the browse list — it's
                not-yet-watchable content, so it now sits after everything
                that's actually playable instead of competing for the top
                of the page. */}
            {comingSoon.length > 0 && (
              <RailRow
                episodeNumbers={episodeNumbers}
                role="mark"
                icon={<Clock className="h-5 w-5" />}
                title={t.comingSoonLabel}
                shows={comingSoon}
                onSelectShow={onSelectShow}
                onViewAll={() => setViewAll({ title: t.comingSoonLabel, shows: comingSoon })}
                viewAllLabel={t.viewAll}
                tag={{ label: t.freshTag ?? 'SOON', tone: 'mark' }}
              />
            )}

            {/* Rewards entry — language + VIP subscribe moved to Account
                screen per the person's request; this bar now only surfaces
                the bonus-spin badge when one is actually available. */}
            {rewardsAvailable && (
              <div className="mx-auto mt-10 flex max-w-[1400px] items-center justify-center pb-1 pt-3">
                <button
                  onClick={onOpenRewards}
                  aria-label={t.rewardsBadge}
                  title={t.rewardsBadge}
                  className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#F5C563]/30 bg-gradient-to-br from-[#F5C563]/20 to-[#B98430]/10 text-[#F5C563] backdrop-blur-md transition hover:scale-105 hover:bg-[#F5C563]/25 animate-badge-pop"
                >
                  <span className="absolute inset-0 rounded-full animate-glow-pulse" aria-hidden />
                  <Gift className="h-4 w-4" />
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#FF6B60] ring-2 ring-[#070707]" aria-hidden />
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="relative z-10 flex flex-col items-center gap-2 border-t border-white/5 px-4 pb-24 pt-8 text-center text-xs text-[#A8A29E] sm:px-8 sm:pb-8">
        <span>{t.footerTagline}</span>
        {onOpenLegal && (
          <button onClick={onOpenLegal} className="underline decoration-white/20 underline-offset-2 transition hover:text-[#9AA4BD]">
            {t.legalLink ?? 'Terms & Privacy'}
          </button>
        )}
        <CreatorCredit />
      </footer>

      {/* Full-screen search overlay (mobile) */}
      {searchOpen && (
        <div className="fixed inset-0 z-[60] bg-app md:hidden">
          <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
            <Search className="h-5 w-5 text-[#A8A29E]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="flex-1 bg-transparent text-base text-white placeholder-white/40 outline-none"
            />
            <button
              onClick={() => {
                setSearchOpen(false);
                setQuery('');
              }}
              className="rounded-full p-1.5 text-[#9AA4BD] transition hover:text-[#F5F1E8]"
              aria-label="Close search"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="h-[calc(100%-65px)] overflow-y-auto px-4 py-4">
            {query.trim() ? (
              filteredShows.length === 0 ? (
                <p className="py-20 text-center text-[#A8A29E]">{t.noResults}</p>
              ) : (
                <div className="grid grid-cols-3 gap-x-3 gap-y-5">
                  {filteredShows.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        setSearchOpen(false);
                        setQuery('');
                        onSelectShow(s);
                      }}
                      className="text-left"
                    >
                      <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-[#151926] ring-1 ring-white/5">
                        <img
                          src={s.poster_url ?? ''}
                          alt={s.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <h3 className="mt-1.5 truncate text-xs font-semibold text-white">
                        {s.title}
                      </h3>
                    </button>
                  ))}
                </div>
              )
            ) : (
              <div className="flex flex-col items-center gap-3 py-20 text-center">
                <Search className="h-10 w-10 text-white/20" />
                <p className="text-sm text-[#A8A29E]">{t.searchHint}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom tab bar — mobile only (desktop keeps everything in the top
          header nav). Home / Series / Movies mirror the same top-nav
          actions; My List and Account leave this screen entirely, same as
          their header-nav counterparts always did. */}
      <BottomNav
        t={t}
        active={
          searchOpen
            ? 'search'
            : viewAll?.title === t.navSeries
              ? 'series'
              : viewAll?.title === t.navMovies
                ? 'movies'
                : !viewAll && !query.trim()
                  ? 'home'
                  : null
        }
        onHome={() => {
          setActiveTab('home');
          setQuery('');
          setViewAll(null);
          setSearchOpen(false);
        }}
        onSearch={() => setSearchOpen(true)}
        onSeries={() => {
          setQuery('');
          setViewAll({ title: t.navSeries, shows: shows.filter((s) => s.type === 'series') });
        }}
        onMovies={() => {
          setQuery('');
          setViewAll({ title: t.navMovies, shows: shows.filter((s) => s.type === 'movie'), movies: true });
        }}
        onMyList={onOpenWatchlist}
        onAccount={onOpenProfile}
        hasHistory={continueItems.length > 0}
      />
    </div>
  );
}

/* ---------- Coverflow hero ---------- */

type TranslationText = {
  featured: string;
  play: string;
  movie: string;
  series: string;
  freeBadge: string;
  movieOneOff: string;
  top10Label?: string;
  featuredLabel?: string;
  vipBadge?: string;
  ongoing?: string;
  comingSoonLabel: string;
  myList: string;
};

interface CoverflowHeroProps {
  shows: Show[];
  index: number;
  hero: Show;
  /** First genre name for the centered show, looked up from the
   *  genre-joined `shows` list — bannerShows itself has no genres. */
  heroGenre?: string;
  /** 1-based Top 10 (by real view count) rank, when the centered show is
   *  currently in the top 10 — undefined otherwise, which hides the
   *  ranked-numeral treatment entirely. */
  heroRank?: number;
  heroIsFree: boolean;
  heroIsMovie: boolean;
  onSelectShow: (s: Show) => void;
  onPrev: () => void;
  onNext: () => void;
  onGoTo: (i: number) => void;
  onTouchStart: (x: number) => void;
  onTouchEnd: (x: number) => void;
  t: TranslationText;
}

function CoverflowHero({
  shows,
  index,
  hero,
  heroGenre,
  heroRank,
  heroIsFree,
  heroIsMovie,
  onSelectShow,
  onPrev,
  onNext,
  onGoTo,
  onTouchStart,
  onTouchEnd,
  t,
}: CoverflowHeroProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [inList, setInList] = useState(() => isInWatchlist(hero.id));

  useEffect(() => {
    setInList(isInWatchlist(hero.id));
  }, [hero.id]);

  // Keep the lit thumbnail visible by scrolling ONLY the strip. Never use
  // scrollIntoView here: it also scrolls the page, which yanked the viewer
  // back to the top every time the banner advanced.
  useEffect(() => {
    const strip = stripRef.current;
    const child = strip?.children[index] as HTMLElement | undefined;
    if (!strip || !child) return;
    const a = strip.getBoundingClientRect();
    const b = child.getBoundingClientRect();
    strip.scrollBy({ left: b.left + b.width / 2 - (a.left + a.width / 2), behavior: 'smooth' });
  }, [index]);

  const poster = hero.poster_url ?? hero.banner_url ?? '';
  const art = hero.banner_url ?? poster;

  return (
    <section className="mx-auto w-full max-w-[1400px] px-3 pt-2 sm:px-8 sm:pt-4">
      {/* Fixed height, so changing slides never shifts the page below. */}
      <div
        className="relative h-[440px] overflow-hidden rounded-3xl bg-[#0D1530] ring-1 ring-[#8FD3FF]/20 shadow-[0_24px_60px_rgba(0,0,0,0.55)] sm:h-[420px] lg:h-[480px]"
        onTouchStart={(e) => onTouchStart(e.touches[0].clientX)}
        onTouchEnd={(e) => onTouchEnd(e.changedTouches[0].clientX)}
      >
        <img
          key={hero.id}
          src={art}
          alt=""
          draggable={false}
          fetchPriority="high"
          className={`hero-card-enter absolute inset-0 h-full w-full object-cover object-top ${
            hero.banner_url ? '' : 'sm:scale-110 sm:opacity-50 sm:blur-2xl'
          }`}
        />
        {/* Shade only where text sits: bottom on phones, left on wide screens. */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B18] via-[#070B18]/55 to-transparent sm:bg-gradient-to-r sm:from-[#070B18] sm:via-[#070B18]/80" />

        {!hero.banner_url && (
          <button
            onClick={() => onSelectShow(hero)}
            aria-label={hero.title}
            className="absolute right-16 top-1/2 hidden aspect-[2/3] h-[84%] -translate-y-1/2 rotate-2 overflow-hidden rounded-2xl ring-1 ring-white/25 shadow-[0_24px_60px_rgba(0,0,0,0.7)] transition duration-300 hover:rotate-0 sm:block"
          >
            <img src={poster} alt="" className="h-full w-full object-cover" draggable={false} />
          </button>
        )}

        <div className="absolute inset-x-0 bottom-0 p-4 sm:inset-y-0 sm:flex sm:max-w-[58%] sm:flex-col sm:justify-center sm:p-10">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {heroRank && !hero.coming_soon && <Badge tone="info">TOP #{heroRank}</Badge>}
            {hero.coming_soon ? (
              <Badge tone="mark" icon={<Clock className="h-3 w-3" />}>{t.comingSoonLabel}</Badge>
            ) : heroIsFree ? (
              <Badge tone="free">{t.freeBadge}</Badge>
            ) : heroIsMovie ? (
              <Badge tone="price">{t.movieOneOff}</Badge>
            ) : (
              <Badge tone="vip" icon={<Crown className="h-3 w-3" />}>{t.vipBadge ?? 'VIP'}</Badge>
            )}
          </div>
          {/* Loose line height keeps Khmer vowels and subscripts from clipping. */}
          <h2 className="line-clamp-2 text-2xl font-black leading-[1.5] sm:text-4xl" style={{ fontFamily: 'Battambang, "Kantumruy Pro", sans-serif' }}>
            {hero.title}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-semibold text-[#B8C7E0] sm:text-sm">
            <span className="flex items-center gap-1 text-[#F5C563]">
              <Star className="h-3.5 w-3.5 fill-[#F5C563]" /> {Number(hero.rating).toFixed(1)}
            </span>
            {hero.release_year && <span>{hero.release_year}</span>}
            <span>{hero.type === 'movie' ? t.movie : t.series}</span>
            {heroGenre && <span className="truncate">{heroGenre}</span>}
            {hero.type === 'series' && hero.status !== 'completed' && <span className="text-[#8FD3FF]">{t.ongoing}</span>}
          </div>
          <div className="mt-3 flex items-center gap-2 sm:mt-5">
            <button
              onClick={() => onSelectShow(hero)}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#8FD3FF] px-6 py-2.5 text-sm font-black text-[#06101F] transition hover:bg-[#BDE6FF] active:scale-95 sm:flex-none"
            >
              {hero.coming_soon ? <Clock className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              {hero.coming_soon ? t.comingSoonLabel : t.play}
            </button>
            <button
              onClick={() => setInList(toggleWatchlist(hero))}
              className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-bold backdrop-blur-sm transition hover:bg-white/20 active:scale-95 sm:flex-none"
            >
              {inList ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {t.myList}
            </button>
          </div>
        </div>

        {shows.length > 1 && (
          <>
            <button onClick={onPrev} aria-label="Previous" className="absolute left-2 top-3 hidden h-9 w-9 items-center justify-center rounded-full bg-black/45 hover:bg-black/70 md:flex">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button onClick={onNext} aria-label="Next" className="absolute right-2 top-3 hidden h-9 w-9 items-center justify-center rounded-full bg-black/45 hover:bg-black/70 md:flex">
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden bg-white/10">
              <div key={index} className="hero-progress-fill h-full bg-[#8FD3FF]" style={{ animationDuration: `${HERO_AUTO_MS}ms` }} />
            </div>
          </>
        )}
      </div>

      {shows.length > 1 && (
        <div ref={stripRef} className="strip-fade no-scrollbar mt-3 flex gap-2.5 overflow-x-auto overscroll-x-contain px-2 py-2">
          {shows.map((s, i) => (
            <button
              key={s.id}
              onClick={() => onGoTo(i)}
              aria-label={s.title}
              aria-current={i === index}
              className={`aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-xl transition duration-300 sm:w-[72px] ${
                i === index ? '-translate-y-1 ring-2 ring-[#8FD3FF] shadow-[0_8px_22px_rgba(143,211,255,0.35)]' : 'ring-1 ring-white/10'
              }`}
            >
              <img src={s.poster_url ?? s.banner_url ?? ''} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" draggable={false} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------- Bottom tab bar (mobile) ---------- */

interface BottomNavProps {
  t: { navHome: string; navSearch: string; navSeries: string; navMovies: string; navMyList: string; navAccount: string };
  active: 'home' | 'search' | 'series' | 'movies' | null;
  onHome: () => void;
  onSearch: () => void;
  onSeries: () => void;
  onMovies: () => void;
  onMyList: () => void;
  onAccount: () => void;
  /** Highlights the "មើលបន្ត" tab when there's watch history to resume —
   *  see NavLink's `highlight` for the same idea on the desktop nav. */
  hasHistory?: boolean;
}

function BottomNav({ t, active, onHome, onSearch, onSeries, onMovies, onMyList, onAccount, hasHistory }: BottomNavProps) {
  return (
    // Welded to the bottom edge of the screen (not a floating pill): on a
    // phone the tab bar has to sit in the thumb's resting place, flush
    // with the home indicator, exactly like the previous home screen.
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-black/95 backdrop-blur-xl sm:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="mx-auto flex max-w-[560px] items-stretch justify-between px-1">
        <BottomNavItem icon={<Home className="h-5 w-5" />} label={t.navHome} active={active === 'home'} onClick={onHome} />
        <BottomNavItem icon={<Search className="h-5 w-5" />} label={t.navSearch} active={active === 'search'} onClick={onSearch} />
        <BottomNavItem icon={<Tv className="h-5 w-5" />} label={t.navSeries} active={active === 'series'} onClick={onSeries} />
        <BottomNavItem icon={<Film className="h-5 w-5" />} label={t.navMovies} active={active === 'movies'} onClick={onMovies} />
        <BottomNavItem icon={<Bookmark className="h-5 w-5" />} label={t.navMyList} active={false} onClick={onMyList} highlight={hasHistory} />
        <BottomNavItem icon={<User className="h-5 w-5" />} label={t.navAccount} active={false} onClick={onAccount} />
      </div>
    </nav>
  );
}

interface BottomNavItemProps {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  highlight?: boolean;
}

function BottomNavItem({ icon, label, active, onClick, highlight }: BottomNavItemProps) {
  return (
    <button
      onClick={onClick}
      className={`relative flex flex-1 flex-col items-center gap-1 py-2.5 transition ${
        active ? 'text-[#E5B84B]' : highlight ? 'text-[#E5B84B]' : 'text-[#9AA4BD] active:text-white/80'
      }`}
    >
      {active && (
        <span
          className="pointer-events-none absolute inset-x-4 top-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#F6D365] to-transparent"
          aria-hidden
        />
      )}
      <span className="relative">
        {icon}
        {highlight && !active && (
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#E5B84B] shadow-[0_0_6px_rgba(229,184,75,0.9)]" aria-hidden />
        )}
      </span>
      {/* 9.5px is small enough that a clipped Khmer vowel reads as a
          smudge rather than as a missing mark, which is why these labels
          looked blurry rather than obviously cut. leading-[1.5] gives the
          line box room for the marks above and below; `truncate` still
          keeps every tab to one line. */}
      <span
        className={`max-w-full truncate px-0.5 text-[10px] leading-[1.5] ${
          highlight && !active ? 'font-bold' : 'font-semibold'
        }`}
      >
        {label}
      </span>
    </button>
  );
}

interface NavLinkProps {
  label: string;
  active: boolean;
  onClick: () => void;
  /** Lit up in the accent color with a small dot when there's watch
   *  history to resume — the "មើលបន្ត" link otherwise looks identical
   *  whether or not there's anything worth going back for. */
  highlight?: boolean;
}

function NavLink({ label, active, onClick, highlight }: NavLinkProps) {
  return (
    <button
      onClick={onClick}
      className={`relative shrink-0 whitespace-nowrap px-0.5 pb-2 pt-1 text-[11px] transition sm:text-sm ${
        active
          ? 'font-display font-bold tracking-wide text-white'
          : highlight
            ? 'font-bold text-[#E5B84B]'
            : 'font-semibold text-white/50 hover:text-[#F5F1E8]/80'
      }`}
    >
      {label}
      {highlight && !active && (
        <span className="absolute -right-2 top-0.5 h-1.5 w-1.5 rounded-full bg-[#E5B84B] shadow-[0_0_6px_rgba(229,184,75,0.9)]" aria-hidden />
      )}
      {active && (
        <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#F5C16B] to-[#E8A33D] shadow-[0_0_10px_rgba(232, 163, 61,0.8)]" />
      )}
    </button>
  );
}

/* ---------- Content rail row ---------- */

interface RailRowProps {
  title: string;
  /** A lucide icon at `h-5 w-5`, with NO colour class of its own — the
   *  row's role decides the colour, so an icon that arrives already
   *  painted is the exact drift this component exists to stop. */
  icon?: React.ReactNode;
  /** Optional decorative emoji shown instead of a lucide icon — used for
   *  genre rows so each one reads with a bit of its own personality. */
  emoji?: string;
  /** What this row IS, which is what decides its colour. See
   *  lib/rowAccent — rows pick a role, never a hex value. */
  role?: RowRole;
  shows: Show[];
  onSelectShow: (s: Show) => void;
  /** show id -> newest episode number, for each card's EP badge. */
  episodeNumbers?: Record<string, number>;
  onViewAll?: () => void;
  viewAllLabel?: string;
  /** Small colored tag chip shown next to the row title (e.g. NEW / HOT /
   *  FREE) — gives every row its own at-a-glance identity instead of a
   *  uniform plain heading. */
  tag?: { label: string; tone?: BadgeTone };
  /** Per-card season numbers, keyed by show id. Only the seasons row
   *  passes this — see ShowCard's `seasonNumber`. */
  seasons?: Record<string, { season: number; base: string }>;
  /** show id -> season number of the paid season that follows. */
  continuesAt?: Record<string, number>;
  /** A row nested under another heading: smaller title, no divider rule,
   *  tighter spacing. Used for the per-series season rows, which sit as a
   *  group under one "series with seasons" heading and would otherwise
   *  each shout as loudly as a top-level rail. */
  subRow?: boolean;
}

/** The "Continue Watching" rail. Deliberately not a `RailRow`: its cards
 *  are episode thumbnails (16:9, from `episode.thumbnail_url`) not poster
 *  art (2:3), and each one resumes a specific episode on tap rather than
 *  opening the show detail screen — different enough on both axes that
 *  bending `RailRow`/`ShowCard` to fit would cost more than it saves.
 *  Shares the same header grammar (accent bar, icon, title, gradient
 *  rule) and the same `rail-section`/`rail-scroller` scroll behaviour so
 *  it still reads as one row among the others, not a bolted-on widget. */
function ContinueWatchingRail({
  items,
  onResumeEpisode,
}: {
  items: ContinueItem[];
  onResumeEpisode: (show: Show, episodeId: string) => void;
}) {
  const scrollerRef = useCallback((node: HTMLDivElement | null) => {
    if (node) node.scrollLeft = 0;
  }, []);
  const accent = ROW_ACCENT.guide;
  const { lang } = useLang();
  const t = appText[lang];

  return (
    <section className="rail-section mt-8" style={{ '--row-accent': accent } as React.CSSProperties}>
      <div
        className="mb-4 h-px w-full"
        style={{
          background: `linear-gradient(90deg, ${tint(accent, 0.55)} 0%, ${tint(accent, 0.14)} 22%, rgba(255,255,255,0.05) 55%, transparent 100%)`,
        }}
        aria-hidden
      />
      <div className="mb-3 flex items-center gap-2">
        <span
          className="h-4 w-[3px] shrink-0 rounded-sm"
          style={{ background: accent, boxShadow: `0 0 10px ${tint(accent, 0.5)}` }}
          aria-hidden
        />
        <Clock className="h-5 w-5 shrink-0" style={{ color: accent }} aria-hidden />
        <h2 className="truncate text-[15px] font-bold leading-[1.55] sm:text-lg">{t.continueWatching}</h2>
      </div>
      <div ref={scrollerRef} className="rail-scroller no-scrollbar flex gap-3 overflow-x-auto pb-3">
        {items.map((item) => (
          <button
            key={item.show.id}
            onClick={() => onResumeEpisode(item.show, item.episode.id)}
            className="group w-[132px] shrink-0 text-left sm:w-[156px]"
            style={{ scrollSnapAlign: 'start' }}
          >
            <div
              className="relative aspect-video overflow-hidden rounded-xl border transition group-hover:-translate-y-0.5"
              style={{ borderColor: tint(accent, 0.18) }}
            >
              <img
                src={item.episode.thumbnail_url ?? item.show.banner_url ?? ''}
                alt={item.episode.title}
                loading="lazy"
                decoding="async"
                width={1600}
                height={900}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" aria-hidden />
              <div className="absolute inset-0 flex items-center justify-center opacity-90 transition group-hover:opacity-100">
                <div
                  className="flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-sm"
                  style={{ background: tint(accent, 0.85), boxShadow: `0 0 14px ${tint(accent, 0.5)}` }}
                >
                  <Play className="h-3 w-3 fill-white text-white" />
                </div>
              </div>
              <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 py-0.5 text-[8.5px] font-bold text-white/90">
                {t.epShort} {item.episode.episode_number}
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] font-semibold text-white">{item.show.title}</p>
            <p className="truncate text-[9.5px] text-[#9AA4BD]">{item.episode.title}</p>
          </button>
        ))}
      </div>
    </section>
  );
}

function RailRow({
  title,
  icon,
  emoji,
  role = 'plain',
  shows,
  onSelectShow,
  episodeNumbers,
  onViewAll,
  viewAllLabel,
  tag,
  seasons,
  subRow,
  continuesAt,
}: RailRowProps) {
  const scrollerRef = useCallback((node: HTMLDivElement | null) => {
    if (node) node.scrollLeft = 0;
  }, []);
  const accent = ROW_ACCENT[role];
  const { lang } = useLang();
  const t = appText[lang];

  // When every card in a rail carries the same access badge, that badge
  // describes the ROW, not eight separate posters — so it is printed once
  // in the heading and left off the artwork entirely. A rail whose cards
  // genuinely differ keeps the per-card badges, because there the badge
  // is the only thing telling two neighbouring covers apart.
  const rowAccess = useMemo(() => {
    if (shows.length === 0) return null;
    const key = (s: Show) =>
      s.coming_soon
        ? 'soon'
        : s.type === 'movie'
          ? s.is_free
            ? 'free'
            : 'movie'
          : s.is_free
            ? 'free'
            : 'vip';
    const first = key(shows[0]);
    return shows.every((s) => key(s) === first) ? first : null;
  }, [shows]);

  const rowAccessBadge =
    rowAccess === 'soon' ? (
      <Badge tone="mark" icon={<Clock className="h-3 w-3" />}>
        {t.comingSoonLabel}
      </Badge>
    ) : rowAccess === 'free' ? (
      <Badge tone="free">{t.freeBadge}</Badge>
    ) : rowAccess === 'movie' ? (
      // Says "these are bought one at a time", not what they cost. Titles
      // are priced individually now, so one number in a row heading would
      // be right for the first card and wrong for the next — the price
      // belongs on each card, where it can tell the truth.
      <Badge tone="price" icon={<Film className="h-3 w-3" />}>
        {t.movieOneOff}
      </Badge>
    ) : rowAccess === 'vip' ? (
      <Badge tone="vip" icon={<Crown className="h-3 w-3" />}>
        {t.vipBadge}
      </Badge>
    ) : null;

  return (
    <section
      // `rail-section` is what keeps a page of eleven rails scrolling at
      // frame rate: it lets the browser skip layout and paint for rows
      // that are nowhere near the viewport. `--row-accent` is read by
      // every ShowCard inside, so a card lights up in its own row's
      // colour rather than one hard-coded blue.
      className={`rail-section ${subRow ? 'mt-3' : 'mt-8'}`}
      style={{ '--row-accent': accent } as React.CSSProperties}
    >
      {/* The rule above the row carries the row's colour at its left edge
          and dissolves into nothing — so scrolling the page reads as a
          sequence of coloured openings rather than eleven identical grey
          hairlines. */}
      {!subRow && (
        <div
          className="mb-4 h-px w-full"
          style={{
            background: `linear-gradient(90deg, ${tint(accent, 0.55)} 0%, ${tint(accent, 0.14)} 22%, rgba(255,255,255,0.05) 55%, transparent 100%)`,
          }}
          aria-hidden
        />
      )}
      <div className={`flex items-center justify-between gap-2 ${subRow ? 'mb-1.5 pl-3' : 'mb-3'}`}>
        <div className="flex min-w-0 items-center gap-2">
          {/* The one solid block of the row's colour on the whole screen.
              A sub-row is already inside a titled section, so it drops
              the rule entirely rather than repeating its parent's. */}
          {!subRow && (
            <span
              className="h-4 w-[3px] shrink-0 rounded-sm"
              style={{ background: accent, boxShadow: `0 0 10px ${tint(accent, 0.5)}` }}
              aria-hidden
            />
          )}
          {icon ? (
            <span className="flex shrink-0 items-center" style={{ color: accent }} aria-hidden>
              {icon}
            </span>
          ) : (
            emoji && <span className="text-base leading-none">{emoji}</span>
          )}
          {subRow ? (
            <h3 className="truncate text-[13px] font-bold text-white/90">{title}</h3>
          ) : (
            <h2 className="truncate text-[15px] font-bold leading-[1.55] sm:text-lg">{title}</h2>
          )}
          {/* The access badge the whole row shares, printed here instead
              of over every poster in it. A row-level `tag` (HOT, SOON)
              still wins the slot when one is set, so the heading never
              carries two chips saying different things. */}
          {tag ? <Badge tone={tag.tone ?? 'info'}>{tag.label}</Badge> : rowAccessBadge}
        </div>
        {/* Icon-only now — every row repeating the same "View All" text
            down the length of a page this long added up to a lot of
            words saying the same thing. The label still exists, just as
            the accessible name instead of visible text. */}
        {onViewAll && (
          <button
            onClick={onViewAll}
            aria-label={viewAllLabel}
            title={viewAllLabel}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#9AA4BD] transition hover:bg-white/5 hover:text-[#F5F1E8]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
      <div ref={scrollerRef} className="rail-scroller no-scrollbar flex gap-3 overflow-x-auto pb-3">
        {shows.map((s) => (
          <ShowCard
            key={s.id}
            show={s}
            onClick={onSelectShow}
            latestEpisode={episodeNumbers?.[s.id]}
            seasonNumber={seasons?.[s.id]?.season}
            displayTitle={seasons?.[s.id]?.base}
            titleFromSeason={subRow}
            continuesAtSeason={continuesAt?.[s.id]}
            hideAccessBadge={rowAccess !== null}
          />
        ))}
      </div>
    </section>
  );
}
