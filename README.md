# 人情账簿

当前版本 **1.8.0**。除了按拼音管理联系人、回礼冲抵和多维统计，现在还支持一次为多位亲友批量记账，以及账号登录、家庭云同步和管理员后台；礼簿明细可按姓名、拼音、备注搜索，并按姓名或金额排序。

本项目根据官网公开展示的「人情账簿」功能与界面风格重新实现：珊瑚红点缀、礼簿封面、亲友往来和收送礼统计，并针对桌面浏览器与手机触控调整了完整布局。

## 本机运行

```bash
npm install
npm run dev
```

使用 Vite 地址打开网页。首页首次打开提供可编辑的体验账本；点击「开始使用自己的账簿」会先下载恢复备份，再清空演示资料。

## 页面与功能

- 首页概览、收礼簿、送礼簿、详情页和礼簿归档。
- 收礼、送礼和来往明细；按姓名、事由、关系、日期和礼簿筛选、排序。
- 按同一日期、事由和礼簿给多人批量登记收送礼；整批验证通过才会写入，可按需确认重复记录。
- 邮箱注册、登录、刷新会话、家庭成员邀请、编辑／只读权限和 PostgreSQL 云端账本同步。
- 管理员后台查看账号与家庭同步健康状态，可停用或恢复账号，不展示家庭礼簿明细。
- 联系人档案、关系分类管理、联系人 vCard 文件导入。
- 按月、按年、按关系和事由统计收送；金额隐私模式。
- 重要日子、日历视图、iCalendar 文件导出和安卓系统通知。
- 离线中文照片文字识别；每行提取姓名和金额并逐条人工核对。
- 家庭成员、只查看权限、Excel 导入导出以及完整 JSON 备份、本地留存、网盘分享和新设备恢复。
- 桌面侧边导航、手机底部导航、键盘快速搜索和本机安装模式。

## 本机数据与隐私

数据保存在当前浏览器或安卓应用的本机存储中，不会由本应用自动上传到服务器，也不会跨设备同步。Excel 明细导出不含电话号码；完整 JSON 备份包含私人来往信息，未加密，请只交给信任的网盘账号和家庭成员。安卓应用关闭操作系统备份，以避免个人礼簿由 Android 自动迁移。

## 网盘备份与新设备导入

在 Android App 点击「本机保存并分享至网盘」，完整 JSON 会先保存在手机的 Documents/人情账簿备份目录，然后打开系统分享面板，可选夸克、百度网盘或其他已安装应用。系统只会把文件交给所选应用；请继续在网盘内确认上传。本地副本即使在取消分享后也会保留。

新手机安装 App 后，进入「数据与备份」，点击「从文件或网盘导入备份」。Android 系统文档选择器可打开本机文件以及已接入系统的网盘文件来源。如果某网盘没有出现在选择器中，先在网盘中下载备份到本机，再重新选择该 JSON 文件。导入前会校验备份，预览冲突处理方式并支持撤销。

每位家庭成员和查看权限都属于**当前设备上的记账模式**。它们不是独立登录账户，也不是实时家庭云共享。跨设备转移和共享使用导出的完整备份；以后更新的记录不会自动同步。

网页中的纪念日会在应用打开时展示；网页端也可以导出到系统日历。安卓本机会额外安排系统通知。中文识别引擎在打包时包含在应用内，正常识别不需要 OCR 云服务。

## Android 安卓安装包

开发者需安装 Node.js、Java 17、Android SDK Platform 34、Build Tools 34 和可用的 Android Gradle Plugin 8.5.x 依赖，然后运行：

```bash
npm install
npm run android:build
```

生成的可安装调试 APK 为 release/renqing-ledger-android.apk，版本文件为 release/renqing-ledger-android-v1.8.0.apk。此 APK 使用开发者调试签名。正式上架需要发行密钥，升级时必须保留原有签名。

连接安卓设备可通过 USB 安装：

```bash
adb install -r release/renqing-ledger-android.apk
```

## 验收测试

```bash
npm test
npm run build
npm run test:e2e
npm run test:android
```

## iOS 原生工程与 GitHub IPA 打包

`ios/App` 是 Capacitor 原生 Xcode 工程，网页仍复用同一套人情账簿 UI、数据格式和离线中文 OCR。Swift 桥接提供 iOS Files 文件选择器的 JSON 备份恢复，以及先将完整 JSON 保存到「人情账簿备份」再打开系统分享表单。iPhone 版不显示网页浏览器的「添加到手机」浮动按钮。此 Windows 工作区不含 Xcode；苹果设备编译在仓库的 macOS GitHub Actions 上进行。

上传项目源码前，可在本机运行 `npm ci`，然后执行 `npm run ios:sync` 生成 web 资源并同步 CocoaPods/Xcode 工程。`npm run package:github` 会生成可上传的源码目录和 zip，排除 `.reference` 对照仓库、构建缓存、签名密钥和本地产物。zip 中包含 `.github/workflows/ios.yml`、`ios`、Swift 插件、离线 OCR 源资源与构建脚本。将这个目录内容上传到 GitHub；工作流会在 push、PR 和手动触发时运行单元测试并构建 iOS。

不配置 Apple 签名材料时，工作流输出 `renqing-ledger-unsigned.ipa`，可用于检查打包内容；未签名 IPA 不能直接安装到 iPhone 或提交 App Store。要生成可装机／分发的签名 IPA，请在 GitHub 仓库 Actions secrets 配置：

- `IOS_CERTIFICATE_P12_BASE64`：Apple Development 或 Apple Distribution 证书与私钥的 `.p12` 文件进行 Base64 编码后的完整内容。
- `IOS_CERTIFICATE_PASSWORD`：该 `.p12` 文件的密码。
- `IOS_PROVISION_PROFILE_BASE64`：匹配 Bundle ID 与证书的 provisioning profile Base64 内容。
- `APPLE_TEAM_ID`：Apple Developer Team ID。

手动运行工作流时选择签名构建，再选 `release-testing`、`app-store-connect`、`debugging` 或 `enterprise`，必须与 provisioning profile 类型对应。默认 Bundle ID 是 `com.lijin.renqing`；如证书配置了专属 ID，在 GitHub Actions Variables 中添加 `IOS_BUNDLE_ID`，并同步为 Apple Developer Portal 中 App ID 的值。构建号使用 GitHub run number。证书密码、私钥、profile 不进入仓库或构建产物。

当前可从 Windows 审查 Xcode project、plists、Swift 与 GitHub 工作流，并运行通用测试；Swift 编译、Xcode 签名、实际安装和 App Store Connect 校验只能在 macOS/Xcode 和相匹配的 Apple 开发者账号上完成。

## 账号、云同步与后台

账号服务位于 `server/`，使用 Express、PostgreSQL、bcrypt 密码哈希、15 分钟访问令牌和 30 天轮换刷新令牌。前端的「账号与云同步」页面支持邮箱注册、登录、从本机账本创建家庭云账本、首次同步时选择本机或云端版本，以及邀请已注册成员并设置「可记账／只查看」权限。同步使用家庭版本号，两个设备同时编辑时返回冲突并拒绝静默覆盖；网络恢复后会自动重试，短暂离线时仍保留本机账本。

服务器部署文件在 [deploy/docker-compose.yml](deploy/docker-compose.yml)、[deploy/nginx.conf](deploy/nginx.conf) 和 [deploy/README.md](deploy/README.md)。部署需要 PostgreSQL、HTTPS、随机 `JWT_SECRET`、管理员邮箱和允许访问的前端来源。先运行 `npm ci && npm run prepare:deploy`，再按部署说明启动 API、数据库和 Nginx。管理员账号可进入「后台管理」，查看注册账号数量、家庭版本和存储量，并停用／恢复账号；后台不展示礼簿明细。邮件验证和忘记密码邮件需要接入你自己的邮件服务，当前服务不会假装提供未配置的找回能力。

端到端测试自动打开浏览器，实测跨页面记账、联系人、礼簿、提醒、家庭成员、统计、数据下载、刷新后本机数据保留，以及桌面和手机布局。

## 品牌、许可和边界

此代码属于独立制作的实现，并非官网或原厂的源码。产品名称和网站中的文字、商标及图片属于相应权利人。示例礼簿插画由本项目内置 SVG/CSS 绘制；未将官网页面截图直接冒充为自己的产品素材。对外发布或商业使用前，请替换品牌名称与资源，并准备自己的 Android 签名密钥。

本项目源码对照了 [Chadwuo/li-ji-weapp](https://github.com/Chadwuo/li-ji-weapp) 的页面组织与功能覆盖。对照副本只保存在被忽略的 `.reference/` 中；本次新增行为独立实现，未复制其 Vue 源码或资源。对照项目的 README 标注 GPL-3.0，`package.json` 声明 MIT 且包含 GPL-3.0 license 文件，存在许可证信息不一致。本项目的依赖及对照备注见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
