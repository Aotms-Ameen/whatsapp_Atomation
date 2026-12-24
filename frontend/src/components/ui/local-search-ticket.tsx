"use client";

import * as React from "react";

const searches = [
  { name: "Librairie", query: "librairie près de moi", route: "M150 246L199 232L285 217L330 207", x: 330, y: 207 },
  { name: "Fleuriste", query: "fleuriste à proximité", route: "M175 303L187 295L277 267L285 217", x: 285, y: 217 },
  { name: "Café", query: "café dans le quartier", route: "M150 246L199 232L187 295L251 275", x: 251, y: 275 },
];
const duration = 4450;
const paper = "var(--rl-ticket-paper)", ink = "var(--rl-ticket-ink)", orange = "#FF6600";
const css = `
.rl-ticket{--rl-ticket-paper:#FFF9E8;--rl-ticket-ink:#0B0B0A;background:var(--rl-ticket-paper);color:var(--rl-ticket-ink);width:100%;font:16px Arial,sans-serif}
@media(prefers-color-scheme:dark){.rl-ticket{--rl-ticket-paper:#0B0B0A;--rl-ticket-ink:#FFF9E8}}
:is(.dark,[data-theme="dark"]) .rl-ticket{--rl-ticket-paper:#0B0B0A;--rl-ticket-ink:#FFF9E8}
:is(.light,[data-theme="light"]) .rl-ticket{--rl-ticket-paper:#FFF9E8;--rl-ticket-ink:#0B0B0A}
.rl-ticket *{box-sizing:border-box}
.rl-ticket-inner{width:min(100%,650px);margin:auto;padding:clamp(20px,5vw,42px) 20px 20px}
.rl-ticket-head,.rl-ticket-controls,.rl-ticket-brand{display:flex;align-items:center}
.rl-ticket-head{justify-content:space-between;gap:12px;border-bottom:1px solid;padding-bottom:12px;font:10px ui-monospace,"Courier New",monospace;letter-spacing:.16em;text-transform:uppercase}
.rl-ticket-brand{gap:9px}.rl-ticket-mark{height:16px;width:16px;flex:none;border-radius:50%;background:currentColor;position:relative}
.rl-ticket-mark:after{content:"";position:absolute;inset:6px -1px;background:var(--rl-ticket-paper);transform:rotate(-38deg)}
.rl-ticket-stage{display:block;width:100%;height:auto;font-family:ui-monospace,"Courier New",monospace;fill:var(--rl-ticket-ink)}
.rl-ticket-stage :is(path,rect,circle){stroke-linecap:round;stroke-linejoin:round}
.rl-ticket-controls{justify-content:center;gap:12px;flex-wrap:wrap}
.rl-ticket-controls button{background:var(--rl-ticket-paper);color:var(--rl-ticket-ink);border:1px solid var(--rl-ticket-ink);padding:9px 14px;border-radius:30px;font:12px ui-monospace,"Courier New",monospace;cursor:pointer}
.rl-ticket-controls button[aria-pressed=true]{background:var(--rl-ticket-ink);color:var(--rl-ticket-paper)}
.rl-ticket-controls button:is(:hover,:focus-visible){outline:2px solid #FF6600;outline-offset:3px}
.rl-ticket-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
`;
const outline = "M126 112h308v225" + "l-7-4-7 4".repeat(22) + "z";

export default function LocalSearchTicket() {
  const id = React.useId();
  const stage = React.useRef<SVGSVGElement>(null);
  const [selection, select] = React.useState({ index: 0, run: 0 });
  const [time, setTime] = React.useState(duration);
  const item = searches[selection.index];

  React.useEffect(() => {
    if (!stage.current) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false, elapsed = 0, frame = 0, last: number | null = null;
    function tick(now: number) {
      if (last !== null) elapsed = Math.min(duration, elapsed + now - last);
      last = now;
      setTime(elapsed);
      if (elapsed < duration) frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      last = null;
      if (motion.matches) elapsed = duration;
      setTime(elapsed);
      if (visible && !document.hidden && elapsed < duration) frame = requestAnimationFrame(tick);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > 0;
      sync();
    }, {threshold:[0,.001]});
    observer.observe(stage.current);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [selection]);

  const progress = (start: number, span: number) => Math.max(0, Math.min(1, (time-start)/span));
  const ease = (n: number) => 1 - (1-n)**3;
  const typed = item.query.slice(0, Math.floor(item.query.length * progress(0,1150)));
  const feed = progress(1350,1400), cut = progress(3800,260), pin = ease(progress(3300,290));
  const status = time<1150?"SAISIE":time<2750?"IMPRESSION":time<3800?"LOCALISATION":time<4230?"DÉCOUPE":"BILLET PRÊT";
  return <div className="rl-ticket"><style>{css}</style><div className="rl-ticket-inner">
    <div className="rl-ticket-head"><span className="rl-ticket-brand"><i className="rl-ticket-mark"/>Residual Labs</span><span>Référencement local</span></div>
    <svg ref={stage} className="rl-ticket-stage" viewBox="0 0 560 430" width="560" height="430" role="img" aria-label="Une machine imprime le résultat d’une recherche locale sur un billet cartographique.">
      <defs>
        <clipPath id={id+"exit"}><path d="M102 119h356v278H102z"/></clipPath>
        <clipPath id={id+"map"}><rect x="149" y="190" width="262" height="114" rx="3"/></clipPath>
        <pattern id={id+"hatch"} width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5l5-5" fill="none" stroke={ink} strokeWidth=".65"/></pattern>
      </defs>
      <g clipPath={`url(#${id}exit)`}><g transform={`translate(0 ${-222*(1-feed)+19*ease(progress(4060,330))})`}>
        <path d={outline} fill={paper} stroke={ink}/>
        <text x="149" y="144" fontSize="9" letterSpacing="2">RÉSULTAT LOCAL</text>
        <text x="148" y="177" style={{font:"bold 27px Georgia,serif",letterSpacing:"-1px"}}>{item.name}</text>
        <g clipPath={`url(#${id}map)`}>
          <rect x="149" y="190" width="262" height="114" fill={ink}/>
          <g fill={paper} stroke={paper} strokeWidth="1">
            <path d="M145 184h65l-13 41-53 15zM219 183h67l-4 30-75 12zM297 183h52l9 13-65 15zM365 182h54v9l-47 10z"/>
            <path d="M145 252l47-13-12 73h-35zM204 237l74-13-7 39-75 23zM291 222l71-16 20 31-97 23zM375 204l42-10v34l-25 6z"/>
            <path d="M194 299l77-25-3 39h-77zM282 272l103-25 26 43-55 22h-77zM398 244l22-6v40z"/>
          </g>
          <path d="M155 195h45l-8 22-37 10zM302 228l43-10 8 12-54 15z" fill={`url(#${id}hatch)`}/>
          <path d={item.route} fill="none" stroke={orange} strokeWidth="3.5" pathLength="1" strokeDasharray="1" strokeDashoffset={1-progress(2600,780)}/>
        </g>
          <g opacity={pin} transform={`translate(${item.x} ${item.y-12*(1-pin)})`}>
            <path d="M0 0s-10-10-10-17a10 10 0 0 1 20 0C10-10 0 0 0 0z" fill={orange} stroke={ink} strokeWidth="1.5"/><circle cy="-17" r="3.2" fill={ink}/>
          </g>
        <text x="149" y="321" fontSize="8" letterSpacing="1.5">PLAN DE QUARTIER</text>
        <path d="M380 316h29m-5-3 5 3-5 3" fill="none" stroke={ink}/>
      </g></g>
      <g fill={paper} stroke={ink} strokeWidth="1.5">
        <path d="M82 52l17-15h362l17 15v60l-11 9H93l-11-9z"/>
        <rect x="82" y="52" width="396" height="59" rx="5"/>
        <rect x="101" y="64" width="310" height="32" rx="3" fill={ink}/>
        <circle cx="445" cy="81" r="12"/><circle cx="445" cy="81" r="6" fill={time>=1150?orange:paper}/>
        <path d="M121 119h318" strokeWidth="4"/>
      </g>
      <text x="114" y="85" fill={paper} fontSize="16" letterSpacing="-.6">{typed}<tspan fill={orange} opacity={time<1250?1:0}>▌</tspan></text>
      <path transform={`translate(${122+cut*298} 0)`} opacity={cut>0&&cut<1?1:0} d="M0 118h12" stroke={orange} strokeWidth="3"/>
      <text x="280" y="396" textAnchor="middle" fontSize="9" letterSpacing="2">{status}</text>
    </svg>
    <div className="rl-ticket-controls" role="group" aria-label="Choisir une recherche">
      {searches.map(({name},index)=><button key={name} type="button" aria-pressed={selection.index===index}
        onClick={()=>select(previous=>({index,run:previous.run+1}))}>{name}</button>)}
    </div>
    <span className="rl-ticket-sr" aria-live="polite">{time===duration?"Billet prêt pour la recherche « "+item.query+" ».":""}</span>
  </div></div>;
}
