# 云母刀刀社 · MICA DOTA II

> 散爆网络内部 Dota2 爱好者兴趣社团主页 —— [omgdota.com](https://omgdota.com)

本站是基于 **Jekyll + GitHub Pages** 的静态站点，延续 Git-Wiki 的协作方式：所有页面与文章都是仓库里的 Markdown 文件，在 GitHub 上查看、新建、编辑、删除并提交后，站点会自动重新构建发布。

## 视觉与体验

- **Dota 2 主题视觉**：曜石黑 × 深渊红 × 艾格尼丝金，自绘盾徽与环形符文、赛事卡片、选手名册与战术百科。
- **唯一默认主题**：不再提供浅色 / 深色切换，保证原有头像、海报与攻略截图在默认配色下始终清晰好看。
- **零外部前端依赖**：不加载 jQuery / CDN 字体 / 第三方样式，Rajdhani 字体已自托管，图标为内联 SVG。
- **现代交互**：`Ctrl / ⌘ + K` 全站搜索、选手名册即时筛选、文章目录滚动高亮、阅读进度条、图片灯箱、删除二次确认、响应式移动端抽屉导航。
- **性能优化**：攻略截图已转为 WebP（最长边 1600px，质量 88，体积约减少 90%），并启用懒加载；已清理不再引用的原始大图与旧主题遗留文件，仓库体积大幅精简（历史版本仍可从 Git 记录找回）。

## 页面地图

| 地址 | 来源 | 说明 |
| --- | --- | --- |
| `/` | `index.html` + `_layouts/home.html` | 首页：Hero、社团简介、赛事荣誉、选手名册、战术百科、社团 Wiki |
| `/blog/` | `assets/blog/index.html` + `_layouts/blog.html` | 战术百科文章列表 |
| `/blog/posts/年/月/日/标题.html` | `_posts/*.md` | 攻略文章详情 |
| `/wiki/` | `wiki-index.html` | 社团 Wiki 档案目录 |
| `/文件名` | `wiki/文件名.md` | 单个 Wiki 页面（无扩展名短链接） |
| `/manage/` | `manage.html` | 内容维护中心：页面 / 文章 / 数据的查看、新建、编辑、历史与删除入口 |
| `/roster-admin/` | `roster-admin.html` | 选手名册管理：增删改查选手、现役 / 转会切换、Steam 头像自动获取 |
| `/404.html` | `404.html` | 404 页面，可一键在 GitHub 创建缺失的 Wiki 页面 |

## 内容维护（增删查改）

最方便的方式是打开站点的 **「内容管理」** 页面（`/manage/`）：

- **查看**：直接打开对应页面或文章；
- **新建 Wiki 页面 / 发表新文章**：点击按钮会打开 GitHub 新建文件页，并自动带上当天日期与 front matter 模板；
- **编辑**：打开 GitHub 网页编辑器，修改后提交 Commit；
- **历史 / 源码**：查看该文件的提交历史或 Markdown 源码；
- **删除**：先在站内弹出确认框，再打开 GitHub 删除确认页，提交后内容移除（仍可从 Git 历史恢复）。

> 需要拥有 `MicaDota2/homepage` 仓库的写入权限。GitHub Pages 通常会在提交后 1–3 分钟内自动完成重新部署。

### 1. 社团 Wiki 页面（`wiki/`）

在 `wiki/` 目录下新建 `.md` 文件即可。页面会自动生成短链接 `/<文件名>`（不含 `.md`），并出现在 `/wiki/` 目录与首页的 Wiki 版块中。

```markdown
---
title: 新页面标题
description: 用一句话概括这个页面
cover: /img/your-cover.jpg     # 可选：列表卡片封面图
date: 2025-01-01 20:00:00 +0800 # 可选：页面日期
is_wiki_page: true
---

# 新页面标题

在这里写正文，支持 Markdown 表格、图片与 HTML 混排。
```

- 即使忘记写 front matter，页面也会被正常处理，标题会自动取正文的第一个一级标题；
- 在正文中使用 `/img/路径` 引用图片，点击图片可以放大查看。

### 2. 攻略文章（`_posts/`）

文件名必须是 `YYYY-MM-DD-标题.md`，例如 `_posts/2025-06-01-新版本上分心得.md`。

```markdown
---
published: true
featured: true            # true 才会出现在首页「战术百科」推荐位
title: 新文章标题
subtitle: 一句话副标题
description: 用于列表卡片与搜索的一句话摘要
category: 战术心得
category_en: NOTES        # 英文小标签
accent: gold              # 卡片强调色：gold / teal / amber / crimson / violet
author: 你的名字
date: 2025-06-01 12:00:00 +0800
order: 99                 # 越小越靠前；现有四篇为 1–4
reading_time: 10          # 预计阅读分钟数
toc: true                 # 是否根据 h2 / h3 / h4 自动生成目录
---

# 新文章标题

正文从这里开始……
```

正文中的一级标题会自动隐藏，由页面头部统一展示 `title` / `subtitle`；标题层级建议使用 `##`、`###`、`####`。

### 4. 选手名册（`/roster-admin/` 可视化增删改查）

打开 `/roster-admin/` 即可像后台一样管理「我们的开黑名单」：

- **新增选手**：填写名字（自定义）、段位（自定义，常用段位自动匹配徽章配色）、可选身份标签（如会长 / 教练）、Steam 主页链接或头像图片直链；
- **编辑选手**：修改名字、段位、身份标签，或更换 Steam 链接重新获取头像；
- **会长专属展示**：在编辑弹窗勾选「设为会长」（或在卡片上区分标记），首页「我们的开黑名单」会把会长单独展示为一张独立的会长卡片，不再混在普通名单网格中；同一时间只保留一位会长，转会选手不能设为会长；
- **转为转会 / 转回现役**：点击卡片上的按钮，或在编辑弹窗里修改「名册分组」；转会选手不显示身份标签；
- **删除选手**：站内二次确认后保存生效，同时清理其专属头像文件；
- **放弃更改 / 重新加载**：随时恢复到当前仓库版本。

#### 连接 GitHub（只需一次，每个浏览器会话）

本站是纯静态站点，没有自己的后端服务器。保存操作通过 GitHub API 触发仓库内的 `Update Roster` 工作流（`.github/workflows/roster.yml`）：

1. 在 `/roster-admin/` 点击「填写访问令牌」；
2. 推荐创建 **经典 Token**（[快捷创建链接](https://github.com/settings/tokens/new?scopes=repo,workflow&description=MicaDota2%20Roster%20Admin)，勾选 `repo` 与 `workflow`）；或创建 **Fine-grained Token**，仅授权 `MicaDota2/homepage`，权限至少包含 **Actions：读写** 与 **Contents：只读**；
3. 粘贴令牌并点击「连接 GitHub」。令牌只保存在当前标签页的 `sessionStorage` 中，关闭标签页即失效，不会提交到仓库；
4. 编辑完成后点击「保存更改」。GitHub Actions 会：校验 `base_sha` 防止覆盖并发修改 → 访问 Steam 公开资料 XML（`steamcommunity.com/id/...` 或 `/profiles/7656119...`）→ 下载 `avatarFull` 到 `img/avatars/steam_<SteamID64>.jpg` → 清理不再使用的头像 → 写回 `_data/roster.yml` → 提交并推送；
5. GitHub Pages 自动重新构建，通常 1–3 分钟后前台名册更新。

> 若保存后头像没有立即更新：GitHub Pages 存在约 10 分钟缓存，请稍候或强制刷新。若 Steam 主页无法访问 / 资料不公开，也可以直接填写「头像图片直链」，工作流会下载并转存到站点。
> 使用该功能需要仓库启用 GitHub Actions，且你的令牌有权限触发工作流。

**直接编辑 `_data/roster.yml` 仍然有效**（在 `/manage/` 中可直接查看 / 编辑 / 查看历史）：

```yaml
active:
  - name: "Baka"
    rank: "统帅"            # 自定义段位文字
    rank_key: "archon"      # 徽章配色：herald / guardian / crusader / archon / legend / legendary / ancient / divine / immortal / unranked / tier-0 ~ tier-7
    avatar: "/img/avatars/steam_76561197960287930.jpg"
    role: "会长"            # 可选，仅现役显示
    president: true         # true = 会长：首页单独展示会长卡片；同一时间只保留一位
    steam_url: "https://steamcommunity.com/id/xxx/"   # 可选，供 /roster-admin/ 预填与重新获取头像
    steam_id: "76561197960287930"                      # 可选，自动写入
alumni: []
```

不填写 `rank_key` 时，页面会按段位文字自动匹配或生成稳定配色。

**会长规则**：`president: true` 的现役选手会在首页单独显示为「会长」卡片；若没有任何 `president: true`，模板会回退识别 `role` 为「会长」或「社长」的第一位选手。通过 `/roster-admin/` 勾选「设为会长」时会自动取消其他人的会长标记并维护 `role: 会长`。

### 5. 首页数据（`_data/`）

首页大部分内容由三个 YAML 文件驱动，改完提交即可：

| 文件 | 内容 |
| --- | --- |
| `_data/home.yml` | Hero 文案、统计数字标签、社团简介与价值卡片、文档入口、名册与攻略区标题 |
| `_data/tournaments.yml` | 三届赛事：标题、海报、徽章、数据标签、冠军、描述与直播 / 录像链接 |
| `_data/roster.yml` | 现役选手（`active`）与转会选手（`alumni`）：ID、头像、段位、身份；推荐使用 `/roster-admin/` 维护 |

**手动新增选手**：在 `_data/roster.yml` 的 `active` 列表末尾追加一项，并把头像放到 `img/` 下：

```yaml
- name: 新同学
  rank: 统帅
  rank_key: archon
  avatar: /img/inpost/2025/new-member.jpg
```

首页 Hero 的「现役选手 / 自办赛事 / 硬核攻略」数字会根据数据自动计算，无需手动改。

### 6. 图片与附件

- 图片统一放在 `img/` 目录，推荐按年份 / 用途建子目录；
- 在 Markdown 中请使用以 `/` 开头的绝对路径（如 `/img/inpost/202204/xxx.webp`），**不要用 `../img/`**，避免文章 URL 层级变化导致图片失效；
- 攻略文章原有的大尺寸 PNG 截图已另存为同名 `.webp`（1600px 宽）并在文章中引用，文章里只引用 WebP；原始大图已清理以保持仓库精简，如以后需要重新裁剪，可从 Git 历史中的旧版本取回。新增截图建议同样压缩到 1600px 以内的 WebP。

## 本地预览（可选）

仓库保留了基于 GitHub Pages 官方镜像的 Docker 配置，安装 Docker 后可在本地启动：

```bash
docker compose up
# 打开 http://localhost:4000
```

也可以使用任何 Jekyll 3.9 / GitHub Pages 兼容环境直接构建（`bundle exec jekyll serve`）。

## 技术栈

- Jekyll 3.9（GitHub Pages 原生构建） + Liquid + Kramdown (GFM)
- 自研样式 `assets/css/main.scss` + `_sass/` 分层（无 Bootstrap / W3.css）
- 原生 JavaScript `assets/js/site.js`（无 jQuery）
- `jekyll-optional-front-matter`、`jekyll-titles-from-headings`、`jekyll-sitemap`、`jekyll-feed`、`jekyll-redirect-from`（均为 GitHub Pages 白名单插件）

## 声明

本站为散爆网络内部 Dota2 兴趣社团「云母刀刀社」的非商业主页；Dota 2 及相关商标归 Valve Corporation 所有。
