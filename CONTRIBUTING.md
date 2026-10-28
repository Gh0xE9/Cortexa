# 参与 MAPUS

谢谢愿意动手。这个仓库能改的东西比看上去多：界面、i18n、扫描结果的呈现、注入逻辑都在 `src/` 里，`npm install` 之后就能跑测试和构建。

## 仓库结构

```
src/            插件源码（真正要改的都在这）
  background/     后台：请求拦截、扫描调度、脚本注入
  content/        内容脚本
  popup/          工具栏弹窗
  dashboard/      控制大屏
  ui/agent/       侧边栏智能体界面的 React 源码
  inject/         注入到页面里的那一层
  i18n/           中英文词条与运行时翻译
  build/          构建脚本（esbuild + 混淆 + 打 crx）
  tests/          node:test 用例
  scripts/        内置 hook 脚本库（闭源，见下）
  popup/agent.bundle.js   ui/agent/ 的构建产物，随源码一起提供
BUILD.md        安装、构建、打 crx 的完整说明
README.md       功能与使用
CHANGELOG       版本变更
```

## 环境

- Node.js **20 或更高**（CI 用 22）
- Chrome / Chromium（只有打 `.crx` 的时候真的需要它）
- 不需要任何账号或私有依赖

## 跑起来

```bash
git clone https://github.com/icecliffs/MAPUS
cd MAPUS/src
npm install          # esbuild / jsdom / acorn / react 这些开发依赖
npm test             # 全套用例，应该全绿
npm run build:min    # 产出 dist/
```

把 `src/` 直接加载进 Chrome（`chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选 `src/`）就能调试；改完点扩展卡片上的「重新加载」。`npm run build:min` 出来的 `dist/` 是打了混淆、准备发布的版本，平时不用它。

改了 `src/ui/agent/` 下的文件，必须重新生成 bundle 并一起提交，否则 CI 构建出来的东西和仓库里的对不上：

```bash
npm run build:ui     # → src/popup/agent.bundle.js
```

## `src/scripts/` 是空的，这是正常的

插件内置的 AntiDebug Breaker hook 脚本库属于闭源资产，不在这次开源范围内。所以 clone 下来构建出来的扩展**能装、面板能用、页面扫描和规则中心都正常，但没有内置 hook 脚本**——在 ADB 面板里启用任何一条都会报 `SCRIPT_SOURCE_UNAVAILABLE`。

连页面侧运行时 `scripts/adb_runtime.js` 也不在仓库里，而 hook 脚本是通过它往页面里挂东西的。想在本仓库里把 hook 这条链路跑通，得自己补两样：

1. `src/scripts/adb_runtime.js`——挂一个冻结的 `window.__ADB_OBSERVER__`，至少实现 `isInstalled(id)` / `installed(id)` / `emit(id, type, payload)` 三个方法（细节见 `BUILD.md`）；
2. `src/scripts/<id>.js`——你自己写的 hook，`id` 对应 `src/scripts.json` 里的条目。

不想碰这块也完全不影响改界面、i18n、扫描逻辑和智能体那一侧。

## 提交改动

1. Fork，从 `main` 拉分支改。
2. 确保 `npm test` 全绿、`npm run build:min` 能过（CI 跑的就是这两步，PR 页面上能直接看到结果）。
3. 别提交 `node_modules/`、`dist/`、`release/`、`*.crx`，这些都在 `.gitignore` 里。
4. 开 PR，说明「改了什么 + 为什么」，界面相关的改动最好附截图。

## 关于「上游镜像」

`src/` 是一份从作者私有仓库**自动生成**的镜像：生成时会去掉注释、替换掉本机路径。所以：

- 你的 PR 合入后，改动会被作者搬回上游源码，然后随下一个版本以「去注释后的样子」重新出现在这里；
- 因此合并后的 commit 可能不会以你的名义留在 git 历史里，`git blame` 也可能指向自动生成的提交。这不是忽略你的贡献——CHANGELOG 会记版本变更；
- 反过来说，**请不要在这个仓库里做大范围重命名或格式化**，那会让上游合并变得很痛。

有拿不准的改动，先开 issue 聊。

## 许可

MIT。提交 PR 即表示同意以同一许可发布你的改动。
