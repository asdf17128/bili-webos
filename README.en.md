<div align="center">

<img src="docs/screenshots/icon.png" width="80" alt="BiliTV" />

# BiliTV for webOS

### Your Bilibili. A bigger screen.

Videos, live streams, danmaku and your favorite creators — comfortably on your LG TV.

[中文](README.md) · **English**

[**Get BiliTV**](https://github.com/asdf17128/bili-webos/releases/latest) · [**Homebrew Channel**](https://repo.webosbrew.org/apps/com.biliwebos.app/) · [Changelog](CHANGELOG.md)

![Release](https://img.shields.io/github/v/release/asdf17128/bili-webos?color=fb7299) ![Platform](https://img.shields.io/badge/LG%20webOS-5.0%2B-34363e) ![License](https://img.shields.io/badge/license-MIT-34363e)

<img src="docs/screenshots/v2/home.jpg" width="1200" alt="BiliTV home: continue watching above a compact four-column video grid" />

**More room for what you want to watch.**

</div>

BiliTV is a free, open-source Bilibili client made for LG webOS TVs. Pick up the remote, find something you love, and settle in. The app runs on your TV; you don't need to leave a computer running.

## Made for the sofa

| | What you can do |
|---|---|
| **Pick up where you left off** | Continue watching from the home screen, or find a video in your watch history. Finished videos reopen from the beginning. Save something for later with a long press. |
| **Browse without losing your place** | A slim sidebar opens when you need it. Return from the sidebar or player to the card you were browsing. |
| **Make the screen yours** | Choose **2, 3 or 4 videos per row**. Adjust the interface, subtitle and danmaku text sizes separately. |
| **Find your next favorite** | Recommendations, trending videos, followed creators, favorites and six category shortcuts. Search with trending topics, suggestions and recent searches. |
| **Enjoy the whole video** | Up to **4K / 8K, HDR and Dolby Vision**, playback speed controls, chapter markers and thumbnail previews while seeking. |
| **Stay part of the conversation** | Adjust danmaku size, area, opacity, line spacing, density and speed while watching. Read comments and replies alongside the video, or drop into a live stream with chat. Subtitles have separate settings. |

Also included: **bangumi and episode lists**, favorites and Watch Later playlists, **QR-code login**, Magic Remote pointer and wheel support, and **DLNA casting** from compatible phone apps.

Use BiliTV in **English, Español or 中文**. English and Spanish interfaces also offer automatic translation of video titles, subtitles, chapters and danmaku.

*Video quality and availability depend on the source, your Bilibili account, your TV and your region.*

## What’s new in 2.7.0

- **Split top player header & wall clock**: moves VOD title, creator/followers, multi-part badge, publish date, and quality/speed pills to a top-left bar with a live `HH:MM` clock and speed-adjusted end time on the top-right; aligns the live top header with the same clock while staying clear of the `LIVE` badge and chat rail, slimming down the bottom deck.
- **Unified shelf cards & collection metadata**: extracts a shared `VideoCardView` across browse grids and player shelves, restoring publish dates, view counts, and durations on collection, multi-part, and creator submission cards.
- **Search sorting, IME input & pagination**: adds instant Relevance / Most viewed / Newest sorting, refines Chinese IME commit behavior, adds a search button and load-more pagination, and fixes public search cover loading.
- **UI & playback overhead reductions**: shares `IntersectionObserver` and progress subscriptions across cards, caches focus element refs, and stops subtitle rAF polling while paused.

Some older TVs still experience delayed controls during video playback. Investigation continues in [#34](https://github.com/asdf17128/bili-webos/issues/34).

See the [full release notes](docs/releases/v2.7.0.md) and [changelog](CHANGELOG.md).

## A closer look

| Find something worth watching | Settle into your own layout |
|---|---|
| ![Search with trending topics and recent searches](docs/screenshots/v2/search.png) | ![Separate controls for grid columns and text sizes](docs/screenshots/v2/settings.png) |

<details>
<summary><strong>A sidebar that gives the screen back to your videos</strong></summary>

![Expanded navigation drawer in BiliTV 2.0](docs/screenshots/v2/navigation.jpg)

Press **Back** to open the sidebar without resetting the list. Press **Right** to return to the same card. Press **OK** on the current section when you want a fresh list.

</details>

*Screenshots show the actual 2.0.0 interface in Chinese, with public sample videos and a demo account.*

## Get watching

**Already have Homebrew Channel?** Open it on your TV, find **BiliTV**, and choose Install or Update. [View the listing →](https://repo.webosbrew.org/apps/com.biliwebos.app/)

**Prefer to install the package yourself?** Download the `.ipk` from the [latest release](https://github.com/asdf17128/bili-webos/releases/latest), then install it using [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop). See the [Developer Mode guide](https://www.webosbrew.org/devmode/) to connect your TV. No source build is needed.

Homebrew's catalog can take time to catch up with a new release. The latest package is always available from GitHub Releases.

Supports **webOS 5.0 and later**, with community-tested compatibility for **C9 / webOS 4.x**. Codec support depends on the TV. Scan the login QR code with the Bilibili mobile app to access your subscriptions, favorites and history.

## Remote controls

| Action | What happens |
|---|---|
| Direction keys, pointer or wheel | Select content and browse lists |
| Press OK on a card | Start playback |
| Hold OK on a card | Open actions such as following the creator or saving to Watch Later |
| Press Back in a list | Open the sidebar and keep your place; press Right to return to the same card |
| Press OK on the current sidebar section | Refresh the list |
| Press Left or Right during playback | Preview a seek position; OK confirms and Back cancels |
| Press Up or Down during playback | Show the controls; Back closes overlays and controls before leaving playback |
| With controls open | Focus starts on Play/Pause; Down expands two rows of recommendations, while Settings contains quality, subtitles and danmaku |

## Privacy

Login information is stored on your TV and used to access your Bilibili account. Update checks contact GitHub without an app-specific device identifier; public download counts provide a rough measure of usage. Translation sends the text to Google's translation service when used.

## Feedback and development

[Report an issue](https://github.com/asdf17128/bili-webos/issues) · [Changelog](CHANGELOG.md) · [Development guide](docs/DEVELOPMENT.md) · [Test cases](docs/TESTCASES.md)

See the [premium playback guide](docs/DOLBY_VISION.md) for quality and device limits, or the [home-network testing guide](docs/NETWORK-TESTING.md) for network troubleshooting. See the [changelog](CHANGELOG.md) and [2.7.0 validation report](docs/RELEASE-2.7.0.md) for release scope and verification limits. Some technical documents are in Chinese.

[Premium badges and automatic quality](docs/MEMBER-EXPERIENCE.md) (Chinese documentation).

## License

[MIT licensed](LICENSE). Keep the copyright and license notices when distributing modified source or packages. Third-party dependencies and bundled assets retain their own licenses; this license does not grant rights to Bilibili/LG trademarks or imply their endorsement. An independent community project, not affiliated with Bilibili or LG.

## Playback verification failures

The app attempts bounded device activation for certain verification responses, then retries playback once. A five-minute activation cooldown survives service restarts. If playback still fails, open **Settings → Network diagnostics** before restarting or playing another video and share the report. Account repair remains available separately; repeated identity resets do not guarantee recovery.

New diagnostic reports include the latest playback-URL failure in the current service session: HTTP/API codes, elapsed time, requested quality and recovery results. Open diagnostics before restarting and scan the QR code to submit. Nothing is uploaded automatically; cookies, voucher values, and full signed URLs are excluded.
