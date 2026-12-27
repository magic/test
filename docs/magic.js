const __MAGIC__=()=>{let e,t,s,r,o,a,i,n,l,c,d,p,u,h,m,f,g,b,{h:v,app:w}=(e={},t=[],s=e=>e,r=t.map,o=Array.isArray,a=e=>"function"==typeof e,i=e=>{let t="";if("string"==typeof e)return e;if(o(e))for(let s=0,r;s<e.length;s++)(r=i(e[s]))&&(t+=(t&&" ")+r);else for(let s in e)e[s]&&(t+=(t&&" ")+s);return t},n=(e,t)=>{for(let s in{...e,...t})if(a(o(e[s])?e[s][0]:e[s]))t[s]=e[s];else if(e[s]!==t[s])return!0},l=e=>null==e?e:e.key,c=(e,t,s,r,o,a)=>{if("children"!==t&&"tag"!==t&&"props"!==t&&"node"!==t&&"memo"!==t)if("style"===t)for(let o in{...s,...r})s=null==r||null==r[o]?"":r[o],"-"===o[0]?e[t].setProperty(o,s):e[t][o]=s;else"o"===t[0]&&"n"===t[1]?((e.events||(e.events={}))[t=t.slice(2)]=r)?s||e.addEventListener(t,o):e.removeEventListener(t,o):!a&&"list"!==t&&"form"!==t&&t in e?e[t]=null==r?"":r:null==r||!1===r?e.removeAttribute(t):e.setAttribute(t,r)},d=(e,t,s)=>{s=s||"svg"===e.tag;let r=e.props,o=3===e.type?document.createTextNode(e.tag):s?document.createElementNS("http://www.w3.org/2000/svg",e.tag,r.is&&r):document.createElement(e.tag,r.is&&r);for(let e in r)c(o,e,null,r[e],t,s);for(let r=0;r<e.children.length;r++)o.appendChild(d(e.children[r]=u(e.children[r]),t,s));return e.node=o},p=(e,t,s,r,o,a)=>{if(s===r);else if(null!=s&&3===s.type&&3===r.type)s.tag!==r.tag&&(t.nodeValue=r.tag);else if(null==s||s.tag!==r.tag)t=e.insertBefore(d(r=u(r),o,a),t),null!=s&&e.removeChild(s.node);else{let e,i,n,h,m=s.props,f=r.props,g=s.children,b=r.children,v=0,w=0,y=g.length-1,x=b.length-1;for(let e in a=a||"svg"===r.tag,{...m,...f})("value"===e||"selected"===e||"checked"===e?t[e]:m[e])!==f[e]&&c(t,e,m[e],f[e],o,a);for(;w<=x&&v<=y&&null!=(n=l(g[v]))&&n===l(b[w]);)p(t,g[v].node,g[v],b[w]=u(b[w++],g[v++]),o,a);for(;w<=x&&v<=y&&null!=(n=l(g[y]))&&n===l(b[x]);)p(t,g[y].node,g[y],b[x]=u(b[x--],g[y--]),o,a);if(v>y)for(;w<=x;)t.insertBefore(d(b[w]=u(b[w++]),o,a),(i=g[v])&&i.node);else if(w>x)for(;v<=y;)t.removeChild(g[v++].node);else{let r={},c={};for(let e=v;e<=y;e++)null!=(n=g[e].key)&&(c[n]=g[e]);for(;w<=x;){if(n=l(i=g[v]),h=l(b[w]=u(b[w],i)),r[n]||null!=h&&h===l(g[v+1])){null==n&&t.removeChild(i.node),v++;continue}null==h||1===s.type?(null==n&&(p(t,i&&i.node,i,b[w],o,a),w++),v++):(n===h?(p(t,i.node,i,b[w],o,a),r[h]=!0,v++):null!=(e=c[h])?(p(t,t.insertBefore(e.node,i&&i.node),e,b[w],o,a),r[h]=!0):p(t,i&&i.node,null,b[w],o,a),w++)}for(;v<=y;)null==l(i=g[v++])&&t.removeChild(i.node);for(let e in c)null==r[e]&&t.removeChild(c[e].node)}}return r.node=t},u=(e,t)=>!0!==e&&!1!==e&&e?a(e.tag)?((!t||null==t.memo||((e,t)=>{for(let s in e)if(e[s]!==t[s])return!0;for(let s in t)if(e[s]!==t[s])return!0})(t.memo,e.memo))&&((t=e.tag(e.memo)).memo=e.memo),t):"string"==typeof e||"number"==typeof e?f(e):e:f({},""),h=t=>3===t.nodeType?f(t.nodeValue,t):m(t.nodeName.toLowerCase(),e,r.call(t.childNodes,h),1,t),m=(e,{key:t,...s},r,o,a)=>({tag:e,props:s,key:t,children:r,type:o,node:a}),f=(s,r)=>"string"==typeof r&&null!=s&&"object"==typeof s?m(r,e,t,3):m(s,e,t,3,r),g=e=>o(e)?e.flat(1/0).map(e=>g(e)):"string"==typeof e||"number"==typeof e?f(e):e,{h:(s,{class:r,...a},n=t)=>(n=o(n)?n:[n],m(s,{...a,...r?{class:i(r)}:e},g(n))),app:({node:r,view:i,subscriptions:l,dispatch:c=s,init:d=e})=>{let u,m,f=r&&h(r),g=[],b=e=>{u!==e&&(null==(u=e)&&(c=l=v=s),l&&(g=((e,s=t,r)=>{let o=[];for(let t=0,a,i;t<e.length||t<s.length;t++)a=e[t],o.push((i=s[t])&&!0!==i?!a||i[0]!==a[0]||n(i[1],a[1])?[i[0],i[1],(a&&a[2](),i[0](r,i[1]))]:a:a&&a[2]());return o})(g,l(u),c)),i&&!m&&requestAnimationFrame(v,m=!0))},v=()=>r=p(r.parentNode,r,f,f=i(u),w,m=!1),w=function(e){c(this.events[e.type],e)};return(c=c((e,t)=>a(e)?c(e(u,t)):o(e)?a(e[0])?c(e[0],e[1]):e.slice(1).map(e=>e&&!0!==e&&(e[0]||e)(c,e[1]),b(e[0])):b(e)))(d),c}}),y=e=>(t={},s)=>{if(J.is(s,"undefined")){if(t.props)return v(e,{},[t]);J.is(t,"string")||J.is.number(t)||J.is(t,"function")||J.is.array(t)?(s=t,t={}):J.is(t.View,"function")&&(s=t.View,t={})}return v(e,t,s)},x=y("a");y("b"),y("body");let k=y("button"),E=y("circle"),T=y("code");y("description");let S=y("div");y("filter");let _=y("footer"),C=y("g"),R=y("h1"),A=y("h2"),I=y("h3"),O=y("h4");y("head");let M=y("header");y("i"),y("image");let N=y("img"),D=y("input"),P=y("li");y("line"),y("link");let j=y("main");y("map"),y("menu"),y("meta");let G=y("nav"),L=y("p"),W=y("path"),F=y("pre");y("s"),y("script"),y("select");let U=y("span"),B=y("svg"),q=y("table"),V=y("td");y("text");let H=y("th");y("title");let $=y("tr"),z=y("ul");y("view");let K=({to:e,action:t=Q.go,text:s,...r},o)=>{let{href:a,nofollow:i,noreferrer:n,...l}=r;return l.href=e=e||a||"",s&&o?s=[s,o]:s||(s=o||e),"/"===e[0]||"#"===e[0]?l.onclick=(e,s)=>s?(s.preventDefault(),t(e,s)):e:(l.target="_blank",l.rel="noopener",i&&(l.rel+=" nofollow"),n&&(l.rel=`${l.rel} noreferrer`)),x(l,s)},X=e=>{let{collapse:t,items:s=[],text:r,url:o,...a}=e,i={class:{}},{to:n}=a;n===o&&(i.class.active=!0);let l=[];return(!t||o.includes(n??"undefined"))&&s.length&&(l=z(s.map(e=>X({url:o,collapse:t,...e})))),P(i,[n?K(a,r):U(a,r),l])},Y=(e,t)=>{"string"==typeof e?e={content:e}:t?e={content:t,...e}:Array.isArray(e)&&(e={content:e.join("")});let{content:s,lines:r=!0}=e;return S({class:{Pre:!0,lines:r&&"false"!==r}},[S({class:"menu"},[k({onclick:[Q.pre.clip,e=>({e,content:s})]},"copy")]),F(s.trim().split("\n").map(Y.Line))])};Y.Comment=e=>U({class:"comment"},e),Y.Line=e=>T({class:"line"},Y.Words(e)),Y.Word=e=>{if(!e)return"";let t=e.includes("://"),s=e.startsWith("mailto:")||e.includes("@")&&e.includes(".");if(t||s)return K({to:e,text:e});let r="";return("state"===e?r="state":"actions"===e?r="actions":"effects"===e?r="effects":"subscriptions"===e?r="subscriptions":J.pre.keywords.includes(e)?r="keyword":J.pre.builtins.includes(e)?r="builtin":J.pre.booleans.includes(e)&&(r="boolean"),r)?U({class:r},e):e},Y.Words=e=>{let[t,...s]=e.split(J.pre.commentRegex);if(!t.endsWith(":")&&s.length)return[Y.Words(t),Y.Comment(s.join("").split(J.pre.wordRegex).map(Y.Word))];let r=[],o=e;return(e.replace(J.pre.stringRegex,e=>{if(o){let[t,s]=o.split(e);t&&r.push(t.split(J.pre.wordRegex).map(Y.Word).filter(e=>e)),o=s}r.push(U({class:"string"},e))}),o!==e)?(o&&r.push(o.split(J.pre.wordRegex).map(Y.Word).filter(e=>e)),r):e.split(J.pre.wordRegex).filter(e=>e).map(Y.Word)};let J={is:((b=(e,t)=>"function"==typeof b[t]?b[t](e):typeof e===t).number=e=>e===+e,b.integer=e=>e===+e&&e===(0|e),b.float=e=>e===+e,b.array=e=>Array.isArray(e),b.regexp=e=>e instanceof RegExp,b.date=e=>e instanceof Date,b.error=e=>e instanceof Error,b.nil=e=>null===e,b.null=e=>null===e,b.promise=e=>e instanceof Promise,b.objectNative=e=>"[object Object]"===Object.prototype.toString.call(e),b),pre:{booleans:["true","false"],builtins:["Array","Object","String","Number","RegExp","Null","Symbol","Set","WeakSet","Map","WeakMap","setInterval","setTimeout","Promise","JSON","Int8Array","Uint8Array","Uint8ClampedArray","Int16Array","Uint16Array","Int32Array","Uint32Array","Float32Array","Float64Array"],commentRegex:/(\/\/)/gim,keywords:["let","this","long","package","float","goto","private","class","if","short","while","protected","with","debugger","case","continue","volatile","interface","instanceof","super","synchronized","throw","extends","final","export","throws","try","import","double","enum","boolean","abstract","function","implements","typeof","transient","break","default","do","static","void","int","new","async","native","switch","else","delete","null","public","var","await","byte","finally","catch","in","return","for","get","const","char","module","exports","require","npm","install","=>"],stringRegex:/("|')(.*?)\1/gim,wordRegex:/( )/gim},preventDefault:e=>(e.preventDefault(),e)},Q={changeTheme:e=>({...e,pageClass:{...e.pageClass,light:"dark"===e.theme},theme:"dark"===e.theme?"light":"dark"}),go:(e,t)=>{if(!t||!t.currentTarget)return e;let s=t.currentTarget.href.replace(window.location.origin,""),[r,o=""]=s.split("#");if(r===e.url&&o===e.hash)return o&&(window.location.hash=o),e;let a=e.pages,i=a&&a[r]&&a[r].title;i&&(document.title=e.title=i),r!==e.url?o||window.scrollTo({top:0}):window.location.hash=o;let{scrollY:n}=window;return window.history.pushState({url:r,hash:o,scrollY:n},String(e.title),s),{...e,url:r,hash:o,prev:e.url}},nospy:{toggle:e=>(e.nospy.show=!e.nospy.show,{...e})},pop:(e,t)=>{let{pathname:s,hash:r}=window.location;r=r.substring(1);let o=0;return t&&t.state&&(s=t.state.url,r=t.state.hash,o=t.state.scrollY||0),r?window.location.hash=r:window.scroll({top:o}),{...e,url:s,hash:r}},pre:{clip:(e,{content:t})=>{if("u">typeof document&&"function"==typeof document.execCommand){let e=document.createElement("textarea");e.id="copy",e.innerHTML=t,document.body.appendChild(e);let s=document.getElementById("copy");s.select(),document.execCommand("copy"),document.body.removeChild(s)}return e}}},Z=(e,t)=>{let s=s=>e(t,s);return addEventListener("popstate",s),()=>removeEventListener("popstate",s)},ee={"/test/":()=>[R({id:"magictest"},"@magic/test"),L({},["Declaratively test your ecmascript module files."," No transpiling of either your codebase nor the tests."," Fast."]),(e=>{if("string"==typeof e)e={project:e};else if(!e.project)return;let{branch:t="master",host:s="github"}=e,{project:r=!1}=e,o="",a=r;r.startsWith("@")?(o="@",r=r.substr(1)):a=r.split("/")[1];let i=[["npm",(e=r)=>e&&{to:`https://www.npmjs.com/package/${a}`,src:`https://img.shields.io/npm/v/${o}${e}?color=blue`}],["node",(e=r)=>e&&{src:`https://img.shields.io/node/v/${o}${e}?color=blue`}],["license",(e=r)=>e&&{src:`https://img.shields.io/npm/l/${o}${e}?color=blue`}],["travis",(e=r)=>e&&{to:`https://travis-ci.com/${e}`,src:`https://img.shields.io/travis/com/${e}/${t}`}],["appveyor",(e=r)=>{if(e){let[s,r]=e.split("/");return s=s.replace(/-/g,""),{to:`https://ci.appveyor.com/project/${s}/${r}/branch/${t}`,src:`https://img.shields.io/appveyor/ci/${s}/${r}/${t}.svg`}}}],["coveralls",(e=r)=>({to:`https://coveralls.io/${s}/${e}`,src:`https://img.shields.io/coveralls/${s}/${e}/${t}.svg`})],["snyk",(e=r)=>e&&{to:`https://snyk.io/test/${s}/${e}`,src:`https://img.shields.io/snyk/vulnerabilities/github/${e}.svg`}]].map(([t,s])=>s(e[t]));if(i.length)return z({class:"GitBadges"},i.map(({to:e,src:t})=>{if(!t)return;let s=(e=>{"string"==typeof e&&(e={src:e});let{loading:t="lazy"}=e;if(e.src)return Object.hasOwn(e,"alt")||(e.title?e.alt=e.title:e.alt=""),e.loading=t,N(e)})({src:t,height:"23"});return e?P({},K({to:e},s)):P(s)}))})("@magic/test"),A({id:"getting-started"},"Getting Started"),L({},["the ",K({to:"/getting-started/"},"Getting Started")," page walks you through the whole thing."]),Y({lines:"false"},"npm i --save-dev --save-exact @magic/test"),Y(`
// test/yourFileToTest.js
export default [
  { fn: () => true, expect: true, info: 'true is true' },
]
`),A({id:"features"},"Features"),z({},[P({},[K({to:"/writing-tests/"},"Write tests")," in plain JavaScript or TypeScript"]),P({},[K({to:"/lib/"},"Utility functions")," for deep equality, mocking, HTTP, and more"]),P({},[K({to:"/svelte/"},"Svelte 5")," component testing built-in"]),P({},[K({to:"/cli/"},"CLI tools")," with sharding for parallel test execution"]),P({},[K({to:"/test-isolation/"},"Test isolation")," for preventing state leakage"]),P({},[K({to:"/error-codes/"},"Error codes")," for programmatic error handling"])]),A({id:"quick-examples"},"Quick Examples"),I({},"Simple test"),Y(`
export default [
  { fn: () => 1 + 1, expect: 2 },
  { fn: () => 'hello', expect: 'hello' },
]
`),I({},"Async test"),Y(`
import { promise } from '@magic/test'

export default [
  {
    fn: promise(cb => setTimeout(() => cb(null, true), 100)),
    expect: true,
    info: 'handle promises',
  },
]
`),I({},"Deep equality"),Y(`
import { is } from '@magic/test'

export default [
  {
    fn: () => ({ a: 1, b: 2 }),
    expect: is.deep.equal({ a: 1, b: 2 }),
    info: 'deep compare objects',
  },
]
`),I({},"Mock function"),Y(`
import { mock } from '@magic/test'

export default [
  {
    fn: () => {
      const spy = mock.fn()
      spy('arg1')
      return spy.calls.length === 1
    },
    expect: true,
    info: 'mock tracks calls',
  },
]
`),A({id:"learn-more"},"Next steps"),z({},[P({},[K({to:"/getting-started/"},"Getting Started")," - install, setup, first test"]),P({},[K({to:"/writing-tests/"},"Writing Tests")," - hooks, promises, types, multiple tests"]),P({},[K({to:"/lib/"},"Utility Functions")," - deep, fs, curry, log, vals, env, http, mock, has"]),P({},[K({to:"/svelte/"},"Svelte Testing")," - mount components, interact, assert"]),P({},[K({to:"/svelte/4-vs-5/"},"Svelte 4 vs 5")," - feature comparison"]),P({},[K({to:"/cli/"},"CLI & Usage")," - flags, sharding, performance tips"]),P({},[K({to:"/cli/flags/"},"CLI Flags Reference")," - detailed flag table"]),P({},[K({to:"/cli/sharding-cheatsheet/"},"CLI Sharding Cheat-Sheet")," - CI/CD examples"]),P({},[K({to:"/cli/performance-tips/"},"Performance Tips")," - optimization techniques"]),P({},[K({to:"/cli/common-pitfalls/"},"Common Pitfalls")," - troubleshooting tips"]),P({},[K({to:"/test-isolation/"},"Test Isolation")," - prevent state leakage between tests"]),P({},[K({to:"/error-codes/"},"Error Codes")," - programmatic error handling"]),P({},[K({to:"/error-codes-quicklook/"},"Error Codes Quick Look")," - quick reference table"]),P({},[K({to:"/changelog/"},"Changelog")," - detailed release history"])]),L({},["This library tests itself. Have a look at ",K({to:"https://github.com/magic/test/tree/master/test",text:"the tests"})," on GitHub."])],"/test/404/":()=>S({},"404 - not found."),"/test/changelog/":()=>[R({id:"changelog"},"Changelog"),A({},"0.3.75"),z({},[P({},'fix(browser): the import graph walk skips type-only declarations - getImportSpecifiers collected every module-source node without checking importKind/exportKind, so `import type { Test } from "@magic/test"` followed the package index into node builtins ("node builtin node:fs cannot run in a browser") and EVERY test file with a type import (the documented format) failed the browser phase; declaration-level type marks are now skipped in the browser resolver (same rule the svelte compile extractors already applied in 0.3.73)'),P({},"fix(browser): specifier resolution is genuinely importer-relative - the old resolveSpecifier used import.meta.resolve(spec, parent), but synchronous Node IGNORES the parent argument (the package context is always the calling module's), so every consumer's own `#` aliases and dependency versions misresolved through @magic/test's package; the resolver now implements the walk itself: `#` aliases match the importer's nearest package.json imports, bare specifiers walk node_modules up from the importer with exports conditions (browser/import/module/default) - pinned by fixture tests from outside the package"),P({},"feat(browser): MAGIC_TEST_BROWSER_ALIAS - ;-separated from=to specifier aliases for browser graphs (exact or * prefix; target = path or bare specifier resolved from the cwd), checked before every other rule; the escape hatch for virtual modules like SvelteKit's $app/state that have no file on disk"),P({},'feat(browser): MAGIC_TEST_BROWSER_ARGS - whitespace-separated extra Chromium launch flags for browser: true tests (programmatic options.args still wins); headless WebGPU now works: MAGIC_TEST_BROWSER_ARGS="--enable-unsafe-webgpu --use-angle=swiftshader"')]),A({},"0.3.74"),z({},[P({},"feat(browser): the browser phase runs CONCURRENTLY with the node suites - run() starts the browser phase up front instead of waiting for all node suites to finish, in a dedicated worker thread (browserWorker.ts, spawned via runBrowserFilesInWorker). In-process concurrency was not possible: the CDP driver swaps globalThis.Event/WebSocket/queueMicrotask to the pristine Node values for the browser's lifetime, while happy-dom-based suites install their own globals over globalThis at any moment - overlapped in one thread, undici's WebSocket then constructs its events with happy-dom's Event and fails Node's brand check (an uncaught TypeError killed the run), and DOM suites would have observed the swapped values; a worker thread's globalThis is immune in both directions. Results still merge/print after the node suites settle, so the output order stays deterministic (node first, browser second); worker deaths come back as outcome.error like the runner's own contract, and the abort path awaits the in-flight phase so Chromium gets closed; pinned by a browser-less worker round-trip test (test/run/browser/workerRunner.ts)"),P({},"feat(browser): downloaded-browser caches are discovered, and the opt-in auto-download is wired into the runner - resolveBrowser now also scans the puppeteer cache (~/.cache/puppeteer / $PUPPETEER_CACHE_DIR) and the magic-test cache (~/.cache/magic-test-browsers / $MAGIC_TEST_BROWSER_CACHE) for already-downloaded browsers (hash-agnostic <browser>/<buildId>/<platform>/… walk, known exe names with the executable bit, still validated with --version; system browsers still win, the result carries source: downloaded) - so npx puppeteer browsers install chromium just works, no path juggling; the runner no-browser branch now honours --browser-download / MAGIC_TEST_BROWSER_DOWNLOAD=1 and downloads a cached Chromium instead of failing (the opt-in existed in install.ts but was never wired - and --browser-download itself was documented but did not exist as a CLI flag; it now does, setting the env like its sibling browser flags); the missing-browser error/skip messages name every concrete fix (system install, the npx puppeteer command, auto-download, --browser <path>, skip policy)"),P({},"deps: update"),P({},"fix(coverage): treat dotted names as V8 inference - V8 invents call-site names for anonymous callbacks (ws.addEventListener.once, promise .then chains), and the same inferred name repeats across distinct listeners, so a hit/miss pair within the drift window looked exactly like stale-build merge drift on a fresh build; a real identifier can never contain a dot, so dotted names are excluded from twin matching - supersedes the narrow addEventListener-only exclusion, which shipped in no published version"),P({},"refactor: guards in runners, probes, walkers - typeof/instanceof checks replaced with is.* guards (~50 sites), countTests/convertSuite narrow via guards (the TestObject casts are gone), walkTests takes unknown (retires a @ts-expect-error in tests)"),P({},"refactor(dom): type-checked fake descriptors and shim cleanup - webgpu/audio/image descriptor fields are read through is.* helpers and the shared-state slots sit behind shape guards; the $app shims' callbacks are typed with the object handlers actually receive (BeforeNavigate); timer IDs get honest union types instead of as never"),P({},"refactor: validate untrusted data at parse/IPC boundaries - cache manifests, lock records, bridge + dts worker results, package.json exports and run summaries are shape-checked before use, so corrupt files route into the existing fallbacks instead of masquerading as typed data; BridgeTask becomes a discriminated union (the worker narrows fields from msg.type)"),P({},"refactor(browser): sound types in runtime, CDP, runner - BrowserTestResult aliases TestResult (type-only import, erased at transpile) so the JSON round-trip shape is compiler-enforced; wire values (targetId, sessionId, results) are validated instead of cast; normalizeResults takes unknown[] and guards every field"),P({},"refactor(types): shared guards + degenerate unions - new dependency-free guards.ts (isObj/isArr/isFn) so browser-served modules can use them (is.array widens to any[], isArr does not); () => unknown | Promise<unknown> collapses to unknown - CleanupFunction/SuiteHook now state that plainly"),P({},"fix(svelte): unmount in mountErrors - a leaked svelte mutex deadlocked t --native"),P({},"feat(browser): the --native runner runs browser: true tests in real Chromium - processFile partitions each file's collection (partitionCollection), only node leaves convert to node:test items, and files with browser leaves are recorded; during registration runBrowserFiles executes every browser file in Chromium ONCE and each browser TestResult becomes a node:test it() asserting its already-known outcome (name = info, else the cleaned fn source; a failure re-throws Expected/Got exactly like the node runner), harness-level failure becomes one failing case, the skip policy registers nothing; the browser machinery is lazy-imported (loaded only when a browser file exists) and only the default export is routed (named exports stay node-side, mirroring the unit runner)"),P({},"refactor(browser): drop the Buffer shim - @magic/types 0.1.44 makes is.deep.equal compare binary data via isArrayBufferView (ArrayBuffer.isView - no Node global needed), so the runtime's globalThis.Buffer shim is gone; the browserLive typed-array test now guards the behavior end-to-end in real Chromium and pins the dependency version"),P({},"fix(browser): the Buffer shim compared typed arrays content-sensitively - isBuffer: () => false didn't just skip buffer comparison, it let Buffer/Uint8Array fall through to the final typeof a === typeof b check, so TWO DIFFERENT VIEWS COMPARED AS EQUAL (silent false-positive - browsers use Uint8Array, not Node Buffer, so the path is common); isBuffer is now ArrayBuffer.isView, which takes the real byte-comparison branch (different views → false, identical → true)"),P({},"feat(browser): parallel browser pages + per-session event routing - files run concurrently through a bounded pool (default 8; each page is a renderer process) with results/suites in INPUT order (the pool writes by index), so the merged report stays deterministic; the CDP driver routes console/exception/log events by flattened-session id (pageListeners map) instead of one shared eventBus that newPage overwrote - pages no longer clobber each other's events, and listeners unregister on page close"),P({},"feat(browser): importer-relative resolution + dynamic import() graph walk - resolveSpecifier uses import.meta.resolve(spec, parent) with the IMPORTING file as parent, so bare specifiers walk node_modules from the importer and # aliases resolve against the importer's package imports field (the zero-arg form resolved against @magic/test's own package.json - a consumer's own #imports aliases misresolved); getImportSpecifiers is a generic recursive AST walk collecting every module-source node (ImportDeclaration, ExportNamed/AllDeclaration, ImportExpression) with a string-literal source at any nesting depth, so dynamic import() specifiers land in the import map (template-literal and non-literal sources are skipped - not statically resolvable)"),P({},"feat(browser): V8 coverage from Chromium through the existing pipeline - the CDP driver starts Profiler.startPreciseCoverage BEFORE Page.navigate (about:blank target first - scripts compiled before the profiler starts are not covered), TS is transpiled with an INLINE source map (no extra .map request, real stack traces), every served file is recorded (requested path → resolved file + map + lineLengths), and page scripts are converted to the node NODE_V8_COVERAGE process-coverage format (served urls → file://<resolved>, TS files contribute source-map-cache entries) - the existing loadCoverage/convertScript/merge pipeline consumes it unchanged; the stale-build heuristic excludes V8's call-site-inferred listener names (anonymous listeners registered the same way share an inferred name - not stale-build twins)"),P({},"feat(browser): runner wiring - browser: true tests run in real Chromium. run() partitions each collected file (partition.ts): entries without a single browser leaf go through the exact previous path with the ORIGINAL collection (containment by construction - a suite with no browser: true anywhere behaves bit-identically), browser leaves never reach runSuite, so they cannot be worker-dispatched. The new runBrowserFiles resolves the browser once, launches ONE headless Chromium (lazily), and per file: builds the import graph (test file + runtime + filter), serves it on an ephemeral loopback file server (on-the-fly TS transpile), opens a page, polls __MAGIC_TEST_DONE__, reads the JSON results and converts them to node-shaped TestResults + a Suite that merge, print and count exactly like node results - it never throws, harness-level problems come back as outcome.error/outcome.skipped and fold into the exit code (a synthetic failure per file when the browser is missing and the policy is fail). Full browser runtime: nested suites, beforeAll/afterAll/beforeEach/afterEach, per-test before(cleanup)/after, runs, per-test timeout, shared evaluateTestResult/getTestKey/cleanFunctionString so comparison and key/msg semantics CANNOT diverge between the two paths; hook errors are logged and do not flip pass/fail (mirroring node); component → explicit error (Svelte component tests are node-only), __isolate → warn once + run (isolation is a node-worker concern). The CDP driver survives the happy-dom global shims (node:http instead of fetch; pristine WebSocket/Event/queueMicrotask swapped in for its lifetime, restored on close). CLI: --browser <path>, --browser-missing fail|skip (env: MAGIC_TEST_BROWSER, MAGIC_TEST_BROWSER_MISSING, MAGIC_TEST_BROWSER_TIMEOUT)"),P({},"feat(browser): per-test browser execution via real Chromium over CDP - an opt-in browser: true field on Test AND suite objects (a node's own value wins, else it inherits the nearest ancestor suite's value, default false); browser resolution is CDP-only with one rule on every OS (Chromium → Chrome → Edge, each candidate discovered via PATH/common locations/Windows registry and VALIDATED with --version before use - no Safari/WebDriver path: we test general JS in a real browser, not engine quirks); when no browser is found the default fails loudly, MAGIC_TEST_BROWSER_MISSING=skip skips (node results still stand); opt-in auto-download of a cached Chromium via @puppeteer/browsers (--browser-download / MAGIC_TEST_BROWSER_DOWNLOAD=1, cache dir MAGIC_TEST_BROWSER_CACHE, default ~/.cache/magic-test-browsers) - the dependency is optional and lazily imported, a missing install produces a clear actionable error"),P({},"feat(dom): render/audio/loop fakes ported from consumer test suites (arm/engine test/.mocks/fakeGL.ts) - initImageBitmap() stubs the global ImageBitmap class three/webgpu's TextureNode._getFlipYUniform touches unguarded (WebGPURenderer-on-WebGL-backend tests); opt-in because stubbing a global constructor changes instanceof semantics. initFakeXR() stubs XRWebGLLayer for three.js WebXR paths. initFakeAudio({ timeDomainFill?, frequencyFill? }) installs a fake AudioContext (+ webkitAudioContext) with the full node-construction surface (gain/analyser/buffer-source/compressor/panner/media sources, decodeAudioData, suspend/resume/close); analyser fills default to 128 and a second call retunes them without reinstalling (level is semantically meaningful - consumers inject different fills for loud vs idle). freezeRaf()/unfreezeRaf() no-op/restore requestAnimationFrame on globalThis AND window (three.js captures self as its rAF context) - happy-dom's setImmediate-based rAF keeps render loops firing between/after tests otherwise; the pair matters because a permanent freeze deadlocks sibling suites that await a frame. All opt-in, never auto-installed"),P({},'fix(analysis): __isolate counts for suite-level isolation analysis - testNeedsIsolation (per-test) honored it, but analyzeTestHooks only looked at before/after/beforeEach/afterEach, so an array suite whose only isolation signal was __isolate never reached runIsolatedArray and ran main-thread with snapshot/restore - racing sibling suites on shared globals (found by the freezeRaf test breaking requestAnimationFrame.ts in shared runs; the ddl tests\' "routed to an isolated worker batch" comment described behavior that never happened). Suites with hooks or global-touching fns are unaffected; ddl-style env-only suites keep their main-thread path (modifiesGlobals stays false)')]),A({},"0.3.73"),z({},[P({},"fix(svelte): type-only imports are erased instead of rewritten as value imports - the import extractors treated every ImportDeclaration as a value import, so import type { Path } from '$app/types' was rewritten into a runtime import { Path } from the $app/types shim (which only provides type names), and every test file transitively importing such a module died at ESM linking with \"does not provide an export named 'Path'\" (hit downstream in @systemkollektiv/pocketbase, where the auth utils import SvelteKit's Path type); declaration-level importKind: 'type' (import type { X }, import type Def, import type * as NS) and per-specifier type marks (import { type A, B }) are now dropped in all four extractors (extractImports, extractImportsSync, extractImportedNamesFromCode, extractPureNamedImportsFromCode), covering both the async and the sync loader path; an import whose specifiers are ALL type-marked is skipped entirely and deliberately NOT treated as a side-effect import (import 'pkg' still runs); pinned by 7 tests (5 \xd7 extractImportsSync shapes, 2 \xd7 processImports end-to-end against the $app shims)")]),A({},"0.3.72"),z({},[P({},"test: coverage round 3 - 89.45% → 89.67%: expectedArguments destructuring + paren-less arrow shapes (pinned via eval - the TS loader re-emits parens, so the no-paren branch is unreachable from hand-written source; also pins the first-)-cut truncation of default-arrow params), the JS-barrel re-export chains (batch/named/namespace .js re-exports, the svelte-only package IMPORT, the degraded throwing placeholder for a broken .svelte, processJsReexport visited-set reuse), persistent-cache dropManifestEntries/getCacheDir (the cache-cap eviction path), the one-call initMaplibre setup (WebGL2 + Worker shim - a SINGLE test: it mutates globalThis.Worker, and initWorkerShim is a no-op while a Worker global exists), and resolveAlias's extension-less sibling fallback (a .js import resolving to the bare file). Skipped as unreachable: the pathUtils dead ext check inside an ext!=='' guard, compiler-cache's cache-hit-only branches, the acquireLock waiter branch (OPEN_ISSUES), maybeInjectMagic's config block (needs a real magic app boot)"),P({},"fix(error): toImportError propagates the original error's code again - the propagation branch was gated on is.ownProp, which gates on isObjectNative, false for EVERY Error instance, so no real input ever carried its code into the wrapper. Found by the new coverage tests; pinned by them"),P({},"test: coverage round 2 - 88.91% → 89.45%: the phase timeline (printPhases table), import-error wrapping, acquireLock semantics, the $app paths/navigation/env shims (env via a child-process fixture config - the shim reads vite.config at module-eval time), mount error wrapping ([svelte] link wrap, plain passthrough, symbol-props rejection - as a SEQUENTIAL suite: plain-array suites run tests concurrently, and concurrent mounts race the shared svelte mutex), import-map package resolution (exact/wildcard/parent-key/directory targets), the .d.ts type-check worker message handler, and the SvelteKit request-store mock rewritten as a child-process test (the in-process fake was order-dependent: runTestCore caches loadKit per process, so a suite-level fake only won the race by luck)"),P({},"fix(loader): the sync loader's $app shim resolution is alive again - appShims.ts moved into the tsLoader/ subdirectory in the module split (one level deeper), but its shimsDir math still went up two levels, so resolveAppImportSync pointed at a nonexistent directory and returned null for EVERY $app/* import on the registerHooks path (dead since the split, b67afb23). Found by the new coverage tests - the sync path had no $app coverage; pinned by 10 tests (shim resolution + $app/env private/public synthesis)"),P({},"test: coverage round - nine new test files raise statement coverage 86.97% → 89.05% warm / 89.10% cold (acceptance bar 88.79%): the sync loader internals (appShims, queries, syncFs/syncTranspile/syncAliases), transpileCache (incl. the disk-hit path via fixed-key probes), the fake WebGL2 context, the SvelteKit request-store mock (fake-kit ready path), compileSvelteJs, the resolve-phase path normalization, the svelte-only import strategies (incl. the lazy-barrel gate), the $app/state shims, and the JS-barrel re-export walker; also pins the one-shot component unmount (P0.3)"),P({},"feat(runner): worker-execution ruler - MAGIC_TEST_WORKER_TRACE=1 counts and times every isolation-worker round-trip (spawn → settle) in the runner, and the worker reports its own phase breakdown (spawn→boot, bootstrap, setup, beforeAll, prewarm, run, cleanup, residual) via a FIFO message correlated by worker identity - isolation workers .terminate() after every round-trip, so --cpu-prof never flushes them and the execution phase was invisible; first measurements: run p50=8ms, the phase is contention-dominated (fixed spawn+bootstrap overhead ~290ms), not structural"),P({},"refactor(svelte): resolveAndCompileImport split into one strategy per phase - the 660-line module becomes entry (dedup + orchestration), resolve (import-map, $app shims, svelte client, scoped/bare packages, vite aliases, relative paths, per-specifier memo) and compile (CSS/asset classification, on-demand barrel, barrel compile, full compile with persistent record) + a shared svelteOnly module; consumer import paths unchanged; two bugs caught by the suite during the move and fixed (shimsDir relative depth, isolation test hygiene)"),P({},"feat(runner): timeout diagnostics for tests that time out with a FileReader/Image promise chain still pending - the failure path now reports pending native image decodes (cross-copy Symbol.for registry: count + oldest elapsed) and DOM timer health (a 0ms timer on the shared happy-dom window raced against a real-time budget - happy-dom's FileReader runs on window.setTimeout, so 'starved' discriminates scheduling starvation from native-decode contention); wired into runTestCore's catch (main and worker paths), best-effort: never throws, never changes the failure, silent when there is no DOM and nothing pending"),P({},"fix(dom): checked() fires input before change, like a browser - checkbox/radio activation dispatches input THEN change; the shim dispatched only change, so bind:checked (which listens for change) kept working but anything listening for input missed the event; the test asserts the dispatch order"),P({},"docs: $app/paths match() is a test shim, not the router - it has no route manifest, matches three built-in patterns and returns null otherwise; resolve()/asset() honor base/assets scraped from the vite config kit block"),P({},"fix(runner): the native runner runs every matching hook file - beforeAll/afterAll dispatch used .find() on the basename, so two hook files sharing a basename across directories silently dropped all but the first; now .filter(). The header comment documents the runner's role and its verified known divergences from the unit runner (shared evaluateTestResult keeps pass/fail decisions in sync; no sharding/throttling; NODE_V8_COVERAGE re-exec coverage)"),P({},"refactor(svelte): compileSvelteJs uses the shared compiler cache - it was the last module with its own svelte/compiler import cache; it now goes through compiler-cache.ts (one cache, pre-imported on the main thread, lazy in workers)"),P({},"fix(analysis): testWalker sees siblings of a tests/nested key - the walker skipped ALL sibling keys of an object-style suite whenever tests or nested was present, but the runner treats every key except beforeAll/afterAll/fn/tests as a suite, so isolation analysis never saw mixed object-style suites (their hooks never scanned → isolation decisions missed); the walker now treats the same keys the runner does"),P({},"fix(svelte): brace-balanced kit-block scraping for the $app shims - $app/env and $app/paths scraped vite.config with a non-greedy kit regex that stopped at the FIRST inner }, silently dropping every key after any nested object (kit: { files: { routes: ... } }, adapter calls with braces); the new shared shims/$app/kitConfig.ts does a brace-balanced, string-aware scan and both shims consume it"),P({},"docs: stale-facts pass over README and docsrc - the compileSvelte bullet shows the current async signature, npm test is no longer labelled the fast mode (fast is npm run test:ci / t -p; npm test runs coverage), changelog typo fixed (0.3.41 referenced 0.0.40, meant 0.3.40)"),P({},"fix(svelte): degraded barrel compiles throw the cause, not a baffling TypeError - a timed-out svelte-only barrel compile emitted export const X = {}, so the test failed with X is not a function far from the real cause, and a NON-timeout compile error was stubbed with no warning at all; the placeholder is now callable and throws the cause when used (property access behaves like the old {}), every failed compile is warned, and timeouts still mark the transform degraded so the stub is never cached"),P({},"fix(perf): the prewarm warm-cache probe sampled the wrong bucket - graphLooksWarm() probed the first five manifest entries under node_modules (in practice test-fixture packages: always-miss stale paths, or swept to empty), so it could NEVER return true and every warm run paid a full prewarm pass (phase delta +640ms); the probe now samples the RESOLVED COMPONENT SOURCES themselves - warm prewarm +640ms → +7ms, cold path unchanged"),P({},"perf: transpile memory cap 512 → 2048 MiB - headroom, not speed: a full run transpiles ~250 files per process, so the cap was never reached; bumped in both mirrored layers (async transpileCache and sync syncTranspile)"),P({},"fix(perf): the bench harness reports the real run, not a nested child - bench-run.mjs parsed the FIRST Ran N tests line, and nested child runners (workerE2e et al.) print their own summaries, masking the parent's numbers (reported tests=10); it now takes the LAST match. persistentCache.test.ts compares against the CACHE_DIR constant instead of hardcoding the default dir (any run with MAGIC_TEST_CACHE_DIR set used to fail it)")]),A({},"0.3.71"),z({},[P({},"test(dom): the MessageChannel globals suite works with ports that lack unref() - the DOM environment exposes happy-dom's MessagePort polyfill, which has no Node unref() (and the DOM lib type used in tests doesn't declare it either), while the suite called port.unref() directly; unref now runs through an optional call, so the suite's event-loop-free-exit guarantee holds for Node's ports and the polyfill's alike")]),A({},"0.3.70"),z({},[P({},"fix: typescript code generators fixed for 7"),P({},"update dependencies (typescript 7!)")]),A({},"0.3.69"),z({},[P({},"fix(compile): svelte-only package imports are kept, never stubbed - processImports replaced them with const X = {}, a workaround from before the loader could resolve svelte-only packages, so the compiled component held an empty object and every test rendering the imported component died inside the update flush; the bare import now stays in the compiled output and the runtime loader resolves svelte-only packages through compileSvelteFile (the P1 mechanism); cached stubbed artifacts cannot survive the upgrade: the manifest pipeline stamp covers the changed compile stage"),P({},"fix(bin): a package svelte-condition target that is plain JS/TS is loaded natively instead of compiled as a Svelte component - packages pointing the svelte condition at a JS barrel (the svelte-easy-crop shape) were fed to the Svelte compiler, which treated the barrel's source code as template text; only raw .svelte targets need precompiling, JS/TS entries are now returned as file URLs and their inner .svelte imports go through the existing resolve+load hooks; applies to both the scoped and unscoped svelte-only blocks"),P({},"test(svelte): regression coverage for svelte-only package imports - unscoped, scoped, and JS-barrel (svelte-easy-crop) shapes mount and render the dependency through a consumer component, plus a compile-level assertion pinning that the bare import survives and is never stubbed")]),A({},"0.3.68"),z({},[P({},"feat(svelte): component: fields and mount() accept bare package specifiers - component: 'svelte-easy-crop' (or '@scope/ui/Button') previously died with Svelte component not found; only paths and #-import-map specifiers resolved; bare specifiers now resolve through the package's svelte export condition via the collector's own resolver, so packaged components - including svelte-only packages and subpath exports - mount exactly like source components, and the prewarm warms their compile graph too; path-shaped specifiers keep their path semantics"),P({},"fix(cache): the compile-cache manifest lock no longer loses updates under load - the age-based steal (lock older than 10s = pathological stall) could fire against a LIVE holder whose RMW continuation was merely starved of event-loop time; the stealer commits, the stalled holder resumes and writes its stale read over the stealer commit - a just-recorded entry missing on the very next lookup; four layers now: holders heartbeat the lock while their RMW runs, the RMW re-reads and re-applies if the manifest changed underneath it, a write fence verifies lock ownership immediately before writing and REDOES the mutation under a fresh lock instead of clobbering, and lock release retries instead of orphaning the record on a transient failure"),P({},"fix(dts): the .d.ts check worker's bootstrap survives transient loader failures - the eval-worker bootstrap (register(loader) + import(entry)) was fire-and-forget, any hiccup became an unhandled rejection, killed the thread with exit code 1, and took EVERY pending type-check down with it; the bootstrap now awaits the registration, retries the whole sequence once after a short pause, and only then exits non-zero - which the parent turns into a descriptive rejection"),P({},'feat(dom): the DOM environment is built eagerly by default - at runner/worker start, before the first test module is imported; File/Blob/FormData/URL are Node-owned keys that cannot carry lazy getters, so under the lazy default a new File(...) constructed before the first DOM access produced a File from a different realm than happy-dom FileReader expects - a deterministic "parameter 1 is not of type Blob" failure in single-file runs; MAGIC_TEST_LAZY_DOM=1 restores the deferred build (plain non-DOM suites then pay no DOM cost); MAGIC_TEST_EAGER_DOM=1 is accepted as a no-op; prewarm workers stay lazy by construction'),P({},"fix(dom): the Image polyfill notifies addEventListener listeners and fires error on decode failure - it stubbed addEventListener/dispatchEvent to no-ops on the SHARED HTMLImageElement.prototype, so every <img> in the DOM lost event handling, and the polyfill's own load notification only ever reached the onload property handler, so every img.addEventListener('load', ...) flow in component code was untestable; decode failures dispatched load instead of error; the overrides now live on a per-window intermediate prototype, addEventListener/removeEventListener track per-instance listeners that fire alongside the onload/onerror handlers, the native dispatch happy-dom raises inside the src setter is suppressed, and window.Image === globalThis.Image"),P({},"feat(loader): unscoped packages that export ONLY the svelte condition (the whole unscoped Svelte-library ecosystem) resolve through the svelte compile path instead of dying with ERR_PACKAGE_PATH_NOT_EXPORTED - Node does not know the svelte condition, and a global --conditions=svelte breaks svelte itself; the loader now mirrors its scoped-package handling for unscoped bare specifiers, gated on the absence of every server-safe condition (import/browser/default/node/require) so server-safe packages keep normal resolution; the per-package answer is cached for the run"),P({},"fix(coverage): compiled .svelte components report real source lines - the compiler source map describes the generated code, but processImports (import rewriting) and transformForNode (_unknown_ renames) shift every offset after them before the file is written, so coverage remapped through the stale map landed past the end of the source file; both rewrites now report their edits and adjustSourceMap translates every mapping generated position through them; when a script executed content provably differs from the file on disk and no map bridges them, the report marks the uncovered-line list with a ? instead of presenting generated-code coordinates as source lines"),P({},'fix(prewarm): the prewarm worker registers the Svelte/TS loader itself - module.register is per-thread, so the main process registration never reached it, every .svelte prewarm import died with Unknown file extension ".svelte" under MAGIC_TEST_VERBOSE_ERRORS, and the prewarm silently warmed nothing'),P({},"fix(isolation): snapshots no longer corrupt function-bearing globals - deepClone drops functions (they cannot cross the postMessage boundary), so a global whose graph contains methods was restored into isolated workers as a method-less shell (d.createBuffer is not a function for every later user); such globals are now stored as a marker (the property counts as seen, so restore never deletes the worker's live value) and never installed; the fake-WebGPU slot joins the explicit skip list alongside the shared window and the timer state"),P({},"update dependencies")]),A({},"0.3.67"),z({},[P({},"fix(cache): the persistent compile cache can no longer serve an artifact for a source version it was not compiled from - entries recorded the file stat at record time, so a write during the compile window (editor save, cp, git stash/pop, formatter; 25-800ms measured, most of it processImports) left the manifest describing the NEW file next to the OLD output, validating perfectly forever. compileSvelte now returns the SourceVersion it compiled (stat before the read, sha256 of those bytes) and recordCompile requires it; getCachedCompile no longer skips the hash when mtime+size match (an mtime-preserving rewrite - cp -p, rsync -a, touch -r, a restore - used to hit forever), and validation is content-based all the way down: every check recomputes the source sha256 instead of trusting a memo keyed on the file identity (dev:ino:ctime:mtime:size) - coarse-tick filesystems (ext4 updates ctime on a ~4ms tick) reproduce an identical identity across an mtime- and size-preserving rewrite within one tick, and a stale memo then keeps serving the artifact compiled from the previous version; the read is the cost of soundness"),P({},"fix(cache): the manifest is invalidated when the compile pipeline itself changes - the artifact is a function of the source AND of the pipeline (preprocessors, import rewriting, transforms), and a pipeline change used to leave every source hash matching with nothing to invalidate; the manifest now records a content hash of the pipeline code (content, not mtime, so installs that re-extract with fresh mtimes do not wipe CI caches; computed lazily, memoized per process; unknown never invalidates, on either side)"),P({},"fix(svelte): the source map is part of the compiled island - a missing .map sidecar (partial wipe, failed write) left the component hitting the cache with every import intact and every test green, while V8 coverage remapping through it silently read 0%; the island check now requires the sidecar when referenced, turning that into the recompile-and-heal path (the css sidecar stays optional by design)"),P({},"feat(cache): the cache dir has a ceiling and can be inspected - it had no bound at all (the sweep dropped manifest entries whose source was gone but never the files behind them), so a CI job caching MAGIC_TEST_CACHE_DIR between runs only ever grew. MAGIC_TEST_CACHE_MAX_MB (default 512, 0 disables) evicts the oldest derived files after the run down to half of it - never anything newer than the run (a compiled artifact is an import target; deleting one mid-run is an ERR_MODULE_NOT_FOUND), never the manifest/lock/discovery files - and drops their manifest entries. New t --cache prints per-bucket size, entry count, the svelte/pipeline stamps and whether they are current, orphaned artifacts, and the cap state"),P({},"fix(collection): the stall watchdog is armed, not polled - the setInterval poll (stallTimeoutMs/4, floor 250ms) woke the loop even while the batch was healthy and added up to a quarter of the timeout (5s at the default) on top of every abort, so a correct abort could be observed seconds late and fail its own wall-clock bound on a busy box; a setTimeout armed on the last progress and re-armed by every completion makes the bound the bound, and a healthy batch costs no wake-ups (test: the abort bound now measures the thread actual timer lag instead of os.loadavg(), which reports an idle box during a full run)"),P({},"test(ddl): the DDL capture tests capture for real now - ddl writes through process._rawDebug, not console.log, so the stub recorded nothing and the deep-equal check forgave the empty side; the release-order test snapshots the map array instead of holding a live reference to one a later ddlRelease splices"),P({},"fix(runner): a function-valued suite warns instead of silently running 0 tests - a function where tests are expected (an unawaited export default gen(), a lazy factory value) reaches the suite runner as neither array nor object: it runs nothing and reports a silent 0-test suite. Neither runner expands functions; dynamic test generation belongs at the top level of the module (const tests = await gen(); export default tests), which runs at import in every runner and turns a generation failure into a named collection error. Both runners now warn, naming the suite and showing the call"),P({},"fix(dts): the .d.ts type check runs on a worker thread - the TypeScript program build is a synchronous multi-second block (lib chain plus every in-program @types package) that starved the event loop of the caller: stall watchdogs fired seconds late, and any test whose wall-clock deadline landed inside the block failed on timing alone. One unref worker per process now runs the checks, torn down after 5s of idleness (the message channel keeps the parent loop referenced even unref) so the compiler stays loaded across a phase; the public API was already async and is unchanged"),P({},"feat(svelte): binary asset imports bind to url strings - a value import of an svg/png/font file hit the Node ESM loader and died with ERR_UNKNOWN_FILE_EXTENSION; bundler semantics say the module form of an asset is a url string: default/named imports become a const bound to the file url (namespace imports get the { default: url } form), side-effect asset imports are dropped like CSS. .wasm and .json stay out deliberately: wasm needs instantiation, json a parsed object - failing loudly beats a silently wrong binding"),P({},"fix(canvas): element toDataURL/toBlob rasterize via node-canvas - the happy-dom canvas cannot rasterize: toBlob handed back an empty Blob, toDataURL was equally useless, and downstream tests resorted to poking _nodeCanvas test-side. Both element-level methods now delegate to the node-canvas backing the getContext patch, created lazily on first use (a canvas that never had a context still rasterizes); toBlob delivers the window Blob so instanceof holds in tests either way"),P({},"fix(stats): the suite report shows nested test results - object-style suites store nested results under dotted keys (/file.ts.suiteName), and printSuite filtered every key that was not the suite name itself, so failing nested tests printed a count but never the line; the nested keys of the suite now get through, foreign suites stay filtered"),P({},"fix(svelte): a stale barrel-cache entry is dropped before recompiling - when the cached wrapper read failed (deleted file), the recompile ran but the stale barrelCache entry stayed, and getSvelteExports serves barrelCache.exports when present: the export list of the fresh compile was ignored in favour of the deleted wrapper one (possibly empty)"),P({},"fix(svelte): the DDL watchdog stays silent - the [DDL-hb] heartbeat and [DDL-waiting] dump wrote to stderr on every 1s tick while MAGIC_TEST_DDL was set, polluting the very stderr captures the DDL tests assert on. Hold/release tracking stays for diagnostics; the interval now only keeps the process informed that DDL bookkeeping is live"),P({},"feat(native): the node test runner reaches parity with the unit runner - it used to run a different suite: nested suite objects became junk cases, single-test objects and FN filtering were ignored, runs: and timeout: did nothing, component tests ran outside the mounted $app context, and a leaked timer could fire into a later test. Nested suites now register as nested describe() blocks with their own hook wiring; single-test objects run only when the FN env names their key (never recursed into - that would invoke fn/before hooks at conversion time with no cleanup); unawaited promise exports are unwrapped; runs: executes every run (all must pass, the last failure is reported); component fns run inside the $app context of the mounted component; every test runs in a timer-scope sweep; the virtual .d.ts type-check suites join the collection (MAGIC_TEST_SKIP_DTS_TESTS=1 disables)"),P({},"fix(unit): the collected test count matches what the runner actually runs - the annotation counted array lengths and every object value: nested suite objects counted as one junk test, function suite values counted as their (unrunnable) self, and single-test objects counted even when the FN filter excluded them. The count now mirrors runSuite/runTestObject: nested suites recurse, function suites count 0, single-test objects count only when the FN env names their key - and never invokes a test fn"),P({},"deps: updates (svelte 5.61.1, oxc-parser 0.163.0, @magic/* bumps; the glob/minimatch overrides are gone)")]),A({},"0.3.66"),z({},[P({},"feat(system): container-aware resource detection (lib/system) - cgroup v2 (cpu.max, cpuset.cpus.effective, memory.max, memory.stat) and v1 (cpu.cfs_quota_us, memory.limit_in_bytes) plus the affinity mask, reduced to the binding constraint. Node reports HOST resources inside a container (os.availableParallelism() ignores the --cpus quota, os.loadavg() is not namespaced), which sized every auto-tuned knob for a machine that does not exist. New one-line env banner with -l / -s / MAGIC_TEST_ENV_INFO=1"),P({},'fix(collection): test files are no longer dropped silently. "unknown: Error: Task timeout for: [object Object]" named neither the file nor the phase and still exited 0; every timeout/stall now names the file, the elapsed time and whether the process burned CPU (queued/CPU-bound) or was blocked, and any collection failure exits 1 before a single test runs (MAGIC_TEST_ALLOW_PARTIAL=1 opts out)'),P({},"feat(collection): progress-based deadline extension - an item whose budget expires while OTHER files are still loading is slow (queued behind siblings on a CPU-limited container), not stuck, so its deadline is re-armed; a stall watchdog (MAGIC_TEST_STALL_TIMEOUT, default 90s) aborts only when nothing completes, and ends the await instead of waiting out an uncancelable import"),P({},"feat(collection): import concurrency derives from the effective CPU count (MAGIC_TEST_COLLECTION_CONCURRENCY) instead of a hardcoded 50 - 50 concurrent dynamic imports on a 1-CPU container is what blew the per-file budget; unchanged at 50 on >=13-core machines"),P({},'perf(workerPool): worker count is bounded by the cgroup CPU quota and the memory limit (MAGIC_TEST_WORKER_MEM_MB, default 512 MiB/worker); load-adaptive throttling now uses per-container PSI / CFS-throttling / anon-memory signals that stay meaningful on CI, and the blanket "disable adaptive on CI" only applies to the host load-average branch (MAGIC_TEST_ADAPTIVE=0 remains the full opt-out)'),P({},"perf(prewarm): prewarm threads and svelte barrel-compile concurrency scale with the effective CPU count (MAGIC_TEST_PREWARM_WORKERS / MAGIC_TEST_COMPILE_CONCURRENCY still win)"),P({},"feat(t): budgets (discovery / per-test / worker round-trip) are raised on small containers and under measured pressure, not only on a busy host; --max-old-space-size is derived from the cgroup memory limit (divided by the isolate count, never raising Node's default) so a small container gets a catchable heap error instead of an OOM-kill (exit 137); MAGIC_TEST_THREADPOOL_SIZE passes UV_THREADPOOL_SIZE through"),P({},"feat(cache): MAGIC_TEST_CACHE_DIR moves the compile cache out of node_modules (cwd-relative, must stay inside the project) so CI can cache compiled artifacts between jobs - npm ci deletes node_modules wholesale, which otherwise forces a cold, timeout-prone run")]),A({},"0.3.65"),z({},[P({},"feat(cli): --filter/--files/-f restricts a run to specific test files and/or dirs (repeatable; union of all matches) - e.g. t -p -f test/lib/caches or t -p -f test/lib/caches/cache.ts; the auto-generated .d.ts type-check suites are skipped while a filter is active, and invalid paths (missing, outside test/, non-test extension, .d.ts) fail fast with a clear error; note: when passing -f through npm run, prefix with -- (npm run test -- -f ...) or npm silently swallows the flag and runs the full suite"),P({},"feat: refactor(imports): use #lib path alias across src/ and test/sveltekit.ts — replaced all relative ../../lib/ imports with the #lib/ package alias for cleaner imports and better IDE resolution"),P({},"fix(dom/webgpu): comment out unused mapped/unmap/destroy in fake buffer — commented out unused mapped tracking and mapAsync/getMappedRange/unmap/destroy methods in the fake GPUBuffer to silence lint warnings"),P({},"refactor(dts/typeCheckDts): add braces to switch cases in renderProbeLine — wrapped each case in renderProbeLine with {} blocks for consistency and to allow per-case const declarations"),P({},"test(coverage): expand convert & v8read test cases — added test cases for convertScript with source maps, block coverage, branch mapping, mergeFileCoverage merging logic, and loadCoverage returning sourceMapCache and handling block coverage"),P({},"test(workerDeath): restructure child backstop/guard budget logic — replaced ad-hoc timeout scaling with an explicit budget model: WORKER_BACKSTOP_MS \xd7 load scale + DRAIN_CAP_MS + OVERHEAD_MS, plus an 8s guard"),P({},"test: add new test files — added test files for coverage filtering/sourcemaps, Svelte compile paths, worker pool saturation, isolation, persistent cache, lib/env branches, timing, WebGPU, and analysis")]),A({},"0.3.64"),z({},[P({},"feat: `initMaplibre({ workerBundle })` makes a real maplibre-gl `Map` constructible in the DOM test environment — installs a fake WebGL2 context (`initWebGL`) plus a `Worker` polyfill (`initWorkerShim`) over `node:worker_threads` that runs the project's maplibre-gl worker bundle in a real worker thread inside an emulated Web Worker scope; the per-project `testfix/` shim directories collapse to `initMaplibre({ workerBundle: require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs') })` in the test file; `initWebGL()` patches `canvas.getContext('webgl2' | 'webgl')`, `initWorkerShim(workerBundlePath)` installs the worker shim directly."),P({},"feat: more bare globals for maplibre-gl in `initGlobals` — `matchMedia` (its prefersReducedMotion getter probes the bare global; `map.easeTo()`/`flyTo()` call it from Svelte effects, so a missing global threw a ReferenceError mid-flush that aborted the state update and left `{#if map}` children unrendered), `ImageData` (tile pixel decoding), and an own `Document.prototype.body` accessor delegating to the inherited getter (maplibre probes it via getOwnPropertyDescriptor, which finds nothing on happy-dom's prototype chain)"),P({},"feat: relative imports from files living inside the compile cache (collector-transformed test files, compiled components) now resolve back against the original source tree — the cache layout mirrors the source layout (cwd-relative 1:1, `node_modules_processed` → `node_modules`), so a sibling that doesn't exist in the cache maps straight to its real location, with the usual `.ts`/`.js`/`.svelte` extension and `index` candidate probing; previously Node resolved such specifiers against the cache dir, found nothing, and the whole test file failed with ERR_MODULE_NOT_FOUND; Svelte targets compile as usual, and unmappable cache paths (`outside/`-anchored absolute paths) or missing targets fall through to normal resolution"),P({},"feat: additional browser DOM event globals — `ErrorEvent`, `WheelEvent`, `FocusEvent`, `ProgressEvent`, `AnimationEvent`, `TransitionEvent`, `PopStateEvent`, `HashChangeEvent`, `UIEvent` are now defined on `globalThis` in both the re-attach and full-init paths, alongside the existing `MouseEvent`/`KeyboardEvent`/`PointerEvent` et al."),P({},"feat: more browser globals for DOM-dependent libraries — bare `devicePixelRatio` (maplibre-gl reads it without a `window.` prefix; missing from `globalThis` it was a ReferenceError that aborted Svelte mounts), bare `getComputedStyle` aliased to `window.getComputedStyle` (Svelte out-transitions call the bare global when starting at unmount — previously a ReferenceError that killed the test), and `Animation.cancel()` guarded to match browser behavior: happy-dom throws AbortError when cancelling a finished animation (Svelte transitions call `cancel()` inside `onfinish` to drop the dummy delay animation — the uncaught throw escaped happy-dom's event dispatch and crashed the whole test process); the `animation.finished` promise rejection is also caught so it can't surface as an unhandledRejection that exits the process"),P({},"fix: `importFile` returns `undefined` instead of the namespace object for modules without a default export — side-effect helper files (DOM shims, shared fixtures, locks) previously failed the run with E_EMPTY_SUITE, the collector now skips them"),P({},"fix: svelte event helpers `input` / `change` / `checked` define `value` / `checked` as writable, matching real browser properties — strict-mode handlers (e.g. input transform hooks) that write `currentTarget.value` no longer throw TypeError"),P({},"deps: oxc-parser 0.160.0 → 0.161.0")]),A({},"0.3.63"),z({},[P({},"fix: improve shutdown signal handling for child processes — spawn child detached so it leads its own process group (POSIX), extract signalChildTree() for clean SIGTERM/SIGKILL dispatch, add .unref() to escalation timer so it doesn't keep the process alive after a clean stop"),P({},"fix: prevent event loop starvation during d.ts type checking by running checks sequentially with setImmediate yields instead of Promise.all, bounding signal latency to a single file's check time")]),A({},"0.3.62"),z({},[P({},"fix: cold-cache race in the compile write queue dropped whole test files — a batch `flush()` triggered by a different file's `write()` consumed the pending entry of an in-flight compile, and the following `flushPath()` no-oped while the batch's `mkdir` + write was still in flight; the caller then wrote the `.map` sidecar (no mkdir of its own) and handed the import URL out before the compiled `.js` landed, so `writeAtomic`'s `open()` ENOENTed on the freshly-raced directory, the import of that component failed, and every test file importing it (e.g. a barrel spec) was silently dropped (198 → 185 tests until the cache warmed); `flushPath` now awaits the in-flight batch flush when its entry was consumed, and `writeMapSidecar` mkdirs the parent like `writeCompiledFile` does"),P({},"test: deterministic regression for the `flushPath` contract (batch-consumed entry, pending entry, already-flushed entry) — the batch-consumed case fails 20/20 against the unfixed queue"),P({},"api: `WriteQueue` is exported alongside the `writeQueue` singleton (needed to construct controlled-size queues in tests)")]),A({},"0.3.61"),z({},[P({},"fix: race condition when compiling svelte files")]),A({},"0.3.60"),z({},[P({},"remove @magic-modules/pre from maybeInjectMagic lib handling")]),A({},"0.3.59"),z({},[P({},"fix: circular node_modules svelte barrels (e.g. @systemkollektiv/components) could deadlock the whole run when a re-entry crossed an async boundary (ESM resolve hook) that drops the compile-stack context — the re-entry awaited the in-flight compile's own pending promise forever; the cycle break now also fires from the import chain threaded through resolveAndCompileImport, and any remaining pending wait is bounded (60 s) with a loud warning + cycle-break fallback instead of an infinite hang"),P({},"fix: the async compile stack is now a true stack (entries are removed on completion) instead of an ever-growing visited set that mis-fired for unrelated siblings"),P({},"feat: Vite-style query imports are now explicitly supported in the loader — `?worker&url` / `?url` export the target's file URL as the default export (the worker script is never evaluated, so no `self` dependency and no silent `undefined`), `?worker` exports a factory that fails fast with an actionable error on instantiation, `?raw` / `?inline` export the file contents as a string; unknown query suffixes keep the previous pass-through behavior and query-less specifiers are untouched"),P({},"fix: import-path compiles (components compiled only as dependencies of a mount, and barrel-compiled exports) now persist the canonical content — trailing `sourceMappingURL` comment plus the `.map` sidecar — so V8 coverage remaps them to source instead of reporting 0%; a polluted cache no longer needs a manual wipe to recover"),P({},"fix: island integrity now also validates absolute `file:` import targets inside the compile cache (node_modules_processed mirrors), wiping or moving a dependency mirror while compiled components survived used to leave a permanently broken island (ERR_MODULE_NOT_FOUND on every mount, never re-healed); such islands now recompile and re-heal"),P({},"fix: $app/* detection for the mount page context now runs on the compiled output (raw .svelte source has its imports under `ast.instance`, so source-level AST extraction never matched and `usesApp` was always false) and also matches the shim paths that processImports rewrites `$app/*` to; the `url`/`routeId`/`params`/`data` mount props now actually reach `page` instead of being silently ignored for every component"),P({},"fix: the component test `fn` now runs inside the mounted component's $app context (`mount` returns the `ctx`, `executeTest` wraps the `fn` in `runWithContext`); interactions in the test (clicks, form submits) that re-read $app/state now see the test's url/data instead of falling back to the default context mid-render"),P({},"test: `MapListLocation`-class regression coverage lives in downstream projects (maplibre `?worker&url` graph + @systemkollektiv barrel); regression test for page context props surviving interaction (PageDataTest); self-test suite green (2941 tests)")]),A({},"0.3.58"),z({},[P({},"fix: the ESM loader now serves `.svelte.js` files from the compile cache verbatim instead of re-transpiling them — the re-transpiled in-memory source was longer than the on-disk file, so V8 coverage offsets remapped against the on-disk source map produced phantom uncovered statements/branches/functions (some past EOF), capping branch coverage of Svelte projects at ~94% no matter how many tests were added"),P({},"test: regression for verbatim serving of cache `.svelte.js` files (plus transpilation of `.svelte.js` files outside the cache, which is unchanged)"),P({},"perf: the auto worker pool is capped at 4 workers by default and adapts to system load (halves between 1\xd7 and 2\xd7 the core count, drops to 1 above that; `MAGIC_TEST_ADAPTIVE=0` or CI disables it) — a test run no longer saturates a 16-core machine"),P({},"feat: `--nice` / `MAGIC_TEST_NICE` (default 10): on macOS/Linux the run is wrapped in `nice` when the machine is busy at spawn (1-min load average above half the cores) so the user's own work stays responsive; on an idle machine the suite runs at full speed; `--nice 0` / `MAGIC_TEST_NICE=0` disables throttling"),P({},"fix: on a busy machine at spawn the wall-clock budgets are bumped — per-file discovery/import 30 s → 120 s, per-test 30 s → 300 s, worker round-trip backstop 120 s → 600 s — a starved run is slow, not hung; explicit `MAGIC_TEST_DISCOVERY_TIMEOUT` / `MAGIC_TEST_TIMEOUT` / `--timeout` / `MAGIC_TEST_WORKER_TIMEOUT_MS` still win"),P({},"fix: the getTestTimeout tests no longer leak their MAGIC_TEST_TIMEOUT mutation into the ambient process env — a leaked delete downgraded every later test in the process to the stock 30 s default"),P({},"test: worker-pool, E2E-child and DDL-watchdog deadlines now scale with the load, so the suite stays green on a busy machine (tight contracts unchanged on an idle one)"),P({},"perf: components are no longer recompiled on every mount — compileSvelteWithWrite checks the persistent compile cache first (mtime+size fast path, hash authoritative), so an unchanged .svelte file costs a stat instead of a full compile + file write + manifest rewrite; set MAGIC_TEST_COMPILE_CACHE=0 to restore the old always-recompile behavior"),P({},"fix: the compile-cache manifest is updated under a cross-process file lock with a fresh disk read inside the lock — concurrent workers could previously clobber each other's entries, silently losing cache entries (phantom misses and duplicate compiles)"),P({},"fix: a cached compile is only served when the source hash still matches (hash cache entries are stat-validated, so a rewritten file within one mtime tick is detected) and when its compiled relative imports still exist — deleted sibling components no longer leave stale imports behind"),P({},"fix: the compile cache is invalidated when the installed svelte version changes; sources outside the project root (pnpm store, monorepo siblings, /tmp fixtures) are cached under outside/ in the cache directory instead of being scattered into the project tree"),P({},"perf: TypeScript transpilation (.ts / .svelte.ts / .mjs) is cached persistently by content hash — a warm run transpiles nothing that a previous run already transpiled"),P({},"perf: vite/tsconfig alias resolution is cached per project root (revalidated with 2-3 stat calls per resolve) — removes multi-second tail latency from suite startup on projects with many aliased imports"),P({},"perf: happy-dom is loaded lazily and the svelte rune-detection parse is skipped for components without $state( / $derived( call sites"),P({},"fix: sharding configuration is no longer exported to the process environment — child processes spawned by tests could inherit a sharded view of the suite"),P({},"test: self-tests for the persistent manifest (hit/miss, invalidation, stale sweep, outside/ anchoring), cache-aware compile (no rewrite on hit, css parity, stale-island healing, kill switch), transpile cache, and the alias cache lifecycle"),P({},"test: sveltekit navigation tests capture the URL into component state after pushState (instead of reading the page proxy at render time, which the global flush queue could evaluate under a foreign context) and run sequentially with a context reset between tests")]),A({},"0.3.57"),z({},[P({},"@magic/deep mutated the values passed to is.deep.equal, leading to irregular test results in narrow edge cases"),P({},"update dependencies")]),A({},"0.3.56"),z({},[P({},'fix: rare DDL watchdog flake ("waiting: false") — `globalThis.__DDL` (the 5s-watchdog singleton held by test/lib/svelte/compile/ddl.ts) is now in the isolation skipProps list, so a sibling isolated test\'s snapshot/restore cycle can no longer delete it mid-test'),P({},"fix: snapshot/restore no longer deep-clones `WebAssembly`, `Intl`, `Atomics`, `customElements`, or the shared happy-dom window — deep cloning turned them into broken shells (`WebAssembly.Module is not a constructor`, dead `WeakRef`s inside a cloned window) that restore installed over the real globals"),P({},"fix: localStorage/sessionStorage are captured as entries and re-populated into the LIVE storage on restore instead of being replaced by a clone whose private state is empty"),P({},"fix: worker postMessage payloads are sanitized recursively (functions nested in a test's result/expect become their source string) — a single unclonable value previously threw DataCloneError and killed the worker mid-batch, losing every remaining test of the file"),P({},"fix: the globals detector no longer false-positives on global names inside string/template literals, comments, or as identifier substrings (`globalStartTime`, `windowWidth`, `subprocess.`) — fewer suites routed to unnecessary workers"),P({},"test: deterministic regression for the __DDL restore race, storage restore, skipProps additions, and payload sanitization"),P({},"feat: `--exclude` / `-e` now also applies to the auto-generated .d.ts type tests — excluded dirs and files are not collected or checked"),P({},"feat: .d.ts tests now use types declarations from tsconfig.json of the tested repository")]),A({},"0.3.55"),z({},[P({},"importing virtual: modules does not crash the test suite, instead an empty module is returned, better than nothing...")]),A({},"0.3.54"),z({},[P({},"update dependencies")]),A({},"0.3.53"),z({},[P({},"feat: local c8 replacement — v8 coverage reader with source-map remapping and istanbul text report"),P({},"feat: coverage stats + summary output, results-file handoff between processes"),P({},"feat: drop c8 dependency, test:native now uses `t --native`"),P({},"feat: local coverage via NODE_V8_COVERAGE, add `--native` flag, summary printed after coverage"),P({},"feat: cover stats summary, coverage table, results file output"),P({},"chore: replace functions with const declarations"),P({},".gitignore: ignore /coverage and /.plans only in top dir"),P({},"update dist")]),A({},"0.3.52"),z({},[P({},"feat: default worker reuse on — a file's isolated tests now run sequentially in one shared worker by default (faster, ~22 s → ~15 s wall time on a 159-test SvelteKit suite). Set `MAGIC_TEST_WORKER_REUSE=0` to force one fresh worker per test (full per-test isolation)."),P({},"fix: remove run-tests.sh"),P({},"test: silence console.log for info message test"),P({},"fix: replace canvas with @napi-rs/canvas"),P({},"update dependencies, formatting and linting uses ox toolchain now."),P({},"fix: stop watchdog from pinning test process (f33b2aac)"),P({},"bin/lib/registerLoader: avoid deprecated version of mod.register, better error handling (a88b264b)"),P({},"src/bin: fix CLI execution checks, use `fs.realpathSync` instead of `urlToFilePath` (cb06d19b)"),P({},"feat: type-check .d.ts files in every test run (204d331a)"),P({},"add overrides for glob and minimatch (1a556be4)"),P({},"pkg, oxlint.config.ts: use @magic/lint, update dependencies (d04b2671)"),P({},"src/run.ts: export `getShardForTest` for testing (918dc0aa)"),P({},"remove magic-string dependency, comes from svelte (7823d6ca)")]),A({},"0.3.51"),z({},[P({},"feat: changed usage of `--production` / `-p` flag — reads prod mode from CLI arg instead of `NODE_ENV`, sets `MAGIC_TEST_ENV`; SvelteKit dev/prod sentinels read `MAGIC_TEST_ENV` instead of `NODE_ENV`"),P({},"feat: synthesize `$app/env/private` and `$app/env/public` from `src/env.ts` — parses top-level `defineEnvVars` keys from `src/env.ts` (cached per project root), emits temp module files exporting `process.env.<var>` at module-evaluation time"),P({},"feat: support remote module URLs and raw string Vite defines — materialize remote `http/https` modules as local cached files; rewrite relative specifiers in remote sources to absolute URLs; keep `http/https` alias targets verbatim; parse Vite define values as JSON when possible, keep raw strings otherwise"),P({},"deps: update dependencies"),P({},"chore: switch from ESLint to Oxlint"),P({},"fix: replace `@typescript-eslint/parser` with `oxc-parser` for static source analysis (import/export extraction, module-state mutation checks, Svelte rune & compiled-output detection). `oxc-parser` is the same parser oxlint is built on, ~3\xd7 faster than the previous one."),P({},"chore: update tsconfig for VS Code linting of @types/node types"),P({},"chore: remove Travis CI and AppVeyor configs"),P({},"docs: add `MAGIC-TEST-SKILL.md` and reference it in README.md")]),A({},"0.3.50"),z({},[P({},"feat: add -s, --slow, --timing flag to get slow test information"),P({},"feat: `has.not` — negated versions of every `has.*` check: `has.not.property`,"),P({},"feat: `has.at(index, checks[])` — an array of checks now passes only when")]),A({},"0.3.49"),z({},[P({},"fix: prevent maximum call stack size exceeded in collectComponentPaths")]),A({},"0.3.48"),z({},[P({},"perf: component import graphs — per-process memoization of resolved import"),P({},"perf: barrel wrappers are now persistent. `compileBarrel` writes the"),P({},"perf: `compileSvelteWithWrite` (the warmup path) records its output in the"),P({},"perf/robustness: compile-cache writes are atomic (temp + rename), the"),P({},"feat: prewarm component graphs before test workers start — a small pool of"),P({},"feat: `MAGIC_TEST_WORKER_REUSE=1` — run a file's isolated tests"),P({},"fix: svelte-only barrel generation — the per-export compile raced a 30 s")]),A({},"0.3.47"),z({},[P({},"fix: coverage attribution for .ts/.svelte modules — removed the per-module"),P({},"fix: component tests can now mount components with side-effect asset"),P({},"fix: compiled output for sources outside the project (e.g. file:-symlinked"),P({},"test: regression tests for processImports side-effect handling")]),A({},"0.3.45"),z({},[P({},"better handling of _unknown_ string in svelte components"),P({},"update dependencies")]),A({},"0.3.44"),z({},[P({},"add sveltekit server store support, allowing sveltekit apps to test server side code paths")]),A({},"0.3.43"),z({},[P({},"feat: support context factory function in mount() with target/props"),P({},"fix(tsLoader): resolve bare package specifiers from CACHE_DIR against real node_modules"),P({},"feat: add MAGIC_TEST_VERBOSE_ERRORS for detailed import/runtime diagnostics"),P({},"fix: initialize DOM globals before importing test files (main process and workers)"),P({},"fix: stop mutating shared ESM failure errors in import error messages")]),A({},"0.3.42"),z({},[P({},"src/run/lib/prepareTest: add componentContext to returned args"),P({},"remove unused componentContext args"),P({},"test: fix expected values for Derived and Input"),P({},"perf: pre-compile svelte components before test run"),P({},"perf: cache resolveSvelteOnlyExports results on disk (keyed by content hash) to skip per-file AST parse during test collection on warm runs"),P({},"perf: increase component pre-compile concurrency from 2 to 6"),P({},"feat: support context option for component tests"),P({},"fix: resolve bare svelte imports to client runtime in ts loader"),P({},"tsconfig: remove allowSyntheticDefaultImports and allowImportingTsExtensions, add types/node"),P({},"remove TestComponent.svelte from testFixtures/barrelFixtures, is in testFixtures/components"),P({},"format")]),A({},"0.3.41"),z({},[P({},"svelte component coverage fully fixed, 0.3.40 was using the wrong paths"),P({},"move test/.fixtures to src/lib/svelte/testFixtures to make them exposed to c8 coverage")]),A({},"0.3.40"),z({},[P({},"fix svelte component coverage by pointing sourcemaps back to .svelte components")]),A({},"0.3.39"),z({},[P({},"change c8 to use --all flag"),P({},"change c8 to not include dist by default")]),A({},"0.3.38"),z({},[P({},"fix imports of svelte components, they only have a default export. resolveSvelteExports now handles this correctly."),P({},"update dependencies")]),A({},"0.3.37"),z({},[P({},"svelte mount now correctly resolves # imports map from package.json")]),A({},"0.3.36"),z({},[P({},"fix: add null guards for TypeScript strict mode in getSvelteExports tests")]),A({},"0.3.35"),z({},[P({},"works with sveltekit ^3.0.0"),P({},"feat: add package.json imports support and module resolution (feat)"),P({},"feat: add svelte shims: $app/env added, also resolves as $app/environment"),P({},"move test fixtures to test/.fixtures"),P({},"chore: update dependencies")]),A({},"0.3.34"),L({},"has subfunctions now allow either predicate functions OR literal values to be checked"),A({},"0.3.33"),z({},[P({},"update dependencies")]),A({},"0.3.32"),z({},[P({},"make svelte optional again")]),A({},"0.3.31"),z({},[P({},"feat: add deadlock detection system (ddl)"),P({},"feat: integrate ddl into cache, compile, and import pipeline"),P({},"feat: integrate ddl into resolve and package export pipeline"),P({},"feat: add loader init, warmup, and $app resolution"),P({},"feat: add addEventListener/removeEventListener to globals"),P({},"fix(svelte): remove console.error from pathUtils"),P({},"fix: add null guard and directory fallback in pathUtils"),P({},"fix: update registerLoader usage"),P({},"fix: remove REGISTERED message from tsLoader"),P({},"fix: fix tsc and eslint errors")]),A({},"0.3.30"),z({},[P({},"fix(svelte): resolve $app imports to shims instead of @sveltejs/kit runtime (fixes ERR_MODULE_NOT_FOUND in tests)"),P({},"fix(svelte): skip non-default exports from .svelte files in barrel compilation (TypeScript types erased at runtime)"),P({},"fix(vite): inject $app alias into vite aliases for resolveAlias fallback"),P({},"style(svelte): use @magic/fs instead of node:fs for consistency"),P({},"fix(c8): correctly order argv for c8 runs.")]),A({},"0.3.29"),z({},[P({},"feat(svelte): extract pathUtils with shared path resolution helpers (resolveFilePath, EXTENSION_CANDIDATES, FALLBACK_CANDIDATES, isSkipPattern)"),P({},"feat(svelte): extract fileWriter module for compiled file output with source map support"),P({},"feat(svelte): add resolveNodeModulesRelativeImportsPreprocessor for fixing '..' imports in node_modules"),P({},"feat(cache): add dedup function for concurrent promise deduplication"),P({},"refactor(svelte): extract loadViteConfig to shared module, consolidate getViteDefine and loadViteDefine"),P({},"refactor(svelte): remove resolveViteAlias, consolidate into resolveAlias"),P({},"refactor(svelte): use visitor pattern in resolveSvelteOnlyExports (traverseExports + ExportVisitor)"),P({},"refactor(svelte): use pathUtils in resolvePackageExport, fix .mjs resolution"),P({},"refactor(svelte): update tsLoader to use resolveAlias with includeShims and extractImportsSync"),P({},"refactor(svelte): use shared helpers across compile modules (getTempFilePath, fileWriter, processImports)"),P({},"fix(svelte): add includeShims option to resolveAlias for bare imports"),P({},"fix(vite): vite defines now correctly set in globalThis, by calling JSON.parse during assign.")]),A({},"0.3.28"),z({},[P({},"fix: $lib/types.js -> the .js gets removed before appending the correct extension"),P({},"regression fix: version spec check now correctly errors with expected type again."),P({},"update dependencies")]),A({},"0.3.27"),z({},[P({},"fix: exclude .d.ts files from test discovery (passed .ts filter, caused import failures)"),P({},"fix: always exclude .d.ts from c8 coverage (user --exclude can no longer remove it)"),P({},"refactor: restructure c8 exclude logic in t.ts"),P({},"chore: move changelog from README.md to CHANGELOG.md (650 lines extracted)")]),A({},"0.3.26"),z({},[P({},"add customElements to happy-dom globals")]),A({},"0.3.25"),z({},[P({},"fix: use @magic/types for more type comparisons"),P({},"feat: make expect accept an array of typechecks"),P({},"test: make more files testable by extracting pure functions"),P({},"update dependencies")]),A({},"0.3.24"),z({},[P({},"feat: show total time including test discovery overhead"),P({},"feat: add progress tracking for test discovery"),P({},"feat: add DISCOVERY_TIMEOUT env var to control test discovery timeout (default: 30s)"),P({},"perf: cache getViteDefine results")]),A({},"0.3.23"),z({},[P({},"0.3.22 caused tests to fail because viteconfig was not loaded correctly and lead to recursive imports")]),A({},"0.3.22"),z({},[P({},"feat: make restoreProperties method public on Isolation class"),P({},"fix: move BigInt check before other type checks in makeSafeClone"),P({},"refactor: use pathToFileURL for ESM config imports"),P({},"refactor: use wrapTest helper consistently in suite"),P({},"refactor: simplify suiteHasBeforeAllOrAfterAll condition"),P({},"refactor: extract hasFixedPort helper in isolationChecks"),P({},"refactor: extract restoreProperties helper"),P({},"refactor: deduplicate evaluateWorkerResult by re-exporting evaluateTestResult"),P({},"refactor: use CACHE_DIR constant for test temp files"),P({},"refactor: use dynamic imports instead of manual config parsing"),P({},"refactor(http): extract makeRequest helper to deduplicate get/post"),P({},"refactor(mount): handle Svelte 5 snippets properly"),P({},"test: fix test type errors for HTMLElement click function"),P({},"test: update fixtures for improved test harness"),P({},"update dependencies")]),A({},"0.3.21"),z({},[P({},"various build performance improvements, especially for svelte components"),P({},"add timing traces with MAGIC_TEST_TRACE env var and --trace CLI flag"),P({},"add promise-based caching via CacheManager"),P({},"consolidate worker pool into single source"),P({},"centralize caching in CacheManager at tsLoader level"),P({},"increase default test timeout to 30s"),P({},"fixed tsLoader .ts file handling"),P({},"add more tests for @magic/test itself"),P({},"implement persistent disk cache in node_modules/.magic-test-cache"),P({},"parallelize import resolution, barrel exports, and fs.exists checks"),P({},"cache fs.exists results, processImports results, and resolveViteAlias results"),P({},"skip writing unchanged files during compilation"),P({},"consolidate caches into single pendingPromises map"),P({},"add more tests for @magic/test itself"),P({},"update dependencies")]),A({},"0.3.20"),z({},[P({},"prevent double-compilation of svelte components"),P({},"update dependencies")]),A({},"0.3.19"),z({},[P({},"svelte edge cases"),P({},"custom test defines for globals")]),A({},"0.3.18"),z({},[P({},"better resolution for imported dependencies in tests"),P({},"especially <script> tags in svelte components that export functions/variables"),P({},"update dependencies")]),A({},"0.3.17"),z({},[P({},"better test discovery, had edge cases where tests were not found")]),A({},"0.3.16"),z({},[P({},"better kill handling for workers and child_process"),P({},"README fixes"),P({},"remove @systemkollektiv devDependencies, those packages are private for now"),P({},"update dependencies")]),A({},"0.3.15"),z({},[P({},"fix import of .svelte.js/.ts files if js/ts extension is omitted")]),A({},"0.3.14"),z({},[P({},"fireEvent function now correctly handles various addEventListener event types")]),A({},"0.3.13"),z({},[P({},"update dependencies")]),A({},"0.3.12"),z({},[P({},"make svelte optional for consumers"),P({},"update dependencies")]),A({},"0.3.11"),z({},[P({},"performance improvements, better checks if tests need to be isolated"),P({},"fix timing issues in isolation code"),P({},"replace regex code checks with ast checks"),P({},"add `has` functionality for object checks"),P({},"update dependencies")]),A({},"0.3.10"),z({},[P({},"fix more edge cases in svelte compilation steps"),P({},"add .css import support"),P({},"update dependencies")]),A({},"0.3.9"),z({},[P({},"fix imports of test/index.(mjs|ts|js) files")]),A({},"0.3.8"),z({},[P({},"add --workers flag to control max parallel workers (default: auto-detect CPU count)"),P({},"canvas polyfill works properly in happy-dom environment"),P({},"svelte: resolve svelte-only package exports"),P({},"svelte: fix import chain handling for components"),P({},"version: check if Lib is missing exports"),P({},"worker isolation: beforeAll and afterAll run in workers directly"),P({},"before fields in tests get awaited if they return a raw promise")]),A({},"0.3.7"),z({},[P({},"advanced worker isolation, executing minimum number of needed workers for tests. lots of internal changes to achieve this.")]),A({},"0.3.6"),L({},"broken - tried implementing better isolation"),A({},"0.3.5"),z({},[P({},"better tsLoader resolve mechanism")]),A({},"0.3.4"),z({},[P({},"also run registerLoader in workers")]),A({},"0.3.3"),z({},[P({},"replace all import .ts with .js"),P({},"some test output fixes")]),A({},"0.3.2"),L({},"broken: some .ts references for worker.ts and unit.ts"),z({},[P({},"publish dist dir with .js files for consumers.")]),A({},"0.3.1"),L({},"broken, dist dir missing"),A({},"0.3.0"),L({},"broken. node can not strip types in node_modules..."),z({},[P({},"added html support (using happy-dom, experimental!)"),P({},"added svelte support (experimental!)"),P({},"various improvements to test logic and structure of internal lib"),P({},"more tests.")]),A({},"0.2.30"),z({},[P({},"allow tests to be written using typescript, .ts files can be test files now."),P({},"add some internal tests"),P({},"update dependencies")]),A({},"0.2.29"),z({},[P({},"tryCatch: pass on empty args"),P({},"update dependencies")]),A({},"0.2.28"),z({},[P({},"use node:module register function for loader, allowing use of the --import flag instead of soon deprecated --loader.")]),A({},"0.2.27"),z({},[P({},"allow resolving .js files as .ts files, this mimics typescript .js file resolver"),P({},"update @types/node")]),A({},"0.2.26"),z({},[P({},"update dependencies")]),A({},"0.2.25"),z({},[P({},"update dependencies")]),A({},"0.2.24"),z({},[P({},"fix @magic/core tests on windows.")]),A({},"0.2.23"),z({},[P({},"readd npm run prepublishOnly task"),P({},"update dependencies")]),A({},"0.2.22"),z({},[P({},"add comprehensive typescript types"),P({},"rework some functionality to be typesafe and typeguarded"),P({},"update dependencies")]),A({},"0.2.21"),z({},[P({},"update dependencies")]),A({},"0.2.20"),z({},[P({},"update dependencies")]),A({},"0.2.19"),z({},[P({},"update dependencies"),P({},"add unused http.post. probably should replace http with fetch...")]),A({},"0.2.18"),z({},[P({},"add missing fs.statfs, fs.statfsSync and fs.promises.constants to test/spec"),P({},"update dependencies")]),A({},"0.2.17"),z({},[P({},"remove calls and coveralls-next, c8 takes care of coverage."),P({},"update dependencies")]),A({},"0.2.16"),z({},[P({},"update dependencies")]),A({},"0.2.15"),z({},[P({},"update dependencies"),P({},"percentage outputs print nicer numbers"),P({},"added http export that allows http requests in tests. only supports get requests for now.")]),A({},"0.2.14"),z({},[P({},"update dependencies")]),A({},"0.2.13"),z({},[P({},"update dependencies")]),A({},"0.2.12"),z({},[P({},"update dependencies")]),A({},"0.2.11"),z({},[P({},"update dependencies")]),A({},"0.2.10"),z({},[P({},"@magic/test can now test @magic/core again")]),A({},"0.2.9"),z({},[P({},"update dependencies")]),A({},"0.2.8"),z({},[P({},"update dependencies")]),A({},"0.2.7"),z({},[P({},"update dependencies"),P({},"replace coveralls with coveralls-next")]),A({},"0.2.6"),z({},[P({},"update dependencies")]),A({},"0.2.5"),z({},[P({},"update dependencies"),P({},"@magic/core is a dev dependency now.")]),A({},"0.2.4"),z({},[P({},"lib/version: spec can have objects defined with ['obj', false], which will test the parent to be an object, but does not test the key/value pairs in the object."),P({},"maybeInjectMagic: made magic injection more robust and much faster if magic is not being used."),P({},"t -p now does not show the coverage information")]),A({},"0.2.3"),z({},[P({},"update dependencies")]),A({},"0.2.2"),z({},[P({},"spec values can be functions, allowing arbitrary equality testing to be executed by @magic/test.version")]),A({},"0.2.1"),z({},[P({},"internal restructuring"),P({},"tests now output their run duration"),P({},"add @magic/error dependency and export it from index"),P({},"index.js files have the same functionality as index.js files"),P({},"update dependencies")]),A({},"0.2.0"),z({},[P({},"update dependencies"),P({},"version now tests spec and lib in a single run.")]),A({},"0.1.77"),z({},[P({},"update dependencies")]),A({},"0.1.76"),z({},[P({},"update dependencies")]),A({},"0.1.75"),z({},[P({},"update dependencies")]),A({},"0.1.74"),z({},[P({},"update dependencies")]),A({},"0.1.73"),z({},[P({},"update dependencies")]),A({},"0.1.72"),z({},[P({},"update @magic/types and intermediate deps to avoid circular dependency")]),A({},"0.1.71"),z({},[P({},"update dependencies")]),A({},"0.1.70"),z({},[P({},"update dependencies")]),A({},"0.1.69"),z({},[P({},"import of magic config should work on windows")]),A({},"0.1.68"),z({},[P({},"update @magic/core to fix tests if magic.js does not exist")]),A({},"0.1.67"),z({},[P({},"silence errors if magic.js does not exist")]),A({},"0.1.66"),z({},[P({},"better handling if magic is not in use")]),A({},"0.1.65"),z({},[P({},"update dependencies"),P({},"testing of @magic-modules is now built in."),P({},'if @magic/core is installed, the tests will "just work" and return html for @magic-modules')]),A({},"0.1.64"),z({},[P({},"update dependencies (@magic/fs)")]),A({},"0.1.63"),z({},[P({},"update dependencies (c8)")]),A({},"0.1.62"),z({},[P({},"add html flag to tests, now @magic-modules can be tested \\o/"),P({},"update dependencies")]),A({},"0.1.61"),z({},[P({},"update dependencies")]),A({},"0.1.60"),z({},[P({},"bump required node version to 14.15.4"),P({},"update dependencies")]),A({},"0.1.59"),z({},[P({},"update dependencies")]),A({},"0.1.58"),z({},[P({},"update dependencies")]),A({},"0.1.57"),z({},[P({},"update dependencies")]),A({},"0.1.56"),z({},[P({},"update dependencies")]),A({},"0.1.55"),z({},[P({},"update dependencies")]),A({},"0.1.54"),z({},[P({},"update dependencies")]),A({},"0.1.53"),z({},[P({},"update dependencies")]),A({},"0.1.52"),z({},[P({},"update dependencies"),P({},"remove hyperapp from exports.")]),A({},"0.1.51"),z({},[P({},"update dependencies")]),A({},"0.1.50"),z({},[P({},"remove @magic/css export"),P({},"update c8")]),A({},"0.1.49"),z({},[P({},"update @magic/css")]),A({},"0.1.48"),z({},[P({},"bump required node version to 14.2.0"),P({},"update dependencies")]),A({},"0.1.47"),z({},[P({},"update c8, yargs-parser")]),A({},"0.1.46"),z({},[P({},"update @magic/css")]),A({},"0.1.45"),z({},[P({},"security fix: update dependencies, yargs-parser.")]),A({},"0.1.44"),z({},[P({},"update dependencies")]),A({},"0.1.43"),z({},[P({},"update dependencies")]),A({},"0.1.42"),z({},[P({},"update dependencies")]),A({},"0.1.41"),z({},[P({},"update dependencies")]),A({},"0.1.40"),z({},[P({},"update dependencies")]),A({},"0.1.39"),z({},[P({},"update coveralls, fix minimist issue above.")]),A({},"0.1.38"),z({},[P({},"update dependencies, minimist sec issue.")]),A({},"0.1.37"),z({},[P({},"fix: arguments for both node and c8 tests work. broken in 0.1.36")]),A({},"0.1.36"),z({},[P({},"c8: --exclude, --include and --all get applied correctly.")]),A({},"0.1.35"),z({},[P({},"fix: c8 errored if coverage dir did not exist"),P({},"update dependencies")]),A({},"0.1.34"),z({},[P({},'fix: c8 needs "report" command now')]),A({},"0.1.33"),z({},[P({},"update exported dependencies")]),A({},"0.1.32"),z({},[P({},"tests now work on windows \\o/"),P({},"uncaught errors will cause tests to fail with process.exit(1)")]),A({},"0.1.31"),z({},[P({},"update dependencies")]),A({},"0.1.30"),z({},[P({},"export @magic/fs")]),A({},"0.1.29"),z({},[P({},"help text can show up when --help is used")]),A({},"0.1.28"),z({},[P({},"package: engineStrict: true"),P({},"update cli: missing @magic/cases dependency")]),A({},"0.1.27"),z({},[P({},"remove prettier from deps")]),A({},"0.1.26"),z({},[P({},"remove commonjs support. node 13+ required. awesome.")]),A({},"0.1.25"),z({},[P({},"currying now throws errors instead of returning them."),P({},"update @magic/css"),P({},"update @magic/types which now uses @magic/deep for is.deep.eq and is.deep.diff")]),A({},"0.1.24"),z({},[P({},"update @magic/css"),P({},"update c8")]),A({},"0.1.23"),z({},[P({},"update @magic dependencies to use npm packages instead of github")]),A({},"0.1.22"),z({},[P({},"update dependencies")]),A({},"0.1.21"),z({},[P({},"update @magic/cli to allow default args")]),A({},"0.1.20"),z({},[P({},"update broken dependencies")]),A({},"0.1.19"),z({},[P({},"update dependencies")]),A({},"0.1.18"),z({},[P({},"update dependencies"),P({},"require node 12.13.0")]),A({},"0.1.17"),z({},[P({},"add node 13 json support for coverage reports.")]),A({},"0.1.16"),z({},[P({},"update @magic/cli for node 13 support.")]),A({},"0.1.15"),z({},[P({},"update dependencies")]),A({},"0.1.14"),z({},[P({},"windows support now supports index.js files that provide test structure")]),A({},"0.1.13"),z({},[P({},"windows support is back")]),A({},"0.1.12"),z({},[P({},"update dependencies")]),A({},"0.1.11"),z({},[P({},"update prettier, coveralls"),P({},"add and export @magic/css to test css validity")]),A({},"0.1.10"),z({},[P({},"node 12.4.0 does not use --experimental-json-modules flag. removed it in 12.4+.")]),A({},"0.1.9"),z({},[P({},"test/beforeAll.js gets loaded separately if it exists and executed before all tests"),P({},"test/afterAll.js gets loaded separately if it exists and executed after all tests"),P({},"if the function exported from test/beforeAll.js returns another function, this returned function will also be executed after all tests"),P({},"export hyperapp beta 18")]),A({},"0.1.8"),z({},[P({},"update @magic/cli")]),A({},"0.1.7"),z({},[P({},"readded calls npm run script"),P({},"updated c8")]),A({},"0.1.6"),z({},[P({},"update this readme and html docs."),P({},"tests should always process.exit(1) if they errored.")]),A({},"0.1.5"),z({},[P({},"use ecmascript version of @magic/deep")]),A({},"0.1.4"),z({},[P({},"npm run scripts of @magic/test itself can be run on windows.")]),A({},"0.1.3"),z({},[P({},"cli now works everywhere")]),A({},"0.1.2"),z({},[P({},"cli now works on windows again (actually, this version is broken on all platforms.)")]),A({},"0.1.1"),z({},[P({},"rework of bin scripts and update dependencies to esmodules")]),A({},"0.1.0"),z({},[P({},"use esmodules instead of commonjs.")])],"/test/cli/":()=>[R({id:"cli"},"CLI & Usage"),A({id:"cli-packagejson"},"package.json (recommended)"),L({},"Add the magic/test bin scripts to package.json:"),Y(`
{
  "scripts": {
    "test": "t -p",
    "coverage": "t"
  },
  "devDependencies": {
    "@magic/test": "github:magic/test"
  }
}
`),L({},"Then use the npm run scripts:"),Y(`
npm test
npm run coverage
`),A({id:"cli-global"},"Globally (not recommended)"),L({},["You can install this library globally,"," but adding the dependency and scripts to package.json is better."]),L({},["everyone sees the dependency,"," and your shell stays free of clutter."]),Y(`
npm i -g @magic/test

// run tests in production mode
t -p

// run tests and get coverage in verbose mode
t
`),A({id:"cli-flags"},"CLI Flags"),L({},"Available command-line flags:"),z({},[P({},"-p, --production, --prod - Run tests without coverage (faster)"),P({},"-l, --verbose, --loud - Show detailed output including passing tests"),P({},"-i, --include - Files to include in coverage"),P({},"-e, --exclude - Files to exclude from coverage and .d.ts type tests"),P({},"-f, --filter, --files N - Run only tests under the given test/ file(s) and/or dir(s), repeatable"),P({},"--shards N (alias: --shard-count) - Total number of shards to split tests across"),P({},"--shard-id N - Shard ID (0-indexed) to run"),P({},"--error-length N - Max length for error strings (default 70, 0 = no limit)"),P({},"--timeout N - Test timeout in ms (default: 30000)"),P({},"-w, --workers N - Max parallel workers (default: auto)"),P({},"-s, --slow, --timing - Show the slowest tests"),P({},"--failed-only (aliases: --failures-only, --failed, --fail) - Silent except failures: no banner/progress/pass lines/coverage table, passing tests' own console output is dropped (failing tests print theirs); the final Ran N tests summary always prints (unit runner; ignored with --native)"),P({},"--nice N - CPU nice value for the test process (default 10, 0 disables)"),P({},"--native - Use the native node --test runner (with coverage)"),P({},"--cache - Report the compile cache after the run (size, entries, stamps, cap)"),P({},"--browser <path> - Path to a Chrome/Chromium/Edge binary for browser: true tests (default: auto-discover; env: MAGIC_TEST_BROWSER)"),P({},"--browser-missing <fail|skip> - What to do when no browser is found for browser: true tests: fail (default) or skip (env: MAGIC_TEST_BROWSER_MISSING)"),P({},"--browser-download - Auto-download a cached Chromium via @puppeteer/browsers when no browser is found (env: MAGIC_TEST_BROWSER_DOWNLOAD=1)"),P({},"--help - Show help text")]),L({},["Use --shards and --shard-id together."," --shard-id is 0-indexed (0 to N-1)."]),A({id:"sharding"},"Sharding Tests"),L({},"Run tests in parallel across multiple processes to speed up large test suites:"),Y(`
# Run 4 shards, this is shard 0 (of 0-3)
t --shards 4 --shard-id 0

# Run shard 1
t --shards 4 --shard-id 1

# Combine with other flags
t -p --shards 4 --shard-id 2
`),L({},["Tests are distributed with a hash of the test file path:"," same file, same shard, every run."]),L({},"Add to your package.json for CI/CD:"),Y(`
{
  "scripts": {
    "test": "t -p",
    "test:shard:0": "t -p --shards 4 --shard-id 0",
    "test:shard:1": "t -p --shards 4 --shard-id 1",
    "test:shard:2": "t -p --shards 4 --shard-id 2",
    "test:shard:3": "t -p --shards 4 --shard-id 3"
  }
}
`),L({},"Or use a single command to run all shards in parallel:"),Y(`
# Run all 4 shards in parallel and wait for all to complete
npm run test:shard:0 & npm run test:shard:1 & npm run test:shard:2 & npm run test:shard:3 & wait
`),A({id:"exit-codes"},"Exit Codes"),L({},"exit codes:"),L({},"| Exit Code | Meaning |"),L({},"| --------- | ------- |"),L({},"| 0 | All tests passed |"),L({},"| 1 | One or more tests failed, or test files failed to load |"),L({},"A run that could not load one or more test files fails with 1 before any test runs: a silently dropped file would otherwise report a green suite that never executed those tests. Set MAGIC_TEST_ALLOW_PARTIAL=1 to run anyway."),I({id:"collection-safety"},"Collection safety"),L({},"Collecting a suite means importing every file under test/. Import concurrency, worker count and the wall-clock budgets are derived from the cgroup CPU quota / cpuset and the memory limit, because os.availableParallelism() and os.loadavg() report the HOST inside a container. An item whose budget expires while other files are still loading is extended (slow), and only a collection where nothing completes for MAGIC_TEST_STALL_TIMEOUT is aborted (stuck) - both named by file. Run with -l, -s or MAGIC_TEST_ENV_INFO=1 to see what was detected."),Y(`
env: cgroup: v2 (/sys/fs/cgroup) \xb7 cpus 1.00 → 1, quota 1, affinity 16 \xb7 mem 2.0 GiB, anon 381 MiB \xb7 pressure: ok \xb7 budgets: discovery 120000ms, test 300000ms, workers 1, heap 768MiB
`),Y(`
# Run tests and check exit code
npm test
echo "Exit code: $?"  # 0 = success, 1 = failure
`),A({id:"verbose-output"},"Verbose Output"),L({},"The -l (or --verbose, --loud) flag enables detailed output:"),Y(`
# Shows all tests including passing ones
t -l
`),L({},"What verbose mode shows:"),z({},[P({},"All test results (not just failures)"),P({},"Individual test execution time"),P({},"Full test names with suite hierarchy"),P({},"Detailed error messages with stack traces")]),L({},"Default mode (without -l):"),z({},[P({},"Only shows failing tests"),P({},"Shows summary only for passing suites"),P({},"Faster output for large test suites")]),L({},"Example output without -l:"),Y(`
### Testing package: my-lib
/addition.js => Pass: 3/3 100%
/multiplication.js => Pass: 4/4 100%
Ran 7 tests in 12ms. Passed 7/7 100%
`),L({},"Example output with -l:"),Y(`
### Testing package: my-lib
* pass: got 3 expected 3
* pass: got "hello" expected "hello"
--- /addition.js, Pass: 3/3 100% 2ms
/addition.js => Pass: 3/3 100%
--- /multiplication.js, Pass: 4/4 100% 3ms
/multiplication.js => Pass: 4/4 100%
Ran 7 tests in 12ms. Passed 7/7 100%
`),A({},".d.ts type tests"),L({},["every run also type-checks the .d.ts files of your project (the __dts__ suites in the output)."," They read types from the tsconfig.json of the tested repository."," -e / --exclude applies to them too, and MAGIC_TEST_SKIP_DTS_TESTS=1 skips them."]),A({id:"performance-tips"},"Performance Tips"),L({},["see the ",K({to:"/cli/performance-tips/"},"Performance Tips")," page."]),I({},"Quick Reference"),Y(`
# Fast mode - no coverage
t -p

# Shard across 4 processes
t --shards 4 --shard-id 0
`),A({id:"common-pitfalls"},"Common Pitfalls"),L({},["see the ",K({to:"/cli/common-pitfalls/"},"Common Pitfalls")," page."]),I({},"Quick Reference"),L({},"Avoid these common mistakes:"),z({},[P({},"Forgetting to return in async tests"),P({},"Not wrapping callback functions"),P({},"Mutating shared state between tests"),P({},"Using the wrong equality check"),P({},"Not awaiting async operations"),P({},"Incorrect hook usage")])],"/test/cli/common-pitfalls/":()=>[R({id:"common-pitfalls"},"Common Pitfalls"),L({},"Avoid these common mistakes when writing tests:"),A({},"1. Forgetting to Return in Async Tests"),L({},["The test finishes before the promise resolves. Always return the promise:"]),Y(`
# Wrong: promise resolves before test checks result
export default {
  fn: async () => {
    const result = await someAsyncFunction()
    // missing return!
  },
  expect: true,
}

# Correct:
export default {
  fn: async () => {
    return await someAsyncFunction()
  },
  expect: true,
}
`),A({},"2. Not Wrapping Callback Functions"),Y(`
# Wrong: function gets called immediately
export default {
  fn: doSomething(),  // executes immediately!
  expect: true,
}

# Correct: wrap in function to defer execution
export default {
  fn: () => doSomething(),
  expect: true,
}

# Also correct: let @magic/test execute the function
export default {
  fn: doSomething,
  expect: true,
}
`),A({},"3. Mutating Shared State Between Tests"),Y(`
# Wrong: counter persists between tests
let counter = 0
export default [
  { fn: () => ++counter, expect: 1 },
  { fn: () => ++counter, expect: 1 }, // fails! counter is now 2
]

# Correct: use beforeEach to reset state
export default {
  beforeEach: () => { counter = 0 },
  tests: [
    { fn: () => ++counter, expect: 1 },
    { fn: () => ++counter, expect: 1 }, // passes - reset before each
  ],
}
`),A({},"4. Not Awaiting Async Operations"),Y(`
# Wrong: test finishes before promise resolves
export default {
  fn: () => {
    setTimeout(() => {
      // This never gets checked!
    }, 100)
  },
  expect: true,
}

# Correct: return the promise
export default {
  fn: () => new Promise(resolve => {
    setTimeout(() => resolve(true), 100)
  }),
  expect: true,
}

# Or use the promise helper:
import { promise } from '@magic/test'
export default {
  fn: promise(cb => setTimeout(() => cb(null, true), 100)),
  expect: true,
}
`),A({},"5. Incorrect Hook Usage"),Y(`
# Wrong: before/after hooks on individual tests, not suites
export default [
  {
    fn: () => true,
    beforeAll: () => {}, // wrong! beforeAll is for suites
    afterAll: () => {},
    expect: true,
  },
]

# Correct: hooks at suite level
export default {
  beforeAll: () => {},
  afterAll: () => {},
  tests: [
    { fn: () => true, expect: true },
  ],
}
`),A({},"6. npm run Eats Option-like Flags (like -f)"),L({},["npm swallows option-like extra args before they reach the CLI. This fails silently and runs the FULL suite:"]),Y(`
# Wrong: npm consumes -f (and its value) - the full suite runs
npm run test -f test/lib/caches

# Correct: -- separates npm's own args from the script's args
npm run test -- -f test/lib/caches

# Or call the CLI directly (no npm in between)
npx t -p -f test/lib/caches
t -p -f test/lib/caches

# Or bake it into a script (script contents pass through untouched)
"scripts": { "test:one": "t -p -f test/lib/caches" }
`)],"/test/cli/flags/":()=>[R({id:"cli-flags-reference"},"CLI Flags Reference"),L({},"Available command-line flags for @magic/test:"),A({},"Flag Reference Table"),Y('| Flag | Aliases | Default | Env Var | Description | Example |\n| :--- | :----- | :-----: | :------ | :---------- | :------ |\n| -p, --production, --prod |  |  |  | Run tests without coverage (faster) | t -p |\n| -l, --verbose, --loud |  |  | MAGIC_TEST_VERBOSE | Show detailed output including passing tests | t -l |\n| -i, --include | --inc |  |  | Files to include in coverage | t -i "src/*.js" |\n| -e, --exclude |  |  | MAGIC_TEST_EXCLUDE | Files to exclude from coverage and .d.ts type tests | t -e "src/test.js" |\n| -f, --filter | --files |  | MAGIC_TEST_PATHS | Run only tests under the given test/ file(s) and/or dir(s), repeatable | t -p -f test/lib/caches |\n| --shards | --shard-count |  | MAGIC_TEST_SHARDING_SHARDS | Total number of shards to split tests across | t --shards 4 --shard-id 0 |\n| --shard-id |  |  | MAGIC_TEST_SHARDING_ID | Shard ID (0-indexed) to run | t --shards 4 --shard-id 2 |\n| -s, --slow, --timing |  |  | MAGIC_TEST_TIMING | Show the slowest tests | t -s |\n| --error-length |  | 70 | MAGIC_TEST_ERROR_LENGTH | Max length for error strings (0 = no limit) | t --error-length 0 |\n| --timeout | -t, --to | 30000 | MAGIC_TEST_TIMEOUT | Test timeout in ms | t --timeout 60000 |\n| -w, --workers |  | auto | MAGIC_TEST_WORKERS | Max parallel workers (auto: max(1, min(CPUs - 2, cap)), cap 6 idle / 4 busy, load-adaptive) | t -p --workers 2 |\n| --nice |  | 10 | MAGIC_TEST_NICE | CPU nice value 0-19 for the test process (0 disables) | t --nice 5 |\n| --failed-only | --failures-only, --failed, --fail |  | MAGIC_TEST_FAILED_ONLY | Silent except failures: no banner/progress/pass lines/coverage table, passing tests\' own console output is dropped (failing tests print theirs); the final Ran N tests summary always prints (unit runner; ignored with --native) | t --failed-only --error-length 0 |\n| --native |  |  |  | Run with the native node --test runner (with coverage) | t --native |\n| --cache |  |  |  | Report the compile cache after the run (size, entries, stamps, cap) | t --cache |\n| --browser |  | auto-discover | MAGIC_TEST_BROWSER | Path to a Chrome/Chromium/Edge binary for browser: true tests (auto-discovery order: Chromium → Chrome → Edge) | t --browser /usr/bin/chromium |\n| --browser-missing |  | fail | MAGIC_TEST_BROWSER_MISSING | What to do when no browser is found for browser: true tests: fail (default) or skip | t --browser-missing skip |\n| --browser-download |  |  | MAGIC_TEST_BROWSER_DOWNLOAD | Auto-download a cached Chromium via @puppeteer/browsers when no browser is found (browsers already in the puppeteer/magic-test caches are auto-detected) | t --browser-download |\n| --help |  |  |  | Show help text | t --help |'),A({},"Flag Notes"),z({},[P({},"--shards and --shard-id must be used together"),P({},"--shard-id is 0-indexed (0 to N-1)"),P({},"Use -p flag for faster development runs (no coverage)"),P({},"--workers controls parallel test execution"),P({},"-f / --filter restricts the run to specific test/ files and/or dirs (repeatable); the auto-generated .d.ts type-check suites are skipped while a filter is active; --native does not support -f"),P({},"--failed-only prints only failing suites and their fail blocks - built for feeding test output to an LLM that fixes the failures; pair with --error-length 0 for untruncated error strings; the Ran N tests summary and exit codes are untouched"),P({},"Via npm run, option-like args like -f are swallowed by npm - prefix with --: npm run test -- -f test/lib/caches (or call t directly: npx t -p -f test/lib/caches)")]),A({},"Example Usage"),I({},"Basic Test Run"),Y(`
npm run coverage  # runs with coverage (same as npm test)

npm run test:ci  # t -p, no coverage (faster)
`),I({},"Shard Large Test Suite"),Y(`
# Run 4 shards, this is shard 0 (of 0-3)
t --shards 4 --shard-id 0

# Run shard 1
t --shards 4 --shard-id 1

# Combine with other flags
t -p --shards 4 --shard-id 2 --workers 2
`),A({},"See Also"),z({},[P({},[K({to:"/cli/"},"CLI & Usage")," - detailed usage guide"]),P({},[K({to:"/cli/performance-tips/"},"Performance Tips")," - optimization techniques"]),P({},[K({to:"/cli/sharding-cheatsheet/"},"CLI Sharding Cheat-Sheet")," - CI/CD examples"])])],"/test/cli/performance-tips/":()=>[R({id:"performance-tips"},"Performance Tips"),L({},"make runs faster:"),A({},"Use the -p Flag"),L({},["Run tests in production mode to skip coverage and get faster output:"]),Y(`
# fast mode - no coverage, only shows failures
t -p
`),A({},"Shard Large Test Suites"),L({},["Split tests across multiple processes to speed up large suites:"]),Y(`
# Split tests across 4 processes
t --shards 4 --shard-id 0
`),L({},["tests are distributed with a hash of the file path — same file, same shard."]),A({},"Minimize Async Overhead"),L({},["Async tests are slower than sync tests. Use sync where possible:"]),Y(`
# Slower: unnecessary async
export default {
  fn: async () => true,
  expect: true,
}

# Faster: sync test
export default {
  fn: () => true,
  expect: true,
}
`),A({},"Use Local State Instead of Globals"),L({},["Global state requires isolation overhead. Local state is naturally isolated:"]),Y(`
// Slower: global state requires per-test isolation (__isolate: true)
export default [
  { fn: () => (global.counter = 1), expect: 1, __isolate: true },
]

// Faster: local state is naturally isolated
export default [
  {
    fn: () => {
      const counter = 0
      return ++counter
    },
    expect: 1,
  },
]
`),A({},"Batch Related Tests"),L({},["Single suite with multiple tests is faster than multiple suites:"]),Y(`
# Faster: single suite with multiple tests
export default [
  { fn: () => add(1, 2), expect: 3 },
  { fn: () => add(0, 0), expect: 0 },
  { fn: () => add(-1, 1), expect: 0 },
]
`),A({},"Worker Concurrency"),L({},["Control max parallel workers with the"," --workers ","flag. The auto default is max(1, min(effective CPUs - 2, cap)) — machines with fewer than 4 cores keep all of them; cap is 6 on an"," idle machine and 4 on a busy one, and a memory limit bounds the count as"," well — and it throttles itself on a loaded machine (MAGIC_TEST_ADAPTIVE=0 or CI"," disables the host-load branch; container pressure signals stay on):"]),Y(`
# use 2 workers
t -p --workers 2
`),A({},"Be nice"),L({},["on a busy machine the run is wrapped in nice (default 10)"," so your own work stays responsive. --nice 0 disables it:"]),Y(`
t --nice 5
t --nice 0
`),A({},"Compile cache"),L({},["svelte and ts compilation is cached persistently between runs."," The cache dir is capped (MAGIC_TEST_CACHE_MAX_MB, default 512, 0 disables):"," over the ceiling the oldest derived files are evicted after the run —"," everything under it is derived, so an eviction only costs a recompile."," t --cache reports what is in it (size, entries, stamps, cap)."," Set MAGIC_TEST_COMPILE_CACHE=0 to restore the old always-recompile behavior:"]),Y(`
MAGIC_TEST_COMPILE_CACHE=0 t -p
`),L({},["see ",K({to:"/cli/"},"CLI & Usage")," for the full flag reference."])],"/test/cli/sharding-cheatsheet/":()=>[R({id:"cli/sharding-cheatsheet"},"CLI Sharding Cheat-Sheet"),L({},"Run tests in parallel across multiple processes to speed up large test suites:"),A({},"Basic Sharding Commands"),Y(`
# Run 4 shards, this is shard 0 (of 0-3)
t --shards 4 --shard-id 0

# Run shard 1
t --shards 4 --shard-id 1

# Run shard 2
t --shards 4 --shard-id 2

# Run shard 3
t --shards 4 --shard-id 3
`),L({},["Tests are distributed deterministically using a hash of the test file path,"," ensuring each test always runs in the same shard."]),A({},"Combine with Other Flags"),Y(`
# Run with production mode (no coverage)
t -p --shards 4 --shard-id 2

# Add verbose output
t -l --shards 4 --shard-id 1

# Custom worker count
t --shards 4 --shard-id 0 --workers 2
`),A({},"Package.json for CI/CD"),L({},"Add these scripts to your package.json:"),Y(`
{
  "scripts": {
    "test": "t -p",
    "test:shard:0": "t -p --shards 4 --shard-id 0",
    "test:shard:1": "t -p --shards 4 --shard-id 1",
    "test:shard:2": "t -p --shards 4 --shard-id 2",
    "test:shard:3": "t -p --shards 4 --shard-id 3"
  }
}
`),A({},"Run All Shards in Parallel"),L({},"One command to run all shards in parallel (the scripts already run with -p):"),Y(`
# run all 4 shards in parallel and wait for all to complete
npm run test:shard:0 & npm run test:shard:1 & npm run test:shard:2 & npm run test:shard:3 & wait
`),A({},"Deterministic Distribution"),L({},["distribution is deterministic: same file, same shard, every run."," CI runs stay consistent."]),A({},"See Also"),z({},[P({},[K({to:"/cli/"},"CLI & Usage")," - full CLI documentation"]),P({},[K({to:"/cli/flags/"},"CLI Flags Reference")," - detailed flag list"]),P({},[K({to:"/cli/performance-tips/"},"Performance Tips")," - optimization techniques"])])],"/test/error-codes-quicklook/":()=>[R({id:"error-codes-quicklook"},"Error Codes Quick Look"),L({},"quick reference for @magic/test error codes — all imported from @magic/test:"),Y(`
import { ERRORS, createError } from '@magic/test'
`),A({},"Error Codes Reference Table"),Y('| Code | Description | Example Usage |\n| :--- | :---------- | :------------ |\n| ERRORS.E_EMPTY_SUITE | Test suite is not exporting any tests | createError(ERRORS.E_EMPTY_SUITE, "Empty test suite") |\n| ERRORS.E_RUN_SUITE_UNKNOWN | Unknown error occurred while running a suite | createError(ERRORS.E_RUN_SUITE_UNKNOWN, "Unexpected execution error") |\n| ERRORS.E_TEST_NO_FN | Test object is missing the `fn` property | createError(ERRORS.E_TEST_NO_FN, "Missing test function") |\n| ERRORS.E_TEST_EXPECT | Test expectation failed | createError(ERRORS.E_TEST_EXPECT, "Expected value does not match") |\n| ERRORS.E_TEST_BEFORE | Before hook failed | createError(ERRORS.E_TEST_BEFORE, "Setup hook threw error") |\n| ERRORS.E_TEST_BEFORE_EACH | BeforeEach hook failed (suite) | createError(ERRORS.E_TEST_BEFORE_EACH, "BeforeEach hook failed") |\n| ERRORS.E_TEST_AFTER | After hook failed | createError(ERRORS.E_TEST_AFTER, "Cleanup hook threw error") |\n| ERRORS.E_TEST_AFTER_EACH | AfterEach hook failed (suite) | createError(ERRORS.E_TEST_AFTER_EACH, "AfterEach hook failed") |\n| ERRORS.E_TEST_FN | Test function threw an error | createError(ERRORS.E_TEST_FN, "Test function crashed") |\n| ERRORS.E_NO_TESTS | No test suites found | createError(ERRORS.E_NO_TESTS, "No test files discovered") |\n| ERRORS.E_IMPORT | Failed to import a test file | createError(ERRORS.E_IMPORT, "Cannot resolve test file path") |\n| ERRORS.E_MAGIC_TEST | General test execution error | createError(ERRORS.E_MAGIC_TEST, "Internal test runner error") |'),A({},"Usage Example"),L({},"make your own errors with a code:"),Y(`
import { createError, ERRORS } from '@magic/test'

export default [
  {
    fn: () => createError(ERRORS.E_TEST_NO_FN, 'Missing fn property'),
    expect: e => e.code === 'E_TEST_NO_FN' && e.message === 'Missing fn property',
    info: 'createError creates errors with code and message',
  },
]
`),A({},"Error Object Properties"),z({},[P({},'code - The error code string (e.g., "E_TEST_NO_FN")'),P({},"message - Human-readable error message"),P({},"stack - Stack trace for debugging")]),L({},["See also: ",K({to:"/error-codes/"},"Full Error Codes Reference")])],"/test/error-codes/":()=>[R({id:"error-codes"},"Error Codes"),L({},["@magic/test uses error codes to help with debugging and programmatic error handling."," You can import these constants from @magic/test:"]),Y(`
import { ERRORS, createError } from '@magic/test'
`),A({},"Available Error Codes"),L({},"| Code | Description |"),L({},"| ---- | ----------- |"),L({},"| ERRORS.E_EMPTY_SUITE | Test suite is not exporting any tests |"),L({},"| ERRORS.E_RUN_SUITE_UNKNOWN | Unknown error occurred while running a suite |"),L({},"| ERRORS.E_TEST_NO_FN | Test object is missing the fn property |"),L({},"| ERRORS.E_TEST_EXPECT | Test expectation failed |"),L({},"| ERRORS.E_TEST_BEFORE | Before hook failed |"),L({},"| ERRORS.E_TEST_BEFORE_EACH | BeforeEach hook failed (suite) |"),L({},"| ERRORS.E_TEST_AFTER | After hook failed |"),L({},"| ERRORS.E_TEST_AFTER_EACH | AfterEach hook failed (suite) |"),L({},"| ERRORS.E_TEST_FN | Test function threw an error |"),L({},"| ERRORS.E_NO_TESTS | No test suites found |"),L({},"| ERRORS.E_IMPORT | Failed to import a test file |"),L({},"| ERRORS.E_MAGIC_TEST | General test execution error |"),A({},"createError"),L({},"make your own errors with a code:"),Y(`
import { createError, ERRORS } from '@magic/test'

export default [
  {
    fn: () => createError(ERRORS.E_TEST_NO_FN, 'Missing fn property'),
    expect: e => e.code === 'E_TEST_NO_FN' && e.message === 'Missing fn property',
    info: 'createError creates errors with code and message',
  },
]
`),A({},"Usage Example"),Y(`
try {
  // run tests
} catch (e) {
  if (e.code === ERRORS.E_TEST_NO_FN) {
    console.error('Test is missing fn property:', e.message)
  } else if (e.code === ERRORS.E_TEST_FN) {
    console.error('Test function threw an error:', e.message)
  } else if (e.code === ERRORS.E_IMPORT) {
    console.error('Failed to import test file:', e.message)
  }
}
`),A({},"Error Object Properties"),z({},[P({},'code - The error code string (e.g., "E_TEST_NO_FN")'),P({},"message - Human-readable error message"),P({},"stack - Stack trace for debugging")])],"/test/getting-started/":()=>[R({id:"getting-started"},"Getting Started"),L({},"Be in a nodejs project."),A({},"Install"),Y({lines:"false"},"npm i --save-dev --save-exact @magic/test"),A({},"Create a Test File"),L({},["Create a test file in the ","test/"," directory. The filename is used in test output, and the path should mirror your source structure:"]),Y(`
// test/yourFileToTest.js
export default [
  { fn: () => true, expect: true, info: 'true is true' },
  { fn: () => 1 + 1, expect: 2, info: 'basic math' },
]
`),L({},["heads up: the test function gets called automatically, ","expect: true ","is optional."]),A({},"Add npm Scripts"),L({},"Add test scripts to your package.json:"),Y(`
{
  "scripts": {
    "test": "t -p",
    "coverage": "t"
  }
}
`),L({},["t -p ","runs tests in production mode (no coverage, faster). ","t"," runs with coverage."]),A({},"Run Tests"),Y(`
npm test
`),A({},"Example Output"),Y(`
### Testing package: @magic/test
Ran 2 tests in 3ms. Passed 2/2 100%
`),L({},"Faster output from a bigger project:"),Y(`
### Testing package: @artificialmuseum/engine
Ran 90307 tests in 274.5ms. Passed 90307/90307 100%
`),A({id:"next-steps"},"Next Steps"),z({},[P({},[K({to:"/writing-tests/"},"Writing Tests")," - hooks, promises, types, multiple tests"]),P({},[K({to:"/lib/"},"Utility Functions")," - deep, fs, curry, log, vals, env, http, mock, has"]),P({},[K({to:"/svelte/"},"Svelte Testing")," - mount components, interact, assert"]),P({},[K({to:"/cli/"},"CLI & Usage")," - flags, sharding, performance tips"]),P({},[K({to:"/test-isolation/"},"Test Isolation")," - prevent state leakage between tests"]),P({},[K({to:"/error-codes/"},"Error Codes")," - programmatic error handling"])])],"/test/lib/":()=>[R({id:"lib"},"Utility Belt"),L({},["@magic/test exports some utility functions"," that make complex test workflows easier."]),A({id:"lib-deep"},"deep"),L({},["Exported from ",K({to:"https://github.com/magic/deep",text:"@magic/deep"}),", deep equality and comparison utilities."]),Y(`
import { deep, is } from '@magic/test'

export default [
  {
    fn: () => ({ a: 1, b: 2 }),
    expect: deep.equal({ a: 1, b: 2 }),
    info: 'deep equals comparison',
  },
  {
    fn: () => ({ a: 1 }),
    expect: deep.different({ a: 2 }),
    info: 'deep different comparison',
  },
  {
    fn: () => ({ a: { b: 1 } }),
    expect: deep.equal({ a: { b: 1 } }),
    info: 'nested deep equality',
  },
]
`),L({},"Available functions:"),z({},[P({},"deep.equal(a, b) - deep equality check (aliases: deep.equals, deep.eq)"),P({},"deep.different(a, b) - deep difference check (alias: deep.diff)"),P({},"deep.flatten(...arr) - flatten one level (items are shallow-copied)"),P({},"deep.loop(fn, ...items) - apply fn to one or many items (arrays walked recursively)"),P({},"deep.merge(o1, o2) - deep-merge objects/arrays")]),A({id:"lib-fs"},"fs"),L({},["Exported from ",K({to:"https://github.com/magic/fs",text:"@magic/fs"}),", file system utilities."]),Y(`
import { fs } from '@magic/test'

export default [
  {
    fn: async () => {
      const content = await fs.readFile('./package.json', 'utf-8')
      return content.includes('name')
    },
    expect: true,
    info: 'read file content',
  },
]
`),L({},"Common methods:"),z({},[P({},"fs.readFile(path, encoding) - read file content"),P({},"fs.writeFile(path, data) - write file content"),P({},"fs.exists(path) - check if file exists"),P({},"fs.mkdir(path, options) - create directory"),P({},"fs.rmdir(path) - remove directory"),P({},"fs.stat(path) - get file stats"),P({},"fs.readdir(path) - read directory contents"),P({},"Plus async versions in fs.promises")]),A({id:"lib-curry"},"curry"),L({},["splits a function's arguments into nested functions,"," handy for shimming functions with lots of arguments."]),Y(`
import { curry } from '@magic/test'

const compare = (a, b) => a === b
const curried = curry(compare)
const shimmed = curried('shimmed_value')

export default {
  fn: shimmed('shimmed_value'),
  expect: true,
  info: 'expect will be called with a and b and a will equal b',
}
`),A({id:"lib-log"},"log"),L({},"log to test output, colors included."),Y(`
import { log } from '@magic/test'

log.info('Something happened')
log.success('All good')
log.warn('Heads up')
log.error('Something went wrong')
log.time('operation')
log.timeEnd('operation')
`),L({},"Supports multiple arguments:"),Y(`
log.info('Testing', library, 'at version', version)
`),A({id:"lib-vals"},"vals"),L({},["JavaScript type constants for testing against any value."," Handy for fuzzing and property-based testing."]),Y(`
import { vals, is } from '@magic/test'

export default [
  { fn: () => 'test', expect: is.string, info: 'test if value is a string' },
  { fn: () => vals.true, expect: true, info: 'boolean true value' },
  { fn: () => vals.email, expect: is.email, info: 'valid email format' },
  { fn: () => vals.error, expect: is.error, info: 'error instance' },
]
`),L({},"Available Constants:"),z({},[P({},"Primitives: true, false, number, num, float, int, string, str"),P({},"Empty values: nil, undef, undefined, emptystr, emptyobject, emptyarray"),P({},"Collections: array, object, obj"),P({},"Time: date, time"),P({},"Errors: error, err"),P({},"Colors: rgb, rgba, hex3, hex6, hexa4, hexa8"),P({},"Other: func, truthy, falsy, email, regexp")]),A({id:"lib-env"},"env"),L({},"check the environment, branch your tests on it."),L({},"Available utilities:"),z({},[P({},"isNodeProd - checks if NODE_ENV is set to production"),P({},"isNodeDev - checks if NODE_ENV is set to development"),P({},"isProd - checks if -p flag is passed to the CLI"),P({},"isVerbose - checks if MAGIC_TEST_VERBOSE=1 is set or -l flag is passed to the CLI"),P({},"getErrorLength - returns error length limit from MAGIC_TEST_ERROR_LENGTH env var (0 = unlimited)"),P({},"isTimingEnabled - checks if slow-test timing output is enabled (MAGIC_TEST_TIMING=1 or -s/--slow/--timing)")]),Y(`
import { env, isProd, isTest, isDev } from '@magic/test'

export default [
  {
    fn: env.isNodeProd,
    expect: process.env.NODE_ENV === 'production',
    info: 'checks if NODE_ENV is production',
  },
  {
    fn: env.isNodeDev,
    expect: process.env.NODE_ENV === 'development',
    info: 'checks if NODE_ENV is development',
  },
  {
    fn: env.isProd,
    expect: process.argv.includes('-p'),
    info: 'checks if -p flag is passed',
  },
  {
    fn: env.isVerbose,
    expect: process.argv.includes('--verbose'),
    info: 'checks if -l/--verbose flag is passed (or MAGIC_TEST_VERBOSE=1)',
  },
  {
    fn: env.getErrorLength,
    expect: undefined,
    info: 'get error length limit (undefined until set)',
  },
]
`),A({id:"lib-env-vars"},"Env vars"),L({},"environment variables read by @magic/test:"),z({},[P({},"MAGIC_TEST_WORKERS — max parallel workers (same as --workers)"),P({},"MAGIC_TEST_VERBOSE — 1 = verbose output (same as -l)"),P({},"MAGIC_TEST_TIMING — 1 = slow-test timing output (same as -s / --slow / --timing)"),P({},"MAGIC_TEST_ERROR_LENGTH — error string limit, 0 = unlimited (same as --error-length)"),P({},"MAGIC_TEST_TIMEOUT — per-test timeout in ms (same as --timeout)"),P({},"MAGIC_TEST_SHARDING_SHARDS — same as --shards (env form)"),P({},"MAGIC_TEST_SHARDING_ID — same as --shard-id (env form, 0-indexed)"),P({},"MAGIC_TEST_PATHS — same as -f/--filter/--files: JSON array, the run is restricted to these test files/dirs"),P({},"MAGIC_TEST_EXCLUDE — same as -e/--exclude: JSON array of exclude patterns"),P({},"MAGIC_TEST_DISCOVERY_TIMEOUT — per-file discovery/import budget in ms; an item that expires while other files are still loading is extended, not dropped"),P({},"MAGIC_TEST_STALL_TIMEOUT — abort the collection when no file completes for this long while files are in flight (default 90000)"),P({},"MAGIC_TEST_ALLOW_PARTIAL — 1 = run the suite even when test files failed to load (default: the run fails before any test runs)"),P({},"MAGIC_TEST_COLLECTION_CONCURRENCY — test-file import concurrency (default 4 \xd7 effective CPUs, clamped 4–50)"),P({},"MAGIC_TEST_WORKER_MEM_MB — memory budget per worker for the auto worker cap (default 512)"),P({},"MAGIC_TEST_MAX_OLD_SPACE_MB — --max-old-space-size for the child (default: derived from the cgroup memory limit, never raising Node's default)"),P({},"MAGIC_TEST_COMPILE_CONCURRENCY — svelte barrel-compile concurrency (default: effective CPUs, capped at 5)"),P({},"MAGIC_TEST_REMOTE_TIMEOUT_MS — remote .ts fetch timeout in ms (default 30000)"),P({},"MAGIC_TEST_THREADPOOL_SIZE — sets UV_THREADPOOL_SIZE for the child (not auto-derived)"),P({},"MAGIC_TEST_CGROUP_ROOT — read cgroup limits from this directory instead of /sys/fs/cgroup"),P({},"MAGIC_TEST_ENV_INFO — 1 = print the one-line environment banner (also printed by -l / -s)"),P({},"MAGIC_TEST_DDL — trace shared-compile waits: [DDL] lines are appended to node_modules/.magic-test-ddl.log (override with MAGIC_TEST_DDL_FILE) — never to stdout, so traces cannot pollute test output; the hold/release tracking stays for diagnostics"),P({},"MAGIC_TEST_FAILED_ONLY — 1 = silent except failures: failing suites, their fail blocks and the final summary only (same as --failed-only)"),P({},"MAGIC_TEST_DEBUG — print import-resolution debug lines (e.g. $app shim resolution)"),P({},"MAGIC_TEST_WORKER_TIMEOUT_MS — worker round-trip backstop in ms"),P({},"MAGIC_TEST_NICE — CPU nice value 0-19 (same as --nice)"),P({},"MAGIC_TEST_ADAPTIVE — 0 = disable adaptive worker throttling entirely (on CI only the host load-average branch is off; container pressure signals stay on)"),P({},"MAGIC_TEST_WORKER_REUSE — 0 = one fresh worker per test"),P({},"MAGIC_TEST_BROWSER — path to a Chrome/Chromium/Edge binary for browser: true tests (same as --browser; default: auto-discover)"),P({},"MAGIC_TEST_BROWSER_MISSING — what to do when no browser is found: fail (default) or skip (same as --browser-missing)"),P({},"MAGIC_TEST_BROWSER_TIMEOUT — browser page timeout in ms (default 120000)"),P({},"MAGIC_TEST_BROWSER_ARGS — whitespace-separated extra Chromium launch flags for browser: true tests (e.g. WebGPU headless: --enable-unsafe-webgpu --use-angle=swiftshader)"),P({},"MAGIC_TEST_BROWSER_ALIAS — ;-separated from=to specifier aliases for browser: true graphs (virtual modules like SvelteKit's $app/state → a stub file; * prefixes supported)"),P({},"MAGIC_TEST_BROWSER_DOWNLOAD — 1/true = auto-download a cached Chromium via @puppeteer/browsers when no browser is found (same as --browser-download; browser-less CI)"),P({},"MAGIC_TEST_BROWSER_CACHE — cache dir for downloaded browsers (default ~/.cache/magic-test-browsers); browsers already in this dir or the puppeteer cache (~/.cache/puppeteer / PUPPETEER_CACHE_DIR) are auto-detected — e.g. after npx puppeteer browsers install chromium"),P({},"MAGIC_TEST_LAZY_BARREL — 1 = point imports at node_modules svelte barrels at a minimal on-demand barrel containing only the imported components, instead of the whole eager graph (pure named imports only; anything uncertain falls back to eager)"),P({},"MAGIC_TEST_COMPILE_CACHE — 0 = disable the persistent svelte/ts compile cache"),P({},"MAGIC_TEST_CACHE_DIR — cwd-relative directory for compiled artifacts and the compile manifest (default node_modules/.magic-test-cache); point it outside node_modules so CI can cache it between jobs, it must stay inside the project"),P({},"MAGIC_TEST_CACHE_MAX_MB — ceiling for the whole cache dir (default 512, 0 disables); over the ceiling the oldest derived files are evicted after the run, files newer than the run are never evicted, t --cache reports the state"),P({},"MAGIC_TEST_EAGER_DOM — accepted as a no-op (the DOM build is eager by default now)"),P({},"MAGIC_TEST_LAZY_DOM — 1 = defer the DOM build to the first DOM access instead of building it at runner/worker start (default: eager)"),P({},"MAGIC_TEST_SKIP_DTS_TESTS — 1 = skip the auto-generated .d.ts type tests"),P({},"FN — comma/space/semicolon-separated list of test file names: a file that exports a single test object (not an array) only runs when its name (e.g. /yourFile.js) is in the list (debugging convenience; fn must be a function)"),P({},"MAGIC_TEST_PREWARM — 0 = skip the pre-run component-graph prewarm"),P({},"MAGIC_TEST_PREWARM_WORKERS — prewarm thread count (default: half the effective CPU count, capped at 4)"),P({},"MAGIC_TEST_PREWARM_TIMEOUT_MS — prewarm budget in ms (default 120000)"),P({},"MAGIC_TEST_HTTP_REJECT_UNAUTHORIZED — false/0 = accept self-signed certificates"),P({},"MAGIC_TEST_VERBOSE_ERRORS — 1 = verbose error output")]),I({id:"lib-env-constants"},"Environment Constants"),L({},"These boolean constants reflect the current NODE_ENV:"),Y(`
import { isProd, isTest, isDev } from '@magic/test'

export default [
  { fn: isProd, expect: process.env.NODE_ENV === 'production' },
  { fn: isTest, expect: process.env.NODE_ENV === 'test' },
  { fn: isDev, expect: process.env.NODE_ENV === 'development' },
]
`),A({id:"lib-promises"},"promises"),L({},["wrap node callbacks and promises, try/catch handled for you."," resolves to the value, rejects with the error."]),Y(`
import { promise, is } from '@magic/test'

export default [
  {
    fn: promise(cb => setTimeout(() => cb(null, true), 200)),
    expect: true,
    info: 'handle promises in a nice way',
  },
  {
    fn: promise(cb => setTimeout(() => cb(new Error('error')), 200)),
    expect: is.error,
    info: 'handle promise errors in a nice way',
  },
]
`),A({id:"lib-http"},"http"),L({},"http/https requests from tests."),Y(`
import { http } from '@magic/test'

export default [
  {
    fn: http.get('https://api.example.com/data'),
    expect: { success: true },
    info: 'fetches data from API',
  },
  {
    fn: http.post('https://api.example.com/users', { name: 'John' }),
    expect: { id: 1, name: 'John' },
    info: 'creates a new user',
  },
  {
    fn: http.post('http://localhost:3000/data', 'raw string'),
    expect: 'raw string',
    info: 'posts raw string data',
  },
]
`),L({},"Error Handling:"),Y(`
import { http, is } from '@magic/test'

export default [
  {
    fn: http.get('https://invalid-domain-that-does-not-exist.com'),
    expect: is.error,
    info: 'rejects on network error',
  },
  {
    fn: http.get('https://api.example.com/nonexistent'),
    expect: e => e.responseStatusCode === 404,
    info: 'non-2xx status codes reject with responseStatusCode',
  },
]
`),L({},"http handles for you:"),z({},[P({},"Protocol detection (HTTP vs HTTPS)"),P({},"JSON parsing for responses with Content-Type: application/json"),P({},"Raw string returns for non-JSON responses"),P({},"any non-2xx status code rejects (the error has a responseStatusCode property)"),P({},"rejectUnauthorized defaults to true — pass false (or set MAGIC_TEST_HTTP_REJECT_UNAUTHORIZED=false) for self-signed certificates")]),I({},"HttpOptions"),Y(`
import type { HttpOptions } from '@magic/test'
`),L({},"| Option | Type | Default | Description |"),L({},"| ------ | ---- | ------- | ----------- |"),L({},"| timeout | number | 30000 | Request timeout in milliseconds |"),L({},"| rejectUnauthorized | boolean | true | Reject self-signed certs |"),L({},"| maxSize | number | - | Maximum response size in bytes |"),L({},"| requestOptions | RequestOptions | - | Additional request options |"),A({id:"lib-trycatch"},"trycatch"),L({},"run a function and catch what it throws, without it bubbling into the runtime"),Y(`
import { is, tryCatch } from '@magic/test'

const throwing = () => {
  throw new Error('oops')
}
const healthy = () => true

export default [
  {
    fn: tryCatch(throwing),
    expect: is.error,
    info: 'function throws an error',
  },
  {
    fn: tryCatch(healthy),
    expect: true,
    info: 'function does not throw',
  },
]
`),L({},["pass the function, not the call — tryCatch(throwing) runs it inside the try/catch,"," while tryCatch(throwing()) throws while building the test object."]),A({id:"lib-error"},"error"),L({},["re-exports ",K({to:"https://github.com/magic/error",text:"@magic/error"})," — errors with optional names."]),Y(`
import { error } from '@magic/test'

export default [
  {
    fn: () => error('Message', 'E_NAME'),
    expect: e => e.name === 'E_NAME' && e.message === 'Message',
    info: 'Errors have messages and (optional) names.',
  },
]
`),A({id:"lib-mock"},"mock"),L({},"spies and mocks for functions."),Y(`
import { mock, tryCatch } from '@magic/test'

export default [
  {
    fn: () => {
      const spy = mock.fn()
      spy('arg1')
      return spy.calls.length === 1 && spy.calls[0][0] === 'arg1'
    },
    expect: true,
    info: 'mock.fn tracks call arguments',
  },
  {
    fn: () => {
      const spy = mock.fn().mockReturnValue('mocked')
      return spy() === 'mocked'
    },
    expect: true,
    info: 'mock.fn.mockReturnValue sets return value',
  },
  {
    fn: async () => {
      const spy = mock.fn().mockThrow(new Error('fail'))
      const caught = await tryCatch(spy)()
      return caught instanceof Error
    },
    expect: true,
    info: 'mock.fn.mockThrow works with tryCatch',
  },
  {
    fn: () => {
      const obj = { greet: () => 'hello' }
      const spy = mock.spy(obj, 'greet', () => 'world')
      const result = obj.greet()
      spy.mockRestore()
      return result === 'world' && obj.greet() === 'hello'
    },
    expect: true,
    info: 'mock.spy replaces and restores methods',
  },
]
`),I({},"mock.fn properties"),z({},[P({},"calls - Array of all call arguments"),P({},"returns - Array of all return values"),P({},"errors - Array of all thrown errors (null for non-throwing calls)"),P({},"callCount - Number of times called")]),I({},"mock.fn methods"),z({},[P({},"mockReturnValue(value) - Set return value (chainable)"),P({},"mockThrow(error) - Set error to throw (chainable)"),P({},"getCalls() - Get all call arguments"),P({},"getReturns() - Get all return values"),P({},"getErrors() - Get all thrown errors")]),I({id:"lib-mock-log"},"mock.log"),L({},["mock log calls for asserting on logging behavior: instead of writing to the console,"," each call returns a boolean — whether that log call would run in the current environment"]),Y(`
import { mock } from '@magic/test'

export default [
  { fn: mock.log.log('info'), expect: true, info: 'logs unless NODE_ENV=production' },
  { fn: mock.log.warn('warn'), expect: true, info: 'logs unless NODE_ENV=production' },
  { fn: mock.log.error('err'), expect: true, info: 'always logs' },
  { fn: mock.log.time('op'), expect: true, info: 'logs timing unless NODE_ENV=production' },
  { fn: mock.log.timeEnd('op'), expect: true, info: 'logs timing end unless NODE_ENV=production' },
]
`),A({id:"lib-has"},"has"),L({},["assert on object properties, array contents and strings,"," without type annotations or stringifying."]),L({},["Full documentation for every has.* check, including has.not, lives on the ",K({to:"/lib/has/"},"has page"),"."]),Y(`
import { has, is } from '@magic/test'
`),I({},"has.property(key, check)"),L({},"Check a single property. Accepts either a predicate or a literal value."),Y(`
// With predicate
{
  fn: () => getUser(),
  expect: has.property('name', is.string),
  info: 'user name is a string',
}

// With literal value (uses is.deep.equal)
{
  fn: () => getUser(),
  expect: has.property('age', 25),
  info: 'user age is 25',
}
`),I({},"has.properties(spec)"),L({},"Check multiple properties. Mix predicates and literal values."),Y(`
{
  fn: () => getUser(),
  expect: has.properties({ name: is.string, age: is.num }),
  info: 'user has required properties',
}
`),I({},"has.any(spec)"),L({},"Check at least one property matches. Accepts predicates or literals."),Y(`
{
  fn: () => parseResult(),
  expect: has.any({ error: is.error, data: is.object }),
  info: 'result has either error or data',
}
`),I({},"has.nested(path, predicate)"),L({},"Check a nested property path."),Y(`
{
  fn: () => getData(),
  expect: has.nested('user.profile.name', is.string),
  info: 'deep nested property exists',
}
`),I({},"has.string(substring)"),L({},"Check if value is a string containing substring."),Y(`
{
  fn: () => error.message,
  expect: has.string('failed to connect'),
  info: 'error message contains helpful context',
}
`),I({},"has.start(prefixes)"),L({},"Check if string or number starts with every given prefix."),I({},"has.end(suffixes)"),L({},"Check if string or number ends with every given suffix."),I({},"has.key(keyName)"),L({},"Check if object has a specific key."),I({},"has.keys(keyNames[])"),L({},"Check if object has all specified keys."),I({},"has.includes(item)"),L({},"Check if array or string contains item (uses deep.equal for arrays)."),I({},"has.oneOf(options[])"),L({},"Check if value equals one of the options (uses deep.equal)."),I({},"has.matches(regex)"),L({},"Check if string matches regex pattern."),A({id:"lib-version"},"version"),L({},["checks your exports against a spec you write,"," so export changes make noise."]),L({},["the spec uses ",K({to:"https://github.com/magic/types",text:"@magic/types"})," — every type it exports is a valid spec string."]),Y(`
import { version } from '@magic/test'

// import your lib as your codebase requires
// import * as lib from '../src/index.js'
// import lib from '../src/index.js

const spec = {
  stringValue: 'string',
  numberValue: 'number',

  objectValue: [
    'obj',
    {
      key: 'Willbechecked',
    },
  ],

  objectNoChildCheck: ['obj', false],
}

export default version(lib, spec)
`),L({},["Using `['obj', false]` in a spec will test that the parent is an object"," without checking the key/value pairs inside."]),A({id:"lib-dom"},"DOM Environment"),L({},["@magic/test automatically makes a DOM environment available in Node.js."," The happy-dom window is built eagerly at runner/worker start, before any test module runs,"," so File/Blob/FormData brands never race the build; MAGIC_TEST_LAZY_DOM=1 defers it to the"," first DOM access (plain non-DOM suites then pay no DOM cost)."]),I({},"Available globals"),z({},[P({},"Core: document, window, self, navigator, location, history"),P({},"DOM types: Node, Element, HTMLElement, SVGElement, Document, DocumentFragment"),P({},"Events: Event, CustomEvent, MouseEvent, KeyboardEvent, InputEvent, TouchEvent, PointerEvent, ErrorEvent, WheelEvent, FocusEvent, ProgressEvent, AnimationEvent, TransitionEvent, PopStateEvent, HashChangeEvent, UIEvent"),P({},"Forms: FormData, File, FileList, Blob"),P({},"Networking: URL, URLSearchParams, XMLHttpRequest, fetch, WebSocket"),P({},"Messaging: MessageChannel, MessagePort — the polyfilled MessagePort has no Node-style unref(); an open, ref'd port keeps the runner's event loop alive, so unref or close ports by the end of a test"),P({},"Storage: Storage, sessionStorage, localStorage"),P({},"Observers: MutationObserver, IntersectionObserver, ResizeObserver"),P({},"File APIs: FileReader, AbortController, AbortSignal"),P({},"Streams: ReadableStream, WritableStream, TransformStream"),P({},"Misc: DOMParser, XMLSerializer, TextEncoder, TextDecoder, atob, btoa, ImageData"),P({},"Bare globals for libraries (read without a window. prefix by maplibre-gl / Svelte transitions): devicePixelRatio, matchMedia, getComputedStyle"),P({},"Timers: setTimeout, setInterval, requestAnimationFrame")]),I({},"DOM Utilities"),Y(`
import { initDOM, getDocument, getWindow } from '@magic/test'

// Get the document and window instances
const doc = getDocument()
const win = getWindow()

// Manually re-initialize if needed
initDOM()
`),I({},"Canvas/Image Polyfills"),z({},[P({},"new Image() - Parses PNG data URLs to extract dimensions"),P({},'canvas.getContext("2d") - Returns node-canvas context'),P({},"canvas.toDataURL() - Serializes canvas to data URL (via node-canvas)"),P({},"canvas.toBlob(cb, [mime], [quality]) - Rasterizes via node-canvas and delivers a real Blob (happy-dom hands back an empty one); works on a canvas that never had a context")]),I({},"MapLibre / WebGL + Worker Shims"),L({},["happy-dom has no WebGL and no Web Workers. ","initMaplibre makes a real maplibre-gl Map constructible in the test DOM — a fake GL context plus a worker polyfill that runs the project’s maplibre worker bundle in a node:worker_threads thread:"]),Y(`
import { initMaplibre } from '@magic/test'

initMaplibre({
  workerBundle: require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs'),
})
`),z({},[P({},'initWebGL() - patches canvas.getContext("webgl2" | "webgl") to return a fake context: satisfies maplibre’s capability probes, every other GL call is a no-op (Proxy). createFakeWebGL2Context(canvas) exposes the factory directly.'),P({},"initImageBitmap() - installs a globalThis.ImageBitmap stub when undefined. three/webgpu references the class unguarded during texture upload (TextureNode._getFlipYUniform instanceof check); needed for WebGPURenderer-on-WebGL-backend tests. Opt-in: stubbing a global constructor changes instanceof semantics, so it is not part of initWebGL."),P({},"initFakeXR() - installs a minimal globalThis.XRWebGLLayer (null framebuffer, 256\xd7256, ignoreDepthValues) for three.js WebXR paths. Opt-in."),P({},"initWorkerShim(workerBundlePath) - installs a globalThis.Worker backed by node:worker_threads; every new Worker(url) runs workerBundlePath inside an emulated Web Worker scope (the worker entry is generated once per bundle in os.tmpdir()). No-op when a Worker global already exists."),P({},'initMaplibre({ workerBundle }) - both of the above in one call; workerBundle is the absolute path to the project’s maplibre-gl worker bundle, e.g. require.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs").')]),I({},"WebGPU"),L({},['initWebGPU() patches navigator.gpu and canvas.getContext("webgpu") with a fake WebGPU API'," (adapter/device/queue, buffers, textures, encoders — unimplemented calls are no-ops), so renderers"," like three.js’ WebGPURenderer construct and run their draw paths in the test DOM."," Rendering produces no pixels; the fake exists for exercising construction and pipeline-creation code."," createFakeWebGPUAdapter/Device/Queue, createFakeGPUCanvasContext and getSharedFakeWebGPU expose the pieces directly."]),I({},"Web Audio"),L({},["initFakeAudio({ timeDomainFill?, frequencyFill? }) installs a fake AudioContext on window.AudioContext,"," window.webkitAudioContext and globalThis.AudioContext (happy-dom ships no Web Audio): gain/analyser/"," buffer-source/compressor/panner/media-source node construction, decodeAudioData, suspend/resume/close."," The analyser feeds stable byte values so audio-reactive code can be asserted on — fills default to 128"," and a second call with new opts retunes them without reinstalling (128 is “silence” for time-domain"," data but “mid-loud” for frequency data). Opt-in: never installed automatically."]),I({},"Frame loops"),L({},["happy-dom implements requestAnimationFrame with setImmediate, so any rAF-driven loop (render loops,"," three.js WebGLAnimation, app-level frame loops) keeps firing between and after tests. freezeRaf()"," replaces requestAnimationFrame/cancelAnimationFrame with no-ops on both globalThis and the window"," (three.js captures self as its rAF context); already-queued frames still fire once. unfreezeRaf()"," restores the originals — use the pair: a permanent freeze deadlocks sibling suites that await a frame."])],"/test/lib/has/":()=>[R({id:"has"},"has"),L({},["assert on object properties, array contents and strings,"," without type annotations or stringifying."," Every has.* check returns a predicate, so it works directly"," as a test expectation:"]),Y(`
import { has, is } from '@magic/test'

{
  fn: () => getUser(),
  expect: has.property('name', is.string),
  info: 'user name is a string',
}
`),A({id:"has-property"},"has.property(key, check)"),L({},"Check a single property. Accepts either a predicate or a literal value (uses is.deep.equal)."),Y(`
// With predicate
{
  fn: () => getUser(),
  expect: has.property('name', is.string),
  info: 'user name is a string',
}

// With literal value (uses is.deep.equal)
{
  fn: () => getUser(),
  expect: has.property('age', 25),
  info: 'user age is 25',
}
`),A({id:"has-properties"},"has.properties(spec)"),L({},"Check multiple properties. Mix predicates and literal values."),Y(`
{
  fn: () => getUser(),
  expect: has.properties({ name: is.string, age: is.num }),
  info: 'user has required properties',
}

// All literals
{
  fn: () => getUser(),
  expect: has.properties({ name: 'John', age: 25 }),
  info: 'exact user match',
}
`),A({id:"has-any"},"has.any(spec)"),L({},"Check at least one property matches. Accepts predicates or literals."),Y(`
{
  fn: () => parseResult(),
  expect: has.any({ error: is.error, data: is.object }),
  info: 'result has either error or data',
}

// With literals
{
  fn: () => parseResult(),
  expect: has.any({ error: 'not found', data: null }),
  info: 'result has specific error or null data',
}
`),A({id:"has-nested"},"has.nested(path, check)"),L({},"Check a nested property path. Accepts predicates or literal values."),Y(`
{
  fn: () => getData(),
  expect: has.nested('user.profile.name', is.string),
  info: 'deep nested property exists',
}
`),A({id:"has-string"},"has.string(substrings)"),L({},"Check if value is a string containing every given substring. Substring entries can also be predicates receiving the full string."),Y(`
{
  fn: () => error.message,
  expect: has.string('failed to connect'),
  info: 'error message contains helpful context',
}

// can also check multiple args
{
  fn: () => error.message,
  expect: has.string('failed', 'to', 'connect'),
  info: 'error message contains all parts',
}
`),A({id:"has-start"},"has.start(prefixes)"),L({},"Check if string or number starts with every given prefix. Values are converted to strings before checking. Entries can also be predicates receiving the string representation."),Y(`
{
  fn: () => version,
  expect: has.start('1.'),
  info: 'version is 1.x',
}

// works with numbers too
{
  fn: () => result,
  expect: has.start(1),
  info: 'result starts with 1',
}

// multiple prefixes (all must match)
{
  fn: () => code,
  expect: has.start('ERR', 'E_'),
  info: 'error code starts with ERR and E_',
}
`),A({id:"has-end"},"has.end(suffixes)"),L({},"Check if string or number ends with every given suffix. Values are converted to strings before checking. Entries can also be predicates receiving the string representation."),Y(`
{
  fn: () => filename,
  expect: has.end('.ts'),
  info: 'file is a TypeScript file',
}

// works with numbers too
{
  fn: () => code,
  expect: has.end(3),
  info: 'code ends with 3',
}

// multiple suffixes (all must match)
{
  fn: () => id,
  expect: has.end('id', '_user'),
  info: 'identifier ends with id and _user',
}
`),A({id:"has-at"},"has.at(index, check)"),L({},"Check the element at a given index of an array. Accepts a predicate, a literal value, or an array of checks (all must pass)."),Y(`
{
  fn: () => getItems(),
  expect: has.at(0, is.string),
  info: 'first item is a string',
}

// multiple checks must all pass
{
  fn: () => getItems(),
  expect: has.at(0, [is.string, item => item === 'first']),
  info: 'first item is the string "first"',
}
`),A({id:"has-key"},"has.key(keyName)"),L({},"Check if object has a specific key."),Y(`
{
  fn: () => result,
  expect: has.key('data'),
  info: 'result has data key',
}
`),A({id:"has-keys"},"has.keys(keyNames[])"),L({},"Check if object has all specified keys."),Y(`
{
  fn: () => user,
  expect: has.keys(['name', 'email']),
  info: 'user has required fields',
}
`),A({id:"has-includes"},"has.includes(...items)"),L({},"Check if array or string contains item (uses deep.equal for arrays). With multiple items, every item must be present."),Y(`
const roles = ['admin', 'root', 'user']
{
  fn: () => roles,
  expect: has.includes('admin', 'root'),
  info: 'user has admin and root roles',
}
`),A({id:"has-oneof"},"has.oneOf(options)"),L({},"Check if value equals one of the options (uses deep.equal)."),Y(`
// if only one arg and first arg is an array:
{
  fn: () => status,
  expect: has.oneOf(['pending', 'done', 'failed']),
  info: 'status is a valid value',
},
// also valid
{
  fn: () => status,
  expect: has.oneOf('pending', 'done', 'failed'),
  info: 'status is a valid value',
},
`),A({id:"has-matches"},"has.matches(regex)"),L({},"Check if string matches regex pattern."),Y(`
{
  fn: () => phoneNumber,
  expect: has.matches(/^\\d{3}-\\d{4}$/),
  info: 'phone number is valid format',
}
`),A({id:"has-not"},"has.not"),L({},["Negated versions of every has.* check. has.not.X(...) passes exactly"," when the matching has.X(...) would fail (pure logical negation):"]),z({},[P({},"has.not.property(key, check)"),P({},"has.not.properties(spec)"),P({},"has.not.any(spec)"),P({},"has.not.nested(path, check)"),P({},"has.not.string(substring)"),P({},"has.not.start(prefix)"),P({},"has.not.end(suffix)"),P({},"has.not.at(index, check)"),P({},"has.not.key(keyName)"),P({},"has.not.keys(keyNames[])"),P({},"has.not.includes(item)"),P({},"has.not.oneOf(options[])"),P({},"has.not.matches(regex)")]),Y(`
{
  fn: () => status,
  expect: has.not.oneOf(['pending', 'done']),
  info: 'status is not a valid state',
}

{
  fn: () => error.message,
  expect: has.not.string('timeout'),
  info: 'error is not a timeout',
}

{
  fn: () => user,
  expect: has.not.property('isAdmin', true),
  info: 'user is not an admin',
}

{
  fn: () => items,
  expect: has.not.includes('admin'),
  info: 'items do not contain admin',
}
`),L({},["negation is purely logical: has.not.X passes wherever has.X fails."," So has.not.property(...)(null) is true (has.property is false for null),"," and has.not.keys([])({...}) is false (has.keys([]) always passes for objects)."])],"/test/svelte/":()=>[R({id:"svelte"},"Svelte Testing"),L({},["@magic/test has built-in support for testing Svelte 5 components:"," it compiles your components, mounts them in a DOM,"," and hands you helpers to poke at and assert on."]),L({},["internally uses happy-dom to create the DOM and html elements."]),A({id:"lib-svelte"},"mount"),Y(`
import { mount, html } from '@magic/test/svelte'

const component = './path/to/MyComponent.svelte'

export default [
  {
    component,
    props: { message: 'Hello' },
    fn: ({ target }) => html(target).includes('Hello'),
    expect: true,
    info: 'renders the message prop',
  },
]
`),L({},["components are compiled by the test pipeline, which resolves their imports ","bundler-style: a value import of a binary asset (svg, png, jpg, gif, webp, avif, ","ico, fonts, audio, video, pdf) binds the asset url string (namespace imports get the ","{ default: url } form), and side-effect imports of assets and css are dropped. .wasm ","and .json are deliberately not treated as assets — they need instantiation or a ","parsed object, not a url."]),I({},"Exported Functions"),z({},[P({},"mount(filePath, options) - mounts a component, returns { target, component, unmount, css }"),P({},"html(target) - innerHTML of a mounted component's target element"),P({},"text(target) - textContent of a target element"),P({},"component(instance) - the component instance, for accessing exported values"),P({},"props(target) - attribute name/value pairs from the target element"),P({},"createSnippet(renderFn) - a raw snippet to pass as a children prop"),P({},"tick() - svelte's tick, retry-wrapped — await it after interactions")]),I({},"Interaction Functions"),L({},"fire everything a user can do:"),z({},[P({},"mouse: click (target, selector?), dblClick, contextMenu, mouseDown/Up/Move/Enter/Leave/Over/Out"),P({},"keys: keyDown, keyPress, keyUp (target, key), type, input, change"),P({},"focus: focus, focusIn, focusOut, blur, submit"),P({},"pointer: pointerDown, pointerUp, pointerMove, pointerOver, pointerOut"),P({},"touch: touchStart, touchMove, touchEnd"),P({},"drag: dragStart, drag, dragEnd, dragEnter, dragLeave, dragOver, drop"),P({},"clipboard: copy, cut, paste"),P({},"media: play, pause, ended, volumeChange"),P({},"animation: animationStart, animationEnd, animationIteration, transitionEnd"),P({},"other: resize(target), scroll(target, x, y), checked, fireEvent, trigger(target, eventType, options?)")]),I({},"Test Properties"),z({},[P({},"component - path to the .svelte file"),P({},"props - props to pass to the component"),P({},"context - svelte context: a static object, or a factory (info: { target, props }) => object"),P({},"fn - test function receiving { target, component, unmount }")]),A({id:"svelte-state"},"Accessing Component State"),Y(`
import { mount } from '@magic/test/svelte'

const component = './src/lib/svelte/components/Counter.svelte'

export default [
  {
    component,
    fn: async ({ target, component: instance }) => {
      return instance.count
    },
    expect: 0,
    info: 'initial count is 0',
  },
]
`),A({id:"svelte-auto-export"},"Automatic Test Exports"),L({},["$state and $derived variables are exported automatically,"," so they are accessible in tests without manual exports."," Svelte 5 only — svelte 4 components can't do this."]),Y(`
\x3c!-- Component.svelte --\x3e
<script>
  let count = $state(0)
  let doubled = $derived(count * 2)
  \x3c!-- No export needed! --\x3e
<\/script>

<button class="inc">+</button>
<span>{doubled}</span>
`),L({},"and in the test:"),Y(`
import { mount } from '@magic/test/svelte'

export default [
  {
    component: './Component.svelte',
    fn: async ({ component }) => component.count,  // 0
    expect: 0,
    info: 'access $state without manual export',
  },
  {
    component: './Component.svelte',
    fn: async ({ component }) => component.doubled,  // 0 (derived)
    expect: 0,
    info: 'access $derived without manual export',
  },
]
`),L({},"works for every $state and $derived rune, no config."),A({id:"svelte-error"},"Testing Error Handling"),Y(`
import { tryCatch } from '@magic/test'
import { mount } from '@magic/test/svelte'

const component = './src/lib/svelte/components/MyComponent.svelte'

export default [
  {
    fn: tryCatch(mount, component, { props: null }),
    expect: t => t.message === 'Props must be an object, got object',
    info: 'throws when props is null',
  },
]
`),A({id:"lib-sveltekit-mocks"},"SvelteKit Mocks"),L({},"mocks SvelteKit $app modules:"),Y(`
import { browser, dev, prod, createStaticPage } from '@magic/test/svelte'

export default [
  {
    fn: () => browser, // mocks a browser environment
    expect: true,
    info: 'always true',
  },
  {
    fn: () => dev, // production mode is set by -p
    expect: process.env.MAGIC_TEST_ENV !== 'production',
    info: 'true unless the run is in production mode (-p)',
  },
  {
    fn: () => prod, // production mode is set by -p
    expect: process.env.MAGIC_TEST_ENV === 'production',
    info: 'true only in production mode (-p)',
  },
]
`),A({id:"lib-create-static-page"},"createStaticPage"),L({},"creates a static $app/state page proxy (url/params/state):"),Y(`
import { createStaticPage } from '@magic/test/svelte'

export default [
  {
    fn: () => {
      const page = createStaticPage({ url: 'http://example.com', params: { id: '1' } })
      return page.url.hostname === 'example.com' && page.params.id === '1'
    },
    expect: true,
    info: 'createStaticPage returns a page proxy with url/params/state',
  },
]
`),A({id:"lib-compile-svelte"},"compileSvelte"),L({},"compile a .svelte file to js/css (async, file path in):"),Y(`
import { compileSvelte } from '@magic/test/svelte'

export default [
  {
    fn: async () => {
      const { js } = await compileSvelte('./path/to/button.svelte')
      return typeof js === 'string'
    },
    expect: true,
    info: 'compiles a svelte file to js/css',
  },
]
`),L({},"Available functions:"),z({},[P({},"compileSvelte(filePath, options?) - async, compiles the Svelte file at the path; returns { js, css, map }"),P({},"ensureSvelte() - Lazy-loads the Svelte package, throws if not installed")]),A({id:"svelte-ensure"},"ensureSvelte"),L({},"lazy-loads the svelte package, throws if it is not installed:"),Y(`
import { ensureSvelte } from '@magic/test/svelte'

export default [
  {
    fn: async () => {
      const svelte = await ensureSvelte()
      return svelte.version.startsWith('5')
    },
    expect: true,
    info: 'loads svelte package',
  },
]
`)],"/test/svelte/4-vs-5/":()=>[R({id:"svelte-4-vs-5"},"Svelte 4 vs 5"),L({},["Testing Svelte components with @magic/test has different"," capabilities depending on the Svelte version.","These limitations are inherited from svelte."]),L({},"The svelte 4 functionality is not tested, we moved all our libraries to svelte 5, there be dragons."),L({},["the built-in mount() uses the Svelte 5 client API (svelte.mount from svelte/src/index-client.js),"," so svelte 4 components cannot be mounted with it — see “Svelte 5 only” below."]),A({},"Feature Comparison"),q({},[$({},[H({},"Feature"),H({},"Svelte 4"),H({},"Svelte 5")]),$({},[V({},"Component mounting (mount())"),V({class:"align-center"},"❌"),V({class:"align-center"},"✅")]),$({},[V({},"Component interaction helpers"),V({class:"align-center"},"❌"),V({class:"align-center"},"✅")]),$({},[V({},"Auto-export ($state/$derived)"),V({},"❌"),V({class:"align-center"},"✅")]),$({},[V({},"Runes"),V({},"❌"),V({class:"align-center"},"✅")]),$({},[V({},"compileSvelte"),V({class:"align-center"},"✅"),V({class:"align-center"},"✅")]),$({},[V({},"createStaticPage"),V({class:"align-center"},"✅"),V({class:"align-center"},"✅")]),$({},[V({},"SvelteKit mocks"),V({class:"align-center"},"✅"),V({class:"align-center"},"✅")])]),A({},"What Works in Both"),z({},[P({},"compileSvelte for source compilation"),P({},"createStaticPage for SvelteKit testing"),P({},"SvelteKit $app/* mocks"),P({},"html() and text() assertions on any mounted element")]),A({},"Svelte 5 Only"),z({},[P({},"Component mounting with mount()"),P({},"Interaction helpers (click, input, keyDown, ...)"),P({},"Auto-export of $state and $derived runes"),P({},"Rune-based reactivity")]),L({},["Svelte 5 automatically exports $state and $derived variables,"," making them accessible in tests without manual exports."]),A({},"Svelte 4 Components"),L({},["The built-in mount() requires the Svelte 5 client API, and svelte 4 has no runes,"," so svelte 4 components need a manual setup and manual prop exports:"]),I({},"Svelte 4: mounting is manual"),Y(`
\x3c!-- Component.svelte (Svelte 4) --\x3e
<script>
  export let count = 0
<\/script>

<button on:click={() => count++}>
  {count}
</button>
`),L({},["mount the compiled component with svelte 4’s own component API in your own test code:"," compileSvelte() for the compilation, initDOM()/getDocument() for the DOM,"," then new Component({ target, props }) — exported props are available on the instance."," This path is not tested by us; the built-in mount() and interaction helpers"," are Svelte 5 only."]),I({},"Svelte 5 Auto-Export"),Y(`
\x3c!-- Component.svelte (Svelte 5) --\x3e
<script>
  let count = $state(0)
<\/script>

<button class="inc">+</button>
<span>{count}</span>
`),Y(`
import { mount } from '@magic/test/svelte'

export default [
  {
    component: './Component.svelte',
    fn: async ({ component }) => component.count,  // works automatically!
    expect: 0,
    info: 'access $state without manual export',
  },
]
`),A({},"See Also"),K({to:"/svelte/"},"Svelte Testing Guide")],"/test/test-isolation/":()=>[R({id:"test-isolation"},"Test Isolation"),L({},["@magic/test supports test isolation to prevent tests from affecting each other."," Tests in the same suite can share state, but you can isolate them:"]),Y(`
export default [
  // local state is naturally isolated — no isolation needed
  {
    fn: () => {
      const state = { counter: 0 }
      state.counter++
      return state.counter
    },
    expect: 1,
    info: 'test with local state',
  },
]
`),A({id:"isolate"},"__isolate"),L({},["__isolate is a **per-test property** (on the test object, not a file-level export)."]),L({},["The runner wraps the test in a globalThis snapshot/restore cycle:"," globals the test sets are removed afterwards and the test sees the state"," from before it ran. Component tests (component: property) are isolated automatically."]),Y(`
export default {
  // suites with hooks run their tests sequentially, so each
  // __isolate test really starts from a fresh global state
  beforeEach: () => {},
  tests: [
    { fn: () => (global.test = 1), expect: 1, __isolate: true },
    { fn: () => global.test === undefined, expect: true, info: 'fresh global state', __isolate: true },
  ],
}
`),L({},["note: a plain array suite runs its tests concurrently — a sibling that snapshots"," after another synchronous test set a global still sees it. when your tests depend"," on fresh globals, give the suite a beforeEach/afterEach hook (sequential execution)"," or rely on worker isolation (see Worker reuse)."]),A({id:"worker-reuse"},"Worker reuse"),L({},["a file’s isolated tests run sequentially in one shared worker by default:"," the imported module graph (the expensive part) is shared, but tests in a batch"," share module-level state. set MAGIC_TEST_WORKER_REUSE=0 to force one fresh"," worker per test (full per-test isolation)."]),A({},"Programmatic Detection"),L({},["suiteNeedsIsolation(tests) tells you if a suite requires isolation:"]),Y(`
import { suiteNeedsIsolation } from '@magic/test'

const needsIsolation = suiteNeedsIsolation(tests)
`),L({},["for custom runners / test tooling."])],"/test/writing-tests/":()=>[R({id:"writing-tests"},"Writing Tests"),A({id:"tests"},"Single Test"),L({},["A test is a single object with fn and (optionally) expect. Test files normally"," export an array of such objects. The export default { ... } examples below show"," the single-test mechanics — a file can also export one test object directly,"," but that is a debugging convenience: such a file only runs when selected with"," the FN env var (e.g. FN=/yourFile.js t -p), and the object’s fn must be a"," function (literal values like fn: true only work as array elements)."]),Y(`
export default { fn: true, expect: true, info: 'expect true to be true' }

// expect: true is the default and can be omitted
export default { fn: true, info: 'expect true to be true' }

// if fn is a function, expect is the returned value of the function
export default { fn: () => false, expect: false, info: 'expect true to be true' }

// if expect is a function, the return value of the test gets passed to it
export default { fn: false, expect: t => t === false, info: 'expect true to be true' }

// if fn is a promise, the resolved value will be returned
export default { fn: new Promise(r => r(true)), expect: true, info: 'promise resolves to true' }

// if expect is a promise, it will resolve before being compared to the fn return value
export default { fn: true, expect: new Promise(r => r(true)), info: 'expect is a promise' }

// callback functions can be tested easily too:
import { promise } from '@magic/test'
const fnWithCallback = (err, arg, cb) => cb(err, arg)
export default { fn: promise(cb => fnWithCallback(null, 'arg', cb)), expect: 'arg' }
`),A({id:"tests-multiple"},"Multiple Tests"),L({},"Export an array (or an object of named arrays) of test objects:"),Y(`
export default [
  { fn: () => true, expect: true, info: 'expect true to be true' },
  { fn: () => false, expect: false, info: 'expect false to be false' },
]
`),L({},"Or an object of named arrays:"),Y(`
export default {
  multipleTests: [
    { fn: () => true, expect: true, info: 'expect true to be true' },
    { fn: () => false, expect: false, info: 'expect false to be false' },
  ]
}
`),L({},"Export the tests (or a promise of them) — never a function: a function export is not expanded, the runner warns and runs 0 tests. Generate at the top level of the module instead (const tests = await gen(); export default tests) — it runs at import in every runner, and a generation failure surfaces as a named collection error."),A({id:"tests-runs"},"Running Tests Multiple Times"),L({},"The runs property runs a test multiple times (each run re-invokes fn when it is a function):"),Y(`
import { is } from '@magic/test'

export default [
  {
    fn: () => Math.random(),
    expect: is.number,
    runs: 5,
    info: 'runs the test 5 times and expects all returns to be numbers',
  },
]
`),A({id:"tests-timeout"},"Per-Test Timeout"),L({},"The timeout property overrides the timeout for a single test (ms) — resolution: the test, then --timeout / MAGIC_TEST_TIMEOUT, then the default."),Y(`
export default [
  {
    fn: () => slowOperation(),
    expect: 'done',
    timeout: 10000,
    info: 'this test gets 10s instead of the run default',
  },
]
`),A({id:"tests-types"},"Testing Types"),L({},["Types can be compared using ",K({to:"https://github.com/magic/types",text:"@magic/types"})]),L({},["@magic/types is a full-featured type library, zero dependencies."," It is exported from this library for convenience."]),Y(`
import { is } from '@magic/test'

export default [
  { fn: () => 'string',
    expect: is.string,
    info: 'test if a function returns a string'
  },
  {
    fn: () => 'string',
    expect: is.length.equal(6),
    info: 'test length of returned value'
  },
  // Testing for deep equality. simple.
  {
    fn: () => [1, 2, 3],
    expect: is.deep.equal([1, 2, 3]),
    info: 'deep compare arrays/objects for equality',
  },
  {
    fn: () => ({ key: 1 }),
    expect: is.deep.different({ value: 1 }),
    info: 'deep compare arrays/objects for difference',
  },
]
`),I({id:"predicates-and-values"},"Predicates & Values Array"),L({},["Combine type checks with value checks in a single expect array."," Each element is checked independently against the test result."," All must pass (AND semantics):"]),Y(`
import { is } from '@magic/test'

export default [
  {
    fn: () => 'wrong',
    expect: [is.string, 'wrong'],
    info: 'is a string AND equals "wrong"',
  },
  {
    fn: () => [1, 2, 3],
    expect: [is.array, [1, 2, 3]],
    info: 'is an array AND deep equals [1, 2, 3]',
  },
  {
    fn: () => ({ key: 'val' }),
    expect: [is.object, { key: 'val' }],
    info: 'is an object AND deep equals',
  },
]
`),L({},"Mix as many predicates and values as needed:"),Y(`
export default {
  fn: () => 42,
  expect: [is.number, v => v > 0, 42],
  info: 'is number, is greater than 0, equals 42',
}
`),L({},["Predicate elements are functions — evaluated with the test result."," Non-predicates are compared with strict equality (primitives) or deep equality (objects/arrays)."," Pure value arrays without functions, like `expect: [1, 2, 3]`, still use deep equality as before."]),I({id:"caveat"},"Caveat"),L({},["To test that a function is a function, wrap it in another function."," Bare functions passed to fn get called."]),Y(`
import { is } from '@magic/test'

const fnToTest = () => {}

export default [
  {
    fn: () => fnToTest,
    expect: is.function,
    info: 'function is a function',
  },
]
`),A({id:"tests-typescript"},"TypeScript Support"),L({},["@magic/test runs .ts test files directly — no transpilation."]),Y(`
import type { Test } from '@magic/test'

export default [
  { fn: () => true, expect: true, info: 'TypeScript test works' }
] satisfies Test[]
`),L({},"This requires Node.js 22.18.0 or later."),A({id:"tests-promises"},"Promises"),Y(`
import { promise, is } from '@magic/test'

export default [
  // kinda clumsy, but works. until you try handling errors.
  {
    fn: new Promise(cb => setTimeout(() => cb(true), 2000)),
    expect: true,
    info: 'handle promises',
  },
  // better!
  {
    fn: promise(cb => setTimeout(() => cb(null, true), 200)),
    expect: true,
    info: 'handle promises in a nicer way',
  },
  {
    fn: promise(cb => setTimeout(() => cb(new Error('error')), 200)),
    expect: is.error,
    info: 'handle promise errors in a nice way',
  },
]
`),A({id:"tests-cb"},"Callback Functions"),Y(`
import { promise, is } from '@magic/test'

const fnWithCallback = (err, arg, cb) => cb(err, arg)

export default [
  {
    fn: promise(cb => fnWithCallback(null, true, cb)),
    expect: true,
    info: 'handle callback functions as promises',
  },
  {
    fn: promise(cb => fnWithCallback(new Error('oops'), true, cb)),
    expect: is.error,
    info: 'handle callback function error as promise',
  },
]
`),A({id:"tests-hooks"},"Hooks"),I({},"Individual Test Hooks"),L({},"Run functions before and/or after individual tests:"),Y(`
const after = () => {
  global.testing = 'Test has finished, cleanup.'
}

const before = () => {
  global.testing = false

  // if a function gets returned,
  // this function will be executed once the test finishes.
  return after
}

export default [
  {
    fn: () => { global.testing = 'changed in test' },
    before,
    after,
    expect: () => global.testing === 'changed in test',
  },
]
`),I({id:"tests-suite-hooks"},"Suite Hooks"),L({},"Run functions before and/or after a suite of tests:"),Y(`
const afterAll = () => {
  global.testing = undefined
}

const beforeAll = () => {
  global.testing = false

  // if a function gets returned,
  // this function will be executed once the test suite finishes.
  return afterAll
}

export default {
  beforeAll,
  // this is optional if beforeAll returns a function
  afterAll,
  tests: [
    {
      fn: () => { global.testing = 'changed in test' },
      expect: () => global.testing === 'changed in test',
    },
  ],
}
`),L({},["Suites that use beforeAll, afterAll, beforeEach or afterEach"," run in a worker, so globals are not polluted for other suites."]),O({},"File-based Hooks"),L({},["You can also create test/beforeAll.js and test/afterAll.js files"," that run before/after all tests."]),L({},"**Note:** These files must be placed at the **root** `test/` directory (not in subdirectories)."),Y(`
// test/beforeAll.js
export default () => {
  global.setup = true
  // optionally return a cleanup function
  return () => {
    global.setup = false
  }
}
`),Y(`
// test/afterAll.js
export default () => {
  // cleanup after all tests
}
`),I({id:"tests-each-hooks"},"beforeEach and afterEach"),L({},"Define beforeEach and afterEach hooks that run before/after each individual test:"),Y(`
const beforeEach = () => {
  // Runs before each test in this suite
  global.testState = { initialized: true }
}

const afterEach = () => {
  // Runs after each test
  global.testState = null
}

export default {
  beforeEach,
  afterEach,
  tests: [
    { fn: () => global.testState.initialized, expect: true },
    { fn: () => true, expect: true },
  ],
}
`),A({id:"tests-magic-modules"},"Magic Modules"),L({},["@magic-modules assume all HTML tags to be globally defined."," To create those globals for your test and check if a @magic-module returns the correct markup,"," just use one of those tags in your tests."]),Y(`
const expect = [
  'i',
  [
    { class: 'testing' },
    'testing',
  ],
]

const props = { class: 'testing' }

export default [
  {
    fn: () => i(props, 'testing'),
    expect,
    info: 'magic/test can now test html',
  },
]
`),A({id:"tests-browser"},"Browser Tests"),L({},["Mark a test (or a whole suite) with ","browser: true"," and it runs in a real browser (Chrome/Chromium/Edge over CDP) instead of node — same fn/expect semantics, keys and messages, so results print and count exactly like node results. A node’s own value wins, otherwise it inherits the nearest ancestor suite’s value (default false)."]),Y(`
export default [
  // runs on node (default)
  { fn: () => 1 + 1, expect: 2 },

  // runs in real Chromium
  {
    fn: () => document.createElement('div').tagName,
    expect: 'DIV',
    browser: true,
    info: 'DOM available in a real browser',
  },

  // suite-level: every test inside inherits browser: true
  {
    tests: [
      { fn: () => window.location.protocol, expect: 'http:' },
    ],
    browser: true,
  },
]
`),L({},["The runner splits each file: node leaves run on node, browser leaves run in ONE headless Chromium (parallel pages, bounded pool) over an ephemeral loopback file server (TypeScript transpiled on the fly, inline source maps; static imports, # aliases and dynamic import() with string literals are resolved). The browser phase starts with the run and runs concurrently with the node suites in a dedicated worker thread (isolated globals: the node suites’ happy-dom globals and the driver’s pristine-global swap never collide; results merge into the same summary after the node suites print). V8 coverage collected in the browser flows through the same coverage pipeline as node coverage."]),L({},["Supported: nested suites, beforeAll/afterAll/beforeEach/afterEach, per-test before/after, runs, per-test timeout. Not supported (by design): component (Svelte component tests are node-only — explicit error) and __isolate (warns once, then runs)."]),L({},["Browser resolution: Chromium → Chrome → Edge (PATH, common install locations, Windows registry — each candidate validated with --version), plus already-downloaded caches (~/.cache/puppeteer / PUPPETEER_CACHE_DIR and ~/.cache/magic-test-browsers / MAGIC_TEST_BROWSER_CACHE — a browser installed with npx puppeteer browsers install chromium is picked up automatically). No browser found: the run fails loudly with the concrete fixes, or set --browser-missing skip (MAGIC_TEST_BROWSER_MISSING=skip). Browser-less CI: --browser-download (MAGIC_TEST_BROWSER_DOWNLOAD=1) auto-downloads a cached Chromium via @puppeteer/browsers (optional dependency; cache dir MAGIC_TEST_BROWSER_CACHE). Explicit binary: --browser <path> / MAGIC_TEST_BROWSER; page timeout: MAGIC_TEST_BROWSER_TIMEOUT (default 120000 ms). The --native runner runs browser: true tests in Chromium too."]),A({id:"test-suites"},"Test Suites"),L({},"What good tests look like:"),z({},[P({},"src and test directories have the same structure and files"),P({},"one test file per src file"),P({},"one suite per function"),P({},"one test per feature")]),I({},"Filesystem Based Naming"),L({},"The following directory structure:"),Y(`./test/
  ./suite1.js
  ./suite2.js`),L({},"yields the same result as exporting the following from ./test/index.js:"),Y(`import suite1 from './suite1'
import suite2 from './suite2'

export default {
  suite1,
  suite2,
}
`),I({},"Data Driven Naming"),L({},"Export test structure directly from index.js:"),Y(`
export default {
  suite1: [
    { fn: () => true, expect: true },
  ],
  suite2: [
    { fn: () => false, expect: false },
  ],
}
`),I({id:"tests-file-mappings"},"Important File Mappings"),L({},["If test/index.js (or index.ts) exists, no other files will be loaded."," If test/lib/index.js exists, no other files from that subdirectory will be loaded."," Instead, the exports of those index.js will be expected to be tests."])]};w({init:{...{description:["Declaratively test your ecmascript module files."," No transpiling required for ecmascript."," Fast."],logotext:"@magic/test",menu:[{text:"Home",to:"/test/"},{text:"Getting Started",to:"/test/getting-started/"},{items:[{text:"Single Test",to:"/test/writing-tests/#tests"},{text:"Multiple Tests",to:"/test/writing-tests/#tests-multiple"},{text:"Running Multiple Times",to:"/test/writing-tests/#tests-runs"},{text:"Per-Test Timeout",to:"/test/writing-tests/#tests-timeout"},{text:"Testing Types",to:"/test/writing-tests/#tests-types"},{text:"Promises",to:"/test/writing-tests/#tests-promises"},{text:"Callbacks",to:"/test/writing-tests/#tests-cb"},{text:"Hooks",to:"/test/writing-tests/#tests-hooks"},{text:"Suite Hooks",to:"/test/writing-tests/#tests-suite-hooks"},{text:"beforeEach/afterEach",to:"/test/writing-tests/#tests-each-hooks"},{text:"Magic Modules",to:"/test/writing-tests/#tests-magic-modules"},{text:"Browser Tests",to:"/test/writing-tests/#tests-browser"},{text:"Test Suites",to:"/test/writing-tests/#test-suites"}],text:"Writing Tests",to:"/test/writing-tests/"},{items:[{text:"deep",to:"/test/lib/#lib-deep"},{text:"fs",to:"/test/lib/#lib-fs"},{text:"curry",to:"/test/lib/#lib-curry"},{text:"log",to:"/test/lib/#lib-log"},{text:"vals",to:"/test/lib/#lib-vals"},{text:"env",to:"/test/lib/#lib-env"},{text:"promises",to:"/test/lib/#lib-promises"},{text:"http",to:"/test/lib/#lib-http"},{text:"tryCatch",to:"/test/lib/#lib-trycatch"},{text:"error",to:"/test/lib/#lib-error"},{text:"mock",to:"/test/lib/#lib-mock"},{text:"mock.log",to:"/test/lib/#lib-mock-log"},{text:"has",to:"/test/lib/has/"},{text:"version",to:"/test/lib/#lib-version"},{text:"DOM Environment",to:"/test/lib/#lib-dom"}],text:"Utilities",to:"/test/lib/"},{items:[{text:"mount",to:"/test/svelte/#lib-svelte"},{text:"Component State",to:"/test/svelte/#svelte-state"},{text:"Auto Exports",to:"/test/svelte/#svelte-auto-export"},{text:"Error Handling",to:"/test/svelte/#svelte-error"},{text:"SvelteKit Mocks",to:"/test/svelte/#lib-sveltekit-mocks"},{text:"createStaticPage",to:"/test/svelte/#lib-create-static-page"},{text:"compileSvelte",to:"/test/svelte/#lib-compile-svelte"},{text:"Svelte 4 vs 5",to:"/test/svelte/4-vs-5/"}],text:"Svelte",to:"/test/svelte/"},{items:[{text:"package.json Setup",to:"/test/cli/#cli-packagejson"},{text:"Global Install",to:"/test/cli/#cli-global"},{text:"CLI Flags",to:"/test/cli/#cli-flags"},{text:"Sharding Tests",to:"/test/cli/#sharding"},{text:"Exit Codes",to:"/test/cli/#exit-codes"},{text:"Verbose Output",to:"/test/cli/#verbose-output"},{text:"Performance Tips",to:"/test/cli/#performance-tips"},{text:"Common Pitfalls",to:"/test/cli/#common-pitfalls"},{text:"CLI Flags Reference",to:"/test/cli/flags/"},{text:"Sharding Cheat-Sheet",to:"/test/cli/sharding-cheatsheet/"},{text:"Performance Tips",to:"/test/cli/performance-tips/"},{text:"Common Pitfalls",to:"/test/cli/common-pitfalls/"}],text:"CLI & Usage",to:"/test/cli/"},{items:[{text:"__isolate",to:"/test/test-isolation/#isolate"},{text:"Worker reuse",to:"/test/test-isolation/#worker-reuse"}],text:"Test Isolation",to:"/test/test-isolation/"},{text:"Error Codes",to:"/test/error-codes/"},{text:"Error Codes Quick Look",to:"/test/error-codes-quicklook/"},{text:"Changelog",to:"/test/changelog/"}],nospy:{show:!1},pageClass:{},pages:{"/test/404/":{description:"404 - not found.",title:"404 - not found"}},root:"/test/",theme:"dark",title:"@magic/test",url:"/test/"},url:window.location.pathname,hash:window.location.hash.substr(1)},subscriptions:e=>[[Z,Q.pop]],view:e=>{let t=ee[e.url]?e.url:"/test/404/",s=ee[t],r=e.pages&&e.pages[t];return r&&Object.keys(r).forEach(t=>{e[t]=r[t]}),e.url=t,(({page:e,state:t},s)=>j({id:"Magic",class:t.pageClass},S({class:{Wrapper:!0}},[((e={},t=[])=>{let{logo:s,menu:r,logotext:o,hash:a,url:i}=e;if(s||r||o)return M({class:"Header"},[K({to:"/",class:"Logo"},[B({viewBox:"0 0 512 444"},[W({d:"M512 444L256 0 0 444z",fill:"#663695"}),E({cx:"256",cy:"294",r:"130",fill:"#fff"}),E({cx:"256",cy:"281",r:"40",fill:"#663695"}),W({d:"M256 350v44m24-44l1 13c1 27 29 27 29-7m-160-72s46-47 106-47c59 0 106 47 106 47s-47 43-106 43c-60 0-106-43-106-43zm65-75a134 134 0 0189 2",class:"stroke"}),W({d:"M256 81v53m184 270l-43-29M72 404l43-29",class:"stroke white"})])]),o&&L(o),r&&((e={})=>{let{collapse:t=!0,menu:s,hash:r}=e,{class:o="",url:a}=e;return o.includes("Menu")||(o=`Menu ${o}`.trim()),r&&a&&!a.endsWith(r)&&(a+=`#${r}`),G({className:o},z((s??[]).map(e=>X({...e,url:a,collapse:t}))))})({url:i,hash:a,menu:r}),t])})(t),S({class:"Page",id:"page"},e(t)),((e=[])=>_({class:"Footer"},[S({class:"Container"},[S({class:"Credits"},["made with a few bits of ",K({to:"https://magic.github.io/",target:"_blank",rel:"noopener"},"magic")]),e])]))(),s])))({page:s,state:e},[((e={})=>B({class:"LightSwitch icon",onclick:Q.changeTheme,height:25,width:25,viewBox:"0 0 352 460"},[W({d:"M149 48C96 48 48 95 47 143c-1 13 19 17 20 0-1-35 48-75 83-75 15 0 12-22-1-20z"}),W({d:"M176 0C74 0 0 83 0 176c9 91 84 118 100 204h20c-16-92-97-138-100-204C22 70 105 21 176 20zM95 400c2 68 20 48 40 60h82c20-12 38 8 40-60z"}),W({d:"M175 0c102 0 177 83 177 176-9 91-86 118-102 204h-20c16-92 99-138 102-204-2-106-86-155-157-156z"})]))(e),(({nospy:e={},cookies:t=[]})=>{let{show:s,title:r="Privacy Notice",content:o="This app neither saves, collects, nor shares any data about you.",buttonText:a="Awesome!"}=e;return s?S({class:"NoSpy"},[S({class:"Background",onclick:Q.nospy.toggle}),S({class:"Container"},[r&&I(r),o&&L(o),D({onclick:Q.nospy.toggle,value:a,type:"button"})])]):S({class:"NoSpy"},B({class:"icon",onclick:Q.nospy.toggle,width:"25",height:"25",viewBox:"0 0 512 512"},[C({},[W({d:`
M507,208c-1-7-7-12-14-13c-7-1-13,3-16,9
c-5,11-16,19-29,19c-14,0-26-10-30-23c-2-8-11-13-19-11
C393,191,389,192,384,192c-35-0-64-29-64-64c0-5,1-9,2-14
c2-8-3-16-11-19C297,90,288,78,288,64c-0-13,8-24,19-29
c6-3,10-9,9-16c-1-7-6-12-13-14C288,2,272,0,256,0
C115,0,0,115,0,256c0,141,115,256,256,256c141-0,256-115,256-256
C512,239,510,224,507,209z M414,414C374,455,318,480,256,480s-118-25-158-66
C57,374,32,318,32,256S57,138,98,98C138,57,194,32,256,32c3,0,6,0,9,0
C259,42,256,52,256,64c0,24,13,44,33,55C288,122,288,125,288,128
c0,53,43,96,96,96c3,0,6-0,8-0C403,242,424,256,448,256
c11-0,22-3,32-8c0,3,0,6,0,9C480,318,455,374,414,414z
`}),E({cx:"192",cy:"128",r:"32"}),E({cx:"128",cy:"256",r:"32"}),E({cx:"288",cy:"384",r:"32"}),E({cx:"272",cy:"272",r:"16"}),E({cx:"400",cy:"336",r:"16"}),E({cx:"176",cy:"368",r:"16"})])]))})(e)])},node:document.getElementById("Magic")})};__MAGIC__();