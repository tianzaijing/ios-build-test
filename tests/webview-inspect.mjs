const tabs=await fetch('http://127.0.0.1:9222/json/list').then(r=>r.json());
const socket=new WebSocket(tabs[0].webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
let id=0;const pending=new Map();socket.onmessage=e=>{const packet=JSON.parse(e.data);if(packet.id&&pending.has(packet.id)){pending.get(packet.id)(packet);pending.delete(packet.id);}};
const evaluate=expression=>new Promise(resolve=>{const key=++id;pending.set(key,resolve);socket.send(JSON.stringify({id:key,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));});
for(const expression of ["document.title", "document.readyState", "location.href", "document.body.innerText", "document.querySelector('#root')?.innerHTML.slice(0,3000)"]){const result=await evaluate(expression);console.log(expression,JSON.stringify(result.result?.result?.value||result.result?.exceptionDetails?.text));}
socket.close();
