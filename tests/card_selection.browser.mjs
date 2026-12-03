import assert from 'node:assert/strict';

export async function runCardSelectionChecks(send,sessionId){
    const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;};
    const settle=()=>evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const click=async selector=>{await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);await settle();};
    await evaluate(`(async()=>{
        const ui=await import('/extensions/clab/components/ui_state.js');ui.syncStateToActiveWorkspace();
        window.cs={ui,original:ui.getActiveWorkspace(),workspaces:[...ui.state.workspaces]};
        const workspace=ui.createEmptyWorkspace('选择高亮检查');ui.state.workspaces.push(workspace);ui.applyWorkspaceToState(workspace);
        if(!document.querySelector('#clab-panel.visible'))(await import('/extensions/clab/ui_panel.js')).togglePanel();
        document.dispatchEvent(new Event('clab_render_ui'));
    })()`);await settle();
    const checkPaint=async label=>assert.deepEqual(await evaluate(`(()=>{
        const state=cs.ui.state,errors=[];
        for(const [selector,ids,key,color]of [['.clab-card',state.selectedCardIds,'cardId','var(--clab-theme-card, #4CAF50)'],['.clab-area',state.selectedAreaIds,'areaId','var(--clab-theme-module, #2196F3)']]){
            for(const element of document.querySelectorAll('#clab-panel .clab-cards-wrapper '+selector)){
                const on=ids.includes(element.dataset[key]);
                if(element.classList.contains('active')!==on||element.classList.contains('selected')!==on||element.style.borderColor!==(on?color:''))errors.push({id:element.dataset[key],on,border:element.style.borderColor});
            }
        }
        return errors;
    })()`),[],label);
    try{
        for(let i=0;i<5;i++){await click('#clab-global-add-card');await checkPaint('new task '+i+' retained a previous highlight');}
        for(let i=0;i<3;i++){await click('#clab-global-add-module');await checkPaint('new module '+i+' retained a previous highlight');}
        await evaluate(`cs.ids=cs.ui.state.cards.map(card=>card.id);`);
        for(const i of [0,2]){await evaluate(`document.querySelector('.clab-card[data-card-id="'+cs.ids[${i}]+'"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,ctrlKey:true}))`);await settle();await checkPaint('Ctrl task selection disagreed with its borders');}
        await evaluate(`document.querySelector('.clab-card[data-card-id="'+cs.ids[4]+'"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,shiftKey:true}))`);await settle();await checkPaint('Shift task selection disagreed with its borders');
        await click('#tb-clone-btn');await checkPaint('cloning kept source tasks highlighted');
        await click('#clab-global-add-card');await checkPaint('new task after cloning retained old highlights');
        for(let i=0;i<16;i++)await click('#clab-global-add-card');
        await evaluate('new Promise(resolve=>setTimeout(resolve,450))');
        await evaluate(`(async()=>{const {cardWindow}=await import('/extensions/clab/components/workspace_modes/card_window.js');cs.window=cardWindow(document.querySelector('#clab-cards-container'));cs.window.reveal(cs.ids[0]);})()`);await settle();await checkPaint('restoring a cached card restored an obsolete highlight');
        await evaluate(`document.querySelector('.clab-card[data-card-id="'+cs.ids[0]+'"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))`);await settle();await checkPaint('selecting a cached card retained old borders');
        for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27},sessionId);
        await settle();await checkPaint('Escape did not remove all selection borders');
        console.log('PASS repeated task/module creation, Ctrl/Shift selection, cloning, cached cards and Escape keep highlight classes and border colors aligned with real selection');
    }finally{
        await evaluate(`cs.ui.state.workspaces=cs.workspaces;cs.ui.applyWorkspaceToState(cs.original);document.dispatchEvent(new Event('clab_render_ui'));delete window.cs;`);
    }
}
