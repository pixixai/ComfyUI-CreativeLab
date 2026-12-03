/**
 * ComfyUI-CLab 扩展入口文件
 * 负责向 ComfyUI 注册扩展，统筹 UI 层与底层逻辑的初始化
 */
import { app } from "../../scripts/app.js";
import { StateManager } from "./state_manager.js";
import { prepareConfigStorage } from "./config_storage.js";
import { setupAPIInjector } from "./api_injector.js";
import { setupUI, togglePanel } from "./ui_panel.js"; // 【修改点】：引入 togglePanel 方法
import { editHistory,setupEditHistory } from './components/edit_history_runtime.js';

const configGraphs = new WeakSet();
function attachConfigGraph(graph) {
    if (configGraphs.has(graph)) return;
    configGraphs.add(graph);
    const serialize = graph.serialize;
    graph.serialize = function() {
        if (this === app.graph) StateManager.flushPendingSave(this);
        return serialize.apply(this, arguments);
    };
    const clear = graph.clear;
    graph.clear = function() {
        const result = clear.apply(this, arguments);
        if (this === app.graph) StateManager.scheduleLoadFromNode(this);
        return result;
    };
}

app.registerExtension({
    name: "ComfyUI.CLab",

    async setup() {
        console.log("[CLab] 开始加载...");
        setupUI();
        setupEditHistory({persist:workspaceId=>StateManager.syncToNode(app.graph,null,[workspaceId]),flush:()=>StateManager.flushPendingSave(app.graph)});
        setupAPIInjector(app);
        attachConfigGraph(app.graph);
        window.addEventListener('pagehide', () => StateManager.flushPendingSave(app.graph));
        window.addEventListener('keydown', event => {
            if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) StateManager.flushPendingSave(app.graph);
        }, true);

        const clabBtn = document.createElement("button");
        clabBtn.className = "comfyui-button";
        
        // 独立组内的按钮，定义固定高度、内边距，并保留圆角
        // 【修改点】：gap: 3px (拉近图标和文字的距离)；padding: 0 8px (控制左右内边距，你可以自由调整这个 8px)
        clabBtn.style.cssText = "background: #262729; border: none; color: var(--fg-color, #fff); cursor: pointer; display: flex; align-items: center; gap: 6px; padding: 0 12px; height: 32px; font-size: 13px; border-radius: 4px !important; transition: background 0.15s ease;";
        
        // 使用指定的 PrimeIcons 字体图标
        clabBtn.innerHTML = `<i class="mdi mdi-tune clab-sidebar-icon" style="font-size: 14px;"></i> <span>CLab</span>`;
        
        // 初始化提示信息
        const initShortcut = window._clabShortcutRaw ? window._clabShortcutRaw.toUpperCase() : 'C';
        clabBtn.title = `打开 Creative Lab （快捷键${initShortcut}）`;
        
        // 悬停时动态获取最新快捷键，完美联动设置面板
        clabBtn.onmouseover = () => {
            clabBtn.style.background = "#3a3c3f";
            const currentShortcut = window._clabShortcutRaw ? window._clabShortcutRaw.toUpperCase() : 'C';
            clabBtn.title = `打开 Creative Lab （快捷键${currentShortcut}）`;
        };
        clabBtn.onmouseout = () => clabBtn.style.background = "#262729";
        clabBtn.onmousedown = () => clabBtn.style.background = "#4a4d50";
        clabBtn.onmouseup = () => clabBtn.style.background = "#3a3c3f";

        clabBtn.onclick = () => togglePanel();

        const ComfyButtonGroup = window.comfyAPI?.buttonGroup?.ComfyButtonGroup;
        let clabGroup;
        if (typeof ComfyButtonGroup === "function") {
            clabGroup = new ComfyButtonGroup(clabBtn).element;
        } else {
            clabGroup = document.createElement("div");
            clabGroup.style.cssText = "display: flex; align-items: center;";
            clabGroup.appendChild(clabBtn);
        }
        clabGroup.style.margin = "0";

        const settingsGroup = app.menu?.settingsGroup?.element;
        if (settingsGroup) settingsGroup.before(clabGroup);
        else document.querySelector(".comfy-menu")?.appendChild(clabGroup);
    },

    afterConfigureGraph() {
        attachConfigGraph(app.graph);
        StateManager.scheduleLoadFromNode(app.graph);
    },

    // 节点加载完成时的钩子：用于打开包含配置节点的工作流时，自动恢复数据
    loadedGraphNode(node, appData) {
        if (node.type === "CLab_SystemConfig") {
            prepareConfigStorage(node);
            StateManager.scheduleLoadFromNode(app.graph);
        }
    },

    // 节点被手动创建/粘贴时的钩子
    nodeCreated(node) {
        if (node.type === "CLab_SystemConfig" || node.constructor.comfyClass === "CLab_SystemConfig") {
            prepareConfigStorage(node);
            StateManager.scheduleLoadFromNode(app.graph);
        }
    }
});

/**
 * 暴露全局方法给 UI 层调用
 */
window.CLab = {
    saveState(newState, { createAnchor = true, immediate = false, ...scope } = {}) {
        Object.assign(StateManager.state, newState);
        scope.workspaceIds??=scope.cardsOnly?[StateManager.state.activeWorkspaceId]:editHistory.workspaceIds();
        editHistory.record(scope);
        if(immediate)StateManager.syncToNode(app.graph, createAnchor ? app.canvas : null);
        else StateManager.scheduleSyncToNode(app.graph, createAnchor ? app.canvas : null, scope.workspaceIds);
    },
    scheduleSave({ createAnchor = true, ...scope } = {}) {
        scope.workspaceIds??=scope.cardsOnly?[StateManager.state.activeWorkspaceId]:editHistory.workspaceIds();
        editHistory.record(scope);
        StateManager.scheduleSyncToNode(app.graph, createAnchor ? app.canvas : null, scope.workspaceIds);
    },
    scheduleViewSave({workspaceIds=editHistory.workspaceIds()}={}) {
        StateManager.scheduleViewSyncToNode(app.graph, workspaceIds);
    },
    flushPendingSave() {
        StateManager.flushPendingSave(app.graph);
    }
};
