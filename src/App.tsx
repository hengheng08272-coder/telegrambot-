import { useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/supabaseClient';
import { fetchProfile, signInWithTelegram, type Profile } from '@/lib/auth';
import { fetchShowById, fetchEpisodesByShow, checkTelegramUserBlocked } from '@/lib/api';
import type { Show, ShowWithGenres, Episode } from '@/lib/types';
import { addToContinueWatching } from '@/lib/watchlist';
import AuthScreen from '@/components/AuthScreen';
import HomeScreen, { type Tab } from '@/components/HomeScreen';
import ShowDetailScreen from '@/components/ShowDetailScreen';
import LegalScreen from '@/components/LegalScreen';
import AccountScreen from '@/components/AccountScreen';
import VideoPlayerScreen from '@/components/VideoPlayerScreen';
import WatchlistScreen from '@/components/WatchlistScreen';
import AdminScreen from '@/components/AdminScreen';
import DesktopBlockedScreen from '@/components/DesktopBlockedScreen';
import CopyrightBlockedScreen from '@/components/CopyrightBlockedScreen';
import LuckyDrawModal from '@/components/LuckyDrawModal';
import SubscriptionModal from '@/components/SubscriptionModal';
import VerifyingPill from '@/components/VerifyingPill';
import MoviePurchaseModal from '@/components/MoviePurchaseModal';
import WatchWarningModal from '@/components/WatchWarningModal';
import { fetchMyWatchWarning, type WatchWarning } from '@/lib/watchGuard';
import AnnouncementBanner from '@/components/AnnouncementBanner';
import { useIsMobile } from '@/lib/useIsMobile';
import { getSubscriptionStatus } from '@/lib/subscription';
import { getMyMoviePurchases } from '@/lib/moviePurchase';
import { getAvailableBonusSpin } from '@/lib/spin';

// Which bonus draw this device has already auto-opened. Stores the
// submission id, not a boolean, so a viewer who buys again gets their
// next draw popped rather than being silently skipped forever.
const BONUS_SPIN_SHOWN_KEY = 'nint_bonus_spin_shown_for';
import { recordReferralIfPresent } from '@/lib/referral';
import { initTelegramApp, isInTelegram, registerBackButtonHandler, unregisterBackButtonHandler, showBackButton, hideBackButton, getStartParam, hapticTap, hapticSuccess, getCurrentTelegramProfile, getTelegramInitData } from '@/lib/telegram';

// This build is the Telegram VIP Mini App: the app itself opens for
// everyone, no group-join check and no viewer sign-in/sign-up required.
// Free shows/episodes (is_free / is_free_preview) play for anyone; a VIP
// subscription (paid via KHQR screenshot, reviewed by the admin) is the
// only thing gating everything else. Everyone is identified by their
// Telegram id, and subscriptions are keyed to that. The only login left
// is the existing admin sign-in, desktop-only, for content management
// and payment review.
type Screen =
  | { name: 'auth'; mode: 'signin' | 'signup' }
  | { name: 'home' }
  | { name: 'detail'; show: Show }
  | { name: 'player'; episode: Episode; show: ShowWithGenres }
  | { name: 'watchlist' }
  | { name: 'legal' }
  | { name: 'account' }
  | { name: 'admin' };

function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [searchOpen, setSearchOpen] = useState(false);
  const [showSpin, setShowSpin] = useState(false);
  const [showSubscribe, setShowSubscribe] = useState(false);
  // A receipt is with the admin and no decision has come back yet. The
  // payment sheet raises this, then the viewer is free to close it and
  // go watch something — see VerifyingPill, which brings them back to
  // the same ticket.
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  // Standalone $1 movies — bought and unlocked independently of VIP, so
  // this is tracked separately from `subscribed` rather than folded into
  // it. `showBuyMovie` holds the show currently up for purchase (null =
  // no purchase modal open); it's a `Show`, not just an id, so the modal
  // has the poster/title without a second fetch.
  const [purchasedMovies, setPurchasedMovies] = useState<Set<string>>(new Set());
  const [showBuyMovie, setShowBuyMovie] = useState<Show | null>(null);
  const refreshPurchasedMovies = () => {
    getMyMoviePurchases().then(setPurchasedMovies);
  };
  const [bonusSpinReady, setBonusSpinReady] = useState(false);
  // Checked once on boot against the viewer's own Telegram identity (see
  // lib/telegram's getCurrentTelegramProfile) — a match on the admin's
  // block list (Admin Panel -> Blocked Users) replaces the whole app
  // with CopyrightBlockedScreen below instead of granting any access.
  // `checked` gates rendering so a blocked viewer never sees even a
  // flash of real content while the query is in flight.
  const [telegramBlock, setTelegramBlock] = useState<{ checked: boolean; blocked: boolean }>({
    checked: false,
    blocked: false,
  });
  useEffect(() => {
    const tgUser = getCurrentTelegramProfile();
    if (!tgUser) {
      setTelegramBlock({ checked: true, blocked: false });
      return;
    }
    checkTelegramUserBlocked(tgUser.id, tgUser.username).then((result) => {
      setTelegramBlock({ checked: true, blocked: result.blocked });
    });
  }, []);

  // Mass-download detection now says something to the viewer before it
  // does anything to them (see lib/watchGuard). Polled rather than pushed:
  // a flag is raised by a database trigger while the person is mid-session,
  // and a check only on boot would show them the warning the NEXT time
  // they opened the app — after the behaviour it is trying to interrupt.
  const [watchWarning, setWatchWarning] = useState<WatchWarning | null>(null);
  useEffect(() => {
    let active = true;
    const check = () => {
      fetchMyWatchWarning().then((w) => {
        if (active) setWatchWarning((current) => current ?? w);
      });
    };
    check();
    const id = window.setInterval(check, 120_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);
  const refreshSubscription = () => {
    getSubscriptionStatus().then((s) => {
      setSubscribed(s.subscribed);
      // VIP landed — whatever was being verified is settled, so the
      // pill has nothing left to point at.
      if (s.subscribed) setVerifyingPayment(false);
    });
    getAvailableBonusSpin().then((info) => {
      setBonusSpinReady(!!info);
      // Show an eligible VIP their draw on open rather than waiting for
      // them to notice the gift badge. Keyed on the submission id and
      // remembered locally so it pops once per unclaimed draw — the
      // badge stays as the way back in after that, so a viewer who
      // dismissed it has not lost anything.
      if (info && localStorage.getItem(BONUS_SPIN_SHOWN_KEY) !== info.submissionId) {
        localStorage.setItem(BONUS_SPIN_SHOWN_KEY, info.submissionId);
        setShowSpin(true);
      }
    });
  };
  useEffect(() => {
    refreshSubscription();
    refreshPurchasedMovies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The sheet does the real polling; this only exists so a viewer who
  // closed it while a receipt was in flight still sees VIP switch on by
  // itself, and the pill disappear, without reopening anything.
  useEffect(() => {
    if (!verifyingPayment || showSubscribe) return;
    const timer = window.setInterval(refreshSubscription, 20000);
    return () => window.clearInterval(timer);
  }, [verifyingPayment, showSubscribe]);
  // The payment sheet is mounted from three screens (home, detail,
  // account) with identical wiring, so it is described once here. The
  // pill takes its place while a receipt is with the admin, so waiting
  // never costs the viewer the app.
  const subscriptionSheet = (
    <>
      {showSubscribe && (
        <SubscriptionModal
          onClose={() => setShowSubscribe(false)}
          onSubmitted={() => {
            hapticSuccess();
            refreshSubscription();
          }}
          onApproved={() => {
            hapticSuccess();
            refreshSubscription();
          }}
          onGoSpin={() => {
            setShowSubscribe(false);
            setShowSpin(true);
          }}
          onVerifyingChange={setVerifyingPayment}
        />
      )}
      {verifyingPayment && !showSubscribe && (
        <VerifyingPill onClick={() => setShowSubscribe(true)} />
      )}
    </>
  );

  const isMobile = useIsMobile();
  const isAdmin = !!profile?.is_admin;
  // Testing override: ?admin=1 forces the admin gate on regardless of screen
  // width, so the admin sign-in screen can be reached from Bolt's mobile preview.
  const adminOverride =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('admin') === '1';

  // Tell Telegram the app is ready + expand to full height. Also resolve
  // a deep link: a group message linking to https://t.me/Bot/app?startapp=show_<id>
  // opens straight to that show instead of the home screen. A personal
  // referral link (?startapp=ref_<telegram_id>, see lib/referral.ts and
  // AccountScreen's "Invite & Earn" card) instead tags this viewer as
  // referred by that person — it doesn't change what screen they land on.
  // `?startapp=vip` opens the payment sheet straight away, which is what
  // the auto-post's membership button links to.
  useEffect(() => {
    initTelegramApp();
    const startParam = getStartParam();
    if (startParam?.startsWith('show_')) {
      const showId = startParam.slice('show_'.length);
      fetchShowById(showId).then((show) => {
        if (show) setScreen({ name: 'detail', show });
      });
    } else if (startParam?.startsWith('ref_')) {
      const referrerId = startParam.slice('ref_'.length);
      recordReferralIfPresent(referrerId);
    } else if (startParam === 'vip') {
      // The group's "become a member" button lands here. It opens the
      // payment sheet directly rather than the home screen: somebody who
      // tapped a button that says JOIN has already decided, and making
      // them find the crown again is where that decision gets lost.
      setShowSubscribe(true);
    }
  }, []);

  // Telegram Mini Apps have no browser chrome, so there's no native back
  // arrow — Telegram gives us a BackButton bound to one callback instead.
  // Keep a ref to "what back means right now" so we register the click
  // handler once and just update what it points to as the screen changes.
  const backTargetRef = useRef<() => void>(() => {});
  useEffect(() => {
    const handleBack = () => backTargetRef.current();
    registerBackButtonHandler(handleBack);
    return () => unregisterBackButtonHandler(handleBack);
  }, []);

  useEffect(() => {
    if (screen.name === 'home') {
      backTargetRef.current = () => {};
      hideBackButton();
      return;
    }
    if (screen.name === 'player') {
      backTargetRef.current = () => setScreen({ name: 'detail', show: screen.show });
    } else {
      backTargetRef.current = () => setScreen({ name: 'home' });
    }
    showBackButton();
  }, [screen]);

  // Admin session bootstrap only. Viewers never sign in, so there is
  // nothing to restore for them.
  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setSession(data.session);
      if (data.session?.user) {
        const p = await fetchProfile(data.session.user.id);
        setProfile(p);
        // An admin session lives in the browser, and inside Telegram
        // that browser is shared by every Telegram account on the
        // phone — switching accounts does not clear it. So a stored
        // session saying is_admin proves only that an administrator
        // once signed in on this device, not that the person holding
        // it now is one.
        //
        // Re-prove it against the identity Telegram signed for THIS
        // open. A match re-mints the session at whatever level
        // admin_users grants; anything else is not an administrator
        // and the session is dropped.
        //
        // Only inside Telegram. Outside it there is no initData to
        // check, and the desktop password sign-in is the way back in
        // if the Telegram route ever fails — this must not log that
        // person straight out again.
        if (p?.is_admin && getTelegramInitData()) {
          const role = await signInWithTelegram();
          if (!role) {
            await supabase.auth.signOut();
            if (active) setProfile(null);
          }
        }
      } else {
        // No stored session. Inside Telegram an administrator gets one
        // without typing anything: the edge function verifies the signed
        // initData and mints it. For everybody else this returns null
        // and nothing changes — not being an admin is the ordinary case,
        // not a failure. onAuthStateChange below loads the profile.
        await signInWithTelegram();
      }
      setAuthReady(true);
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      (async () => {
        setSession(sess);
        if (sess?.user) {
          const p = await fetchProfile(sess.user.id);
          setProfile(p);
        } else {
          setProfile(null);
        }
      })();
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleAdminAuthSuccess = () => {
    setScreen({ name: 'admin' });
  };

  // Episodes marked is_free_preview, or shows marked is_free, play for
  // everyone. A standalone movie that isn't free needs to have been
  // BOUGHT ($1, see MoviePurchaseModal) — VIP does not cover it, by
  // design, so this check never falls back to `subscribed` for a movie.
  // Everything else (series) still needs an active subscription.
  const handlePlayEpisode = (episode: Episode, show: ShowWithGenres) => {
    const free = show.is_free || episode.is_free_preview;
    if (free) {
      hapticTap();
      addToContinueWatching(show, episode, episode.episode_number - 1);
      setScreen({ name: 'player', episode, show });
      return;
    }
    if (show.type === 'movie') {
      if (!purchasedMovies.has(show.id)) {
        setShowBuyMovie(show);
        return;
      }
      hapticTap();
      addToContinueWatching(show, episode, episode.episode_number - 1);
      setScreen({ name: 'player', episode, show });
      return;
    }
    if (!subscribed) {
      setShowSubscribe(true);
      return;
    }
    hapticTap();
    addToContinueWatching(show, episode, episode.episode_number - 1);
    setScreen({ name: 'player', episode, show });
  };

  // Resume a continue-watching item: fetch fresh show detail + episodes,
  // then jump to the remembered episode.
  const handleResumeEpisode = async (show: Show, episodeId: string) => {
    const [detail, eps] = await Promise.all([
      fetchShowById(show.id),
      fetchEpisodesByShow(show.id),
    ]);
    const ep = eps.find((e) => e.id === episodeId);
    if (detail && ep) {
      handlePlayEpisode(ep, detail);
    } else if (detail) {
      setScreen({ name: 'detail', show });
    } else {
      setScreen({ name: 'detail', show });
    }
  };

  // Keep activeTab roughly in sync with the screen so it's ready if any
  // header nav state ever needs it when we navigate away from home and back.
  useEffect(() => {
    if (screen.name === 'home') setActiveTab('home');
    else if (screen.name === 'watchlist') setActiveTab('watchlist');
  }, [screen.name]);

  if (!authReady || !telegramBlock.checked) {
    return <div className="min-h-screen bg-app" />;
  }

  if (telegramBlock.blocked) {
    return <CopyrightBlockedScreen />;
  }

  // Desktop is admin-only. On mobile (the real Telegram Mini App surface)
  // everyone lands straight in the viewer app below — no gate, no login.
  // Being genuinely inside Telegram (even the Desktop client, which can
  // report a wide viewport) also skips the gate entirely, so a wide
  // Telegram window should never get shown the "open on your phone" QR
  // screen. The adminOverride (?admin=1) forces the gate on for testing
  // in Bolt's plain-browser mobile preview — it never applies once we're
  // actually inside Telegram.
  const inTelegramClient = isInTelegram();
  const showDesktopGate = !inTelegramClient && (!isMobile || adminOverride);
  if (showDesktopGate && !isAdmin) {
    return (
      <DesktopBlockedScreen
        authOpen={screen.name === 'auth'}
        onOpenAdminSignIn={() => setScreen({ name: 'auth', mode: 'signin' })}
      >
        <AuthScreen
          mode={screen.name === 'auth' ? screen.mode : 'signin'}
          onBack={() => setScreen({ name: 'home' })}
          onSuccess={handleAdminAuthSuccess}
          onSwitch={(mode) => setScreen({ name: 'auth', mode })}
          kickedOut={false}
        />
      </DesktopBlockedScreen>
    );
  }

  // Reachable from mobile via the hidden 5-tap logo gesture on the
  // Account screen (see AccountScreen's onAdminSecretTap) — the desktop
  // gate above never fires on mobile/Telegram, so without this branch
  // there'd be no way to land on the sign-in screen at all outside of
  // desktop.
  if (screen.name === 'auth') {
    return (
      <AuthScreen
        mode={screen.mode}
        onBack={() => setScreen({ name: 'home' })}
        onSuccess={handleAdminAuthSuccess}
        onSwitch={(mode) => setScreen({ name: 'auth', mode })}
        kickedOut={false}
      />
    );
  }

  if (screen.name === 'admin') {
    if (!profile?.is_admin) return null;
    return (
      <AdminScreen
        onBack={() => setScreen({ name: 'home' })}
        isSuperAdmin={profile?.admin_role === 'super_admin'}
      />
    );
  }

  if (screen.name === 'watchlist') {
    return (
      <WatchlistScreen
        onSelectShow={(show) => setScreen({ name: 'detail', show })}
        onBack={() => setScreen({ name: 'home' })}
        onResumeEpisode={handleResumeEpisode}
      />
    );
  }

  if (screen.name === 'legal') {
    return <LegalScreen onBack={() => setScreen({ name: 'home' })} />;
  }

  if (screen.name === 'account') {
    return (
      <>
        <AccountScreen
          onBack={() => setScreen({ name: 'home' })}
          onOpenWatchlist={() => setScreen({ name: 'watchlist' })}
          onOpenSubscription={() => setShowSubscribe(true)}
          onOpenSpin={() => setShowSpin(true)}
          onOpenLegal={() => setScreen({ name: 'legal' })}
          onAdminSecretTap={() => setScreen({ name: 'auth', mode: 'signin' })}
          onOpenAdmin={isAdmin ? () => setScreen({ name: 'admin' }) : undefined}
        />
        {showSpin && (
          <LuckyDrawModal
            onClose={() => setShowSpin(false)}
            onClaimed={() => {
              hapticSuccess();
              // The days are already on the account by the time this
              // fires — re-read so days-left and the gift badge reflect
              // the win without waiting for a reload.
              refreshSubscription();
            }}
          />
        )}
        {subscriptionSheet}
      </>
    );
  }

  if (screen.name === 'detail') {
    return (
      <>
        <ShowDetailScreen
          show={screen.show}
          onBack={() => setScreen({ name: 'home' })}
          onPlayEpisode={handlePlayEpisode}
          onSelectShow={(s) => setScreen({ name: 'detail', show: s })}
          subscribed={subscribed}
          purchasedMovieIds={purchasedMovies}
          onRequestPurchase={(s) => setShowBuyMovie(s)}
          isAdmin={isAdmin}
        />
        {showBuyMovie && (
          <MoviePurchaseModal
            show={showBuyMovie}
            onClose={() => setShowBuyMovie(null)}
            onUnlocked={() => {
              hapticSuccess();
              refreshPurchasedMovies();
            }}
          />
        )}
        {subscriptionSheet}
      </>
    );
  }

  if (screen.name === 'player') {
    return (
      <>
        <VideoPlayerScreen
          episode={screen.episode}
          show={screen.show}
          onBack={() => setScreen({ name: 'detail', show: screen.show })}
          onSwitchEpisode={(ep) => handlePlayEpisode(ep, screen.show)}
        />
        {/* handlePlayEpisode falls back to these when a switched-to episode
            (next-episode button, auto-advance, or the episode list) turns
            out to be locked — same gate the initial play button uses, so
            switching episodes from inside the player can't skip it. */}
        {showBuyMovie && (
          <MoviePurchaseModal
            show={showBuyMovie}
            onClose={() => setShowBuyMovie(null)}
            onUnlocked={() => {
              hapticSuccess();
              refreshPurchasedMovies();
            }}
          />
        )}
        {subscriptionSheet}
      </>
    );
  }

  // home — default and only real landing screen for viewers, no account
  // needed, everything unlocked. The gift badge opens the free lucky
  // spin — available to anyone, once per day, no payment.
  return (
    <>
      <AnnouncementBanner />
      <HomeScreen
        onSelectShow={(show) => setScreen({ name: 'detail', show })}
        onOpenProfile={() => setScreen({ name: 'account' })}
        onOpenSubscription={() => setShowSubscribe(true)}
        onOpenWatchlist={() => setScreen({ name: 'watchlist' })}
        onOpenRewards={() => setShowSpin(true)}
        avatarUrl={null}
        subscribed={subscribed}
        rewardsAvailable={bonusSpinReady ? 'spin-ready' : null}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        searchOpen={searchOpen}
        setSearchOpen={setSearchOpen}
        onOpenLegal={() => setScreen({ name: 'legal' })}
        onResumeEpisode={handleResumeEpisode}
        // Only an administrator is handed the door. The rights behind
        // it were granted server-side from verified Telegram initData
        // (see signInWithTelegram), so this decides which button to
        // draw, not what anybody is allowed to do.
        onOpenAdmin={isAdmin ? () => setScreen({ name: 'admin' }) : undefined}
      />
      {showSpin && (
        <LuckyDrawModal
          onClose={() => setShowSpin(false)}
          onClaimed={() => {
            hapticSuccess();
            refreshSubscription();
          }}
        />
      )}
      {showBuyMovie && (
        <MoviePurchaseModal
          show={showBuyMovie}
          onClose={() => setShowBuyMovie(null)}
          onUnlocked={() => {
            hapticSuccess();
            refreshPurchasedMovies();
          }}
        />
      )}
      {watchWarning && (
        <WatchWarningModal
          warning={watchWarning}
          onDismiss={() => setWatchWarning(null)}
        />
      )}
      {subscriptionSheet}
    </>
  );
}

export default App;
