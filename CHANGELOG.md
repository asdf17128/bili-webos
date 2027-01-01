# 更新日志 / Changelog

[中文介绍](README.md) · [English overview](README.en.md) · [GitHub Releases](https://github.com/asdf17128/bili-webos/releases)

这里保留原 README 中的更新记录；更早版本请查看 GitHub Releases。未发布条目仅描述测试分支，不代表已上架安装包。

历史验收 / Historical validation: [2.0.0](docs/RELEASE-2.0.0.md)。

This log collects the release history previously included in the README. For earlier versions, see GitHub Releases. Unreleased entries describe the test branch, not the published package.

## v2.10.0 — 2027-01-01

- **快进与快退**　长按方向键时只刷新进度条和预览浮层。保持每步 10 秒，松手后显示缩略图，按返回取消。
- **扫码登录**　分别提示二维码获取、显示、扫码和确认阶段的错误。手机确认后，电视若暂时查不到登录状态，会再核实一次。
- **播放器合集**　只渲染可见区域附近的卡片，缩短大合集的打开时间。单按方向键保留平滑滚动，长按或连按时直接跟随焦点。隐藏播放器列表右侧的白色滚动条，保留方向键、滚轮和指针操作。
- **我的追番、我的追剧**　登录后在「我的」里直接浏览已追的番剧、国创、影视和纪录片。封面显示更新集数，片名下方显示观看进度。方向键和指针都能切换列表。加载时按一次 ↓ 或 OK 即可在列表出现后选中第一张卡片。修复点击重试后静止指针偶尔抢走焦点的问题。
- **继续观看**　打开剧集时按账号进度选择集数和时间。上次看完一集且有下一集时，从下一集开始。电视会按账号保存本机播放位置，试看不改变正片进度。

## v2.9.0 — 2026-12-23

- **侧栏分区**　在「设置 → 侧栏分区」中从 31 个分区里选择首页入口。左栏按展示顺序排列，右栏列出可添加的分区。支持全部隐藏，也可恢复默认的六个分区。
- **遥控器和指针**　左栏按 OK 拿起分区，按 ↑ ↓ 调序、← 置顶或 → 隐藏。右栏按 OK 添加。指针可点 ＋ 或 −，也可直接拖到目标位置。编辑时可以撤销，选择「保存」后生效。
- **合并重复弹幕**　在「设置 → 弹幕设置」中开启，默认关闭。3 秒内出现第二条相同弹幕时，第一条在原行水平居中停留 5 秒。后续相同弹幕到达时，次数从 ×2 逐步增加。连击达到 ×10 和 ×100 时数字会变色、放大。支持视频、番剧和直播。
- **继续观看**　修复退出播放时历史记录重排导致遥控器焦点丢失的问题。

[更新说明](docs/releases/v2.9.0.md) · [发布验证](docs/RELEASE-2.9.0.md)

## v2.8.0 — 2026-12-12

- 搜索后切去其他栏目再回来，保留关键词、分类、排序、已加载的结果和当前卡片。UP 主投稿页也能接着浏览。切换账号或重启应用后重新开始。
- 首页、搜索、投稿、历史和播放器推荐共用视频卡片和网格。相同列数下，封面比例、标题、信息行和焦点框保持一致。继续观看保留横向布局和准确的续播时间。
- 历史里的直播状态统一显示在左上角，避免和时长、集数混在一起。
- 影视条目只有官方单段 MP4 试看时，显示试看提示，片段播完即停，并保留原正片观看进度。
- 搜索结果可用遥控器选择「视频」「番剧」「影视」「直播」「UP 主」。切换分类保留关键词，返回视频时保留排序，只有当前分类会加载下一页。
- 直播结果直接打开直播间。选中 UP 主可查看搜索返回的投稿，再按「全部投稿」加载更多。请求失败时保留已有内容，返回搜索时仍选中原卡片。
- 番剧和影视支持季链接、季 ID 和集 ID。切画质保留原集，长剧集可以继续向下翻，连播到季末停止。
- 独立开发代理在首次访客搜索时补齐缺失的匿名会话。请求受限时展示明确提示，由用户选择是否重试。
- **切换画质**　起播时已切到备用音频地址的，切换画质会继续优先使用可用地址。媒体请求遇到 401 或 403 时，播放器会尝试同一音轨或视频轨的备用地址。切换失败时尽量恢复原画质、进度和暂停状态，恢复失败时提供重试。
- **扫码登录**　连续两次收到异常轮询响应后，焦点会移到「重试」。手机确认后，电视会先核实登录状态，再提示登录成功。
- **问题诊断**　反馈预览和二维码使用同一份报告，补充登录失败阶段、切画质时的 HTTP 状态与请求类型、卡顿和重试次数。修正遥控器第 120 次按键处理耗时漏记的问题。

[更新说明](docs/releases/v2.8.0.md) · [发布验证](docs/RELEASE-2.8.0.md) · [分类扩展方式](docs/SEARCH-CATEGORIES.md)

## v2.7.0 — 2026-11-29

- **播放控制栏上下分离与实时时钟**：点播页将标题、UP 主与粉丝数、多 P 序号、发布日期及画质／倍速状态移至左上角顶栏，右上角显示当前时间（`HH:MM`）与按倍速计算的预计结束时间；直播页顶栏同步统一并加入时钟，自动避让 `LIVE` 徽标与聊天竖栏，底部控制栏更精简并自动避让评论竖栏与 Nerd 信息。
- **播放器下拉卡片统一复用与合集信息补全**：抽离共享 `VideoCardView` 供列表与播放器下拉区复用，补全合集、分 P 与 UP 主投稿卡片的发布时间、播放量与时长。
- **搜索排序、输入与翻页改进**：支持「综合排序 / 最多播放 / 最新发布」即时切换，完善中文输入法组合提交，新增搜索按钮与分页加载更多，并修复 `archive.biliimg.com` 公开搜索封面加载。
- **浏览与播放细节性能减负**：视频卡片共享 `IntersectionObserver` 与进度订阅、焦点导航缓存元素引用、字幕层暂停时停止轮询刷新。

部分旧电视在视频播放时仍可能出现控制栏响应延迟，正在通过 [#34](https://github.com/asdf17128/bili-webos/issues/34) 继续跟进。

### English

- **Split top player header & wall clock**: moves VOD title, creator/followers, multi-part badge, publish date, and quality/speed pills to a top-left bar with a live `HH:MM` clock and estimated finish time on the top-right; aligns the live player top header with the same clock while staying clear of the `LIVE` badge and chat rail, slimming down the bottom deck.
- **Unified shelf cards & collection metadata**: extracts a shared `VideoCardView` across browse grids and player shelves, restoring publish dates, view counts, and durations on collection, multi-part, and creator submission cards.
- **Search sorting, IME input & pagination**: adds instant Relevance / Most viewed / Newest sorting, refines Chinese IME composition commit handling, adds a search button and load-more pagination, and fixes `archive.biliimg.com` search cover loading.
- **UI & playback overhead reductions**: shares `IntersectionObserver` and progress subscriptions across cards, caches focus element refs, and pauses subtitle rAF polling when playback is paused.

Some older TVs still experience delayed controls during video playback. Investigation continues in [#34](https://github.com/asdf17128/bili-webos/issues/34).

## v2.6.1 — 2026-11-15

- **改善旧电视播放兼容性**：修复部分旧机型登录后无法播放、自动恢复未能生效的问题。
- **更清楚的进度条操作**：选中时突出轨道、游标和目标时间；每步快进／快退 10 秒，长按松开后再跳转，减少连续加载和意外大幅跳转。
- **减轻播放控制栏负担**：改善焦点移动和推荐区操作，减少播放期间不必要的界面更新。
- **新增弹幕紧凑间距**：可独立选择标准／紧凑行间距，点播、直播和设置预览即时生效，保留原有密度选择。
- **更有用的问题反馈**：诊断报告增加控制栏响应信息，方便继续排查特定机型的卡顿。

部分旧电视在视频播放时仍可能出现控制栏响应延迟，正在通过 [#34](https://github.com/asdf17128/bili-webos/issues/34) 继续跟进。

### English

- **Better playback compatibility on older TVs**: fixes playback and automatic recovery failures affecting some older devices after sign-in.
- **Clearer seeking**: highlights the selected timeline, cursor and target time. Seek in 10-second steps; holding a direction commits after release, reducing repeated loading and unintended large jumps.
- **Lighter playback controls**: improves focus and recommendation navigation while reducing unnecessary interface updates during playback.
- **Compact danmaku spacing**: choose Standard or Compact line spacing independently of density, with immediate updates in recorded playback, live streams and the settings preview.
- **More useful diagnostics**: control-response information helps investigate device-specific delays.

Some older TVs still experience delayed controls during video playback. Investigation continues in [#34](https://github.com/asdf17128/bili-webos/issues/34).

## v2.6.0 — 2026-11-09

- **弹幕按你喜欢的方式显示**：可调整字号、不透明度、粗细、描边、显示区域、密度和速度，选择滚动、顶部／底部固定及彩色弹幕。点播和直播均可在播放中调整适用选项，即时生效。
- **弹幕更完整、更流畅**：改善视频后半段弹幕偏少、快进后弹幕缺失的问题；支持反向滚动，密集弹幕排列更整齐、显示更顺畅。
- **智能防挡人物（实验）**：减少弹幕遮挡画面中的人物，改善播放时的弹幕闪烁。默认关闭，可在弹幕设置中开启；目前仅适用于部分普通视频，效果因视频而异，暂不支持番剧和直播。
- **重新设计播放控制栏**：点赞／投币／收藏／稍后再看、上一个／播放／下一个、评论／设置分成三组；大图标、清晰焦点与统一主题配色，打开时默认选中播放／暂停。画质、倍速、字幕和弹幕等选项集中到播放设置。
- **赞币藏操作更明确**：显示等待、成功、取消和失败结果，保留点亮状态与已投硬币枚数，避免连续按键重复提交。
- **前后切换能沿原路返回**：修复点“下一个”后无法回到刚才视频的问题，进入合集或分 P 后也能正常往返；播放列表保留原有顺序和首尾边界。
- **看完后重新打开从头播放**：修复重开后又跳回片尾的问题，未看完的视频仍可续播。
- **界面细节修复**：修复大字号下侧栏提示遮挡设置入口、播放设置偶尔跳过选项，以及推荐视频封面显示破损图标的问题。

### English

- **Customize danmaku**: adjust text size, opacity, weight, outline, screen area, density and speed, with scrolling, top/bottom fixed and colored-comment filters. Applicable settings take effect during both recorded and live playback.
- **Fuller, smoother danmaku**: improves sparse comments later in videos and missing comments after seeking. Reverse scrolling is supported, with better spacing and smoother motion when comments are dense.
- **Experimental person-aware danmaku**: reduces comments covering people, with less flickering during playback. Off by default; enable it in Danmaku Settings. Available only on some regular videos, with results varying by video. Bangumi and live streams are not supported.
- **Redesigned playback controls**: three groups separate engagement, Previous/Play/Next, and Comments/Settings. Larger icons and a consistent theme make focus clear; controls open on Play/Pause. Quality, speed, subtitles and danmaku options are grouped in Playback Settings.
- **Clearer engagement feedback**: Like, Coin and Favorite show pending, success, cancellation and failure states, retain confirmed selections and coin counts, and prevent repeated submissions.
- **Reliable Previous/Next navigation**: retrace the videos you just played, even when a recommendation enters a collection or multi-part video. Explicit playlists keep their order and boundaries.
- **Finished videos restart from the beginning**, while unfinished videos retain resume behavior.
- **UI fixes**: sidebar hints no longer cover Settings at large text sizes, playback settings no longer unexpectedly skip options, and unavailable recommendation covers show a clear placeholder.

## v2.5.2 — 2026-11-01

- **播放修复**：普通视频使用 WBI 取流，番剧使用 PGC v2，保留账号和会员画质参数。
- **验证恢复**：针对要求验证但未返回视频流的响应，使用实际电视环境字段激活当前设备身份，成功后重试一次；加入并发合并、持久化冷却、超时取消和账号切换保护。
- **遥控器操作**：支持独立播放、暂停和播放／暂停合并键；按返回关闭控制栏后，不再被指针抖动立即唤起，滚轮与方向键仍可重新打开。
- **诊断反馈**：补充画质切换阶段、杜比信息、媒体错误码和恢复状态；修复反馈二维码按钮被方向键跳过及二维码不在屏幕内的问题。
- **错误提示**：画质切换被接口拒绝时显示对应提示，保留原画质；诊断测试视频与最近实际播放记录明确区分。

Updated WBI/PGC v2 playback, bounded verification recovery, remote media keys, stable Back dismissal, and more actionable playback diagnostics.

## v2.5.1 — 2026-10-24

### 新功能与改进

- **透明播放控制栏**：渐变背景保留更多视频画面，加重文字、细黑边和图标阴影提升明亮画面下的可读性，兼顾大字号与评论侧栏。
- **两排视频推荐**：向下操作可展开两排完整视频卡片，显示 16:9 封面、标题、UP 主和播放信息；支持遥控器与滚轮逐排浏览，展开、收起和滚动加入过渡动画。
- **UP 主粉丝数**：播放控制栏显示 UP 主的公开粉丝数量，与控制栏同步淡出，重新打开时保持显示稳定。
- **不感兴趣**：长按推荐卡片，可分别选择「当前视频」或「UP 主」。支持本机隐藏与恢复；满足账号和推荐条件时可提交官方反馈，并提供明确确认。
- **账号修复**：设置中新增统一入口，可检查登录状态、刷新临时签名缓存、重建设备标识或重新扫码登录。重建设备标识保留登录状态，重复修复有五分钟冷却提示。
- **更清楚的诊断反馈**：提交前可预览报告，再主动生成反馈二维码；补充播放失败阶段、错误码和恢复结果，方便排查问题，同时过滤账号凭据和签名地址等敏感信息。

### 修复

- 修复粉丝数提前消失、重新打开控制栏时闪空的问题。
- 修复推荐区重新展开后的焦点可见性，改善展开与收起时的动画连续性。
- 浏览推荐时暂时隐藏字幕，收起后恢复，避免字幕被挤出屏幕。
- 修复播放签名缓存和设备标识兼容问题，完善播放风控后的恢复流程。

### English

- **Transparent playback controls** with stronger text and icon outlines for better readability over bright video, including large-text and comment-sidebar layouts.
- **Two rows of full-size recommendations** with 16:9 covers, titles and creator information. Browse by remote or wheel with animated expansion, collapse and row scrolling.
- **Creator follower counts** in the player, fading together with the controls without blinking when reopened.
- **“Not interested” for videos or creators** from the recommendation card's long-press menu, with local hiding/restoration and confirmed official feedback when available.
- **Account repair in Settings** for checking login, refreshing temporary signing data, rebuilding device identity while keeping login, or signing in again. Repeated repairs show a five-minute cooldown.
- **Previewable diagnostic reports** with playback failure stages, error codes and recovery results, while filtering credentials and signed URLs.
- Fixes for recommendation focus, subtitle visibility while browsing, signing-cache handling and device-identity compatibility.

## v2.4.1 — playback verification recovery / 播放风控恢复

- 针对 #50、#51、#52：UGC、WBI、PGC 取流遇到 `-351` / `-352`，或只有 `v_voucher` 而没有视频流时，尝试刷新匿名设备标识后重试一次。并发共享一次刷新，5 分钟冷却写入磁盘，失败不清空原标识或登录。
- 设置新增「重置设备标识」，保留账号登录。电视上的标识统一由服务管理，直播使用服务当前标识。
- 修复诊断导出只剩 “B”、取流失败误报缺少 cid，以及 `code=0` 但只有 voucher 被误判成功。报告只记录 voucher 有无，不导出其内容。
- Adds bounded device-identity recovery and a manual reset that preserves login. Diagnostics retain API codes and voucher presence, distinguish missing media from missing video metadata, and never export voucher contents.
- 限制：这是设备标识相关故障的恢复措施，不保证解除账号、地区或运营商限制；报告者原设备仍需复验。

## v2.4.0 — premium playback and stability / 会员播放与稳定性

### 播放信息

- 设置新增「Nerd 信息」开关，默认关闭，点播与直播共用并记住选择。音频编码、分辨率、帧率、CDN、已完成媒体请求的下载量/速率、缓冲与丢帧集中显示；普通播放栏移除 AAC 等技术标签。原生直播无法读取的指标显示「—」。

### 会员体验（2026-10-14）

[使用方式、迁移规则与验证范围](docs/MEMBER-EXPERIENCE.md)。

- 新增有效大会员／年度大会员身份标识，显示在侧栏与「我的」页；以登录接口状态与到期信息为准。
- 默认画质改为「自动 · 最高可用」，点播和番剧按账号实际可用片源与电视解码能力选择。4K 电视继续排除 8K；高级音轨仍独立优先，不把 AAC 错当成杜比视界失效。
- 清晰度菜单可在自动和手动档位间切换；手动成功后记住偏好，失败保留原选择，倍速恢复不会偷偷改成手动。大字号下长画质菜单可滚动，遥控焦点保持可见。
- 旧版未标记的 1080P 设置无法区分默认与手选，本次迁移为自动；旧版其他明确档位保留，新版手选 1080P 则按手动保存。

Active Premium badges now appear beside the account identity. Playback defaults to the best available tier supported by the account and TV, with an explicit Auto option and persistent manual choices. Unmarked legacy 1080p settings migrate to Auto; other legacy tiers and new explicit choices remain manual. Premium audio selection remains independent from video quality. Included in v2.4.0.

本版修复会员 4K / Dolby 影院片源退到 1080p、不同编码按码率误选、手动画质失败后的恢复；支持 3996/4096 宽片源，并保留 4K 电视的 8K 回退边界。进一步集成 [PR #17](https://github.com/asdf17128/bili-webos/pull/17) 的特定杜比 120→60fps 路径，仍保留原分辨率和音轨。正式版验收见 [2.4.0 发布记录](docs/RELEASE-2.4.0.md)。适用片源、设备限制及真实测试范围见 [会员播放说明](docs/DOLBY_VISION.md)。

This release preserves supported cinema-width 4K, prefers efficient codecs within the selected quality, restores failed manual switches, and integrates PR #17's source-specific Dolby 120→60fps path. Device resolution limits still apply. See [scope and verification](docs/DOLBY_VISION.md); see the release validation report for final-package testing.

测试包同时修复播放中致命错误后停住且没有重试入口的问题，保留原分 P 和进度进行有限重试；手动 CDN、杜比检测及网络诊断保留接口返回的备用签名地址。诊断测速复用实际成功的地址，不再因丢失备用地址而误报全部不可用。[故障对照与验证边界](docs/TESTCASES.md#2026-10-13其他播放失败排查未发布)。

稳定性验证覆盖真实服务连接故障、播放器切换与退出、直播订阅清理及真机长播，计划与验收标准见 [稳定性测试方案](docs/STABILITY-PLAN.md)。本轮已完成真机 60 分钟 4K 长播、循环/直播耐久与完整本地回归；直播恢复间隔、更新源失败及保留堆增长仍有待调查，详见 [实测报告](docs/STABILITY-RESULTS-2026-10-13.md)，不代表整体验收全绿。后续直播 CDN 轮换与更新检查容错已修复并做本地验证，内存与新包真机复核范围见 [修复报告](docs/STABILITY-FIXES-2026-10-13.md)。

The test package also restores bounded recovery after fatal playback errors and preserves native signed backup URLs in manual routing, Dolby inspection and diagnostics. Reporter-specific CDN 403 responses and account verification blocks still require confirmation on the affected connection.

海外故障新增 [家庭网络检测方案与菲律宾 ISP 实测](docs/NETWORK-TESTING.md)：可在电视同网络的电脑运行匿名诊断，无需账号，报告不含媒体签名。公共 ISP 探针用于定位区域差异，仍需结合故障电视日志。性能测量与长播结果见 [性能记录](docs/PERFORMANCE.md)。

## v2.3.0 — playback recovery and creator follow / 播放恢复与 UP 关注

- 服务请求为 DNS 查询、连接池排队和响应头增加总超时；提前退出会释放尚未建立的代理请求。读取请求在收到响应前断开时换新连接重试一次，避免网络故障后长期等待；写入操作不会重发。
- 点播网络错误或持续卡顿后可在原分 P、原进度重试；网络恢复后最多自动重建播放器两次，耗尽后仍可按 OK 手动重试，返回键退出即取消。
- 播放控制栏和视频卡片长按菜单增加 **关注 UP 主 / 取消关注 UP 主**；成功后同步首页标记，失败不改变状态，重复按键不会重复提交。
- 整合 C9 测试包的显式 DASH 格式及首段诊断。社区 C9 用户在上海移动同片源各测试三次：自动 6.43–7.74 秒、手动腾讯 5.41–5.87 秒，六次均无卡住、网络重试为零。[用户实测](https://github.com/asdf17128/bili-webos/issues/34#issuecomment-6030725380)。这不代表所有机型或网络的起播时间。
- 风控提示建议用官方客户端对照同一账号，不凭一个错误码断言账号被封，也不将媒体 CDN 切换当成 API 风控的解法。
- 开发工具升级到已修补的 ws 8.22；电视服务保留兼容 Node 8 的 ws 7.5.11，Node 0.12 路径补上分片和接收队列上限。

验证范围及限制见 [测试登记](docs/TESTCASES.md)。DNS 服务器或路由器故障仍需恢复网络；应用现在能释放超时请求，并在网络恢复后于原进度重试播放。

This release adds bounded playback recovery and creator-follow shortcuts, incorporates the C9-tested DASH startup fix, and improves verification-error guidance. Request deadlines also cover DNS lookup and connection-pool queues; cancelled proxy requests release their upstream resources. Interrupted reads retry once over a fresh connection within the same deadline, without replaying writes.

## v2.2.3 — player layout and startup diagnostics / 播放器布局与起播诊断

- 修复推荐列表展开后挤压进度条的问题，控制按钮和推荐标签按内容高度排列；从列表返回时，遥控焦点自动回到可见区域。
- **设置 → 网络诊断** 直接显示最近一次起播总耗时及各阶段耗时；扫码报告增加首个媒体响应、媒体就绪、播放事件、重试与编码信息。先播放视频，再返回设置打开诊断即可查看。
- C9 用户反馈 v2.2.2 仍需约 16–18 秒出画面，本版增加定位数据，尚未确认其等待原因或提速效果。详情见 [发布说明](docs/releases/v2.2.3.md)。

Fixes the compressed progress bar when recommendations expand and keeps remote focus visible. Startup timings now appear directly in diagnostics, with detailed media milestones in the QR report. The C9 startup delay remains under investigation.

## v2.2.2 — startup and danmaku / 起播与弹幕

- 起播时并行加载播放器与视频信息、续播位置与取流结果；同一分 P 复用元数据，切换分 P 后仍重新获取正确的流与字幕。
- 弹幕、推荐、缩略图等辅助内容等媒体数据就绪后加载，避免争抢起播资源。
- 弹幕仅查找当前时间附近的记录；密集时最多同时滚动 24 条。暂停时冻结弹幕，前后跳转清掉旧画面，翻译与字号设置保留。
- 网络诊断新增 `startup` 耗时，便于继续定位旧电视上的起播问题。C9 / webOS 4.x 的实际改善仍需社区设备复测。

Player loading overlaps independent requests and reuses resume metadata. Auxiliary content waits for media readiness. Danmaku lookup and concurrent animations are bounded; pause and seek keep the overlay in sync. See [release notes and validation limits](docs/releases/v2.2.2.md).

## v2.2.1 — playback end modes / 播放结束行为

设置 → 播放与显示 → **播放结束后**：

- **自动连播**：按收藏夹、稍后再看或分 P / 合集顺序继续播放；普通视频保留相关推荐倒计时。
- **播完停止**：当前视频结束后停留在播放器，可手动重播或选下一条。
- **单集循环**：从当前视频或当前分 P 的开头重新播放，不跳到列表下一条。

升级前关闭「播完自动播放下一个」的用户会继续使用「播完停止」，不会被自动改成循环播放。修复覆盖收藏夹跨页及失效视频跳转；网络失败和退出期间的迟到响应不会强行切换视频。

Settings → **When playback ends** now offers **Play next automatically**, **Stop after this video**, and **Repeat current video**. Existing autoplay-off preferences remain stopped after upgrade. Based on the report in [#41](https://github.com/asdf17128/bili-webos/issues/41) and the playlist gate identified by @SSSS-VIII in [PR #42](https://github.com/asdf17128/bili-webos/pull/42).

## v2.2.0 — playback, subscriptions and compatibility / 播放、订阅与兼容

- DASH video has **automatic CDN selection** and an HWO1 option. It measures small media ranges while paused or with at least 15 seconds buffered, caches host health, and applies the choice to subsequent requests without restarting playback. Manual choices take priority; native Akamai signatures remain intact. Overseas performance still needs testing on the affected networks.
- Fixed focus loss after fast feed retries and the ranking request context that caused partitions to return `-352`. Anonymous network checks from Hong Kong and Japan now cover all six partitions, video metadata fallback, stream URLs and actual media ranges; these do not replace TV testing on an affected home connection.
- Live playback prefers the faster-starting fMP4 HLS source at the saved quality, with TS fallback. Stream and quality metadata share one request; loading remains visible until playback starts, with bounded retries and a manual retry button on failure.
- Playback recovery and diagnostics now account for exhausted buffers and the selected CDN route. Reports include the last playback node and stall count.
- Favorites has a **Subscriptions** tab for followed folders and creator collections, with pagination and playback across pages.
- webOS 4.x compatibility includes Chromium 53 layout fallbacks and a Node 0.12 service compatibility layer. Community patch: [#34](https://github.com/asdf17128/bili-webos/issues/34).
- Dolby initialization metadata and supported E-AC-3 / FLAC audio tracks are selected independently. Decoder failures during loading fall back; E-AC-3 alone is not a guarantee of Atmos output. Selection/parsing adapted from [PR #17](https://github.com/asdf17128/bili-webos/pull/17). In v2.2.0, the source-specific 4K120 frame transform from that PR was not included; sources above 60 fps or with an unknown frame rate retain their original base-layer signaling.

v2.2.0 补充缓冲耗尽恢复、按所选 CDN 测速和最近播放节点记录；收藏页增加 **订阅**，支持别人的收藏夹、UP 主合集及跨页连播。webOS 4.x 的布局和旧服务运行时兼容基于社区 [#34](https://github.com/asdf17128/bili-webos/issues/34) 补丁。

点播新增 **CDN 自动择优**及 **华为云 HWO1** 选项：暂停或缓冲达到 15 秒后，用小块媒体测速并缓存节点健康状态，后续分片自动采用较快的可用线路，无需重载视频。手动选择优先，保留原始签名地址与失败回退。首次无缓存播放仍立即使用原线路；已在 C4 验证实际分片选路，并在香港、日本出口实测 API 和媒体传输；海外家庭电视的实播仍待当地验证，见 [CDN 验证记录](docs/TESTCASES.md#点播-cdn-自动择优2026-10-06)。直播不套用点播域名替换策略。

已修复快速重试后焦点丢失，以及排行榜请求上下文导致的分区 `-352`。香港、日本匿名出口均通过六个分区、视频信息兜底、取流和实际媒体分片检查，自动选择了各自较快的线路；这仍不代替问题用户家庭网络上的电视实播。详见 [焦点与网络复验](docs/TESTCASES.md#焦点分区与海外网络补验2026-10-06)。

直播保留所选画质，优先使用本机实测起播更快的 fMP4 HLS 源，不兼容或启动超时则回退 TS；取流与画质列表合并为一次请求，真正播放后才结束加载提示，失败可按确认重试。LG C4 三个直播间的播放进度开始推进由约 7.5–9.3 秒缩短至 2.0–3.3 秒；这是本机、本次网络的小样本结果，详见 [直播实测记录](docs/TESTCASES.md#直播起播优化与回归2026-10-06)。

杜比源会读取初始化段中的实际格式，并按设备能力选择 E-AC-3、FLAC 或 AAC；加载阶段解码失败会回退。显示 E-AC-3 只代表所选音轨，全景声是否输出还取决于片源、电视、音响连接和系统设置。部分实现来自 [PR #17](https://github.com/asdf17128/bili-webos/pull/17)，v2.2.0 未包含其中针对特定 4K120 片源的帧变换；超过 60fps 或帧率未知时保留原有基础层信令，避免直接开启杜比信令的已知黑屏风险。webOS 4.x 整机兼容及杜比／全景声输出仍需对应设备实测。

完整更新说明与已知问题见 [v2.2.0 release notes](docs/releases/v2.2.0.md)。#41 在后续 v2.2.1 中修复，见上方播放结束行为说明。
