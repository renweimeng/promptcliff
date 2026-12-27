export const css = `
:root{color-scheme:dark;--base:#0c0f13;--panel:#13171d;--sub:#181d24;--line:#293038;--soft:#20262e;--muted:#9ba6b5;--ink:#f5f7f9;--green:#68dfb3;--red:#ff796e;--yellow:#f1bc60;--blue:#839fff;--mono:ui-monospace,"SFMono-Regular",Consolas,"Liberation Mono",monospace}
*{box-sizing:border-box}
body{margin:0;background:var(--base);color:var(--ink);font:14px/1.48 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
button,select{font:inherit;color:inherit;cursor:pointer;border:1px solid #343e49;background:#1c222a;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:8px 13px;font-weight:550;white-space:nowrap;transition:background .12s,border-color .12s}
button:hover,select:hover{background:#27313c;border-color:#536171}
button:focus-visible,select:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--green);outline-offset:3px}
button:disabled{cursor:default;opacity:.42}
[hidden]{display:none!important}
svg{display:block}button svg,.ic{height:16px;width:16px;flex-shrink:0}
h1,h2,h3,p{margin:0}h1{font-size:29px;letter-spacing:-1px;line-height:1.24}h2{font-size:17px;letter-spacing:-.38px;font-weight:630}h3{font-size:14px;font-weight:600}
b,strong{font-weight:650}small,.small{font-size:12px;color:var(--muted)}.mono{font-family:var(--mono)}
.subtle{color:var(--muted)}.positive{color:var(--green)}.negative{color:var(--red)}.neutral{color:#b0c3f6}
.wrap{max-width:1536px;margin:auto;padding:0 clamp(20px,3.3vw,56px)}
header{border-bottom:1px solid #232931;background:#0f1217}
.row,.spread,.brand,.tags{display:flex;align-items:center;gap:10px;min-width:0}.spread{justify-content:space-between}.tags{gap:16px;flex-wrap:wrap}
nav{min-height:65px}.brand{font-weight:700;letter-spacing:-1.1px;font-size:23px}.brand svg{width:34px;height:29px}
.divider{height:19px;width:1px;background:var(--line);margin:0 9px}
.privacy{font-size:13px;color:var(--muted);margin-right:11px;display:inline-flex;align-items:center;gap:7px}
.primary{background:#70e2b7;color:#062b20;border-color:#70e2b7}.primary:hover{background:#a0f3d3;border-color:#a0f3d3}
.intro{margin:28px 0 20px}.intro .tags{justify-content:flex-end}.pill{border:1px solid #35414b;padding:3px 9px;font:11px/1.45 var(--mono);text-transform:uppercase;border-radius:5px;color:#b6c0cb;letter-spacing:.35px}
.panel,.kpi{background:var(--panel);border:1px solid var(--line);border-radius:13px;min-width:0}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.kpi{padding:18px 20px 17px;position:relative;overflow:hidden}.kpi .title{font-size:13px;font-weight:550;color:#bac4d1;display:flex;align-items:center;gap:8px}
.kpi .value{font-size:32px;font-weight:640;letter-spacing:-1.3px;margin:7px 0 3px;display:flex;gap:8px;align-items:baseline;line-height:1.27}
.value .minor{color:#aab5c2;font-size:15px;font-weight:450;letter-spacing:0}.kpi small{display:block;line-height:1.5}
.kpi.alert{background:linear-gradient(115deg,#211a20,#17181f);border-color:#4a3034}.alert .ic{color:var(--red)}
.kpi .stripe{position:absolute;bottom:0;left:0;right:0;height:3px;background:var(--soft)}
.stripe div{background:var(--green);height:100%}
.main{margin-top:18px;display:grid;grid-template-columns:minmax(0,1fr) 365px;gap:16px;align-items:stretch}
.graph{padding:20px 22px 15px;display:flex;flex-direction:column}.graph-head{flex-wrap:wrap}.graph-head select{max-width:100%;min-width:0;color:#e3e8f0;font-size:13px;padding:7px 28px 7px 11px;background-color:#1b2129}
.legend{display:flex;gap:9px 17px;flex-wrap:wrap;align-items:center;margin:19px 0 14px;font-size:12px;color:#b7c2cd}
.legend span,.key{display:inline-flex;align-items:center;gap:6px}
.dot{display:inline-block;width:9px;height:9px;border-radius:2px;flex:none}
.plot{width:100%;position:relative;flex:1;min-height:298px;outline-offset:3px}
.plot>svg{width:100%;height:100%;position:absolute;inset:0;overflow:visible;touch-action:pan-y}
.plot text{font:11px var(--mono);fill:#99a7b8}
.plot .pin{font:bold 11px var(--mono);letter-spacing:-.1px}
.plot [data-i]{cursor:pointer}
.tooltip{position:absolute;pointer-events:none;padding:9px 12px;border:1px solid #404953;background:#0b0e12f5;box-shadow:0 8px 24px #0005;color:#e7edf4;border-radius:6px;font:12px/1.6 var(--mono);z-index:2;min-width:154px}
.graph-foot{border-top:1px solid var(--line);padding-top:14px;margin-top:12px;flex-wrap:wrap;gap:10px;font-size:12px;color:#adbac9}
.smallbtn{padding:5px 9px;font-size:12px}.iconbtn{width:30px;height:30px;padding:0}
.diagnosis{padding:21px 21px 18px}.cap{font:11px/1.5 var(--mono);color:#9ca9ba;text-transform:uppercase;letter-spacing:1.15px}
.tag{display:inline-flex;gap:6px;align-items:center;border-radius:5px;padding:4px 8px;font-size:12px;font-weight:600;background:#242c3e;color:#b9c9fa}
.tag.unexpected{background:#382328;color:#ff9389}.tag.uncertain{background:#3b3124;color:#f1c879}.tag.normal{background:#19342c;color:var(--green)}
.hero{font-size:37px;letter-spacing:-1.6px;font-weight:650;line-height:1.1;margin:20px 0 4px}.comparison{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;margin:15px 0 13px;border-block:1px solid var(--line);padding:14px 0}
.comparison strong{font-size:19px;letter-spacing:-.5px;display:block;margin:2px 0}.comparison div:last-child{text-align:right}.comparison .arrow{font-size:19px;color:#748295}
.diagnosis .explain{font-size:13px;color:#bac4d1;margin-top:9px}.diagnosis .evidence{font-size:13px;display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap;align-items:center;margin:12px 0 4px}
.diagnosis .evidence span{overflow-wrap:anywhere}.action{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}
.action .row{margin-top:10px;flex-wrap:wrap}.action button{font-size:12px;min-width:0;padding:8px 10px}
.lower{margin:16px 0;display:grid;grid-template-columns:minmax(0,1.22fr) minmax(0,1fr);gap:16px}.lower .panel{padding:18px 21px}
#flame{display:flex;flex-direction:column;gap:4px;margin:19px 0 10px;min-width:0}.flameRow{display:flex;gap:2px;width:100%;overflow:hidden;border-radius:4px}.flameRow button{padding:0;justify-content:flex-start;display:block;text-align:left;min-width:0;height:35px;line-height:35px;border:none;border-radius:2px;font-size:12px;text-indent:8px;overflow:hidden;text-overflow:ellipsis;font-weight:600;color:#0c1718;white-space:nowrap}
.flameRow button{ text-overflow:clip }.flameRow button:hover{filter:brightness(1.18)}.flameRow button:focus-visible{outline-offset:-3px;outline-color:white}
#evidence{min-height:36px;overflow-wrap:anywhere}.events{max-height:211px;overflow:auto;margin-top:11px;scrollbar-width:thin}
.event{display:grid;white-space:normal;grid-template-columns:1.55fr 1fr 1fr 17px;width:100%;border-radius:0;background:transparent;border:none;border-top:1px solid var(--soft);padding:11px 3px;gap:8px;font-size:12px;text-align:left}
.event:hover,.event.active{background:#1c232c}.event span:nth-child(3){text-align:right}.event .ic{color:var(--muted)}
#scan summary{cursor:pointer;color:#b3c2d0;width:fit-content;font-weight:600}
#notes{margin:7px 0;max-width:85ch}footer{display:flex;justify-content:space-between;gap:8px 18px;flex-wrap:wrap;color:#909eac;font-size:12px;margin:22px 0 34px;line-height:1.85}
dialog{background:#151b22;border:1px solid #39434e;border-radius:15px;color:var(--ink);padding:21px;max-width:min(96vw,1050px);max-height:94vh;box-shadow:0 30px 90px #0007}
dialog::backdrop{background:#020407c9;backdrop-filter:blur(4px)}.share h2{line-height:26px}.share{max-width:1242px;margin:34px auto;padding:0 20px}.art{border:1px solid #333c45;border-radius:10px;overflow:hidden;margin:17px 0}.art>svg{width:100%;height:auto}
#config pre{max-height:50vh;overflow:auto;max-width:75vw;background:#0d1116;border:1px solid #29333d;border-radius:8px;padding:14px;font:13px/1.6 var(--mono)}
#config{width:min(580px,94vw)}.sharefoot,.export{flex-wrap:wrap}#toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);border-radius:8px;padding:12px 18px;background:#def9ea;color:#0c261c;font-size:13px;font-weight:bold;z-index:20}
.hot{padding:14px 20px}.hot summary{font-weight:600;cursor:pointer}.hot .pill{margin-left:7px}.hot .event span{overflow:hidden;text-overflow:ellipsis}
.blank{padding:36px 20px;line-height:1.8}
@media(min-width:1500px){.main{grid-template-columns:minmax(0,1fr) 395px}.plot{min-height:325px}}
@media(max-width:1180px){.kpi{padding:15px}.kpis{gap:10px}.kpi .value{font-size:28px}.main{grid-template-columns:minmax(0,1fr) 330px}.graph,.diagnosis{padding:16px}.lower{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
@media(max-width:980px){.kpis{grid-template-columns:1fr 1fr}.main,.lower{grid-template-columns:minmax(0,1fr)}.plot{min-height:295px}.intro{align-items:flex-start;flex-direction:column}.intro .tags{justify-content:start}.comparison{grid-template-columns:1fr auto 1fr}.diagnosis .hero{font-size:32px}.lower .panel{padding:16px}}
@media(max-width:370px){nav #share{font-size:12px;padding:8px 9px;gap:5px}nav #share svg{display:none}nav.spread{gap:6px}}
@media(max-width:620px){.wrap{padding:0 13px}.desktop{display:none}.brand{font-size:20px;gap:6px}.brand svg{width:28px}.privacy{margin:0}.intro{margin:21px 0 14px}.intro h1{font-size:24px}.intro .tags{font-size:12px;gap:6px}.kpi{padding:12px 11px}.kpi .title{font-size:12px;gap:6px;line-height:1.3}.kpi .title svg{display:none}.kpi .value{font-size:24px;gap:4px;flex-wrap:wrap;letter-spacing:-.8px}.kpi .value .minor{font-size:12px}.kpi small{font-size:11px}.main,.lower{margin-top:12px;gap:12px}
.graph,.diagnosis{padding:14px}.graph-head select{width:100%;font-size:12px;padding-right:6px}.legend{gap:6px 12px;font-size:11px;margin:14px 0}.plot{min-height:254px}
.graph-foot .tags{gap:9px}.graph-foot{font-size:11px}.tags{gap:10px}.event{font-size:11px;gap:4px;grid-template-columns:1.35fr 1fr .9fr 14px}.tag{font-size:11px}.lower .spread{flex-wrap:wrap}.action button{padding:9px}.share{margin:20px auto;padding:0 12px}dialog{padding:14px}.sharefoot{align-items:start;flex-direction:column}
}
`
