# @marchen-dev/player-ui

Electron、Web 和官网演示共用的 React 播放控件。组件只接收值、操作回调和已翻译的文案。宿主管理媒体、设置持久化、遥测与快捷键，包内不引用 renderer、主进程或官网代码。

- 在宿主的 Tailwind 4 入口引入 `player.css`，它同时声明组件扫描目录。宿主提供品牌色 `--brand` 和图标插件。
- 在尺寸稳定的相对定位容器上标记 `data-player-root`，控制栏按此容器的可用范围换算位置。传给按钮的 `portalContainer` 需位于全屏元素内。
- 在控件上层提供 `TooltipProvider` 和使用 `domMax` 的 `LazyMotion`，以支持浮层和拖动。
- `onPositionChange` 返回归一化坐标。客户端用 `withControllerPosition` 写入原有设置，官网仅保存于内存。
- 在仓库根目录运行 `pnpm test:player-runtime`，覆盖本包和播放器接入测试。官网生产构建另运行 `pnpm build:site`，检查预渲染和按需加载。
