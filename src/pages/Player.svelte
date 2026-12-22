<!-- The player, full screen, with its own controls. The SDK does the work
     (choosing how to play, reporting progress, recovering streams,
     takeovers); this is the screen around it.

     Whatever has the focus: ← and → seek 10 s (Shift: 1 min), ↑ and ↓ set
     the volume, Space plays and pauses, F is full screen, M mutes. The
     mouse wheel over the player sets the volume. A click on the picture
     plays or pauses; a double-click is full screen. On a touch screen, a
     double tap on the left or right third seeks 10 s back or ahead (each
     tap after it 10 s more). The controls hide
     after 3 s without moving, and stay while paused. The full-screen
     button shows only where it changes something: not on a TV, nor in a
     window that fills the screen already. On a TV, the remote's Back
     leaves the player: no back button. -->
<script lang="ts">
  import { homeChanged } from '../lib/homecache';
  import { sized, sizes, srcset } from '../lib/images';
  import { onDestroy, onMount, untrack } from 'svelte';
  import type { Player, PlayerOptions, Playback, Segment, Title, TitleSummary } from '../lib/sdk/overfin.js';
  import { channelsName as copyChannels, codecName, nativeControls, nativeVideo, rangeName as copyRange } from '../lib/sdk/overfin.js';
  import { explain, hls, overfin } from '../lib/client';
  import { dialog } from '../lib/dialog.svelte';
  import { ageText, clock, duration } from '../lib/format';
  import { gapEnd, rangesOf } from '../lib/gap';
  import { i18n, t, type Key } from '../lib/i18n.svelte';
  import { atEnd, leavePlayer, playInstead, takeStart } from '../lib/play';
  import { correct, playPath, titleIdOf } from '../lib/paths';
  import SeekBar from '../components/SeekBar.svelte';
  import { onTV } from '../lib/tv';
  import { mediaKey } from '../lib/mediakeys';
  import { storedCopy } from '../lib/downloads.svelte';

  let { id }: { id: string } = $props();
  // The title's whole ID: an episode's address carries TMDB's ID of it
  // alone (title_episode_tmdb_…), its series' comes with the title. Set
  // as it mounts: a new ID is a new player (App's #key).
  let fullId = '';

  let video = $state<HTMLVideoElement>();
  // In Overfin's app with its own player, the video plays there, under
  // the page: an element standing in for <video> (the SDK's nativeVideo).
  const videoTag = nativeVideo() || 'video';
  const native = videoTag !== 'video';
  // The page lets the app's picture through while the player is open
  // (html.native-video, in the styles below).
  $effect(() => {
    if (!native) return;
    document.documentElement.classList.add('native-video');
    return () => document.documentElement.classList.remove('native-video');
  });
  const mediaAttributes: Record<string, unknown> = { autoplay: true, playsinline: true };
  // Subtitles that are pictures are drawn here, over the video, by the SDK.
  let pictureCanvas = $state<HTMLCanvasElement>();
  let player: Player | null = null;
  let playback = $state<Playback | null>(null);
  let audio = $state('');
  let subtitles = $state('');
  let notice = $state<{ text: string; takenOver: boolean } | null>(null);

  // The title's page, for the loading and pause screens: fetched as the
  // player opens, beside the playback.
  let about = $state<Title | null>(null);
  // started: the first picture showed; until then, the loading screen.
  let started = $state(false);
  // blocked: the browser wouldn't start the video by itself (after a
  // refresh, nobody has clicked yet); a click or Space does.
  let blocked = $state(false);

  // The video's state, as its events tell it.
  let paused = $state(true);
  let waiting = $state(true);
  // The server can't be reached: the player waits for it (onReconnecting).
  let reconnecting = $state(false);
  let positionMs = $state(0);
  let bufferedMs = $state(0);
  let volume = $state(1);
  let muted = $state(false);
  // Already full screen when the next episode replaced the player.
  let fullscreen = $state(typeof document !== 'undefined' && !!document.fullscreenElement);
  // The window fills the screen already, without the page being full
  // screen: the browser's own full screen (F11) or a kiosk.
  function screenFilled(): boolean {
    if (typeof window === 'undefined' || document.fullscreenElement) return false;
    try {
      if (matchMedia('(display-mode: fullscreen)').matches) return true;
    } catch { /* an older browser: the sizes say it */ }
    return innerWidth >= screen.width && innerHeight >= screen.height;
  }
  let filled = $state(screenFilled());
  // The full-screen button only where it changes something: not on a TV,
  // whose browser fills the screen already, nor in a window that fills it
  // (but to leave the page's own full screen).
  const fullscreenButton = $derived(!onTV && (fullscreen || !filled));
  let scrubbing = $state(false);
  // The menu open: the versions, audio, subtitles, the episodes, the
  // settings, or none.
  let menu = $state<'' | 'versions' | 'audio' | 'subtitles' | 'episodes' | 'settings'>('');
  // The seek-bar previews, all fetched as playback starts, so they show
  // at once; kept here so the browser keeps them.
  let sheets: HTMLImageElement[] = [];
  let segment = $state<Segment | null>(null);

  const durationMs = $derived(playback?.durationMs || (video && Number.isFinite(video.duration) ? video.duration * 1000 : 0));

  // What plays, as titles are shown everywhere: an episode with its series.
  const title = $derived.by(() => {
    if (!playback) return '';
    const it = playback.title;
    if (it?.kind === 'episode' && it.series) {
      return `${it.series.name} · ${t('item.seasonEpisodeShort', { season: it.seasonNumber ?? '?', episode: it.episodeNumber ?? '?' })} · ${it.name}`;
    }
    return it?.name ?? '';
  });

  // ---- The loading and pause screens -------------------------------------------

  // What the screens show: the title's page when it's there, else what the
  // playback says.
  const shownTitle = $derived<TitleSummary | null>(about ?? playback?.title ?? null);
  const backdrop = $derived(shownTitle?.images?.backdrops?.[0] ?? shownTitle?.images?.thumb ?? shownTitle?.images?.primary);
  const facts = $derived.by(() => {
    const it = shownTitle;
    if (!it) return '';
    if (it.kind === 'episode') {
      return [t('item.seasonEpisodeShort', { season: it.seasonNumber ?? '?', episode: it.episodeNumber ?? '?' }), it.name].join(' · ');
    }
    return [it.year, it.durationMs ? duration(it.durationMs) : '', ageText(it.age)].filter(Boolean).join(' · ');
  });
  // The pause screen comes after a second paused, so a quick pause doesn't
  // flash it.
  let pauseScreen = $state(false);
  $effect(() => {
    if (!paused || !started || scrubbing || menu || notice) {
      pauseScreen = false;
      return;
    }
    const wait = setTimeout(() => (pauseScreen = true), 1000);
    return () => clearTimeout(wait);
  });

  // ---- Volume, kept for next time ----------------------------------------

  const saved = 'overfin-web-volume';
  function loadVolume() {
    try {
      const v = JSON.parse(localStorage.getItem(saved) || 'null');
      if (v && typeof v.volume === 'number') {
        volume = Math.min(1, Math.max(0, v.volume));
        muted = !!v.muted;
      }
    } catch {
      // private browsing: the default
    }
  }
  function setVolume(v: number, mute = false) {
    volume = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    muted = mute;
    if (video) {
      video.volume = volume;
      video.muted = muted;
    }
    try {
      localStorage.setItem(saved, JSON.stringify({ volume, muted }));
    } catch {
      // not kept
    }
  }

  // ---- What the person does ------------------------------------------------

  // A short sign in the middle: the new volume, or how far it jumped.
  let osd = $state('');
  let osdTimer: ReturnType<typeof setTimeout> | undefined;
  function sign(text: string) {
    osd = text;
    clearTimeout(osdTimer);
    osdTimer = setTimeout(() => (osd = ''), 900);
  }

  // tryStart starts a ready video the browser didn't start by itself,
  // noting when it refuses until someone acts.
  function tryStart() {
    if (started || !video || !video.paused || !video.autoplay) return;
    video.play().catch((err) => {
      if (err?.name === 'NotAllowedError') blocked = true;
    });
  }

  // A stream that begins just after the place asked for (a resume point a
  // little before its first piece) leaves the video waiting there, paused,
  // for ever: while it hasn't started, or waits, the place moves to the
  // piece's start (lib/gap).
  $effect(() => {
    if (!video || (started && !waiting)) return;
    const timer = setInterval(() => {
      if (!video || video.seeking || video.readyState >= 3) return;
      const to = gapEnd(rangesOf(video.buffered), video.currentTime);
      if (to !== null) video.currentTime = to + 0.01;
    }, 500);
    return () => clearInterval(timer);
  });

  // setPlaying plays or pauses, whichever is asked (a remote's Play, Pause).
  function setPlaying(on: boolean) {
    if (!video) return;
    const playing = playOn !== null ? playOn : !video.paused;
    if (playing !== on) togglePlay();
  }

  function togglePlay() {
    if (!video) return;
    // While the stream changes, the video says paused: what's wanted is
    // kept apart (switched below).
    if (playOn !== null) playOn = !playOn;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  // An audio track or a quality picked restarts the stream, which plays on
  // if it played. A second pick before the first new stream could play saw
  // the video "paused" (it was loading) and left the film paused: whether
  // it played is taken at the first pick, and holds until the last pick's
  // stream can play. Play or pause meanwhile changes it.
  let playOn: boolean | null = null;
  let changes = 0;
  function switched(change: () => Promise<unknown> | undefined) {
    // Read before the change: it empties the video at once.
    if (playOn === null) playOn = !!video && !video.paused;
    const run = ++changes;
    const v = video;
    const before = player?.playback ?? null;
    Promise.resolve(change()).then(
      // The same playback: switched in place (an audio track of the file
      // playing), no new stream, so no canplay to wait for.
      (now) => {
        if (run === changes && before && now === before) playOn = null;
      },
      () => {}, // the player shows its own failure
    );
    v?.addEventListener('canplay', function ready() {
      v.removeEventListener('canplay', ready);
      if (run !== changes) return; // a newer pick's stream: that one decides
      if (playOn && v.paused) v.play().catch(() => {});
      playOn = null;
    });
  }

  function seekTo(ms: number) {
    if (!video) return;
    video.currentTime = Math.min(Math.max(0, ms), durationMs || ms) / 1000;
    positionMs = video.currentTime * 1000;
  }
  function jump(seconds: number) {
    if (!video) return;
    seekTo(video.currentTime * 1000 + seconds * 1000);
    sign(`${seconds > 0 ? '+' : '−'}${Math.abs(seconds) >= 60 ? `${Math.abs(seconds) / 60} min` : `${Math.abs(seconds)} s`}`);
  }
  function nudgeVolume(step: number) {
    setVolume(volume + step);
    sign(t('player.volumeLevel', { n: Math.round(volume * 100) }));
  }
  function toggleMute() {
    setVolume(volume, !muted);
    sign(muted ? t('player.muted') : t('player.volumeLevel', { n: Math.round(volume * 100) }));
  }

  // The whole page goes full screen, not the player: the next episode's
  // player replaces this one, and full screen stays.
  async function toggleFullscreen() {
    const el = document.documentElement;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else if (el?.requestFullscreen) {
      await el.requestFullscreen().catch(() => {});
    } else {
      // iPhones only put the video itself full screen.
      (video as HTMLVideoElement & { webkitEnterFullscreen?: () => void })?.webkitEnterFullscreen?.();
    }
  }
  const canPip = typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled;
  function togglePip() {
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else video?.requestPictureInPicture().catch(() => {});
  }

  // On a TV (lib/tv) the remote's arrows also reach the buttons: with none
  // focused, OK plays or pauses, left and right seek, up or down show the
  // controls on play/pause; once one is, the arrows go from button to
  // button (lib/spatial), OK presses it, and Back (Escape) lets go of the
  // controls. They hide as usual, the focus with them.
  let controls = $state<HTMLDivElement>();
  function inControls() {
    const focused = document.activeElement;
    return !!focused && focused !== document.body && !!focused.closest('.player') && focused.tagName !== 'VIDEO';
  }
  function letGo() {
    if (inControls()) (document.activeElement as HTMLElement).blur();
  }
  function tvKey(event: KeyboardEvent) {
    if (inControls()) {
      // Space plays or pauses whatever has the focus (a keyboard on a TV);
      // OK (Enter) presses the focused button.
      if (event.key === ' ' || event.key === 'Spacebar') {
        if (!event.repeat) togglePlay();
        wake();
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key !== 'Escape') {
        wake();
        return;
      }
      // Back closes an open menu first, then lets go of the controls.
      if (menu) {
        // The focus back on the menu's own button.
        const opener = controls?.querySelector<HTMLElement>('button.on');
        menu = '';
        opener?.focus();
        wake();
      } else {
        letGo();
        if (!paused) shown = false;
      }
    } else {
      switch (event.key) {
        case 'Enter': case ' ': case 'Spacebar': if (!event.repeat) togglePlay(); break;
        case 'ArrowLeft': jump(-10); break;
        case 'ArrowRight': jump(10); break;
        case 'ArrowUp': case 'ArrowDown':
          wake();
          controls?.querySelector<HTMLElement>('.buttons button')?.focus();
          break;
        default: return;
      }
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') wake();
    }
    event.preventDefault();
    event.stopPropagation();
  }
  // The controls hiding let go of their focus only: the up-next box and
  // Skip stay on screen, and keep it (OK presses them, not play/pause).
  $effect(() => {
    if (onTV && !shown && controls?.contains(document.activeElement)) letGo();
  });
  // A notice on a TV takes the focus: the remote's OK presses its first
  // button (Continue here, or Back), not a control hidden under it.
  let noticeBox = $state<HTMLElement>();
  $effect(() => {
    if (onTV && notice && noticeBox) noticeBox.querySelector('button')?.focus({ preventScroll: true });
  });

  // The keys, whatever has the focus: caught before anything focused sees
  // them. Other keys go on as usual (Tab, Enter in a menu, Escape).
  // Not while a dialog is shown over the player (another page's notice
  // that answered late): its buttons take the keys.
  function key(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || notice || dialog.current) return;
    // A remote's media keys: Stop leaves the player, as Back does.
    const media = mediaKey(event);
    if (media) {
      event.preventDefault();
      event.stopPropagation();
      if (media === 'stop') return back();
      if (media === 'play') setPlaying(true);
      else if (media === 'pause') setPlaying(false);
      else jump(media === 'rewind' ? -10 : 10);
      wake();
      return;
    }
    if (onTV && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', 'Spacebar', 'Escape'].includes(event.key)) return tvKey(event);
    const long = event.shiftKey ? 60 : 10;
    switch (event.key) {
      case 'ArrowLeft': jump(-long); break;
      case 'ArrowRight': jump(long); break;
      case 'ArrowUp': nudgeVolume(0.05); break;
      case 'ArrowDown': nudgeVolume(-0.05); break;
      // Held down, Space plays or pauses once (and still does nothing else).
      case ' ': case 'Spacebar': if (!event.repeat) togglePlay(); break;
      case 'f': case 'F': toggleFullscreen(); break;
      case 'm': case 'M': toggleMute(); break;
      case 'n': case 'N':
        if (!next) return;
        goNext();
        break;
      case 'Escape':
        if (!menu) return; // the browser leaves full screen by itself
        menu = '';
        break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    wake();
  }

  // A focused button acts on Space's release: that's kept from it too.
  function keyUp(event: KeyboardEvent) {
    if ((event.key === ' ' || event.key === 'Spacebar') && !notice && !dialog.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  // A click on the picture plays or pauses; with the menu open, it closes
  // the menu; on a touch screen with the controls hidden, a tap only shows
  // them. A tap on a side waits a moment: a second one there seeks
  // instead, and so does each next one soon after.
  let lastPointer = 'mouse';
  const DOUBLE_TAP = 300;
  let tapTimer: ReturnType<typeof setTimeout> | undefined;
  let tapSide = 0; // -1 left, 1 right: the side of a tap waiting for a second
  let seekingSide = 0; // the side seeking by taps, until a pause in them
  let seekingTimer: ReturnType<typeof setTimeout> | undefined;
  function pictureClick(event: MouseEvent) {
    if (menu) {
      menu = '';
      return;
    }
    if (lastPointer === 'mouse') {
      togglePlay();
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const side = x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0;
    if (side && (side === tapSide || side === seekingSide)) {
      clearTimeout(tapTimer);
      tapSide = 0;
      seekingSide = side;
      clearTimeout(seekingTimer);
      seekingTimer = setTimeout(() => (seekingSide = 0), DOUBLE_TAP * 2);
      jump(side * 10);
      return;
    }
    clearTimeout(tapTimer);
    if (!side) {
      tap();
      return;
    }
    tapSide = side;
    tapTimer = setTimeout(() => {
      tapSide = 0;
      tap();
    }, DOUBLE_TAP);
  }
  function tap() {
    if (!shown) wake();
    else togglePlay();
  }
  // A double-click is full screen; a double tap is for seeking.
  function pictureDoubleClick() {
    if (lastPointer === 'mouse') toggleFullscreen();
  }

  // The wheel over the player: one step a notch; a touchpad's small moves
  // add up to a step.
  let wheelRest = 0;
  function wheel(event: WheelEvent) {
    if (menu && (event.target as HTMLElement).closest('.tracks, .episodes')) return; // the menu scrolls
    event.preventDefault();
    // In lines (16 px each) or in pages (a scroll a screen at a time): a notch.
    const dy = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 100 : event.deltaY;
    if (Math.abs(dy) >= 50) {
      wheelRest = 0;
      nudgeVolume(dy < 0 ? 0.05 : -0.05);
    } else {
      wheelRest += dy;
      if (Math.abs(wheelRest) >= 50) {
        nudgeVolume(wheelRest < 0 ? 0.05 : -0.05);
        wheelRest = 0;
      }
    }
    wake();
  }

  // ---- The controls showing, or not ------------------------------------------

  let shown = $state(true);
  let overControls = false;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  function wake() {
    shown = true;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!paused && !menu && !scrubbing && !overControls) shown = false;
    }, 3000);
  }
  $effect(() => {
    if (paused || menu) shown = true;
    else wake();
  });
  // Overfin's desktop app: its title bar comes and goes with the controls.
  $effect(() => nativeControls(shown));

  // Subtitles are drawn here, not by the browser: above the controls
  // while they show, at the bottom when they hide, in Overfin's style. The
  // browser still reads the track the SDK turns on (kept hidden), and says
  // when its lines change.
  let captions = $state<HTMLDivElement>();
  let captionsTop = $state<HTMLDivElement>();
  let captionsMiddle = $state<HTMLDivElement>();
  let cueTrack: TextTrack | null = null;
  let drawn = '';
  // Where a cue sits, from its settings (a subtitle's {\an8}, say): at
  // the top, in the middle or at the bottom; on the left, the right or in
  // the centre.
  function rowOf(cue: VTTCue): 'top' | 'middle' | 'bottom' {
    if (cue.line === 'auto') return 'bottom';
    if (cue.snapToLines) return cue.line >= 0 ? 'top' : 'bottom';
    return cue.line < 33 ? 'top' : cue.line < 67 ? 'middle' : 'bottom';
  }
  function sideOf(cue: VTTCue): string {
    return cue.align === 'left' || cue.align === 'start' ? 'left' : cue.align === 'right' || cue.align === 'end' ? 'right' : '';
  }
  function drawCues() {
    if (!captions || !captionsTop || !captionsMiddle) return;
    // The lines at this time, from the cues: the browser's active cues
    // lag while paused at the start.
    const now = video?.currentTime ?? 0;
    const lines = (Array.from(cueTrack?.cues ?? []) as VTTCue[]).filter((c) => c.startTime <= now && now < c.endTime);
    const shownNow = lines.map((c) => `${rowOf(c)}|${sideOf(c)}|${c.text}`).join('\n');
    if (shownNow === drawn) return;
    drawn = shownNow;
    const rows = { top: captionsTop, middle: captionsMiddle, bottom: captions };
    for (const [row, box] of Object.entries(rows)) {
      box.replaceChildren(...lines.filter((cue) => rowOf(cue) === row).map((cue) => {
        const line = document.createElement('span');
        const side = sideOf(cue);
        if (side) line.className = side;
        line.append(cue.getCueAsHTML()); // the server sanitized it (WebVTT, rule 17)
        return line;
      }));
    }
  }
  function followCues() {
    if (!video) return;
    // A track's lines arrive when its file has loaded.
    for (const el of Array.from(video.querySelectorAll('track'))) {
      if (!el.dataset.followed) {
        el.dataset.followed = '1';
        el.addEventListener('load', () => {
          drawn = '\u0000';
          drawCues();
        });
      }
    }
    const track = Array.from(video.textTracks).find((tr) => tr.mode !== 'disabled') ?? null;
    if (track && track.mode === 'showing') track.mode = 'hidden';
    if (track === cueTrack) return;
    cueTrack?.removeEventListener('cuechange', drawCues);
    cueTrack = track;
    cueTrack?.addEventListener('cuechange', drawCues);
    drawn = '\u0000'; // drawn again, whatever was there
    drawCues();
  }

  // ---- The video's events ------------------------------------------------------

  function timeUpdate() {
    if (!video || !player) return;
    // The player's place: while a stream is replaced, the emptied video
    // says 0, the player the place it was at.
    if (!scrubbing) positionMs = player.positionMs;
    const b = video.buffered;
    for (let i = 0; i < b.length; i++) {
      if (b.start(i) <= video.currentTime + 1 && b.end(i) >= video.currentTime) bufferedMs = b.end(i) * 1000;
    }
    followCues();
    drawCues();
    const sg = player.segmentAt();
    segment = sg && skippable.includes(sg.kind) && player.positionMs < sg.endMs - 1000 ? sg : null;
  }
  const skippable = ['intro', 'recap', 'outro', 'preview', 'commercial'];

  // ---- The next episode ------------------------------------------------------

  // Offered when the credits start, or 30 s before the end: it plays
  // after a 10 s countdown (counted while playing), at once with "Play
  // now" or N, or not after "Cancel". The end of the episode plays it too.
  const next = $derived(playback?.next?.playable ? playback.next : null);
  let dismissed = $state(false);
  let countdown = $state(0);
  const upNextAt = $derived.by(() => {
    if (!next || durationMs < 120_000) return Infinity;
    const credits = playback?.segments?.find((sg) => sg.kind === 'outro');
    return Math.min(credits ? credits.startMs : Infinity, durationMs - 30_000);
  });
  const upNext = $derived(!!next && !dismissed && positionMs >= upNextAt);
  $effect(() => {
    if (!upNext) {
      countdown = 0;
      return;
    }
    if (untrack(() => countdown) === 0) countdown = 10;
    if (paused) return;
    const tick = setInterval(() => {
      countdown = untrack(() => countdown) - 1;
      if (countdown <= 0) {
        clearInterval(tick);
        goNext();
      }
    }, 1000);
    return () => clearInterval(tick);
  });
  function goNext() {
    const n = next;
    if (!n) return;
    // Left for the next one from its end (the credits on, or the last 30
    // seconds): watched, as if it had played to the last second.
    handover = true;
    close(positionMs >= upNextAt);
    playInstead(n.id, n.userState?.played ? 0 : (n.userState?.positionMs ?? 0));
  }

  // ---- What plays, told to the device (Media Session) ----------------------------

  // The device's own controls (a phone's lock screen and notifications,
  // headphones, a keyboard's media keys, the Android app's) show what
  // plays and act through the player, as its buttons do.
  const session = typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null;
  $effect(() => {
    const it = shownTitle;
    if (!session || !it) return;
    const episode = it.kind === 'episode';
    const picture = episode ? it.images?.primary ?? it.images?.thumb : it.images?.primary;
    session.metadata = new MediaMetadata({
      title: it.name,
      artist: episode ? it.series?.name ?? '' : '',
      album: episode ? t('item.seasonEpisodeShort', { season: it.seasonNumber ?? '?', episode: it.episodeNumber ?? '?' }) : '',
      artwork: picture ? [{ src: sized(picture, episode ? 'still' : 'poster', 512) }] : [],
    });
  });
  $effect(() => {
    if (session) session.playbackState = paused ? 'paused' : 'playing';
  });
  $effect(() => {
    if (!session || !durationMs) return;
    try {
      session.setPositionState({ duration: durationMs / 1000, position: Math.min(positionMs, durationMs) / 1000, playbackRate: 1 });
    } catch {
      // A position the browser refuses: left as it was.
    }
  });
  $effect(() => {
    if (!session) return;
    const actions: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      // As the keys do: a stream being switched counts as playing on.
      ['play', () => setPlaying(true)],
      ['pause', () => setPlaying(false)],
      ['seekbackward', (d) => jump(-(d.seekOffset || 10))],
      ['seekforward', (d) => jump(d.seekOffset || 10)],
      ['seekto', (d) => { if (d.seekTime !== undefined) seekTo(d.seekTime * 1000); }],
      ['nexttrack', next ? () => goNext() : null],
    ];
    for (const [action, fn] of actions) {
      try {
        session.setActionHandler(action, fn);
      } catch {
        // An action this browser doesn't know.
      }
    }
  });
  onDestroy(() => {
    if (!session) return;
    for (const action of ['play', 'pause', 'seekbackward', 'seekforward', 'seekto', 'nexttrack'] as MediaSessionAction[]) {
      try {
        session.setActionHandler(action, null);
      } catch {
        // As above.
      }
    }
    // The next episode's player sets its own as it opens.
    if (!handover) {
      session.metadata = null;
      session.playbackState = 'none';
    }
  });

  // ---- Quality and how it plays ------------------------------------------------

  // Limits offered: those below the file's own bitrate (above, nothing
  // would change).
  const qualities = [40_000, 20_000, 10_000, 6_000, 4_000, 2_000, 1_000];
  // A copy's overall rate: its size over its length.
  const copyKbps = $derived(playback?.copy?.durationMs ? (playback.copy.size * 8) / playback.copy.durationMs : 0);
  const fileKbps = $derived(copyKbps);
  const offered = $derived(qualities.filter((k) => !fileKbps || k < fileKbps));
  let maxBitrate = $state(0);
  let showInfo = $state(false);
  function chooseQuality(kbps: number) {
    menu = '';
    if (kbps === maxBitrate) return;
    maxBitrate = kbps;
    switched(() => player?.setMaxBitrate(kbps));
  }
  const mbps = (kbps: number) => `${(kbps / 1000).toLocaleString(i18n.formats, { maximumFractionDigits: 1 })} Mb/s`;
  // A copy's facts, for the information panel: its picture, the audio
  // playing, its file; how it plays, and why.
  const copyVideoLine = $derived.by(() => {
    const v = playback?.copy?.video;
    if (!v) return '';
    const [num, den] = (v.fps ?? '').split('/').map(Number);
    const fps = num > 0 ? `${(num / (den > 0 ? den : 1)).toLocaleString(i18n.formats, { maximumFractionDigits: 3 })} i/s` : '';
    return [codecName(v.codec), `${v.width}×${v.height}`, v.bitDepth ? `${v.bitDepth} bits` : '', copyRange(v) || 'SDR', fps].filter(Boolean).join(' · ');
  });
  const copyAudioLine = $derived.by(() => {
    const a = playback?.copy?.audioTracks.find((tr) => tr.id === audio);
    if (!a) return '';
    // Its label (language, channels…), then its codec.
    const label = playback?.audioTracks?.find((tr) => tr.id === audio)?.label ?? copyChannels(a.channels, i18n.locale);
    return [label, codecName(a.codec)].filter(Boolean).join(' · ');
  });
  const copyFileLine = $derived.by(() => {
    const c = playback?.copy;
    if (!c) return '';
    const kind = c.mediaType.split('/')[1]?.replace(/^x-/, '') ?? '';
    return [kind.toUpperCase(), copyKbps ? mbps(Math.round(copyKbps)) : ''].filter(Boolean).join(' · ');
  });
  const deliveryLine = $derived.by(() => {
    const d = playback?.delivery;
    if (!d) return '';
    if (d.stored) return t(d.kind === 'file' ? 'player.delivery.storedFile' : 'player.delivery.storedConverted');
    const what = d.converts.video && d.converts.audio ? 'player.converts.both' : d.converts.video ? 'player.converts.video'
      : d.converts.audio ? 'player.converts.audio' : '';
    return [t(`player.delivery.${d.kind}` as Key), what ? t(what as Key) : ''].filter(Boolean).join(' · ');
  });
  // Why it plays so, and what failed before when it stepped down.
  const whyLine = $derived.by(() => {
    const d = playback?.delivery;
    if (!d) return '';
    if (d.stored) return t('player.why.stored');
    const why = t(`player.why.${d.reason}` as Key);
    return d.fallback ? `${why} (${t(`player.failed.${d.fallback}` as Key)})` : why;
  });
  function chooseVersion(versionId: string) {
    menu = '';
    if (versionId === playback?.versionId) return;
    switched(() => player?.setVersion(versionId));
  }
  // ---- The episodes, without leaving -------------------------------------------

  let seasons = $state<TitleSummary[]>([]);
  let seasonId = $state('');
  let episodes = $state<TitleSummary[] | null>(null);
  async function openEpisodes() {
    if (menu === 'episodes') {
      menu = '';
      return;
    }
    menu = 'episodes';
    const ep = playback?.title;
    if (!ep?.series) return;
    if (!seasons.length) seasons = (await overfin.title(ep.series.id).catch(() => null))?.seasons ?? [];
    await showSeason(seasonId || ep.season?.id || '');
  }
  async function showSeason(id: string) {
    if (!id) return;
    seasonId = id;
    episodes = null;
    const found = (await overfin.title(id).catch(() => null))?.episodes ?? [];
    if (seasonId === id) episodes = found; // not if another season was chosen since
  }
  function playEpisode(e: TitleSummary) {
    menu = '';
    if (e.id === playback?.title?.id || !e.playable) return;
    handover = true;
    close();
    playInstead(e.id, e.userState?.played ? 0 : (e.userState?.positionMs ?? 0));
  }
  function skip() {
    if (segment) seekTo(segment.endMs);
  }

  onMount(async () => {
    // Its start, taken at once: left before playing (or failing to load
    // the player), it isn't left for the next player shown without one
    // (Back, Forward), which would start there.
    const startMs = takeStart();
    fullId = id;
    if (!video) return;
    const titled = overfin.title(id).then((t) => {
      about = t;
      fullId = t.id;
      correct(playPath(t.id, (t.series ?? t).name, t.series ? t : undefined), (parts) => titleIdOf(parts, true) === id);
    }, () => {});
    loadVolume();
    video.volume = volume;
    video.muted = muted;
    document.addEventListener('fullscreenchange', onFullscreen);
    // A subtitle track turned on or off (by the SDK, or as the stream
    // starts), even while paused.
    video.textTracks.addEventListener('change', followCues);
    video.textTracks.addEventListener('addtrack', followCues);
    window.addEventListener('keydown', key, { capture: true });
    window.addEventListener('keyup', keyUp, { capture: true });
    try {
      // Playing takes the whole ID.
      if (id.startsWith('title_episode_tmdb_')) await titled;
      // Not in Overfin's app: its own player plays HLS (its first load
      // can take a while on a TV).
      const Hls = videoTag === 'video' ? await hls() : undefined;
      // In Overfin's app, a title the profile downloaded plays from the
      // device: no stream, its tracks those it holds (lib/downloads).
      const stored = native ? await storedCopy(fullId) : null;
      if (left) return; // left meanwhile: nothing started
      // A downloaded copy that fails (gone from the device, or not one it
      // plays) is streamed instead, from where it was: once it's the
      // player's (it may fail before its start is over).
      let storedFailed = false;
      const streamInstead = () => {
        const p = player;
        if (left || !p || !stored) return;
        const at = p.positionMs;
        close();
        overfin.play(video!, fullId, { ...options, stored: undefined, startMs: at })
          .then((q) => {
            if (left) q.close();
            else player = q;
          })
          .catch((err) => (notice = { text: explain(err), takenOver: false }));
      };
      const options: PlayerOptions = {
        startMs,
        Hls,
        stored: stored ?? undefined,
        // The site's language, when the video has it (and the profile
        // prefers it).
        audioLanguage: i18n.locale,
        language: i18n.locale,
        pictureCanvas,
        // Every (re)start: the title and the track menus.
        onStart(pb) {
          notice = null;
          playback = pb;
          sheets = (pb.trickplay?.sheets ?? []).map((url) => {
            const img = new Image();
            img.src = url;
            return img;
          });
          audio = pb.audioTrack ?? '';
          // Once the player is there, it says (null: none chosen).
          subtitles = player ? (player.subtitleTrack ?? '') : (pb.subtitleTrack ?? '');
        },
        // A restart's load stops the video without a pause event: told so
        // here, the controls stay, the up-next countdown stops, and on a TV
        // the notice keeps the focus.
        onTakenOver(device) {
          paused = true;
          notice = { text: t('player.takenOver', { device: device || t('player.anotherDevice') }), takenOver: true };
        },
        onError(err) {
          if (stored && !storedFailed) {
            storedFailed = true;
            if (player) streamInstead();
            return;
          }
          paused = true;
          notice = { text: explain(err), takenOver: false };
          playOn = null; // a pick's stream that never came: nothing waits for it
        },
        onReconnecting(on) {
          reconnecting = on;
        },
        // At the end of an episode, the next one, unless cancelled; at the
        // end of a film or a last episode (or after Cancel), out of the
        // player: its stream is over.
        onEnded() {
          if (atEnd(!!next, dismissed) === 'next') goNext();
          else back();
        },
      };
      player = await overfin.play(video, fullId, options);
      // Left while it was starting: nobody watches it.
      if (left) close();
      else if (storedFailed) streamInstead();
    } catch (err) {
      notice = { text: explain(err), takenOver: false };
    }
  });
  function onFullscreen() {
    fullscreen = !!document.fullscreenElement;
    filled = screenFilled();
  }

  // Back where the person came from; opened from a link, to the title's
  // page.
  function back() {
    leavePlayer(fullId);
  }

  // Back to the page from the browser's cache (Back after leaving the
  // site): its playback was closed as the page went (pagehide), so it
  // loads again, and plays from where it stopped.
  function pageShow(event: PageTransitionEvent) {
    if (event.persisted) location.reload();
  }

  // Leaving the screen, or the page, ends the playback.
  let left = false;
  // handover: another episode takes the player's place; full screen stays.
  let handover = false;
  function close(ended = false) {
    homeChanged(); // where it stopped shows in Continue Watching
    const p = player;
    player = null;
    // Again once the stop is recorded: a read meanwhile had where it was.
    p?.close({ ended }).then(homeChanged, homeChanged);
  }
  onDestroy(() => {
    left = true;
    close();
    clearTimeout(hideTimer);
    clearTimeout(osdTimer);
    clearTimeout(tapTimer);
    clearTimeout(seekingTimer);
    window.removeEventListener('keydown', key, { capture: true });
    window.removeEventListener('keyup', keyUp, { capture: true });
    document.removeEventListener('fullscreenchange', onFullscreen);
    if (document.fullscreenElement && !handover) document.exitFullscreen().catch(() => {});
  });

  function chooseAudio(trackId: string) {
    audio = trackId;
    switched(() => player?.setAudioTrack(trackId));
    menu = '';
  }
  // The audio and subtitles chosen are the title's from now on (the SDK
  // tells Overfin): its next playbacks start with them.
  function chooseSubtitles(trackId: string) {
    subtitles = trackId;
    player?.setSubtitleTrack(trackId || null);
    menu = '';
    queueMicrotask(followCues);
  }
</script>

<svelte:window onpagehide={() => close()} onpageshow={pageShow} onresize={() => (filled = screenFilled())} />

<!-- svelte-ignore a11y_no_static_element_interactions: pointer moves only wake the controls -->
<div class="player" class:idle={!shown} class:native onpointermove={wake} onpointerdowncapture={(e) => (lastPointer = e.pointerType)} onwheel={wheel}>
  <!-- What plays, for screen readers and the tab's title (lib/tabtitle). -->
  {#if title || shownTitle}<h1 class="sr-only">{title || shownTitle?.series?.name || shownTitle?.name}</h1>{/if}
  <!-- svelte-ignore a11y_media_has_caption: subtitles come from the server's tracks -->
  <svelte:element this={videoTag} class="video" bind:this={video} {...mediaAttributes}
    onclick={pictureClick} ondblclick={pictureDoubleClick}
    ontimeupdate={timeUpdate} onplay={() => { paused = false; blocked = false; }} onpause={() => (paused = true)}
    onwaiting={() => (waiting = true)} onplaying={() => { waiting = false; started = true; }} oncanplay={() => { waiting = false; tryStart(); }}
    onvolumechange={() => { if (video) { volume = video.volume; muted = video.muted; } }}></svelte:element>
  <canvas class="pictures" bind:this={pictureCanvas}></canvas>

  {#if !started && !notice}
    <div class="loading">
      {#if backdrop}<img class="backdrop" src={overfin.imageUrl(backdrop, 'large')} srcset={srcset(backdrop, 'backdrop')} sizes={sizes.page} alt="" />{/if}
      <div class="loading-title">
        {#if shownTitle?.images?.logo}
          <img class="logo" src={overfin.imageUrl(shownTitle.images.logo, 'medium')} srcset={srcset(shownTitle.images.logo, 'logo')} sizes={sizes.logo} alt={shownTitle.series?.name ?? shownTitle.name} />
        {:else if shownTitle}
          <div class="name">{shownTitle.series?.name ?? shownTitle.name}</div>
        {/if}
        {#if facts}<div class="facts">{facts}</div>{/if}
        {#if blocked}
          <button class="start" onclick={togglePlay} aria-label={t('player.play')} title={t('player.play')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
          </button>
        {:else}
          <div class="spinner inline" aria-label={t('app.loading')}></div>
        {/if}
      </div>
    </div>
  {/if}
  {#if pauseScreen && shownTitle}
    <div class="paused-screen">
      <div class="paused-about">
        <div class="watching">{t('player.watching')}</div>
        {#if shownTitle.images?.logo}
          <img class="logo" src={overfin.imageUrl(shownTitle.images.logo, 'medium')} srcset={srcset(shownTitle.images.logo, 'logo')} sizes={sizes.logo} alt={shownTitle.series?.name ?? shownTitle.name} />
        {:else}
          <p class="heading">{shownTitle.series?.name ?? shownTitle.name}</p>
        {/if}
        {#if facts}<div class="facts">{facts}</div>{/if}
        {#if about?.overview}<p class="overview">{about.overview}</p>{/if}
      </div>
    </div>
  {/if}
  {#if (waiting || reconnecting) && started && !notice}
    <div class="spinner" aria-label={t('app.loading')}></div>
  {/if}
  {#if reconnecting && !notice}
    <p class="reconnecting" role="status">{t('player.reconnecting')}</p>
  {/if}
  <div class="captions at-top" bind:this={captionsTop} aria-live="off"></div>
  <div class="captions middle" bind:this={captionsMiddle} aria-live="off"></div>
  <div class="captions" class:raised={shown} bind:this={captions} aria-live="off"></div>
  {#if osd}
    <div class="osd" aria-live="polite">{osd}</div>
  {/if}

  <div class="top controls" role="toolbar" tabindex="-1"
    onpointerenter={() => (overControls = true)} onpointerleave={() => (overControls = false)}>
    <!-- Not on a TV: its remote's Back does it. -->
    {#if !onTV}
      <button class="icon" onclick={back} aria-label={t('player.back')} title={t('player.back')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z" /></svg>
      </button>
    {/if}
    <div class="title">
      {title}
    </div>
  </div>

  {#if segment && !(upNext && segment.kind === 'outro')}
    <button class="skip" onclick={skip}>{t(`player.skip.${segment.kind}` as Key)}</button>
  {/if}

  {#if upNext && next}
    <div class="upnext" role="dialog" aria-label={t('player.next')}>
      <div class="still">
        {#if next.images?.primary}<img src={overfin.imageUrl(next.images.primary, 'small')} srcset={srcset(next.images.primary, 'still')} sizes={sizes.smallStill} alt="" />{/if}
      </div>
      <div class="about">
        <div class="label">{t('player.next')} · {t('player.nextIn', { n: countdown })}</div>
        <div class="name">{t('item.seasonEpisodeShort', { season: next.seasonNumber ?? '?', episode: next.episodeNumber ?? '?' })} · {next.name}</div>
        <div class="choices">
          <button class="primary" onclick={goNext}>{t('player.playNow')}</button>
          <button onclick={() => (dismissed = true)}>{t('common.cancel')}</button>
        </div>
      </div>
    </div>
  {/if}

  {#if showInfo && playback}
    <div class="info-panel">
      <button class="close" type="button" aria-label={t('common.close')} onclick={() => (showInfo = false)}>✕</button>
      <dl>
        {#if playback.copy && playback.delivery}
          <!-- A copy: its facts, how it plays and why, the device's quirks. -->
          <dt>{t('player.infoVersion')}</dt>
          <dd>{playback.versions?.find((v) => v.id === playback?.versionId)?.name ?? ''}</dd>
          {#if copyVideoLine}<dt>{t('player.infoVideo')}</dt><dd>{copyVideoLine}</dd>{/if}
          {#if copyAudioLine}<dt>{t('player.audio')}</dt><dd>{copyAudioLine}</dd>{/if}
          {#if copyFileLine}<dt>{t('player.infoFile')}</dt><dd>{copyFileLine}</dd>{/if}
          <dt>{t('player.infoMethod')}</dt>
          <dd>{deliveryLine}</dd>
          <dt>{t('player.infoWhy')}</dt>
          <dd>{whyLine}</dd>
          {#if playback.delivery.quirks.length}<dt>{t('player.infoQuirks')}</dt><dd>{playback.delivery.quirks.join(', ')}</dd>{/if}
        {/if}
        {#if !playback.delivery?.stored}
          <dt>{t('player.quality')}</dt>
          <dd>{maxBitrate ? mbps(maxBitrate) : t('player.qualityAuto')}</dd>
        {/if}
      </dl>
    </div>
  {/if}

  {#if menu === 'episodes'}
    <aside class="episodes" aria-label={t('player.episodes')}>
      {#if seasons.length > 1}
        <div class="season-tabs">
          {#each seasons as s (s.id)}
            <button class="tab" class:active={s.id === seasonId} onclick={() => showSeason(s.id)}>{s.name}</button>
          {/each}
        </div>
      {/if}
      {#if episodes === null}
        <p class="muted">{t('app.loading')}</p>
      {:else}
        {#each episodes as e (e.id)}
          <button class="episode" class:current={e.id === playback?.title?.id} disabled={!e.playable && e.id !== playback?.title?.id}
            onclick={() => playEpisode(e)}>
            <span class="still">{#if e.images?.primary}<img src={overfin.imageUrl(e.images.primary, 'small')} srcset={srcset(e.images.primary, 'still')} sizes={sizes.smallStill} alt="" loading="lazy" />{/if}</span>
            <span class="text">
              <span class="name">{e.episodeNumber}. {e.name}</span>
              {#if e.durationMs}<span class="hint">{duration(e.durationMs)}{#if e.userState?.played} · ✓{/if}</span>{/if}
            </span>
          </button>
        {/each}
      {/if}
    </aside>
  {/if}

  <div class="bottom controls" role="toolbar" tabindex="-1" bind:this={controls}
    onpointerenter={() => (overControls = true)} onpointerleave={() => (overControls = false)}>
    <SeekBar {positionMs} {durationMs} {bufferedMs} trickplay={playback?.trickplay} seek={seekTo} bind:scrubbing />
    <div class="buttons">
      <button class="icon" onclick={togglePlay} aria-label={paused ? t('player.play') : t('player.pause')} title={paused ? t('player.play') : t('player.pause')}>
        {#if paused}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
        {:else}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
        {/if}
      </button>
      {#if next}
        <button class="icon" onclick={goNext} aria-label={t('player.next')} title={t('player.next') + ' (N)'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18l8.5-6L6 6zm10-12v12h2V6z" /></svg>
        </button>
      {/if}
      <div class="volume">
        <button class="icon" onclick={toggleMute} aria-label={muted ? t('player.unmute') : t('player.mute')} title={muted ? t('player.unmute') : t('player.mute')}>
          {#if muted || volume === 0}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9zm13.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z" /></svg>
          {:else}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z" /></svg>
          {/if}
        </button>
        <!-- The arrows pass it by: a remote has its own volume. -->
        <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} aria-label={t('player.volume')} data-arrows="skip"
          oninput={(e) => setVolume(Number((e.currentTarget as HTMLInputElement).value))} />
      </div>
      <span class="clock">{clock(positionMs)} / {clock(durationMs)}</span>
      <span class="grow"></span>
      {#if playback?.title?.kind === 'episode' && playback.title.series}
        <button class="icon" class:on={menu === 'episodes'} onclick={openEpisodes} aria-expanded={menu === 'episodes'}
          aria-label={t('player.episodes')} title={t('player.episodes')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h4v4H3zm6 1h12v2H9zM3 10h4v4H3zm6 1h12v2H9zm-6 4h4v4H3zm6 1h12v2H9z" /></svg>
        </button>
      {/if}
      {#if playback?.versions && playback.versions.length > 1}
        <div class="menuwrap">
          <button class="icon" class:on={menu === 'versions'} onclick={() => (menu = menu === 'versions' ? '' : 'versions')}
            aria-expanded={menu === 'versions'} aria-label={t('player.versions')} title={t('player.versions')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6H2v14a2 2 0 0 0 2 2h14v-2H4zm16-4H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 14H8V4h12zM12 5.5v9l6-4.5z" /></svg>
          </button>
          {#if menu === 'versions'}
            <div class="tracks" role="dialog" aria-label={t('player.versions')}>
              <h3>{t('player.versions')}</h3>
              {#each playback.versions as v (v.id)}
                <button class="choice" class:chosen={playback.versionId === v.id} onclick={() => chooseVersion(v.id)}>{v.name}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      {#if playback?.audioTracks?.length}
        <div class="menuwrap">
          <button class="icon" class:on={menu === 'audio'} onclick={() => (menu = menu === 'audio' ? '' : 'audio')}
            aria-expanded={menu === 'audio'} aria-label={t('player.audio')} title={t('player.audio')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12.9 15-2.5-2.5v-.1A17 17 0 0 0 14 6h3V4h-7V2H8v2H1v2h11.2c-.7 1.9-1.7 3.8-3.2 5.4-1-1.1-1.8-2.3-2.4-3.4h-2c.7 1.6 1.7 3.2 3 4.6l-5 5L4 19l5-5 3.1 3.1zm5.6-5h-2L12 22h2l1.1-3h4.8l1.1 3h2zm-2.6 7 1.6-4.3 1.6 4.3z" /></svg>
          </button>
          {#if menu === 'audio'}
            <div class="tracks" role="dialog" aria-label={t('player.audio')}>
              <h3>{t('player.audio')}</h3>
              {#each playback.audioTracks as track (track.id)}
                <button class="choice" class:chosen={audio === track.id} onclick={() => chooseAudio(track.id)}>{track.label}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      {#if playback?.subtitleTracks?.length}
        <div class="menuwrap">
          <button class="icon" class:on={menu === 'subtitles'} onclick={() => (menu = menu === 'subtitles' ? '' : 'subtitles')}
            aria-expanded={menu === 'subtitles'} aria-label={t('player.subtitles')} title={t('player.subtitles')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM4 12h4v2H4zm10 6H4v-2h10zm6 0h-4v-2h4zm0-4H10v-2h10z" /></svg>
          </button>
          {#if menu === 'subtitles'}
            <div class="tracks" role="dialog" aria-label={t('player.subtitles')}>
              <h3>{t('player.subtitles')}</h3>
              <button class="choice" class:chosen={!subtitles} onclick={() => chooseSubtitles('')}>{t('player.noSubtitles')}</button>
              {#each playback.subtitleTracks as track (track.id)}
                <button class="choice" class:chosen={subtitles === track.id} onclick={() => chooseSubtitles(track.id)}>{track.label}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      <div class="menuwrap">
        <button class="icon" class:on={menu === 'settings'} onclick={() => (menu = menu === 'settings' ? '' : 'settings')}
          aria-expanded={menu === 'settings'} aria-label={t('player.settings')} title={t('player.settings')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.5 7.5 0 0 0-1.7-1L15 3h-4l-.4 2.7a7.5 7.5 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.5 7.5 0 0 0 1.7 1L11 21h4l.4-2.7a7.5 7.5 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" /></svg>
        </button>
        {#if menu === 'settings'}
          <div class="tracks" role="dialog" aria-label={t('player.settings')}>
            <!-- A downloaded copy plays as it was kept: no quality to pick. -->
            {#if !playback?.delivery?.stored}
              <h3>{t('player.quality')}</h3>
              <button class="choice" class:chosen={!maxBitrate} onclick={() => chooseQuality(0)}>{t('player.qualityAuto')}</button>
              {#each offered as kbps (kbps)}
                <button class="choice" class:chosen={maxBitrate === kbps} onclick={() => chooseQuality(kbps)}>{mbps(kbps)}</button>
              {/each}
            {/if}
            <h3>{t('player.info')}</h3>
            <button class="choice" class:chosen={showInfo} onclick={() => { showInfo = !showInfo; menu = ''; }}>{t('player.showInfo')}</button>
          </div>
        {/if}
      </div>
      {#if canPip}
        <button class="icon" onclick={togglePip} aria-label={t('player.pip')} title={t('player.pip')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 11h-8v6h8zm4 8V5a2 2 0 0 0-2-2H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2zm-2 0H3V5h18z" /></svg>
        </button>
      {/if}
      {#if fullscreenButton}
        <button class="icon" onclick={toggleFullscreen} aria-label={fullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
          title={fullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}>
          {#if fullscreen}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16h3v3h2v-5H5zm3-8H5v2h5V5H8zm6 11h2v-3h3v-2h-5zm2-11V5h-2v5h5V8z" /></svg>
          {:else}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14H5v5h5v-2H7zm-2-4h2V7h3V5H5zm12 7h-3v2h5v-5h-2zM14 5v2h3v3h2V5z" /></svg>
          {/if}
        </button>
      {/if}
    </div>
  </div>

  {#if notice}
    <div class="notice" role="alertdialog" aria-modal="true" aria-describedby="player-notice" bind:this={noticeBox}>
      <div>
        <p id="player-notice">{notice.text}</p>
        <div class="actions">
          {#if notice.takenOver}
            <button class="primary" onclick={() => player?.continueHere()}>{t('player.continueHere')}</button>
          {/if}
          <button onclick={back}>{t('common.back')}</button>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  /* Old TVs' browsers (Chromium 79) know neither inset nor gap in flex
     rows: positions and margins spelled out. */
  .player { position: fixed; top: 0; right: 0; bottom: 0; left: 0; background: #000; z-index: 10; overflow: hidden; color: #fff; }
  .player.idle { cursor: none; }
  /* Layers, spelled out: a video can be composited above what follows it. */
  /* manipulation: a double tap seeks, never zooms. */
  .video { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: #000; z-index: 0; touch-action: manipulation; }
  /* The app's own player draws the picture under the page: the page lets
     it through. */
  .player.native, .native .video { background: transparent; }
  :global(html.native-video), :global(html.native-video body) { background: transparent !important; }
  .pictures { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 1; pointer-events: none; }
  .controls { position: absolute; z-index: 2; left: 0; right: 0; padding: .6rem clamp(.75rem, 2vw, 1.5rem); transition: opacity .25s; }
  .idle .controls { opacity: 0; pointer-events: none; }
  /* Below Overfin's desktop app's title bar, when it shows one. */
  .top { top: 0; display: flex; align-items: center; background: linear-gradient(rgba(0, 0, 0, .7), transparent); padding-top: calc(.6rem + var(--overfin-titlebar-height, 0px)); padding-bottom: 2.5rem; }
  .top .title { margin-left: .5rem; font-size: 1.05rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 1px 3px #000; }
  .bottom { bottom: 0; background: linear-gradient(transparent, rgba(0, 0, 0, .75)); padding-top: 3rem; }
  .buttons { display: flex; align-items: center; }
  .buttons > * + * { margin-left: .35rem; }
  .grow { flex: 1; }
  .icon {
    width: 2.75rem; height: 2.75rem; min-height: 0; padding: .55rem; background: none; border: none; border-radius: 50%;
    color: #fff; display: inline-flex; align-items: center; justify-content: center;
  }
  .icon:hover, .icon.on { background: rgba(255, 255, 255, .15); }
  .icon svg { width: 100%; height: 100%; fill: currentColor; }
  .volume { display: flex; align-items: center; }
  .volume input { width: 6rem; min-height: 0; padding: 0; margin-left: .2rem; accent-color: var(--accent); background: none; border: none; }
  .clock { font-variant-numeric: tabular-nums; font-size: .9rem; margin-left: .6rem; white-space: nowrap; }
  /* Shown with the controls hidden too, and above the bottom bar, whose
     shade would cover its lower half. */
  .skip {
    position: absolute; z-index: 3; right: clamp(.75rem, 2vw, 1.5rem); bottom: 7rem; transition: opacity .25s;
    background: rgba(20, 22, 28, .85); border: 1px solid rgba(255, 255, 255, .4); color: #fff; font-weight: 600;
  }
  .menuwrap { position: relative; }
  .tracks {
    position: absolute; z-index: 3; right: 0; bottom: 3.2rem; min-width: 15rem; max-height: 60vh; overflow-y: auto;
    background: rgba(20, 22, 28, .95); border: 1px solid rgba(255, 255, 255, .15); border-radius: var(--radius); padding: .4rem;
  }
  .tracks h3 { margin: .4rem .6rem .2rem; font-size: .8rem; font-weight: 600; color: rgba(255, 255, 255, .6); text-transform: uppercase; letter-spacing: .04em; }
  .choice {
    display: block; width: 100%; text-align: left; background: none; border: none; color: #fff; min-height: 2.4rem;
    padding: .4rem .6rem .4rem 1.8rem; border-radius: var(--radius-s); position: relative;
  }
  .choice:hover { background: rgba(255, 255, 255, .1); }
  .choice.chosen::before { content: '✓'; position: absolute; left: .6rem; color: var(--accent); }
  .captions {
    position: absolute; z-index: 1; left: 5%; right: 5%; bottom: 4%; text-align: center; pointer-events: none;
    transition: bottom .25s; font-size: clamp(1rem, 2.6vw, 2.1rem); line-height: 1.35; color: #fff;
  }
  .captions.raised { bottom: 9.5rem; }
  /* Cues placed elsewhere (a subtitle's {\an8}): at the top, below the
     controls when they show; in the middle. */
  .captions.at-top { top: 4%; bottom: auto; }
  .captions.middle { top: 50%; bottom: auto; transform: translateY(-50%); }
  .captions :global(span.left) { margin-left: 0; }
  .captions :global(span.right) { margin-right: 0; }
  /* The Android app's picture-in-picture window (html.pip, set by the
     app): the video and its subtitles alone, sized to the small window. */
  :global(html.pip) .player > :not(.video, .pictures, .captions) { display: none !important; }
  :global(html.pip) .captions { font-size: max(10px, 5vw); }
  :global(html.pip) .captions:not(.at-top, .middle) { bottom: 4%; }
  .captions :global(span) {
    display: table; margin: 0 auto .15em; padding: .05em .4em; background: rgba(0, 0, 0, .65); border-radius: 4px;
    white-space: pre-line; text-shadow: 0 1px 2px #000;
  }
  .upnext {
    position: absolute; z-index: 3; right: clamp(.75rem, 2vw, 1.5rem); bottom: 7.5rem; display: flex; align-items: stretch;
    width: min(30rem, 92vw); background: rgba(20, 22, 28, .95); border: 1px solid rgba(255, 255, 255, .15); border-radius: var(--radius); overflow: hidden;
  }
  .upnext .still { flex: none; width: 9rem; background: #000; }
  .upnext .still img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .upnext .about { padding: .6rem .8rem; min-width: 0; }
  .upnext .label { font-size: .8rem; color: rgba(255, 255, 255, .7); }
  .upnext .name { font-weight: 600; margin: .15rem 0 .5rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .upnext .choices { display: flex; flex-wrap: nowrap; }
  .upnext .choices button { min-height: 2.2rem; padding: .3rem .9rem; font-size: .9rem; white-space: nowrap; }
  .upnext .choices button + button { margin-left: .4rem; }
  aside.episodes {
    position: absolute; z-index: 3; top: 4rem; right: clamp(.75rem, 2vw, 1.5rem); bottom: 5.5rem; width: min(24rem, 90vw);
    overflow-y: auto; padding: .8rem; background: rgba(14, 16, 20, .97); border: 1px solid rgba(255, 255, 255, .12);
    border-radius: var(--radius);
  }
  .season-tabs { display: flex; flex-wrap: wrap; margin-bottom: .6rem; }
  .season-tabs .tab { min-height: 2rem; padding: .2rem .7rem; margin: 0 .35rem .35rem 0; border-radius: 999px; font-size: .85rem; }
  .season-tabs .tab.active { background: #fff; color: #000; border-color: #fff; }
  .episode {
    display: flex; align-items: center; justify-content: flex-start; width: 100%; text-align: left; background: none; border: none; color: #fff;
    padding: .4rem; margin-bottom: .2rem; border-radius: var(--radius-s); min-height: 0;
  }
  .episode:hover:not(:disabled), .episode.current { background: rgba(255, 255, 255, .1); }
  .episode:disabled { opacity: .45; cursor: default; }
  .episode .still { flex: none; width: 7rem; height: 3.95rem; border-radius: 4px; overflow: hidden; background: #000; margin-right: .6rem; }
  .episode .still img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .episode .text { display: flex; flex-direction: column; min-width: 0; }
  .episode .name { font-weight: 600; font-size: .92rem; }
  .episode .hint { font-size: .8rem; color: rgba(255, 255, 255, .6); }
  .loading, .paused-screen { pointer-events: none; }
  .loading .start {
    pointer-events: auto; display: block; margin: 1.4rem auto 0; width: 4.5rem; height: 4.5rem; padding: 1.1rem;
    border: none; border-radius: 50%; background: rgba(255, 255, 255, .92); color: #000; cursor: pointer;
  }
  .loading .start svg { width: 100%; height: 100%; fill: currentColor; display: block; }
  .loading .start:hover, .loading .start:focus-visible { background: #fff; transform: scale(1.06); }
  .loading { position: absolute; z-index: 1; top: 0; right: 0; bottom: 0; left: 0; background: #000; display: flex; align-items: center; justify-content: center; }
  .loading .backdrop { position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; opacity: .35; }
  .loading-title { position: relative; text-align: center; padding: 0 1.5rem; }
  .loading-title .logo, .paused-about .logo { max-width: min(26rem, 70vw); max-height: 9rem; object-fit: contain; display: block; }
  .loading-title .logo { margin: 0 auto; }
  .loading-title .name { font-size: clamp(1.6rem, 4vw, 2.6rem); font-weight: 700; }
  .loading-title .facts { margin-top: .6rem; color: rgba(255, 255, 255, .8); }
  .paused-screen {
    position: absolute; z-index: 1; top: 0; right: 0; bottom: 0; left: 0; display: flex; align-items: center;
    background: linear-gradient(90deg, rgba(0, 0, 0, .85), rgba(0, 0, 0, .55) 55%, rgba(0, 0, 0, .25)); animation: fade .4s;
  }
  .paused-about { max-width: min(36rem, 80vw); padding: 0 clamp(1.5rem, 6vw, 5rem); }
  .watching { color: rgba(255, 255, 255, .7); font-size: .95rem; margin-bottom: .6rem; }
  .paused-about .heading { margin: 0; font-weight: 700; line-height: 1.2; font-size: clamp(1.8rem, 4vw, 3rem); }
  .paused-about .facts { margin: .8rem 0 .4rem; font-weight: 600; }
  .paused-about .overview {
    margin: .4rem 0 0; color: rgba(255, 255, 255, .85); line-height: 1.5;
    display: -webkit-box; -webkit-line-clamp: 5; line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden;
  }
  @keyframes fade { from { opacity: 0; } }
  .info-panel {
    position: absolute; z-index: 3; top: 4rem; left: clamp(.75rem, 2vw, 1.5rem); max-width: min(30rem, 90vw);
    background: rgba(14, 16, 20, .9); border: 1px solid rgba(255, 255, 255, .15); border-radius: var(--radius);
    padding: .7rem 2.2rem .7rem .9rem; font-size: .88rem;
  }
  .info-panel dl { margin: 0; display: grid; grid-template-columns: auto 1fr; }
  .info-panel dt { color: rgba(255, 255, 255, .6); padding: .15rem 1rem .15rem 0; }
  .info-panel dd { margin: 0; padding: .15rem 0; }
  .info-panel .close { position: absolute; top: .3rem; right: .3rem; background: none; border: none; color: #fff; min-height: 0; padding: .3rem .5rem; }
  .osd {
    position: absolute; z-index: 1; top: 50%; left: 50%; transform: translate(-50%, -50%); pointer-events: none;
    background: rgba(0, 0, 0, .65); padding: .6rem 1.1rem; border-radius: var(--radius); font-size: 1.3rem; font-weight: 600;
  }
  .spinner {
    position: absolute; z-index: 1; top: 50%; left: 50%; width: 3rem; height: 3rem; margin: -1.5rem 0 0 -1.5rem; pointer-events: none;
    border: 3px solid rgba(255, 255, 255, .25); border-top-color: #fff; border-radius: 50%; animation: spin .9s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .spinner.inline { position: relative; top: auto; left: auto; margin: 1.4rem auto 0; display: block; }
  .notice { position: absolute; z-index: 4; top: 0; right: 0; bottom: 0; left: 0; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, .8); text-align: center; padding: 2rem; }
  .notice .actions button + button { margin-left: .6rem; }
  .reconnecting { position: absolute; z-index: 3; left: 0; right: 0; top: calc(50% + 3rem); margin: 0; text-align: center; color: #fff; text-shadow: 0 1px 3px rgba(0, 0, 0, .8); }
  @media (max-width: 40rem) {
    /* Phones: 2.5rem buttons that never shrink, close together, so a full
       row (a series' episode, all its buttons) still fits. */
    .controls { padding-left: .5rem; padding-right: .5rem; }
    .icon { flex: none; width: 2.5rem; height: 2.5rem; padding: .5rem; }
    .buttons > * + * { margin-left: 0; }
    .volume input { display: none; }
    .top .title { font-size: .95rem; }
  }
</style>
