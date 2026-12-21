# overfin-web

The web client of [Overfin](https://github.com/overfin/server), served by
Overfin by default: a single-page app in [Svelte](https://svelte.dev) and
TypeScript, on Overfin's
[JavaScript SDK](https://github.com/overfin/server/tree/main/sdk/js).

- **Account setup**: start fresh, or bring a previous account over (when the
  server offers it); the account's language is chosen there too.
- **Who's watching?**: profiles, PINs, adding a profile (a kids profile
  with an age, films and series alike).
- **Profiles and devices**: renaming, a kids profile's age, the categories,
  libraries and hidden tags per profile, "Content for children" in a
  profile's recommendations, setting, changing and removing PINs,
  deleting profiles, signed-in devices, the account's limits
  (profiles, streams at once, how they're shared); the site asks for a PIN
  or a fresh login when the server wants one.
- **Account**: how one signs in, the account's language, downloading your
  data, bringing a history over, deleting your account.
- **Home**: a slideshow of featured titles, continue watching (next episodes
  included), the profile's list, recommendations for the profile (all, and
  among the newest), what's trending (when the server offers discovery),
  the latest per home category and per library.
- **Categories**: those the operator made, each in the menu with its page,
  its genres behind one button; the libraries leave the menu when the
  operator says so.
- **My list**, **Favorites** and **History**: a page each, History (from
  the profile menu) every film and episode the profile played, the last
  played first, with its date.
- **Discover**, when the server offers it: trending, popular and upcoming
  films and series the libraries don't have (to wish for, when the server
  offers wishlists).
- **Libraries**: sorting (the profile's last choice kept in the browser),
  filters (genre, decade, watched), a repeatable shuffle, infinite scroll.
- **Title pages**: films, series, seasons, episodes, cast, ratings, similar
  titles, a film's or an episode's versions named from what they hold (with
  their audio and subtitles); my list, watched and favorite; wishes, for a film, a season or a
  series' seasons not here yet, and "Unavailable" on missing episodes.
- **Collections**: TMDB's series of films the profile has films of, each
  with its page: every film in release order, those not here yet included
  (to wish for, once out).
- **Search** (titles and people) and **people's pages**.
- **My wishlist**: the profile's films and seasons to get, in its order (a
  series moves as a whole, its seasons each removable), with what became
  of each, and what arrived since; Overfin takes turns between accounts.
- **Player**: the SDK chooses the version, its audio and how it plays (the
  file as it is, repackaged, the sound or the picture converted) from what
  the browser plays and the screen shows, and steps down by itself when a
  play fails or plays silent (for that play only); versions, audio and subtitle choice, quality, playback
  info (what the version holds, how it plays and why),
  previews while seeking, "Skip intro", the next episode, progress, resume,
  taking playback back from another device, and the same keys whatever has
  the focus (arrows seek and change the volume, Space plays and pauses);
  a remote's media keys (play, pause, stop, back and forward 10 s)
  (`src/lib/mediakeys.ts`).
- **Keyboards and remotes**: once something has the focus, the arrows go from
  item to item (`src/lib/spatial.ts`); on a TV, a card's own buttons (its
  wish, taking it out) come after it along its row.
- **TVs** (`src/lib/tv.ts`: their browsers, or `?tv=1` to try it): the player
  takes a remote's keys, and the site drops its blur, shadows and fades and
  reads nothing ahead. Older TV engines (Chromium 79 to 87: webOS 6 and 7)
  get what they lack (`src/lib/older.ts`) and a copy of each stylesheet
  without `:where()` (`src/lib/older-css.ts`, written beside it by the
  build). On webOS, the TV's own player plays HLS.
- **Downloads, in Overfin's app** (Android, when the account's template
  allows them): Download on a film or an episode (each episode's row too)
  opens a dialog (the version, the file as it is or a conversion with its
  size, a conversion's audio, the subtitles to keep, the profile's language
  checked, forced ones always kept) and hands it to the app; the button
  then says where the download is and opens the app's own downloads
  screen, as Downloads in the profile menu does. A downloaded title plays
  from the device, in the same player: its tracks, no previews, what's
  watched sent through the app (`src/lib/downloads.svelte.ts`); a copy
  that fails to play there is streamed instead. In a browser, none of it
  shows.
- **Overfin's desktop app**: the header makes room for the app's title bar
  (`--overfin-titlebar-height`, which the app sets; `index.html`'s
  `overfin-titlebar` marker asks for it), and the player tells the app when
  its controls show.
- **English and French**: the account's language, the browser's until it's
  known.

Every screen has a real address (`/title/…`, `/library/…?sort=name`), so a
reload, a bookmark or a shared link comes back to it, through the login if
need be. Overfin answers those paths with the app.

## How it's built

| | |
| --- | --- |
| `src/App.svelte` | Who's here first (setup, no access, "Who's watching?"), then the screen the address names |
| `src/pages/` | One component per screen |
| `src/components/` | What screens share: cards, rows, the header, dialogs |
| `src/lib/` | The SDK client, the router, translations, the session, the site's dialogs |
| `src/lib/sdk/` | A copy of Overfin's SDK (`overfin.js`, with its types) |
| `src/locales/` | The texts, one file per language |
| `dist/` | The built site, committed: what Overfin embeds |
| `web.go` | The Go package Overfin imports: `web.Files` (dist/) and `web.SDK` |

```sh
npm ci            # install (no install scripts run: see .npmrc)
npm run check     # types
npm test          # tests
npm run build     # dist/, to commit with the sources
```

In a real browser, against a running Overfin (an account that owns its
profiles, with Overfin's own sign-in; `OVERFIN_ADMIN=1` checks the control
panel too, for an admin; `CHROMIUM` is the browser to drive):

```sh
OVERFIN_URL=http://… OVERFIN_EMAIL=… OVERFIN_PASSWORD=… npm run e2e
```

They only look, or put back what they changed: the home page, the menu and
its addresses, a category on a phone, a title and its address, the profiles
page, collections and search, the arrows, a TV's ways, the genres' button,
favorites, a screen signed in with a code, the control panel's windows. A page error or
a browser dialog fails them.

CI rebuilds the site and fails if `dist/` isn't exactly what the sources
build. Dependencies are pinned to exact versions, and Dependabot proposes
updates.

### Rules the code follows

- **Text from the server is only ever text.** Svelte escapes everything it
  shows; `{@html}` is never used.
- **Everything comes from the site itself,** under a strict
  Content-Security-Policy: no inline scripts or styles, no `eval`, nothing
  from a third party. Styles set from code go through `style:` directives,
  never `style="…"` with values.
- **Every text is translated:** `t('key')`, with the key in every file of
  `src/locales/` (the type check fails otherwise, and a test checks each
  language fills in the same values).
- **Usable with a keyboard or a TV remote:** real buttons and links, visible
  focus, the site's own dialogs instead of the browser's.
- **Never name the software underneath** to the people using the site.
- **No codec or container names for the people watching,** with one
  exception: the player's information panel, which people open on purpose
  to see a copy's technical details, names them.
- **A title is the same, here or not:** the same page and buttons; only the
  main action differs (play, or wish). Marks that say what can be watched
  now ("Not here yet", "Incomplete", "Unavailable", and Search's "In the
  library" and "Not in the library") are part of that, not against it.
- **hls.js loads only when something plays,** so the site stays light on
  phones and TVs.
- **Only the home slideshow loads pictures ahead,** with one exception: a
  card hovered or focused reads its title's page and the pictures its top
  shows, and an episode's page its previous and next episodes'. None of it
  while a video plays, when the browser asks to save data, or on a TV
  (`src/lib/readahead.ts`).

## How it's served

overfin-web is its own app, on Overfin's public API like any other client.
[Overfin for Android](https://github.com/overfin/android) (phones and
Android TV) and [Overfin for webOS](https://github.com/overfin/webos) (LG
TVs) show it in an app, as each server serves it, and so will
[Overfin for desktop](https://github.com/overfin/desktop), being built.
Overfin's official build bundles it (`web.Files`, imported as
`github.com/overfin/web`), and Overfin serves it at the site's root,
to logged-in visitors only. The core never imports it; a build chooses its
site, or none. It needs the `library` and `playback` plugins.

To serve a changed copy instead, point `[site] serve` at your `dist/` in
Overfin's configuration: Overfin serves it the same way, read live.

`src/lib/sdk/overfin.js` is a copy of the SDK: Overfin's tests check that
the version it bundles (`web.SDK`) matches its own, so update both
together.

## Third-party code

[hls.js](https://github.com/video-dev/hls.js), under the Apache License 2.0,
plays HLS streams, but in Safari and on webOS TVs, which play them with
their own player, and in browsers it can't run in. It's bundled into the
site, so browsers never contact a third party; its license is published
with it (`public/licenses/hls.js.txt`).

## How it's made

overfin-web's maintainer defines its product vision, architecture, security model and engineering rules, and retains authority over design decisions. Claude (Anthropic's AI) writes most of the code within those rules. Claude's commits carry a `Co-Authored-By: Claude` trailer. The code is checked by its type check, automated tests and a build that must match the committed `dist/`. It hasn't had an independent security review yet.

## License

Copyright © 2026 The Overfin contributors. Licensed under the [GNU Affero General Public License, version 3](LICENSE) only (AGPL-3.0-only).

