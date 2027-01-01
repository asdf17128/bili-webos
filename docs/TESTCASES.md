# 回归测试 Case 登记簿(发布门禁)

**规则**(见 docs/DEVELOPMENT.md):每个 case 必须有**事实佐证** —— 要么它抓过真实 bug
(写明 issue/事故),要么做过正对照(证明它能在坏版本上失败)。没有佐证的 case 不收录。
每次开发完成必须把新验证的场景**追加到这里**;每次发布前按"门禁"列回归。

图例:🤖 AUTO=verify.sh 自动跑 · 📜 SCRIPT=有现成脚本/命令 · 👁 MANUAL=需人工/截图/手机

---

## 服务 / 旧设备兼容

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-SVC-01 | 真 Node 8 跑真实 service.js:fetch→api 200、getDiagnostics、buvid、ws@7 加载 | 🤖 verify.sh L3 (`tools/test-node8/test.sh`) | **抓过 P0 事故**:webOS 5 `new URL` 全局缺失导致所有请求失败(#10/#13,SaviorJK 照片);真 Node 8 v8.17.0 复验 2026-07-07 |
| C-SVC-02 | service 全部文件 ES2017 可解析(无 `?.`/`??`/URL 全局假设) | 🤖 verify.sh L1 (acorn) | 同上事故;`ws@8` 需 Node 14 是同类教训(v1.1.x) |

## 播放器

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-PLAY-01 | 播放入口策略:feed卡(带cid)→auto 续播;历史→at;选集/连播→none;cast→at | 🤖 verify.sh L2 (`tools/test-playintent.mjs`, 7 断言) | **续播连坏两版**:旧启发式"无 cid 才续播"使推荐/收藏入口全不续播(用户报告,v1.2.1 修);这些场景在旧逻辑上必失败 |
| C-PLAY-02 | 收藏连播优先于分P:收藏夹中段的多P项播完→下一个收藏,直接打开多P→连播分P | 📜 决策函数确定性验证(真实收藏夹数据,2026-07-07) | #11 ZMonsterror 明确需求;v1.1.24 换序修复,决策逻辑三分支全验 |
| C-PLAY-03 | 从任意入口重开看过的视频→跳到上次位置(±心跳15s);退出时补报最终进度 | 📜 真机:播到34s→退出→重开 currentTime=53(重头播只会≈12) | 用户报告"重进从头播"(v1.2.1);对照数值明确 |
| C-PLAY-04 | 播放结束:无模态弹框;控制栏+推荐/选集面板嵌入且**方向键全可达**(格↕tab↕控制栏);播放键=↻重播 | 📜 单会话 CDP:seek 到结尾→断言无'播放结束'文本、重播/相关推荐在;up,up,OK 重播 t=7 | 旧 endscreen 把 D-pad 困死在浮层(用户报告,v1.2.2);重播/可达性都实测过 |
| C-PLAY-05 | 结束页"接下来播放":10s 细线倒计时递减→自动连播;OK 立即播;任意键取消;**合集/分P/收藏连播优先,不出结束页** | 📜 真机:countdown 7→4 递减、超时自动切换(title 变)、arrow 取消;多P视频直接连播(测试时误采样合集视频反向证实) | v1.2.7;倒计时圆圈丑/字小两轮返工(用户审美反馈)→ 最终形态截图 qa_end_final |
| C-PLAY-06 | Scrub(快进快退):影子游标动、视频不跳;停手1s 精确落点(t0+30=258 实测);OK 立即;Back 丢弃;连按加速 10/30/60(算术单测 570s) | 📜 单会话 CDP 场景脚本(v1.2.3 记录) + 加速纯函数单测 | 旧行为盲跳±10s;**教训**:跨连接读取延迟>1s 自动提交窗口会假阴(写入 tv-test skill) |
| C-PLAY-07 | Scrub 预览图:**视觉完整**(不被 controls overflow 裁剪)、紧贴进度条(~104px)、帧对正清晰(**雪碧图必须原图直出,禁 @672w 缩略后缀**) | 👁 截图逐像素看(rect 测不出裁剪!) | ZMonsterror 抓到裁剪+距离;帧错位/糊 = proxyImg 的 @672w_1c 裁剪(抓包定位);thumb 320x180 复验 |
| C-PLAY-08 | 章节:进度条分段刻痕(N-1 个)、scrub 气泡显示目标章节名、时间行显当前章节;**预览帧尺寸自适应**(160/480 宽都=320px 显示) | 📜 真机对真实 7 章节视频(BV1n8M86CEUy):6 刻痕、跨章气泡'10-20(4款)' | v1.2.4;480 帧雪碧图曾撑成 960px 宽(实测抓到) |
| C-PLAY-09 | qn126 init 段解析出 `dvvC` P8/L9/RPU;MPD 用 `dvh1.08.09`;音频按 EC-3→FLAC→AAC 真实可播轨选择;手动画质严格匹配实际 qn | 🤖 `mediaSelection.test.js` 13 组 + 📜 真机 CDP/系统日志 | **抓到真实 bug**:旧 `hvc1` 只亮 HLG;空 Dolby 列表曾把 AAC 误报 EC-3;切换缺失档位曾显示高档但静默播低档。2026-07-17 LG `is_stream_play_as_dolby_vision=true` |
| C-PLAY-10 | 已审计 qn126 4K/120 DV 源:逐段压缩域降帧为 4K/60、每帧保留独立 RPU、整片时长不变;任一指纹/依赖/时序不符→同 qn126 HLG，保持音轨/进度;不影响其它源 | 🤖 `dolby*test.js`（合成片段+fail-closed；`BILI_DOLBY_120_CORPUS` 可选验证本地全35段语料）+ 📜 ffmpeg/dovi_tool 全片验证 + 👁 LG 真机 | **抓到 P0 事故**:原始120fps在LG花屏/黑屏/声音错乱；只改MPD frameRate的坏实验立即黑屏。OLED42C6PCA/webOS 26 本地验证:目标源 3840×2160/readyState4 从19.5s连续到71.9s，seek168s后最后段正常播完；资源30126+30250，LG报H.265/E-AC-3、DV=true，用户确认画面正常。随后既有DV样本4096×1890持续推进，未误伤 |
| C-CMT-01 | 播放中看评论:底部面板新增「评论」tab(在 相关推荐/UP主投稿/选集 之后),标题带总数;单列列表(头像+用户名+时间+正文+👍赞数+回复数);焦点单列上下走、到底翻页 loadComments(false);空/加载态区分;评论走 api.bilibili.com `/x/v2/reply`(sort=1 热门,免 WBI,host 本已在白名单) | 📜 dev+Playwright(BV1xx411c7Xg/aid271):tab 显示「评论 · 2.6万」、20 张卡渲染(三师公张良/碧诗真实评论,含赞 4.0万·3072 条回复)、方向键入列表翻页 20→40、focus 单列跟随;👁 comments_panel.png | 2026-07-16 YouTube-TV 对标 P1「播放中看评论」;沿用现有 panelTab 架构(comments 为单列 list,RCOLS=1,Enter 不可播);评论接口对反爬敏感,失败(-412)静默显示暂无评论 |
| C-CMT-02 | 楼中楼(评论的回复):一级评论下直显 ≤3 条预览(root 响应自带,零请求);OK/点击循环 展开(reply/reply 分页 10/页)→ 加载更多 → 到底「收起回复」→ 收回预览;提示行 展开 {n} 条回复/加载更多回复/收起回复(i18n en/es 已同步);展开后 scrollIntoView 保持卡片可见 | 📜 dev+Playwright(BV1xx411c7Xg):20 卡全带预览+计数;点击 3→10(加载更多)→20;9 条小楼到底显收起→点击回预览;纯键盘自适应导航 Enter 3→10 同样通过 | 2026-07-26 owner 报"评论下面的评论丢失":此前只拉一级评论,rcount 显示但楼中楼完全没实现。**测试工具坑**:合成 mouseenter 不经 React 委托(React 挂 mouseover),hover 断言必须用真实指针或改按导航探测焦点 |
| C-QLT-01 | 非会员选 VIP 画质(1080P+/4K/HDR≥112):服务端只回 ≤1080P 流(quality 字段=实际授予档),播放/标签按实际档校正,toast「该画质需要大会员,已按 {q} 播放」,不虚标不黑屏;画质菜单 VIP 档带「大会员」角标;load 路径本来就按 meta.quality 诚实显示 | 📜 数据层实测(非会员账号):qn=112 请求 → served=80、dash 仅 [80,64,32,16];菜单角标 dev 渲染验证「1080P+大会员」;toast 路径逻辑依赖 served≠qn(数据已实锤),真机播放链路待 TV 回归顺带确认 | 2026-07-26 owner 无会员实测切了 1080P+ 问会怎样:旧代码 changeQuality 直接 setCurrentQuality(请求档),1080P 流挂着 1080P+ 标签(虚标)。**同类根因二号**:loadVideo 重试阶梯 [null,126,125,120,80,16] 强制 Dolby/HDR 档时也把请求档当当前档——普通视频 rung0 一失败就标「杜比视界」;正对照:dev 破 CDN 环境修复前按钮=杜比视界(截图),修复后=1080P(按 dash 实际可用档就近落) |
| C-SPD-01 | 倍速(webOS 破解):速≠1 → html5 合流 MP4 切**原生管线**(video.mediaId ~1s 出现;MSE 下恒空)→ `luna://com.webos.media/setPlayRate {playRate, audioOutput:true}`;速=1 → 回 DASH(位置保留);**换视频必重置 1.0×**(无持久化);seek/replay 后 canplay/seeked 重申速率;倍速中画质固定(toast);元素 .playbackRate 在原生管线不可靠,**只走 luna** | 📜 真机:实测 1.25→1.25 / 1.5→1.51 / 2.0→2.01(带声,≤2x);换视频回 1.0× 断言过(2026-07-25 回归) | MSE 管线封 playbackRate 是 LG 官方行为("That's the TV app spec"),曾误判死路;owner"必须解决"后由 luna 总线破解 —— **教训:先探底层总线再下"系统限制"结论**(reference_playbackrate_wall);owner 反馈后去掉倍速持久化 |
| C-POP-01 | 二级面板锚定:倍速/字幕/画质弹窗渲染在**页面根节点**,按各自按钮 rect 定位到正上方(`.player-controls` overflow-y:auto 会裁剪 — 同 C-PLAY-07 教训);打开时焦点落**当前选中项**(三面板一致;画质 2026-07-26 补齐,曾写死顶部) | 📜 真机回归 popup 锚定断言 + dev 断言 focused===active(1080P 档) | owner 照片实锤"这个展示都不全"(弹窗被裁)+"选项离按钮太远"+"1080 选中焦点在最上面" |
| C-NAV-02 | 播放器返回分层:二级面板开 → Back 只关面板、焦点回该按钮、控制条保留;再 Back 收控制条;控制条没了才退播放器 | 📜 真机回归 back1(popup only)/back2(controls hidden) + dev 套件 5/5 | owner:"先关闭二级选项 而不是直接关闭控制区";Back 在控制条隐藏时直接退播放器(投币事故链一环) |
| C-TRI-01 | 三连语义(对齐 B站 PC-web):赞/币/藏三按钮带实时计数+我的状态(lit 粉);单击(<300ms)=点赞切换;按住 0.3–2s 中途松手=**无操作**;满 2s=一键三连+药丸描边进度圈(沿按钮圆角轮廓,非圆圈);已全三连 → 守卫 toast「已经三连过啦」;币上限 2 不可逆;relation 拉取失败重试一轮+三连后 true-up(守卫依赖它) | 📜 真机回归:tap 5472→5471→5472、800ms abort=noop、full-hold 守卫 toast;dev 套件 6/6;**写操作测试铁律见 feedback_test_safety(只用夹具 BV1MTKp6bExe)** | owner 五连需求(三按钮/展示数据/可取消/2 秒对齐电脑端/圈形贴按钮);2026-07-23 真币事故(−2 币)催生安全线 |
| C-AUD-01 | 音量均衡(YouTube 同款):**BS.1770 K 加权 + 400ms 块门控 LUFS**,解析 sidx 在全片 10%/40%/70% 三点对齐采样(~1.2MB Range;无索引回退头块);基准 **-14 LUFS 只衰减不增益**(下限 0.3),`video.volume` 执行;倍速原生管线补 luna setVolume;换视频重置+token 防陈旧;失败静默 1.0;设置「音量均衡」开关默认开 | 🤖 `tools/test-loudness.mjs` 7 组(ITU 基准音 997Hz 0dBFS=-3.01 LUFS 校验/K曲线频率响应/门控/sidx 解析/真值案例)+ 📜 **ffmpeg ebur128 真值标定**:owner 历史 12 视频谱 -9.2~-28.9 LUFS(差20dB);JS vs ffmpeg 误差 0.3~1dB;dev E2E:响咖啡机 -9.5→0.60、轻的 -27.9→1.00 | owner 报"响度不一样"+"效果不佳,看看 YouTube 怎么做":v1 用头 64s 无加权均方+错基准;**中段天真 Range 采样解出 -70 静音**(fMP4 需 sidx 对齐,ffmpeg 标定抓出)。执行器排除记录:WebAudio 全零、luna setVolume 对 MSE 管线播放中仍 false(ps 可挖管线 ID 但不放行)、getActivePipelines Denied → **仅剩 video.volume,可听性由 owner 耳测裁决**(若无效→唯一剩主音量方案,需 owner 拍板) |
| C-FOCUS-04 | 侧栏上下循环:顶部(搜索)按上 → 最底 icon(设置),底部按下 → 顶部;只 wrap sidebar 组,内容网格到边即停 | 📜 dev+真机 CDP 双验:搜索+↑→⚙️设置、设置+↓→搜索 | 2026-07-26 owner 需求;实现在 navigateGrid 兜底分支,行号不连续(分隔线)也扫 registry 取 min/max |
| 教训 | **proxyImgRaw 及所有"选代理地址"的环境判断必须查 `PalmServiceBridge`**,不是 window.webOS —— webOSTV.js 在 dev 浏览器也定义后者,把请求指到不存在的 127.0.0.1:7654:dev 封面全黑多时 + 音量均衡测量静默失败(Failed to fetch → null → 特性无声 no-op)。2026-07-26 一次修掉 6 处(VideoCard/PlayerPage×3/SettingsPage/LivePlayerPage + onWebOS) | —(已统一) | 与 C-SUB 教训"hasLunaService 必须查 PalmServiceBridge"同根;修后 dev 21 图只 1 裂 |
| C-SUB-01 | 字幕纯函数:parse 容忍脏数据(零长/NaN/乱序)、pickCueIndex 边界/间隙/重叠/1000条扫描=线性对照;**轨道名枚举映射 + 动态键字典覆盖**(t(subtitleLanName) 是动态调用,coverage 门禁的字面扫描看不见,由本测试兜底);lanFamily/matchTrackByLan 记忆语言匹配(精确/语族/人工优先/无匹配→null) | 🤖 verify.sh L2 (`tools/test-subtitle.mjs`, 12 组) | 正对照 2026-07-10 ×2:去掉重叠回溯 → 'overlapping' 组失败;从 en.js 删「日语(自动生成)」→ 字典覆盖组失败(均 exit 1);匹配逻辑佐证见 C-SUB-06 |
| C-SUB-02 | CC 端到端:有轨视频才出「字幕」键;OK 循环 关→轨→关;cue 上屏/间隙隐藏;开关持久化→下一视频自动开;控制条打开字幕上移(-190px);无轨视频无键 | 📜 真机 CDP 全流程 + 👁 截图(sub_cc.png:34px 白字深底居中贴底;sub_cc_en.png:英文界面 'CC Chinese (auto)' + 字幕避让控制条同框) | 2026-07-10 真机:'♪ Love wu nothing ♪'/台风视频 cue 实渲、连播自动启用、无轨视频键消失全验;en 界面按钮/避让/零溢出截图过目;**教训复用**:跨工具调用控制条会自动隐藏,按键序列必须单次 drive 完成 |
| C-SUB-03 | 字幕 MT 管线(subTranslate.js):批量上限、**并行池(4路)+ 逐批渐进(onPartial)+ 播放头批次优先**、瞬时失败重试一轮、错位/永久失败必 throw(半翻半中挂着 translated 标签比回退更糟)、LRU 缓存、坏 store 容忍 | 🤖 verify.sh L2 (`tools/test-subtranslate.mjs`, 12 组) | owner 报"翻译要很长时间":旧串行整轨 ≈5-6s 才见译文;并行+渐进+播放头优先后真机实测(台风视频、无缓存):**中文 1.09s 先行、962ms 后英文换入**;面板打开即预取字幕体 |
| C-SUB-04 | 字幕/标题/章节机翻(非中文界面):虚拟轨自动选中、原文先显译文换入、英文 cue 实渲、标题翻成英文;引擎失败→回退原文轨并**改回诚实标签**;凭据隔离:Cookie/Referer/Origin 只发B站域 | 📜 真机(subtr_tv_en.png:英文字幕+英文标题+'CC English (translated)' 同框;subtr_chapters_en.png:scrub 气泡 'King of the Huns'+时间行英文章节+预览图同框)+ dev 浏览器 E2E + 真实端点形态验证(多q数组/单q裸串) | 2026-07-10:真机 owner 网络直连 gtx 571ms;章节翻译真机像素验证(BV1DTMN6HE8m 十章节:匈奴王→King of the Huns,9 刻痕),素材经 `__openVideo` 深链直达;服务白名单曾把翻译域拦下('Host not allowed' 5ms)——新第三方域必须同时进 service.js 和 proxy/server.js 白名单 |
| 教训 | dev 浏览器里 webOSTV.js 也会定义 window.webOS.service,`hasLunaService` 必须查 **PalmServiceBridge**,否则 dev 全部请求死在 Luna 路径不回退代理 | —(client.js 已修) | 2026-07-10 dev E2E 时 cards=0 定位到此;修后 dev 20 卡、真机冒烟不受影响 |
| 教训 | **LG 滚轮速度敏感**:慢拨单格 deltaY=120、快拨 200(官方文档不写)——像素积累模型对"一格一行"必然失真(阈值 140:慢拨死;200:慢拨死;100:快拨蹦两行)。正确模型:**\|dy\|≥100 的事件=一次真实拨动=恰一行**(限速丢弃不结转),小 delta 才是边缘区自动流走积累。诊断靠常驻 `__wheelDiag`(每事件记录决策原因) | —(useFocus.js 已按此实现) | 2026-07-11 owner 三轮手感反馈 + 真机实测两种 delta 定案 |

## 焦点 / 输入(Magic Remote)

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-FOCUS-01 | 指针停在**半截边缘卡**上:高亮但**零滚动**,10s 焦点零漂移 | 📜 point.mjs park 测试(含**正对照**:坏版同操作焦点 0→4→8 漂移) | 六轮拉锯的 #11 边缘滚动;正对照是本仓库验证纪律的起点;报告人确认修复 |
| C-FOCUS-02 | 滚轮方向=视图方向,**与指针位置无关**:指针在底部1/4向上滚→scrollY 减;顶部向下滚→增;不卡不反向 | 📜 `node tools/cases/c-focus-02-wheel-direction.mjs`(需 app 在首页网格;2026-07-09 固化脚本并复跑 PASS) | ZMonsterror"几乎必现"反向/卡死;根因=焦点行锚定模型 vs 指针起算(v1.2.6) |
| C-FOCUS-03 | hover 跟随指针(高亮=指针=点击目标);滚轮/D-pad 滚动不受 hover 影响 | 📜 **必须 dev+Playwright 受信输入**(page.mouse),TV 端 CDP 鼠标注入会静默失效 | hover 曾被 hoverAllowed 误杀;"注入失效当产品坏"浪费一轮(挂 DOM 计数器定位);Playwright 3/3+滚动矩阵 |
| C-FOCUS-05 | 网格滚动几何:焦点行钉在视口顶部,快按(120ms 连击)+ 慢按稳定后焦点卡都必须完整可见。三处根因(PR #16 @zachitect 报的)—— ①`content-visibility:auto` 让离屏卡塌成 0 高,浏览器 `scrollIntoView` 因此去滚 `overflow:hidden` 外层(实测 wrapper scrollTop **608px**),叠加在 translateY 上把焦点卡顶出屏幕;②行高是硬编码公式 `620/cols+110`=265px 而实测 pitch **342px**(每行差 77px,所以不同列数在不同深度出问题),改为从 DOM 量两行 offsetTop 之差(**必须先去掉 content-visibility,否则量到塌陷后的 155px**);③`.video-grid` 内的焦点变化一律不调 scrollIntoView 并清零祖先 scrollTop | 📜 真机数学断言(不是"看起来对"):焦点行5 → offsetTop 1732 / translateY −1710 / rect top **17px** / wrapper scrollTop **0**,慢按与 120ms 快按各一轮;🤖 verify.sh --full 26/0/1 | **两个方法论教训**:①`transition: transform 0.2s` 期间取 rect 量到的是中间态,我最初"复现"的 −427px 全是采样假象 —— 必须等稳定后再判定;②按 id 前缀 `content-` 屏蔽 scrollIntoView 会连坐设置/搜索/我的(它们同前缀但在真滚动容器里),4 条冒烟断言当场变红,改按 DOM 祖先判定 |
| 教训 | **测试不能依赖"到边会停"**:test-ui 的 `goto()` 原本用"上按满 N 次靠钳制对齐顶部 + 下按 idx 次"定位侧栏,2026-07-30 侧栏加了上下循环后overshoot 会绕回去,4 条断言静默落到错误页面(搜索热门 0 行、更新检查空、最近观看 20 卡)。改成**每按一次读一次焦点行**直到命中目标 | —(tools/test-ui.mjs 已改) | 同类风险:任何"多按几下总会到头"的脚本在加了 wrap/循环的界面上都会失效 |
| C-NAV-01 | 侧栏:搜索置顶但**非默认**(默认落推荐);Back 从内容→**当前页按钮**、再 Back→**推荐**(不落搜索);左键回推荐;选中框=实心蓝圆角+白描边,**上下切换时不被预览重渲染冲掉**(SidebarItem 渲染时按 `getCurrentFocusId()` 自带 focused class) | 📜 dev+Playwright:顺序[搜索,推荐,…]、默认推荐20卡、Back 从游戏内容→游戏按钮→推荐、左键落推荐、上下连切 5 项焦点框 bg 恒为 rgb(0,161,214) | 2026-07-18 owner:①搜索置顶但推荐默认②Back回推荐③选中框看不清;**根因**:预览 setPage→active 变→React 重渲染重写 className 把 DOM 加的 .focused 冲掉(框一闪即没) |

## 分区

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-PART-01 | 6 个分区做左侧导航(游戏/动画/音乐/知识/娱乐/鬼畜),各进各自**当前热门榜**;用**新版 pid_v2**(1008/1005/1003/1010/1002/1007)喂 `ranking/v2`——**旧 rid(3/4/…)的分区榜已被 B站 2024 改版冻结在 ~2025-03**,查出来全是去年视频 | 🤖 verify.sh L6 test-ui(goto 游戏→出内容) + 📜 dev+Playwright:音乐区 96 卡(17M/10M 播放·当天)、游戏区「寻找卢本伟 786万·2天前」;旧 rid 实测返回 2025-03 冻结榜 | 2026-07-18 owner:①原「分区」tab 随机 rid 混内容太乱→拆 6 个固定分区②"怎么全是去年的"→旧分区榜冻结,换 pid_v2 拿当前榜。**坑**:老 rid 分区榜不报错但数据冻结,必须用 pid_v2 |

## 搜索

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-SRCH-02 | 搜索历史:去重+置顶+上限 12,空串忽略;chips 一点即搜;"清除历史"清空 | 🤖 verify.sh L2 (`tools/test-searchhistory.mjs`) + 📜 dev+Playwright:历史 chips + Clear 渲染,点 chip 触发搜索并写入历史 | 2026-07-14 搜索优化;遥控器打字是电视最痛交互,一点复搜价值最高 |
| 教训 | **语音搜索放弃**(2026-07-18 owner 决定):webOS 对第三方 app **完全隔离麦克风**——实测 `getUserMedia`=NotFoundError/`audioInputs`=0、系统 `voiceinput/startStreaming` 与 `getDevices` 均 Denied;`voiceconductor/recordVoice` 卡 "precondition not satisfied";连 YouTube 自己也 `audioInputs`=0(它走私有 `RequestCrowNativeApi` + LG 未公开合作合同)。LG 官方原话"no APIs are provided for system-level voice control"。**唯一可行是"手机当话筒"**,owner 不做。故搜索只保留联想+历史 | — | 别再重开这个坑:麦克风源头就拿不到,不是权限弹窗问题 |
| C-SRCH-03 | 搜索联想:输入 debounce 250ms 拉 `s.search.bilibili.com/main/suggest`,取 `result.tag[].value`;拼音/汉字均有结果,空输入→[];搜索后不再回弹已搜词的联想 | 📜 dev+Playwright:`yuan`→10 联想(圆桌动漫/原神/…),`原神`→汉字联想,`'   '`→[];搜索后抑制 | 2026-07-14;host 需加入服务+dev 代理白名单(`s.search.bilibili.com`);best-effort,失败不阻塞打字 |
| C-SRCH-04 | 搜索页 = 原生 `<input>`(点框→**系统键盘**含话筒,LG 唯一语音路径)+ 下方推荐列表:**打字→联想**、**空闲→搜索历史+热门搜索**(热门走 `search/square` `data.trending.list`,host 已白名单);选任一推荐项即搜;无自绘键盘 | 🤖 verify.sh L6 test-ui(goto search→推荐列表 recItems>0→选首行→出结果) + 📜 dev+Playwright:原生 input、无 .osk-key、历史+热门两段、打字换联想、点项出结果;👁 search_yt_recs.png | 2026-07-18 owner 要"点框出系统键盘+下面搜索推荐 跟YouTube一样";联想曾被系统键盘遮挡故改推荐列表 |

## UI / 设计规范

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-UI-01 | 无 <16px 可见文字(10-foot 规范 docs/DESIGN.md) | 🤖 verify.sh L2 (grep) | 用户:"字这么小怎么给沙发用户看";20+ 处整改(2026-07-08) |
| C-UI-02 | 禁 aspect-ratio CSS(Chrome 88+,webOS 5/6 塌陷) | 🤖 verify.sh L2 (grep) | padding-top 替换时**引入黑封面回归**并发布(v1.2.7)——本 case 防再犯 |
| C-UI-03 | 面板/结束页封面图**真实加载**(naturalWidth>0),不是黑块 | 📜 QA 断言 imgs loaded(12/12);verify.sh L6 查全局 brokenImgs | v1.2.7 黑封面回归:img 在 padding-top 容器里需 absolute;**我自己截图里可见却没看出来**(教训:截图当用户视角逐像素看) |
| C-UI-04 | 首页网格渲染:卡片>5、侧栏在、0 裂图 | 🤖 verify.sh L6 | 基础烟测;曾多次做变更后的第一道岗 |

## 诊断 / 反馈通道

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-DIAG-01 | 健康 TV 上诊断页 5 项全绿(服务/API/风控/取流/图片代理) | 📜 真机脚本(v1.2.0 记录) | 为 #10/#13"远程失明"而建;上线当天定位到 webOS 5 根因 |
| C-DIAG-02 | **失败路径**:掐断 API(Playwright route.abort)→每项 ❌ 且带**真实错误文本** | 📜 dev+Playwright | 诊断页只看全绿=没测(验证纪律#2);实测全红含 PalmServiceBridge 文本 |
| C-DIAG-03 | 上报 QR:**纯 ASCII 报告**、从真机截图可解码(jsQR)、解码 URL 打开 GitHub 预填(标题+正文,正文在第3个 textarea) | 📜 jsQR 解码脚本 | 中文报告曾密到扫不出(9x percent-encode);395 字符 URL 全链路验证 |

## i18n(多语言)

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-I18N-01 | 每个字典覆盖源码全部 `t('…')` 字面 key(缺失=中文回退泄漏) | 🤖 verify.sh L2 (`tools/test-i18n-coverage.mjs`) | 建设期即抓到 OSK「删除」键漏包;123 键 + 6 动态键全覆盖(2026-07-09) |
| C-I18N-02 | 语言切换:设置行 OK 循环 自动→中文→English,持久化+reload 生效;auto 跟随 navigator.language | 📜 真机:en→auto(TV 系统 en-US 解析为 en)→zh 全循环,localStorage 持久、侧栏文案逐一验证 | 2026-07-09 真机;注意本 TV 系统语言是 en-US,auto≠中文 |
| C-I18N-03 | en 布局零溢出(英文串更长) | 📜 eval 断言 hOverflow=false、逐行 scrollWidth 检查 + 截图过目 | 2026-07-09:settings/home 双页零溢出(i18n_home_en/i18n_settings_en.png) |
| C-I18N-04 | 格式化本地化:zh 1.2万/1.3亿/5分钟前 ↔ en 12.3K/130.0M/5 min ago ↔ es hace 5 min | 🤖 verify.sh L2 (`tools/test-i18n-format.mjs`,子进程隔离逐 locale) | 卡片每次渲染都走这两个函数;zh/en 各 6 断言,es 4 断言 |
| C-I18N-05 | 加语言按 DEVELOPMENT.md 五步清单走通:es 全字典 125+15 键、切换生效、布局零溢出、字幕/标题/章节机翻自动跟随(tl=es) | 📜 真机(subtr_tv_es.png:'♪ Despierta en un sueño ♪'+西语标题+'CC Español (traducido)'+章节 'perro salvaje' 同框)+ 🤖 覆盖率/轨道名/格式化门禁 | 2026-07-10 以 es 实测;sidebar clipped=0、hOverflow=false;素材经 __openVideo 深链 |
| C-I18N-06 | 列表标题机翻(utils/titlemt.js):非中文界面 feed/搜索/历史/收藏/相关推荐/结束页卡片标题批量翻译(200ms 合批、缓存 800、失败留原文);zh 界面零开销直通 | 📜 真机截图 feed_titles_en.png(整页英文标题+英文元信息) | 2026-07-11;引擎复用 gtx(C-SUB-04 已验) |
| C-UI-05 | 有标题处必有时间:feed(pubdate)/搜索(pubdate)/历史·我的(view_at 观看时间)/收藏(pubtime)/播放器标题行(view 回填 owner·日期,深链也有)/结束页卡片(owner·发布时间) | 📜 真机:我的页 '3分钟前/24分钟前',深链标题行 '山南有樛木 · 2026/7/4' | 2026-07-11 owner 指出历史/收藏/标题行缺时间(映射缺失+入口依赖) |
| C-UI-06 | 弹幕开关单一状态源:播放器(点播/直播)切换均落盘,设置页行按 OK 当次翻转显示;三方(播放器↔存储↔设置页)任意方向改动一致 | 📜 真机:播放器切开→stored=true→设置页显示'开'→行上 OK→显示'关'+stored=false | 2026-07-11 owner 报"设置里关了播放器里是开"——点播切换不落盘 + 设置行写存储不刷显示,双 bug |
| C-PTR-01 | Magic Remote 指针全覆盖:移动唤出控制条;控制键/字幕面板/画质面板/标签行/推荐卡悬停=高亮、点击=确认;进度条点击定位;结束页卡片点击=立即播;语言弹层悬停/点击/点背景取消;直播页移动=显信息、点击=切弹幕 | 📜 真机 point.mjs:悬停弹幕键高亮、点击切换落盘;点 CC 键开面板→点轨道选中;进度条点中点 t=39→156(预期153);设置行悬停'字幕字号标准'高亮、双击循环到特大 | 2026-07-11 owner 报"指针控制不了很多按钮"——播放器控制区完全没接指针事件,连唤出控制条都只有按键路径 |
| C-I18N-07 | 非中文界面无"先中文后切换"闪现:列表/播放器标题、章节名待译期间留白(titleMT pending=''),5s 兜底回原文;字幕机翻轨只显已译 cue(onPartial 过滤),不显原文 | 📜 真机 en 界面:字幕 15s×60ms 轮询 cjkLeak=[]、首条即英文;🤖 test-subtranslate 'translated-only' 断言 | 2026-07-11 owner 报闪现;字幕/标题双路径治理 |
| C-SUB-05 | 字幕字号:设置行 小/标准/大/特大(0.85/1/1.2/1.4),下个视频生效 | 📜 真机:特大档 .subtitle-text fontSize=48(34×1.4) | 2026-07-11 owner 需求;与弹幕字号同构 |
| C-SUB-06 | 换视频保留**字幕语言**(不只开关):选英语→换任意视频仍是英语。匹配链:精确 lan → 记忆'x-mt'→机翻轨 → 同语族(人工优先,en-US↔ai-en 互通)→ 兜底 机翻→中文轨→tracks[0];「关」不清已记语言,重开恢复 | 🤖 匹配逻辑 verify.sh L2(test-subtitle 'match' 3 组)+ 📜 dev+Playwright E2E:A(BV1hiLAzJEuw)键盘选英语→settings.subtitleLan='ai-en'→__openVideo B(BV1TmKC6QExR 多语轨)→按钮显「字幕 英语(自动生成)」 | **真 bug 2026-07-26 owner 报告**:选英文换视频变阿拉伯语。根因:只存开/关,恢复取 tracks[0],而 player/v2 **轨序每次请求都变**(同一视频三抓分别 ai-ar/ai-es/ai-pt 打头)。正对照:同偏好同视频,老逻辑显「字幕 Español」复现,新逻辑显英语 |
| C-DM-01 | 弹幕机翻(非中文界面+弹幕开,自动):滚动窗口(播放头前 40s,8s/tick+seek 触发)、批内去重+全局文本缓存(梗全场翻一次)、未译不上屏(不闪中文)、引擎失败下 tick 重试、批上限 100 | 🤖 verify.sh L2 (`tools/test-dmtranslate.mjs`, 4 组) + 📜 真机(dm_mt_en.png:6 条英文弹幕滚动) | 2026-07-11 真机 en 界面 25s 36 条上屏、纯中文泄漏 0;样本 'Xinxiang is New York' 梗可译 |
| 教训 | CDP 按键/鼠标注入会**静默死亡**(keydown 计数=0),重启 app 恢复 —— 判"app 坏"前先挂计数器验通道 | —(纪律#3 的按键版) | 2026-07-09 语言行测试中复现并用计数器定位 |

## 投屏

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-CAST-01 | 国内版哔哩哔哩 → 我的小电视(NirvanaCast)投屏播放正常 | 👁 需手机实测 | **用户实证**:Cristinading v1.2.0 "casting…smooth with no problems"(#10);此代码约定不动(PR #3) |
| C-CAST-02 | 接收端可发现:9958 LISTEN、SSDP 广播、手机设备列表出现"我的小电视 (Supports 4K)" | 📜 netstat + 手机截图 | 投屏调查期间多次验证 |
| 已知空白 | 国际版(bstar)走 DLNA,SetAVTransportURI 是空壳→不播 | — 待做特性,非回归 | 2026-07-08 抓包(SetAVTransportURI 完整样本在案) |

| C-CAST-02 | DLNA 投屏(虎牙/通用发送端):SETUP 之外的 SOAP 全流程 —— SetAVTransportURI(XML 反转义+DIDL 标题)→ Play(URI+Play 双触发去重 5s)→ App 直链播放(LivePlayerPage directUrl,原生 HLS/MP4/**FLV**——虎牙超清 FLV 流真机实播验证,webOS 管线原生解 FLV);GetTransportInfo/GetPositionInfo 轮询应答;Stop 收播;NirvanaCast 路径零改动共存 | 📜 Mac curl 模拟发送端全流程:SetURI/Play 合法 SOAP 应答、Apple 测试流真机实播 t=39 ready=4、TransportState=PLAYING、Stop 回首页 | 2026-07-11 owner 虎牙投屏失败:/AVTransport/action 原是空 200(连 SOAP 应答都没有);服务器原本不读 POST body,一并补齐;owner 虎牙复测成功(含超清):castGetStatus 记录到 tx.flv.huya.com 超清流 playState=playing、进度推进 |

| C-CAST-03 | 虎牙投屏画质阶梯(casturl.js):attempt0=HLS+ratio=8000(蓝光)→ attempt1=HLS+原档 → attempt2+=原 FLV;超上限 404/403 触发重试自然降档;非虎牙 URL 任何 attempt 都不动 | 🤖 verify.sh L2 (`tools/test-casturl.mjs`, 17 断言) + 📜 真机 E2E(重放真实投屏:attempt0 实际以 ratio=8000 HLS 起播,失败自动降 2000) | 2026-07-12 owner"画质跟不上":实测 **ratio 不在 wsSecret 签名内**(同签名 2000→8000 分片码率 3 倍,10000→404/20000→403);另 webOS FLV demux 流级不可靠(MEDIA_ERR 4)故 HLS 优先;虎牙官方收端协议无公开逆向资料,DIDL 元数据仅标题(全量捕获过),不追 |
| C-CMT-03 | 评论竖栏(与直播聊天同构):入口从底部 tab 移到**控制栏「评论 · N」按钮**(底部 tab 只留 相关推荐/UP主投稿/选集 三个网格);打开时视频缩到 1500×844 靠上、右侧 420px 栏、下方 236px 放标题/UP主/赞币藏(不留黑边);栏内 ↑↓ 换焦点(蓝框)、OK 展开楼中楼、返回先关栏并把焦点还给评论按钮、视频回 1920 | 📜 dev+Playwright(BV1xx411c7Xg):按钮出现在控制栏、开栏后 videoW=1500/railLeft=1500/header「评论 · 2.6万」/20 卡、↑↓ 焦点 0→1→2、OK 楼中楼 3→10、Esc 关栏 videoW=1920 且焦点回按钮;信息条 top=844 h=236 | owner: "为什么聊天设计成竖着的区域,而评论不这么做" —— 一致性 + 1920 宽单列行太长难读;**踩坑**:pressControl 在 loadComments 之前定义→TDZ 白屏(与 applySpeed 同类,用 ref 解);批量改 JSX 缩进后 focusArea 样式替换静默失配→焦点框不渲染,必须逐项断言 |
| C-DEV-02 | **模拟器全量功能套件** `tools/test-sim.mjs`(27 断言):首页网格/滚动几何(留边)/侧栏循环/分区/搜索/设置行/点播(播放·控制栏·评论竖栏·楼中楼·分层返回)/直播(播放·控制栏·画质阶梯·聊天栏默认关·分层返回)/运行时零异常。接入 `verify.sh --sim`:自动拉起 dev-service + vite,跑完**自动停掉**(dev-service 会以「我的小电视」广播 SSDP,留着会和真电视重名) | 🤖 `bash tools/verify.sh --no-tv --sim` → 27 passed / 0 failed | owner 2026-08-02 "可以开始模拟器全量测试了吧"。**首次跑直播全红是测试串台**:没先退出点播播放器就开直播,两个播放器同时挂载,`.player-btn` 查到的是点播那条(640×480 正是老测试视频的分辨率)—— 套件现已先断言"已离开点播播放器" |
| C-DEV-01 | **模拟器 = 真机同一条代码路径**:`tools/dev-service.mjs` 用 Node-8 测试架的同一个 webos-service stub 加载**真实的 service.js**,把它注册的 14 个 Luna 方法经 HTTP(`/luna/<method>`)与 WS(`/luna-sub/<method>`)桥给 dev 浏览器;client.js 在无 PalmServiceBridge 时优先走桥(不可用则回退旧代理)。媒体地址统一为 `mediaProxyBase()`:真机与 dev 都走服务的本地代理 :7654 | 📜 dev 实测流量分布:**:9528 API 41 次(真服务)+ :7654 媒体 44 次(服务本地代理)**,旧代理仅 1 次;getDiagnostics 返回 loggedIn/buvid/danmakuModule 全真;视频正常播放 | owner 2026-08-02 "可以实现模拟器和真机一个效果吗"。**收益**:API/cookie/WBI/风控指纹/弹幕/投屏全部与真机同码;dev-service 还会起 SSDP+DLNA 接收端,手机可直接投屏到 Mac 调试。**仍不可消除**:老 Chromium 运行时怪癖、硬件解码与性能、倍速的 luna 通路 |
| 注意 | dev-service 在 Mac 上会以「我的小电视」名义广播 SSDP —— **和真电视同名**,手机投屏列表会出现两个。调试完请停掉该进程 | — | 2026-08-02 |
| C-LIVE-04 | **直播可在模拟器里全链路验证**(不必抢真机):dev 浏览器不支持原生 HLS → 仅 DEV 分支挂 hls.js(生产构建不含该依赖,电视仍原生管线);弹幕/互动 → Mac 代理复用**电视服务同一份** `danmaku.js` 中继经 WebSocket 桥给浏览器;dev 的 buvid3 指纹写进代理 cookie 罐(否则 getDanmuInfo 恒 -352 拿不到聊天 token) | 📜 dev 实测(真实房间 3683436):视频 1920×1080 播放中、token code=0、互动事件 online×6/watched/enter 到达、聊天栏显示「👀 2028 · 在线 27」 | owner 2026-08-02 "直播为什么测不了,解决一下";**关键设计**:dev 与真机跑同一份解包/解析代码,避免"模拟器过、真机挂" |
| C-LIVE-05 | 聊天栏可关且在返回链上:控制栏「聊天 开/关」OK 切换并持久化(默认关);返回键三层 —— 控制栏 → 聊天栏 → 退出直播间 | 📜 dev 实测:切换后 rail 消失/videoW 回 1920/liveInteract=false;返回三下依次为 收控制栏(栏还在)→ 只关聊天栏(仍在房内)→ 退出 | owner 问"聊天栏可以关闭吗"时发现返回链漏了聊天栏:原来第二下直接退房,与点播评论竖栏不一致 |
| C-LIVE-02 | 直播控制栏 + 画质切换(#18):↑ 唤出控制栏(弹幕/画质/互动),画质按钮显示**当前档位名**(原画/蓝光/超清,取自 getRoomPlayInfo 的 accept_qn + g_qn_desc);选档=带 qn 重连(直播地址按画质签发)并落盘 liveQn,下次进直播间自动用;返回分层 画质面板→控制栏→退出;投屏(directUrl)无档位不显示 | 📜 dev+Playwright(真实房间 3683436):↑ 出栏 btns=["弹幕 开","蓝光","互动 关"]、右移聚焦画质、OK 弹出["原画","蓝光","超清"]、Esc×3 逐层退出;真机验证挂 verify_when_free 守望 | 2026-07-25 issue #18(JackZhan233)"直播加个切换画质";owner 追加"直播没有控制台" |
| C-LIVE-03 | 直播互动展示 + **默认关**:服务端中继扩展转发 SEND_GIFT/SUPER_CHAT/GUARD_BUY/INTERACT_WORD/WATCHED_CHANGE/LIKE_INFO_V3/ONLINE_RANK(danmaku 字符串保持旧契约,新事件走 `event` 字段=老 app 自动忽略);礼物/SC/上舰/新关注右下角滚动(≤8 条),观看/点赞/在线数进信息栏;**互动浮层默认关闭**,控制栏「互动」键开关并持久化 liveInteract | 📜 dev:干净配置首开=「互动 关」且无浮层;OK 切开→liveInteract=true;再 OK 关→false;🤖 danmaku.js/service.js acorn ES2017 门禁(Node 8) | owner: "影响观看体验的部分就不要了,或者可以开关" —— 浮层默认不打扰,想看时一键开 |
| C-LIVE-01 | 直播/投屏断流自愈(LivePlayerPage):media-error/意外 ended/8s 停滞 watchdog → 自动重连 ≤5 次(1-4s 递增退避,B站直播每次**重取新签名地址**),恢复后重试预算归零;极限后诚实上报 error;全程 __liveDiag 痕迹 | 📜 dev Playwright(Chrome 不能原生 HLS → 必触发):connect:0→media-error→…→connect:5→gave-up 完整链路 | 2026-07-11 owner 报虎牙投屏"有断的情况…黑屏":直播路径原本零恢复零日志,断=永久黑屏 |

## API 存活(B站接口会下线!)

| ID | Case | 门禁 | 佐证 |
|---|---|---|---|
| C-API-01 | 分区页有内容(newlist 接口) | 🤖 test-ui(分区 loads content) | **门禁抓到真事故**:dynamic/region 被 B站 下线(-404 全 rid),线上分区页空了一段时间(v1.2.8 修) |
| C-API-02 | 核心 API 集成(登录态/推荐/播放/直播/搜索/番剧) | 📜 `node tools/test-e2e.mjs`(需 proxy) | 长期使用的 API 回归 |

## 已知 flaky(不作为发布阻塞,但每次都要人工判断)

**2026-07-10 大翻案**:上面沉淀过的"flaky 四件套"(update-check ×2、我的徽标、
danmaku layer)根因找到了,根本不是时序——**test-ui 的侧栏索引表 NAV 是硬编码的,
收藏加入侧栏后全体漂移**:goto('settings') 落在搜索页(cards=0)、goto('config')
落在我的页(找不到"检查更新"行);连 Search 的 ✅ 都是假阳性(goto('search') 落在
收藏页,恰好也有卡片)。修复:侧栏按图标(🏠🔥📡…)运行时动态定位,永不再漂;
danmaku 断言改为设置感知(测试前强开、测后还原用户偏好);徽标断言直接 waitFor
徽标本体(20s)。修后 **26/26 全绿 0 warn**(历史首次)。

**教训(比 case 本身值钱)**:harness 断言失败先怀疑 harness 与被测系统的**结构
契约**(导航索引、选择器、持久化设置、**界面语言**——2026-07-11 owner 把电视切到
西语,4 条中文文案断言集体假阴;修法:套件开跑强制 zh、跑完恢复用户语言),
"时序脆弱"是最后的解释,不是第一个。
连续多次"人工复核为假阴"本身就是根因未除的信号 —— flaky 清单里的条目每再触发一次,
必须往根因多挖一层,而不是再盖一个"人工复核通过"章。

当前仍在观察名单:(空 —— 修复后首轮全绿,出现新失败先按上面教训挖根因)

---

| C-UI-07 | 设置页交互规范:>2 选项的行(每行视频/弹幕字号/字幕字号/CDN/语言)= 弹层列表(✓ 当前、悬停/点击、背景取消),布尔行(弹幕)= 开关控件;创作声明(argue_info:AI/剧情演绎/个人观点)显示在播放器元信息行,非中文界面走 titleMT | 📜 真机(owner 西语界面实际使用中开出 'Ruta CDN/Auto✓' 弹层)+ dev 浏览器('桃姐恋爱 · 2026/7/9 ⚠️ 个人观点,仅供参考') | 2026-07-11 owner 两项需求;argue_msg 字段经真实 API 探测确认(3 视频中 2 个带) |

| C-LATER-01 | **稍后再看端到端**:播放器控制栏「稍后再看」OK 加入(按钮翻成「已稍后再看」)→「我的」页 tab 行出现「观看历史 / 稍后再看」→ 切过去能看到刚加的视频 → 长按 OK 从列表移除。写操作**净零**:测什么加什么、加完自己删掉,跑完审计账号只剩 owner 原有条目 | 🤖 `bash tools/verify.sh --no-tv --sim`(35 断言里 6 条) | issue #19(coolyzp 2026-07-29)。移除前**必须断言卡片身份含夹具标题**再长按 —— 写操作安全线,别把 owner 真存的东西按掉 |
| C-LATER-02 | 长按是焦点系统的**通用能力**而非卡片私有:`useFocusable({onLongPress})` 传了才启用(OK 改为松开触发 + 800ms 阈值 + `.holding` 进度条),没传的项时序一个字节不变(仍 keydown 即触发)。焦点被移走要中断长按,否则松手会误触到别的卡片 | 🤖 同上;回归看点:首页/搜索/设置/播放器控制栏的 OK 全部照旧(35/35 全绿) | 播放器三连的长按是按钮私有实现,卡片要长按只能重做一遍 —— 与其复制不如上提到焦点层 |
| C-SIM-01 | **直播夹具不许写死房间号**:套件运行时从推荐列表挑一个 `live_status===1` 的房间;一个都挑不到就 warn 跳过直播段,不记失败 | 🤖 `tools/test-sim.mjs` 的 `pickLiveRoom()` | 2026-08-06:写死的 3683436 下播(live_status=0),直播段连挂 4 条,全是环境不是代码。**没有直播源可测是环境事实,不该记成代码缺陷**;顺带把画质阶梯断言从 `>=2` 放宽到 `>=1`(单档「原画」房间合法) |

| C-LATER-03 | **写操作的身份断言必须读"被聚焦的那个元素"**,不是列表第 0 个。真机套件加了 `focusedCard` 字段,长按前先把焦点走到目标卡上、回读焦点卡再断言;焦点走不到就直接放弃长按 | 🤖 `node tools/test-ui.mjs` 的 [稍后再看] 段(7 条);模拟器套件同步改成回读 `.video-card.focused` | **2026-08-06 真删了 owner 的收藏**:焦点在第 2 个 chip 上按「下」落到第 2 张卡(owner 的 UFC),而断言读的是第 1 张(测试刚加的),于是"身份核对通过"→ 长按打在别人身上。安全线写着"同步骤断言视频身份",漏的是"同一个元素"这半句 —— 已按 API 恢复原状并复核 |

| C-TRI-02 | **三连后三项都要点亮**:三连接口返回的 `data.{like,coin,fav}` 是"这次做了什么",不是"最终什么状态"。之前已赞已投的视频只回 `fav:true`,老代码 OR 进去就只有收藏变色。纯函数 `app/src/player/tripleState.js` + 校准只许**往上合并**(不许把刚写成功的按回去) | 🤖 `node tools/test-triplestate.mjs`(10 条,已进 verify.sh)。**正对照**:旧逻辑跑同一场景得 `{liked:false,coined:0,faved:true}`,与 owner 描述逐字吻合 | owner 2026-08-09「一键三连之后,只有收藏的数字的颜色变了」。顺带实测排除了两个假设:relation 读写**立即一致**(不是服务端延迟);字段名是 `favorite`/`coin`(枚数)不是 `fav` |
| C-MENU-01 | **卡片长按 = 弹菜单,不是直接执行**:任意列表页(首页/分区/搜索/收藏/稍后再看)+ 播放器底部相关推荐,长按 OK 都弹同一个菜单;菜单只打开不改数据;选「移除」才真删。菜单键盘走 **window 捕获阶段**,不抢 `setCustomKeyHandler`(单槽,播放器占着) | 🤖 test-sim.mjs:「Long-press opens the card menu (not an instant delete)」「Nothing is deleted just by opening the menu」「首页卡片长按也弹菜单」「长按不会误触发播放」 | owner 2026-08-09「长按有菜单 可以添加稍后」+「在稍后观看里,长按列表里视频不要删除,而是弹出菜单然后选择删除」 |
| C-LATER-04 | **tab 不许被返回键顺手切走**:「我的」页进稍后再看 → 下进网格 → 上回来,tab 仍是稍后再看,且焦点落在**当前 tab 的 chip** 上;chip 选中态用粉底+左粉条,离焦也一眼可辨 | 🤖 test-sim.mjs 两条:no tab reset / focus lands on the active chip | owner 2026-08-09 报的 bug:网格第 0 列往上落到 `content-0-0` = 观看历史,"选中即切换"把 tab 切走了 |
| C-LATER-05 | **稍后再看按列表连播**(对齐官方):从列表点开哪个就从哪个起播,播完自动下一个;设置项「看完移出稍后再看」默认关,只对**从稍后再看点开**的视频生效 | 🤖 test-sim.mjs:设置行存在;连播复用收藏夹 playlist 机制(C-PLAY 系列已覆盖) | owner 2026-08-09「官方app行为里,稍后观看会按照列表来一个一个播放吗?可以对齐」——查证官方确实连播 |
| C-UI-08 | **禁 `inset` 简写**(Chrome 87+,电视是 68/79):写了它固定定位的遮罩会塌成 0 尺寸,看着像"菜单没有背景遮罩" | 🤖 verify.sh 静态门禁 `no inset shorthand` | 2026-08-09 卡片菜单遮罩就是这么写的,进真机前被门禁拦下;`App.jsx` 里原有的一处同样问题一并修 |

| C-MENU-02 | **删掉焦点所在的卡之后,焦点必须有着落**:菜单移除的正是被聚焦那张,卡一卸载 `currentFocusId` 就指向不存在的元素,电视上表现为"遥控器突然没反应"。移完把焦点安置到下一张卡;列表空了就退回当前 tab 的 chip | 🤖 `node tools/test-ui.mjs`:「返回时焦点落在当前 tab 的 chip 上」——这条真机跑出来是红的,才发现焦点丢了 | 2026-08-09 真机回归抓到。模拟器那轮没抓到:sim 里删完还剩别的卡,焦点恰好有地方落 |

| C-MENU-03 | **长按弹出的菜单必须先"解除保险"**:菜单是按住 OK 800ms 弹出来的,弹出时手还按着,遥控器连发 keydown 会立刻把第一项确认掉。必须先收到一次 **keyup** 才接受确认;松手本身也不算确认,要再按一次 | 🤖 test-sim.mjs 两条:「按住不放:菜单弹出但不会自己确认」「松手本身也不算确认」;三段式实测(按住2s→弹出未确认 / 松手→无事 / 再按→执行) | owner 2026-08-09「不能一直长按就可以点击吧,得再按一次」。**修之前实测按住 2 秒就真把视频加进了列表**(误加那条已按 API 清掉) |
| C-UI-09 | **不许把 v1.6.0 的设计色提前混进来**:方向 C 的粉 `#fb7299` 属于 v1.6.0 设计三期,当前版本一律用现有主色 `#00a1d6`。新增控件(长按进度条/chip 选中态/菜单焦点行)都必须跟现有配色一致 | 📜 `grep -n fb7299 app/src/styles.css` 只应剩 4 处历史用法:已赞已投已藏、三连进度环、大会员标、直播中角标 | owner 2026-08-09「没说现在就换成粉色啊。先颜色统一啊」—— 我在做稍后再看时顺手用了新方向的粉,属于夹带 |

| C-UI-10 | **焦点态必须写进 className**:焦点系统是直接改 `classList` 加 `.focused` 的(零重渲染),组件一旦因别的原因重渲染,React 就会用新的 className 字符串把 `.focused` 覆盖掉。凡是"会随状态重渲染 + 又要显示焦点"的元素(TabChip / FolderChip),都要把 `useFocusable` 返回的 `isFocused` 拼进 className | 🤖 test-sim.mjs:「选中的 tab 是实心蓝,且焦点态没被重渲染擦掉」(断计算样式 `rgb(0, 161, 214)`) | owner 2026-08-09「点我的 按右,再按右 怎么按钮的颜色不一致呢」。实测:按右两下后第二个 chip 只剩 `fav-chip-active`,`focused` 被切 tab 的重渲染擦掉,于是显示半透明底 |
| C-SIM-02 | **起播断言不许用固定 sleep**:改轮询(最多 25s)。固定 9s 在 2026-08-09 连挂两轮,查下来视频其实在播,只是要 10-12s 才起来 —— 定时假设随网速漂移,和写死直播房间号是同一类夹具缺陷 | 🤖 test-sim.mjs 的 `Video plays` 轮询实现 | 排查记录:playurl 接口返回 code=0 且有 dash,浏览器里 +12s 时 t=20.2s 正常播放 |

| C-DIAG-01 | **诊断探针必须走和生产完全相同的链路**:playurl 探针原来用不签名的 `apiFetch`,而播放器用 `wbiFetch`(带 WBI 签名)。在被风控盯上的网络里,不签名的请求比真实取流更容易被拦 → 诊断报红但视频其实能放。另外风控码要翻成人话(-351/-352 → "常见于海外 IP:试试登录或换 CDN 线路") | 📜 真机诊断面板五项全绿(`取流 playurl — code=0`);排查记录:同一 URL 在无 cookie / 只带 buvid / 已登录三种状态下均返回 code=0,证明签名与登录都不是分歧点,分歧在探针自身 | issue #20(123david372,2026-08-09)贴的诊断只有 playurl 一条红。**"探针比生产链路脆弱 = 假警报",和"测试夹具必须贴合生产"是同一条原则** |

| C-UI-11 | **界面字号**(issue #22):设置页「界面字号」标准/大/特大 → `--ui-scale` 全局倍数,所有 font-size 走 `calc(基准 * var(--ui-scale))`;重启后仍生效(App 挂载时回写)。弹幕/字幕不受影响(它们的字号是组件内联设的,且各有独立选项)。**风险点不是字变大,是放大后网格滚动会不会裁切** | 🤖 test-sim.mjs 5 条:设置行存在 / 字号确实放大(27.5px)/ 侧栏不溢出 / **特大档深行卡片完整可见** / **特大档回顶不裁切** | issue #22(lesswest,2026-08-10)。卡片变高后仍正常,靠的是网格滚动读真实 `offsetTop`(2026-07 那次修复) |
| C-SIM-03 | **真机套件必须能从"app 已退出"中自愈**:套件的 Back 链有时会退出 app,之后每个 `goto()` 都报 `icon not in sidebar []` —— 一轮 10 条全红,看着像功能全挂,其实只是没 app 了。现在侧栏空时先 reload,还空就用 luna 重新拉起 | 🤖 `tools/test-ui.mjs` 的 `goto()` 自愈;实测日志出现「(app 已退出,重新拉起…)」后继续跑完 36 条 | 2026-08-16 连续三轮结果 37/32/21,排查后确认是 app 退出的连锁误报,不是回归 |
| C-SIM-04 | **单个直播间打不开不算功能回归**:直播列表里混着轮播/刚下播/付费房间。真机套件改为最多试 3 个房间,全都起不来才判失败 | 🤖 test-ui.mjs 直播段(输出会标明"第几个房间") | 与 C-SIM-01(模拟器不许写死房间号)同源 |

| C-ERR-01 | **接口错误码必须翻成用户能照做的话**,且播放器与诊断面板**共用一份映射**(`app/src/utils/apiHint.js`):-351/-352 → 「风控拦截 · **登录后通常可解决**;海外可换 CDN 线路」;-10403 地区;-404 失效;-403 权限。取流被拒时播放器直接显示这句,不再只给「视频加载失败」 | 🤖 `node tools/test-apihint.mjs`(8 条,已进 verify.sh) | issue #20 与 #23 两位用户贴的诊断都只有 `playurl code=-351`,而播放器只说"加载失败"——不知道是风控,更不知道登录能解决。**排查中实测排除了两个假设**:未登录 vs 已登录、buvid 未激活 vs 已激活(ExClimbWuzhi),在未被标记的 IP 上全部返回 code=0,说明触发点在网络侧 |

| C-ERR-02 | **取流失败要给"说得清的原因 + 能按下去的出路"**:① 提示按登录状态分流 —— 已登录还被拦 = 多半是**账号**被风控(建议换账号验证),未登录才劝登录;② 错误页放「去网络诊断」按钮,OK 直达设置页并**自动展开**诊断面板。该分支必须放在播放器按键处理器**最前面**(放后面会被 `focusArea==='none'` 的"OK 呼出控制条"吃掉) | 🤖 test-sim.mjs 4 条:拦截 dev 桥把 playurl 强制成 -351 → 断言提示文案/按钮存在/OK 后退出播放器且诊断展开 | issue #23:用户回复「换了其他账号就可以正常播放」——**账号级风控**。而当时的提示在劝他"登录一下试试",正好指反方向 |
| C-ERR-03 | **view 被风控拦(-412)时 pagelist 兜底**:B站 对海外匿名把 `/x/web-interface/view` 整个拦了(HTTP 412/code=-412),但 pagelist/playurl 都通。view 只是取 cid 的路径,被拦时用 pagelist 补 cid+分P,标题/UP 用卡片数据顶上,播放照常;兜底也失败才报 -412 对症提示 | 🤖 test-sim.mjs:置 `bili_test_view412` 强制走兜底分支,断言视频照样播且无错误屏 | issue #25(v1.7.0 · webOS 6 · 海外未登录)。诊断原文案 `playurl view code=-412` 有误导:挂的是 view,取流根本没跑 —— 探针已拆成独立的「视频信息 view」行 |
| C-SIM-05 | 真机套件总超时从 5 分钟提到 10 分钟:直播段重试 3 个房间 + 稍后再看端到端之后跑不完,会在中途把整轮判失败 | 🤖 `tools/test-ui.mjs` 末尾常量 | 2026-08-21 一轮跑到第 9 条就 "overall timeout" |

| C-LIVE-06 | **直播解码失败必须降档**:B站 房间原本**完全没有降档** —— variant 阶梯只对投屏 `directUrl` 生效,B站 房间每次重试都用同一个 qn 重取,解不了就永久黑屏。现在 `media-error code 3`(MEDIA_ERR_DECODE)按 accept_qn 从高到低退一档;网络错(2)/格式错(4)不降档,交回重试;退让不写进用户设置 | 🤖 `node tools/test-liveqn.mjs`(11 条,已进 verify.sh)。**现场证据**:CDP 抓到 `connect → media-error{code:3} → retry → media-error{code:3}` 死循环 | owner 2026-08-22「直播黑屏了」。排查顺序值得记:先怀疑取流(m3u8 200、分片 200 均正常)→ 再看播放器日志才定位到解码。**纯函数覆盖是因为这条路没法按需复现** —— 要正好碰上一个本机解不了的档位 |
| C-LIVE-07 | **直播的上/下键与点播一致**:无浮层时上、下**都**呼出控制条(原来只有上键,按下去像没反应);**聊天栏打开即有历史**(进房先拉 `dM/gethistory` 铺最近 20 条,再接实时流;只在栏为空时铺,避免与实时消息重复) | 🤖 test-sim.mjs 两条:「直播:按「下」也能呼出控制栏」「聊天栏打开即有历史消息」(实测 16 行) | owner 2026-08-22「按上来呼出控制区?但是按下为什么不会出?跟普通视频体验不一样」「每次都是实时清屏相当于」 |

| C-SIM-06 | **焦点为 null 时 `goto()` 要能重新锚定**:页面切换时焦点元素随之卸载,`currentFocusId` 变 null;而方向键在没有焦点时被按键处理器直接 return —— 按左键永远救不回来,表现为 `stuck at sidebar row null`。现在先按 Back(App 会把焦点送回侧栏),仍不行就直接点第一个侧栏项 | 🤖 `tools/test-ui.mjs` 的 `goto()`;2026-08-23 发版门禁上连挂两条,加了锚定后 37/0 | 与 C-SIM-03(app 退出自愈)同源:**套件必须能从"焦点/进程丢失"里自己爬起来**,否则一次环境抖动就报一片假回归 |

| C-UI-12 | **「已关注」标不能漏**:关注列表要拉到拉完为止(原来只拉 5 页 = 250 个就停,并错误注释成"web 接口上限 250";实测本人账号 pn=6/7/8 都正常返回,共 370 个),并把 mid 统一成数字后再查表(类型失配会静默漏标)。冷启动先用本地缓存显示、后台再刷新 | 🤖 test-sim.mjs:**判据必然为真** —— 「关注」页里的 UP 按定义全部已关注,所以每张卡都该有标(实测 20/20,本地缓存 370 个) | owner 2026-08-31「有些关注了的 up 主在列表页上没有关注标,有的有 有的没有」——第 251 个之后的 UP 永远没标 |
| C-UI-13 | **评论数在打开评论之前就要显示**:视频信息里本来就带 `stat.reply`,用它给评论按钮打底,不要等用户点开评论、加载完第一页才有数字 | 🤖 test-sim.mjs:呼出控制条(未点开评论)后断言按钮文案匹配 `/评论\s*·/`,实测「评论 · 2.7万」 | owner 2026-08-31「评论 在没有打开之前 评论的数量不会展示 这样不够友好」。第一版把赋值写在了番剧/UGC 合流之后的作用域外(`d is not defined`),整个播放器崩到错误页 —— 改动播放器后必须先跑 sim 再上真机 |
| C-UI-14 | **控制栏首尾循环**:焦点在第一个(暂停)按左 → 跳到最后一个(评论);在最后一个按右 → 回到第一个。和侧栏的上下循环一致 | 🤖 test-sim.mjs:暂停 →(左)评论 →(右)暂停;真机同样通过 | owner 2026-08-31「光标在 暂停 上时 按左 也可以来到最后一个 评论按钮上」——一行十个按钮,不循环要按九下 |
| C-CDN-01 | **MPD 末尾无条件带兜底镜像**(cosov + estgoss 的换 host 副本):B站 给海外用户的主备常常全是同一家(Akamai),全挂 Shaka 就没得滑。签名 `upsig` 不含 host,换到任何 `*.bilivideo.com` 镜像都有效(LA/国内直连都验过) | 🤖 test-sim.mjs:读 `window.__lastMpd` 断言 BaseURL 含 mirrorcosov 与 estgoss | issue #29:接口全通、Akamai 节点 socket hang up。同时查出「海外 Akamai」线路选项从上线起就是 403(Akamai 要自己的 hdnts token,换 host 必挂)→ 已下架,换成腾讯云海外/阿里云海外 |
| C-CDN-02 | **主 CDN 挂了自愈**:请求过滤器改写**每一个** URI 走代理(以前只改 uris[0],备用 URL 被浏览器直连 = 失败转移形同虚设);同一 host 60s 内两次失败拉黑 5 分钟,过滤器直接跳过;代理 502 带 CORS 头让 Shaka 看得到真实状态 | 🤖 test-sim.mjs:钩子 `bili_test_badcdn` 把必挂 host 塞到 BaseURL 最前,断言视频照样往前走且 `__cdnBanned()` 含该 host(实测 4.9s 拉黑起播) | 第一版断言"15s 内 currentTime>1"误报:前一条用例把进度存在片尾,续播落在结尾。**播放类断言要先把进度拨到确定位置** |
| C-DIAG-02 | **诊断「CDN 测速」**:探针视频用推荐流里的热门长视频(≥5 分钟)而不是 av2 —— av2 在边缘节点是冷的,首次触碰要回源,8s 都不够,真机上把通的镜像报成「超时」;文件又小得只剩 64KB 的并发块,比值全是噪声。热门视频边缘有缓存、文件够大,测的才是线路本身。可达探针预算 15s。在能连上的镜像上,先单连接拉一块(≤2MB,10s 预算),再在另一偏移拆 4 个子块并发拉,报两个吞吐和比值。目的:替我们在真实海外线路上验证"分块并发拉流"(线程撕裂者那套)有没有用 —— LA 观测点是负收益(单连接 ≥ 4 并发),但欧洲/东南亚家庭宽带可能按连接限速,没观测点就让用户的诊断报告来测;比值 ≥3 的报告多了再做代理层分块拉取 | 🤖 test-sim.mjs:重跑一轮真实网络诊断,轮询「CDN 测速」行匹配 `单连接(1x) x MB/s · 4 并发(4x) y MB/s`(带 ASCII 标记是因为扫码报告体会剥掉 CJK,只留 `(1x) … (4x) … (xR)` 也能读) | 首版断言放在 playurl 被 mock 失败的那轮诊断后面,永远拿不到测速行 —— **依赖真实网络的行要在 unroute 之后重跑一轮再断言**。代理 502/206 都要带 `Access-Control-Expose-Headers: Content-Range`,否则页面拿不到文件总长选不了偏移 |
| C-UI-15 | **播放结束后**提供自动连播 / 播完停止 / 单集循环；旧 `autoplayNext=false` 迁移为停止，覆盖收藏、稍后再看、分 P、合集、跨页与加载失败。循环失败停留播放器；异步分页返回时复查模式/存活状态；看完移出稍后再看每次打开最多一次 | 🤖 `tools/test-playback-end.mjs` 运行真实 React 播放器，以受控 API / 解码器验证；`tools/test-playback-end-tv.mjs` 使用真实媒体原生 ended、遥控器与设置持久化 | #41 / PR #42：v2.2.0 同一浏览器测试 **1/6 通过、5/6 失败**，收藏/稍后再看/分 P/合集/跨页在关闭连播后实际加载了下一条；修复后证据见本次回归记录。不能把“关闭连播”隐式改成循环 |

## 全量回归记录

| 日期 | 范围 | 结果 |
|---|---|---|
| 2026-08-06 | verify.sh --full(六层 + 真机 UI smoke)+ 模拟器全量 test-sim.mjs | 真机 **33 passed / 0 failed / 1 warned**(warn=直播间没人发弹幕);模拟器 **35 passed / 0 failed**。过程中真机跑出一次**误删 owner 稍后再看条目**(见 C-LATER-03),已恢复并修根因,重跑净零 |
| 2026-08-23 | v1.6.3 发版门禁:verify.sh --full(六层)+ 模拟器 58 条 + 真机 37 条 | 模拟器 **58/58**,真机 **37/0/1 warn**。门禁首轮因焦点 null 挂 2 条,补 goto 重新锚定后全绿(C-SIM-06) |
| 2026-08-16 | verify.sh --full(六层)+ 模拟器 50 条 + 真机 37 条 | 模拟器 **50/50**,真机 **37/0/1 warn**。本轮修了三个夹具缺陷(app 退出自愈、直播间重试、起播轮询),避免把环境问题误判成回归 |
| 2026-08-09 | verify.sh --full(六层 + 真机 UI smoke 37 条)+ 模拟器全量 42 条 | 真机 **37 passed / 0 failed / 1 warned**(warn=直播间没人发弹幕);模拟器 **42/42**。真机抓到两个模拟器没抓到的:① 真机套件里长按断言还是旧的(直接删),暴露我改了 sim 忘了改真机;② **移除后焦点丢失**(sim 里删完还剩卡,焦点恰好有处可落)。测后审计稍后再看净零 |
| 2026-07-11 | verify.sh --full(六层+UI smoke 26/26)+ 📜 真机:C-FOCUS-02(1268↔317)、C-PLAY-03(t=2503 续播)、C-SUB-02(面板全流程+联动隐藏+字幕层保留)、C-PTR-01(悬停/点击/进度条 1265/2526≈50%)、C-SUB-04+C-I18N-07(en 字幕 26 样本 0 中文)、C-DM-01(35 条 0 纯中文)、C-UI-05(我的页 刚刚/1分钟前)、C-UI-06(行当次翻转)、C-I18N-02(弹层开/勾/Back 取消零刷新) | **全部 PASS**;过程中两次踩跨调用超时假阴(单会话重跑即过,纪律再次生效);电视终态=用户原设(zh/弹幕关/字幕关) |

## 追加规范

新 case 必须包含:**做什么、怎么跑(命令/脚本)、佐证(抓过什么真 bug 或正对照记录)**。
只写"应该没问题"的 case 不收。定期把 📜 升级为 🤖(进 verify.sh)。

## 2026-09-06 电视 UX 回归

浏览器命令：`bash tools/verify.sh --no-tv --ux`；单独运行：`npm run test:ux`（Vite 已启动）。
真机命令：`npm run test:ux:tv`。旧版从 `0ee48bd` 独立导出，使用同一 Playwright 输入管线和夹具；不覆盖工作区。

| Case | 行为 | 验证与事实佐证 |
| --- | --- | --- |
| C-UX-01 | Back / 左键回侧栏不改变列表偏移；右键恢复原卡片；OK 保留主动刷新功能 | 浏览器旧版右键回首卡、新版恢复原卡；旧版 OK 刷新本来就通过。真机返回侧栏前后均 `translateY(-999px)`，右键回 `content-3-1`；确认刷新回 `content-0-0` |
| C-UX-02 | 初始和慢请求期间有可操作焦点；过期请求不抢走新页面焦点 | 延迟首屏 1.7s，旧版 700ms 无焦点，方向键无效；新版侧栏可继续操作。真机首轮还抓到刷新后焦点被旧卡片卸载带走，刷新版本重建后复验通过 |
| C-UX-03 | 悬停不滚动；滚轮按浏览位置移动，包括目标卡片已被悬停高亮时 | 旧版将指针移至底部导致 transform 变化；新版保持不变。增加轮动已高亮行及底边向上滚动的受信输入测试 |
| C-UX-04 | 搜索保留退格/光标编辑，最新查询胜出，失败可重试 | 旧版 `abc` 按 Backspace 无法删除；新旧请求乱序时旧版结果被旧关键词覆盖，新版保留新搜索。`route.abort()` 验证独立错误状态 |
| C-UX-05 | 经过未登录栏目不弹登录；登录弹层隔离方向键及滚轮，能取消/重试 | 旧版侧栏经过关注直接打开登录；旧版登录层按键会改变背景焦点。相同夹具中新版不再触发，扫码接口失败可重试、Back 可关闭 |
| C-UX-06 | 收藏夹空响应停止加载；旧文件夹响应不覆盖新文件夹；上移保持选中的收藏夹 | 旧版空收藏夹接口后一直 loading，旧请求返回后覆盖当前内容，上移会切换收藏夹；新版对应场景通过 |
| C-UX-07 | 收藏页最后一排完整可见，滚动上限扣除选择器高度 | 4 列、1.25 字号、30 条数据：旧版末卡 y=795.41、height=349.69，底部=1145.09，超出 1080 约 65px；新版相同脚本末卡完全可见 |
| C-UX-08 | 从深列表进入播放再退出，恢复同一卡片与偏移 | 真机单 CDP 会话：从 `content-10-0` 启播达到 `readyState=4`，退出后回相同卡片及偏移；作为 C-UX-01/02 焦点生命周期变更的回归保护 |

浏览器套件另覆盖模块加载取消、失败重试恢复、快速侧栏经过和三语大字号截图。截图不能用 DOM rect 代替，已检查实际电视首页与深网格截图。

## 2026-09-06 内容画廊重设计

命令：`npm run test:ux`（Vite 启动后）；`npm run test:ux:tv`。设计与截图见 [TV-REDESIGN.md](TV-REDESIGN.md)。

| Case | 行为 | 验证与事实佐证 |
| --- | --- | --- |
| C-DS-01 | 图标侧栏覆盖展开，内容区与原卡片位置不变 | 改前快照没有展开状态；新版相同受信输入检查主内容与卡片中心位置，真机展开前后 mainX 相等。Back 保持 `translateY(-1452px)`，Right 回 `content-3-2` |
| C-DS-02 | 侧栏展开后底部焦点仍可见 | 开发中实测特大字号：设置按钮 bottom=982，导航 viewport.bottom=896，遮住 86px；展开后再次按新视口校准滚动，浏览器与电视均通过 |
| C-DS-03 | 继续观看过滤已结束内容，正确连接推荐和原始进度 | 改前快照无入口；新版 5 条历史中仅保留 3 条未结束记录。真机 103 秒记录实际从 103.0 秒启动，退出后恢复 `content--1-0` |
| C-DS-04 | 迟到或失败的历史不打断推荐；大字号双列仍完整显示焦点卡片 | 延迟历史 1.8s，先下移到深行，再收到历史，焦点与屏幕 Y 保持；`route.abort()` 后推荐仍可操作。两列 1.25 字号检查首卡、深卡与续播/侧栏之间恢复 |
| C-DS-05 | 搜索热榜和历史用左右键连通，确认执行正确搜索 | 改前相同右键停在 `content-1-0`；新版到 `content-1-1`，确认返回所选历史关键词的结果。真机两栏与原生输入同时显示 |
| C-DS-06 | 卡片文本不溢出，设置三语大字号可读 | 固定标题槽位与元信息底边检查；zh/en/es 下 1.25 字号，设置没有横向溢出，最后焦点行在可见范围内；截图逐一检查 |
| C-DS-07 | 新播放器控件保持实际播放和退出语义 | 真机从 `content-10-0` 开始播放达到 readyState 4，控件使用共享 SVG，退出后原卡片与偏移一致；播放图像由硬件层合成，CDP 黑背景不作为解码失败依据 |

### 顶部精简与设置字号顺序

- 列表页顶部只保留栏目名，去掉刷新按钮、品牌副标、标语和续播重复说明。LG C4 标准字号实际测量：标题区 179.8px → 62px，内容视口 835.2px → 953px；标题区无按钮。既有 35 个浏览器交互与几何场景通过，包括侧栏确认刷新、返回位置、加载失败重试和三语大字号。
- **C-SET-ORDER**：设置页向下/向上必须严格遵循可见顺序。用户实报跳过字号项再跳回来，发现字幕字号注册为第 5 行、界面字号注册为第 4 行，与 DOM 相反。修复前同一真实键盘测试失败；修复后依次经过弹幕字号、字幕字号、界面字号，反向也一致。
- **C-SET-PICKER**：三个字号入口的选择器标题对应当前行；选择“大”只更新对应设置；再次打开、移动后取消不改变值；关闭后焦点保持原行，向下进入下一行。修复前失败，修复后通过。

运行：`UX_FILTER='settings font rows|font pickers update' npm run test:ux`。真机仅导航检查：`node tools/test-tv-ux-device.mjs --navigation-only`，使用原有 CDP 输入管线，字号选择器只检查取消，不改用户设置。证据见 [compact/browser.json](ux-evidence/2026-09-06-compact/browser.json) 与 [修复前](ux-evidence/2026-09-06-compact/settings-before.json)。


### 紧凑卡片与基线对齐

- **C-CARD-ALIGN**：一行、两行标题混排时，视频卡片的标题顶线、元信息基线及卡片底边一致；继续观看的标题与进度行也必须对齐。第一版取消标题高度后，标准四列元信息相差 27.5px，用户指出不齐。相同浏览器输入和混合标题夹具：改前失败，改后通过。现在统一两行标题槽位、24px 元信息行和 12px 内边距，四列文字区从 164px 收至约 111px，保留原字号。
- **C-CARD-LATE-TITLE**：深行浏览时，前面卡片的异步翻译从一行变两行，当前卡片位置不能被推移。对照版实测向下移动 86.25px；统一标题槽位后，DOM 行位置与焦点屏幕位置保持不变。
- 全套浏览器 **39/39** 通过，包括侧栏 OK 刷新、侧栏往返位置、字号选项顺序、三语大字号和接口失败路径。对齐及迟到标题的修复前对照 **0/2**，见 [browser.json](ux-evidence/2026-09-06-density/browser.json) 与 [alignment-before.json](ux-evidence/2026-09-06-density/alignment-before.json)。

运行：`UX_FILTER='mixed title|late title height|compact cards' npm run test:ux`。

真机导航 **13/13** 通过，前 12 张卡片文字区全部 111px、元信息相对偏移全部 75px，三张续播进度 Y 均为 191.84375；首页可见 8 张封面均正常加载。见 真机截图（本地截图 `ux-evidence/2026-09-06-density/tv-home.png`）、[几何记录](ux-evidence/2026-09-06-density/geometry.json) 和 [device.json](ux-evidence/2026-09-06-density/device.json)。


## 2.0.0 全量回归与新增保护

最终结果、环境与未覆盖边界见 [RELEASE-2.0.0.md](RELEASE-2.0.0.md)。

| Case | 行为与运行方式 | 本轮抓到的真实问题 / 对照 |
| --- | --- | --- |
| C-SET-MATRIX | `npm run test:ux`：通过设置选择器逐一验证 2/3/4 列 × 1/1.12/1.25 字号；刷新后保存；推荐、收藏、我的、搜索均使用对应列数 | 搜索原来写死 4 列，2/3 列对照 0/2；修复后 9 种组合全部通过。真机 `npm run test:settings:tv` 也从选择器设置并重启验证 |
| C-FOCUS-MODALITY | 方向键滚动期间，静止鼠标下方新出现的卡片不能抢走焦点；真正移动鼠标后恢复悬停 | 字号矩阵抓到 6/9 失败：focus=第 8 行而列表滚到第 9 行，焦点卡 top=-488px。修改输入方式切换后 9/9 通过，悬停和滚轮专项仍通过 |
| C-LIBRARY-SCROLL | 我的页两列大字号连续下移到末卡，整张焦点卡应可见；`UX_FILTER='library native' npm run test:ux` | 原来误把原生网格识别成 transform 网格并清零祖先 scrollTop，末卡 top=1427.7px。只识别 `.video-grid-viewport`，原生卡片居中滚动并为放大保留空间；同一测试修复后通过 |
| C-LOAD-CANCEL | `npm run test:loading`：离开等待中的播放器后，load 取消及迟到详情均不能再请求取流或重试 | 修复前这两个场景都失败；Shaka 7000 被当成普通失败反复重试。增加生命周期检查、取消识别后通过 |
| C-LOAD-RETRY | 普通网络失败最多两次外层尝试，第二次恢复仍能起播；解码类错误保留原有降档 | 修复前永久网络失败走整个画质阶梯，测试失败；修复后失败路径与瞬时故障恢复均通过。Shaka 自身分片重试仍保留 |
| C-LUNA-DEADLINE | 20 秒无回调即结束等待，取消 bridge；迟到成功不能更新 cookie；`npm run test:loading` | 原来 Luna 无截止时间，同一测试 0/1；加入 timer 与 settle-once 后通过 |
| C-BODY-ABORT | `npm test`：普通、gzip、deflate、raw-deflate；error/aborted/提前 close；损坏 gzip | 原函数正常回调 1 次、半途断开回调 0 次。新响应读取器 8/8 通过，断流只回调一次并报错；真实 Docker Node 8 服务取流检查通过 |
| C-FONT-RENDER | 弹幕和字幕四档字体读取真实 DOM 的 computed font-size；`npm run test:loading` | 检查实际渲染字号，而不只检查 storage 值；四档全部通过，界面字号另由设置矩阵覆盖 |
| C-MENU-INPUT | 长按弹出后重复 keydown 与松手均不确认；关闭后可再次打开；`UX_FILTER='long-press menu' npm run test:ux` | 旧测试直接向 window 派发事件，capture 与 bubble 同在 target 导致错误穿透，假报菜单消失。改用 Playwright 真实按键后通过，真实接口完整套件 62/62 |

新增播放器失败路径和服务单测已接入 `tools/verify.sh --ux`。本轮构建与门禁脚本使用 `pipefail`，避免工具失败被末尾的 tail/grep 掩盖。


最终真机播放器专项 29/29 通过，包括 C-PLAY-03/04/06/07 与 C-POP-01：续播 28 秒实际起播 28.0 秒，取消快进保留当前位置，确认快进 2.3→12.4 秒；结束后两次上键到重播，实际从 0.1 秒开始；画质和倍速弹层从当前选项打开，Back 仅关闭弹层。预览截图独立于 1 秒自动提交窗口采集，避免截图编码延迟被误算为取消失效。见 [结果](ux-evidence/2026-09-06-release-2.0.0/tv-player-ux.json)。

## 2026-10-06 Issue 修复验证（开发版，未发布）

基线 `5d77949`，分支 `fix/issues-playback-compat-library`。本轮覆盖 #29/#35/#37/#38 的卡顿恢复与诊断、#30 订阅、#34 旧运行时兼容，以及 #33 的杜比初始化段和独立音轨选择。MIT 文件补充对应 #39，不构成第三方素材授权核验。

| Case | 行为与运行方式 | 事实佐证 |
| --- | --- | --- |
| C-STALL-01 | `npm run test:loading`：缓冲耗尽、`readyState=1` 且时间不动时显示缓冲、有限重试；暂停停止重试，不向前跳帧 | 相同 Playwright 时钟与夹具运行基线 PlayerPage：缓冲标记断言失败；恢复新实现通过。见 [改前](ux-evidence/2026-10-06-issues/stall-before.json)、[改后](ux-evidence/2026-10-06-issues/stall-after.json)。时钟必须在播放器创建计时器前安装 |
| C-CDN-03 | `node tools/test-playback-health.mjs`：所选线路排第一，已耗尽缓冲也计时，30 秒终止；真实 HTTP 验证 Range/超时/取消 | 本地服务分别返回正确 206、忽略 Range 的 200、错误区间、响应体停传；新 XHR 探针均正确结束，避免只给响应头计时或下载整个视频 |
| C-DIAG-03 | `node tools/test-cdn-tv.mjs`：真机注入不可达主节点、验证回退与拉黑，再选择阿里云运行诊断并解码电视截图 | 真机实际起播；报告首先测 `ali`，显示 1x/4x 吞吐，扫码载荷保留最近播放节点及选路且无签名流 URL。首轮抓到二维码缩放过密不能解码；改为整数模块并去重错误后 [6/6](ux-evidence/2026-10-06-issues/device-cdn.json)。测试恢复设置与注入标记 |
| C-DIAG-04 | `UX_FILTER='diagnostic network' node tools/test-tv-ux.mjs`：打开设置后用 `route.abort()` 断开代理，诊断必须结束、失败上屏并可扫码 | 服务、API、推荐、详情、取流、CDN、图片代理七项明确失败，无等待行；从渲染像素解码二维码，逐项核对失败及 ASCII 报告。[结果](ux-evidence/2026-10-06-issues/diagnostics-offline.json) |
| C-LIBRARY-02 | `node tools/test-library.mjs` 与 `UX_FILTER='subscriptions|subscription request' node tools/test-tv-ux.mjs`：订阅收藏夹/合集、分页、方向键、空/失败重试、跨页连播 | 浏览器验证三项订阅场景；纯逻辑验证两种响应映射、连续翻页去重、末页结束与请求失败传播。通过真实电视服务只读核对订阅及合集端点响应；没有修改用户订阅 |
| C-MEDIA-01 | `node --test app/src/player/mediaSelection.test.js` 与 `npm run test:loading`：实际生成 MPD 的格式选择、初始化段、杜比信令和音轨回退 | 解析/选择 13/13；播放器夹具验证 E-AC-3 优先、E-AC-3/FLAC 加载失败后 AAC、杜比加载失败后同 qn 基础层；坏长度、超限区间及伪装 box 拒绝。没有把夹具通过写成 Atmos 实际输出成功 |
| C-LEGACY-01 | `bash tools/test-node8/test.sh` 与 `UX_LEGACY_LAYOUT=1 node tools/test-tv-ux.mjs`：真实 0.12.2/8 运行服务，强制旧布局 | 两种 Node 均启动、真实 B 站 API 返回 HTTP 200、诊断报告弹幕模块加载成功；服务 ES5、前端产物 ES2016 解析通过。旧布局定向 [11/11](ux-evidence/2026-10-06-issues/legacy-layout.json)，仅为现代浏览器模拟，不替代旧电视整机验证 |

本地门禁 `bash tools/verify.sh --no-tv --ux` 通过：服务单测 22/22、媒体选择 13/13、浏览器 [53/53](ux-evidence/2026-10-06-issues/browser.json)、播放器失败路径 [14/14](ux-evidence/2026-10-06-issues/player-loading.json)，另有真实 HTTP 探针测试。二维码最终调整后追加断网场景 1/1 与真机诊断 6/6。门禁日志见 [verify.log](ux-evidence/2026-10-06-issues/verify.log)。

现有 LG C4 开发版已部署，播放/遥控器 [26/26](ux-evidence/2026-10-06-issues/device.json)，设置 [12/12](ux-evidence/2026-10-06-issues/device-settings.json)。保留侧栏确认主动刷新，Back/右键往返保持位置；浏览器覆盖 2/3/4 列 × 三档界面字号。此轮发现 #27 加入自动播放行后旧测试行号过时，已修正夹具后重跑。已查看电视播放及诊断截图、订阅页截图。

边界：未执行会改动账号稍后再看的旧模拟器全套，不是新版本发布验收；未在海外问题用户的网络、webOS 4 实机、杜比/Atmos 音响链路上验收。旧服务只验证启动、API 和模块加载，直播弹幕实收与 DLNA 仍需旧硬件验证。未包含 PR #17 的特定 4K120 片源帧变换，不关闭这些仍需现场验证的 issue。

### PR #40 补充模拟与真机回归（同日，尚未全量验收通过）

用户要求复核后，对 `45d2b6e` 及随后发现的评论栏修复重新验证。这里的模拟环境为 **Chromium + 真实 service.js 桥 + 真实 B 站网络**，不是 LG 官方模拟器；确定性浏览器用例另使用隔离夹具。真机为现有 LG C4，本轮 UA 为 Chromium 120。构建身份见 [build.json](ux-evidence/2026-10-06-pr40-validation/build.json)。

| 层级 / 命令 | 本轮结果 | 证据与边界 |
| --- | --- | --- |
| `bash tools/verify.sh --no-tv --ux` 的静态、单元、旧 Node 与构建层 | 通过 | 服务 22/22、媒体选择 13/13；真实 Node 0.12.2/8 完成 API 请求与弹幕模块加载；生产 6 个 JS bundle 均按 ES2016 解析。首轮整体在浏览器焦点断言失败处停止，不能把这份日志称为整条门禁全绿 |
| `node tools/test-tv-ux.mjs` | **54/54** | [结果](ux-evidence/2026-10-06-pr40-validation/browser.json)。首轮重试恢复的固定 100ms 焦点断言偶发失败，单独连续 12 次通过；改为最长 2 秒的状态等待后整套复验通过 |
| `node tools/test-player-loading.mjs` | **15/15** | [结果](ux-evidence/2026-10-06-pr40-validation/player.json)，含新评论栏复现。真实 HTTP Range/超时/取消另通过 [探针测试](ux-evidence/2026-10-06-pr40-validation/http-probes.log) |
| `SIM_STRICT=1 node tools/test-sim.mjs` | **55 通过 / 0 失败 / 2 跳过** | [结果](ux-evidence/2026-10-06-pr40-validation/simulator.json)、[日志](ux-evidence/2026-10-06-pr40-validation/simulator.log)。实际点播、直播、评论/楼中楼、风控错误入口、坏 CDN 回退、诊断测速、字号均执行；关注及稍后再看因 API 登录失效跳过 |
| `node tools/test-tv-ux-device.mjs` | **26/26** | [结果](ux-evidence/2026-10-06-pr40-validation/device-navigation.json)：实际播放、暂停/恢复、快进确认/取消、重播、弹层与列表返回 |
| `node tools/test-tv-settings.mjs` | **12/12** | [结果](ux-evidence/2026-10-06-pr40-validation/device-settings.json)：2/3/4 列、大字号、重启持久化及深列表可见。首轮 CDP 重载曾停在 `document.readyState=loading` 的空文档，重新启动 app 后复验通过；保留 [首轮日志](ux-evidence/2026-10-06-pr40-validation/settings-first-run.log)，未断言其根因 |
| `node tools/test-cdn-tv.mjs` | **6/6** | [结果](ux-evidence/2026-10-06-pr40-validation/device-cdn.json)：不可达节点回退后实际起播、坏节点拉黑、所选线路单连接/并发测速，以及从真机截图解码二维码。已查看 [诊断截图](ux-evidence/2026-10-06-pr40-validation/tv-diagnostics.png)，测试结束恢复设置及注入标记 |
| `node tools/test-ui.mjs` 真机广覆盖 | **26 通过 / 1 失败 / 3 跳过** | [结果](ux-evidence/2026-10-06-pr40-validation/device-smoke.json)、[日志](ux-evidence/2026-10-06-pr40-validation/device-smoke.log)。UP 主投稿列表失败；定向复测捕获真实 API `code=-352`，见 [复测](ux-evidence/2026-10-06-pr40-validation/device-uploader-recheck.json)。关注、稍后再看因未登录跳过，直播期间未观察到实时弹幕，不能算通过 |

**C-COMMENT-RENDER**：实际截图发现评论栏把 `comments.length === 0 ? (` 显示为文本，并把“暂无评论”与已加载评论同时显示；底部视频信息与控制条重叠。基线代码也存在。恢复 JSX 条件表达式，控制条限制在视频一侧，控制条显示时去掉重复信息。新增相同场景改前失败、改后通过：[正对照](ux-evidence/2026-10-06-pr40-validation/comments-before.json)、[修复后](ux-evidence/2026-10-06-pr40-validation/comments-after.json)；查看 [改前截图](ux-evidence/2026-10-06-pr40-validation/comments-before.png)、[模拟实播截图](ux-evidence/2026-10-06-pr40-validation/comments-after.png)、[真机截图](ux-evidence/2026-10-06-pr40-validation/tv-comments.png)。视频黑色区域可能属于截图无法读取的媒体合成层，播放进度另有断言。

模拟套件原来用“评论数 > 5”判断成功；本轮真实接口只返回 3 条，但全部已渲染。现在读取同一次 API 响应核对数量，并检查错误代码文本、空态及控件布局。仅看 DOM 数量不足以代替截图检查。

账号状态必须调用 `/x/web-interface/nav` 确认，不能以本地还保存 SESSDATA 就当作已登录。两套广覆盖测试现在默认不执行稍后再看增删，只有独立测试账号可显式启用 `SIM_ACCOUNT_WRITES=1` / `TV_ACCOUNT_WRITES=1`；跳过项不会算通过。真机广覆盖测试结束恢复原始设置。

**发布阻断项仍在**：UP 主投稿真机风控失败、有效登录下的账号功能、未实收的直播弹幕，以及先前列出的旧电视整机/海外网络/杜比输出验证。PR 保持草稿，未合并、未发版。

### PR #40 登录恢复后的真机补验（2026-10-06）

用户重新扫码后，电视 `/x/web-interface/nav` 返回 `code=0, isLogin=true`。沿用 `60b6469` 的同一已部署 app，本轮只修改测试工具和报告，没有修改产品代码。构建身份见 [environment.json](ux-evidence/2026-10-06-pr40-login/environment.json)。

| 场景 | 结果与事实佐证 |
| --- | --- |
| 登录态综合回归 `TV_ACCOUNT_WRITES=1 node tools/test-ui.mjs` | **45 通过、0 失败、1 未观测**：[结果](ux-evidence/2026-10-06-pr40-login/device-full.json)、[日志](ux-evidence/2026-10-06-pr40-login/device-full.log)。未观测项为首个直播间 9 秒内没有实时弹幕，后续另选房间完成专项 |
| UP 主投稿、收藏、订阅、稍后再看读取 | 定向 **12/12**：[结果](ux-evidence/2026-10-06-pr40-login/account-library.json)。UP 接口 `code=0` 且显示 25 条，综合复验为 30 条；收藏 2 个、订阅 18 个均与 API 一致；稍后再看原列表为空且正确显示空态 |
| 关注分页 | 综合回归中从 **20 → 60** 张卡片，已补上原来因登录失效跳过的场景 |
| 稍后再看增删 | 定向 **10/10**，综合回归再次通过：[结果](ux-evidence/2026-10-06-pr40-login/watchlater.json)。播放器加入固定测试视频 → 页面出现 → 长按进度及菜单 → 核对菜单 aid → 确认移除 → API/UI 都恢复原列表。请求层记录仅 1 次 add、1 次 del，最后原列表顺序与成员一致 |
| 直播实时弹幕 | `TV_TEST_FILTER=testLiveRelay node tools/test-ui.mjs` **4/4**：[结果](ux-evidence/2026-10-06-pr40-login/live-realtime.json)、[截图](ux-evidence/2026-10-06-pr40-login/live-realtime.png)。动态选取当前在播的推荐房间，验证实际播放、弹幕 token `code=0`、Luna 订阅、真实收到 1 条弹幕且形成 1 个 DOM 元素；不是注入假弹幕或历史聊天。已查看截图，视频黑色区域属于不可截取的媒体层，不以此截图证明画面输出 |

**修正测试误报**：有选集/合集时播放器初始标签会变化。旧脚本固定右移一次，把相关推荐当成 UP 主投稿通过，且观测到的 UP 接口为 `null`；保留 [误报记录](ux-evidence/2026-10-06-pr40-login/initial-tab-check-invalid.json)，不能作为 UP 投稿通过的依据。现改为核对活动标签与对应 API 响应后再断言；上表中的 25/30 条来自修正后的实际 UP 请求。

**账号测试保护**：原列表、测试视频身份与 API 返回均先核对，原列表已有该视频或列表满时不写；请求层拒绝其他 aid 及 `viewed` 批量清除，异常也进入 finally 清理。账号页面与菜单截图已在本地逐张查看，未上传公共仓库。

这轮补齐了 LG C4 上的有效登录账号场景和实时弹幕，登录后 UP 投稿复测成功；不据此宣称所有网络环境下的 `-352` 已永久解决。前一轮重载空文档的根因仍未确定，旧硬件、海外网络、杜比实际输出及旧硬件 DLNA 的验证边界不变。番剧测试仅验证 API 片源和画质元数据，不代表 HDR/Atmos 实际输出。本轮未重新运行桌面模拟套件，账号补验使用实际电视。PR 继续为草稿，未合并、未发版。

### 直播起播优化与回归（2026-10-06）

基线 `732ab4e`，LG C4 / Chromium 120，开发版 2.1.1，已部署。用户报告直播画面出现慢；实际 `getRoomPlayInfo` 约 70–220ms，主要等待发生在原生 HLS 启动。旧逻辑按接口排列取第一个 AVC HLS，通常选 TS；画质列表另发一次默认画质请求，而且设置 src 后就撤掉加载提示。现在优先 fMP4 AVC，沿用用户保存的原画；选源、当前画质和可选画质共用一次响应。不支持格式或启动超时回退 TS，显示真实加载状态，有限重试后允许遥控确认重试。解码降档不改写用户长期画质偏好，退出清理计时器并拒绝迟到响应。

**真机同画质对照**：下表耗时从打开播放器算起，到元数据后 `currentTime` 增加至少 0.25 秒且 `readyState >= 3`，每 250ms 采样。不是逐帧像素测量：这台电视虽然暴露 `requestVideoFrameCallback`，原生 HLS 测试期间没有回调；视频媒体合成层也无法通过页面截图可靠读取。

| 直播间 | 旧 TS 首次进入，进度开始推进 | 已部署新版默认选源，进度开始推进 | 实际画质 / 解码尺寸 |
| --- | --- | --- | --- |
| 13171605 | 9.291 秒 | 3.274 秒 | qn=10000，1216×2160 |
| 1832043360 | 7.530 秒 | 2.260 秒 | qn=10000，1080×1920 |
| 32137671 | 7.574 秒 | 2.009 秒 | qn=10000，1600×1280 |

新版三个房间各只有 1 次取流请求，首次 `playing` 分别为 1.420 / 1.205 / 1.145 秒；启动早期仍各有一次短暂 `waiting`，所以采用更保守的时间推进指标。每间起播后继续观察 30 秒：均 `readyState=4`、播放时间持续增长，起播后 0 次 `waiting`、0 媒体错误；现场诊断未见 retry/stall/gave-up。见 [新版原始采样](ux-evidence/2026-10-06-live-startup/production.json)、[首次旧版采样](ux-evidence/2026-10-06-live-startup/initial-timing.json)、[同房间交替对照](ux-evidence/2026-10-06-live-startup/same-room-ab.json)、[另两个房间对照](ux-evidence/2026-10-06-live-startup/other-rooms-ab.json)。

对照阶段仅重排真实接口的格式顺序，不注入媒体或伪造播放成功；最终新版测量没有格式覆盖。TS 与 fMP4 返回的 CDN 主机也不同，因此收益属于所选 HLS 源/线路，不能单独归因于容器格式。相同房间重复进入时 TS 也曾降到约 3.5 秒；必须区分首次和热启动。这是三个房间、本次网络的小样本与短时观察，不是所有网络或长时间稳定性保证。

收录的 `tools/probe-live-startup.js` 为适配新版显式格式优先级，将指定格式模式改为筛选真实响应；`default` 仍不覆盖。追加 [工具自检](ux-evidence/2026-10-06-live-startup/probe-tool-check.json) 确认 TS/fMP4 实际源匹配请求，均保持 qn=10000、1216×2160，进度分别在 9.788/3.012 秒推进；该次仅各追加 1 秒观察，不混入上表的 30 秒稳定性结果。

| Case / 验证层 | 结果与事实佐证 |
| --- | --- |
| C-LIVE-START-01：单次取流、真实加载提示、格式回退 | 相同受控媒体事件与接口夹具下旧实现 **0/3**，新实现对应场景通过。旧实现实测两次请求、src 后加载提示过早消失、先选 TS。[改前](ux-evidence/2026-10-06-live-startup/before.json) |
| C-LIVE-START-02：启动/解码失败及退出清理 | `node tools/test-live-loading.mjs` **9/9**，包括格式不支持同 qn 回退 TS、启动超时最终错误及手动重试、五档解码阶梯、偏好不变、退出取消待执行重试、迟到响应拒绝附着、空响应最终错误。[结果](ux-evidence/2026-10-06-live-startup/after.json) |
| 加载与错误画面 | 追加截图专项 **2/2**，已逐张查看 [加载中](ux-evidence/2026-10-06-live-startup/live-loading.png)、[可重试错误](ux-evidence/2026-10-06-live-startup/live-retry.png)；[截图专项结果](ux-evidence/2026-10-06-live-startup/visual.json) |
| 纯逻辑及点播回归 | 选源 **5/5**、既有直播画质 **11/11**、投屏 URL **17 个断言**、点播加载 **15/15**；[选源](ux-evidence/2026-10-06-live-startup/selection.log)、[画质](ux-evidence/2026-10-06-live-startup/ladder.log)、[投屏 URL](ux-evidence/2026-10-06-live-startup/cast.log)、[点播](ux-evidence/2026-10-06-live-startup/vod.json)。投屏 URL 单测不等同于 DLNA 真机全流程 |
| LG C4 画质实际切换 | `TV_LIVE_ROOM=13171605 TV_TEST_FILTER=testLiveQuality node tools/test-ui.mjs` **3/3**：原画 10000 → 超清 250 → 原画 10000，各等待实际播放，结束恢复设置。[结果](ux-evidence/2026-10-06-live-startup/tv-quality.json) |
| LG C4 实时弹幕 | 本轮再次 **4/4**，取流、弹幕订阅、真实帧和 DOM 均通过，见 [原始结果前四项](ux-evidence/2026-10-06-live-startup/tv-live-and-first-quality.json) |
| Chromium + 真实服务桥 + B 站网络 | 本轮整套 **54 通过 / 1 失败 / 2 跳过**。直播实播、控制、画质弹层、弹幕、返回通过；游戏分区无卡片失败，实际 `getRanking(1008, 'all')` 复核返回 **-352**。桌面桥登录过期，关注/稍后再看跳过；不能以之前电视登录成功抵消桌面跳过。[结果](ux-evidence/2026-10-06-live-startup/simulator.json)、[日志](ux-evidence/2026-10-06-live-startup/simulator.log)、[接口复核](ux-evidence/2026-10-06-live-startup/simulator-ranking-recheck.json) |
| 构建与部署 | i18n en/es 242 keys 通过，生产 6 个 JS bundle 按 ES2016 解析通过，构建安装成功。[构建身份与 SHA256](ux-evidence/2026-10-06-live-startup/build.json)、[部署日志](ux-evidence/2026-10-06-live-startup/deploy.log)、[i18n](ux-evidence/2026-10-06-live-startup/i18n.log) |

保留测试工具首次失败：先前按固定“画质”文案找按钮，实际按钮显示“原画”，导致 [两项失败](ux-evidence/2026-10-06-live-startup/tv-live-and-first-quality.json)；修正导航后又选到仅提供一档的房间，[两项失败](ux-evidence/2026-10-06-live-startup/tv-single-quality.json)。最终使用实际提供两档的房间并确认真实播放才得到 3/3，工具现将单档房间的切换覆盖记为跳过。

新增确定性直播用例已接入 `tools/verify.sh --ux`；本轮分别运行相关层，未把此前的整条门禁日志当作当前全部通过。保留 DLNA 原有重连预算；没有改变服务代码，没有把现有 C4 测试当作旧硬件验收。完整模拟仍有上述 -352 失败，旧电视/海外/杜比输出边界同前，PR 保持草稿，未发版。
### 点播 CDN 自动择优（2026-10-06）

基线 `13f7b72`，开发版 2.1.1，已部署 LG C4 / Chromium 120。新增 HWO1 镜像候选与手动选项；自动模式在暂停或缓冲不少于 15 秒时，逐节点测两块 256KiB 的真实媒体，以较慢样本排序，15% 门槛避免频繁切换。后续媒体请求应用结果，不重载播放器或清空已缓冲内容。成功缓存 4 小时、失败 15 分钟，首选超过 15 分钟复测，网络重连清空缓存；仅保存主机、时间与健康/速度，不保存媒体地址或签名。

**行为边界**：首次无缓存立即使用原线路，不等待测速；持续低缓冲时需暂停才有测速窗口，不能保证第一次起播就加速。手动选线优先，原始主备 URL 保留。仅普通 `.bilivideo.com/upgcxcode/` 片源合成固定镜像候选；Akamai-only 片源保留原生签名，不沿用此前盲目跨域改写。`.bilivideo.cn` 可测原生地址但不改写，直播选源不使用这套策略。

研究参考：[chrisliu298 的美国 HWO1 样本](https://github.com/chrisliu298/bilibili-cdn-fix)、[realzza v0.4.0 的海外重定向修正](https://github.com/realzza/bilibili-accelerator/releases/tag/v0.4.0)、[stabruriss 的双 Range 测速与缓存策略](https://github.com/stabruriss/bilibili-accelerator/blob/main/README.en.md)。这些社区结果用于确定候选与方法，不代表本应用的海外实测结论。

| Case / 本轮验证 | 结果与事实佐证 |
| --- | --- |
| C-CDN-AUTO-01：缓存结果改变实际请求 | 相同 React 场景下，恢复旧 `PlayerPage.jsx` 后 **0/1**：仍请求 Ali；新过滤器 **1/1**：请求 HWO1，播放器 load 次数仍为 1。[改前](ux-evidence/2026-10-06-cdn-auto/before.json)、[改后](ux-evidence/2026-10-06-cdn-auto/after-control.json) |
| C-CDN-AUTO-02：冷启动、门控与取消 | 生产 React 请求过滤器 + 最小 Shaka 测试替身 **7/7**：冷启动沿原路线、测完影响后续真实 fetch；加载/低缓冲不测、暂停可测；手动不覆盖；全失败仍有原路；online 清缓存；退出中止不污染缓存。[结果](ux-evidence/2026-10-06-cdn-auto/browser.json)。该层不证明真实 Shaka 解码 |
| C-CDN-AUTO-03：缓存、签名与样本有效性 | 纯逻辑 **11/11**，包括原生 Akamai/直播不改写、两次采样取较慢值、15% 门槛、TTL/损坏缓存、拒绝任意缓存域名插入、取消/迟到响应、超时与坏节点。[结果](ux-evidence/2026-10-06-cdn-auto/unit.log)。真实 HTTP Range 测试覆盖忽略/错位/短 Range、短 body、合法 EOF、超时和取消：[结果](ux-evidence/2026-10-06-cdn-auto/probes.log) |
| C-CDN-AUTO-04：候选不会饿死其他节点 | 复查发现 `.bilivideo.cn` 候选不能写入缓存，会重复占据队列。正对照 10 次 tick 产生 **20 次**请求，修复后仅 **2 次**，其他节点也测到。未知主机保留为播放回退，但不进入无法缓存的测速队列。[修复前失败](ux-evidence/2026-10-06-cdn-auto/cache-host-before.log)，修复后见 11 项单测 |
| C-CDN-AUTO-05：真实媒体与失败回退 | C4 首轮 **10/10**，队列边界修复并重新部署后再次 **10/10**：注入不存在主机，实际播放成功且坏节点拉黑；候选真实测速；持久化无 URL/凭据；seek 到缓冲区外后实际 Shaka 响应来自所选节点，播放推进且实例不变；诊断手选 Ali、1x/4x 吞吐与截图 QR 解码均通过。[首轮](ux-evidence/2026-10-06-cdn-auto/device-cdn.json)、[最终部署复验](ux-evidence/2026-10-06-cdn-auto/device-cdn-final.json) |
| C-CDN-AUTO-06：遥控选线和持久化 | C4 **5/5**：方向键到 CDN 行、打开选项、选择 HWO1、重载后保持、切回自动并恢复焦点。结束恢复测试前设置。[结果](ux-evidence/2026-10-06-cdn-auto/device-settings.json)、[已目视检查的弹窗](ux-evidence/2026-10-06-cdn-auto/tv-cdn-picker.png) |
| 播放与导航回归 | 点播加载/画质/评论 **15/15**，直播加载失败路径 **9/9**，C4 导航/实际播放/拖动/续播/设置焦点 **29/29**。[点播](ux-evidence/2026-10-06-cdn-auto/vod.json)、[直播](ux-evidence/2026-10-06-cdn-auto/live.json)、[真机导航](ux-evidence/2026-10-06-cdn-auto/device-navigation.json) |
| 广覆盖浏览器门禁 | `verify.sh --no-tv --ux` 前置静态、服务 **22/22**、媒体选择 **13/13**、真实 Node 0.12.2/8、244 项 en/es 翻译与 ES2016 构建通过；浏览器 **53/54**，首页失败后重试的焦点等待超时。定向复测 **1/1**，未确定间歇失败根因，不能宣称完整门禁通过。[完整首轮日志](ux-evidence/2026-10-06-cdn-auto/verify-first.log)、[浏览器首轮](ux-evidence/2026-10-06-cdn-auto/browser-full-first.json)、[定向复验](ux-evidence/2026-10-06-cdn-auto/focus-recheck.json)。脚本在此退出，后续点播/直播/Range/自动选路层已独立运行，结果见上 |
| Chromium + 真实服务桥和 B 站网络 | **54 通过 / 1 失败 / 2 跳过**。游戏分区没有卡片，真实 API 复核 **-352**；模拟环境认证失效，关注与稍后再看跳过。直播、点播、主节点失败回退通过。[结果](ux-evidence/2026-10-06-cdn-auto/simulator.json)、[日志](ux-evidence/2026-10-06-cdn-auto/simulator.log)、[接口复核](ux-evidence/2026-10-06-cdn-auto/simulator-ranking-recheck.json)。这是浏览器模拟，不是 LG 官方模拟器 |

**本机测量，不能外推海外**：首轮 8 个候选中 cosov 约 0.55Mbps、aliov 1.06Mbps、HWO1 6.34Mbps、Ali 9.66Mbps，原生节点约 10.54Mbps；实际后续选中 Ali（有 15% 门槛，且音视频可用候选不一定相同）。最终复验 HWO1 约 13.80Mbps、Ali 13.03Mbps，cosov/aliov 未在单块 4 秒期限内完成；实际分片来自 HWO1。这种变化说明固定“海外线路”不能代替测量，也不能把小块测速当作长期吞吐承诺。

构建与验证身份见 [environment.json](ux-evidence/2026-10-06-cdn-auto/environment.json)，记录首轮和最终 6 个 bundle SHA256、最终相关源码 SHA256；[最终部署](ux-evidence/2026-10-06-cdn-auto/deploy-final.log)、[最终语法检查](ux-evidence/2026-10-06-cdn-auto/build-syntax.log)。队列边界修复后重跑 11 项逻辑、7 项 React 和 10 项真机 CDN，其余回归为本轮首个部署版本。诊断截图已查看并用 jsQR 解码，含账号信息，只留本地；公开截图仅保留选项弹窗。测试结束确认电视回到 `auto`、坏节点注入关闭，原设置及缓存已恢复。

**仍待验收**：海外报告者实际网络、首页重试间歇焦点失败、游戏接口风控；旧硬件与杜比输出边界沿用前述报告。本轮不声称“海外直播已解决”或“全量全绿”，PR 保持草稿，未合并、未发版。


### 焦点、分区与海外网络补验（2026-10-06）

基线 `679eef6`，开发版 2.1.1。本轮处理前节的首页重试焦点、游戏分区 `-352` 和海外网络验证缺口。最终安装在 LG C4 上的 6 个 JS bundle 与本地产物 SHA256 全部一致，见 [构建身份](ux-evidence/2026-10-06-feed-network-fixes/environment.json) 和 [部署](ux-evidence/2026-10-06-feed-network-fixes/deploy-complete.log)。

| Case | 修复与事实佐证 |
| --- | --- |
| C-FOCUS-RETRY-01：立即返回也恢复可操作焦点 | 重试时在输入事件中提交 loading，再开始请求，避免 React 把快速请求的 loading=true/false 合并而漏掉恢复逻辑。旧实现立即 Promise 场景失败，网络 0ms/300ms 场景成功，见 [改前](ux-evidence/2026-10-06-feed-network-fixes/focus-immediate-before.json)。新增慢返回、再次失败、主动退回侧栏、短列表+续播栏+预加载回归 |
| C-FOCUS-RETRY-02：高亮与实际注册目标一致 | 仅修 loading 后 C4 仍出现白框却无法向下导航。临时追踪确认旧重试按钮的 passive cleanup 在新卡片高亮后清空全局焦点：[中间失败](ux-evidence/2026-10-06-feed-network-fixes/device-focus-cleanup-race.json)。注册/注销改用 layout effect，与 DOM 同次提交；[真机专项 3/3](ux-evidence/2026-10-06-feed-network-fixes/device-focus-after.json)，同时断言注册目标、下一次 Down 和唯一白框，不只看截图 |
| C-FOCUS-SEARCH-01：搜索切到设置不漏第一行 | 最终导航回归进一步发现手动注册的搜索框仍用 passive cleanup，删掉设置页复用的 content-0-0；真实设置从第二行开始且无法回第一行。[电视改前](ux-evidence/2026-10-06-feed-network-fixes/device-search-cleanup-before.json)、[浏览器改前 0/1](ux-evidence/2026-10-06-feed-network-fixes/search-before.json)。同步手动注册的生命周期后 [1/1](ux-evidence/2026-10-06-feed-network-fixes/search-after.json)，最终电视导航 29/29；没有修改测试起点来掩盖回归 |
| C-RANK-REFERER-01：六个分区真实返回 | 同一匿名出口、同一游戏 API，仅交替 Referer：站点根页面两次 -352，排行榜页面两次 code=0/100 条，[A/B](ux-evidence/2026-10-06-feed-network-fixes/ranking-referer-ab.json)。生产服务与独立代理共用精确 host/path 策略，其他接口/媒体请求不变。C4 六分区各 code=0/100，真实 Node 0.12.2/8 也返回 100 条；[独立代理](ux-evidence/2026-10-06-feed-network-fixes/standalone-proxy.json)、[旧运行时](ux-evidence/2026-10-06-feed-network-fixes/legacy-runtime.log)。研究线索来自 [abcLiyew/BiliBili-API](https://github.com/abcLiyew/BiliBili-API)，结论以上述实测为准，不把所有 -352 都归为同一原因 |
| C-NET-REGION-01：海外真实传输与择优 | 使用已有 SSH 香港/日本节点匿名请求，不传电视 Cookie、不修改服务器配置。`REGION_SSH=hk` / `jp` 运行 `tools/test-region-network.mjs`，复用生产 WBI、Referer、候选与自动排序代码。两地分别 **11/11**：六分区、view 412 后 pagelist 兜底、DASH 取流、实际媒体 Range、胜出线路新分片、缓存无签名 URL；[香港](ux-evidence/2026-10-06-feed-network-fixes/hk.json)、[日本](ux-evidence/2026-10-06-feed-network-fixes/jp.json) |

香港选中 Ali 海外 **51.71 Mbps**，同次原生 cosov 22.57、Akamai 23.16，HWO1 第二块超过 4 秒被标记失败；日本选中 cosov **64.86 Mbps**，Akamai 14.03、HWO1 1.88。所选节点又成功取得新的 64KiB 分片，分别 143.8ms / 23.3ms。每节点串行两块 256KiB，取较慢样本；各区域同一位置成功分片的 SHA256 一致。这是匿名 480P 单片源、服务器出口、小块短时传输，不证明海外家庭网络中的电视解码、高码率长期稳定性或直播提速，也不固定认定某个节点永远最快。

海外工具首轮错误地把 view 的 HTTP 412 抛出，漏掉产品已有的 pagelist 回退；已修工具响应语义再测，保留 [香港首轮](ux-evidence/2026-10-06-feed-network-fixes/hk-worker-before.json)、[日本首轮](ux-evidence/2026-10-06-feed-network-fixes/jp-worker-before.json)。没有把工具失败掩饰成产品故障或直接跳过。

| 回归层 | 本轮结果与范围 |
| --- | --- |
| 最终完整本地门禁 `bash tools/verify.sh --no-tv --ux` | **通过**：浏览器 **61/61**、点播 **15/15**、直播 **9/9**、CDN React **7/7**；服务 **22/22**、媒体选择 **13/13**、真实 HTTP Range/超时/取消、CDN 逻辑 **11/11**、真实 Node 0.12.2/8、en/es **244 keys** 及 ES5/ES2016 语法均通过；[完整日志](ux-evidence/2026-10-06-feed-network-fixes/verify-complete.log)、[浏览器](ux-evidence/2026-10-06-feed-network-fixes/browser-complete.json)、[点播](ux-evidence/2026-10-06-feed-network-fixes/vod-complete.json)、[直播](ux-evidence/2026-10-06-feed-network-fixes/live-complete.json)、[CDN](ux-evidence/2026-10-06-feed-network-fixes/cdn-complete.json) |
| 最终 Chromium + 真实 service.js 桥 + B 站网络 | **55 通过 / 0 失败 / 2 跳过**；[结果](ux-evidence/2026-10-06-feed-network-fixes/simulator-complete.json)、[日志](ux-evidence/2026-10-06-feed-network-fixes/simulator-complete.log)。游戏分区已通过，关注/稍后再看因该桥的认证失效跳过；不是 LG 官方模拟器，未复制电视账号凭据 |
| 最终 LG C4 综合回归 `node tools/test-ui.mjs` | **53 通过 / 0 失败 / 3 跳过**；[结果](ux-evidence/2026-10-06-feed-network-fixes/device-complete.json)、[日志](ux-evidence/2026-10-06-feed-network-fixes/device-complete.log)。三个跳过分别是首个安静房间未观测到弹幕、单档直播间无法验证画质切换、未启用账号写入；独立实时弹幕场景在同套中 **4/4**，实际收到 1 帧并渲染。有效登录下 UP 投稿、关注分页、收藏/订阅/稍后再看读取通过；账号增删沿用此前已授权专项证据，本轮未重做 |
| 最终 LG C4 导航、播放、设置焦点 | **29/29**；[结果](ux-evidence/2026-10-06-feed-network-fixes/device-navigation-final.json)。Back/右键保持列表位置、侧栏确认主动刷新、实际点播/暂停/快进/续播/重播、搜索→设置第一行及字号弹层均通过 |
| LG C4 列数和大字号矩阵 | **12/12**；[结果](ux-evidence/2026-10-06-feed-network-fixes/device-settings.json)。2/3/4 列、大字号真实尺寸、深列表、重载持久化和历史页滚动；此专项运行在最终 SearchPage 两行生命周期调整前，调整后的字号导航由上面的 29 项再次覆盖 |

补充保留一次受开发热更新干扰的本地运行：当时 59/60，长按菜单断言失败，同秒 Vite 记录 `useFocus.js` 修改和 Fast Refresh invalidation；[运行结果](ux-evidence/2026-10-06-feed-network-fixes/browser-hmr-interrupted.json)、[HMR 时间记录](ux-evidence/2026-10-06-feed-network-fixes/hmr-interruption.log)。冻结产品源码后重跑整条门禁，最终结果见表；没有删掉失败或仅用定向通过宣称全套成功。

已目视检查最终设置第一行、2/3/4 列与大字号历史页、首页重试后的唯一焦点。含账号/历史的电视截图只留本地，公开 [重试截图](ux-evidence/2026-10-06-feed-network-fixes/retry-navigable.png) 使用隔离假数据；其中封面有意为空，测试只控制推荐失败/恢复时序。临时故障注入已撤销，测试恢复原设置。

首页焦点与分区失败已修复，海外验证已从仅本机推进到 HK/JP 实际出口。仍需相应设备/环境确认海外问题用户家庭电视、webOS 4 整机、杜比/Atmos 输出及旧硬件 DLNA；这些不由服务器探针或 C4 回归替代。PR #40 继续为草稿，未合并、未发布新版本。


### v2.2.0 发布验证（2026-10-06）

用户要求发布并通知相关 issue，之后明确要求不再操作电视；已确认无仍运行的电视测试进程，此后不连接、安装、重启或操作电视。基线为前节已完成验证的 `c0a0460`，发布准备增加版本号/文档与下述独立杜比保护。没有把“不要动电视”解释为放弃发布及 issue 通知，也没有把它解释为新一轮真机测试通过。

**C-MEDIA-120-GUARD**：复核 [PR #17](https://github.com/asdf17128/bili-webos/pull/17) 的完整说明，发现单独改用 DV 信令而遗漏专用 120fps 转换会引入已知黑屏风险。本版不移植该位流转换，超过 60fps 或帧率未知时保留原有基础层信令；明确帧率不超过 60fps 才继续原有 DV 探测。真实 PlayerPage 生成 MPD 的高帧率/未知帧率正对照 [改前 0/2](ux-evidence/2026-10-06-release-2.2.0/dolby-guard-before.json)，保护后这两项及原有 DV/音轨回退 [6/6](ux-evidence/2026-10-06-release-2.2.0/dolby-guard-after.json)。纯逻辑 [14/14](ux-evidence/2026-10-06-release-2.2.0/media-selection.log) 含整数/小数/分数字符串、非法和未知帧率。该测试证明信令选择，不证明 120fps 或 Atmos 实机解码。

| 验证层 | 当前证据 |
| --- | --- |
| 正式版本本地自动层 | 服务 **22/22**、媒体选择 **14/14**、CDN 逻辑 **11/11**、真实 Node 0.12.2/8、244 项翻译、ES5/ES2016 通过；浏览器 [61/61](ux-evidence/2026-10-06-release-2.2.0/browser.json)、点播 [17/17](ux-evidence/2026-10-06-release-2.2.0/player-loading.json)、直播 [9/9](ux-evidence/2026-10-06-release-2.2.0/live-loading.json)、CDN [7/7](ux-evidence/2026-10-06-release-2.2.0/cdn.json) 通过 |
| 本次 TV 尝试 | 初始安装后 DOM 检查为 cards=37、sidebar=true、brokenImgs=0，截图已查看；随后综合套件 **15 通过 / 13 失败 / 3 跳过**，[原始结果](ux-evidence/2026-10-06-release-2.2.0/device-attempt.json)。首页空、播放注入 Uncaught、导航状态不符及应用退出，原因尚未确认。完整管线因此退出 1，不能称为全量门禁通过；[完整日志](ux-evidence/2026-10-06-release-2.2.0/verify-with-tv-failures.log)。未将这些失败改写成用户干扰或产品已修复 |
| 电脑真实网络模拟 | **55 通过 / 0 失败 / 2 跳过**：[结果](ux-evidence/2026-10-06-release-2.2.0/simulator.json)、[日志](ux-evidence/2026-10-06-release-2.2.0/simulator.log)。在 Mac Chromium + 真实 service.js 桥 + B 站网络执行，没有访问电视；关注/稍后再看因本机认证失效跳过。实际点播、直播、评论、分区、故障回退及诊断通过 |
| 安装包一致性 | 内含 appinfo 2.2.0 与 biliReferer.js，检查包内敏感路径；[包大小与 SHA256](ux-evidence/2026-10-06-release-2.2.0/package.json)、[源码与本地产物身份](ux-evidence/2026-10-06-release-2.2.0/environment.json)。此记录不冒充禁止电视操作后的设备哈希校验 |

发布判断保留上述限制：此前 `c0a0460` 的 C4 综合 **53 通过/0 失败/3 跳过**、导航 **29/29**、列数字号 **12/12** 和 HK/JP 网络各 **11/11** 是已有证据；它们不覆盖本次真机复验的失败。相对该基线，播放器运行时代码只增加高/未知帧率的保守信令门控，其他产品变化为版本号；本机相关正对照和完整模拟独立验证。用户已要求发布且禁止继续操作电视，按已完成验证及公开限制交付，不声称硬件验收全绿。新 issue #41 的收藏夹自动连播开关与循环播放诉求未实现，列入本版已知问题；海外家庭电视、旧设备及杜比输出范围仍需对应环境确认。


## v2.2.1：#41 / PR #42 片尾三模式（2026-10-06）

PR #42 定位了收藏夹 / 分 P 绕过 `autoplayNext` 的问题，但把关闭连播直接变成循环。本次适配当前 main，提供“自动连播 / 播完停止 / 单集循环”，保留旧 `autoplayNext=false` 的停止含义。列表失败、异步取消、加载失败自动跳过和稍后再看删除副作用一并覆盖。代码沿用社区修复思路并在提交和发行说明中署名。

证据目录：[2026-10-06-release-2.2.1](ux-evidence/2026-10-06-release-2.2.1)。最终生产安装包版本 **2.2.1**，SHA256 `fc5b269a4a87ce7d9c6bddd0b06b2884e1923e75554dfd7b39ef808adedeff3b`。用户本轮重新授权电视验证，各专项结束恢复原设置；未做账号列表写入。

| 层级 | 结果与边界 |
|---|---|
| 浏览器正对照 | v2.2.0 的关闭连播场景 **1/6 通过，5/6 失败**：收藏、稍后再看、分 P、合集和分页均加载第二条；[原始结果](ux-evidence/2026-10-06-release-2.2.1/playback-before.json) |
| 真实 React 片尾回归 | **26/26**：停止、循环、默认连播、旧偏好迁移、分页失败/迟到响应、循环 play 拒绝、停止模式加载失败不跳转、循环时删除至多一次、设置取消/持久化；API 与解码器受控，[结果](ux-evidence/2026-10-06-release-2.2.1/playback-after.json) |
| 本地完整门禁 | **通过**：交互 **61/61**、加载 **17/17**、直播 **9/9**、CDN React **7/7**；服务 **22/22**、媒体选择 **14/14**、CDN 逻辑 **11/11**、HTTP Range、真实 Node **0.12.2 / 8.17.0**、en/es **249 keys**、ES5 / ES2016 与生产构建；[日志](ux-evidence/2026-10-06-release-2.2.1/local-gate.log) |
| LG C4 真机正对照 | 原生媒体 ended 后旧版仍跳收藏下一条，断言失败；随后设置恢复成功（异常汇总重复记录同一失败，不是两个独立缺陷）；[结果](ux-evidence/2026-10-06-release-2.2.1/tv-playback-before.json)。首次连接了未运行 React 的旧页面而超时，前台启动应用后才执行这轮有效对照；准备失败另存 |
| 最终 2.2.1 真机片尾 | **13/13**：旧关闭偏好停止、遥控重播、真实视频连续两次循环、暂停/继续/退出、自动播到下一条并解码、设置取消/选择/重载持久化、原偏好恢复；[结果](ux-evidence/2026-10-06-release-2.2.1/tv-playback-release.json)、[真实设置弹窗](ux-evidence/2026-10-06-release-2.2.1/tv-playback-picker.png)。较早开发构建的同项结果单独标为 functional |
| 最终 2.2.1 完整真机门禁 | **54 通过、0 失败、2 跳过**：单档直播无法验证切档，未执行账号列表写操作；已验证真实账号读取、收藏/订阅、点播、番剧 API、直播及实时弹幕、快速重试、六分区、搜索、设置。[结果](ux-evidence/2026-10-06-release-2.2.1/tv-full.json)、[日志](ux-evidence/2026-10-06-release-2.2.1/release-gate.log) |
| 额外真机遥控与显示 | **29/29** 播放、快进取消/确认、续播、片尾重播、弹层、焦点/滚动和设置行；**12/12** 二/三/四列配特大字号、深列表完整可见、重载持久化；[遥控结果](ux-evidence/2026-10-06-release-2.2.1/tv-ux.json)、[显示结果](ux-evidence/2026-10-06-release-2.2.1/tv-settings.json) |
| 电脑真实网络模拟 | 最终 **54 通过、0 失败、3 跳过**（本机未登录的账号功能）；真实 service bridge、Chromium 实播、故障注入、直播、诊断、字号，[结果](ux-evidence/2026-10-06-release-2.2.1/simulator.json)。首轮发现未登录菜单旧断言不适用，按 CardMenu 的实际会话契约修正；第二轮 CDN 测速一次零字节超时，保留 [失败](ux-evidence/2026-10-06-release-2.2.1/simulator-network-timeout.json)；第三轮完整复测通过，测速 1x **4.88 MB/s** / 4x **3.99 MB/s**。没有修改诊断超时策略，也不将一次成功解释为所有网络稳定 |

安装包内容核对 appinfo=2.2.1、ws 与 ws-legacy、共享 Referer 文件均存在，无 cookie/口令文件。硬件范围为 LG C4；旧设备运行时门禁不等于其他型号硬件解码验收。此次未加入 PR #17 的专用 4K120 帧变换。

发布前收到 [#34 的 C9 用户反馈](https://github.com/asdf17128/bili-webos/issues/34#issuecomment-6013025918)：2.2.0 直播、搜索、DLNA、弹幕可用，但首次出画面比上一版慢、弹幕有卡顿。诊断为 Chromium 53 / Node 0.12.2，单连接 7.11 MB/s、缓冲 29.7 秒、stalls/retries 均为 0；这不包含首次出画面的分阶段计时，不能据此判断根因。社区实测与本机 C4 验证分开记录，起播和弹幕性能继续留在 #34，未宣称本次解决。

## 2026-10-06：#34 点播起播与弹幕（v2.2.2）

- **C-PLAY-START-01：独立请求并行，续播不串分 P。** `tools/test-player-loading.mjs` 给 Shaka 模块注入 650ms、续播与取流各 500ms 延迟。旧版两个用例均失败：view 在模块完成后发起，取流在续播返回后发起，原分 P 的 player/v2 重复请求。新版断言模块/信息与续播/取流的开始顺序，同分 P 请求一次，跨分 P 重新取流及字幕，最终 `player.load` 的起点仍为 12s；失败元数据不能当成功缓存，出画面后可重试。
- **C-PLAY-START-02：辅助加载等媒体数据，退出取消排队。** 实际 PlayerPage 搭配受控 Shaka/媒体事件：`load()` 返回但 `loadeddata` 未到时，字幕元数据、缩略图、弹幕及推荐不发请求；事件到达才发。提前退出后再送迟到事件，仍零辅助请求。旧版接口超时、取消、网络错误与杜比/音轨回退仍在同套件检查。
- **C-DM-RENDER-01：长视频查找与动画节点有界。** `tools/test-danmaku-render.mjs` 在真实 React/CSS 及 6 倍 CPU 限速下运行。10 万条列表、3500s 处，旧版单次读取时间字段 35,015 次，新版 27 次；密集数据同屏旧版 60 个动画节点，新版最多 24。度量的是算法工作量与 DOM 上限，不把 CPU 限速称作 C9 仿真，也不等同于真实 GPU 帧率。
- **C-DM-RENDER-02：暂停/跳转/翻译/字号。** 旧版前跳仍留旧文字、暂停后动画仍运行，两项均复现失败；新版前后跳转重置、暂停冻结/恢复、关闭重开、翻译索引及迟到翻译重试、45px 大字号、去重与动画结束清理均通过。新增 6 个浏览器场景已加入 `verify.sh --ux`。
- 测量脚本 `tools/probe-video-startup.js` 记录真实 API 路径、时序、loadeddata/playing 和实际进度推进，不导出 Cookie 或带签名的媒体 URL。`tools/probe-danmaku-tv.js` 仅替换弹幕响应，视频仍由电视真实解码；结果把主线程 rAF 间隔与视频帧率分开。

证据目录：`docs/ux-evidence/2026-10-06-startup-danmaku/`。C9 用户报告不能仅凭“网络诊断正常”归因为硬件；现有真机是 C4，不以它代替 C9 验收。

真实网络模拟首轮 CDN 故障转移项失败（53 通过/1 失败/3 跳过），坏节点已被拉黑且开始播放，但旧测试固定等 12s 就 seek，可能早于 Shaka 完成加载，随后起点覆盖了测试 seek。保留首轮结果；测试改为从头播放、先有界等待真实进度，再 seek 并要求超过 6s，不修改播放器重试/超时、不降低通过标准。

**C4 两组实网起播采样（每版每素材 3 次）：**

| 素材 / 固定操作 | 2.2.1 loadeddata (ms) | 2.2.2 loadeddata (ms) | 分辨率 |
|---|---|---|---|
| BV1xx411c7Xg / auto 续播到 12s | 2961 / 1882 / 1950 | 2230 / 1824 / 1686 | 两版均 640×480 |
| BV1GJ411x7h7 / 从头播放 | 2148 / 1708 / 1742 | 1845 / 1578 / 1951 | 两版均 1920×1080 |

第一组中位数 1950→1824ms，第二组 1742→1845ms；有网络与冷/热启动波动，**不能据此宣称所有视频稳定提速**。新版本的记录确认取流与续播重叠、辅助请求在 loadeddata 后开始。实际进度继续推进。C4 密集弹幕实测节点峰值 60→24，暂停从继续滚动变为冻结；rAF 中位数两版约 16.7ms、P95 两版约 33.4ms，**没有测出 C4 帧率提升**。黑色视频区域是 CDP 截图无法截取电视硬件视频层，不是黑屏复现。以上都不替代 C9 验收。

**最终验证：** `verify.sh --no-tv --ux` 通过；加载测试补充“失败元数据不缓存”后 22/22，弹幕 6/6（包含实际 CSS animationend 清理），既有交互 61/61、片尾 26/26、直播 9/9、CDN 7/7。`verify.sh --full` 真机 54 通过/0 失败/2 跳过；随后部署包含失败元数据处理的最终生产包，电视片尾 13/13、遥控/续播 29/29、CDN/诊断 QR 11/11（截图解码包含非零 startup 毫秒值）。真实网络模拟最终 54 通过/0 失败/3 项未登录功能跳过。未执行账号列表写入测试，未在 C9 上实测。

受控加载测试首轮还有一项工具竞态：Shaka 替身先增加 loads 再异步读取 Blob，测试在 MPD 尚未写入时断言，得到 undefined。改为等待 MPD 实际到达后，同样的 Dolby 高帧率断言通过；首轮日志与最终 22/22 均保留。

## 2026-10-06：#34 控制栏与分阶段起播诊断（v2.2.3）

报告者在 v2.2.2 的 C9 / Chromium 53 上，同视频三次仍需约 16–18 秒出画面，且推荐面板与播放控件重叠。其 `startup=17681ms` 已在扫码报告中，但页面没有直接显示。此次修复布局并补充定位数据，**未确认 C9 起播根因或提速效果**。

- **C-PLAY-SHELF-01：长推荐列表不压缩控制栏。** 同一受控 React 用例使用已登录的完整按钮、长标题、至少 12 个推荐卡片，以及 1 / 1.4 倍字号；分别走现代 Grid 和强制旧 CSS 降级（去掉 flex gap）。恢复 v2.2.2 的 PlayerPage 与 styles.css 后 **0/4**，进度条高度均为 **0px**；恢复修复后 **4/4**，进度条至少 6px、按钮与标签有间隔，从第二行卡片返回按钮时焦点仍在视窗内。截图等待 opacity 动画完成并人工查看；这不是 Chrome 53 运行时仿真。
- **C-PLAY-START-03：阶段计时可区分并发接口与媒体就绪等待。** `startupTrace.test.js` **5/5**，可控时钟验证并发时长、重复失败、响应/元数据/媒体就绪/playing 各事件、停止起播后统计、退出迟到响应与跨视频隔离。真实 PlayerPage + Shaka 替身中，650ms 模块加载与 500ms 续播/取流有独立时长；媒体响应前等 400ms、metadata 后再等 650ms，报告能区分这两段。网络两次失败和中途退出保留状态，未发生的就绪事件不伪造为 0。
- **C-DIAG-START-01：不扫码也能看起播记录。** 成功起播后切到网络诊断，截断所有诊断接口，仍能直接看到最近耗时、首个媒体响应、媒体就绪及播放事件；其他失败行和二维码正常呈现。无播放记录时提示先播放视频。C4 从真实截图解码，核对阶段、媒体事件、非零总耗时、纯 ASCII 与无签名地址。

证据目录：[2026-10-06-c9-player-diagnostics](ux-evidence/2026-10-06-c9-player-diagnostics)。完整本地门禁通过：遥控 UX **61/61**、加载 **28/28**、弹幕 **6/6**、片尾 **26/26**、直播 **9/9**、CDN React **7/7**；真实 Node **0.12.2 / 8.17.0**、ES5 服务、ES2016 构建和 en/es **263 keys** 通过。完整 C4 门禁 **54 通过 / 0 失败 / 2 跳过**（单档直播切换、账号写操作），CDN 与二维码 **13/13**。账号页面截图仅留在本地，不纳入公共证据。

C4 在故意注入坏 CDN 的验证中，媒体就绪 **2116ms**，首个媒体响应 **1384ms**、元数据 **1619ms**、playing **2135ms**，记录网络重试 **6** 次。这个数据证明计时与故障记录在真机生效，不是与旧版同条件的性能对比，也不能代表 C9。Shaka `load` 返回和 `loadeddata` 分开测；各并发阶段不可相加。扫码报告只记录固定字段，`xN` 为重复次数、`+` 为尚未完成、`!N` 为失败次数。

一次测试工具问题：Vite HMR 给生产导入路径加了时间戳，而测试直接 import 无时间戳模块，读到另一份空内存。改为读取浏览器实际加载的资源 URL 后，原播放器报告正确可见；未通过修改产品数据来迁就测试。

**最终补充回归：** C4 遥控/续播/控制栏 **31/31**，真实片尾停止/循环/连播及设置恢复 **13/13**；真实服务桥与 Chromium 网络模拟 **54 通过 / 0 失败 / 3 项未登录功能跳过**。所有专项结束恢复原偏好。真机标准/特大字号截图已人工检查。最终 IPK SHA256 `fc9d9e48bf238e41cb4ff0b31a72c0a35a0425342bb3b2f1d004d61d36f1730d`（656628 字节）。

## 2026-10-07：#34 C9 测试包，显式 DASH MIME 与首段证据

此分支只分发 `2.2.3 c9-test.1` 测试包，不合并、不更新正式版或 Homebrew。报告者已确认 v2.2.3 控制栏修复，自动起播约 16.95 秒、腾讯约 7.09 秒，两组都有 4 次网络重试；两组服务运行时长和初始化耗时不同，不能把全部差距归因 CDN。

- **C-PLAY-MIME-01：本地 Blob 不做隐式 HEAD 探测。** `tools/test-manifest-mime.mjs` 使用真实 Shaka 4.16.24 / Chromium，同一空 MPD，两组均到达解析错误 4004；缺省 MIME 发起 HEAD、产生 **4 次 1002**，之后 GET，耗时 483ms；显式 `application/dash+xml` 仅一次 GET、**0 次重试**，耗时 2ms。此为网络路径正对照，不是实际解码或 C9 提速对照。
- **C-PLAY-MIME-02：正常、编码回退、画质回滚入口均传 MIME。** 真实 React + 受控 Shaka 的加载套件 **29/29**；故意让手动画质加载失败，三次 load（首次、切换、恢复）都传 DASH MIME，恢复原流且加载提示消失。首轮新增用例点了最后的评论按钮，超时 **28/29**；截图确认定位错误，改为按 1080P 标签定位后同用例 **1/1**、完整重跑 **29/29**。保留首次失败记录，未修改产品行为迎合测试。
- **C-DIAG-START-02：重试分类、首个节点与写入时间。** trace 单测 **7/7**：按 Shaka 错误码对应 data 布局区分 manifest/media，未知保留 other，四组封顶；不留 URL 路径/签名/响应体/头；后续响应不覆盖首个节点、公开快照不变、结束/退出后计数不串视频。受控媒体延迟与诊断全失败路径通过。
- **C-DIAG-START-03：真实电视与扫码。** C4 CDN 专项 **16/16**，坏节点回退后真实播放。QR 像素解码得到 `net-retry=2: media/http/1001/upos-sz-mirrorbad.bilivideo.comx2`，不含 Blob 探测失败；请求节点为故意注入的坏节点，响应节点为实际回退节点。`aappend=2058ms / vappend=2104ms / loadeddata=2539ms`，就绪缓冲 9984ms，测试标记可读。这个故障注入视频实际 qn=32，不是 1080P 性能基准。二维码/版本截图已人工查看，因含账号信息只留本地。

完整本地门禁的静态逻辑、ES5 服务、真实 Node **0.12.2 / 8.17.0**、生产 ES2016 解析通过；遥控 UX **61/61**、加载 **29/29**、弹幕 **6/6**、片尾 **26/26**、直播 **9/9**、CDN React **7/7** 和真实 HTTP Range 失败路径通过。完整 C4 门禁 **54 通过 / 0 失败 / 2 跳过**（单档直播切换、账号写操作）；片尾专项 **13/13**。

补测 `BV1GvXKBMEAb`，请求 qn=80、实际解码 **1920×804 / AVC avc1.640032 / AAC mp4a.40.2**。自动→腾讯→自动三次 loadeddata 为 **1653 / 1484 / 1305ms**，都有真实播放时间推进；没有旧包同条件性能对照，不能称为 C9 已提速。采样结束恢复设置/测速缓存。原始证据：[2026-10-07-c9-test](ux-evidence/2026-10-07-c9-test)。

已验证测试 IPK：657324 bytes，SHA256 `808d0a320cfbfbc37af39bd84e038ab96c5f0af5900bf6282dc7ecd13baf3c93`。解包确认 webOS 版本 2.2.3、实际前端含 c9-test.1，不含 SSH/口令/账号存储文件。C9 本机效果仍待报告者测试。

**同版本覆盖与回退验证：** C4 从正式版 2.2.3 覆盖安装测试包，设置页与 QR 显示 `c9-test.1`，完整回归期间账号接口验证登录有效。专项后覆盖安装下载哈希已核对的正式 IPK，设置页恢复 `v2.2.3` 且无测试标记，账号存储仍在；电视最终留在正式版，原设置已恢复。本地待分发 IPK 恢复为上列测试包哈希。


## 2026-10-11：issue 跟进、点播恢复与 UP 关注（发布前测试阶段）

测试构建为 `2.2.3 recovery-test.1`，正式版本和 Homebrew 仍为 v2.2.3。核对全部 8 个开放 issue、近期回复和 PR #46 后，本轮处理 #34 的关注入口、C9 已验证的起播改动、#23 新回复涉及的风控提示，以及此前 App 重启才恢复的播放器退出错误态问题。未将网络/DNS 根因、#33 的实际 Dolby/Atmos 输出或 #39 的授权范围记作已解决。

- **C-PLAY-RECOVER-01：网络恢复后重建播放器并保留位置。** 真实 React + 受控媒体事件模拟耗尽缓冲、播放时间不再前进。旧版自动/手动恢复均失败，退出通过（[1/3 正对照](ux-evidence/2026-10-11-followup/recovery-before.json)）；新版在不发送 online 事件时仍恢复原 cid=3 / 47s，销毁旧解码器。退出取消定时器；持续断网仅两次自动重建，随后保留手动重试。含播放器关注入口共 [5/5](ux-evidence/2026-10-11-followup/recovery-after.json)。这验证应用恢复行为，不证明此前 EAI_AGAIN 的根因已消失，也不是 20 分钟故障的耐久复现。
- **C-FOLLOW-01：显式操作、失败保留状态、迟到成功仍同步。** 长按菜单和播放控制栏支持关注/取消关注；真实 React 验证关系查询失败后先读再写、未登录提示、服务拒绝、重复 OK、关注与取消后的首页标记、关闭菜单后成功返回。写入使用隔离 API，未修改真实账号列表。播放器大字号、旧 CSS 降级布局及菜单截图已查看：[菜单](ux-evidence/2026-10-11-followup/mock-follow-menu.png)、[控制栏](ux-evidence/2026-10-11-followup/mock-player-large-text.png)。旧 CSS 降级由现代 Chromium 执行，不冒充 Chrome 53 硬件仿真。
- **C-PLAY-RECOVER-02 / C-FOLLOW-02：C4 真机。** Luna 回调注入临时解析失败后恢复真实取流，实际视频从 47s 附近解码且时间继续推进。真实登录关系 API 返回 code=0；遥控器可选中关注，写入在网络发送前拦截为 -352，提示失败且关系不变。[7/7](ux-evidence/2026-10-11-followup/tv-recovery-follow.json)。没有将模拟的写入拒绝算作服务器写入成功验收。
- **C-WS-01：兼容旧运行时的接收上限。** PR #46 的 ws 8 方案不能直接替换 Node 8 服务；ws 7.5.11 已在上游修复范围内。开发工具升级 ws 8.22.0，旧 Node 0.12 的 ws 1.1.5 路径加入分片/队列限额，并限制 payload、禁用 WebSocket 压缩。旧接收器无保护时累积 4100 个空分片；保护后跨包/单包过多分片与排队块被 1009 拒绝，4500 个正常消息及正常分片仍成功。4 项单测通过，实际 Node 0.12.2 / 8.17.0 均执行旧解析器限额检查。ws 1.1.5 使用本地保护，不声称升级到上游修补版。[上游公告](https://github.com/websockets/ws/security/advisories/GHSA-96hv-2xvq-fx4p)。
- **C-ERR-02：风控提示与本地桥接就绪。** -351/-352 分登录状态建议官方客户端对照或登录，不仅凭错误码判断封号、不建议用 CDN 绕过 API 校验。本地 HTTP 探针使用 `curl -fsS --noproxy '*'`，防止代理 502 被旧 `curl -s` 当作服务就绪。

| 验证层 | 最终结果与范围 |
|---|---|
| 本地完整门禁 | `verify.sh --no-tv --ux` 退出 0：交互 **66/66**、加载 **34/34**、弹幕 **6/6**、片尾 **26/26**、直播 **9/9**、CDN React **7/7**；服务单测 **26/26**、真实 Node **0.12.2 / 8.17.0**、en/es 各 **275 keys**、ES5 / ES2016、生产构建及真实 HTTP Range 失败路径通过。[摘要](ux-evidence/2026-10-11-followup/local-gate.json)、[交互](ux-evidence/2026-10-11-followup/ux.json)、[加载](ux-evidence/2026-10-11-followup/loading.json) |
| C4 综合 | **53 通过 / 0 失败 / 3 跳过**：安静直播间未收到弹幕、所选直播仅一个画质、未授权的稍后再看写入；另选推荐直播已收到 **2 帧 / 2 个 DOM 弹幕**。覆盖登录读取、点播/直播实播、库、搜索、分区、诊断。[结果](ux-evidence/2026-10-11-followup/tv-full.json) |
| C4 专项 | 片尾 **13/13**；CDN 故障转移、实际分段加载及扫码诊断 **16/16**；遥控/焦点/续播/标准与大字号控制栏复测 **31/31**。[片尾](ux-evidence/2026-10-11-followup/tv-playback-end.json)、[CDN](ux-evidence/2026-10-11-followup/tv-cdn.json)、[遥控复测](ux-evidence/2026-10-11-followup/tv-navigation-recheck.json) |
| 真实网络模拟 | 真实 service bridge + 电脑 Chromium **54 通过 / 0 失败 / 3 跳过**；匿名会话的账号写入/关注标记未验收。[结果](ux-evidence/2026-10-11-followup/simulator.json) |

失败记录保留：首次 C4 遥控运行在“Back 取消快进预览”失败（11 项已通过，失败条目及 completion 重复记录同一断言）；未改产品或测试脚本即完整复测 31/31。首次运行未记录按键到达时间，**不能确定是 1s 自动提交窗口的测试时序还是其他原因**，不将单次复测解释为根因已修复。[首轮结果](ux-evidence/2026-10-11-followup/tv-navigation-first-attempt.json)。首次模拟门禁因回环探针错误没有启动桥接服务；修正后实际网络运行又发现游客菜单旧断言只允许“取消”，更新为“关注/取消且无账号写动作”后最终通过。真机专项的初次脚本转义与 mouseenter 焦点定位错误已修正，最终使用 CDP 遥控按键验证真实焦点。上述准备/工具失败不计为产品通过。

C9 社区独立验证：[#34 回报](https://github.com/asdf17128/bili-webos/issues/34#issuecomment-6030725380) 在上海移动、BV1TSYA6GEQg、c9-test.1，自动 loadeddata 为 **7740 / 6988 / 6433ms**，手动腾讯为 **5405 / 5871 / 5434ms**，六次无卡住且 net-retry=0。本轮整合该测试包的显式 DASH MIME 与诊断；本地 C4 验证不能替代报告者的 C9。

安装包 **660604 bytes**，SHA256 `e0f620ac36fb9c11dd74a0bb0d0da14f2529aec7c9af9b09b4daccbe080df154`，包内含旧接收器限额及两条 ws 运行时依赖，未包含账号/SSH/口令文件。[产物身份](ux-evidence/2026-10-11-followup/package.json)。电视留在测试构建，最终首页无播放器、原设置逐字段恢复；真实账号截图、日志和签名媒体地址仅留本地。未发布正式版或更新 Homebrew。


## 2026-10-11：v2.3.0 发布验证

- **C-SVC-DEADLINE-01：DNS/连接池等待必须有总期限。** 真实 HTTP lookup 不调用完成回调时，旧 `ClientRequest.setTimeout(30)` 等到 100ms 仍不触发。新增独立期限后以 ETIMEDOUT 恰好回调一次、销毁请求，迟到错误/响应不会二次交付。真实 Agent(maxSockets=1) 满队列同样结束等待。收到响应头后清除总期限、保留流的空闲超时；正常响应后的 cancel 不破坏回收连接。6 项测试全部通过；实际 Node 0.12.2/8.17.0 均通过排队场景。这是确认的超时缺口，不能倒推为此前 EAI_AGAIN 事故唯一根因。
- **C-PLAY-RECOVER-03：新播放意图替换重试快照。** 恢复到 cid=3 / 47s 后，再发送相同 bvid/cid、指定 73s 的新意图；旧包装层一直使用 47s 快照，新增用例 **0/1**。现在按父层播放意图的对象身份重置重试快照与预算，并重建播放器；恢复/退出/预算/关注及新意图共 **6/6**。新意图不能因为 React 外层 key 相同而被重试状态遮蔽。
- **C-PLAY-SCRUB-02：区分取消、立即提交、已自动提交。** 三轮真机受信输入分别在 200/600ms 后 Back、200ms 后 OK、1300ms 后 Back，并采集电视端 keydown 时间和原生 seeking；每轮同时确认播放器仍在，合计 **24/24**。短延迟没有 seeking，OK 后发生 seeking，长延迟则在 Back 之前约 1s 已发生 seeking。综合脚本移除按键中间的状态查询，另记录两次按键在电视上的间隔。此次复现了自动提交后再按 Back 的机制；此前没有时序数据的那次失败仍不能事后确证原因。

测试过程中原始日志与账号页面截图只留本地，公开证据仅保留不含账号/媒体 URL 的字段。

- **C-SVC-RETRY-01：连接重置时有限重试读取请求。** 首轮真机耐久在第 19 分钟收到直播 API `socket hang up`（37ms）；同一分钟主站 API 和 GitHub 均 HTTP 200，视频继续解码，服务 uptime 单调增加、DNS 错误为 0。因此它不是“所有请求都失败”的复现，也未测得该连接是否复用了空闲 socket。真实本机 HTTP 正对照让服务端直接关闭连接，普通 GET 报 ECONNRESET；新封装仅在响应头之前对无请求体 GET/HEAD 的 ECONNRESET/EPIPE 换新连接重试一次。二次失败、POST（含空体）、有体 GET、HTTP 503、截断响应均不重发；重试共用原总期限，取消可关闭正在重试的请求。9 项通过，实际 Node 0.12.2/8.17.0 均执行真实断连→重试成功。保留首轮耐久失败记录，修复后重新进行完整 25 分钟测试。

**真机同类故障对照：** 新补丁后的耐久第 9 分钟再次记录 `retry:api.live.bilibili.com / socket hang up`，该轮直播 API 最终 HTTP 200 / code=0（176ms），播放时间推进到 544.75s、readyState=4，服务未重启，最终请求错误数仍为开始前的 1。加入读取重试前的候选包遇到同类错误，直接使第 19 分钟检查失败；加入后在真实电视上自动重试成功；这确认此类断连的恢复效果，不代表历史全请求失败的外部根因已经确定。[现场摘要](ux-evidence/2026-10-11-release-2.3.0/soak-retry-observed.json)。

**最终发布验收：** 完整 `verify.sh --full --ux` 通过，服务最后增加读取重试后再次执行 `verify.sh --full` 退出 0。交互 **66/66**、加载 **35/35**、服务 **41/41**；实际 Node **0.12.2 / 8.17.0**、ES5 服务、ES2016 生产包、en/es 各 **275 keys** 通过；弹幕 **6/6**、片尾 **26/26**、直播 **9/9**、CDN React **7/7**。最终 C4 综合 **53 通过 / 0 失败 / 3 跳过**（安静直播间弹幕、单档画质、账号列表写入）；推荐直播间另有真实 **2 帧 / 2 个 DOM 弹幕**通过。最终真实服务桥 + Chromium 网络模拟 **54 通过 / 0 失败 / 3 个匿名账号场景跳过**。新服务包的恢复/关注专项 **8/8**；同一前端的真机遥控 **31/31**、快进时序 **24/24**、片尾 **13/13**、CDN/二维码 **16/16**。关注写入成功使用隔离 API，真机验证关系读取和请求发送前拦截的拒绝路径，不计作真实服务器写入成功验收。

**耐久最终通过：** 连续实际播放 **25 分 5 秒**，每分钟取样（0–25，共 26 轮），主站/直播/GitHub **78 次请求最终全部成功**；加上原设置恢复检查为 **27/27**。第 9、16 分钟各一次直播 API socket hang up 均换新连接恢复，最终分别 HTTP 200 / code=0、176/224ms。服务 uptime 从 252 增至 1754 秒，没有后台重启，DNS 错误为 0，最终请求错误数未增加。开始前已有一次 CDN 响应头超时/正常回退，计数 1 全程未变；不把它说成全局零错误。视频实际 640×480，播放 20:14 后自然循环并继续播放到 291s；进度变化采样的最长间隔为 1026ms（不是逐帧卡顿测量）。原设置已恢复，应用回到首页。此次确认连接重置重试生效，不证明此前全请求失败的 DNS/路由器根因已消除。

证据：[完整目录](ux-evidence/2026-10-11-release-2.3.0)、[耐久摘要](ux-evidence/2026-10-11-release-2.3.0/soak-summary.json)、[最终耐久](ux-evidence/2026-10-11-release-2.3.0/soak-final.json)、[第 19 分钟失败](ux-evidence/2026-10-11-release-2.3.0/soak-before-retry.json)。每次完整耐久主动请求 26 次 version.json；这部分下载属于测试，不是真实日活。

正式 IPK **663408 bytes**，SHA256 `c75d3bbf4c7add9d4a6d6d24e8e86896bf232408786061aa5393ecedaeb10222`。解包确认版本 **2.3.0**、没有测试标记、服务文件与源码一致；电视已安装相同包，SSH 逐文件比对服务代码和上传 IPK 哈希一致。见 [包身份](ux-evidence/2026-10-11-release-2.3.0/package.json) 与 [电视安装核对](ux-evidence/2026-10-11-release-2.3.0/tv-package.json)。


## 2026-10-13：仅本地验证的退出登录、封面与端口修复（未发布）

- **C-AUTH-LOGOUT-01：前后端同步退出。** #34 报告退出后仍可进行账号操作；旧版只移除 localStorage，服务内存和磁盘保留 SESSDATA。真实 React 输入 → 生产 Luna handler → 隔离磁盘的正对照确认后台仍登录。修复后必须等后台持久化清除成功，再移除前端凭据、重建游客页面；刷新后仍是游客。保留 buvid3/buvid4/b_nut 匿名风控指纹。退出过程中阻止新的账号请求与重复确认，10s 无应答显示失败并允许重试；磁盘写失败不可显示成功。电视 Luna、开发桥和浏览器代理三种通路分别覆盖。
- **C-AUTH-LOGOUT-02：隔离退出前的请求。** 对照在请求发出后执行 clearCookies，再让上游返回 Set-Cookie，旧服务重新登录。服务现在拒绝旧请求的响应头、重定向与晚到的完整响应体；前端用会话代次拒绝已由服务生成、但仍在 Luna/HTTP 通路上的旧响应。独立代理也有代次保护，真实本机 HTTP 验证迟到响应返回 409、不写 Cookie；清盘失败返回 500，可重试。所有账号数据均是隔离夹具，没有真实关注/收藏等账号写入。
- **C-IMG-LEGACY-01：观察器存在但缺少 isIntersecting。** Chrome 51–57 的 IntersectionObserverEntry 缺少 isIntersecting，而 intersectionRatio 已存在；webOS 4.x 的 Chrome 53 会因此不创建图片。测试保留 Chromium 的真实可见性计算与滚动，只删除缺失属性；旧版可见/滚动卡片不加载，修复后用 intersectionRatio 回退并实际解码图片。完全没有 IntersectionObserver 的旧回退路径也继续通过。对照 **1/2 → 2/2**，这是 API 缺失模拟，不是旧电视整机验收。
- **C-PROXY-PORT-01：绑定成功后协商媒体端口。** #48 诊断记录服务在 7655，前端却固定 7654。测试真实占用 7654，生产 service.js 自动绑定 7655；启动前等待 ping 的就绪应答，再构造第一批封面/播放器地址。修复前图片加载失败；修复后图片实际解码并完成淡入，媒体 Range 请求获得 206、正确 Content-Range 和 4 个夹具字节，旧端口命中为 0；诊断端口一致。非法端口显示启动失败，遥控 Enter 可重试。此测试不证明 #48 的 CDN HTTP 403 已全部解决，也不验证媒体硬件解码。

脚本：`tools/test-session-proxy.mjs`、`tools/test-proxy-logout.mjs`、`tools/test-tv-ux.mjs`；均纳入 `verify.sh --no-tv --ux`。`tools/test-node8/run8.js` 额外在真实 Node 0.12.2 / 8.17.0 检查 Cookie 持久化清除及代理绑定握手，避免依赖旧 Node 不存在的 server.listening 属性。匿名真实网络模拟用 `BILI_DEV_STATE_DIR` 隔离服务文件，既不读取也不改写开发者的 Cookie 文件。

证据：[修复前退出/端口 0/4](ux-evidence/2026-10-13-simulator-bugfixes/session-before.json)、[封面对照](ux-evidence/2026-10-13-simulator-bugfixes/covers-before.json)、[封面修复后](ux-evidence/2026-10-13-simulator-bugfixes/covers-after.json)、[旧 API 模式截图](ux-evidence/2026-10-13-simulator-bugfixes/legacy-covers.png)、[7655 实际图片截图](ux-evidence/2026-10-13-simulator-bugfixes/negotiated-covers.png)。图片与账号均为夹具；未操作电视，未部署、未发布、未更新 Homebrew。

工具纠错保留：[首次脚本结果](ux-evidence/2026-10-13-simulator-bugfixes/harness-first-attempt.json)、[时钟脚本结果](ux-evidence/2026-10-13-simulator-bugfixes/harness-clock-attempt.json)。游客点击“关注”本来就直接打开扫码页，不能断言它停在中间空态；Vite HMR 下须导入应用实际加载的模块 URL，否则读取到另一份默认代理端口；Playwright clock 替换 performance 后不能再依赖资源计时查找模块，应提前保存引用。上述纠错没有放宽后台清除、旧响应隔离、实际端口或图片解码断言。截图还需等 image-ready 的 opacity 到 1，不能把解码完成前后的淡入占位当最终画面。

**最终本地验收：** `bash tools/verify.sh --no-tv --ux` 退出 **0**；交互 **68/68**、会话/端口专项 **9/9**、独立代理 **3/3**、服务单测 **41/41**、加载 **35/35**、片尾 **26/26**、直播加载 **9/9**、CDN React **7/7**、弹幕 **6/6**；ES5 服务、真实 Node **0.12.2 / 8.17.0**、生产构建与 ES2016 语法门禁均通过。随后使用隔离匿名状态目录运行真实 service bridge + Chrome + B站网络，实际点播/直播、评论、质量选择、故障回退和大字号等 **54 通过 / 0 失败 / 3 跳过**；跳过的是匿名账号下的点赞投币收藏、稍后再看与关注标记，不计为验收成功。真实网络浏览器播放不能代替电视硬件验证。完整结果：[本地门禁](ux-evidence/2026-10-13-simulator-bugfixes/verify-local.txt)、[专项](ux-evidence/2026-10-13-simulator-bugfixes/session-after.json)、[真实网络模拟](ux-evidence/2026-10-13-simulator-bugfixes/real-network-simulator.json)、[摘要](ux-evidence/2026-10-13-simulator-bugfixes/summary.json)。应用版本仍为 **2.3.0**，没有制作或发布新版本。


## 2026-10-13：bugfix-test.1 真机补验（未发布）

用户重新授权操作电视后，公共 Luna launch 返回成功，CDP 报告页面可见、首页 20 张卡片、8 张已解码封面、0 张破图；已查看电视实际页面截图。LG C4 当前 Chromium 120，不能把应用页面截图解释成面板电源状态查询。

- **C-AUTH-LOGOUT-01 真机正对照：** 正式版 2.3.0 通过遥控器到达退出行，显示“已退出登录”后 service diagnostics 仍为 loggedIn=true，同一断言真实失败。安装修复包后，模拟 clearCookies 失败会显示失败并允许重试；真正退出后服务内存、`/media/internal/bili_cookies.json` 与前端都没有账号凭据，B站 nav 返回 **-101**；重启仍为游客。结束用同一 nav 账号身份验证原账号已恢复，设置原值保持，临时凭据备份删除。
- **C-IMG-LEGACY-01 真机 API 缺失验证：** 真机页面加载前删除 `IntersectionObserverEntry.prototype.isIntersecting`，通过显式注入标记及属性检查确认删除生效；首页封面解码，遥控向下滚动后的焦点卡封面继续加载。它验证 C4 上的旧 API 条件，不代替 webOS 4.x 设备验收。会话/封面专项共 **12/12** 通过。
- **C-PROXY-PORT-01 真机网络链路：** 原服务在 7654，临时电视回环转发器在 **43517**。注入启动时的 Luna 端口应答后，前端首批封面全部走 43517；真实 Shaka 播放的 **18 次媒体响应均为 206**，解码宽度非零且 currentTime 持续推进。结束移除注入，首页恢复使用 7654，临时转发器关闭。专项 **5/5**；并未制造电视服务 EADDRINUSE，真实占用/避让已由上一轮本地生产服务测试覆盖。报告者 #48 的 CDN 403 仍不能据此宣称解决。

保留测试工具失败：[第一次](ux-evidence/2026-10-13-tv-bugfixes/injection-first-attempt.json)、[第二次](ux-evidence/2026-10-13-tv-bugfixes/injection-second-attempt.json)。第二次已等待新文档，仍显示注入标记不存在、属性仍在；增加 `Page.enable` 后，同一属性缺失与解码断言全部通过。不能把未生效的注入算产品失败，也不能去掉属性缺失断言来通过测试。

证据：[正式包退出失败](ux-evidence/2026-10-13-tv-bugfixes/logout-before.json)、[修复包会话与封面](ux-evidence/2026-10-13-tv-bugfixes/session-after.json)、[电视代理端口](ux-evidence/2026-10-13-tv-bugfixes/proxy-port.json)、[安装包与服务哈希](ux-evidence/2026-10-13-tv-bugfixes/package.json)。电视页面截图及账号内容只保存在本机 `/tmp/bili-tv-bugfix-20261013`。

测试包 **2.3.0 bugfix-test.1**，**664680 bytes**，SHA256 `679733ab3af156a47283fd8b98ffb08808778024b3e8d4c545450e0238b8eaff`；SSH 核对上传 IPK 及实际安装的 service.js 哈希均与本地一致。仅安装用户开发电视，未发布 GitHub Release、未更新 Homebrew。

**真机常规回归最终结果：53 通过 / 0 失败 / 3 跳过。** 点播真实时间推进、评论与 UP 投稿、番剧取流、直播实际解码、关注分页、认证收藏/订阅读取、搜索、CDN 遥控选择及重启持久化、失败立即重试后的焦点、热门与六个分区均通过。3 项跳过为当前直播间暂无实时弹幕、直播只有单一画质、未授权执行本轮稍后再看增删；不计为通过。原设置已恢复。真实账号写入仅有普通播放产生的历史，本轮没有修改关注/投币/收藏/稍后再看。见[完整真机回归](ux-evidence/2026-10-13-tv-bugfixes/smoke.json)。

安装后的前端主 bundle SHA256 也已通过 SSH 与本地逐字节哈希匹配，并确认含 `bugfix-test.1` 标记，见[前端身份](ux-evidence/2026-10-13-tv-bugfixes/frontend-hashes.json)。电视最后回到首页，保留已验证的测试包；GitHub Release、稳定版 metadata 与 Homebrew 均未改动。

## 2026-10-13：会员画质与 PR #17集成（未发布）

当前账号经 B站 nav 确认 `vipStatus=1`。使用 LG C4 / Chromium 120 对照 `bugfix-test.1` 和 `premium-test.1`，测试目标来自 [#11](https://github.com/asdf17128/bili-webos/issues/11)、[#33](https://github.com/asdf17128/bili-webos/issues/33)、[#34](https://github.com/asdf17128/bili-webos/issues/34)、[PR #17](https://github.com/asdf17128/bili-webos/pull/17)。旧实现与本次修复均走真实 API、真实 Shaka 和电视硬件，不用模拟的媒体事件代替解码。

| 片源 / 用例 | 修复前 | 最终真机结果 |
|---|---|---|
| Profile 5，BV1kX4y197P4 / cid 1127214165 | 退到 1920×1038 AVC | 3996×2160 `dvh1.05.07` / E-AC-3 |
| Profile 8.4，同 BV / cid 1026939788 | 已可播放 | 3840×2160 `dvh1.08.06`，继续通过 |
| 4096 宽高帧率，BV1fK4y1t7hj | 退到 1920×872 AVC | 4096×1860 HEVC |
| SDR 4K120，BV1rp4y1e745 | AVC，短测 728 解码 / 88 丢帧 | 3840×1920 HEVC，短测 0 丢帧 |
| 同片 HDR 高帧率 | 已可播放 | 3840×1920 HEVC，继续通过 |
| PR #17 影院 DV，BV1Bg4vz2ENd | 退到 1920×886 AVC | 4096×1890 `dvh1.08.09` / E-AC-3 |
| PR #17 DV120，BV1dCNC6hEzE | 原 `hvc1` 120fps 基础层 | 3840×2160 `dvh1.08.10` 60fps / E-AC-3 |
| #34 4K50，BV1sapi6qE72 | AVC 视频约 17.06 Mbps | HEVC 视频约 7.88 Mbps，qn 120 / 3840×2160 |
| #11 Dolby60，BV14BjU6bEo1 | 本轮未做旧包对照 | 3840×2160 `dvh1.08.09` / E-AC-3 |
| #11 8K，BV1yuJ56wEQ3 | 本轮首个候选无限制尝试 8K，45s 内进度为 0 | 直接回退 qn 125 / 3840×2160 HDR，并推进 |
| 会员专享番剧 ep 433953，API badge=会员 | 本轮未做旧包对照 | 3840×2160 HDR，真实解码并推进 |

最终片源矩阵 **11/11**；每条至少持续推进 4s，0 记录丢帧。这是本机短样本，不能推断所有网络、整段高帧率视频都零卡顿。

- **C-PLAY-PREMIUM-01：影院宽度与设备边界。** 旧包三条 3996/4096 源误降 1080p；放开 Shaka 面板宽度后可保持原 qn/尺寸。额外 8K 对照抓到首候选回归：MSE 支持、Shaka load 成功、readyState=4，仍停在 0 秒。现在按 webOS 设备高度/宽度过滤，4K 允许 4096 宽、拒绝 8K，8K 设备仍允许 8K。单测正对照失败后通过，React 测试确认第一份 MPD 直接为可用 HDR，不先加载卡住的 8K。
- **C-PLAY-PREMIUM-02：同档编码与手动恢复。** 同 qn 优先 HEVC，再试 AV1/AVC；浏览器注入 HEVC 解码失败后，同 qn AVC 成功，不降到 1080p。请求档位缺失时不卸载原流、不写新偏好；真加载失败后恢复原流。真机遥控 DV→4K→Profile 5，音轨仍为 E-AC-3，进度差小于 1s、暂停保持；非缓冲区 seek 后继续解码。
- **C-PLAY-DV120-01：审计片源转换与失败关闭。** 使用 PR #17 完整转换实现，按当前播放器生命周期集成。电视读取真实 CDN init / SIDX / 全部 35 个媒体分片，逐一通过校验；34 个长片输出 300 帧，末片输出 299 帧，单片转换最慢 131ms。媒体字节与签名地址不离开电视。单测覆盖错误范围、SIDX/hvcC/依赖/RPU/时间条件、旧播放响应、取消和单次恢复，出错不把未经验证的字节送入 Dolby 解码器。
- **C-PLAY-DV120-02：实际播放及受控失败恢复。** 真机加载目标为 qn 126 / 3840×2160 / 60fps；跳至末尾短分片仍推进。人工注入 Shaka 3016 解码错误通知，真正执行同 qn HLG 加载和硬件解码；音轨、暂停与位置保持，恢复播放后继续推进。注入只用于触发失败，不把通知冒充真实自然解码错误。

代码与边界说明：[DOLBY_VISION.md](DOLBY_VISION.md)。证据：[目录](ux-evidence/2026-10-13-premium-playback)、[旧包](ux-evidence/2026-10-13-premium-playback/tv-before.json)、[最终 11 条](ux-evidence/2026-10-13-premium-playback/tv-after.json)、[8K 首候选失败](ux-evidence/2026-10-13-premium-playback/8k-first-failure.json)、[遥控与恢复](ux-evidence/2026-10-13-premium-playback/tv-controls.json)、[完整分片](ux-evidence/2026-10-13-premium-playback/tv-corpus.json)。

**本地最终门禁通过：** `verify.sh --no-tv --ux` 退出 0；服务 **41/41**，媒体/Dolby 单测 **45 通过 / 1 可选本机 corpus 跳过**（本轮另有真实电视全 35 片测试），真实 Node **0.12.2 / 8.17.0**、ES5/ES2016、构建与国际化通过；UI **68/68**、会话/端口 **9/9**、独立代理 **3/3**、加载 **38/38**、片尾 **26/26**、直播 **9/9**、CDN **7/7**、弹幕 **6/6**。

工具纠错原样保留：加载恢复 fixture 最初返回错误 qn，质量测试用了错误按钮 selector，偏好测试忽略默认 qn=80，8K fixture 初次未声明 HEVC 能力；真机遥控最初无条件 ArrowUp 导致焦点偏离。完整播放首轮实际 ended、10,500 解码帧、0 丢帧，但工具错误要求响应数恰好 35；真实 Shaka 重取一次，记录为 36。修正为至少 35，并结合自然 ended / 时间轴 / 帧数及独立全分片校验，不修改该首次 `pass:false` 原始结果。安装后首探针读到尚未就绪页面，重新前台启动并核对就绪与安装哈希后再测。

本轮仅用户 C4 安装 **2.3.0 premium-test.1**。IPK **674668 bytes**，SHA256 `7c5d3418bb300241f9a764720071ac794351a9472a0543f3c6753fa82ac59960`；安装后的全部 6 个 JS bundle、service.js、上传 IPK 均匹配本地哈希。未发布 Release、未更新 Homebrew；PR #17 贡献已移植并署名，GitHub PR 尚未正式合并。面板实际 Dolby 标志与音响 Atmos 输出需现场观察；C9/其他电视及 #48 报告者 CDN 403 不在本轮完成验收范围。

**最终包完整播放通过：** `probe-premium-soak-tv.js` 播放到原生 `ended`，实际时长 **174.983374s**，解码 **10,500 帧**、丢帧 **0**、媒体错误 **0**；codec `dvh1.08.10`、3840×2160、60fps、E-AC-3，始终保持转换播放路径。计数 36 为实际处理响应次数，含重复请求；全部 35 个唯一分片另有 corpus 逐片校验。见[最终完整播放](ux-evidence/2026-10-13-premium-playback/soak-final.json)。末次仅调整源码注释后在独立目录重建，6 个 JS bundle 与已测试/安装包逐字节一致。

用户要求自动截图/日志观察后，实际调用系统视频截图通道 `com.webos.service.capture/executeOneShot`（`SCREEN_WITH_SOURCE_VIDEO`），返回 **Denied method call**；旧 `com.webos.service.tv.capture` 不存在。没有绕过系统权限。CDP 播放器截图已人工查看，控制栏的 Dolby Vision / E-AC-3、焦点和进度正常，GPU 视频层黑色不能用于画面颜色判断。此边界依据[真机调用记录](ux-evidence/2026-10-13-premium-playback/system-capture.json)，不是要求用户代做已有自动测试。

**最终常规真机回归：55 通过 / 0 失败 / 2 跳过。** 首页与点播、评论、UP 投稿、番剧取流、直播实际播放/弹幕通路/画质往返、搜索、关注分页、认证收藏/订阅读取、设置和 CDN 持久化、失败后遥控焦点与六分区均通过。跳过当前安静直播间的即时弹幕，以及未启用的稍后再看账号写入；后续推荐直播间另通过真实弹幕接收。最终包会员遥控专项再次 **9/9**。见[常规结果](ux-evidence/2026-10-13-premium-playback/tv-smoke.json)与[最终遥控结果](ux-evidence/2026-10-13-premium-playback/tv-controls-final.json)。

日志不全是零错误：服务记录了 3 次上游响应头超时和 1 次响应体中断（后者产生 body/res 两条记录），分别涉及主站/直播 API；后续常规回归仍完成，账号 nav 返回 code=0、VIP 有效。这些不是媒体解码错误，也不足以证明或排除历史“全部请求失败”的根因。保存[当前账号/设备能力及服务错误摘要](ux-evidence/2026-10-13-premium-playback/account-device-diagnostics.json)，不包含账号身份或 Cookie。设备宣告 DV/Atmos 能力，不等于当前音响输出已验收。

结束后主站 nav **HTTP 200 / code 0 / 52ms**、生产直播推荐接口 **HTTP 200 / code 0 / 290ms**，见[接口复查](ux-evidence/2026-10-13-premium-playback/api-recheck.json)。此前用于额外探测的固定 room=6 六请求脚本触发工具 30s 总时限，未将无结果当作接口成功；改为生产回归使用的直播接口并返回明确状态。电视回到首页，偏好已恢复；公开记录不含账号内容截图或媒体数据。总览见[summary.json](ux-evidence/2026-10-13-premium-playback/summary.json)。


## 2026-10-13：其他播放失败排查（未发布）

测试包 `2.3.0 playback-test.2`，仍未发布、未推送 Homebrew，也未在 GitHub 关闭相关 issue。继承上一节的会员修复。本轮针对 #48、#29、#35、#37/#38 的 CDN 403、超时与中途冻结反馈核查，没有新增完整日志附件可用于重放报告者的原故障。

| 场景 | 旧版对照 | 修复与验证 |
| --- | --- | --- |
| 播放中致命解码/网络错误且媒体已暂停 | 浏览器 2/2 无重试入口；电视实际 4K 播放约 25 秒处暂停，注入错误通知后也无入口 | 显示错误与重试，最多自动重建两轮，保留 cid/进度；电视两种错误后均重新解码并继续前进 |
| 重复报错、轻微网络错误、退出、重试耗尽 | 旧路径只调用 retryStreaming，暂停后的 watchdog 不处理致命错误 | 重复错误只记录一次；轻微网络错误保持实例；退出后迟到事件不重试；两轮后需手动确认 |
| 原生倍速流解码失败 | 本轮新增覆盖，未作原生路径旧包对照 | 电视遥控切 2x，确认实际 HTTP 媒体源后注入原生错误；显示重试并回到 DASH 原进度继续解码 |
| 手动 CDN 的原生备用签名 | 旧版先拼接主地址的路径/签名到指定 host，新增单测失败 | 优先使用接口原生地址，保留 path/query，包括重复参数 |
| 杜比检测与手动选路 | 旧版真实 React 测试使用改写地址导致探针 403，未启用可用杜比信令 | 与播放共享候选地址，原生备地址探针成功，生成正确 DV MPD；不改写 Akamai-only 地址 |
| 主地址 403、备用地址可用 | 旧诊断漏掉不同路径/签名，三个场景均失败 | 跨 host、同 host 不同签名、手动路线三种成功；测速的五次请求均复用成功地址 |
| 所有 CDN 都失败 | 首次工具断言要求完整中文，旧 UI 140 字截断使该断言失败；这不是新增应用故障 | 用失败行状态及不发起测速验证；真实 403 全失败仍如实显示错误 |

证据在 [playback-failures](ux-evidence/2026-10-13-playback-failures)。浏览器播放器使用受控解码器；电视致命错误是**人工通知注入**，后续加载、分片与解码是真实的。坏 CDN 回退测试则真实请求不存在的域名，确认备用分片成功、实际进度推进和黑名单行为。截图确认重试按钮可见且默认聚焦；CDP 截图不含 GPU 视频平面，不把黑色截图视为解码失败。

新增 `tools/test-diagnostic-cdn.mjs` 已进入 `verify.sh --ux`；新增 `tools/test-runtime-errors-tv.mjs` 覆盖真机普通播放/原生倍速故障。扩展 `test-player-loading.mjs` 检查加载期的解码回退不会被运行期错误处理截断，错误日志只记录 category/code/position，不记录带签名 URL。

工具修正记录：首次 TV 脚本返回播放器对象触发 CDP 序列化限制，改为 void 返回后重跑；首次全量浏览器检查期间修改源文件触发 HMR，造成续播两项失败，且虚拟时钟下取 resource timing 找 errlog 模块的断言失败。停止修改应用、修正测试读取后，以完整门禁重跑结果为准，保留首次日志。TV 旧包对照最终按重试文字判断，避免用旧页面不存在的 CSS 类制造假通过。

本轮未证明报告者当地的 CDN 403、#34 账号 -352 风控、C9/C6 硬件故障已消失；也没有把短时故障回归当作“连续约 20 分钟后所有请求失败”的完整复现。需要该故障发生时的错误码/节点与时间线继续定位。

本轮最终门禁：`verify.sh --no-tv --ux` **exit 0**（UI 68、加载 44、诊断新增 4、直播 9、CDN 7；service 41、媒体 45 通过 / 1 个可选媒体语料跳过；真实 Node 0.12.2 / 8.17 通过）。真机故障恢复 **7/7**、CDN/二维码 **16/16**、会员/杜比回归 **9/9**；整机 **53 通过、0 失败、3 跳过**：首个安静直播间无即时弹幕（另一个实时弹幕验证通过）、所选直播间仅一档画质、账号列表写入。本地六个生产 JS 与电视安装文件逐个 SHA256 一致；测试 IPK SHA256 `9b3117c8fcf3d0d4fa2be2e1d7a464a3fb5d81583984d64d867088b4450bfed1`，偏好恢复。详见 [summary](ux-evidence/2026-10-13-playback-failures/summary.json)。


## 2026-10-13：海外家庭检测与性能观测（未发布）

- **C-NET-HOME-01**：新增本地 Python 工作者，不需要 SSH、npm 依赖或登录。生产 CDN 排序读取新鲜匿名签名，但报告只输出 host、耗时、字节数、状态和散列。保存 HTTP 状态和业务 code，避免把 412/-352 与连接失败混为一谈。系统 DNS、代理标记与出口国家单独列出。
- **C-NET-HOME-02**：真实本地 HTTP fixture 验证精确 Range、HTTP 403、错误范围、停滞响应体超时、HTTP 412/-352、IP 脱敏与 localhost DNS。缺少 Python 的 CLI 退出并保存失败报告；便携 ZIP 解压到无 node_modules 的目录，真实匿名检查 **11/11**，选中线路额外 64 KiB 传输成功。本机出口 HK / 已配置代理，只验证工具和该出口，不冒充报告者的菲律宾连接。
- **C-NET-PH-01**：菲律宾 AS17639 / AS9299 各两个 eyeball 探针，三轮公共站/API/1.1.1.1 对照。公共站全成功；默认 DNS 下 B站 API 两个探针成功、两个 ECONNREFUSED，改 resolver 未改善。两个 Quezon 探针可能同运营者，不能推断整个 ISP 故障。所有 DNS 查询 NOERROR 不等于媒体可达。
- **C-PERF-LONG-01**：扩展真实电视长播工具，分别保存视频、主站/直播与 GitHub 更新源状态；记录 CDP JS 堆、解码/丢帧、缓冲、主线程长任务和服务 uptime。一项失败后继续保存剩余时间线，但最终仍退出 1，不能把忽略失败当作通过。首次运行因 GitHub 超时提前结束的原始结果保留。

使用方法和网络结果见 [NETWORK-TESTING](NETWORK-TESTING.md)，便携包可由 `tools/package-network-check.py` 重建。性能数值与解释见 [PERFORMANCE](PERFORMANCE.md)，完整脱敏证据在 [regional-performance](ux-evidence/2026-10-13-regional-performance)。应用仍为已经验证的 `2.3.0 playback-test.2`；本次仅添加诊断工具和测量记录，没有更改电视安装包、发布或关闭 issue。

## 2026-10-13：SDK 长订阅的退出资源清理（稳定性测试发现）

- **C-STAB-SUB-01**：`tools/test-subscription-cleanup.mjs` 打包完整生产 `client.js`，执行项目附带的真实 `webOSTV.js 1.2.13`，仅替换平台 `PalmServiceBridge` 边界。弹幕和投屏各重复订阅/退出 20 次，旧版均 **created=20 / cancelled=0**，证明“忽略迟到回调”没有释放 SDK 保存的请求/桥。新增保存请求句柄并执行幂等 `cancel()` 后，两条路径各 **20/20**；同时保持有效期间的事件正常、退出后成功/错误回调不再交付。
- **C-STAB-SUB-02**：重复退出只取消一次；SDK cancel 抛错或运行环境缺少句柄时不使页面清理崩溃，仍忽略迟到事件。这两个异常场景只验证容错，不能声称异常平台上的桥已释放。新门禁进入 `verify.sh`，旧/新 6 项结果及原始日志在 [稳定性本地证据](ux-evidence/2026-10-13-stability/local/REPORT.md)。
- 真机直播耐久工具同时记录 **SDK handle.cancel** 与 **danmakuStop 服务确认**，分别证明客户端句柄释放和服务器中继停止；不能以画面消失或没有弹幕 DOM 代替前者。电视执行结果另列于本轮稳定性报告，不把本地 SDK 边界测试写成真机证据。


## 2026-10-13：倍速异步切源、机翻退出与同页焦点耐久

- **C-STAB-SPEED-01**：真实 React 播放器与受控 Shaka/Luna 边界，延迟 html5 playurl 或 unload。旧版在退出、切视频、选正常速度、选更新的 1.5x、切画质后仍让旧 2x 请求给媒体赋源；包括已移出 DOM 的 video。八项中旧版 **1/8**（只有正常路径通过），新版 **8/8**：独立倍速意图代次阻止迟到赋源/播放，画质意图取消旧倍速意图，unload 中恢复 1x 会重建 DASH。正常 2x→1x 保持可用。首次画质夹具忽略请求 qn 导致超时，修正夹具后全部七个旧缺陷按实际赋源断言失败；两次旧结果均保留。[旧版最终](ux-evidence/2026-10-13-stability/speed-lifecycle/before-final/results.json)、[新版合并专项](ux-evidence/2026-10-13-stability/lifecycle-browser-after/results.json)。
- **C-STAB-SPEED-02**：候选 `stability-test.1` 真机遥控专项 **10/10**，原生 2x 实测时间推进率 **1.9935**，回到同位置附近 DASH 后 **0.9958**；返回释放播放器且恢复偏好。这是实际电视媒体时钟测量，不把浏览器受控解码器当作硬件验证；本片实际 640×480，不写成 4K 倍速。[真机结果](ux-evidence/2026-10-13-stability/regression/speed/results.json)。
- **C-STAB-MT-01**：英文界面 800 条字幕经真实 React/API 路径触发八个翻译批次。退出后再放行字幕正文，旧版新发八批；先放出四个工作请求、退出后再返回，旧版继续余下四批。旧版 **1/3**，正常翻译为通过对照；新版 **3/3**，过期轨道不再追加批次/重试/局部 UI 或完整缓存。已经发出的请求仍按原网络期限结束，不宣称立即中断全部在飞 HTTP。[旧结果](ux-evidence/2026-10-13-stability/subtitle-lifecycle/before/results.json)、[新版合并专项](ux-evidence/2026-10-13-stability/lifecycle-browser-after/results.json)。`test-subtranslate.mjs` 另验证退出后批次失败不能被当作可重试错误，原排序/翻译/cache/LRU 行为共 **13 组通过**。
- **C-STAB-FOCUS-01 / S-08**：`test-playback-lifecycle-tv.mjs` 在同一 document 三轮热身后、正式循环结束时各采至少 30 次（目标 32 次）真实 D-pad 焦点变化，保存 key/from/to 和全部毫秒样本，核对起点和导航路线相同。量的是 keydown→focused 类变更，不能称为面板绘制延迟。p95 >50ms 或相对前测增加 >max(10ms,50%) 触发调查；尚在执行的真机数值由最终报告填入，不预先记通过。
- **S-08 工具对照**：用实际 Chromium 和工具中的测量函数验证前后各 32 个变化、路线一致；强制第 12 次键调用失败，保留 9 个实际样本后仍释放自有监听器/observer。资源采样在测量清理之后执行，避免测试造成假泄漏；首次夹具把 Playwright 自有 observer 也计入，改为只跟踪目标 class observer，没有调整产品判据。Memory.getDOMCounters.nodes 是总节点，不是已分离节点数量；CDP HTTP 在飞计数不包含 Luna 桥/服务 WebSocket 或原生 HLS 的全部平台流量。


### 卸载中再次改倍速失败：第二轮稳定性修复

- **C-STAB-SPEED-03**：第一次 2x 取流已返回、DASH unload 暂停时选 1.5x，再让新取流失败。失败分别先于/晚于旧 unload 完成；旧候选两项均 **0/2**，实际 `loads=1 / unloads=1 / nativeSources=0 / rateCalls=0`，即 UI 退回 1x 而没有可播来源。共享卸载 Promise 和卸载前位置/暂停快照后，回滚先等待旧卸载结束，才加载 DASH，避免迟到 unload 清掉新流。[旧结果](ux-evidence/2026-10-13-stability/speed-unload-before/results.json)。
- **C-STAB-SPEED-04**：新增 **11 项**：两种失败顺序×播放/暂停、卸载中回 1x×播放/暂停、回 1x 后改画质×播放/暂停、native 已赋源但 metadata 未到时回 1x×播放/暂停，以及 2x→等待 1x→更新 1.5x。验证旧请求不赋源、不重复 unload、不在旧 unload 结束前 load、恢复原 37s 和暂停状态，三次意图以最新为准。原生播放快照在 pending seek 实际应用后才释放。[最终专项 22/22](ux-evidence/2026-10-13-stability/speed-unload-verified/results.json)含原八项倍速、三项字幕和新增十一项，完整加载套件现为 66 项。最终包真机重新验证由根报告列出，不沿用候选 1 耐久结论。
- 新夹具初版试图用鼠标点击加载遮罩下面的控件，另直接在 native 模式点击画质被产品已有规则拦截；这三项不能作为产品失败证据。改用真实遥控键在回 1x 后导航画质/速度，保留原错误结果；没有用 force click 绕过界面，也未改变产品判据。首次基础修复通过 2/2 后补全交错意图与暂停/进度测试，以最终 22/22 为准。可用 `LOADING_BASE_URL=http://127.0.0.1:5174 LOADING_FILTER='native speed|subtitle lifecycle' node tools/test-player-loading.mjs` 在独立 Vite 端口运行，默认仍是 5173。


### 真机暂停倍速往返定位：第三轮稳定性修复

- **C-STAB-SPEED-05**：候选 2 真机暂停在约 14.9s，切 native 2x 保持暂停/位置，返回 DASH 后实际 currentTime=0。增强工具等待 loading 消失和 15 秒定位窗口仍未恢复；时间线确认 `player.load` 收到 startTime=14.9，随后新 metadata/canplay 均为 0，不能归为工具过早采样。Shaka 在先前 unload 后已清空 assetUri，而 native src 由应用手动设置，因此下一次 load 跳过其内部卸载；现原生返回 DASH 时显式等待 `unload(false)`，让新 playhead 面对已重置媒体状态。
- 真实 React 专项加入这个**受控媒体边界模型**，旧版播放态通过、暂停态实际 0 秒（**1/2**），不再只检查传给 load 的位置参数。新版播放/暂停均在新 metadata 后实际恢复 14.9s；原八项倍速、字幕与卸载交错回归一起 **24/24**。另延迟新的 native detach，再退出或选更新 1.5x，**2/2**，过期 DASH 不加载、进度/暂停仍保留；完整加载套件现为 **70 项**。浏览器模型以真机观察为依据，不替代候选 3 的真实平台复测。[旧模型结果](ux-evidence/2026-10-13-stability/speed-paused-before/results.json)、[新版专项](ux-evidence/2026-10-13-stability/speed-paused-after/results.json)、[detach 取消专项](ux-evidence/2026-10-13-stability/speed-paused-detach/results.json)。

- **C-STAB-SPEED-06 / 最终真机**：候选 3 同一台 C4 暂停往返实际 **17/17**，暂停 21.5s→native 2x→DASH 1x 后仍是 21.5s/paused，随后继续播放实际推进；播放态 2x 比率 **1.9993**、恢复 1x **0.9930**。因此这次不是仅修正测试等待；候选 2 加强观测后仍失败，候选 3 显式 detach 后通过。保留[真机旧失败时间线](ux-evidence/2026-10-13-stability/speed-paused-tv-before/results.json)与[真机新通过时间线](ux-evidence/2026-10-13-stability/speed-paused-tv-after/results.json)。

### 直播重连观测与弹幕中继预算

- **C-STAB-LIVE-RETRY-01**：真机直播工具包装既有 `__liveDiag.push`，仅记录媒体 connect/retry/gave-up/playing 的安全类型、次数、代次和相对毫秒；`note('retry',{why})` 覆盖事件名的既有格式也能识别。聊天 event/frame 数另存，不能冒充媒体或 relay 连接次数。每次健康 playing 可以重置应用重试预算，断言同一失败段 attempt≤12、connect≤13、无 gave-up，并保留全部累计计数；这不等于 TCP 连接上限。
- **C-STAB-LIVE-RETRY-02**：`test-live-stability-monitor.mjs` 在 Chromium 执行实际工具注入函数，验证正常结束和中途工具失败 **2/2**；恢复原 request/push（含原来自有 push）、释放具名事件监听器/定时器/observer，导出数据不含输入的敏感文本或 URL。[本地工具结果](ux-evidence/2026-10-13-stability/live-monitor-local/results.json)。
- **C-STAB-LIVE-RETRY-03**：`test-live-relay-reconnect.mjs` 执行完整生产 `danmaku.js`，仅控制 WebSocket 和定时器，**6/6**：连接错误、打开后无数据即关闭最多四次；stop 后不新建连接/心跳；首次服务器数据将预算重置一次后仍有限（总连接数此时可为五）。stop 并未立即清除已有重试 timeout，旧 timeout 到时受 closed guard 阻止；不把这一点写成即时定时器清零。报告带模块 SHA256。[本地真实模块结果](ux-evidence/2026-10-13-stability/live-relay-local/results.json)。电视诊断没有暴露 relay 内部 WS 重连次数，此项真机不可测；本地模块测试不等于电视 socket 测量。


### 直播连续交付与独立房间历史对照

- **C-STAB-LIVE-CONTINUITY-01**：每分钟保存聊天 `lastFrameAt` 与事件 `lastEventAt`，聊天停交付 ≥120 秒时才调用同房间 `gethistory`；仅导出条数和时间，按北京时间 `+08:00` 解析。历史证明停交付后仍有新聊天才判 `active_room_relay_stale`；非聊天 event/心跳推进不能掩盖聊天停止。历史老旧、为空、失败只记未验证，安静房间不误判产品故障，也不能算弹幕验收通过。
- **C-STAB-LIVE-CONTINUITY-02**：确证条件包含新鲜历史时间，以及时钟偏差场景下停交付区间内两次历史继续推进；历史请求结束再采交付，避免探针期间已恢复的误判。生产 `danmakuState` 只导出安全相位/次数/时间，连接次数是模块诊断，不是电视 OS socket 数。短暂重连、媒体恢复、≥3 秒推进间隔或未确认交付记 `needs_review`，与硬失败分开；最终 `pass` 不能把待复核当全绿。
- **C-STAB-LIVE-CONTINUITY-03**：本地运行真机工具的实际函数 **21/21**，包括正常和中途失败的注入清理、10 种交付判据、安全字段、通过/待复核/失败三个结果、历史正常/非法/失败/抛错，以及超时取消一次、忽略迟到回调。见[工具自测与命令](ux-evidence/2026-10-13-stability/live-continuity-monitor/README.md)、[21 项原始结果](ux-evidence/2026-10-13-stability/live-continuity-monitor/results.json)。
- **C-STAB-LIVE-CONTINUITY-04 / 真机旧失败**：候选 3 完整 15 分钟后，原累计帧工具返回通过，但第 5–15 分钟聊天/事件一直 **216/956**；独立历史在北京时间 **15:02:00、15:08:12** 仍有新聊天。同判据复核 **FAIL**，不计 S04 通过。旧监测没有精确最后帧时间，保守以首次探针为上界，已证明至少 **371,927ms** 无新交付。原 JSON/日志未改，见[原始证据](ux-evidence/2026-10-13-stability/live-candidate3-stalled/README.md)与[同判据复核](ux-evidence/2026-10-13-stability/live-continuity-monitor/candidate3-reassessment.json)。此轮另有 1 次媒体重试、13.103 秒最大推进间隔，不能称为全程流畅。

前述 **C-STAB-LIVE-RETRY-03** 的四次预算是旧实现已测规则，不能证明长期恢复需求被满足。后续服务修复的完整候选仍须重新做真机耐久；本地 21 项只证明工具能识别交付缺失与清理自身资源。


### 候选 4：弹幕恢复、实际旧 WS 资源与暂停测量判据

- **C-STAB-LIVE-RETRY-04**：完整生产 relay 的 18 项受控传输/时钟验证，覆盖连接与认证各 10 秒期限、只有 op8/code=0 才认证、认证后立即/每 30 秒发送心跳及 20 秒回包期限、19 秒延迟容忍、安静房间持续心跳不误重连。连续失败按 3/6/12/30/60 秒退避，只有持续至少 30 秒且收到有效数据的认证连接恢复预算；7 段健康连接仍交付，短暂认证不能清空失败计数，持续失败达到退避上限后每分钟探测一次而不永久停止。旧 socket、send/error/close 迟到回调不能影响新连接，stop 即时清理所有自有定时器。合并下述 4 个实际 socket 用例为 **22/22**，旧源码在相同新合约下 **0/22**；其中包含新增诊断接口，不能说成 22 个独立产品缺陷。[实现与对照说明](ux-evidence/2026-10-13-stability/relay-after/README.md)、[新结果](ux-evidence/2026-10-13-stability/relay-after/results.json)、[旧结果](ux-evidence/2026-10-13-stability/relay-before/results.json)。本用例替代 C-STAB-LIVE-RETRY-03 的旧生命周期次数预算，保留其历史记录。
- **C-STAB-LIVE-RETRY-05**：真实 `ws-legacy@1.1.5` 本机 TCP/TLS/HTTP 升级测试，分别覆盖 TLS 挂起退出、TLS 完成但不返 101 时退出、OPEN 不回应 close 时退出，以及真实 10 秒握手超时→约 3 秒退避后重连→退出。以客户端 socket 的 destroyed/close、请求 close 或 upgrade、服务器端连接归零验收；新版 **4/4**，旧版四项均留下存活客户端 socket。每个连接独立 Agent 捕获并 abort 请求、destroy socket，不只断言 WS.close 被调用。首次 allowHalfOpen 服务器人为保留远端造成四项假失败，[原结果](ux-evidence/2026-10-13-stability/relay-after/initial-harness-failure.json)保留；修正夹具时未改生产代码。此处是在当前宿主运行实际旧库，不冒充旧电视或 Node 0.12 内的完整 TLS 回归。最终本地两条完整门禁均包含上述 22 项：[候选 4 本地报告](ux-evidence/2026-10-13-stability/local/final-4/REPORT.md)。
- **C-STAB-LIVE-CONTINUITY-05 / 候选 4 真机恢复**：完成 5 次直播开关和连续 15 分钟/16 样本，收到 **833 条弹幕、2857 个事件**；诊断直接记录 `heartbeat-timeout` 后自动重连、恢复 connected 和新事件，未重启 App，退出订阅/relay 回到基线。原始 **45 条检查中 43 通过、2 个 GitHub 更新源探针失败，exit 1**，不记整轮全过。第 14/15 分钟旧探针未保存 HTTP 状态，之后独立复测 HTTP 200 不能覆盖原失败或反推其原因。视频另有 1 次自动恢复和 **13.326 秒**最大推进间隔，流畅性为 NEEDS_REVIEW；原生 HLS 帧计数全 0 视为不可测，不能说零丢帧。现场证明这次心跳失联后的恢复，不确证候选 3 停交付或历史全请求失败的唯一根因。[原始结果](ux-evidence/2026-10-13-stability/final-tv-4/live/results.json)、[分项评估](ux-evidence/2026-10-13-stability/final-tv-4/live/assessment.json)、[现场说明](ux-evidence/2026-10-13-stability/final-tv-4/live/README.md)。
- **C-STAB-TOOLS-PAUSE-01**：`test-playback-lifecycle-tv.mjs` 旧暂停谓词仅检查 `after.time-before.time<0.15`，负向跳回 0 或仍在播放但采样相差很小会假通过。提取实际新函数，以正常暂停、明显倒退、未暂停、明显前进四组数值验证，旧判定仅 **2/4 正确**，新判定 `after.paused && Math.abs(after.time-before.time)<0.15` **4/4 正确**。[用例与复跑命令](ux-evidence/2026-10-13-stability/lifecycle-predicate/README.md)、[原始结果](ux-evidence/2026-10-13-stability/lifecycle-predicate/results.json)。这是测试工具假通过修复，不声称四组数值是电视上发生的故障；修正在最终本地门禁之后，仅用于后续真机循环，不回写旧候选结论。

### 2026-10-13：最终稳定性候选的完整真机观察

- Candidate 4 同一 document 实际 4K HEVC/50fps 元数据长播 60 分钟，61 个分钟样本、一次自然循环，180,118 新增解码帧/0 新增丢帧；主站/直播/更新源各 61/61。须保留已自动恢复的底层连接错误，不能将逻辑成功写成网络零故障。长任务、自然堆与 GC 后保留堆分开报告。
- 同包直播画质补测原画 qn10000→蓝光 qn400→原画实际播放 3/3，补足 smoke 单档房间的跳过但不改写原 skip；最终设置摘要、首页播放器与订阅状态核对通过。
- 本轮整体完成但保留三个发现：直播 13.326s 恢复间隔、更新源两次未知原因失败、同页退出后 GC 堆 +210,344 B。完整证据见 [稳定性实测报告](STABILITY-RESULTS-2026-10-13.md)，不可仅以长播通过推断历史故障根因或全机型稳定。

### 稳定性复核：直播 CDN 与更新检查

- **C-STAB-LIVE-CDN-01**：`liveStream.test.js` 覆盖完整签名备用地址、同画质/格式、所有 host 均失败时按最早失败顺序轮换、非法 host 不可兜底；旧版新增两项失败，新版 10/10。网络失败历史 60 秒过期，不将解码错误一律当 CDN 错误。
- **C-STAB-LIVE-STALL-01**：`test-live-loading.mjs` 真实 React + 受控媒体事件，14 项覆盖空缓冲 8 秒内取源、有缓冲 12 秒容错、短卡顿/暂停不重连、失败 host 过期。旧版 8 秒边界失败。该时间仅指重试/赋源，不指电视恢复画面。
- **C-STAB-UPDATE-01**：`test-update-recovery.mjs` 实际 client 模块 + Luna 边界控制，10 项覆盖正常/Base64/网关/格式错误/连接重置/双源失败/单源和双源悬挂。每路 7 秒逻辑期限、最多两路、客户端 cancel；时钟加速不当作现场网络耗时。旧版 2/9，新版最终 10/10；已加入 verify 默认门禁。
- 结果与真机尚未验证范围见 [稳定性修复报告](STABILITY-FIXES-2026-10-13.md)。

### 2026-10-14：Links 杜比视界与音轨实播核对

- **C-AUDIO-SOURCE-01**：LG C4 当前安装包、有效会员会话，Linksphotograph《和李现，攀登人生第一座雪山》`BV1SSQLBREVV` / cid `37534502406`，qn126 接口只提供 AAC 65,673 / 108,071 / 189,261 bps，`dash.dolby.audio`、`dash.flac.audio` 均无候选。实际激活视频 `dvh1.08.07`、3840×2160，音频 `mp4a.40.2` / 189,261 bps：已选最高可用音轨，AAC 不表示杜比视界失效。
- **C-AUDIO-SOURCE-02**：相同电视及会话，对照 `BV1kX4y197P4` / cid `1127214165`，API 提供 `ec-3` / 1,024,203 bps；应用自动选择该音轨与 `dvh1.05.07` / 3996×2160。实际播放 2.333→10.875 秒，视频帧 197→403，音频解码字节 942,080→2,039,808，无媒体错误。正对照证明当前播放器可自动选择并解码 E-AC-3；不证明音响实际输出 Atmos。
- 结束恢复 Links 视频原进度、播放状态与设置，未部署或修改播放器。接口原始签名、账号字段及用户观看进度不导出。证据：[安全汇总](ux-evidence/2026-10-14-audio-selection/results.json)。短时音轨验证不代替耐久测试，也不代表所有 Links 视频只有 AAC。


### 2026-10-14：会员身份与最高可用画质

- **C-MEMBER-01**：新安装及旧默认 1080P 迁移为自动；旧非默认档、新版明确手选 1080P 保留。`qualityPreference.test.js` 同时检查有效/年度/过期/退出会员，以及自动选档的 4K 面板限制与仅提供 1080P 的账号响应。已注册 verify。
- **C-MEMBER-02**：真实 React/受控接口与解码器验证会员标识、自动请求 qn127 后实际加载最高提供的 qn120、手选 1080P→回到自动；请求顺序必须为 127→80→127，偏好仅成功后写入。旧 HEAD 的 App/storage/PlayerPage 对照 0/2，新版基础路径 2/2；控制解码器不证明硬件兼容。
- **C-MEMBER-03**：大字号完整档位菜单从自动到最末 360P 遥控可达，焦点与菜单均在屏内。包含该项的扩展夹具 3/3；截图已人工检查。[证据](ux-evidence/2026-10-14-membership/)。
- 固定画质的真机测试工具同时设置 `qualityMode: manual`，避免继承用户的自动模式而测错档位。音轨的源对照见上节；真机结果完成后单列，不以本地夹具代替。

- **C-MEMBER-TV-01**：`member-test.6` 包指纹匹配后，LG C4 会员与自动画质专项 6/6（含恢复）：Links 自动 4K DV→遥控 1080P→自动 4K DV，跨视频自动 Profile 5 + E-AC-3，实际 readyState=4、尺寸/编码/时间与解码计数核对。首次早于 metadata 的工具误判保留，等待真实媒体就绪后同包通过。[结果](ux-evidence/2026-10-14-membership/tv-results.json)与[说明](MEMBER-EXPERIENCE.md)。

## 2026-10-14：Nerd 信息开关

- `tools/test-player-loading.mjs`：默认隐藏且保留清晰度操作；设置页鼠标与遥控切换，重载后保留；显示实际音视频编码、3840×2160/60fps、完成媒体响应的累计字节及主机名（不泄露签名查询参数）；关闭后不挂载面板。旧 PlayerPage 对照无法显示面板，测试失败。
- `tools/test-live-loading.mjs`：直播默认隐藏，共用开关；不可读的原生音轨/下载计数显示 —。受控浏览器验证不等于真机物理画面验收。


## 2026-10-24 — #50 / #51 / #52：取流风控恢复

- `tools/test-playurl-risk.mjs`：真实 service.js + 隔离 HTTP/磁盘；修前 UGC/PGC 风控不能恢复、WBI voucher 误作成功，8 并发无恢复、重置方法不存在；修后涵盖单次重试、共享刷新、5 分钟冷却和重启持久化、刷新/写盘失败、退出登录及迟到 Set-Cookie、健康流/无关接口不刷新。
- `tools/test-node8/risk-runtime.js`：ES5 隔离夹具，在官方 SHA256 校验过的 Node 0.12.2 / 8.17.0 二进制运行生产服务，验证真实旧运行时恢复与持久化。macOS 二进制测试不等同于 webOS TLS 或 Linux 容器验证。
- `tools/test-tv-ux.mjs`：`-351` 和 `code=0 + v_voucher` 均显示取流失败；二维码像素可解码，保留原始 code / voucher 标志，未泄露 voucher 值；CDN 无媒体时明确未测试。
- `tools/test-session-proxy.mjs`：遥控到达重置入口、保留 SESSDATA、同步前端标识及冷却提示。
- `tools/test-player-loading.mjs`：仅 voucher 的响应显示风控提示，不初始化解码器或反复取流。
- `tools/test-risk-recovery-tv.mjs`：真实 SPI 手动重置、账号保持、冷却与 4K 起播；不将可播放的本地电视当作复现报告者风控。

### 2026-10-24：故障报告保留恢复前后的证据

- `playbackDiagnostics.test.js`：风控 -352 后成功重试保留两次 HTTP/API 结果，自检失败不覆盖实际播放故障；最近请求上限 8 条，快照互不影响；HTTP 503/non-JSON、超时、冷却分类且不存响应正文、Cookie 或 voucher 值。
- `diagnosticReport.test.js`：报告含公开视频标识、请求画质、耗时、身份恢复结果及登录布尔状态；URL 和认证字段在截断前脱敏；兼容未提供新字段的旧服务。
- `test-node8/risk-runtime.js`：实际服务风控恢复后，断言诊断同时保留原始 -351 与最终成功结果；在官方 macOS Node 0.12.2/8.17.0 二进制执行，隔离上游夹具，不代替旧电视 TLS 实测。
- 记录只保存在当前服务进程内；重启服务会清空。报告经用户扫码提交，不自动上传。

### 2026-10-24：发布前长测的中断不能计为通过

- 首次 45 分钟真机计划运行约 40 秒后播放器退出、页面隐藏；分钟 1 样本失败，但主站、直播、更新接口及服务存活均正常。保留中断记录，待确认现场后重新计时，不将本地压力测试替代真机长测。
- 本地故障压力扩大到 `STABILITY_ROUNDS=500`：20/20 场景通过，23,000 helper / 4,000 proxy 操作，24,500 个 helper request 全部关闭。证据见 `docs/ux-evidence/2026-10-24-longtest/`。
## 本地最小化诊断与主动导出（2026-10-22）

C-DIAG-PRIV-01：来自真实 #50/#51/#52。旧版中文风控提示经 ASCII 过滤确实只剩 `B`；旧版 `code=0` 不检查媒体流，且无流误用“view/pagelist 无 cid”文案。新增 `diagnosticReport.test.js` 的正对照断言保留旧过滤结果，验证新报告保留 -351/-352、区分无 cid / 无流 / voucher、支持 UGC data 与 PGC result 包装；数值与枚举白名单、字段限长、总长 1800 ASCII 字符，超限整行截断并标记。随机标签、用户名、IPv4/IPv6、Cookie、Token、BV/标题、完整 URL 及原始错误对象不得进入报告。

C-DIAG-PRIV-02：`tools/test-diagnostic-privacy.mjs` 使用真实 React + Chromium 输入，所有外部请求由夹具拦截。8/8：-351、-352、code0+voucher、code0+空流、断网、正常流、英文、西文。诊断先显示本地预览，遥控右键/确认主动生成二维码；截图经 jsQR 解码等于预览全文。二维码生成没有 GitHub 请求，未执行真实扫码/提交。原始错误缓冲与最近起播夹具故意注入敏感内容，面板与报告均不包含这些值。首轮发现导出按钮 ID 不符合 `content-row-col` 的导航规则，改为 `content-9-1` 后遥控测试通过。

本轮同时通过：startupTrace + diagnosticReport 14 项 Node 测试、原有 API 提示 10 项、原有 CDN 诊断 4/4、设置/离线 UI 14/14、播放器诊断 2/2；中英西文案覆盖通过，Vite 生产构建成功，7 个生产 JS 包按 ES2016 解析通过，12 个未修改服务文件按 ES5 解析通过。使用已有依赖的本地副本，未安装/升级依赖。

证据：[诊断结果](ux-evidence/2026-10-22-private-diagnostics/privacy-results.json)、[CDN 回归](ux-evidence/2026-10-22-private-diagnostics/cdn-results.json)、[播放器回归](ux-evidence/2026-10-22-private-diagnostics/player-results.json)、[脱敏示例](ux-evidence/2026-10-22-private-diagnostics/example-report.txt)、[浏览器截图](ux-evidence/2026-10-22-private-diagnostics/preview-and-export.png)。

边界：未部署、未发布、未跑真机/真实旧 Node 运行时。ES2016 解析和现代 Chromium 不代替旧电视验收；更新后的真机 QR 断言仅维护、未执行。没有改变播放恢复、设备标识、DAU 任务或任何上报后端。

### 同日发布前补验（未发布）

C-DIAG-PRIV-03：发布前扩展同一浏览器专项，遥控左键回到诊断入口，再右键/OK 隐藏并重新显示二维码。另将所有白名单字段填到允许上限：1794 字节 ASCII 正文、2190 字节 URL，整行截断标记保留；与产品相同的 3px/module SVG 为 495px，经真实浏览器截图和 jsQR 解码逐字匹配。专项 9/9；这不是电视屏幕扫码测试。

`verify.sh --no-tv --ux` 退出码 0：设置 UX 68/68、播放器 76/76、直播 15/15、片尾 26/26、自动 CDN 7/7、CDN 诊断 4/4，以及全部本地逻辑、三语覆盖、服务稳定性、ES5/ES2016 语法与生产构建通过。已有 Dolby 35 分片外部 corpus 缺失用例跳过，不计通过。已有依赖副本完成 IPK 打包，仍为 2.4.0 的本地验证包，未安装或上传。

发布仍阻挡：Docker `info` 和镜像只读检查分别 15 秒无响应，管线明确跳过真实 Node 0.12/8；本轮约束不允许操作电视/手机，故真机 UI 截图、二维码解码与 `--full` 未执行。没有把解析测试、现代 Chromium 或退出码 0 当作全部门禁通过。未推送、未创建 tag/PR/release。证据：[安全汇总](ux-evidence/2026-10-22-private-diagnostics/pre-release/summary.json)、[管线日志](ux-evidence/2026-10-22-private-diagnostics/pre-release/verify-local.log)、[二维码结果](ux-evidence/2026-10-22-private-diagnostics/pre-release/privacy-results.json)。

### 同日实际旧运行时补验

C-DIAG-RUNTIME-01：Docker 正常启动/重启未恢复后，经官方 SHA256 验证的 Darwin x64 Node 0.12.2 与 8.17.0 直接执行原 `run8.js`，两者均通过服务加载、WS 片段保护、隔离文件中的登出持久化、代理就绪、排队截止时间、新连接 GET 重试、真实匿名 API、诊断模块与排行榜检查。没有登出电视账号。`test-native.sh` 对错误运行时返回 2，防止现代 Node 误计为旧版本通过。首次工具启动的 `-r` 不受 Node 0.12 支持、macOS `/var` 路径别名校验问题均已修正；最终用同一运行器重跑通过。

这是实际 Darwin 旧 Node 测试，不是语法解析，也不替代 Linux/webOS 集成。电视开发连接及官方 2.4.0 包哈希可核对，但全局前台查询被系统拒绝，biliwebos 无 CDP 页面，不能确认电视空闲；本轮未部署、未启动应用、未播放视频或改账号。真机验收仍未完成。证据：[运行结果](ux-evidence/2026-10-22-private-diagnostics/native-runtime/results.json)、[脱敏日志](ux-evidence/2026-10-22-private-diagnostics/native-runtime/run.log)。

### 同日人工扫码回执（典型测试码通过）

C-DIAG-SCAN-01：用户扫描候选浏览器界面渲染的典型 synthetic 诊断二维码，先反馈“是的，是github。”在进一步明确询问是否自动带上 `[diag] v2.4.0` 标题和诊断正文后，用户确认“有的。”典型测试码的手机扫码 → GitHub → 标题/正文自动预填人工流程通过；逐字正文和精确仓库路径由此前程序解码检查覆盖，不额外推断用户逐字核对。此码不是最大负载码，亦非电视屏幕输出，电视 UI/扫码门禁仍未验收；无需提交 issue，未据此部署或发布。证据：[人工回执](ux-evidence/2026-10-22-private-diagnostics/manual-scan.json)。

真机待办更新：用户随后要求“电视如果在忙别的就不要弄了”。当前因前台查询权限拒绝而无法确认空闲，真机验收暂缓；不切换、操作或安装测试 TV，不绕过权限查询。保留全部已有通过记录，不将暂缓记为通过或门禁豁免，未发布。本次仅更新待办，未启动更多检查。

## WBI 异常密钥缓存恢复（2026-10-23）

- **C-WBI-RECOVERY-01**：用 `d5576e3` 的真实 `wbi.js` 正对照，首次 nav HTML/503 或缺少密钥的响应被缓存为两个空串；第二次仍不获取已恢复的接口，实际 `signWbi` 的摘要退化为不含 mixin 的 MD5。最终同一 18 项单测旧源 **5 通过 / 13 失败**，新源 **18/18**。失败是一个缓存缺陷及其边界断言，不是 13 个独立产品故障。验证完整密钥、匿名 `code=-101`、URL 参数、成功后开始 TTL、过期失败后恢复与时钟回退。
- **C-WBI-RECOVERY-02**：真实浏览器 `client.js` 的 proxy/bridge/Luna 三条传输路径，缺少密钥、HTML、断网与实际 -351 四类夹具；最终 **13/13**，旧源 **7 通过 / 6 失败**。无效密钥时不发 playurl，下一次独立请求重新获取密钥且签名经独立 Node MD5 oracle 核对；正常匿名密钥被缓存。-351 原样保留，不自动重试或重置身份；全部外部请求拦截，localStorage 保持夹具初值。第 13 项在旧 nav 未完成时改变会话代际，保证旧请求被拒、新请求成功。
- **C-WBI-RECOVERY-03**：复审发现本轮初稿的 pending 合并跨越会话代际，真实 client/storage/wbi + `api.logout()` 内存夹具复现新会话首请求误报 `Account session changed`。已移除非必要合并，保持原有独立获取行为；最终新旧源均正确拒绝旧请求并允许新请求。没有真实登出账号。该未发布初稿回归不计为线上 bug。

证据和复跑命令：[本轮说明](ux-evidence/2026-10-23-wbi-recovery/README.md)、[安全汇总](ux-evidence/2026-10-23-wbi-recovery/summary.json)。未证明此缓存缺陷是 #50/#51/#52 的现场根因，未变更设备标识或遥测；电视空闲未知，真机门禁继续暂缓。


## 推荐长按不感兴趣（2026-10-23，本地候选）

- **C-RECOMMEND-01**：隐藏偏好 15 项 + 推荐上下文白名单 4 项，通过 `npm test` 和默认 verify；仅存最多 500 个视频键，覆盖重复、容量、坏数据、存储读写失败、PGC/直播排除及禁止 metadata 持久化。总 npm **152 通过 / 1 原有 Dolby corpus 缺失跳过**。
- **C-RECOMMEND-02**：实际 client 模块在 Luna/bridge/proxy 边界 **28/28**，覆盖空查询 WBI 签名、固定 reason 1/CSRF 表单、缺登录/上下文零请求、业务错误、10 秒准备期限、20 秒写入期限、断连与格式错误结果未知、代际/会话变更及迟到 cookie/写入阻断。不将 mock code=0 当作真实服务器写入通过。
- **C-RECOMMEND-03**：真实 React 与受信键盘/鼠标 **31/31**。短按仍播放，长按必须松手后重新确认；登录/匿名/缺上下文、重复确认、失败重试、结果未知、尝试撤销与本机恢复、菜单关闭后同账号成功/换账号拒绝、缓存/刷新/分页去重、末张/全隐藏、其他列表隔离及 en/es 1.25 倍字号。旧 `18f7a95` 入口正对照 **0/1**，表示尚未实现此新功能。
- **C-RECOMMEND-04**：混合指针/遥控后静止指针抢焦点确有失败（修前套件 **29/30**）；捕获遥控键时结束指针焦点所有权后，相关 **8/8**，最终完整包含此例 **31/31**。全隐藏加载中 Back 回侧栏、迟到页抢回焦点另有独立正对照 **0/1 → 1/1**；保留空注册状态的合法焦点恢复。
- **C-RECOMMEND-05**：最终焦点修改后原有 UX **68/68**、构建和 7 个 legacy JS 的 ES2016 解析通过；会话 **9/9**、WBI **13/13** 在该 UI 小修之前通过，相关模块其后未改。翻译 321 源码键 + 68 动态/额外键覆盖及三语格式通过。语法不是实际旧运行时或 TV 验收。

[本轮报告与原始结果](ux-evidence/2026-10-23-recommendation-feedback/README.md) 保留真实缺陷正对照、初期夹具失败和热更新干扰记录。所有外部请求被拦截，未试写真实负反馈；本轮未操作电视，空闲未知，真机门禁暂缓且未豁免。版本仍 2.4.0，未推送或发布，不声称推荐算法效果或已解决播放 issue 根因。

## 分级账号修复（2026-10-23，本地候选）

- **C-ACCOUNT-01**：控制器 **67/67**；白名单结果、有效/失效/未知登录、部分检查超时、同操作合并、跨操作锁、会话变化、明确失败与未知结果、迟到响应一次性清理均覆盖。WBI **22/22** 包括清理前请求不能回填旧签名材料。
- **C-ACCOUNT-02**：服务单元 **34/34**、生产 service.js VM 集成 **12/12**；确认/冷却、固定匿名端点、TLS 校验、身份/Set-Cookie 校验、分阶段磁盘失败保留旧值、退出中断、旧启动重试/迟到写保护。删除条件写保护的内存变体触发失败正对照。真实 Darwin Node **0.12.2 和 8.17.0 各 13/13** 执行新模块内存测试，不启动真实服务或账号。
- **C-ACCOUNT-03**：实际 client/storage/WBI/controller 打包边界 **49/49**。包含 SDK onFailure 的业务错误保留、bridge、缺失服务、成功/未知后的本地旧设备缓存清理、会话代次、条件写、并发填入后的权威值只读一次与读取中换账号。并发读回缺口修前 **39 通过/8 失败**，修后完整 **49/49**。
- **C-ACCOUNT-04**：实际 React + webOSTV SDK + 受信键盘/鼠标 **23/23**，覆盖检查、缓存刷新、单独确认、默认取消、长按、同操作重复、关闭重开、失败/未知、账号变化、重新扫码取消、en/es 1.25 倍字号。HTTP/WS 全部受隔离边界控制，最终页面错误/HMR/禁止写入/非可信输入均为 0。旧 HEAD 缺入口 **0/1**；仅在浏览器响应恢复 armed=false **0/2**；英文确认页静止指针抢焦点修前绘制后 **1/2**，修后定向 **3/3**。实际看图复核默认取消，避免过早 DOM 断言误过。
- **C-ACCOUNT-05**：npm **190 通过/1 原有外部 Dolby corpus 缺失跳过**；服务生命周期 **20/20**、初始化故障 **8/8**。现有推荐 UI **31/31**、UX **68/68** 后又收口条件拒绝读回；最终再跑会话 **9/9**、WBI **13/13**、推荐 API **28/28**、更新恢复 **10/10**。最终构建、7 JS 的 ES2016 解析、15 服务/预加载/fixture 文件的 ES5 解析与三语覆盖格式通过。语法检查不是运行时/TV 验收。

[完整证据与阶段说明](ux-evidence/2026-10-23-account-repair/README.md)、[源码哈希与计数](ux-evidence/2026-10-23-account-repair/summary.json)。未使用真实账号、重建设备或向上游提交负反馈；SPI 返回 b_nut、旧 TLS、真实 webOS/Luna 与电视 UI 门禁仍待验证。电视空闲未知，不安装/启动，未发布。此前本地提交的自动审批拒绝未重试；当前功能和不感兴趣共存于未提交工作树。

## 当前视频 / UP 两项反馈（2026-10-23，本地候选）

- **C-RECOMMEND-06**：官方 reason 仅允许数字 **1/4**；实际客户端 mock **94/94**，含同上下文/账号/reason/动作的在途合并，不同 reason、撤销和账号分别派发；准备阶段 CSRF 更新、派发后固定 token、会话改变和迟到响应隔离。无真实账号反馈。
- **C-RECOMMEND-07**：UP 稳定原始作者 ID、账号/匿名范围隔离与恢复单元 **16/16**，加视频偏好 15 项和 reason/上下文 5 项进入 npm/default verify。每范围 500 作者、最多 8 范围；存储失败、重复、坏数据、字段白名单、跨账号均覆盖。当前 npm **207 通过/1 原有 corpus 缺失跳过**。
- **C-RECOMMEND-08**：完整两项 UI **62/62**（保留原 31 项），覆盖登录/匿名/身份缺失、两项遥控/指针、正确 reason 撤销、本机恢复、重复、未知、账号变化、分页/刷新、全隐藏及三语大字号。全部非 Vite HTTP/WS 拦截，26 次提交/6 次 cancel 均为 mock。
- **C-RECOMMEND-09**：缺 UID Cookie 回写循环正对照：实际 Home 模块修前 **7 通过/2 失败**、20 轮 20 请求，修后 **9/9**、普通回写只请求一次；原生客户端浏览器另有失败/修后对照。缺 UID 实际换 session/UID 仍刷新，同有效 UID token 刷新不重载。身份值仅内存比较，不进入请求键。
- **C-RECOMMEND-10**：全 UP 隐藏恢复与重试 footer 复用 ID 造成双焦点，修前截图和失败保留；注册时校准 DOM 焦点后定向 **2/2**（含 native Cookie case），完整 **62/62**。共享焦点修后原 UX **68/68**、账号修复 UI **23/23**；账号控制器 **67/67**、传输 **49/49**，无覆盖既有改动。
- **C-RECOMMEND-11**：构建、7 个生产 JS 的 ES2016 解析、378 源码翻译键 + 70 动态键及三语格式通过；只是语法/浏览器检查，不替代真机和旧服务运行时。

[两项版本证据](ux-evidence/2026-10-23-two-feedback-reasons/README.md)、[源码哈希和计数](ux-evidence/2026-10-23-two-feedback-reasons/summary.json)。未向真实账号试写；电视空闲未知且真机门禁未豁免。账号修复先前限制仍保留，未提交/推送/发布，未重试被拒的 Git 操作。
## 透明控制栏、推荐预览与粉丝数（2026-10-23，本地候选）

- **C-CONTROLS-01**：真实 React + 受信键盘/鼠标隔离测试 **23/23**；亮暗 1080p/720p、1.25/1.4 倍字号、底部实际封面预览、Down/Back 焦点、五秒隐藏、弹窗/推荐固定、暂停、seek、两类长按及空/失败推荐。旧版缺预览 **0/6**，真实 720p 控件越界截图保留。
- **C-CONTROLS-02**：评论侧栏遮字幕正对照 **0/1**；修复剩余视频区域布局后通过。最终追加 5 个已有用例的作者 ID/缓存重显/侧栏外边框断言 **5/5**，不算 28 个独立用例。两个最终运行源码哈希相同、稳定。
- **C-FOLLOWERS-01**：粉丝缓存单元 **14/14**，实际 React hook **8/8**；规范 ID、真实零、坏值/异常/期限、并发合并、缓存上限、迟到重试、切作者/视频和首次渲染旧值隔离。浏览器含长 UP 名字、已知数值/零/未知/失败；无实际账号操作。
- **C-CONTROLS-03**：原播放器加载 **76/76**、片尾 **26/26**，执行于最后评论区几何修复之前；该最后差异由最终 23 项及补强 5 项覆盖。npm **221 通过/1 原有外部 Dolby corpus 缺失跳过**。最终构建、7 份生产 JS 的 ES2016 解析、380 源码翻译键 + 70 动态键和三语格式通过；语法不是旧运行时验证。

[证据与截图](ux-evidence/2026-10-23-player-controls/README.md)记录了最终 706 个非 Vite HTTP 和 46 个 WebSocket 拦截，页面错误、非可信输入和非预期 mock 写入均为零。本轮未操作电视、手机、桌面前台或真实账号；真机/旧 Chromium 门禁仍待完成，未提交/推送/发布。

### 透明渐变复核（同日后续）

- **C-CONTROLS-04**：研究真实 YouTube TV 公开画面后，只调整播放器 CSS 渐变和字形/图标阴影。原 23 项加本地 SVG 海岸、窗景两项，最终 **25/25**，生产源码前后哈希稳定；不将这 25 项与原 23 项相加。实际查看两种场景及最终 1080p/720p 亮白截图，连续画面细节透出且字形可读。
- **C-CONTROLS-05**：同场景隐藏/展开控件截图逐行亮度回归，旧图像素门槛正对照 **0/2**、新版 **2/2**。标题区最低细节保留率约 26% → 87%，按钮区约 26% → 64%；窗景入口 16px 最大衰减跳幅 0.253 → 0.030。指标是合成截图细节保留，不是物理透射率或通用文字对比度。旧采集报告的 2/2 仅表示截图成功。

[本轮截图、方法与复跑命令](ux-evidence/2026-10-23-player-transparency/README.md)、[最终结果](ux-evidence/2026-10-23-player-transparency/final/results.json)。全部非 Vite HTTP/WS 受隔离控制，未使用真实媒体/账号或操作硬件；本轮最终构建通过，未代替 TV 与旧运行时验收。

### 本周范围冻结后的最终回归

- **C-WEEKLY-FINAL-01**：透明版生产代码冻结，116 文件起止 SHA256 一致；18 套浏览器相关脚本全部通过。控制栏 25、粉丝 hook 8、加载 76、片尾 26、两类反馈 UI 62、账号 UI 23、原 UX 68 与字幕/会话/直播/隐私/二维码等完整回归均使用最终源码。13 张播放器截图实际复核，含 720p/1080p、明暗、大字号、推荐展开、字幕与评论侧栏。
- **C-WEEKLY-FINAL-02**：npm 221 通过 / 1 既有外部 corpus 跳过；适用 verify 层 1–2、三语与版本一致性通过。真实 Darwin Node 0.12.2/8.17.0 的 13 项账号 fixture 及完整 service runner 均通过；后者只含匿名上游 GET，buvid=false 不计 SPI b_nut 通过。构建、7 JS ES2016 解析、app + service 打包和 87 包内源文件逐字节校验通过。
- **C-WEEKLY-FINAL-03**：执行前修补 12 个旧测试脚本的 HTTP/WS/Service Worker 隔离及独立端口，产品断言未放宽。测试专用 Vite/浏览器清理。没有真实账号变更或电视操作；实际 webOS、旧 Chromium、TV 扫码/遥控和原现场账号验收仍未完成，未提交/推送/发布。

[最终证据、构建指纹与发布待办](ux-evidence/2026-10-23-final-regression/README.md)。


## 2.5.0 合并候选（2026-10-24）

- **C-ACCOUNT-06**：真实匿名 SPI 返回合法 Base64 `b_4`（包含 `+`、`/`、`=`），且可能完全没有 Set-Cookie。原手动修复模块错误地拒绝该响应。相同 fixture 修前失败、修后成功；未返回可选 b_nut 时移除旧值，不生成替代值。仍拒绝分号/注入、重复/错误域/过期 b_nut。生产模块在隔离临时目录连接真实匿名端点成功，无用户账号和电视操作；实际 Darwin Node 0.12.2 / 8.17.0 各通过 14 项内存持久化/生命周期用例。[正对照与结果](ux-evidence/2026-10-24-integrated/repair-protocol/)
- **C-ACCOUNT-07**：生产 service.js 的手动修复与自动风控恢复互斥，共享持久化 5 分钟冷却；手动修复开始后旧 bootstrap 代次失效，失败也不能使旧排队初始化继续覆盖设备标识。集成测试 13/13，实际客户端传输 45/45；前端缺标识统一请求服务补齐，不再另发 SPI/写回 cookie。

本次包含 UP 粉丝数、透明控制栏、当前视频/UP 不感兴趣、账号修复、WBI 缓存与诊断增强。用户先要求完成本地验证，随后允许真机测试；最终候选长测进行中，正式发布仍待完成。后续完整回归结果见 [合并验证记录](ux-evidence/2026-10-24-integrated/README.md)。

- **C-INTEGRATION-250**：合并版基础 UI 70、会话 10、反馈 UI 62、账号 UI 23、控制栏 25、加载 77、片尾 26、直播加载 15 项通过。真实联网旧匿名菜单断言误拒新增反馈入口，53/1/3；要求两项反馈存在并保留匿名操作限制后，重跑 54/0/3。冷却文案最终同步为 5 分钟，补测三语覆盖与账号 UI 23 项；见合并验证记录，不把跳过项计入通过。

## 2026-10-24：推荐控制栏滚轮展开与动画

- `tools/test-player-controls.mjs`：受信滚轮向下、方向键向下均拉起约半屏推荐区。旧实现 0/2（滚轮不展开，方向键无中间帧），修后正对照 2/2，完整控制栏套件 28/28。
- rAF 采样实际屏幕几何，至少三个中间位置证明过渡不是瞬间跳变；覆盖快速反向返回、720p 大字号、减少动态效果设置、展开后列表原生滚动与到顶收起。原播放状态保持。
- 证据：`docs/ux-evidence/2026-10-24-shelf/`。浏览器媒体为隔离替身，硬件播放与真实电视 UI 单独记录。

## 2026-10-24：两排推荐、内容连续与逐排滚动

用户真机观察发现先替换预览会造成“卡片先消失一半”。新增同一图片节点贯穿展开/收起的正对照，改前 0/1。两排完整可见且布局高度恒定改前 0/1，逐排过渡改前 0/2；最终 36/36 通过，包括收起重开焦点恢复、720p 大字号、六倍 CPU 限速、小幅滚轮累计、反向输入与减少动态效果。证据：`ux-evidence/2026-10-24-two-row-controls/README.md`。用户要求后续仅本地测试，最终版不宣称真机验收或长测通过。


## 2026-10-24：推荐卡片保持列表页规格（撤回 2.5.0 后）

- 用户澄清两排应由控制栏向上延伸容纳，不能缩成横向小卡。新增本地外观对照：推荐卡片使用列表页 video-card 的 16:9 封面、两行标题、元信息、内边距、背景和圆角；同宽参考卡片的计算样式须一致。旧 v2.5.0 正对照失败（横向小卡），新版通过。
- 两排完整卡片的实测高度决定展开高度；1080p 和 720p／1.4 倍字号验证两排边界，展开前后布局高度不变。小屏大字号时控制区允许移至屏幕上方，向上／返回恢复可见焦点，不压缩卡片。
- 滚轮距离按实际卡片布局高度和行距计算，不使用焦点放大后的尺寸或旧 14px 常量。小幅累计、正反向、遥控逐排动画、连续节点与 CPU 限速检查仍保留。
- 展开浏览推荐时暂时隐藏字幕，收起后恢复到控制栏上方，避免字幕在顶部只露半截；字幕选择与播放状态不变。
- 本轮仅本地浏览器合成媒体夹具与构建；没有重新发布或部署电视。完整证据见 `docs/ux-evidence/2026-10-24-full-size-cards/`。


### 2026-10-24：粉丝数淡出时序

控制栏隐藏时采样真实 opacity 过渡，已加载的粉丝数字须保持同一节点与文本直到整块淡出；再次显示及展开推荐不闪空、不重复请求。旧代码正对照 0/1，新版相关浏览器 6/6、Hook 9/9；换视频／UP 首帧与迟到响应仍隔离。证据：`docs/ux-evidence/2026-10-24-follower-fade/`。


### 2026-10-24：透明控制栏文字

使用同一合成明暗背景保存前后截图，检查加重白字与细黑边，选中按钮仍为清晰深字；同时保持透明度像素阈值及推荐卡片样式不变。1080p／720p、大字号、长 UP、字幕与评论侧栏等相关回归 15/15，构建通过；证据见 `docs/ux-evidence/2026-10-24-control-legibility/`。


### 2026-10-24：2.5.1 真机发布回归

初次动画采样 7/8，功能专项亦在展开采样不足处失败；保持推荐滚动容器状态不变后，最终包动画 8/8、粉丝淡出连续性通过、功能专项 13/13、本地控制栏 38/38。保留失败样本和阈值，不将 rAF 当作实际呈现帧率。完整管线／普通真机回归与最后 CSS 补修的验证范围分开，见 `docs/RELEASE-2.5.1.md`。
## #66 弹幕设置补齐（2026-11-06，本地）

补齐前（`cb15e85`）直播控制栏只有弹幕／画质／互动，外观设置仅开播读取，无法在直播中调整。本轮新增直播播放中设置，与点播共用外观偏好，立即应用、取消未确认选项、关闭恢复焦点，不重新取流或订阅聊天；保留点播专用偏好。逐档检查 24 个数值选项与 4 个类型开关，覆盖保存、重启恢复与实际渲染。最终 `verify.sh --no-tv --ux` 退出码 0，UI 75/75、弹幕渲染 14/14、直播 16/16。没有真机或发布验收；可选 Dolby 捕获片段检查跳过。[需求表、截图与结果](ux-evidence/2026-11-06-issue66-completion/README.md)。

## 人物遮罩连续播放与原生回调（2026-11-07，未发布）

- **C-MASK-PARSER-01**：`test-danmaku-mask.mjs` 基础 5 项通过，覆盖 URL 白名单、索引边界、gzip 帧边界／重复时间戳／有界未来选帧、当前轮廓 80 ms 期限和压缩／解压预算。不将可选真实文件参数各自增加的检查计入基础 5 项。
- **C-MASK-VECTOR-01**：本次矢量渲染专项 7 项通过，包含 `MASK_VECTOR_FILE` 启用的真实源六倍 CPU 限速可选检查；默认独立工具为 6 项。覆盖稳定 SVG 遮罩、受限几何处理与边缘留白；普通弹幕渲染另有 14 项通过。单个闭合填充几何才允许边缘留白，其它形状保留源轮廓；8 帧几何与 2 个源分段缓存限制保留。
- **C-MASK-LIFECYCLE-01**：原 22 项浏览器回归通过，包含实际遮罩／黑边像素、暂停与跳转、跨段、空洞缺失、源切换、关闭、超时、Range 异常、后台恢复、SVG 白名单及 Luna 二进制传输。随后增加原生回调 watchdog 用例，已核对日志为 23 项通过，不把 22 与 23 相加。
- **C-MASK-WATCHDOG-01**：模拟 rVFC 接口存在但从不回调、曾正常后停滞、同代迟到过期回调；rAF 接管后在用例采样中呈现时钟滞后不超过 40 ms、源轮廓年龄不超过 80 ms，过期回调不倒退状态，关闭后取消挂起回调。正常 rVFC 优先使用呈现帧时间；这项浏览器结果不等同于最终电视包已通过。
- **C-MASK-CONTINUITY-01**：默认生成 400 个不同人形轮廓，最终 watchdog 版在 0／100 ms PNG 解码延迟设置下各连续播放 8 秒；分别 480／481 个样本，每场 200 次轮廓更新、0 次无遮罩／开关切换／过期轮廓，8 张中央洞与左右背景像素抽检通过。新路径实际图片解码调用为 0。旧真实源复现为 100 ms 准备前等待时 202/301 样本无遮罩；两次实验片源及注入位置不同，不能作为严格性能 A/B。
- **C-MASK-LIFECYCLE-02**：121 秒、139 轮、556 次跳转，源缓存最多 2 段、节点与监听器增量为 0；该压力测试在最终 watchdog 修改前运行，不视为最终调度版的同等长测。最终 7 份 legacy JS 的 ES2016 语法解析通过，不替代实际旧浏览器运行验证。
- **C-MASK-REAL-01**：本地真实媒体连续播放 120 秒、120 个进度样本的 119 个间隔均推进；4.95 秒指定头脸 ROI 的 101,200 像素在阈值 40 下无变化，仅证明该帧区域。7.75 秒源无人物洞时保留普通弹幕；第二样本 17.9／18.02 秒验证当前轮廓过渡到无洞状态，不把贴纸或单帧检查当作整段人脸准确率。真实 `.webmask` 连续回归各 301 样本、91 次更新、0 次无遮罩／过期轮廓；该模式没有固定中心像素断言。
- **C-MASK-TV-01**：旧电视基线 208 样本中 91 次无遮罩、41 次有／无切换。首轮矢量包 30 秒、592 样本中无遮罩与切换均为 0，但原报告在不适用于重复轮廓真片的 `updates>300` 门槛失败，保留失败；另有独立时序缺陷：3 个样本源帧年龄超过 80 ms，最大 158 ms，原生 rVFC 静默而仅按 100 ms 轮询更新。后续 watchdog 与迟到回调修复的结果另记，不回写该轮失败。
- **C-MASK-TV-02**：最终包安装后 9 个文件 SHA256 与构建产物一致，新入口加载确认。30 秒电视自动化复验取得 446 个渲染后 rAF 样本，播放推进 29.96 秒；无遮罩／开关切换／过期轮廓均为 0，最大源帧年龄 38 ms，637 次轮廓更新，准备耗时采样中位数 4 ms、最大 12 ms，缓存 2／8，媒体与页面错误为 0。rVFC 计数 0、动画驱动 1,234 次，确认 watchdog 实际接管；随后恢复原视频、播放位置和设置。最终采样在渲染回调后且至少间隔 50 ms，与旧 interval 采样不同，不能把样本数当帧率或严格 A/B。电视截图只能观察 App 叠层，原生视频为黑层；实体遮脸与流畅观感尚未用户确认，不能视为长测或全片源验收。

[方法、脱敏结果与验收边界](ux-evidence/2026-11-07-mask-flicker/README.md)、[最终浏览器／矢量结果和分阶段生命周期记录](ux-evidence/2026-11-07-mask-flicker/local-regression.json)、[最终电视采样](ux-evidence/2026-11-07-mask-flicker/tv-after.json)。分别列出实际通过的套件与中间失败，不推算全量测试总数；尚未据此发布。

## 点播控制层级与更多菜单（历史本地方案，已由三组主栏取代）

用户明确指出“常用按钮和信息太散太挤”。本轮将主控制条从最多 13 项收为最多 7 项，顺序固定为播放／暂停、弹幕、字幕（有轨时）、倍速、画质、更多、评论；时间与章节归进度区，弹幕和字幕开关状态独立显示。两排推荐卡片及 transform 展开结构不改。

- `tools/test-player-controls.mjs` 的层级用例检查主层顺序、时间位置、独立开关状态、720p／大字号、访客无字幕场景及更多菜单内的纵向可达性；浏览菜单不得发账号写请求或改变媒体播放状态。返回路径覆盖弹幕设置 → 更多原条目 → 主层更多入口。「更多」保留独立赞／币／收藏计数、稍后再看、关注和弹幕设置，原长按三连回归继续覆盖迁移后的入口。
- 点赞短按只提交一次；保留长按三连逻辑，移动焦点或返回会取消未完成长按。播放结束／致命错误时曾遗留「更多」和长按状态，已补关闭及取消：两个本地 mock 用例 **2/2 通过**，断言松键并超过剩余长按时限后仍无账号写入，结束页或错误页保持可达。
- `tools/test-player-loading.mjs` 已更新关注入口，连同独立媒体键和返回后的指针抖动，本地筛选 **3/3 通过**；`tools/test-tv-ux.mjs` 的关注属于卡片菜单，无需改动，原筛选 **5/5 通过**。`tools/test-sim.mjs` 仅维护更多菜单与稍后再看的导航并做语法检查，保留登录、账号写开关和移除目标身份断言，没有执行真实账号 sim。

最终完整播放器控制套件 **52/52 通过**，源码哈希在运行前后保持一致；包括新增的中英文评论计数和窄屏布局检查。构建通过，7 个 JavaScript 产物可按 ES2016 解析。见[本轮实现与验证记录](ux-evidence/2026-11-07-controls-hierarchy/README.md)。本轮只验证本地控制层及相关专项，媒体解码使用夹具，没有操作电视、真实账号或发布，也不代表未改动的直播／服务端全量套件已重跑。

## 已完成视频从头播放（本地，未发布）

完成历史 `-1`、已到达媒体末尾的进度从 0 起播；未完成的短视频和片尾继续原位置。使用最终 CID 的时长判断，完成进度即时按分 P 保存；短期本机记录仅在账号、时效和 CID 匹配时参与自动续播。退出时在媒体销毁前保存新观看进度。

起播策略单元 15/15、真实 React 续播专项 19/19、结束行为回归 26/26、启动／PGC 专项 6/6、更多菜单结束／错误专项 2/2 通过；构建和 7 个产物的 ES2016 解析通过。测试同时检查加载位置、最终播放位置及后续 seek，覆盖“播完 → 立刻重开 0 → 看 37 秒退出 → 再开 37”。[结果、源码哈希与边界](ux-evidence/2026-11-07-completed-resume/README.md)。本轮没有真机验证或发布。

## 2026-11-07：按用户指定的三组点播主栏

- 主栏固定为左侧点赞／投币／收藏／稍后再看、中间上一个／播放暂停／下一个、右侧评论／设置；组间留白，播放键居中。设置集中画质、倍速、字幕和弹幕等选项，子层返回恢复原条目。互动及长按三连回到主栏。
- 设置按稳定功能 ID 保存焦点，延迟字幕插入的弹幕／弹幕设置／关注三项用例验证焦点不跳、OK 仍操作原条目。手动切换与片尾分页共用互斥，新增双向竞争、循环模式和失败重试用例；切换目标唯一且从零播放。
- 最终本地浏览器：控制完整 54/54、设置／加载专项 41/41、相邻视频 14/14、续播 19/19、片尾 26/26。相邻单元 20/20、播放意图 15/15、列表与翻译检查、构建和 7 个产物的 ES2016 解析均通过。
- 独立三语布局 24 组及设置面板 4 组通过；实际查看主栏、设置、画质、评论窄栏与两排推荐截图。真实 React 使用受控媒体／API，不能替代真机解码和动画验收；没有电视操作或发布。[结果、截图与验证范围](ux-evidence/2026-11-07-three-group-controls/README.md)。

## 2026-11-07：主栏大图标与选中反馈

主栏改用大图标圆底与固定焦点说明，白底、蓝圈及深色分隔边明确标识选中项，默认仍选播放。长按环贴合圆形图标；计数保持位置。控制栏完整回归 54/54 通过，最后仅收紧三连成功动画 CSS 后相关 7/7 复测通过。720p 大字体评论窄栏的普通／减少动态效果采样均未出现按钮或计数移动，图标外圈不相交。构建和 7 个产物的 ES2016 解析通过。截图已查看，仅本地验证，没有电视安装或发布。[分阶段结果与截图](ux-evidence/2026-11-07-large-control-icons/README.md)。

## 2026-11-07：赞／币／收藏操作结果

用户报告“点下去要有明显的结果”，检查确认旧版聚焦样式盖住点亮颜色，主要靠计数和短提示区分结果。本轮的等待进度、成功轻弹、常驻勾／投币枚数，以及取消／失败提示均做截图验证；焦点停在已操作项时仍明确显示状态。

`CONTROLS_FILTER='engagement feedback' node tools/test-player-controls.mjs` 的互动专项 15/15 通过：延迟响应期间重复确认只发一次，接口失败不改状态或计数，显式重试可成功，投币上限不再发写请求；单项与三连互斥，迟到初次读取／三连校准不覆盖新操作，退出后的响应不新增 UI，番剧使用正确 aid。720p 大字号评论栏的角标不裁剪、不与相邻图标相交。原有控制栏 54/54、三连纯函数 10 项、翻译、构建和 7 个产物的 ES2016 解析通过。全部为本地合成账号／媒体验证，无电视、真实账号写入或发布。[结果、截图与测试夹具修正记录](ux-evidence/2026-11-07-engagement-feedback/README.md)。

### 同日电视补验及推荐裂图修复

用户随后授权安装并确认亮屏。初包电视控制检查 31/31 通过，但截图发现推荐封面失败会露出裂图。补上与普通卡片一致的占位和加载／失败处理，兼容 cover 字段，成功恢复后清除失败标记。旧代码本地正对照 0/1 失败，新版相关封面／尺寸／两排／连续性 6/6、同节点图片恢复专项 1/1 通过。

最终包安装后 19 个文件与构建一致、实际入口匹配；`tools/test-engagement-feedback-tv.mjs` 最终 32/32 通过，含真实媒体、受信遥控输入、焦点与操作反馈。赞币藏 API 在 Luna 前拦截，未消耗真实硬币或修改真实互动；播放历史心跳保持正常。另做 3996×2160 约 30 秒真实播放，采样无媒体错误或丢帧，结束回首页、移除拦截器并核对设置未变。截图已查看且只留本地。首次 4K 探针的返回键判断错误与后续修正分别保留；本轮不是长测或发布。[分阶段证据与边界](ux-evidence/2026-11-07-engagement-feedback/README.md#同日电视安装与补验)。

## 2026-11-07：控制栏主题统一与手动前后切换

点赞／收藏保留点亮反馈并去掉重复对勾，投币保留枚数；主栏与设置复用全局品牌粉和黑白焦点。上一个／下一个优先沿本次实际手动路径往返，没有相邻记录才用分 P／合集顺序；显式播放列表保留原边界，新入口／退出清空记录。

- 原普通推荐路径本地 0/1，补历史后首轮逻辑 25/25、App 18/18；但电视实际跳入 30 条合集末项后，Previous 仍错误选择合集前项，首轮 9 通过／1 失败。保留失败，新增合集本地正对照 0/1，纠正原生顺序优先的设计。
- 最终导航纯函数 27/27、完整 App 浏览器 20/20，操作反馈与布局 19/19、片尾行为 26/26。覆盖合集与历史顺序冲突、分 P、迟到分页、同视频新入口和最多 50 项记录；浏览器接口／解码为受控夹具。
- 最终电视真实媒体往返 20/20：A → B → A → B → A，退出重开后不继承记录；按钮／反馈再次 32/32。19 个安装文件与本地一致，入口匹配，7 个 JS 产物 ES2016 解析通过。赞币藏写入隔离，设置未变，结束返回浏览页；没有发布或长测。首次 App 调试目标缺失的准备失败也单独保留。

[分阶段结果、截图和验证边界](ux-evidence/2026-11-07-control-polish/README.md)。

## 2026-11-09：2.6.0 发布回归与侧栏提示布局

PR #68 的同组 12 项几何回归：旧实现 6/12（提示覆盖设置），原补丁 4/12（隐藏昵称撑高折叠栏、长昵称换行），仅展开时换行并限制昵称宽度后 12/12。应用使用 1920×1080 逻辑画布，720p 为输出缩放，不称为桌面响应式布局测试。前后切换与播完重开已加入 `verify.sh`。

最终 `bash tools/verify.sh --no-tv --ux` 退出码 0；真实 Node 0.12.2／8.17.0 服务检查、ES5／ES2016 解析及构建通过。重点浏览器 UX 87、控制栏 70、导航 20、续播 19、片尾 26 项全部通过。最终安装包核对 20 文件一致，电视后台常规 56 通过／0 失败／2 跳过，另导航 20／操作反馈 32 项通过；本轮无新的实体亮屏确认和长测，真实账号写入未启用。跳过项及完整范围见 [2.6.0 发布验证](RELEASE-2.6.0.md)与[本地摘要](ux-evidence/2026-11-09-release-260/local-summary.json)。

## 2026-12-12　2.7.1 本地候选

以下用例以 `44e2512`（`playback-fix.2`）为修复前对照。接口拒绝和登录异常均为测试注入，原设备现象仍需复测。详见[验证记录](RELEASE-2.7.1.md)。

| ID | 场景及通过条件 | 门禁 | 修复前证据 |
|---|---|---|---|
| C-271-DASH | 主音频返回 403，备用音频可用。切画质继续播放。新档位被拒后，恢复原档位、进度和播放或暂停状态。两个档位均不可用时显示中断，退出后不再重试 | `--ux` 的 `test-player-loading.mjs` | 旧版请求顺序为主、备、主、主，最后中断。普通回滚用例不能发现此问题 |
| C-271-MEDIA | 真实 Shaka 播放本地 H.264 和 AAC，从 480P 切到 360P。暂停后尝试不可用的 480P，回滚后位置偏差小于 0.2 秒。恢复播放时解码帧和播放时间继续增加 | 安装 ffmpeg 后以 `MEDIA_CHANNEL=chrome` 运行 `--ux` 或单跑 `test-quality-failover-media.mjs` | 旧版能起播，第一次切档便中断。修复过程中还检测出同一主机上视频没有备用地址时会因音频有备用地址而重复请求视频 |
| C-271-QR | 顶层错误、扫码后缺少状态码或未知状态码连续出现两次，焦点停在重试。确认键换码，过期自动换码，退出后忽略迟到响应。访客状态不能触发成功提示 | `--ux` 的 `test-tv-ux.mjs` | 旧版在顶层错误和扫码后缺少状态码两组用例中等待 9 秒仍无法操作重试 |
| C-271-REPORT | 同一视频重试时保留卡顿计数，新播放清零。预览和反馈二维码正文完全一致，导出只接受允许字段 | `npm test`、`test-player-loading.mjs` 和 `test-diagnostic-privacy.mjs` | 旧版重建播放器后卡顿从 1 变为 0。分两次生成报告时，错误发生至今的时长跨过取整边界会导致预览与二维码相差一秒 |
| C-271-TIMING | 前 119 次按键耗时为 5 ms，第 120 次为 1500 ms，第 121 次为 2000 ms，最终上限仍为 120 次，最大值为 1500 ms | `npm test` 的 `controlTiming.test.js` | 旧版最大值仍为 5 ms |

## 2026-12-12　搜索分类测试版

| ID | 验证方法 | 对照结果 |
|---|---|---|
| C-SEARCH-SESSION | `node tools/test-proxy-logout.mjs` 用回环服务检查访客并发、登录优先级、退出和错误处理；公开接口另用 `npm run test:api` | 旧代理在模拟上游要求匿名会话时缺少初始化。新代理只进行一次并发初始化，拒绝响应不重放。真实网络在旧版也出现过成功，保留原始失败记录 |
| C-SEARCH-GRID | `test-tv-ux.mjs` 检查搜索首行聚焦后的标题、卡片下边沿与分类边界 | 初版布局中、英、西语分别超出顶边 25、48、168 像素。保留首行上方空间后 3/3 通过，覆盖 2、3、4 列及 1.4 倍字号 |
| C-SEARCH-PGC | `test-player-loading.mjs` 从搜索走到起播和 360P 切档，检查季详情次数、集号及分段号 | 旧版仅有季链接或 `ep_id` 不能起播，仅有季号时切档丢集号，完整条目会重复请求详情。修复后四类输入均只查一次，切档仍为原集 |
| C-PGC-SEQUENCE | 同一脚本验证列表中没有指定集、按分段选集、遥控访问第 61 集、连续播放与季末停止 | 旧版会将未匹配的集误换成第一集，列表只挂载前 60 集，季末可能回到第 1 集。修复后原集、分段与集序断言通过 |

## 侧栏分区与重复弹幕真机回归（#73、#74）

开发包 `8ed6881`。用 `tools/verify-stability-package-tv.mjs` 比对电视已安装的 9 个文件与本地构建，确认设备运行的入口为 `index-legacy-8psiEhOz.js`。用 CDP 发送遥控器键并检查焦点、画面和媒体时钟。

| ID | 验证方法 | 真机结果 |
|---|---|---|
| C-NAV-PARTITION | 从设置进入两栏编辑器，隐藏后取消，再全部隐藏并保存。重载后恢复默认，添加科技数码并上下排序，移出游戏，添加资讯。保存后关闭并重新启动应用 | 初始左 25、右 6，取消保留原顺序。空列表可以保存并恢复默认。重启后右栏 7 项，科技数码排首位，资讯排末位。科技数码榜单 100 条，资讯两页各 15 条，遥控器下翻后列表为 30 条 |
| C-DM-MERGE-VOD | 先关闭合并观察设置预览，再开启并重启。播放 `BV1xx411c7Xg`，在重复弹幕段记录同一节点的次数和轨道位置，暂停后继续播放，再跳转 | 开关关闭时无合并节点，开启后在真实片源中观察到一组从 ×2 增长到 ×179，水平中心偏差 0 像素。暂停观察的 700 ms 内时钟和数字都没变。跳转前 22 个节点全部清除。弹幕随时间变化，回归时检查递增和位置即可 |
| C-DM-MERGE-LIVE | 用 `tools/test-ui.mjs` 验证真实直播订阅和弹幕到达。另在直播播放期间对电视端订阅回调输入 42 条本地同文样本，观察节点数量、时间和位置 | 收到真实弹幕。受控样本共用 1 个节点，逐次显示 ×2 到 ×42，水平中心偏差 0 像素，停留约 5 秒。样本仅用于本机渲染 |

### v2.9.0 编辑器操作回归（2026-12-23）

以下按新版操作。上面的左右布局和按键记录仅对应开发包 `8ed6881`。真机使用 LG C4 的调试接口发送按键、指针按下、移动、松开和滚轮事件。浏览器可运行 `UX_FILTER='issue 74' node tools/test-tv-ux.mjs`，并用 `UX_LEGACY_LAYOUT=1` 复测旧版布局。

| ID | 验证方法 | 发现与复测 |
|---|---|---|
| C-NAV-PARTITION-ENTRY | 从设置首行向下四次，按 OK。检查初始焦点、顺序和滚动范围 | 开发包曾跳过入口到「弹幕设置」，进入编辑器时选中未展示的「舞蹈」。新版按显示顺序到「侧栏分区」，默认选中左栏「游戏」。中文默认字号下，左侧 6 个已展示分区和右侧 25 个未展示分区都能看全 |
| C-NAV-PARTITION-KEY | 左栏按 OK 拿起、上下调整，← 置顶、→ 隐藏。撤销后去右栏添加，返回两次再取消 | 返回可跳到保存或继续编辑。取消后侧栏保持原顺序 |
| C-NAV-PARTITION-DRAG | 按住「科技数码」拖到左栏首位。把游戏下移再拖入右栏，松开前按返回取消一次，再正常松开。点击右栏加入「资讯」。滚动左栏并撤销临时添加 | 插入线对应落点，取消不改顺序，松开只执行一次操作，滚轮只滚动当前列表。保存后科技数码排首位，资讯排末位 |
| C-NAV-PARTITION-RETURN | 指针点「保存」或「取消」后停住，检查下方设置页焦点，再移动指针 | 首个候选包点保存后焦点跳到语言行 `content-10-0`。浏览器两条路径修复前都失败。修复后浏览器和电视均回到分区入口 `content-3-1`，主动移动指针可选择「每行视频」 |

### v2.9.0 连击数字

在本地开发服务器启动后运行 `node tools/test-danmaku-render.mjs`。用同一条弹幕依次到达 ×2、×10、×100，检查计数节点的实际字重、字号比例和颜色。普通弹幕必须保持原字号、颜色和滚动方式。数字回弹结束时父弹幕仍在原行，整条弹幕停留时间不重新计时。开启减少动态效果，用最大字号和 200 字正文再次播放，计数必须完整可见，正文超出宽度时显示省略号。

在 C4 直播播放期间，通过电视本地的弹幕订阅回调输入三组同文样本。×2、×42、×128 的父节点中心横坐标均为 960 像素，字号分别为正文的 1.23、1.34、1.44 倍。单独测 42 条时，逐次显示了 41 个数值，节点总数始终为 1。未向直播间发送消息。

### v2.9.0 续播后焦点恢复

C4 上退出续播后，一次检查未发现任何带焦点的卡片。浏览器中将继续观看的第二项移到第一位并触发进度刷新，可以稳定复现。旧列的焦点注册在卡片换位时被清除。

用 `UX_FILTER='resume focus follows' node tools/test-tv-ux.mjs` 检查刷新后的结果。原第二项从第 2 列移动到第 1 列后，焦点跟随同一个视频。该视频离开列表后，选择同列其余项目。列表变空后，焦点回到推荐首张，按右键可正常进入第二张。

## 2026-12-29 我的追番与我的追剧（v2.10.0）

对应 [#74 的追加需求](https://github.com/asdf17128/bili-webos/issues/74#issuecomment-8089138754)。登录后进入「我的」，使用方向键或指针选择列表，按确认进入首张卡片。从第一排按上键回到当前标签。列表按需加载，浏览时不逐张查询季详情。追番和追剧仍在哔哩哔哩添加或取消。

| 检查 | 结果 |
| --- | --- |
| `node --test app/src/utils/followedSeries.test.js` | 10/10。验证季 ID、翻页去重、失效记录、跨账号隔离和本机记录失效条件。 |
| `UX_FILTER='followed series:' node tools/test-tv-ux.mjs` | 常规布局和 `UX_LEGACY_LAYOUT=1` 各 11/11。覆盖指针、遥控器、慢加载、切换列表后的过期响应、翻页重试、返回卡片和中英西三种语言的大字号。 |
| `LOADING_FILTER='PGC followed series:' node tools/test-player-loading.mjs` | 4/4。模拟季详情缺少进度、已看完、过期记录和退出后重开。第二话从 42 秒播放至 55 秒，返回卡片显示 55% 并从 55 秒续播。 |
| 真实片源 | 隔离的匿名桌面 Chrome 会话，分别从公开列表构造剧集卡片，使用播放器深链入口。《灵笼 第二季》和《昭阳公主》播放至 15 秒退出，重开后均从 15 秒继续。《荒野独居 第1季》返回 360 秒试看，出现试看提示，退出后没有保存正片进度。 |
| 打包检查 | 解包核对 15 个应用文件。桌面 Chrome 通过 `file://` 打开包内页面，在模拟 PalmServiceBridge 下按真实 SDK 调用切换两类列表，未出现脚本异常。 |

浏览器回归需先启动 Vite。测试期间若编辑过源码，重启 Vite 再运行，避免热更新产生两份进度订阅。完整界面 128/128，播放加载 112/112，控制 85/85，续播 19/19，播放结束 26/26，相邻视频 20/20，账号修复 26/26，两类布局各 3 组卡片检查通过。`bash tools/verify.sh --no-tv` 通过，含 Node 0.12.2、Node 8 和生产构建。315 项单测通过 314 项，未提供完整杜比测试片源，跳过该可选项。

12 月 29 日测试时 C4 连接未建立，开发代理无有效登录。1 月 1 日的真机补测结果见下文。新功能读取账号记录，电视退出时单独保存本机位置，未增加向账号写回剧集进度的接口。

## 2027-01-01 播放控制、扫码登录和追番（v2.10.0）

使用测试包 `2.9.0 issues-test.1`。浏览器回归以本地 Vite 为入口，扫码相关场景使用模拟请求。电视测试使用已登录的 C4，保留原账号，测试结束后还原设置和本机播放进度。

| 场景 | 操作和验证结果 |
| --- | --- |
| #34 快进预选 | `CONTROLS_FILTER='repeated seek updates' node tools/test-player-controls.mjs`。进入预选后连续输入 12 次，原版本额外渲染播放器 16 次，修复后为 0 次。C4 上用四条原片在播放和暂停下检查控制栏和快进取消，见[真机对照](ISSUE-34-COMPARISON.md)。C9 仍待实测。 |
| #34 诊断 | 模拟按键后 140 ms 的主线程等待，断言能区分按钮导航和同步按键耗时。单测检查切换画质后仍保留当时的轨道，清空记录后旧回调失效。热更新后通过测试拦截器读取应用实际加载的模块，防止带时间戳的模块与测试读到的计数器不一致。 |
| #70 手机确认 | `UX_FILTER='^login |^QR poll failure' node tools/test-tv-ux.mjs`。模拟首次查询仍为游客或网络中断，1 秒后只重查一次账号，避免重用已确认的二维码。取消、缺少新会话、账号不符和会话变更不会显示登录成功。已扫码后过期会记录阶段并刷新二维码。用 `node tools/test-diagnostic-privacy.mjs` 检查诊断和二维码脱敏。未退出电视账号进行真实扫码。 |
| #74 加载和翻页 | `UX_FILTER='followed series:' node tools/test-tv-ux.mjs`。慢加载时按 ↓、首屏失败后选中重试、指针悬停后点击加载更多，三个场景修复前均失败，修复后均通过。追番专项常规和旧版 Flex 布局各 14 项通过。 |
| #74 追番真机 | 用真实账号，在两类列表的响应上各增加 700 ms 延迟。从「我的」按两次 →，加载中按一次 ↓，首张卡片收到焦点，能看到更新标记和进度。↑ 回到追番，→ 切到空的追剧列表，指针切回追番。两类各请求一次，实际起播后返回原卡片。跨设备进度冲突仅用模拟数据验证。 |

本次播放器控制 90/90、加载 112/112、续播 19/19、播放结束 26/26、相邻视频 20/20、诊断隐私 13/13。`bash tools/verify.sh --no-tv` 通过，317 项单测通过 316 项，缺少可选的杜比 120 帧完整样本，跳过 1 项。

## 2027-01-01 合集连按与追番重试（v2.10.0）

| 场景 | 操作与结果 |
| --- | --- |
| 大合集快速移动 | 在 902 条合集的首张卡片开始，分别长按、快速点按上下键，各往返 12 行。第二次输入起，等待两次动画帧回调，检查索引和可视范围。原实现到第 9 张卡片时约有 369 像素位于屏幕外。修正后两组通过。另测单按、滚轮移动时仍有连续的中间位置。见 tools/test-player-controls.mjs。 |
| 追番重试 | 点击重试后保持指针不动，等待新内容绘制，检查焦点留在首卡。移动到第二张卡片接管焦点，按左键回首卡。两种布局各重复 25 次通过。列数按同一行卡片的实际位置统计。见 tools/test-tv-ux.mjs。 |

电视端的连按延迟、测量方法和局限见 [2.10.0 验证记录](RELEASE-2.10.0.md)。
