# 搜索分类

搜索页复用原生输入框。输入关键词后，左右键选择分类，上下键在分类、可选的排序行和结果之间移动。指针经过分类时只改变焦点，点击才发请求。视频排序会保留到离开本页。

| 分类 | 接口类型 | 去重依据 | 确认键行为 |
|---|---|---|---|
| 视频 | `video` | BV 号 | 打开点播，支持综合、最多播放、最新发布 |
| 番剧 | `media_bangumi` | 季 ID，缺失时用集 ID 或条目 ID | 打开对应剧集 |
| 影视 | `media_ft` | 同番剧 | 打开电影或剧集 |
| 直播 | `live_room` | 直播间 ID | 打开直播间 |
| UP 主 | `bili_user` | 用户 ID | 查看预览或更多投稿，返回原卡片 |

## 增加一种分类

1. 在 [searchCategories.js](../app/src/api/searchCategories.js) 的 `SEARCH_CATEGORIES` 按显示顺序注册类型、名称、空态文案、结果转换函数和去重键。配置 `params` 和 `sorts` 后才会发送该类的附加参数。用已有视频卡和播放入口的分类无需添加页面分支。
2. 需要新卡片或新详情页时，再提供对应的 `target`、选择动作和返回处理。可参考 [SearchCreator.jsx](../app/src/components/SearchCreator.jsx)。分类键会自动加入结果标识，跨分类的数字 ID 不会相撞。
3. 在英文、西语字典补充名称和空态提示。在 [单测](../app/src/api/searchCategories.test.js) 核对参数、首屏及翻页重复、空结果和异常响应。用 [电视交互测试](../tools/test-tv-ux.mjs) 验证快速切换、焦点恢复和暂停时返回。

[SearchPage.jsx](../app/src/pages/SearchPage.jsx) 负责输入、键盘焦点、一次只加载一页、分页重试及忽略过期响应。新关键词、分类和排序都会开始新查询。服务端拒绝和空结果分别显示。访客代理只在首次搜索且缺少会话时尝试初始化，已有登录和显式会话不受影响。上游拒绝会原样返回，不会自动换身份或重放。

[pgcIdentity.js](../app/src/utils/pgcIdentity.js) 用于识别历史、推荐和搜索中的剧集。普通视频合集也可能有 `season_id`，须有剧集类型或播放链接等证据。`media_id` 可以去重，不能直接用来播放。播放器按明确指定的集号或分段号匹配，只有整季入口可以默认打开第一集。一次播放只请求一次季详情，切画质和重试沿用已确认的集号，长季按需增加显示的卡片。

## 离开后继续浏览

搜索状态由当前账号对应的 SearchPage 保管。切到其他栏目时，保留查询和分页数据，卸载输入框、网格和观察器。[useSearchViewport](../app/src/hooks/useSearchViewport.js) 分别保存搜索和投稿的滚动位置及卡片序号。密度改变时按序号恢复卡片，完整可见的卡片不强制居中。退出账号或重启应用后重新开始。

普通内容统一使用 [CardGrid](../app/src/components/CardGrid.jsx) 和 [VideoCard](../app/src/components/VideoCard.jsx)。新增分类时在数据转换层提供标题、封面、角标和元数据，避免在页面覆盖共用卡片布局。

## 验证范围

在项目根目录运行以下命令。需要已安装项目依赖、Playwright 浏览器和 Docker。真实媒体用例另需 Chrome 与支持 H.264/AAC 的 ffmpeg。

```bash
node --test app/src/api/searchCategories.test.js
node tools/test-proxy-logout.mjs
MEDIA_CHANNEL=chrome bash tools/verify.sh --no-tv --ux
```

运行 `npm run test:api` 前需启动独立开发代理。该测试仍以「猫」进行每页 3 条的普通视频搜索。真实网络下曾出现两次 `-412`，未修改的代理在另一个时间点也获得过成功结果，无法据此判定唯一根因。模拟用例单独核对会话初始化、拒绝透传、并发和退出登录时的行为。

本地访客实测过五类结果、封面和 UP 主投稿预览。更多投稿接口可能返回 `-352`，界面会保留已有预览并提供重试。剧集切画质、61 集以上的遥控器导航和季末停止使用受控接口与播放器测试。未验证付费内容权限、地区差异或实体电视性能。侧栏分区保持原状。正式包的测试范围见 [2.8.0 发布验证](RELEASE-2.8.0.md)。
