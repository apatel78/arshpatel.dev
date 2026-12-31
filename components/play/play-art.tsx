import { ROUTE_COLORS } from "@/lib/game/field-art"
import { backAt, gapAt, type RunCall } from "@/lib/game/handoff"
import { callName, type PlayCall } from "@/lib/game/play-menu"
import type { Point } from "@/lib/game/throw"
import { playOf, receiverAt, startsOf } from "@/lib/game/routes"

const TOP = 21 // yards downfield that fit

/** A play from above, with a dot for everyone on defense once they've lined up. */
export default function CallArt({ call, defense = [] }: { call: PlayCall; defense?: Point[] }) {
  return call.kind === "run" ? <RunArt run={call.run} label={callName(call)} defense={defense} /> : <PassArt play={call.play} defense={defense} />
}

/** top is where the line of scrimmage is drawn. */
function Dots({ defense, top }: { defense: Point[]; top: number }) {
  return defense.map(({ x, z }, i) => <circle key={i} cx={x} cy={top - Math.max(1.4, z)} r={i < 4 ? 0.75 : 1.15} fill="#ff4d5e" stroke="#0d1020" strokeWidth={0.35} />)
}

/** A pass from above, like a page of a playbook. */
function PassArt({ play, defense }: { play: number; defense: Point[] }) {
  const { name, routes } = playOf(play)
  const starts = startsOf(playOf(play))
  return (
    <svg viewBox={`-27.5 -1 55 ${TOP + 6}`} role="img" aria-label={`${name}: 1 runs a ${routes[0]}, 2 a ${routes[1]}, 3 a ${routes[2]}`} className="block w-full bg-[#1f5f2b]">
      {[TOP - 10, TOP - 20].map((y) => (
        <path key={y} d={`M-27.5 ${y}H27.5`} stroke="#ffffff" strokeOpacity={0.25} strokeWidth={0.4} />
      ))}
      <path d={`M-27.5 ${TOP}H27.5`} stroke="#3b82f6" strokeWidth={0.8} />
      {[-3.6, -1.8, 0, 1.8, 3.6].map((x) => (
        <rect key={x} x={x - 0.65} y={TOP + 0.8} width={1.3} height={1.3} fill="#ffffff" />
      ))}
      {routes.map((route, i) => {
        const all = Array.from({ length: 65 }, (_, step) => receiverAt({ start: { x: starts[i], z: 0 }, route }, step * 0.05))
        const end = all[all.length - 1]
        // Leave out the time spent standing at the end, so the arrow points the way they were running.
        const path = all.filter(({ x, z }, step) => step === 0 || x !== all[step - 1].x || z !== all[step - 1].z)
        const before = path[Math.max(0, path.length - 5)]
        const turn = (Math.atan2(before.z - end.z, end.x - before.x) * 180) / Math.PI
        return (
          <g key={i} fill={ROUTE_COLORS[i]}>
            <path d={`M${path.map(({ x, z }) => `${x.toFixed(1)} ${(TOP - z).toFixed(1)}`).join("L")}`} fill="none" stroke={ROUTE_COLORS[i]} strokeWidth={1.1} />
            <path d="M-1 -2L2 0L-1 2Z" transform={`translate(${end.x} ${TOP - end.z}) rotate(${turn})`} />
            <text x={starts[i]} y={TOP + 4.6} textAnchor="middle" fontSize={4.4}>
              {i + 1}
            </text>
          </g>
        )
      })}
      <Dots defense={defense} top={TOP} />
    </svg>
  )
}

/** A run from above: the back's path through the gap it's meant for. */
function RunArt({ run, label, defense }: { run: RunCall; label: string; defense: Point[] }) {
  const { kind, side, gap } = run
  const x = gapAt(gap, 1)
  const start = backAt(run, 0).x
  const bend = kind === "outside" || kind === "toss" ? x : -side * 0.5
  const fake = kind === "counter" ? `L${start - side * 2.4} 4.4` : ""
  // Closer in than a pass, since it all happens at the line, unless the whole defense has to fit
  return (
    <svg viewBox={defense.length ? "-22 -15 44 22.4" : "-13 -8 26 15.4"} role="img" aria-label={label} className="block w-full bg-[#1f5f2b]">
      <path d="M-22 0H22" stroke="#3b82f6" strokeWidth={0.4} />
      {[-3.6, -1.8, 0, 1.8, 3.6].map((at) => (
        <rect key={at} x={at - 0.55} y={0.5} width={1.1} height={1.1} fill="#ffffff" />
      ))}
      <circle cx={0} cy={4.6} r={0.6} fill="#ffffff" />
      <path d={`M${start} 5.3${fake}Q${bend} 5 ${x} 1V-5`} fill="none" stroke="#ffd21f" strokeWidth={0.6} strokeDasharray={kind === "draw" ? "1.2 0.7" : undefined} />
      <path d="M-1.1 0L0 -1.8L1.1 0Z" transform={`translate(${x} -5)`} fill="#ffd21f" />
      <circle cx={start} cy={5.3} r={0.8} fill="#ffd21f" />
      <Dots defense={defense} top={0} />
    </svg>
  )
}
