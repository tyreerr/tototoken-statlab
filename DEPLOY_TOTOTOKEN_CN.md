# tototoken.cn 云端自动同步部署指南（2 分钟上线）

`太衍数理 v1.2.0` 安卓 App 已默认绑定同步地址：
`https://tototoken.cn/statlab/tracks_latest.json`

只要把 `statlab/` 目录放到你的 `tototoken.cn` 网站根目录下，**所有安装了 v1.2 APK 的手机打开 App 或点一下右上角刷新，即可全员自动同步最新期次**。

---

## 方式一：你有自己的服务器（Nginx / 宝塔面板，最快 1 分钟）

1. 将本压缩包中的 `statlab/` 文件夹上传到 `tototoken.cn` 的站点根目录，确保能通过浏览器访问：
   - `https://tototoken.cn/statlab/tracks_latest.json`
   - `https://tototoken.cn/statlab/version.json`
2. 在 Nginx 配置里为 `/statlab/` 加上允许跨域和禁止旧缓存（确保手机拿到最新 JSON）：
   ```nginx
   location /statlab/ {
       add_header Access-Control-Allow-Origin *;
       add_header Cache-Control "no-cache, no-store, must-revalidate";
   }
   ```
3. 每天 21:38 自动更新：把 `sync_tracks.mjs` 放到服务器上，配合 `crontab -e` 添加一行定时任务：
   ```cron
   38 21 * * * OUT_FILE=/www/wwwroot/tototoken.cn/statlab/tracks_latest.json node /path/to/sync_tracks.mjs
   ```
   （也可以直接用任意脚本/面板每天往 `tracks_latest.json` 的 `trackD` / `trackW` 数组末尾追加一条 `{ "issue": "2026-362", "date": "2026-12-28", "nodes": [0, 1, 2, 3, 4, 5, 6] }`，注：`nodes` 支持 0–48 或 1–49，App 会自动兼容归一化。）

---

## 方式二：无服务器免费方案（Cloudflare Pages + GitHub Actions）

1. 新建一个 GitHub 仓库，把 `statlab/`、`sync_tracks.mjs` 和 `.github/workflows/sync-tracks.yml` 传上去；
2. 在 Cloudflare Pages 绑定该仓库并绑定自定义域名 `tototoken.cn`；
3. GitHub Actions 每天北京时间 21:38 自动运行并提交新的 `tracks_latest.json`，Cloudflare Pages 30 秒内自动发布到 `https://tototoken.cn/statlab/tracks_latest.json`。
