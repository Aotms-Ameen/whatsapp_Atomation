"use client"

import * as React from "react"
import {
  Cloud,
  Database,
  FileText,
  Handshake,
  Layers,
  Network,
  Pencil,
  Search,
  Settings,
} from "lucide-react"

function ChartNoAxesColumn() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    >
      <path d="M3 15h3v6H3zM10.5 9h3v12h-3zM18 3h3v18h-3z" />
    </svg>
  )
}

function Megaphone() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d="M7 8Q12 7 17 3V18Q12 14 7 15H4A3 3 0 0 1 1 12V11A3 3 0 0 1 4 8ZM7 8V15M4 15V20Q4 21 5 21H8L7 15M20 8L22 6M21 11H24M20 14L22 16" />
    </svg>
  )
}

function Core() {
  return (
    <svg
      viewBox="0 0 132 132"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M46 12C57 -2 73 -6 92 21M46 12C31 9 18 20 14 32C9 48 20 63 38 80C51 92 56 96 60 106C38 106 18 102 7 87C-4 73 3 54 15 53" />
      <path d="M19 60C38 46 51 30 72 24C99 16 119 25 121 42C123 60 113 77 96 90C76 106 48 122 28 116C18 113 12 102 8 88" />
      <path d="M29 52C31 32 40 18 48 10M46 12C63 17 74 28 91 45C111 64 125 84 118 98C113 110 101 113 90 111" />
      <path d="M39 104C45 121 55 131 66 131C82 131 98 106 102 85M30 116C39 126 50 128 60 129M73 129C90 129 107 118 114 104M118 98C134 81 135 52 121 42M121 42C118 22 98 4 75 4M54 4C42 4 29 11 23 18M14 32C5 42 1 55 3 65" />
    </svg>
  )
}

function OpenAI() {
  return (
    <svg
      viewBox="0 0 60 60"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.55"
      strokeLinejoin="round"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <path
          key={i}
          transform={`rotate(${60 * i} 30 30)`}
          d="M30 38.78 14.8 30V16A13 13 0 0 1 38.5 8.6"
        />
      ))}
    </svg>
  )
}

function Claude() {
  return (
    <svg viewBox="0 0 60 60" fill="#df734c">
      {Array.from({ length: 14 }, (_, i) => (
        <path
          key={i}
          transform={`rotate(${i * 25.715 + (i % 3) * 2} 30 30)`}
          d={
            i % 2
              ? "M28 31 27 7Q29 2 33 5L31 31Z"
              : "M28 31 28 2Q29 0 32 2L32 31Z"
          }
        />
      ))}
    </svg>
  )
}

function Gemini() {
  const id = React.useId()
  return (
    <svg viewBox="0 0 60 60">
      <defs>
        <linearGradient id={id} x1=".15" y1=".8" x2=".91" y2=".18">
          <stop stopColor="#159bff" />
          <stop offset=".36" stopColor="#4787ff" />
          <stop offset=".7" stopColor="#ae73e0" />
          <stop offset="1" stopColor="#f087ba" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M30 0Q34 26 60 30Q34 34 30 60Q26 34 0 30Q26 26 30 0"
      />
    </svg>
  )
}

function DeepSeek() {
  return (
    <svg viewBox="0 0 64 64" fill="#576bff">
      <path
        fillRule="evenodd"
        d="M63 14c-3 4-8 5-12 3-3-1-5-3-7-6-2 6 1 12 5 15-2 2-5 2-7 0L29 15l5-3c-5-1-10 1-13 2C9 13 1 22 1 34c0 13 10 23 25 23 5 0 9-1 12-3-5-1-7-4-10-8-5-1-7-1-10-1 3 2 4 4 5 7C12 49 4 39 5 29c10-3 19 2 25 12 6 11 13 15 23 11l-5-5c6-5 8-13 6-19 6-2 10-7 9-14ZM35 31c4-3 9 0 9 7h-3c-1-4-3-6-6-7Z"
      />
    </svg>
  )
}

function Meta() {
  const id = React.useId()
  return (
    <svg viewBox="0 0 64 64" fill="none">
      <defs>
        <linearGradient id={id} x1="0" x2=".2" y1="0" y2="1">
          <stop stopColor="#0055ff" />
          <stop offset="1" stopColor="#008cff" />
        </linearGradient>
      </defs>
      <path
        d="M32 27C26 18 23 15 18 15C9 15 4 29 4 39C4 46 7 50 12 50C19 50 23 42 32 27C38 17 42 15 46 15C55 15 60 29 60 39C60 46 57 50 52 50C45 50 41 42 32 27Z"
        stroke={`url(#${id})`}
        strokeWidth="6.1"
      />
    </svg>
  )
}

// Positions on the 930-unit artboard, relative to the centre.
const nodes = [
  ["OpenAI", OpenAI, 0, -190],
  ["Claude", Claude, 171, -71],
  ["Gemini", Gemini, 119, 129],
  ["DeepSeek", DeepSeek, -120, 129],
  ["Meta", Meta, -171, -71],
  ["Search", Search, -173, -260],
  ["Marketing", Megaphone, 173, -260],
  ["Writing", Pencil, 305, 0],
  ["Analytics", ChartNoAxesColumn, 173, 249],
  ["Settings", Settings, -173, 249],
  ["Partnerships", Handshake, -305, 0],
  ["Database", Database, 0, -400],
  ["Documents", FileText, 381, -127],
  ["Workflows", Network, 246, 323],
  ["Cloud", Cloud, -247, 323],
  ["Layers", Layers, -381, -127],
] as const

export type OrbitName = (typeof nodes)[number][0]
export type AiOrchestrationOrbitProps = {
  className?: string
  accent?: string
  animated?: boolean
  speed?: number
  showConnections?: boolean
  showLabels?: boolean
  /** Replace any default mark with a React element, using a full-size SVG for best results. */
  icons?: Partial<Record<OrbitName | "Core", React.ReactNode>>
  /** Override display labels for any node (e.g. show "WhatsApp" or "Google Sheets"). */
  labels?: Partial<Record<OrbitName, string>>
  onSelect?: (name: OrbitName | null) => void
}

const css = `
.aio-orbit{container-type:inline-size;width:100%;position:relative;isolation:isolate;--aio-paper:#fff;--aio-ink:#09090b;--aio-thread:#b4b8c8;--aio-knot:#1b1d38;--aio-shadow:35 27 44;--aio-tone:var(--aio-accent,#7778ff)}
:where(.dark,[data-theme="dark"]) .aio-orbit{--aio-paper:#24242e;--aio-ink:#f7f7fd;--aio-thread:#52566c;--aio-knot:#e1e3ff;--aio-shadow:0 0 0}
.aio-orbit .aio-plane{position:relative;width:100%;aspect-ratio:1;color:var(--aio-ink)}
.aio-orbit .aio-plane svg{display:block;width:100%;height:100%;overflow:visible}
.aio-orbit .aio-paths{position:absolute;inset:0;pointer-events:none}
.aio-orbit .aio-spin{transform-origin:465px 465px;animation:aio-revolve var(--aio-period) linear infinite}
.aio-orbit .aio-back{animation-direction:reverse;animation-duration:calc(var(--aio-period) * .76)}
.aio-orbit .aio-dots{fill:var(--aio-tone);filter:drop-shadow(0 2px 6px var(--aio-tone))}
.aio-orbit .aio-node{position:absolute;box-sizing:border-box;display:grid;place-items:center;aspect-ratio:1;margin:0;padding:0;border:0;border-radius:50%;cursor:pointer;transform:translate(-50%,-50%);color:inherit;background:var(--aio-paper);box-shadow:0 .95cqw 2.4cqw rgb(var(--aio-shadow)/.17),inset 0 -.2cqw .7cqw rgb(var(--aio-shadow)/.02);transition:box-shadow .22s,transform .22s;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.aio-orbit .aio-node:focus-visible{outline:2px solid var(--aio-tone);outline-offset:4px}
.aio-orbit .aio-mark{width:57%;aspect-ratio:1;display:grid;place-items:center;pointer-events:none}
.aio-orbit .aio-model .aio-mark{width:59%}
.aio-orbit .aio-core{color:var(--aio-knot);box-shadow:0 .95cqw 3.2cqw rgb(var(--aio-shadow)/.19);background:radial-gradient(circle at 50% 54%,color-mix(in srgb,var(--aio-tone) 47%,var(--aio-paper)),color-mix(in srgb,var(--aio-tone) 12%,var(--aio-paper)) 42%,var(--aio-paper) 73%)}
.aio-orbit .aio-core .aio-mark{width:69%;animation:aio-breathe 7s ease-in-out infinite}
.aio-orbit .aio-plane[data-still] :is(.aio-spin,.aio-core .aio-mark){animation-play-state:paused}
.aio-orbit .aio-node[data-lit]{transform:translate(-50%,-50%) scale(1.07);box-shadow:0 0 0 .2cqw var(--aio-tone),0 1cqw 3cqw color-mix(in srgb,var(--aio-tone) 35%,transparent)}
.aio-orbit .aio-node[data-lit],.aio-orbit .aio-node:focus-visible{z-index:2}
.aio-orbit .aio-label{position:absolute;left:50%;top:calc(100% + .85cqw);transform:translateX(-50%);padding:.36em .72em;border-radius:1em;background:var(--aio-ink);color:var(--aio-paper);font:500 clamp(10px,1.62cqw,15px)/1.3 system-ui,sans-serif;white-space:nowrap;pointer-events:none}
.aio-orbit .aio-label[data-side="left"]{left:auto;right:0;transform:none}
.aio-orbit .aio-label[data-side="right"]{left:0;transform:none}
@keyframes aio-revolve{to{transform:rotate(360deg)}}
@keyframes aio-breathe{50%{transform:scale(.95) rotate(7deg)}}
@media(prefers-reduced-motion:reduce){.aio-orbit .aio-plane :is(.aio-spin,.aio-core .aio-mark){animation:none}.aio-orbit .aio-node{transition:none}}
`

export function AiOrchestrationOrbit({
  className = "",
  accent = "#7778ff",
  animated = true,
  speed = 1,
  showConnections = true,
  showLabels = true,
  icons,
  labels,
  onSelect,
}: AiOrchestrationOrbitProps) {
  const [selected, select] = React.useState<OrbitName | null>(null)
  const [hover, highlight] = React.useState<OrbitName | null>(null)
  const [paused, pause] = React.useState(false)
  const [coreHover, setCoreHover] = React.useState(false)
  const active = hover ?? selected
  const target = nodes.find(([name]) => name === active)
  const [reduced, setReduced] = React.useState(false)
  React.useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sync = () => setReduced(media.matches)
    sync()
    media.addEventListener("change", sync)
    return () => media.removeEventListener("change", sync)
  }, [])
  const canAnimate = animated && speed > 0 && !reduced
  const toggle = (name: OrbitName | null) => {
    select(name)
    onSelect?.(name)
  }
  const playback = paused ? "Resume motion" : "Pause motion"
  return (
    <div
      role="group"
      aria-label="AI orchestration"
      className={`aio-orbit ${className}`}
      style={
        {
          "--aio-accent": accent,
          "--aio-period": `${64 / (speed > 0 ? speed : 1)}s`,
        } as React.CSSProperties
      }
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          highlight(null)
          toggle(null)
          setCoreHover(false)
        }
      }}
    >
      <style>{css}</style>
      <div
        className="aio-plane"
        data-still={!canAnimate || paused ? "" : undefined}
        onClick={(e) => {
          if (e.target === e.currentTarget) toggle(null)
        }}
      >
        <svg
          viewBox="0 0 930 930"
          aria-hidden="true"
          className="aio-paths"
          fill="none"
          stroke="var(--aio-thread)"
          strokeWidth="1.35"
        >
          <ellipse cx="465" cy="466" rx="399" ry="401" />
          <circle cx="465" cy="465" r="306" />
          <circle cx="465" cy="465" r="190" />
          {showConnections && (
            <g
              transform="translate(465 465)"
              strokeDasharray="9 7"
              opacity=".84"
              strokeWidth="1.25"
            >
              <path d="M0 -400V190M-381 -127L0 0L381 -127M-173 -260L-120 -180M173 -260L120 -180M-247 323L-173 249L-120 129L0 0L119 129L173 249L246 323" />
              {target && (
                <path
                  d={`M0 0L${target[2]} ${target[3]}`}
                  stroke="var(--aio-tone)"
                  strokeWidth="2.8"
                />
              )}
            </g>
          )}
          <g className="aio-dots" stroke="none">
            <g className="aio-spin">
              {[26, 113, 251, 313].map((deg) => (
                <circle
                  key={deg}
                  cx="465"
                  cy="65"
                  r="4.8"
                  transform={`rotate(${deg} 465 465)`}
                />
              ))}
            </g>
            <g className="aio-spin aio-back">
              <circle cx="471" cy="771" r="4.8" />
            </g>
          </g>
        </svg>
        <button
          type="button"
          className="aio-node aio-core"
          style={{
            width: "20.5%",
            left: "50%",
            top: "50%",
            cursor: canAnimate ? "pointer" : "default",
          }}
          disabled={!canAnimate}
          aria-label={canAnimate ? playback : "AI orchestration hub"}
          onClick={() => pause(!paused)}
          onMouseMove={() => setCoreHover(true)}
          onMouseLeave={() => setCoreHover(false)}
          onFocus={() => setCoreHover(true)}
          onBlur={() => setCoreHover(false)}
        >
          <span className="aio-mark" aria-hidden="true">
            {icons?.Core ?? <Core />}
          </span>
          {canAnimate && showLabels && coreHover && (
            <span className="aio-label" aria-hidden="true">
              {playback}
            </span>
          )}
        </button>
        {nodes.map(([name, Icon, x, y], index) => {
          const model = index < 5
          const lit = active === name
          const displayName = labels?.[name] ?? name
          return (
            <button
              key={name}
              type="button"
              aria-label={displayName}
              aria-pressed={selected === name}
              className={`aio-node ${model ? "aio-model" : ""}`}
              data-lit={lit ? "" : undefined}
              style={{
                width: model ? "10.75%" : "8.18%",
                left: `${50 + x / 9.3}%`,
                top: `${50 + y / 9.3}%`,
              }}
              onPointerEnter={(e) => {
                if (e.pointerType !== "touch") highlight(name)
              }}
              onPointerLeave={() => highlight(null)}
              onFocus={(e) => {
                if (e.target.matches(":focus-visible")) highlight(name)
              }}
              onBlur={() => highlight(null)}
              onClick={() => {
                highlight(null)
                toggle(selected === name ? null : name)
              }}
            >
              <span
                className="aio-mark"
                aria-hidden="true"
                style={
                  name === "Marketing"
                    ? { transform: "rotate(-14deg)" }
                    : undefined
                }
              >
                {icons?.[name] ?? <Icon strokeWidth={1.32} />}
              </span>
              {showLabels && lit && (
                <span
                  className="aio-label"
                  aria-hidden="true"
                  data-side={x > 270 ? "left" : x < -270 ? "right" : undefined}
                >
                  {displayName}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
