import { ROUTE_COLORS } from "@/lib/game/field-art"
import { gapAt, type RunCall } from "@/lib/game/handoff"
import { PLAYS, receiverAt, startsOf } from "@/lib/game/routes"

const TOP = 21 // yards downfield that fit

/** The play from above, like a page of a playbook. */
export default function PlayArt({ play }: { play: number }) {
  const { name, routes } = PLAYS[play]
  const starts = startsOf(PLAYS[play])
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
    </svg>
  )
}

/** A run from above: the back's path through the gap it's meant for. */
export function RunArt({ run: { kind, side, gap } }: { run: RunCall }) {
  const x = gapAt(gap, 1)
  const start = -side * 2.2
  // Closer in than a pass, since it all happens at the line
  return (
    <svg viewBox="-13 -8 26 15.4" role="img" aria-label={`${kind === "draw" ? "A draw" : `An ${kind} run`} to the ${side < 0 ? "left" : "right"}`} className="block w-full bg-[#1f5f2b]">
      <path d="M-13 0H13" stroke="#3b82f6" strokeWidth={0.4} />
      {[-3.6, -1.8, 0, 1.8, 3.6].map((at) => (
        <rect key={at} x={at - 0.55} y={0.5} width={1.1} height={1.1} fill="#ffffff" />
      ))}
      <circle cx={0} cy={4.6} r={0.6} fill="#ffffff" />
      <path d={`M${start} 5.3Q${kind === "outside" ? x : -side * 0.5} 5 ${x} 1V-5`} fill="none" stroke="#ffd21f" strokeWidth={0.6} strokeDasharray={kind === "draw" ? "1.2 0.7" : undefined} />
      <path d="M-1.1 0L0 -1.8L1.1 0Z" transform={`translate(${x} -5)`} fill="#ffd21f" />
      <circle cx={start} cy={5.3} r={0.8} fill="#ffd21f" />
    </svg>
  )
}
