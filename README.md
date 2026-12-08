# 校园闲置交换集市

**在线演示：https://dasdasd1235.github.io/campus-market/** （GitHub Pages，任何电脑/手机都能打开）

一个**纯静态**（HTML + CSS + 原生 JS，零依赖、无需构建、不需要数据库）的校园闲置物品交换站，
完整实现课程作业要求的 4 个核心功能：

| # | 核心功能 | 实现位置 | 说明 |
| --- | --- | --- | --- |
| 1 | **发布闲置**（书本、电动车、外设、生活用品） | 顶栏「＋ 发布闲置」弹窗 | 名称/分类/价格/成色/昵称/描述/联系方式，前端校验（必填、字数、价格区间），成功后立刻上架 |
| 2 | **分类浏览**（数码、书籍、服饰、生活用品） | 首页分类胶囊 + 数量徽标 | 每个分类显示实时数量，可与搜索、排序叠加 |
| 3 | **搜索**（按物品名字搜） | 顶栏搜索框 | 实时（输入即筛），同时匹配名称/描述/分类/成色，带清空按钮与「清除筛选」胶囊 |
| 4 | **简单留言私聊**（留言板即可） | 物品详情弹窗下半部分 | 昵称 + 留言，按时间正序展示，我的留言高亮，替代即时聊天 |

另外附带：排序（最新/价格升降/留言最多）、在售/留言计数、删除自己发布、空状态引导、Toast 反馈、移动端自适应。

---

## 目录结构

```
campus-market/
├── index.html          # 单页应用
├── style.css           # 样式
├── app.js              # 逻辑（发布 / 分类 / 搜索 / 留言）
└── README.md
```

## 数据存在哪里

所有物品与留言保存在浏览器 **localStorage**（键名 `campus-market-items-v1`），
刷新、关闭浏览器都不会丢；清空站点数据或换浏览器会回到初始示例数据。

> 如果你希望多人共享同一份数据（A 发布、B 能看到），需要后端接口 + 数据库。
> 当前版本按「演示/互评即可用」的目标实现；需要升级成真后端可以在此基础上把
> `app.js` 里的 `load()/save()` 换成 `fetch('/api/items')`。

---

## 部署方式一：直接覆盖到网站目录（最省事）

站点是纯静态文件，**不需要 Node、不需要 PHP、不需要数据库**。

```bash
# 本地打包后上传，或直接用 scp / 宝塔面板上传
scp -r campus-market/* root@121.43.153.107:/var/www/html/assignment4/
```

如果你原来的 `assignment4` 目录里已经有旧文件，建议先备份再覆盖：

```bash
ssh root@121.43.153.107
cd /var/www/html
mv assignment4 assignment4.bak.$(date +%s)   # 备份
mkdir -p assignment4
# 再把 campus-market 里的 index.html 和 assets/ 上传到 /var/www/html/assignment4/
```

访问 <http://121.43.153.107/assignment4/> 即可。

## 部署方式二：nginx 配置示例

```nginx
server {
    listen 80;
    server_name 121.43.153.107;

    # 主页（可选）
    location = / {
        return 302 /assignment4/;
    }

    location /assignment4/ {
        alias /var/www/html/assignment4/;
        index index.html;
        try_files $uri $uri/ /assignment4/index.html;
    }
}
```

改完执行 `nginx -t && nginx -s reload`。

## 部署方式三：临时验证（起一个静态服务器）

```bash
cd /var/www/html/assignment4
python3 -m http.server 8080        # 或 npx serve -l 8080
# 浏览器打开 http://121.43.153.107:8080/
```

> 记得在阿里云安全组放行对应端口。**这次排障发现 80 端口能建立 TCP 连接但完全不返回 HTTP 报文**，
> 说明服务器上有进程在监听却不应答（nginx 反代到已挂掉的应用、或应用进程卡死），
> 部署前先用 `systemctl status nginx`、`ss -lntp | grep :80`、`tail -n 50 /var/log/nginx/error.log` 看一眼。

---

## 自查清单（部署后照着点一遍）

1. 点「＋ 发布闲置」→ 只填名称就提交，应逐项红字提示；填完整后提交，卡片出现在第一行第一个。
2. 刷一下页面，刚发布的物品还在（localStorage 生效）。
3. 点分类「书籍」，列表只剩书籍，分类右边数字与标题「共 N 件」一致。
4. 搜索框输入「四级」，列表实时收窄；点 × 或「清除筛选」恢复全部。
5. 切换排序为「价格从低到高」，免费送的排在最前。
6. 点任意卡片 →「留言」，填昵称和内容发送，留言立刻出现在列表里，我的留言为蓝底高亮。
7. 窗口缩到手机宽度，卡片单列、弹窗不溢出。

## 常见问题

**页面空白 / 样式错乱？**
确认 `style.css`、`app.js` 与 `index.html` 在同一个目录里，相对路径不要改。

**放上去还是打不开？**
先在本机 `curl -I http://121.43.153.107/assignment4/`，看是否有 HTTP 响应；
没有响应就是服务器/nginx 的问题，不是前端代码的问题。

**想让老师看到"已实现"？**
部署可访问之后，去教学平台「项目展厅 → 我的项目 → 编辑」把 4 个核心功能的状态更新，
并提交作品访问 URL。
